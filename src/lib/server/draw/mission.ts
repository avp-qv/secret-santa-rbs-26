import "server-only";
import type postgres from "postgres";
import type { SessionUser } from "../auth/sessions";
import { assignmentAad, assignmentTag, open } from "../crypto";
import { db } from "../db";
import { UserError } from "../errors";
import type { EventState } from "../event";
import { assertMember } from "../guards";
import { hitRateLimit, RATE_LIMITS } from "../rate-limit";
import type { WishlistItem } from "../wishlist";
import { imageDataUri } from "../wish-images";
import { DRAWN_STATES, lockedEventState } from "./state";

/** States in which you can see (but not necessarily spin for) your Child. */
const VIEW_STATES: readonly EventState[] = [...DRAWN_STATES, "revealed"];

export type ChildView = {
  displayName: string;
  isRemote: boolean;
  items: Omit<WishlistItem, "hidden">[];
};

export type Mission =
  | { kind: "not_drawn"; state: EventState }
  | { kind: "not_in_draw" }
  | { kind: "ready_to_spin"; assignmentChanged: boolean }
  | { kind: "revealed"; child: ChildView };

type MyRow = { id: string; child_ct: Buffer; key_version: number; version: number; spun_at: Date | null; santa_notice_pending: boolean };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The caller's own assignment row, found by their santa tag. Identity comes from the session only. */
async function myRow(tx: postgres.TransactionSql, user: SessionUser, generationId: string, forUpdate: boolean): Promise<MyRow | undefined> {
  const tag = assignmentTag("santa", generationId, user.id);
  const [row] = await tx<MyRow[]>`
    SELECT id, child_ct, key_version, version, spun_at, santa_notice_pending
    FROM assignments WHERE generation_id = ${generationId} AND santa_tag = ${tag}
    ${forUpdate ? tx`FOR UPDATE` : tx``}`;
  return row;
}

function decryptChild(row: MyRow, user: SessionUser): string {
  const childId = open(row.child_ct, assignmentAad(row.id, "child", row.version), row.key_version);
  // Defensive: a corrupted or tampered row must never reveal anything odd.
  if (!UUID_RE.test(childId) || childId === user.id) throw new Error("assignment integrity check failed");
  return childId;
}

type ChildRows = Omit<ChildView, "items"> & {
  items: (Omit<ChildView["items"][number], "images"> & { pictures: { key: string; type: string }[] })[];
};

async function childView(tx: postgres.TransactionSql, childId: string): Promise<ChildRows> {
  const [person] = await tx<{ display_name: string; is_remote: boolean }[]>`
    SELECT display_name, is_remote FROM users WHERE id = ${childId}`;
  if (!person) throw new Error("assignment points at a missing user");
  const items = await tx<ChildRows["items"]>`
    SELECT w.id, w.text, w.priority, w.links, w.note,
      coalesce((SELECT json_agg(json_build_object('key', i.key, 'type', i.type) ORDER BY i.position)
                FROM wishlist_images i WHERE i.item_id = w.id), '[]') AS pictures
    FROM wishlist_items w
    WHERE w.owner_id = ${childId} AND w.hidden_by_admin_at IS NULL
    ORDER BY w.sort_order, w.created_at`;
  return { displayName: person.display_name, isRemote: person.is_remote, items };
}

/**
 * The Child's pictures go into the page itself (after the transaction, so no
 * lock is held while the bucket answers). A separate image request would let
 * request logs show whose pictures this Santa's mission page loaded.
 */
async function withPictures(child: ChildRows): Promise<ChildView> {
  const items = await Promise.all(
    child.items.map(async ({ pictures, ...item }) => {
      const uris = await Promise.all(pictures.map((p) => imageDataUri(p.key, p.type)));
      return { ...item, images: uris.filter((u): u is string => u !== null) };
    }),
  );
  return { ...child, items };
}

/**
 * The one-time reveal. Idempotent: the first call records spun_at and every
 * later call returns the same Child without changing anything. Everything runs
 * in one transaction, so a failure before commit leaves the spin unused.
 * Takes no input besides the session user, so nobody can ask about anyone else.
 */
