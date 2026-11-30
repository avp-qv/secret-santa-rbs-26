import "server-only";
import type postgres from "postgres";
import { z } from "zod";
import { writeAudit } from "./audit";
import type { SessionUser } from "./auth/sessions";
import { db } from "./db";
import { UserError } from "./errors";
import { assertAdmin, assertMember } from "./guards";
import { parseIstInput } from "../ist";
import { hitRateLimit, RATE_LIMITS, type RateLimitRule } from "./rate-limit";
import { singleLine } from "./text";

// Team polls: the dinner vote and the team activity vote work the same way.
// One vote per approved member (`*_votes.user_id` is the primary key),
// changeable until voting closes. Results are counts only: nobody, admins
// included, is shown who voted for what.

export type Poll = "dinner" | "activity";
export const POLLS: readonly Poll[] = ["dinner", "activity"];

export type VotingStatus = "not_started" | "open" | "closed";
export type ResultsVisibility = "hidden" | "after_vote" | "after_close";

export type PollOption = { id: string; label: string; description: string };
export type Results = { options: (PollOption & { votes: number })[]; totalVotes: number };

export type PollView = {
  status: VotingStatus;
  closesAt: Date | null;
  options: PollOption[];
  myVote: string | null;
  /** Null when the admin's visibility setting doesn't allow results yet. */
  results: Results | null;
  visibility: ResultsVisibility;
};

// Table and column names per poll. Fixed strings only, never user input.
const CONFIG: Record<
  Poll,
  { options: string; votes: string; status: string; closesAt: string; visibility: string; rateLimit: RateLimitRule }
> = {
  dinner: {
    options: "dinner_options",
    votes: "dinner_votes",
    status: "voting_status",
    closesAt: "voting_closes_at",
    visibility: "vote_results_visibility",
    rateLimit: RATE_LIMITS.votePerHour,
  },
  activity: {
    options: "activity_options",
    votes: "activity_votes",
    status: "activity_voting_status",
    closesAt: "activity_voting_closes_at",
    visibility: "activity_results_visibility",
    rateLimit: RATE_LIMITS.activityVotePerHour,
  },
};

function config(poll: Poll) {
  if (!POLLS.includes(poll)) throw new UserError("Unknown poll.");
  return CONFIG[poll];
}

type Sql = postgres.Sql | postgres.TransactionSql;
type VotingRow = { status: VotingStatus; closes_at: Date | null; visibility: ResultsVisibility; now: Date };

/** "open" also closes by itself once the deadline has passed. */
function effectiveStatus(r: VotingRow): VotingStatus {
  if (r.status === "open" && r.closes_at && r.closes_at <= r.now) return "closed";
  return r.status;
}

async function votingRow(sql: Sql, poll: Poll, lock = false): Promise<VotingRow> {
  const c = config(poll);
  const [r] = await sql<VotingRow[]>`
    SELECT ${sql(c.status)} AS status, ${sql(c.closesAt)} AS closes_at, ${sql(c.visibility)} AS visibility, now() AS now
    FROM event_settings
    ${lock ? sql`FOR SHARE` : sql``}`;
  return r;
}

async function listOptions(sql: Sql, poll: Poll): Promise<PollOption[]> {
  return sql<PollOption[]>`
    SELECT id, label, description FROM ${sql(config(poll).options)} WHERE is_active ORDER BY sort_order, created_at, id`;
}

async function activeOptionCount(sql: Sql, poll: Poll): Promise<number> {
  const [{ count }] = await sql<{ count: number }[]>`
    SELECT count(*)::int AS count FROM ${sql(config(poll).options)} WHERE is_active`;
  return count;
}

async function tally(sql: Sql, poll: Poll): Promise<Results> {
  const c = config(poll);
  // Only votes from current members count (a disabled account's vote drops out).
  const rows = await sql<(PollOption & { votes: number })[]>`
    SELECT o.id, o.label, o.description, count(u.id)::int AS votes
    FROM ${sql(c.options)} o
    LEFT JOIN ${sql(c.votes)} v ON v.option_id = o.id
    LEFT JOIN users u ON u.id = v.user_id AND u.status = 'active'
    WHERE o.is_active
    GROUP BY o.id
    ORDER BY o.sort_order, o.created_at, o.id`;
  return { options: rows, totalVotes: rows.reduce((n, r) => n + r.votes, 0) };
}

export async function getPoll(poll: Poll, user: SessionUser): Promise<PollView> {
  assertMember(user);
  const c = config(poll);
  const sql = db();
  const r = await votingRow(sql, poll);
  const status = effectiveStatus(r);
  const options = await listOptions(sql, poll);
  const [mine] = await sql<{ option_id: string }[]>`SELECT option_id FROM ${sql(c.votes)} WHERE user_id = ${user.id}`;
  const myVote = mine?.option_id ?? null;

  const canSee =
    status === "closed" ? r.visibility !== "hidden" : status === "open" && r.visibility === "after_vote" && myVote !== null;
  return { status, closesAt: r.closes_at, options, myVote, results: canSee ? await tally(sql, poll) : null, visibility: r.visibility };
}

const idSchema = z.uuid();

export async function castVote(poll: Poll, user: SessionUser, optionId: unknown): Promise<void> {
  assertMember(user);
  const c = config(poll);
  const id = idSchema.safeParse(optionId);
  if (!id.success) throw new UserError("Please pick one of the options.");
  const limit = await hitRateLimit(c.rateLimit, user.id);
  if (!limit.allowed) throw new UserError("You've changed your vote a lot! Please wait a while.");

  await db().begin(async (tx) => {
    const status = effectiveStatus(await votingRow(tx, poll, true));
    if (status !== "open") throw new UserError(status === "closed" ? "Voting has closed." : "Voting hasn't started yet.");
    const [option] = await tx`SELECT id FROM ${tx(c.options)} WHERE id = ${id.data} AND is_active FOR SHARE`;
    if (!option) throw new UserError("That option is no longer available. Please pick another.");
    await tx`
      INSERT INTO ${tx(c.votes)} (user_id, option_id) VALUES (${user.id}, ${id.data})
      ON CONFLICT (user_id) DO UPDATE SET option_id = EXCLUDED.option_id, updated_at = now()`;
  });
}

