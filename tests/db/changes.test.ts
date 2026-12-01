import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type postgres from "postgres";
import { listPeople } from "@/lib/server/admin/people";
import type { SessionUser } from "@/lib/server/auth/sessions";
import { generateAssignments } from "@/lib/server/draw/admin";
import { dropOut, lateJoin } from "@/lib/server/draw/changes";
import { getMission, spin } from "@/lib/server/draw/mission";
import { getThread, sendMessage } from "@/lib/server/messages";
import { closeAppDb, ownerSql } from "../helpers/db";
import { freshEvent, resetEvent, storedPairs } from "../helpers/draw";
import { makeUser } from "../helpers/users";

let owner: postgres.Sql;
let admin: SessionUser;
let players: SessionUser[];

beforeAll(() => {
  owner = ownerSql();
});

afterAll(async () => {
  await resetEvent(owner);
  await owner.end();
  await closeAppDb();
});

const byId = (id: string) => players.find((p) => p.id === id)!;
const getOutbox = (u: SessionUser) => getThread(u, "santa");
const getInbox = (u: SessionUser) => getThread(u, "child");

async function pairs() {
  const p = await storedPairs(owner);
  return { childOf: new Map(p.map((x) => [x.santa, x.child])), santaOf: new Map(p.map((x) => [x.child, x.santa])), list: p };
}

function expectSingleCycle(ids: string[], list: { santa: string; child: string }[]) {
  expect(list.map((p) => p.santa).sort()).toEqual([...ids].sort());
  expect(list.map((p) => p.child).sort()).toEqual([...ids].sort());
  const childOf = new Map(list.map((p) => [p.santa, p.child]));
  for (const p of list) {
    expect(p.child).not.toBe(p.santa);
    expect(childOf.get(p.child)).not.toBe(p.santa); // no mutual pairs (n >= 3)
  }
  const seen = new Set<string>();
  let cur = ids[0];
  do {
    seen.add(cur);
    cur = childOf.get(cur)!;
  } while (cur !== ids[0]);
  expect(seen.size).toBe(ids.length);
}

async function rowVersions() {
  const rows = await owner<{ id: string; version: number; spun_at: Date | null; santa_notice_pending: boolean }[]>`
    SELECT id, version, spun_at, santa_notice_pending FROM santa.assignments`;
  return new Map(rows.map((r) => [r.id, r]));
}

describe("drop-out", () => {
  it("re-links S→X→C into S→C, tells only S, moves C's messages to S, and disables X", async () => {
    ({ admin, players } = await freshEvent(owner, 6));
    await generateAssignments(admin);
    for (const p of players) await spin(p);

    const before = await pairs();
    const x = players.find((p) => p.role !== "admin")!;
    const s = byId(before.santaOf.get(x.id)!);
    const c = byId(before.childOf.get(x.id)!);

    await sendMessage(c, "From C to my Santa (X)"); // will follow C to S
    await sendMessage(x, "From X to my Santa (S)"); // stays with S, marked as previous Child
    await sendMessage(s, "From S to my Child (X)", "child"); // stays with S, never reaches C

    await dropOut(admin, x.id);

    const after = await pairs();
    const remaining = players.filter((p) => p.id !== x.id).map((p) => p.id);
    expectSingleCycle(remaining, after.list);
    expect(after.childOf.get(s.id)).toBe(c.id);
    // Everyone else keeps their Child.
    for (const id of remaining) if (id !== s.id) expect(after.childOf.get(id)).toBe(before.childOf.get(id));

    // Only S has to spin again, with the notice.
    expect(await getMission(s)).toEqual({ kind: "ready_to_spin", assignmentChanged: true });
    for (const p of players.filter((p) => p.id !== s.id && p.id !== x.id)) expect((await getMission(p)).kind).toBe("revealed");
    expect((await spin(s)).child.displayName).toBe(c.displayName);
    expect((await getMission(s)).kind).toBe("revealed");

    // Messages: C's message reached S as current; X's is marked previous; C still sees theirs.
    const inbox = await getInbox(s);
    expect(inbox.kind === "ok" && inbox.messages.map((m) => [m.body, m.fromPreviousChild])).toEqual([
      ["From C to my Santa (X)", false],
      ["From X to my Santa (S)", true],
      ["From S to my Child (X)", true],
    ]);
    const out = await getOutbox(c);
    expect(out.kind === "ok" && out.messages.map((m) => m.body)).toEqual(["From C to my Santa (X)"]);

    // X is out and disabled.
    const [xRow] = await owner`SELECT status FROM santa.users WHERE id = ${x.id}`;
    expect(xRow.status).toBe("disabled");
    const [gen] = await owner`SELECT participant_count FROM santa.generations WHERE status = 'active'`;
    expect(gen.participant_count).toBe(5);
    expect((await listPeople(admin)).find((p) => p.id === x.id)?.inDraw).toBe(false);

    // The audit entry names X and nothing about pairings.
    const [entry] = await owner`SELECT target_user_id, metadata FROM santa.audit_log WHERE action = 'draw.drop_out' ORDER BY id DESC LIMIT 1`;
    expect(entry).toEqual({ target_user_id: x.id, metadata: {} });
  });

  it("refuses when it would leave fewer than 3 people", async () => {
    ({ admin, players } = await freshEvent(owner, 3));
    await generateAssignments(admin);
    await expect(dropOut(admin, players[1].id)).rejects.toThrow("At least 3 people");
  });

  it("refuses admins, people outside the draw, non-admin callers and the wrong stage", async () => {
    ({ admin, players } = await freshEvent(owner, 5));
    await expect(dropOut(admin, players[1].id)).rejects.toThrow("only for after names are drawn");
    await generateAssignments(admin);
    await expect(dropOut(players[1], players[2].id)).rejects.toThrow("Only admins");
    await expect(dropOut(admin, admin.id)).rejects.toThrow("Admins can't be dropped out");
    const outsider = await makeUser(owner, { status: "pending" });
    await expect(dropOut(admin, outsider.id)).rejects.toThrow("aren't in the current draw");
    await expect(dropOut(admin, "nope")).rejects.toThrow("Unknown person");
  });
});

