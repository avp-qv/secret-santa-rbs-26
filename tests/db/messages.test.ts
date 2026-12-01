import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type postgres from "postgres";
import { listReports, resolveReport } from "@/lib/server/admin/moderation";
import type { SessionUser } from "@/lib/server/auth/sessions";
import { generateAssignments } from "@/lib/server/draw/admin";
import { spin } from "@/lib/server/draw/mission";
import {
  dismissNotice,
  getNotices,
  getThread,
  markThreadRead,
  messageQuota,
  MESSAGE_MAX,
  reportMessage,
  sendMessage,
  sentCount,
  unreadCount,
} from "@/lib/server/messages";
import { closeAppDb, ownerSql } from "../helpers/db";
import { freshEvent, resetEvent, storedPairs } from "../helpers/draw";
import { makeUser } from "../helpers/users";

let owner: postgres.Sql;
let admin: SessionUser;
let players: SessionUser[];
/** child id -> santa id, from the decrypted draw. */
let santaOf: Map<string, string>;

// The caller's thread with their Santa / with their Child.
const getOutbox = (u: SessionUser) => getThread(u, "santa");
const getInbox = (u: SessionUser) => getThread(u, "child");
const markInboxRead = (u: SessionUser) => markThreadRead(u, "child");

const byId = (id: string) => players.find((p) => p.id === id)!;
const santaFor = (child: SessionUser) => byId(santaOf.get(child.id)!);

beforeAll(() => {
  owner = ownerSql();
});

afterAll(async () => {
  await resetEvent(owner);
  await owner.end();
  await closeAppDb();
});

async function drawn(n = 5) {
  ({ admin, players } = await freshEvent(owner, n));
  await generateAssignments(admin);
  const pairs = await storedPairs(owner);
  santaOf = new Map(pairs.map((p) => [p.child, p.santa]));
}

describe("sending", () => {
  it("is closed before names are drawn", async () => {
    ({ admin, players } = await freshEvent(owner, 4));
    await expect(sendMessage(players[1], "Hello Santa")).rejects.toThrow("once names are drawn");
    expect(await getOutbox(players[1])).toEqual({ kind: "not_drawn" });
    expect(await getInbox(players[1])).toEqual({ kind: "not_drawn" });
  });

  it("validates and cleans the text, keeping line breaks", async () => {
    await drawn();
    const me = players[1];
    await expect(sendMessage(me, "   \n  ")).rejects.toThrow("Please write a message.");
    await expect(sendMessage(me, null)).rejects.toThrow("Please write a message.");
    await expect(sendMessage(me, "x".repeat(MESSAGE_MAX + 1))).rejects.toThrow(/under 1000/);

    await sendMessage(me, "  Hi Santa!\r\n\r\n\r\n\r\nI like\ttea  \u200Band cake.\u0007  ");
    const out = await getOutbox(me);
    expect(out.kind === "ok" && out.messages.map((m) => m.body)).toEqual(["Hi Santa!\n\nI like tea and cake."]);
  });

  it("always goes to the sender's own Santa, and only that Santa can read it", async () => {
    await drawn(6);
    const sender = players[2];
    await sendMessage(sender, "Only for my Santa");

    for (const p of players) await spin(p);
    for (const p of players) {
      const inbox = await getInbox(p);
      const bodies = inbox.kind === "ok" ? inbox.messages.map((m) => m.body) : [];
      if (p.id === santaFor(sender).id) expect(bodies).toEqual(["Only for my Santa"]);
      else expect(bodies).toEqual([]);
    }
  });

  it("stores neither the text nor any user id in readable or binary form", async () => {
    await drawn();
    const body = "My secret wish is a red bicycle";
    await sendMessage(players[1], body);
    const rows = await owner<Record<string, unknown>[]>`SELECT * FROM santa.messages`;
    expect(Object.keys(rows[0]).sort()).toEqual(
      ["assignment_id", "assignment_version", "body_ct", "created_at", "from_santa", "hidden_at", "id", "key_version", "read_at"].sort(),
    );
    const needles = [Buffer.from(body), Buffer.from("secret wish"), ...players.flatMap((p) => [Buffer.from(p.id), Buffer.from(p.id.replaceAll("-", ""), "hex")])];
    for (const row of rows) {
      for (const value of Object.values(row)) {
        const buf = Buffer.isBuffer(value) ? value : Buffer.from(String(value));
        for (const n of needles) expect(buf.includes(n)).toBe(false);
      }
    }
  });

  it("is rate-limited", async () => {
    await drawn();
    for (let i = 0; i < 10; i++) await sendMessage(players[3], `Message ${i}`);
    await expect(sendMessage(players[3], "One too many")).rejects.toThrow(/a lot of messages/);
  });

  it("someone who isn't in the draw has no Santa to message", async () => {
    await drawn();
    const late = await makeUser(owner);
    await expect(sendMessage(late, "Hi")).rejects.toThrow("not part of this draw");
    expect(await getOutbox(late)).toEqual({ kind: "not_in_draw" });
  });

  it("closes at the Big Reveal, but history stays readable", async () => {
    await drawn();
    const me = players[1];
    await sendMessage(me, "Before the reveal");
    await owner`UPDATE santa.event_settings SET state = 'revealed'`;
    await expect(sendMessage(me, "After")).rejects.toThrow("Messaging has closed");
    const out = await getOutbox(me);
    expect(out).toMatchObject({ kind: "ok", canSend: false });
    const inbox = await getInbox(santaFor(me));
    expect(inbox.kind === "ok" && inbox.messages.map((m) => m.body)).toEqual(["Before the reveal"]);
  });
});