// ---------------------------------------------------------------- admin

export type AdminPoll = {
  status: VotingStatus;
  storedStatus: VotingStatus;
  closesAt: Date | null;
  visibility: ResultsVisibility;
  results: Results;
};

export async function getAdminPoll(poll: Poll, admin: SessionUser): Promise<AdminPoll> {
  assertAdmin(admin);
  const sql = db();
  const r = await votingRow(sql, poll);
  return {
    status: effectiveStatus(r),
    storedStatus: r.status,
    closesAt: r.closes_at,
    visibility: r.visibility,
    results: await tally(sql, poll),
  };
}

const optionSchema = z.object({
  label: z
    .string({ error: "Please name the option." })
    .transform(singleLine)
    .pipe(z.string().min(1, "Please name the option.").max(80, "Keep the name under 80 characters.")),
  description: z
    .string()
    .optional()
    .transform((s) => singleLine(s ?? ""))
    .pipe(z.string().max(300, "Keep the description under 300 characters.")),
});

function parseOption(input: { label: unknown; description: unknown }) {
  const parsed = optionSchema.safeParse({
    label: input.label,
    description: typeof input.description === "string" ? input.description : undefined,
  });
  if (!parsed.success) throw new UserError(parsed.error.issues[0]?.message ?? "Invalid option.");
  return parsed.data;
}

export async function addOption(poll: Poll, admin: SessionUser, input: { label: unknown; description: unknown }): Promise<void> {
  assertAdmin(admin);
  const c = config(poll);
  const o = parseOption(input);
  await db().begin(async (tx) => {
    if ((await activeOptionCount(tx, poll)) >= 20) throw new UserError("That's plenty of options (20 max).");
    await tx`
      INSERT INTO ${tx(c.options)} (label, description, sort_order)
      VALUES (${o.label}, ${o.description}, (SELECT coalesce(max(sort_order) + 1, 0) FROM ${tx(c.options)}))`;
    await writeAudit(tx, { actor: admin, action: `${poll}.option_added` });
  });
}

export async function updateOption(poll: Poll, admin: SessionUser, optionId: unknown, input: { label: unknown; description: unknown }): Promise<void> {
  assertAdmin(admin);
  const c = config(poll);
  const id = idSchema.safeParse(optionId);
  if (!id.success) throw new UserError("That option no longer exists.");
  const o = parseOption(input);
  await db().begin(async (tx) => {
    const updated = await tx`UPDATE ${tx(c.options)} SET label = ${o.label}, description = ${o.description} WHERE id = ${id.data}`;
    if (updated.count === 0) throw new UserError("That option no longer exists.");
    await writeAudit(tx, { actor: admin, action: `${poll}.option_updated` });
  });
}

/** Removes an option; votes for it are cleared (those people can vote again). */
export async function removeOption(poll: Poll, admin: SessionUser, optionId: unknown): Promise<{ clearedVotes: number }> {
  assertAdmin(admin);
  const c = config(poll);
  const id = idSchema.safeParse(optionId);
  if (!id.success) throw new UserError("That option no longer exists.");
  return db().begin(async (tx) => {
    const cleared = await tx`DELETE FROM ${tx(c.votes)} WHERE option_id = ${id.data}`;
    const deleted = await tx`DELETE FROM ${tx(c.options)} WHERE id = ${id.data}`;
    if (deleted.count === 0) throw new UserError("That option no longer exists.");
    await writeAudit(tx, { actor: admin, action: `${poll}.option_removed`, metadata: { clearedVotes: cleared.count } });
    return { clearedVotes: cleared.count };
  });
}

const VISIBILITIES: readonly ResultsVisibility[] = ["hidden", "after_vote", "after_close"];
const STATUSES: readonly VotingStatus[] = ["not_started", "open", "closed"];

export async function updateVoting(
  poll: Poll,
  admin: SessionUser,
  input: { status: unknown; closesAt: unknown; visibility: unknown },
): Promise<void> {
  assertAdmin(admin);
  const c = config(poll);
  const status = input.status as VotingStatus;
  const visibility = input.visibility as ResultsVisibility;
  if (!STATUSES.includes(status)) throw new UserError("Unknown voting status.");
  if (!VISIBILITIES.includes(visibility)) throw new UserError("Unknown results setting.");
  let closesAt: Date | null;
  try {
    closesAt = parseIstInput(typeof input.closesAt === "string" ? input.closesAt.trim() : "");
  } catch {
    throw new UserError("Voting deadline: please pick a valid date and time.");
  }

  await db().begin(async (tx) => {
    if (status === "open") {
      if ((await activeOptionCount(tx, poll)) < 2) throw new UserError("Add at least two options before opening voting.");
      const [{ now }] = await tx<{ now: Date }[]>`SELECT now()`;
      if (closesAt && closesAt <= now) throw new UserError("The voting deadline is in the past. Clear it or pick a later time.");
    }
    await tx`
      UPDATE event_settings
      SET ${tx(c.status)} = ${status}, ${tx(c.closesAt)} = ${closesAt}, ${tx(c.visibility)} = ${visibility}, updated_by = ${admin.id}`;
    await writeAudit(tx, { actor: admin, action: `${poll}.voting_updated`, metadata: { status, visibility, deadline: closesAt !== null } });
  });
}