describe("late join", () => {
  it("splits one random link A→B into A→L→B, tells only A, and moves B's messages to L", async () => {
    ({ admin, players } = await freshEvent(owner, 5));
    await generateAssignments(admin);
    for (const p of players) await spin(p);
    for (const p of players) await sendMessage(p, `From ${p.displayName}`);
    const before = await pairs();
    const versionsBefore = await rowVersions();

    const late = await makeUser(owner, { status: "pending", displayName: "Late Joiner" });
    await lateJoin(admin, late.id);
    players.push({ ...late, status: "active" });

    const after = await pairs();
    expectSingleCycle(players.map((p) => p.id), after.list);
    const a = byId(after.santaOf.get(late.id)!);
    const b = byId(after.childOf.get(late.id)!);
    expect(before.childOf.get(a.id)).toBe(b.id); // L was inserted exactly between A and B
    for (const p of players) if (p.id !== a.id && p.id !== late.id) expect(after.childOf.get(p.id)).toBe(before.childOf.get(p.id));

    // Exactly one existing row changed.
    const versionsAfter = await rowVersions();
    const changed = [...versionsBefore.keys()].filter((id) => versionsAfter.get(id)!.version !== versionsBefore.get(id)!.version);
    expect(changed).toHaveLength(1);
    expect(versionsAfter.get(changed[0])).toMatchObject({ spun_at: null, santa_notice_pending: true });

    expect(await getMission(a)).toEqual({ kind: "ready_to_spin", assignmentChanged: true });
    expect((await spin(a)).child.displayName).toBe("Late Joiner");
    expect((await spin(players.at(-1)!)).child.displayName).toBe(b.displayName);

    // B's message now reaches L; A no longer has it; B still sees it in their outbox.
    const lInbox = await getInbox(players.at(-1)!);
    expect(lInbox.kind === "ok" && lInbox.messages.map((m) => m.body)).toEqual([`From ${b.displayName}`]);
    const aInbox = await getInbox(a);
    expect(aInbox.kind === "ok" && aInbox.messages.map((m) => m.body)).toEqual([]);
    const bOut = await getOutbox(b);
    expect(bOut.kind === "ok" && bOut.messages.map((m) => m.body)).toEqual([`From ${b.displayName}`]);

    const [u] = await owner`SELECT status FROM santa.users WHERE id = ${late.id}`;
    expect(u.status).toBe("active");
    await expect(lateJoin(admin, late.id)).rejects.toThrow("already in the draw");
  });

  it("drop-out then late join keeps a valid draw", async () => {
    ({ admin, players } = await freshEvent(owner, 6));
    await generateAssignments(admin);
    const leaver = players.find((p) => p.role !== "admin")!;
    await dropOut(admin, leaver.id);
    await lateJoin(admin, leaver.id); // the same person comes back
    expectSingleCycle(players.map((p) => p.id), (await pairs()).list);
  });

  it("respects exclusions when choosing where to insert", async () => {
    ({ admin, players } = await freshEvent(owner, 4));
    await generateAssignments(admin);
    const late = await makeUser(owner, { status: "pending" });
    // Exclude the late joiner from everyone except one person, then join several times.
    const allowed = players[1].id;
    for (const p of players) {
      if (p.id === allowed) continue;
      const [x, y] = [p.id, late.id].sort();
      await owner`INSERT INTO santa.exclusions (a_id, b_id) VALUES (${x}, ${y})`;
    }
    await owner`UPDATE santa.event_settings SET exclusions_enabled = true`;
    // L must sit between two people; with only one allowed neighbour that's impossible.
    await expect(lateJoin(admin, late.id)).rejects.toThrow("without breaking an exclusion");
    await owner`DELETE FROM santa.exclusions`;
    await owner`UPDATE santa.event_settings SET exclusions_enabled = false`;
  });
});