describe("what each side sees", () => {
  beforeEach(async () => {
    await drawn();
  });

  it("the sender sees their own messages with no delivery or read information", async () => {
    const me = players[1];
    await sendMessage(me, "First");
    await sendMessage(me, "Second");
    const santa = santaFor(me);
    await spin(santa);
    await getInbox(santa); // the Santa reads them

    const out = await getOutbox(me);
    expect(out.kind).toBe("ok");
    if (out.kind !== "ok") return;
    expect(out.messages.map((m) => m.body)).toEqual(["First", "Second"]);
    for (const m of out.messages) {
      expect(Object.keys(m).sort()).toEqual(["body", "createdAt", "fromPreviousChild", "hidden", "id", "isNew", "mine", "reported"]);
      expect(m).toMatchObject({ mine: true, isNew: false, reported: false });
    }
    // Nobody else's messages show up.
    await sendMessage(players[2], "Someone else's");
    const again = await getOutbox(me);
    expect(again.kind === "ok" && again.messages).toHaveLength(2);
  });

  it("the checklist count is the sender's own outbox, nothing more", async () => {
    const me = players[1];
    expect(await sentCount(me)).toBe(0);
    await sendMessage(me, "One");
    await sendMessage(me, "Two");
    await sendMessage(players[2], "Someone else's");
    expect(await sentCount(me)).toBe(2);
    // Per sender: receiving messages as a Santa doesn't count as sending.
    const counts = await Promise.all(players.map((p) => sentCount(p)));
    expect(counts.reduce((a, b) => a + b, 0)).toBe(3);
    const out = await getOutbox(me);
    expect(out.kind === "ok" && out.messages.length).toBe(await sentCount(me));
  });

  it("the Santa must spin before reading, then sees anonymous messages and they get marked read", async () => {
    const child = players[1];
    const santa = santaFor(child);
    await sendMessage(child, "Hello from your Child");
    expect(await getInbox(santa)).toEqual({ kind: "spin_first", waiting: 1 });
    expect(await unreadCount(santa)).toBe(1);

    await spin(santa);
    const first = await getInbox(santa);
    expect(first.kind).toBe("ok");
    if (first.kind !== "ok") return;
    expect(first.messages).toHaveLength(1);
    expect(first.messages[0]).toMatchObject({ body: "Hello from your Child", mine: false, isNew: true, fromPreviousChild: false, reported: false });
    expect(Object.keys(first.messages[0]).sort()).toEqual(["body", "createdAt", "fromPreviousChild", "hidden", "id", "isNew", "mine", "reported"]);

    // No sender identity anywhere in the payload.
    const json = JSON.stringify(first);
    expect(json).not.toContain(child.id);
    expect(json).not.toContain(child.username);
    expect(json).not.toContain(child.displayName);

    const second = await getInbox(santa);
    expect(second.kind === "ok" && second.messages[0].isNew).toBe(true); // viewing alone changes nothing
    expect(await unreadCount(santa)).toBe(1);

    await markInboxRead(child); // the sender can't mark their Santa's inbox
    expect(await unreadCount(santa)).toBe(1);
    await markInboxRead(santa);
    const third = await getInbox(santa);
    expect(third.kind === "ok" && third.messages[0].isNew).toBe(false);
    expect(await unreadCount(santa)).toBe(0);
  });

  it("if the Santa's Child changes, the new Child can't see the old Child's messages", async () => {
    const child = players[1];
    const santa = santaFor(child);
    await sendMessage(child, "Written by the first Child");
    await spin(santa);
    // Simulate a re-link of this Santa's row (what drop-out / late join will do).
    await owner`
      UPDATE santa.assignments SET version = version + 1
      WHERE id = (SELECT assignment_id FROM santa.messages LIMIT 1)`;

    const out = await getOutbox(child);
    expect(out.kind === "ok" && out.messages).toEqual([]);
    const inbox = await getInbox(santa);
    expect(inbox.kind === "ok" && inbox.messages[0]).toMatchObject({ body: "Written by the first Child", fromPreviousChild: true });
  });
});

