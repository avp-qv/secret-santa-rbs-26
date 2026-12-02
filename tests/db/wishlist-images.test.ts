import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type postgres from "postgres";

// The bucket, in memory. The real Neon bucket is exercised by scripts/storage-check.mts.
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

import { deleteAccount } from "@/lib/server/admin/people";
import { generateAssignments } from "@/lib/server/draw/admin";
import { getMission, spin } from "@/lib/server/draw/mission";
import { keyFromImageName, wishImagePath } from "@/lib/server/wish-images";
import {
  addItem,
  deleteItem,
  findVisibleImage,
  listBoard,
  listMyItems,
  MAX_ITEMS,
  setItemHidden,
  setWishlistLocked,
  updateItem,
} from "@/lib/server/wishlist";
import { MAX_IMAGE_BYTES } from "@/lib/wish-image";
import { closeAppDb, ownerSql } from "../helpers/db";
import * as draw from "../helpers/draw";
import { makeUser } from "../helpers/users";

let owner: postgres.Sql;

beforeAll(() => {
  owner = ownerSql();
});
beforeEach(() => bucket.clear());
afterEach(async () => {
  await owner`UPDATE santa.event_settings SET wishlist_locked = false`;
});
afterAll(async () => {
  await draw.resetEvent(owner);
  await owner.end();
  await closeAppDb();
});

/** A tiny file with a real WebP (or JPEG) signature. */
function picture(type: "webp" | "jpeg" = "webp", size = 2000): File {
  const bytes = new Uint8Array(size).fill(7);
  const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
  if (type === "webp") {
    bytes.set(ascii("RIFF"), 0);
    bytes.set(ascii("WEBP"), 8);
  } else {
    bytes.set([0xff, 0xd8, 0xff], 0);
  }
  return new File([bytes], `x.${type}`, { type: `image/${type}` });
}

const wish = (text: string, extra: Record<string, unknown> = {}) => ({ text, priority: "2", ...extra });
const nameOf = (path: string) => path.replace("/wish-image/", "");

/** The wish's stored picture keys, in order. */
async function storedKeys(itemId: string): Promise<string[]> {
  const rows = await owner<{ key: string }[]>`SELECT key FROM santa.wishlist_images WHERE item_id = ${itemId} ORDER BY position`;
  return rows.map((r) => r.key);
}

