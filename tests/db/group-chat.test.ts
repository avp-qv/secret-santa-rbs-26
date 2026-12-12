import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type postgres from "postgres";
import type { SessionUser } from "@/lib/server/auth/sessions";
import { deleteGroupMessage, getGroupChat, groupChatToken, sendGroupMessage, GROUP_MESSAGE_MAX } from "@/lib/server/group-chat";
import { closeAppDb, ownerSql } from "../helpers/db";
import { freshEvent, resetEvent } from "../helpers/draw";
import { makeUser } from "../helpers/users";

let owner: postgres.Sql;
let admin: SessionUser;
let a: SessionUser;
let b: SessionUser;

beforeAll(() => {
  owner = ownerSql();
});

afterAll(async () => {
  await owner`DELETE FROM santa.group_messages`;
  await resetEvent(owner);
  await owner.end();
  await closeAppDb();
});

beforeEach(async () => {
  ({ admin, players: [, a, b] } = await freshEvent(owner, 3).then((e) => ({ admin: e.admin, players: e.players })));
  await owner`DELETE FROM santa.group_messages`;
  await owner`DELETE FROM santa.rate_limits`;
});

describe("group chat", () => {
  it("shows messages oldest first, flags mine and lists the members to mention", async () => {
    await sendGroupMessage(a, "Hello everyone!");
    await sendGroupMessage(b, "Hi @" + a.username);
    const { messages, members } = await getGroupChat(a);
    expect(messages.map((m) => m.body)).toEqual(["Hello everyone!", `Hi @${a.username}`]);
    expect(messages.map((m) => m.mine)).toEqual([true, false]);
    expect(messages[1].author.username).toBe(b.username);
    expect(members.map((m) => m.username).sort()).toEqual([admin.username, a.username, b.username].sort());
    expect(members.find((m) => m.isMe)?.username).toBe(a.username);
  });

  it("works in every event state, since it never touches the draw", async () => {
    for (const state of ["registration_open", "locked", "revealed"]) {
      await owner`UPDATE santa.event_settings SET state = ${state}`;
      await expect(sendGroupMessage(a, `state ${state}`)).resolves.toBeUndefined();
    }
  });

  it("rejects empty and too long messages, and keeps markup as plain text", async () => {
    await expect(sendGroupMessage(a, "   ")).rejects.toThrow("Please write a message");
    await expect(sendGroupMessage(a, undefined)).rejects.toThrow("Please write a message");
    await expect(sendGroupMessage(a, "x".repeat(GROUP_MESSAGE_MAX + 1))).rejects.toThrow("under");
    await sendGroupMessage(a, "<b>hi</b>");
    expect((await getGroupChat(a)).messages[0].body).toBe("<b>hi</b>");
  });

  it("only lets active members read and write", async () => {
    const pending = await makeUser(owner, { status: "pending" });
    await expect(sendGroupMessage(pending, "hi")).rejects.toThrow("can't do that yet");
    await expect(getGroupChat(pending)).rejects.toThrow("can't do that yet");
    await expect(groupChatToken(pending)).rejects.toThrow("can't do that yet");
  });

  it("limits how fast one person can send", async () => {
    for (let i = 0; i < 10; i++) await sendGroupMessage(a, `m${i}`);
    await expect(sendGroupMessage(a, "one too many")).rejects.toThrow("Slow down");
    await expect(sendGroupMessage(b, "someone else is fine")).resolves.toBeUndefined();
  });

  it("lets authors delete their own messages but not other people's", async () => {
    await sendGroupMessage(a, "mine");
    await sendGroupMessage(b, "theirs");
    const [mine, theirs] = (await getGroupChat(a)).messages;
    await expect(deleteGroupMessage(a, theirs.id)).rejects.toThrow("already gone");
    await deleteGroupMessage(a, mine.id);
    expect((await getGroupChat(a)).messages.map((m) => m.body)).toEqual(["theirs"]);
    await expect(deleteGroupMessage(a, "not-an-id")).rejects.toThrow("already gone");
  });

  it("lets an admin delete any message and audits it without the text", async () => {
    await sendGroupMessage(a, "secret words");
    const [m] = (await getGroupChat(admin)).messages;
    await deleteGroupMessage(admin, m.id);
    expect((await getGroupChat(admin)).messages).toEqual([]);
    const audit = await owner<{ target_user_id: string; metadata: unknown }[]>`
      SELECT target_user_id, metadata FROM santa.audit_log WHERE action = 'group.message_deleted' AND actor_id = ${admin.id}`;
    expect(audit).toHaveLength(1);
    expect(audit[0].target_user_id).toBe(a.id);
    expect(JSON.stringify(audit[0].metadata ?? {})).not.toContain("secret words");
  });

  it("does not audit people deleting their own messages", async () => {
    await sendGroupMessage(a, "oops");
    await deleteGroupMessage(a, (await getGroupChat(a)).messages[0].id);
    const audit = await owner`SELECT 1 FROM santa.audit_log WHERE action = 'group.message_deleted' AND actor_id = ${a.id}`;
    expect(audit).toHaveLength(0);
  });

  it("changes the poll token when the chat changes", async () => {
    const before = await groupChatToken(a);
    await sendGroupMessage(b, "ping");
    expect(await groupChatToken(a)).not.toBe(before);
  });
});
