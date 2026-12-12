import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type postgres from "postgres";
import type { SessionUser } from "@/lib/server/auth/sessions";
import { deleteThanks, listThanks, postThanks, THANKS_MAX, thanksOpen } from "@/lib/server/thanks";
import { closeAppDb, ownerSql } from "../helpers/db";
import { freshEvent, resetEvent } from "../helpers/draw";
import { makeUser } from "../helpers/users";

let owner: postgres.Sql;
let admin: SessionUser;
let a: SessionUser;
let b: SessionUser;

const setState = (state: string) => owner`UPDATE santa.event_settings SET state = ${state}`;

beforeAll(() => {
  owner = ownerSql();
});

afterAll(async () => {
  await owner`DELETE FROM santa.thanks_notes`;
  await resetEvent(owner);
  await owner.end();
  await closeAppDb();
});

beforeEach(async () => {
  const e = await freshEvent(owner, 3);
  admin = e.admin;
  [, a, b] = e.players;
  await owner`DELETE FROM santa.thanks_notes`;
  await owner`DELETE FROM santa.rate_limits`;
  await setState("locked");
});

describe("thanks wall", () => {
  it("opens once names are drawn and stays open after the reveal", async () => {
    for (const [state, open] of [["registration_open", false], ["registration_closed", false], ["generated", true], ["locked", true], ["revealed", true]] as const) {
      await setState(state);
      expect(await thanksOpen(), state).toBe(open);
    }
    await setState("registration_closed");
    await expect(postThanks(a, "Thanks!")).rejects.toThrow("opens once names are drawn");
  });

  it("shows every note to everyone with who wrote it, and flags only the reader's own", async () => {
    await postThanks(a, "Thank you for the mug!");
    await postThanks(b, "Loved the chocolates");
    const forA = await listThanks(a);
    expect(forA.map((n) => n.body).sort()).toEqual(["Loved the chocolates", "Thank you for the mug!"]);
    expect(forA.filter((n) => n.mine).map((n) => n.body)).toEqual(["Thank you for the mug!"]);
    expect(forA.find((n) => n.body === "Loved the chocolates")?.author.username).toBe(b.username);
    expect(forA.find((n) => n.body === "Thank you for the mug!")?.author.username).toBe(a.username);
    // The wall names the thanker, never anyone's Santa.
    expect(Object.keys(forA[0]).sort()).toEqual(["author", "body", "createdAt", "id", "mine"]);
  });

  it("rejects empty and too long notes and keeps markup as plain text", async () => {
    await expect(postThanks(a, "  ")).rejects.toThrow("few words");
    await expect(postThanks(a, undefined)).rejects.toThrow("few words");
    await expect(postThanks(a, "x".repeat(THANKS_MAX + 1))).rejects.toThrow("under");
    await postThanks(a, "<script>alert(1)</script>");
    expect((await listThanks(a))[0].body).toBe("<script>alert(1)</script>");
  });

  it("limits notes per person per day", async () => {
    for (let i = 0; i < 10; i++) await postThanks(a, `note ${i}`);
    await expect(postThanks(a, "one more")).rejects.toThrow("Try again tomorrow");
    await expect(postThanks(b, "fine for someone else")).resolves.toBeUndefined();
  });

  it("lets authors delete their own notes only", async () => {
    await postThanks(a, "mine");
    await postThanks(b, "theirs");
    const notes = await listThanks(a);
    const mine = notes.find((n) => n.mine)!;
    const theirs = notes.find((n) => !n.mine)!;
    await expect(deleteThanks(a, theirs.id)).rejects.toThrow("already gone");
    await deleteThanks(a, mine.id);
    expect((await listThanks(a)).map((n) => n.body)).toEqual(["theirs"]);
    await expect(deleteThanks(a, "nope")).rejects.toThrow("already gone");
  });

  it("lets admins delete any note, audited without the text", async () => {
    await postThanks(a, "private words");
    await deleteThanks(admin, (await listThanks(admin))[0].id);
    expect(await listThanks(admin)).toEqual([]);
    const audit = await owner<{ metadata: unknown }[]>`SELECT metadata FROM santa.audit_log WHERE action = 'thanks.deleted' AND actor_id = ${admin.id}`;
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit[0].metadata ?? {})).not.toContain("private words");
  });

  it("needs an active member", async () => {
    const pending = await makeUser(owner, { status: "pending" });
    await expect(postThanks(pending, "hi")).rejects.toThrow("can't do that yet");
    await expect(listThanks(pending)).rejects.toThrow("can't do that yet");
  });
});
