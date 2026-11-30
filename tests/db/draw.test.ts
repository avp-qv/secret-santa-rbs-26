import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type postgres from "postgres";
import { assignmentTag } from "@/lib/server/crypto";
import {
  generateAssignments,
  getDrawStatus,
  lockAssignments,
  resetAssignments,
  setRegistrationOpen,
} from "@/lib/server/draw/admin";
import { getMission, spin, wheelNames } from "@/lib/server/draw/mission";
import type { SessionUser } from "@/lib/server/auth/sessions";
import { addItem, listMyItems, setItemHidden } from "@/lib/server/wishlist";
import { closeAppDb, ownerSql } from "../helpers/db";
import * as draw from "../helpers/draw";
import { makeUser } from "../helpers/users";

let owner: postgres.Sql;
let admin: SessionUser;
let players: SessionUser[]; // everyone in the draw, admin included

beforeAll(() => {
  owner = ownerSql();
});

afterAll(async () => {
  await draw.resetEvent(owner);
  await owner.end();
  await closeAppDb();
});

async function freshEvent(n: number) {
  ({ admin, players } = await draw.freshEvent(owner, n));
}
const activeGenerationId = () => draw.activeGenerationId(owner);
const storedPairs = () => draw.storedPairs(owner);

function expectValidCycle(ids: string[], pairs: { santa: string; child: string }[]) {
  expect(pairs.map((p) => p.santa).sort()).toEqual([...ids].sort());
  expect(pairs.map((p) => p.child).sort()).toEqual([...ids].sort());
  const childOf = new Map(pairs.map((p) => [p.santa, p.child]));
  for (const p of pairs) {
    expect(p.child).not.toBe(p.santa);
    if (ids.length > 2) expect(childOf.get(p.child)).not.toBe(p.santa);
  }
  const seen = new Set<string>();
  let cur = ids[0];
  do {
    seen.add(cur);
    cur = childOf.get(cur)!;
  } while (cur !== ids[0]);
  expect(seen.size).toBe(ids.length);
}

