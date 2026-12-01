import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type postgres from "postgres";
import { listAudit } from "@/lib/server/admin/audit-log";
import {
  CONFIRMATION_PHRASE,
  decideRequest,
  dismissAdminNotices,
  emergencyReset,
  getAdminNotices,
  listRequests,
  requestAccess,
  viewAccess,
} from "@/lib/server/admin/break-glass";
import type { SessionUser } from "@/lib/server/auth/sessions";
import { generateAssignments, lockAssignments, resetAssignments } from "@/lib/server/draw/admin";
import { dropOut } from "@/lib/server/draw/changes";
import { closeAppDb, ownerSql } from "../helpers/db";
import { freshEvent, resetEvent, storedPairs } from "../helpers/draw";
import { makeUser } from "../helpers/users";

let owner: postgres.Sql;
let admin: SessionUser; // the requester
let second: SessionUser; // the approver
let players: SessionUser[];

beforeAll(() => {
  owner = ownerSql();
});

afterAll(async () => {
  await owner`DELETE FROM santa.break_glass_requests`;
  await resetEvent(owner);
  await owner.end();
  await closeAppDb();
});

beforeEach(async () => {
  await owner`DELETE FROM santa.break_glass_requests`;
  ({ admin, players } = await freshEvent(owner, 5));
  second = await makeUser(owner, { role: "admin", displayName: "Second Admin" });
  players.push(second);
  await generateAssignments(admin);
});

const ask = (who: SessionUser, target: SessionUser | null, scope: "santa" | "child" | "reset", reason = "Gift delivery problem for a remote colleague") =>
  requestAccess(who, { scope, targetId: target?.id ?? null, reason, confirmation: CONFIRMATION_PHRASE });

async function latestRequestId(): Promise<string> {
  const [r] = await owner<{ id: string }[]>`SELECT id FROM santa.break_glass_requests ORDER BY created_at DESC LIMIT 1`;
  return r.id;
}

describe("requesting", () => {
  it("needs the exact confirmation phrase, a real reason, and an admin", async () => {
    const target = players[1];
    await expect(requestAccess(admin, { scope: "child", targetId: target.id, reason: "Needed for delivery", confirmation: "yes" })).rejects.toThrow(
      "Type the confirmation exactly",
    );
    await expect(ask(admin, target, "child", "too short")).rejects.toThrow("at least 10 characters");
    await expect(ask(players[1], players[2], "child")).rejects.toThrow("Only admins");
    await expect(requestAccess(admin, { scope: "everything", targetId: target.id, reason: "x".repeat(20), confirmation: CONFIRMATION_PHRASE })).rejects.toThrow(
      "Choose what you need",
    );
  });

  it("can't target yourself or someone outside the draw", async () => {
    await expect(ask(admin, admin, "santa")).rejects.toThrow("your own pairing");
    const outsider = await makeUser(owner, { status: "pending" });
    await expect(ask(admin, outsider, "santa")).rejects.toThrow("isn't in the current draw");
  });

  it("with a second admin it waits for approval, and the other admin is notified", async () => {
    expect(await ask(admin, players[1], "child")).toEqual({ needsApproval: true });
    expect(await getAdminNotices(second)).toHaveLength(1);
    expect(await getAdminNotices(admin)).toHaveLength(0);
    await dismissAdminNotices(second);
    expect(await getAdminNotices(second)).toHaveLength(0);

    const id = await latestRequestId();
    await expect(viewAccess(admin, id)).rejects.toThrow("Waiting for another admin");
    await expect(decideRequest(admin, id, true)).rejects.toThrow("Another admin has to decide");
  });
});