describe("reports and moderation", () => {
  let child: SessionUser;
  let santa: SessionUser;
  let messageId: string;

  beforeEach(async () => {
    await drawn();
    child = players[1];
    santa = santaFor(child);
    await sendMessage(child, "Something rude");
    await spin(santa);
    const inbox = await getInbox(santa);
    messageId = inbox.kind === "ok" ? inbox.messages[0].id : "";
  });

  it("only the recipient can report a message, and reporting twice is harmless", async () => {
    const stranger = players.find((p) => p.id !== santa.id && p.id !== child.id)!;
    await expect(reportMessage(stranger, messageId, "nope")).rejects.toThrow("no longer exists");
    await expect(reportMessage(child, messageId, "nope")).rejects.toThrow("no longer exists");
    await reportMessage(santa, messageId, "Not nice");
    await reportMessage(santa, messageId, "Still not nice");
    const reports = await owner`SELECT * FROM santa.message_reports`;
    expect(reports).toHaveLength(1);
    const inbox = await getInbox(santa);
    expect(inbox.kind === "ok" && inbox.messages[0].reported).toBe(true);
  });

  it("admins see the text and times only, never who sent or received it", async () => {
    await reportMessage(santa, messageId, "Not nice");
    // Admins play too, so the drawn Santa may be the admin: check with a non-admin.
    await expect(listReports(players.find((p) => p.role !== "admin")!)).rejects.toThrow("Only admins");
    const [report] = await listReports(admin);
    expect(report).toMatchObject({ body: "Something rude", reason: "Not nice", status: "open", messageHidden: false });
    expect(Object.keys(report).sort()).toEqual(["body", "id", "messageHidden", "reason", "reportedAt", "sentAt", "status"]);
    const json = JSON.stringify(report);
    for (const p of players) {
      expect(json).not.toContain(p.id);
      expect(json).not.toContain(p.displayName);
    }
  });

  it("dismiss keeps the message", async () => {
    await reportMessage(santa, messageId, "");
    const [report] = await listReports(admin);
    await resolveReport(admin, { reportId: report.id, action: "dismiss" });
    expect((await listReports(admin))[0].status).toBe("dismissed");
    const inbox = await getInbox(santa);
    expect(inbox.kind === "ok" && inbox.messages).toHaveLength(1);
  });

  it("hide removes it from the inbox; the sender sees it marked hidden", async () => {
    await reportMessage(santa, messageId, "");
    const [report] = await listReports(admin);
    await resolveReport(admin, { reportId: report.id, action: "hide" });
    const inbox = await getInbox(santa);
    expect(inbox.kind === "ok" && inbox.messages).toEqual([]);
    const out = await getOutbox(child);
    expect(out.kind === "ok" && out.messages[0].hidden).toBe(true);
    expect(await getNotices(child)).toEqual([]);
  });

  it("hide and warn reaches the sender privately; the audit log names nobody", async () => {
    await reportMessage(santa, messageId, "");
    const [report] = await listReports(admin);
    await resolveReport(admin, { reportId: report.id, action: "hide_and_warn" });

    const notices = await getNotices(child);
    expect(notices).toHaveLength(1);
    expect(notices[0].kind).toBe("moderation_warning");
    for (const p of players.filter((p) => p.id !== child.id)) expect(await getNotices(p)).toEqual([]);

    const audit = await owner`
      SELECT action, target_user_id, target_label, metadata FROM santa.audit_log
      WHERE actor_id = ${admin.id} AND action LIKE 'message.%' ORDER BY id`;
    expect(audit.map((a) => a.action)).toEqual(["message.hidden", "message.sender_warned"]);
    for (const a of audit) expect([a.target_user_id, a.target_label, a.metadata]).toEqual([null, null, {}]);

    await dismissNotice(santa, notices[0].id); // not theirs: no effect
    expect(await getNotices(child)).toHaveLength(1);
    await dismissNotice(child, notices[0].id);
    expect(await getNotices(child)).toEqual([]);
  });

  it("can't warn a sender whose assignment changed, and changes nothing in that case", async () => {
    await reportMessage(santa, messageId, "");
    const [report] = await listReports(admin);
    await owner`UPDATE santa.assignments SET version = version + 1 WHERE id = (SELECT assignment_id FROM santa.messages WHERE id = ${messageId})`;
    await expect(resolveReport(admin, { reportId: report.id, action: "hide_and_warn" })).rejects.toThrow("can no longer be warned");
    expect((await listReports(admin))[0]).toMatchObject({ status: "open", messageHidden: false });
    await resolveReport(admin, { reportId: report.id, action: "hide" });
    expect((await listReports(admin))[0].messageHidden).toBe(true);
  });

  it("rejects unknown actions and reports", async () => {
    await expect(resolveReport(admin, { reportId: "x", action: "hide" })).rejects.toThrow("Unknown report");
    await expect(resolveReport(admin, { reportId: messageId, action: "delete_everything" })).rejects.toThrow("Unknown report");
    await expect(resolveReport(admin, { reportId: "00000000-0000-4000-8000-000000000000", action: "hide" })).rejects.toThrow("no longer exists");
  });
});

