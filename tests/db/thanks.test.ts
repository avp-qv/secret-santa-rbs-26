import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type postgres from "postgres";

// The bucket, in memory.
const bucket = vi.hoisted(() => new Map<string, { bytes: Uint8Array; type: string }>());
vi.mock("@/lib/server/storage", () => ({
  BUCKET: "uploads",
  putObject: async (key: string, bytes: Uint8Array, type: string) => void bucket.set(key, { bytes, type }),
  getObject: async (key: string) => {
    const o = bucket.get(key);
    if (!o) throw new Error("NoSuchKey");
    return o.bytes;
  },
  deleteObject: async (key: string) => void bucket.delete(key),
}));

import type { SessionUser } from "@/lib/server/auth/sessions";
import { deleteThanks, findThanksImage, listThanks, postThanks, THANKS_MAX, thanksOpen, updateThanks } from "@/lib/server/thanks";
import { MAX_IMAGE_BYTES } from "@/lib/wish-image";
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
  bucket.clear();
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
    expect(Object.keys(forA[0]).sort()).toEqual(["author", "body", "createdAt", "id", "images", "mine"]);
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

  describe("gift pictures", () => {
    const webp = () => new Blob([new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 1, 2, 3])], { type: "image/webp" });

    it("stores an optional picture, serves it to members and removes it with the note", async () => {
      await postThanks(a, "No picture");
      await postThanks(a, "Look at this mug!", [webp()]);
      const notes = await listThanks(b);
      expect(notes.find((n) => n.body === "No picture")?.images).toEqual([]);
      const withPic = notes.find((n) => n.body === "Look at this mug!")!;
      expect(withPic.images).toHaveLength(1);
      expect(withPic.images[0]).toMatch(/^\/thanks-image\/[0-9a-f-]{36}\.webp$/);

      const found = await findThanksImage(b, withPic.images[0].replace("/thanks-image/", ""));
      expect(found?.type).toBe("image/webp");
      expect(bucket.has(found!.key)).toBe(true);
      expect(await findThanksImage(b, "../wishes/x.webp")).toBeNull();

      await deleteThanks(a, withPic.id);
      expect(bucket.has(found!.key)).toBe(false);
      expect(await findThanksImage(b, withPic.images[0].replace("/thanks-image/", ""))).toBeNull();
    });

    it("accepts a picture right at the 30 KB limit and rejects one byte over", async () => {
      const sized = (n: number) => {
        const bytes = new Uint8Array(n);
        bytes.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
        return new Blob([bytes]);
      };
      await postThanks(a, "Exactly at the limit", [sized(MAX_IMAGE_BYTES)]);
      await expect(postThanks(a, "One byte over", [sized(MAX_IMAGE_BYTES + 1)])).rejects.toThrow("too big");
    });

    it("keeps up to two pictures in order, removes them all with the note, and rejects a third", async () => {
      await postThanks(a, "Two gifts", [webp(), webp()]);
      const [note] = await listThanks(b);
      expect(note.images).toHaveLength(2);
      const keys = await Promise.all(note.images.map(async (i) => (await findThanksImage(b, i.replace("/thanks-image/", "")))!.key));
      expect(keys.every((k) => bucket.has(k))).toBe(true);

      await expect(postThanks(a, "Three gifts", [webp(), webp(), webp()])).rejects.toThrow("up to 2 pictures");
      expect(bucket.size).toBe(2);

      await deleteThanks(a, note.id);
      expect(bucket.size).toBe(0);
    });

    it("lets only the author edit: new text, kept and removed pictures, new uploads", async () => {
      await postThanks(a, "First draft", [webp(), webp()]);
      const [note] = await listThanks(a);
      const [first, second] = note.images.map((i) => i.replace("/thanks-image/", ""));
      const keyOf = async (name: string) => (await findThanksImage(a, name))!.key;
      const [firstKey, secondKey] = [await keyOf(first), await keyOf(second)];

      await expect(updateThanks(b, note.id, "Hijacked", [first])).rejects.toThrow("already gone");
      await expect(updateThanks(admin, note.id, "Hijacked", [first])).rejects.toThrow("already gone");
      await expect(updateThanks(a, note.id, " ", [first])).rejects.toThrow("few words");
      await expect(updateThanks(a, note.id, "Too many", [first, second], [webp()])).rejects.toThrow("up to 2 pictures");
      expect(bucket.size).toBe(2);

      // Keep the second picture, drop the first, add a new one.
      await updateThanks(a, note.id, "Final draft", [second], [webp()]);
      const [edited] = await listThanks(b);
      expect(edited.body).toBe("Final draft");
      expect(edited.images).toHaveLength(2);
      expect(edited.images[0]).toBe(`/thanks-image/${second}`);
      expect(bucket.has(firstKey)).toBe(false);
      expect(bucket.has(secondKey)).toBe(true);
      expect(bucket.size).toBe(2);

      // Dropping every picture leaves a text-only note.
      await updateThanks(a, note.id, "Just words");
      expect((await listThanks(a))[0].images).toEqual([]);
      expect(bucket.size).toBe(0);
    });

    it("rejects files that aren't a picture or are too big, without leaving anything behind", async () => {
      await expect(postThanks(a, "Hi", [new Blob(["hello"], { type: "image/webp" })])).rejects.toThrow("isn't a picture");
      await expect(postThanks(a, "Hi", [new Blob([new Uint8Array(40 * 1024)])])).rejects.toThrow("too big");
      expect(await listThanks(a)).toEqual([]);
      expect(bucket.size).toBe(0);
    });
  });
});
