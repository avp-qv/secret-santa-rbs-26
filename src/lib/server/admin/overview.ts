import "server-only";
import type { SessionUser } from "../auth/sessions";
import { db } from "../db";
import type { EventState } from "../event";
import { assertAdmin } from "../guards";

/** Admin dashboard numbers. Counts and states only: nothing here identifies a pairing. */
export type AdminOverview = {
  state: EventState;
  activeCount: number;
  pendingCount: number;
  wishlistsStarted: number;
  drawn: boolean;
  spunCount: number;
  inDrawCount: number;
  messagesSent: number;
  openReports: number;
  votesCast: number;
  activityVotesCast: number;
};

export async function getAdminOverview(admin: SessionUser): Promise<AdminOverview> {
  assertAdmin(admin);
  const [r] = await db()<
    {
      state: EventState;
      active_count: number;
      pending_count: number;
      wishlists_started: number;
      generation_id: string | null;
      spun_count: number;
      in_draw_count: number;
      messages_sent: number;
      open_reports: number;
      votes_cast: number;
      activity_votes_cast: number;
    }[]
  >`
    SELECT s.state,
      (SELECT count(*)::int FROM users WHERE status = 'active') AS active_count,
      (SELECT count(*)::int FROM users WHERE status = 'pending') AS pending_count,
      (SELECT count(DISTINCT w.owner_id)::int FROM wishlist_items w JOIN users u ON u.id = w.owner_id
        WHERE u.status = 'active') AS wishlists_started,
      g.id AS generation_id,
      (SELECT count(*)::int FROM assignments a WHERE a.generation_id = g.id AND a.spun_at IS NOT NULL) AS spun_count,
      (SELECT count(*)::int FROM assignments a WHERE a.generation_id = g.id) AS in_draw_count,
      (SELECT count(*)::int FROM messages m JOIN assignments a ON a.id = m.assignment_id WHERE a.generation_id = g.id) AS messages_sent,
      (SELECT count(*)::int FROM message_reports WHERE status = 'open') AS open_reports,
      (SELECT count(*)::int FROM dinner_votes v JOIN users u ON u.id = v.user_id WHERE u.status = 'active') AS votes_cast,
      (SELECT count(*)::int FROM activity_votes v JOIN users u ON u.id = v.user_id WHERE u.status = 'active') AS activity_votes_cast
    FROM event_settings s LEFT JOIN generations g ON g.status = 'active'`;
  return {
    state: r.state,
    activeCount: r.active_count,
    pendingCount: r.pending_count,
    wishlistsStarted: r.wishlists_started,
    drawn: r.generation_id !== null,
    spunCount: r.spun_count,
    inDrawCount: r.in_draw_count,
    messagesSent: r.messages_sent,
    openReports: r.open_reports,
    votesCast: r.votes_cast,
    activityVotesCast: r.activity_votes_cast,
  };
}
