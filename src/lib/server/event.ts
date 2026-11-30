import "server-only";
import { db } from "./db";
import type { SessionUser } from "./auth/sessions";
import { assertMember } from "./guards";

export type EventState = "registration_open" | "registration_closed" | "generated" | "locked" | "revealed";

export type EventOverview = {
  state: EventState;
  dates: {
    registrationClosesAt: Date | null;
    generationAt: Date | null;
    exchangeAt: Date | null;
    dinnerAt: Date | null;
    revealAt: Date | null;
  };
  budgetInr: number | null;
  wishlistLocked: boolean;
  participantCount: number;
  /** Database clock, used to correct countdowns on devices with a wrong clock. */
  serverNow: Date;
};

/** Public event facts every member may see. Counts only, never who-with-whom. */
export async function getEventOverview(viewer: SessionUser): Promise<EventOverview> {
  assertMember(viewer);
  const [row] = await db()<
    {
      state: EventState;
      registration_closes_at: Date | null;
      generation_at: Date | null;
      exchange_at: Date | null;
      dinner_at: Date | null;
      reveal_at: Date | null;
      budget_inr: number | null;
      wishlist_locked: boolean;
      participant_count: number;
      server_now: Date;
    }[]
  >`
    SELECT s.state, s.registration_closes_at, s.generation_at, s.exchange_at, s.dinner_at, s.reveal_at,
           s.budget_inr, s.wishlist_locked,
           (SELECT count(*)::int FROM users WHERE status = 'active') AS participant_count,
           now() AS server_now
    FROM event_settings s`;
  return {
    state: row.state,
    dates: {
      registrationClosesAt: row.registration_closes_at,
      generationAt: row.generation_at,
      exchangeAt: row.exchange_at,
      dinnerAt: row.dinner_at,
      revealAt: row.reveal_at,
    },
    budgetInr: row.budget_inr,
    wishlistLocked: row.wishlist_locked,
    participantCount: row.participant_count,
    serverNow: row.server_now,
  };
}

/** The admin announcement shown at the top of every page ("" if none). */
export async function getAnnouncement(viewer: SessionUser): Promise<string> {
  assertMember(viewer);
  const [row] = await db()<{ announcement: string }[]>`SELECT announcement FROM event_settings`;
  return row.announcement;
}

export type EventInfo = {
  rulesMd: string;
  timelineMd: string;
  budgetInr: number | null;
  timeline: { label: string; at: Date }[];
};

/** Rules, budget and the dated timeline for the Rules page. */
export async function getEventInfo(viewer: SessionUser): Promise<EventInfo> {
  assertMember(viewer);
  const [r] = await db()<
    {
      rules_md: string;
      timeline_md: string;
      budget_inr: number | null;
      wishlist_opens_at: Date | null;
      registration_closes_at: Date | null;
      generation_at: Date | null;
      exchange_at: Date | null;
      dinner_at: Date | null;
      reveal_at: Date | null;
    }[]
  >`
    SELECT rules_md, timeline_md, budget_inr, wishlist_opens_at, registration_closes_at,
           generation_at, exchange_at, dinner_at, reveal_at
    FROM event_settings`;
  const entries: [string, Date | null][] = [
    ["Wishlists open", r.wishlist_opens_at],
    ["Registration closes", r.registration_closes_at],
    ["Names drawn", r.generation_at],
    ["Gift exchange", r.exchange_at],
    ["Team dinner", r.dinner_at],
    ["Big Reveal", r.reveal_at],
  ];
  const timeline = entries
    .flatMap(([label, at]) => (at ? [{ label, at }] : []))
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  return { rulesMd: r.rules_md, timelineMd: r.timeline_md, budgetInr: r.budget_inr, timeline };
}
