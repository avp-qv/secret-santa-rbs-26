import "server-only";
import { writeAudit } from "../audit";
import type { SessionUser } from "../auth/sessions";
import { db } from "../db";
import { UserError } from "../errors";
import { assertAdmin } from "../guards";
import { parseIstInput } from "../../ist";
import { multiLine } from "../text";

export const DATE_FIELDS = {
  wishlistOpensAt: { column: "wishlist_opens_at", label: "Wishlists open" },
  registrationClosesAt: { column: "registration_closes_at", label: "Registration closes" },
  generationAt: { column: "generation_at", label: "Names drawn" },
  exchangeAt: { column: "exchange_at", label: "Gift exchange" },
  dinnerAt: { column: "dinner_at", label: "Team dinner" },
  revealAt: { column: "reveal_at", label: "Big Reveal" },
} as const;

export type DateField = keyof typeof DATE_FIELDS;

export type Settings = {
  dates: Record<DateField, Date | null>;
  budgetInr: number | null;
  signupRequiresApproval: boolean;
  rulesMd: string;
  timelineMd: string;
  announcement: string;
};

type SettingsRow = {
  wishlist_opens_at: Date | null;
  registration_closes_at: Date | null;
  generation_at: Date | null;
  exchange_at: Date | null;
  dinner_at: Date | null;
  reveal_at: Date | null;
  budget_inr: number | null;
  signup_requires_approval: boolean;
  rules_md: string;
  timeline_md: string;
  announcement: string;
};

function toSettings(r: SettingsRow): Settings {
  const dates = Object.fromEntries(
    Object.entries(DATE_FIELDS).map(([key, f]) => [key, r[f.column]]),
  ) as Record<DateField, Date | null>;
  return {
    dates,
    budgetInr: r.budget_inr,
    signupRequiresApproval: r.signup_requires_approval,
    rulesMd: r.rules_md,
    timelineMd: r.timeline_md,
    announcement: r.announcement,
  };
}

export async function getSettings(admin: SessionUser): Promise<Settings> {
  assertAdmin(admin);
  const [row] = await db()<SettingsRow[]>`
    SELECT wishlist_opens_at, registration_closes_at, generation_at, exchange_at, dinner_at, reveal_at,
           budget_inr, signup_requires_approval, rules_md, timeline_md, announcement
    FROM event_settings`;
  return toSettings(row);
}

export type SettingsInput = {
  dates: Partial<Record<DateField, unknown>>;
  budgetInr: unknown;
  signupRequiresApproval: unknown;
  rulesMd: unknown;
  timelineMd: unknown;
  announcement: unknown;
};

const str = (v: unknown) => (typeof v === "string" ? v : "");

function parseInput(input: SettingsInput): Settings {
  const dates = {} as Record<DateField, Date | null>;
  for (const [key, f] of Object.entries(DATE_FIELDS) as [DateField, (typeof DATE_FIELDS)[DateField]][]) {
    try {
      dates[key] = parseIstInput(str(input.dates[key]).trim());
    } catch {
      throw new UserError(`${f.label}: please pick a valid date and time.`);
    }
  }

  const budgetRaw = str(input.budgetInr).replace(/[₹,\s]/g, "");
  if (budgetRaw !== "" && !/^\d{1,6}$/.test(budgetRaw)) throw new UserError("Budget should be a whole number of rupees.");

  // Markdown is stored as typed (it is rendered safely as text, never as HTML).
  const rulesMd = str(input.rulesMd).replace(/\r\n?/g, "\n").trim();
  const timelineMd = str(input.timelineMd).replace(/\r\n?/g, "\n").trim();
  const announcement = multiLine(str(input.announcement));
  if (rulesMd.length > 20000 || timelineMd.length > 20000) throw new UserError("Rules and timeline must be under 20,000 characters.");
  if (announcement.length > 1000) throw new UserError("The announcement must be under 1,000 characters.");

  return {
    dates,
    budgetInr: budgetRaw === "" ? null : Number(budgetRaw),
    signupRequiresApproval: input.signupRequiresApproval === true,
    rulesMd,
    timelineMd,
    announcement,
  };
}

export async function updateSettings(admin: SessionUser, input: SettingsInput): Promise<void> {
  assertAdmin(admin);
  const next = parseInput(input);
  await db().begin(async (tx) => {
    const [row] = await tx<SettingsRow[]>`
      SELECT wishlist_opens_at, registration_closes_at, generation_at, exchange_at, dinner_at, reveal_at,
             budget_inr, signup_requires_approval, rules_md, timeline_md, announcement
      FROM event_settings FOR UPDATE`;
    const current = toSettings(row);

    const changed: string[] = [];
    for (const key of Object.keys(DATE_FIELDS) as DateField[]) {
      if ((current.dates[key]?.getTime() ?? null) !== (next.dates[key]?.getTime() ?? null)) changed.push(key);
    }
    for (const key of ["budgetInr", "signupRequiresApproval", "rulesMd", "timelineMd", "announcement"] as const) {
      if (current[key] !== next[key]) changed.push(key);
    }
    if (changed.length === 0) return;

    await tx`
      UPDATE event_settings SET
        wishlist_opens_at = ${next.dates.wishlistOpensAt},
        registration_closes_at = ${next.dates.registrationClosesAt},
        generation_at = ${next.dates.generationAt},
        exchange_at = ${next.dates.exchangeAt},
        dinner_at = ${next.dates.dinnerAt},
        reveal_at = ${next.dates.revealAt},
        budget_inr = ${next.budgetInr},
        signup_requires_approval = ${next.signupRequiresApproval},
        rules_md = ${next.rulesMd},
        timeline_md = ${next.timelineMd},
        announcement = ${next.announcement},
        updated_by = ${admin.id}`;
    // Field names only: the values themselves are visible on the site anyway.
    await writeAudit(tx, { actor: admin, action: "settings.updated", metadata: { fields: changed.join(",") } });
  });
}