describe("generate", () => {
  for (const n of [3, 4, 7, 50]) {
    it(`stores one valid, encrypted cycle for ${n} people`, async () => {
      await freshEvent(n);
      expect(await generateAssignments(admin)).toEqual({ participants: n });
      expectValidCycle(players.map((p) => p.id), await storedPairs());
      const [s] = await owner`SELECT state FROM santa.event_settings`;
      expect(s.state).toBe("generated");
    });
  }

  it("stores no user id in readable or binary form anywhere in an assignment row", async () => {
    await freshEvent(6);
    await generateAssignments(admin);
    const rows = await owner<Record<string, unknown>[]>`SELECT * FROM santa.assignments`;
    const needles = players.flatMap((p) => [Buffer.from(p.id), Buffer.from(p.id.replaceAll("-", ""), "hex")]);
    for (const row of rows) {
      for (const value of Object.values(row)) {
        const buf = Buffer.isBuffer(value) ? value : Buffer.from(String(value));
        for (const needle of needles) expect(buf.includes(needle)).toBe(false);
      }
    }
  });

  it("is admin-only and needs registration closed and at least 3 people", async () => {
    await freshEvent(3);
    await expect(generateAssignments(players[1])).rejects.toThrow("Only admins");
    await owner`UPDATE santa.event_settings SET state = 'registration_open'`;
    await expect(generateAssignments(admin)).rejects.toThrow("Close registration");

    await freshEvent(2);
    await expect(generateAssignments(admin)).rejects.toThrow("At least 3 people");
  });

  it("cannot run twice", async () => {
    await freshEvent(4);
    await generateAssignments(admin);
    await expect(generateAssignments(admin)).rejects.toThrow("already been drawn");
    expect(await owner`SELECT 1 FROM santa.assignments`).toHaveLength(4);
  });

  it("concurrent generate requests produce exactly one draw", async () => {
    await freshEvent(5);
    const results = await Promise.allSettled([generateAssignments(admin), generateAssignments(admin), generateAssignments(admin)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await owner`SELECT 1 FROM santa.assignments`).toHaveLength(5);
  });

  it("rolls back completely if the last step fails", async () => {
    await freshEvent(5);
    await owner.unsafe(`
      CREATE FUNCTION santa.test_fail_audit() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN IF NEW.action = 'draw.generated' THEN RAISE EXCEPTION 'injected failure'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER test_fail_audit AFTER INSERT ON santa.audit_log FOR EACH ROW EXECUTE FUNCTION santa.test_fail_audit();
    `).simple();
    try {
      await expect(generateAssignments(admin)).rejects.toThrow();
    } finally {
      await owner.unsafe(`DROP TRIGGER test_fail_audit ON santa.audit_log; DROP FUNCTION santa.test_fail_audit();`).simple();
    }
    expect(await owner`SELECT 1 FROM santa.assignments`).toHaveLength(0);
    expect(await owner`SELECT 1 FROM santa.generations`).toHaveLength(0);
    const [s] = await owner`SELECT state FROM santa.event_settings`;
    expect(s.state).toBe("registration_closed");
    // And it works once the fault is gone.
    await expect(generateAssignments(admin)).resolves.toEqual({ participants: 5 });
  });

  it("rolls back if storing the assignments fails", async () => {
    await freshEvent(4);
    await owner.unsafe(`
      CREATE FUNCTION santa.test_fail_insert() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN RAISE EXCEPTION 'injected failure'; END $$;
      CREATE TRIGGER test_fail_insert BEFORE INSERT ON santa.assignments FOR EACH ROW EXECUTE FUNCTION santa.test_fail_insert();
    `).simple();
    try {
      await expect(generateAssignments(admin)).rejects.toThrow();
    } finally {
      await owner.unsafe(`DROP TRIGGER test_fail_insert ON santa.assignments; DROP FUNCTION santa.test_fail_insert();`).simple();
    }
    expect(await owner`SELECT 1 FROM santa.generations`).toHaveLength(0);
    const [s] = await owner`SELECT state FROM santa.event_settings`;
    expect(s.state).toBe("registration_closed");
  });

  it("respects exclusions when they are switched on", async () => {
    await freshEvent(6);
    const [a, b] = [players[1].id, players[2].id].sort();
    await owner`INSERT INTO santa.exclusions (a_id, b_id) VALUES (${a}, ${b})`;
    await owner`UPDATE santa.event_settings SET exclusions_enabled = true`;
    await generateAssignments(admin);
    for (const p of await storedPairs()) expect([p.santa, p.child].sort()).not.toEqual([a, b]);
    await owner`DELETE FROM santa.exclusions`;
  });

  it("audits the draw with counts only", async () => {
    await freshEvent(4);
    await generateAssignments(admin);
    const [entry] = await owner`
      SELECT action, target_user_id, metadata FROM santa.audit_log
      WHERE actor_id = ${admin.id} AND action = 'draw.generated'`;
    expect(entry).toEqual({ action: "draw.generated", target_user_id: null, metadata: { participants: 4, exclusions: 0 } });
  });
});

describe("spin", () => {
  beforeEach(async () => {
    await freshEvent(5);
  });

  it("is refused before the draw", async () => {
    await expect(spin(players[1])).rejects.toThrow("haven't been drawn");
    expect(await getMission(players[1])).toEqual({ kind: "not_drawn", state: "registration_closed" });
  });

  it("reveals the Child once and returns the same Child forever after", async () => {
    await generateAssignments(admin);
    const me = players[1];
    expect(await getMission(me)).toEqual({ kind: "ready_to_spin", assignmentChanged: false });

    const first = await spin(me);
    expect(first.firstReveal).toBe(true);
    const [{ spun_at }] = await owner`SELECT spun_at FROM santa.assignments WHERE spun_at IS NOT NULL`;

    const again = await spin(me);
    expect(again).toEqual({ ...first, firstReveal: false });
    const mission = await getMission(me);
    expect(mission).toEqual({ kind: "revealed", child: first.child });
    const rows = await owner`SELECT spun_at FROM santa.assignments WHERE spun_at IS NOT NULL`;
    expect(rows).toEqual([{ spun_at }]); // unchanged by later calls
  });

  it("concurrent spins (double-click, two browsers) give one reveal and the same Child", async () => {
    await generateAssignments(admin);
    const results = await Promise.all(Array.from({ length: 10 }, () => spin(players[2])));
    expect(results.filter((r) => r.firstReveal)).toHaveLength(1);
    expect(new Set(results.map((r) => r.child.displayName)).size).toBe(1);
  });

  it("everyone's Child matches the stored cycle and nobody gets themselves", async () => {
    await generateAssignments(admin);
    const nameOf = new Map(players.map((p) => [p.id, p.displayName]));
    const stored = new Map((await storedPairs()).map((p) => [p.santa, p.child]));
    for (const p of players) {
      const { child } = await spin(p);
      expect(child.displayName).toBe(nameOf.get(stored.get(p.id)!));
      expect(child.displayName).not.toBe(p.displayName);
    }
    const status = await getDrawStatus(admin);
    expect(status.generation?.spunCount).toBe(players.length);
  });

  it("a failed spin is not used up", async () => {
    await generateAssignments(admin);
    const me = players[3];
    const tag = assignmentTag("santa", await activeGenerationId(), me.id);
    const [row] = await owner<{ id: string; child_ct: Buffer }[]>`SELECT id, child_ct FROM santa.assignments WHERE santa_tag = ${tag}`;

    await owner`UPDATE santa.assignments SET child_ct = ${Buffer.alloc(40)} WHERE id = ${row.id}`;
    const err = await spin(me).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    for (const p of players) expect((err as Error).message).not.toContain(p.id);
    const [after] = await owner`SELECT spun_at FROM santa.assignments WHERE id = ${row.id}`;
    expect(after.spun_at).toBeNull();

    await owner`UPDATE santa.assignments SET child_ct = ${row.child_ct} WHERE id = ${row.id}`;
    expect((await spin(me)).firstReveal).toBe(true);
  });

  it("someone who joined after the draw is not in it", async () => {
    await generateAssignments(admin);
    const late = await makeUser(owner);
    await expect(spin(late)).rejects.toThrow("not part of this draw");
    expect(await getMission(late)).toEqual({ kind: "not_in_draw" });
  });

  it("pending and must-change-password accounts cannot spin", async () => {
    await generateAssignments(admin);
    await expect(spin({ ...players[1], status: "pending" })).rejects.toThrow("can't do that yet");
    await expect(spin({ ...players[1], mustChangePassword: true })).rejects.toThrow("can't do that yet");
  });

  it("shows the Child's wishlist without hidden items", async () => {
    await generateAssignments(admin);
    const stored = new Map((await storedPairs()).map((p) => [p.santa, p.child]));
    const me = players[1];
    const child = players.find((p) => p.id === stored.get(me.id))!;
    await addItem(child, { text: "Visible idea", priority: "1" });
    await addItem(child, { text: "Hidden idea", priority: "2" });
    const hidden = (await listMyItems(child)).find((i) => i.text === "Hidden idea")!;
    await setItemHidden(admin, hidden.id, true);

    const { child: view } = await spin(me);
    expect(view.items.map((i) => i.text)).toEqual(["Visible idea"]);
    expect(Object.keys(view).sort()).toEqual(["displayName", "isRemote", "items"]);
  });

  it("after the Big Reveal you can see your Child but no longer spin", async () => {
    await generateAssignments(admin);
    await owner`UPDATE santa.event_settings SET state = 'revealed'`;
    await expect(spin(players[1])).rejects.toThrow("Spinning has closed");
    expect((await getMission(players[1])).kind).toBe("revealed");
  });

  it("the wheel lists every other member", async () => {
    const names = await wheelNames(players[1]);
    expect(names).toHaveLength(players.length - 1);
    expect(names).not.toContain(players[1].displayName);
  });
});

describe("lock, reset and admin status", () => {
  beforeEach(async () => {
    await freshEvent(4);
  });

  it("registration can be closed and reopened by admins only", async () => {
    await owner`UPDATE santa.event_settings SET state = 'registration_open'`;
    await expect(setRegistrationOpen(players[1], false)).rejects.toThrow("Only admins");
    await setRegistrationOpen(admin, false);
    await expect(setRegistrationOpen(admin, false)).rejects.toThrow("moved on");
    await setRegistrationOpen(admin, true);
    const [s] = await owner`SELECT state FROM santa.event_settings`;
    expect(s.state).toBe("registration_open");
  });

  it("reset needs the typed confirmation, then discards the draw and the spins", async () => {
    await generateAssignments(admin);
    await spin(players[1]);
    await expect(resetAssignments(admin, "reset")).rejects.toThrow("Type RESET");
    await resetAssignments(admin, "RESET");

    expect(await owner`SELECT 1 FROM santa.assignments`).toHaveLength(0);
    expect(await getMission(players[1])).toEqual({ kind: "not_drawn", state: "registration_closed" });
    const [entry] = await owner`SELECT metadata FROM santa.audit_log WHERE action = 'draw.reset' AND actor_id = ${admin.id}`;
    expect(entry.metadata).toEqual({ alreadySpun: 1 });

    // A new draw can be made and spun afresh.
    await generateAssignments(admin);
    expect((await spin(players[1])).firstReveal).toBe(true);
  });

  it("after Lock, spinning still works but reset is blocked", async () => {
    await generateAssignments(admin);
    await expect(lockAssignments(players[1])).rejects.toThrow("Only admins");
    await lockAssignments(admin);
    await expect(lockAssignments(admin)).rejects.toThrow("moved on");
    await expect(resetAssignments(admin, "RESET")).rejects.toThrow("Emergency Access");
    expect((await spin(players[2])).firstReveal).toBe(true);
    expect((await getDrawStatus(admin)).generation?.lockedAt).toBeInstanceOf(Date);
  });

  it("admin status has counts and states only, no pairs or names", async () => {
    await generateAssignments(admin);
    await spin(players[1]);
    const status = await getDrawStatus(admin);
    expect(Object.keys(status).sort()).toEqual(["activeCount", "generation", "pendingCount", "state"]);
    expect(Object.keys(status.generation!).sort()).toEqual(["createdAt", "lockedAt", "participantCount", "spunCount"]);
    expect(status).toMatchObject({ state: "generated", activeCount: 4, generation: { participantCount: 4, spunCount: 1 } });
    const json = JSON.stringify(status);
    for (const p of players) {
      expect(json).not.toContain(p.id);
      expect(json).not.toContain(p.displayName);
    }
    await expect(getDrawStatus(players[1])).rejects.toThrow("Only admins");
  });
});