describe("wish pictures", () => {
  it("stores up to three pictures in order and shows them by random addresses", async () => {
    const me = await makeUser(owner);
    await addItem(me, wish("Mug", { images: [picture(), picture("jpeg"), picture()] }));
    await addItem(me, wish("Socks"));

    const [mug, socks] = await listMyItems(me);
    expect(socks.images).toEqual([]);
    expect(mug.images).toHaveLength(3);
    expect(mug.images[0]).toMatch(/^\/wish-image\/[0-9a-f-]{36}\.webp$/);
    expect(mug.images[1]).toMatch(/\.jpg$/);
    // Nothing about the item or its owner in the addresses.
    for (const path of mug.images) {
      expect(path).not.toContain(mug.id);
      expect(path).not.toContain(me.id);
    }

    const keys = await storedKeys(mug.id);
    expect(mug.images.map(nameOf)).toEqual(keys.map((k) => k.replace("wishes/", "")));
    expect([...bucket.keys()].sort()).toEqual([...keys].sort());

    const other = await makeUser(owner);
    const board = await listBoard(other);
    expect(board.find((e) => e.username === me.username)!.items[0].images).toEqual(mug.images);
    expect(await findVisibleImage(other, nameOf(mug.images[1]))).toEqual({ key: keys[1], type: "image/jpeg" });
  });

  it("refuses a fourth picture, anything too big and anything that isn't a picture", async () => {
    const me = await makeUser(owner);
    await expect(addItem(me, wish("Four", { images: [picture(), picture(), picture(), picture()] }))).rejects.toThrow("up to 3 pictures");
    await expect(addItem(me, wish("Big", { images: [picture("webp", MAX_IMAGE_BYTES + 1)] }))).rejects.toThrow("too big");
    const png = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])], "x.png", { type: "image/webp" });
    await expect(addItem(me, wish("Png", { images: [picture(), png] }))).rejects.toThrow("isn't a picture");
    const html = new File(["<script>alert(1)</script>"], "x.webp", { type: "image/webp" });
    await expect(addItem(me, wish("Html", { images: [html] }))).rejects.toThrow("isn't a picture");

    expect(bucket.size).toBe(0);
    expect(await listMyItems(me)).toHaveLength(0);
  });

  it("stores nothing when the wish itself is refused", async () => {
    const me = await makeUser(owner);
    for (let i = 0; i < MAX_ITEMS; i++) await addItem(me, wish(`Wish ${i}`));
    await expect(addItem(me, wish("One more", { images: [picture()] }))).rejects.toThrow(`up to ${MAX_ITEMS}`);
    await expect(addItem(me, wish("   ", { images: [picture()] }))).rejects.toThrow("Please describe");

    const admin = await makeUser(owner, { role: "admin" });
    await setWishlistLocked(admin, true);
    const [first] = await listMyItems(me);
    await expect(updateItem(me, first.id, wish("Changed", { images: [picture()] }))).rejects.toThrow("locked");
    expect(bucket.size).toBe(0);
  });

  it("keeps, adds and removes pictures on edit, deleting old objects", async () => {
    const me = await makeUser(owner);
    await addItem(me, wish("Lamp", { images: [picture(), picture()] }));
    const [lamp] = await listMyItems(me);
    const [a, b] = await storedKeys(lamp.id);

    // A plain edit leaves the pictures alone.
    await updateItem(me, lamp.id, wish("Desk lamp"));
    expect(await storedKeys(lamp.id)).toEqual([a, b]);

    // Remove the first and add one: the kept one moves up, the new one goes last.
    await updateItem(me, lamp.id, wish("Desk lamp", { removeImages: [nameOf(lamp.images[0])], images: [picture("jpeg")] }));
    const after = await storedKeys(lamp.id);
    expect(after).toHaveLength(2);
    expect(after[0]).toBe(b);
    expect(after[1]).toMatch(/\.jpg$/);
    expect([...bucket.keys()].sort()).toEqual([...after].sort());

    // Never more than three in all, counting the kept ones; nothing is stored trying.
    await expect(updateItem(me, lamp.id, wish("Desk lamp", { images: [picture(), picture()] }))).rejects.toThrow("up to 3 pictures");
    expect(await storedKeys(lamp.id)).toEqual(after);
    expect(bucket.size).toBe(2);

    // Removing them all.
    const now = (await listMyItems(me))[0].images;
    await updateItem(me, lamp.id, wish("Desk lamp", { removeImages: now.map(nameOf) }));
    expect(await storedKeys(lamp.id)).toEqual([]);
    expect(bucket.size).toBe(0);
  });

  it("ignores names of pictures that belong to another wish", async () => {
    const me = await makeUser(owner);
    const other = await makeUser(owner);
    await addItem(other, wish("Theirs", { images: [picture()] }));
    await addItem(me, wish("Mine", { images: [picture()] }));
    const [theirs] = await listMyItems(other);
    const [mine] = await listMyItems(me);
    await updateItem(me, mine.id, wish("Mine", { removeImages: [nameOf(theirs.images[0])] }));
    expect(await storedKeys(theirs.id)).toHaveLength(1);
    expect(await storedKeys(mine.id)).toHaveLength(1);
    expect(bucket.size).toBe(2);
  });

  it("can't touch someone else's wish, and stores nothing trying", async () => {
    const me = await makeUser(owner);
    const other = await makeUser(owner);
    await addItem(me, wish("Mine", { images: [picture()] }));
    const [mine] = await listMyItems(me);
    await expect(updateItem(other, mine.id, wish("Hijack", { images: [picture()] }))).rejects.toThrow("no longer exists");
    await expect(updateItem(other, mine.id, wish("Hijack", { removeImages: mine.images.map(nameOf) }))).rejects.toThrow("no longer exists");
    expect(bucket.size).toBe(1);
    expect(await storedKeys(mine.id)).toHaveLength(1);
  });

  it("deletes the pictures with the wish, and with the account", async () => {
    const me = await makeUser(owner);
    await addItem(me, wish("Kite", { images: [picture(), picture()] }));
    await addItem(me, wish("Yo-yo", { images: [picture()] }));
    const [kite] = await listMyItems(me);
    await deleteItem(me, kite.id);
    expect(bucket.size).toBe(1);

    const admin = await makeUser(owner, { role: "admin" });
    await deleteAccount(admin, me.id, me.username);
    expect(bucket.size).toBe(0);
  });

  it("serves a hidden wish's pictures only to its owner and admins", async () => {
    const me = await makeUser(owner);
    const other = await makeUser(owner);
    const admin = await makeUser(owner, { role: "admin" });
    await addItem(me, wish("Rude thing", { images: [picture()] }));
    const [item] = await listMyItems(me);
    await setItemHidden(admin, item.id, true);

    const name = nameOf(item.images[0]);
    expect(await findVisibleImage(other, name)).toBeNull();
    expect(await findVisibleImage(me, name)).not.toBeNull();
    expect(await findVisibleImage(admin, name)).not.toBeNull();
    expect((await listBoard(other)).find((e) => e.username === me.username)!.items).toEqual([]);
  });

  it("only looks up well-formed names", async () => {
    const me = await makeUser(owner);
    for (const bad of ["../etc/passwd", "x.webp", "00000000-0000-0000-0000-000000000000.png", "00000000-0000-0000-0000-000000000000.webp/../a"]) {
      expect(keyFromImageName(bad)).toBeNull();
      expect(await findVisibleImage(me, bad)).toBeNull();
    }
    expect(wishImagePath("not-a-key")).toBeNull();
  });

  it("puts the Child's pictures into the mission itself, in order", async () => {
    const { admin, players } = await draw.freshEvent(owner, 3);
    for (const p of players) await addItem(p, wish(`For ${p.displayName}`, { images: [picture(), picture("jpeg")] }));
    await generateAssignments(admin);

    const me = players[1];
    const { child } = await spin(me);
    expect(child.items).toHaveLength(1);
    expect(child.items[0].images).toHaveLength(2);
    expect(child.items[0].images[0]).toMatch(/^data:image\/webp;base64,/);
    expect(child.items[0].images[1]).toMatch(/^data:image\/jpeg;base64,/);
    // No storage key or app address reaches the page.
    expect(JSON.stringify(child)).not.toMatch(/wishes\/|wish-image/);
    expect(await getMission(me)).toEqual({ kind: "revealed", child });
  });
});