describe("approved access", () => {
  it("reveals exactly one answer, only to the requester, and audits it without the answer", async () => {
    const pairs = await storedPairs(owner);
    const target = players[2];
    const child = players.find((p) => p.id === pairs.find((x) => x.santa === target.id)!.child)!;
    const santa = players.find((p) => p.id === pairs.find((x) => x.child === target.id)!.santa)!;

    await ask(admin, target, "child");
    const childReq = await latestRequestId();
    await decideRequest(second, childReq, true);
    const revealed = await viewAccess(admin, childReq);
    expect(revealed).toMatchObject({ targetName: target.displayName, scope: "child", answerName: child.displayName });
    expect(Object.keys(revealed).sort()).toEqual(["answerName", "expiresAt", "scope", "targetName"]);
    await expect(viewAccess(second, childReq)).rejects.toThrow("Only the admin who asked");

    await ask(admin, target, "santa");
    const santaReq = await latestRequestId();
    await decideRequest(second, santaReq, true);
    expect((await viewAccess(admin, santaReq)).answerName).toBe(santa.displayName);

    // The audit has who/when/why/whom, never the answer. (The log is append-only and
    // shared across tests, so look only at this test's freshly created admins.)
    const audit = await owner<Record<string, unknown>[]>`
      SELECT * FROM santa.audit_log
      WHERE action LIKE 'break_glass.%' AND actor_id IN (${admin.id}, ${second.id}) ORDER BY id`;
    expect(audit.map((a) => a.action)).toEqual([
      "break_glass.requested",
      "break_glass.approved",
      "break_glass.viewed",
      "break_glass.requested",
      "break_glass.approved",
      "break_glass.viewed",
    ]);
    const viewed = audit.find((a) => a.action === "break_glass.viewed")!;
    expect(viewed).toMatchObject({ actor_id: admin.id, target_user_id: target.id, reason: "Gift delivery problem for a remote colleague" });
    const json = JSON.stringify(audit);
    for (const answer of [child, santa]) {
      if (answer.id === admin.id || answer.id === second.id || answer.id === target.id) continue; // legitimately named as actor/target
      expect(json).not.toContain(answer.id);
      expect(json).not.toContain(answer.displayName);
      expect(json).not.toContain(answer.username);
    }

    // The request rows store no answer either.
    const cols = await owner`SELECT column_name FROM information_schema.columns WHERE table_schema = 'santa' AND table_name = 'break_glass_requests'`;
    expect(cols.map((c) => c.column_name).sort()).toEqual(
      ["approver_id", "created_at", "decided_at", "expires_at", "id", "reason", "requester_id", "scope", "status", "target_user_id", "viewed_at"].sort(),
    );
    // Every use notified the other admin.
    expect((await getAdminNotices(second)).length).toBeGreaterThanOrEqual(4);
  });

  it("expires after the 10-minute window", async () => {
    await ask(admin, players[1], "child");
    const id = await latestRequestId();
    await decideRequest(second, id, true);
    await owner`UPDATE santa.break_glass_requests SET expires_at = now() - interval '1 second' WHERE id = ${id}`;
    await expect(viewAccess(admin, id)).rejects.toThrow("expired");
    expect((await listRequests(admin))[0]).toMatchObject({ status: "expired", canUse: false });
  });

  it("rejected or stale requests can't be used", async () => {
    await ask(admin, players[1], "child");
    const rejected = await latestRequestId();
    await decideRequest(second, rejected, false);
    await expect(viewAccess(admin, rejected)).rejects.toThrow("can't be used");
    await expect(decideRequest(second, rejected, true)).rejects.toThrow("already been decided");

    await ask(admin, players[1], "santa");
    const stale = await latestRequestId();
    await owner`UPDATE santa.break_glass_requests SET created_at = now() - interval '2 hours' WHERE id = ${stale}`;
    await expect(decideRequest(second, stale, true)).rejects.toThrow("expired");
  });

  it("with only one admin, it is approved straight away (and still audited)", async () => {
    await owner`UPDATE santa.users SET role = 'participant' WHERE id = ${second.id}`;
    expect(await ask(admin, players[1], "child")).toEqual({ needsApproval: false });
    const id = await latestRequestId();
    expect((await viewAccess(admin, id)).targetName).toBe(players[1].displayName);
    const [entry] = await owner`SELECT metadata FROM santa.audit_log WHERE action = 'break_glass.requested' ORDER BY id DESC LIMIT 1`;
    expect(entry.metadata).toEqual({ scope: "child", needsApproval: false });
  });

  it("refuses a view if the person has left the draw since", async () => {
    await ask(admin, players[1], "child");
    const id = await latestRequestId();
    await decideRequest(second, id, true);
    await dropOut(admin, players[1].id);
    await expect(viewAccess(admin, id)).rejects.toThrow("no longer in the draw");
  });

  it("the request list never contains an answer", async () => {
    await ask(admin, players[1], "child");
    const id = await latestRequestId();
    await decideRequest(second, id, true);
    const [req] = await listRequests(admin);
    expect(Object.keys(req).sort()).toEqual(
      ["approver", "canApprove", "canUse", "createdAt", "expiresAt", "id", "mine", "reason", "requester", "scope", "status", "target"].sort(),
    );
    expect(req).toMatchObject({ mine: true, canUse: true, canApprove: false, status: "approved" });
    expect((await listRequests(second))[0]).toMatchObject({ mine: false, canUse: false });
  });
});

describe("emergency reset of a locked draw", () => {
  it("normal reset is blocked after Lock; break-glass reset needs approval and RESET", async () => {
    await lockAssignments(admin);
    await expect(resetAssignments(admin, "RESET")).rejects.toThrow("Emergency Access");

    await ask(admin, null, "reset", "Two people swapped teams, the draw must be redone");
    const id = await latestRequestId();
    await expect(emergencyReset(admin, id, "RESET")).rejects.toThrow("Waiting for another admin");
    await decideRequest(second, id, true);
    await expect(viewAccess(admin, id)).rejects.toThrow("something else");
    await expect(emergencyReset(admin, id, "reset")).rejects.toThrow("Type RESET");
    await emergencyReset(admin, id, "RESET");

    const [s] = await owner`SELECT state FROM santa.event_settings`;
    expect(s.state).toBe("registration_closed");
    expect(await owner`SELECT 1 FROM santa.assignments`).toHaveLength(0);
    await expect(emergencyReset(admin, id, "RESET")).rejects.toThrow("can't be used"); // consumed
  });

  it("is only for a locked draw", async () => {
    await expect(ask(admin, null, "reset")).rejects.toThrow("only for a locked draw");
  });
});

describe("audit log viewer", () => {
  it("is admin-only, newest first, and filterable by category", async () => {
    await ask(admin, players[1], "child");
    await expect(listAudit(players[1], undefined)).rejects.toThrow("Only admins");
    const all = await listAudit(admin, undefined, 5);
    expect(all.length).toBeLessThanOrEqual(5);
    expect(Number(all[0].id)).toBeGreaterThan(Number(all.at(-1)!.id));
    // Numeric, not text, order: "9" must not sort above "10".
    const many = (await listAudit(admin, undefined, 100)).map((e) => Number(e.id));
    expect(many.length).toBeGreaterThan(10);
    expect(many).toEqual([...many].sort((a, b) => b - a));
    const bg = await listAudit(admin, "break_glass");
    expect(bg.length).toBeGreaterThan(0);
    for (const e of bg) expect(e.action.startsWith("break_glass.")).toBe(true);
    const bogus = await listAudit(admin, "'; DROP TABLE x; --", 3);
    expect(bogus.length).toBeLessThanOrEqual(3); // unknown category = no filter, nothing injected
  });
});