describe("Santa replies to their Child", () => {
  let child: SessionUser;
  let santa: SessionUser;

  beforeEach(async () => {
    await drawn();
    child = players[1];
    santa = santaFor(child);
  });

  it("needs the spin first, and only reaches the Santa's own Child", async () => {
    await expect(sendMessage(santa, "Hello Child", "child")).rejects.toThrow("Spin the wheel first");
    await spin(santa);
    await sendMessage(santa, "Hello Child", "child");

    for (const p of players) {
      const t = await getOutbox(p);
      const bodies = t.kind === "ok" ? t.messages.map((m) => m.body) : [];
      expect(bodies).toEqual(p.id === child.id ? ["Hello Child"] : []);
    }
    await expect(sendMessage(santa, "Hi", "somebody")).rejects.toThrow("Unknown conversation");
  });

  it("is one two-sided thread: each side sees its own messages as mine, with no identity or read info", async () => {
    await spin(santa);
    await sendMessage(child, "Hint: I like tea");
    await sendMessage(santa, "Thanks, noted!", "child");

    const asChild = await getOutbox(child);
    const asSanta = await getInbox(santa);
    if (asChild.kind !== "ok" || asSanta.kind !== "ok") throw new Error("expected threads");
    expect(asChild.messages.map((m) => [m.body, m.mine])).toEqual([["Hint: I like tea", true], ["Thanks, noted!", false]]);
    expect(asSanta.messages.map((m) => [m.body, m.mine])).toEqual([["Hint: I like tea", false], ["Thanks, noted!", true]]);
    // Only the other person's messages can be new, and only my own can be hidden.
    expect(asChild.messages.map((m) => m.isNew)).toEqual([false, true]);
    expect(asSanta.messages.map((m) => m.isNew)).toEqual([true, false]);
    const json = JSON.stringify([asChild, asSanta]);
    for (const p of [child, santa]) {
      expect(json).not.toContain(p.id);
      expect(json).not.toContain(p.username);
    }
  });

  it("unread counts and marking read are per recipient", async () => {
    await spin(santa);
    await sendMessage(santa, "A reply", "child");
    expect(await unreadCount(child)).toBe(1);
    expect(await unreadCount(santa)).toBe(0);

    await markThreadRead(santa, "child"); // the sender can't mark the Child's side
    await markThreadRead(child, "child");
    expect(await unreadCount(child)).toBe(1);
    await markThreadRead(child, "santa");
    expect(await unreadCount(child)).toBe(0);
  });

  it("a new Child never sees the earlier thread; the Santa sees it labelled", async () => {
    await spin(santa);
    await sendMessage(santa, "To the first Child", "child");
    await owner`UPDATE santa.assignments SET version = version + 1 WHERE id = (SELECT assignment_id FROM santa.messages LIMIT 1)`;

    const asChild = await getOutbox(child);
    expect(asChild.kind === "ok" && asChild.messages).toEqual([]);
    const asSanta = await getInbox(santa);
    expect(asSanta.kind === "ok" && asSanta.messages[0]).toMatchObject({ body: "To the first Child", mine: true, fromPreviousChild: true });
    expect(await unreadCount(child)).toBe(0);
  });

  it("the Child can report it; hide and warn reaches the Santa, not the Child", async () => {
    await spin(santa);
    await sendMessage(santa, "Something rude", "child");
    const thread = await getOutbox(child);
    const messageId = thread.kind === "ok" ? thread.messages[0].id : "";

    await expect(reportMessage(santa, messageId, "nope")).rejects.toThrow("no longer exists"); // not the recipient
    await reportMessage(child, messageId, "Not nice");
    const [report] = await listReports(admin);
    await resolveReport(admin, { reportId: report.id, action: "hide_and_warn" });

    const after = await getOutbox(child);
    expect(after.kind === "ok" && after.messages).toEqual([]);
    const mine = await getInbox(santa);
    expect(mine.kind === "ok" && mine.messages[0]).toMatchObject({ mine: true, hidden: true });
    expect(await getNotices(santa)).toHaveLength(1);
    expect(await getNotices(child)).toEqual([]);
  });

  it("closes at the Big Reveal, but history stays readable", async () => {
    await spin(santa);
    await sendMessage(santa, "Before the reveal", "child");
    await owner`UPDATE santa.event_settings SET state = 'revealed'`;
    await expect(sendMessage(santa, "After", "child")).rejects.toThrow("Messaging has closed");
    const t = await getOutbox(child);
    expect(t.kind === "ok" && t.messages.map((m) => m.body)).toEqual(["Before the reveal"]);
  });
});

describe("message quota", () => {
  it("counts down across both chats and tells the sender when to try again", async () => {
    await drawn();
    const me = players[1];
    await spin(me);
    expect(await messageQuota(me)).toMatchObject({ left: 10, limit: 10, window: "hour" });
    await sendMessage(me, "One");
    await sendMessage(me, "Two", "child");
    expect(await messageQuota(me)).toMatchObject({ left: 8, window: "hour" });
    expect(await messageQuota(players[2])).toMatchObject({ left: 10 }); // per person

    for (let i = 0; i < 8; i++) await sendMessage(me, `More ${i}`);
    const empty = await messageQuota(me);
    expect(empty.left).toBe(0);
    expect(empty.resetsInSeconds).toBeGreaterThan(0);
    await expect(sendMessage(me, "Too many")).rejects.toThrow(/a lot of messages.*in about \d+ min/);
    expect((await messageQuota(me)).left).toBe(0); // a refused attempt never goes negative
    const out = await getOutbox(me);
    expect(out.kind === "ok" && out.messages).toHaveLength(9); // 'One' + 8 to the Santa; 'Two' went to the Child
  });
});
