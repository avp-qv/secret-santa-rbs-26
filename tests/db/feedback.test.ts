import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type postgres from "postgres";
import type { SessionUser } from "@/lib/server/auth/sessions";
import { deleteFeedback, FEEDBACK_MAX, listFeedback, submitFeedback } from "@/lib/server/feedback";
import { closeAppDb, ownerSql } from "../helpers/db";
import { freshEvent, resetEvent } from "../helpers/draw";
import { makeUser } from "../helpers/users";

let owner: postgres.Sql;
let admin: SessionUser;
let a: SessionUser;

beforeAll(() => {
  owner = ownerSql();
});

afterAll(async () => {
  await owner`DELETE FROM santa.feedback`;
  await resetEvent(owner);
  await owner.end();
  await closeAppDb();
});

beforeEach(async () => {
  const e = await freshEvent(owner, 3);
  admin = e.admin;
  a = e.players[1];
  await owner`DELETE FROM santa.feedback`;
  await owner`DELETE FROM santa.rate_limits`;
});

const send = (user: SessionUser, rating: unknown, body: unknown, anonymous: unknown = null) => submitFeedback(user, { rating, body, anonymous });

describe("feedback", () => {
  it("stores a rating and a message with the author when not anonymous", async () => {
    await send(a, "4", "  Loved the hint board!  ");
    const [f] = await listFeedback(admin);
    expect(f).toMatchObject({ rating: 4, body: "Loved the hint board!", author: { username: a.username } });
  });

  it("stores no author at all when sent anonymously", async () => {
    await send(a, "5", "Great", "on");
    const [f] = await listFeedback(admin);
    expect(f.author).toBeNull();
    const [row] = await owner<{ author_id: string | null }[]>`SELECT author_id FROM santa.feedback`;
    expect(row.author_id).toBeNull();
  });

  it("accepts a rating alone or a message alone, but not neither", async () => {
    await send(a, "3", "");
    await send(a, "", "Just words");
    await expect(send(a, "", "   ")).rejects.toThrow("Pick a rating or write");
    const list = await listFeedback(admin);
    expect(list.map((f) => f.rating).sort()).toEqual([3, null]);
  });

  it("rejects ratings outside 1 to 5 and over-long messages", async () => {
    for (const bad of ["0", "6", "abc", "2.5"]) await expect(send(a, bad, "x")).rejects.toThrow("rating from 1 to 5");
    await expect(send(a, "", "x".repeat(FEEDBACK_MAX + 1))).rejects.toThrow("under");
  });

  it("limits how much feedback one person can send per day", async () => {
    for (let i = 0; i < 5; i++) await send(a, "5", `n${i}`);
    await expect(send(a, "5", "too many")).rejects.toThrow("a lot of feedback");
  });

  it("is readable and deletable by admins only", async () => {
    await send(a, "5", "Nice");
    await expect(listFeedback(a)).rejects.toThrow("Only admins");
    const [f] = await listFeedback(admin);
    await expect(deleteFeedback(a, f.id)).rejects.toThrow("Only admins");
    await deleteFeedback(admin, f.id);
    expect(await listFeedback(admin)).toEqual([]);
    await expect(deleteFeedback(admin, f.id)).rejects.toThrow("already gone");
    const audit = await owner`SELECT 1 FROM santa.audit_log WHERE action = 'feedback.deleted' AND actor_id = ${admin.id}`;
    expect(audit).toHaveLength(1);
  });

  it("needs an active member to send", async () => {
    const pending = await makeUser(owner, { status: "pending" });
    await expect(send(pending, "5", "hi")).rejects.toThrow("can't do that yet");
  });
});