export async function spin(user: SessionUser): Promise<{ child: ChildView; firstReveal: boolean }> {
  assertMember(user);
  const limit = await hitRateLimit(RATE_LIMITS.spinPerUser, user.id);
  if (!limit.allowed) throw new UserError("Slow down a little, then try again.");

  const result = await db().begin(async (tx) => {
    const { state, generationId } = await lockedEventState(tx);
    if (state === "revealed") throw new UserError("Spinning has closed now that the Big Reveal has happened.");
    if (!DRAWN_STATES.includes(state) || !generationId) throw new UserError("Names haven't been drawn yet.");

    const row = await myRow(tx, user, generationId, true);
    if (!row) throw new UserError("You're not part of this draw. Please talk to Sai or Alan.");

    const child = await childView(tx, decryptChild(row, user));
    const firstReveal = row.spun_at === null;
    if (firstReveal) {
      await tx`
        UPDATE assignments SET spun_at = now(), santa_notice_pending = false
        WHERE id = ${row.id} AND spun_at IS NULL`;
    }
    return { child, firstReveal };
  });
  return { child: await withPictures(result.child), firstReveal: result.firstReveal };
}

/** What the My Mission page should show. Never returns the Child before the spin (until the Big Reveal). */
export async function getMission(user: SessionUser): Promise<Mission> {
  assertMember(user);
  const mission = await db().begin(async (tx): Promise<Exclude<Mission, { kind: "revealed" }> | { kind: "revealed"; child: ChildRows }> => {
    const { state, generationId } = await lockedEventState(tx);
    if (!VIEW_STATES.includes(state) || !generationId) return { kind: "not_drawn", state };
    const row = await myRow(tx, user, generationId, false);
    if (!row) return { kind: "not_in_draw" };
    // After the Big Reveal there is nothing left to keep secret from yourself.
    if (row.spun_at === null && state !== "revealed") {
      return { kind: "ready_to_spin", assignmentChanged: row.santa_notice_pending };
    }
    return { kind: "revealed", child: await childView(tx, decryptChild(row, user)) };
  });
  return mission.kind === "revealed" ? { kind: "revealed", child: await withPictures(mission.child) } : mission;
}

/**
 * The caller's Child for a server-side check (e.g. "is this hint for your own
 * Child?"), and only once they have spun, so a check can never tell someone a
 * Child they haven't seen yet. Never returned to the browser.
 */
export async function spunChildId(
  tx: postgres.TransactionSql,
  user: SessionUser,
  generationId: string,
): Promise<{ kind: "not_in_draw" } | { kind: "spin_first" } | { kind: "ok"; childId: string }> {
  const row = await myRow(tx, user, generationId, false);
  if (!row) return { kind: "not_in_draw" };
  if (row.spun_at === null) return { kind: "spin_first" };
  return { kind: "ok", childId: decryptChild(row, user) };
}

/**
 * Just whether the caller has spun (for the dashboard checklist). Deliberately
 * does not decrypt anything, so no pairing is touched to render the home page.
 */
export async function getSpinStatus(user: SessionUser): Promise<"not_drawn" | "not_in_draw" | "ready" | "spun" | "changed"> {
  assertMember(user);
  return db().begin(async (tx) => {
    const { state, generationId } = await lockedEventState(tx);
    if (!VIEW_STATES.includes(state) || !generationId) return "not_drawn";
    const row = await myRow(tx, user, generationId, false);
    if (!row) return "not_in_draw";
    if (row.spun_at) return "spun";
    return row.santa_notice_pending ? "changed" : "ready";
  });
}

/** Names shown on the (purely cosmetic) wheel: every other member. Public information. */
export async function wheelNames(user: SessionUser): Promise<string[]> {
  assertMember(user);
  const rows = await db()<{ display_name: string }[]>`
    SELECT display_name FROM users WHERE status = 'active' AND id <> ${user.id} ORDER BY lower(display_name)`;
  return rows.map((r) => r.display_name);
}
