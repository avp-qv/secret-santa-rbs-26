import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type postgres from "postgres";
import { getEventOverview } from "@/lib/server/event";
import {
  addItem,
  deleteItem,
  listBoard,
  listMyItems,
  MAX_ITEMS,
  moveItem,
  setItemHidden,
  setWishlistLocked,
  updateItem,
} from "@/lib/server/wishlist";
import { closeAppDb, ownerSql } from "../helpers/db";
import { makeUser } from "../helpers/users";

let owner: postgres.Sql;

beforeAll(() => {
  owner = ownerSql();
});

afterEach(async () => {
  await owner`UPDATE santa.event_settings SET wishlist_locked = false`;
});

afterAll(async () => {
  await owner.end();
  await closeAppDb();
});

const idea = (text: string, priority: unknown = "2") => ({ text, priority });

describe("my wishlist", () => {
  it("adds items in order with cleaned text", async () => {
    const me = await makeUser(owner);
    await addItem(me, idea("  Fancy\u200B   chocolate\n", "1"));
    await addItem(me, idea("Board game", "3"));
    await addItem(me, idea("Socks"));
    expect(await listMyItems(me)).toMatchObject([
      { text: "Fancy chocolate", priority: 1, hidden: false },
      { text: "Board game", priority: 3 },
      { text: "Socks", priority: 2 },
    ]);
  });

  it("validates input", async () => {
    const me = await makeUser(owner);
    await expect(addItem(me, idea("   "))).rejects.toThrow("Please describe the item.");
    await expect(addItem(me, idea(null as unknown as string))).rejects.toThrow("Please describe the item.");
    await expect(addItem(me, idea("x".repeat(201)))).rejects.toThrow(/200 characters/);
    await expect(addItem(me, idea("A", "7"))).rejects.toThrow("Pick a priority.");
    expect(await listMyItems(me)).toHaveLength(0);
  });

  it("stores optional shop links and a note, and clears them on edit", async () => {
    const me = await makeUser(owner);
    await addItem(me, {
      ...idea("Running shoes"),
      links: ["https://www.nike.com/in/shoe", "", "puma.com/shoe", "https://www.nike.com/in/shoe"],
      note: "  Size 9.\r\n\r\n\r\nAny colour  ",
    });
    const [item] = await listMyItems(me);
    expect(item).toMatchObject({ links: ["https://www.nike.com/in/shoe", "https://puma.com/shoe"], note: "Size 9.\n\nAny colour" });

    await updateItem(me, item.id, { ...idea("Running shoes"), links: [null, ""], note: "   " });
    expect(await listMyItems(me)).toMatchObject([{ links: [], note: null }]);

    await addItem(me, idea("No extras"));
    expect((await listMyItems(me))[1]).toMatchObject({ links: [], note: null });
  });

  it("validates links and notes", async () => {
    const me = await makeUser(owner);
    await expect(addItem(me, { ...idea("A"), links: ["javascript:alert(1)"] })).rejects.toThrow(/doesn't look right/);
    await expect(addItem(me, { ...idea("A"), links: ["a.com", "b.com", "c.com", "d.com"] })).rejects.toThrow(/up to 3 links/);
    await expect(addItem(me, { ...idea("A"), note: "x".repeat(501) })).rejects.toThrow(/500 characters/);
    expect(await listMyItems(me)).toHaveLength(0);
  });

  it(`allows at most ${MAX_ITEMS} items, even with concurrent adds`, async () => {
    const me = await makeUser(owner);
    const results = await Promise.allSettled(Array.from({ length: MAX_ITEMS + 5 }, (_, i) => addItem(me, idea(`Idea ${i}`))));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(MAX_ITEMS);
    expect(await listMyItems(me)).toHaveLength(MAX_ITEMS);
  });

  it("updates, reorders and deletes", async () => {
    const me = await makeUser(owner);
    for (const t of ["A", "B", "C"]) await addItem(me, idea(t));
    const [a, b, c] = await listMyItems(me);

    await updateItem(me, b.id, idea("B2", "1"));
    await moveItem(me, c.id, "up");
    await moveItem(me, a.id, "up"); // already first: no-op
    expect((await listMyItems(me)).map((i) => i.text)).toEqual(["A", "C", "B2"]);

    await moveItem(me, a.id, "down");
    expect((await listMyItems(me)).map((i) => i.text)).toEqual(["C", "A", "B2"]);

    await deleteItem(me, a.id);
    expect((await listMyItems(me)).map((i) => i.text)).toEqual(["C", "B2"]);
    await expect(moveItem(me, c.id, "sideways")).rejects.toThrow("Unknown direction.");
  });

  it("cannot touch someone else's items", async () => {
    const me = await makeUser(owner);
    const other = await makeUser(owner);
    await addItem(other, idea("Theirs"));
    const [theirs] = await listMyItems(other);

    await expect(updateItem(me, theirs.id, idea("Hacked"))).rejects.toThrow("no longer exists");
    await expect(deleteItem(me, theirs.id)).rejects.toThrow("no longer exists");
    await expect(moveItem(me, theirs.id, "down")).rejects.toThrow("no longer exists");
    await expect(deleteItem(me, "not-a-uuid")).rejects.toThrow("no longer exists");
    expect(await listMyItems(other)).toMatchObject([{ text: "Theirs" }]);
  });

  it("pending, disabled and must-change-password accounts cannot use it", async () => {
    for (const u of [
      await makeUser(owner, { status: "pending" }),
      await makeUser(owner, { status: "disabled" }),
      { ...(await makeUser(owner)), mustChangePassword: true },
    ]) {
      await expect(addItem(u, idea("X"))).rejects.toThrow("can't do that yet");
      await expect(listBoard(u)).rejects.toThrow("can't do that yet");
      await expect(getEventOverview(u)).rejects.toThrow("can't do that yet");
    }
  });
});

describe("locking", () => {
  it("only admins can lock, and a lock stops every edit", async () => {
    const admin = await makeUser(owner, { role: "admin" });
    const me = await makeUser(owner);
    await addItem(me, idea("Before lock"));
    const [item] = await listMyItems(me);

    await expect(setWishlistLocked(me, true)).rejects.toThrow("Only admins");
    await setWishlistLocked(admin, true);
    expect((await getEventOverview(me)).wishlistLocked).toBe(true);

    await expect(addItem(me, idea("After"))).rejects.toThrow(/locked/);
    await expect(updateItem(me, item.id, idea("Changed"))).rejects.toThrow(/locked/);
    await expect(moveItem(me, item.id, "down")).rejects.toThrow(/locked/);
    await expect(deleteItem(me, item.id)).rejects.toThrow(/locked/);

    await setWishlistLocked(admin, false);
    await addItem(me, idea("After unlock"));
    const actions = await owner`SELECT action FROM santa.audit_log WHERE actor_id = ${admin.id} ORDER BY id`;
    expect(actions.map((a) => a.action)).toEqual(["wishlist.locked", "wishlist.unlocked"]);
  });
});

describe("board and moderation", () => {
  it("shows approved members only, including those with no items", async () => {
    const viewer = await makeUser(owner);
    const active = await makeUser(owner);
    const pending = await makeUser(owner, { status: "pending" });
    const disabled = await makeUser(owner, { status: "disabled" });
    await owner`
      INSERT INTO santa.wishlist_items (owner_id, text) VALUES (${pending.id}, 'pending idea'), (${disabled.id}, 'disabled idea')`;

    const board = await listBoard(viewer);
    const names = board.map((b) => b.username);
    expect(names).toContain(active.username);
    expect(names).toContain(viewer.username);
    expect(names).not.toContain(pending.username);
    expect(names).not.toContain(disabled.username);
    expect(board.find((b) => b.username === viewer.username)?.isMe).toBe(true);
    expect(board.find((b) => b.username === active.username)?.items).toEqual([]);
  });

  it("exposes no user ids, only what the page shows", async () => {
    const viewer = await makeUser(owner);
    const entry = (await listBoard(viewer))[0];
    expect(Object.keys(entry).sort()).toEqual(["displayName", "isMe", "isRemote", "items", "username"]);
  });

  it("hidden items disappear for others but stay visible (flagged) to owner and admins", async () => {
    const admin = await makeUser(owner, { role: "admin" });
    const ownerUser = await makeUser(owner);
    const someone = await makeUser(owner);
    await addItem(ownerUser, idea("Rude thing"));
    await addItem(ownerUser, idea("Nice thing"));
    const [rude] = await listMyItems(ownerUser);

    await expect(setItemHidden(someone, rude.id, true)).rejects.toThrow("Only admins");
    await setItemHidden(admin, rude.id, true);

    const itemsFor = async (viewer: typeof admin) =>
      (await listBoard(viewer)).find((b) => b.username === ownerUser.username)!.items.map((i) => [i.text, i.hidden]);
    expect(await itemsFor(someone)).toEqual([["Nice thing", false]]);
    expect(await itemsFor(ownerUser)).toEqual([["Rude thing", true], ["Nice thing", false]]);
    expect(await itemsFor(admin)).toEqual([["Rude thing", true], ["Nice thing", false]]);

    await setItemHidden(admin, rude.id, false);
    expect(await itemsFor(someone)).toEqual([["Rude thing", false], ["Nice thing", false]]);

    const audit = await owner`
      SELECT action, target_user_id, metadata FROM santa.audit_log WHERE actor_id = ${admin.id} ORDER BY id`;
    expect(audit.map((a) => a.action)).toEqual(["wishlist.item_hidden", "wishlist.item_unhidden"]);
    expect(audit[0].target_user_id).toBe(ownerUser.id);
    expect(JSON.stringify(audit)).not.toContain("Rude thing");
  });
});

describe("event overview", () => {
  it("shows counts and settings only", async () => {
    const me = await makeUser(owner);
    const overview = await getEventOverview(me);
    expect(Object.keys(overview).sort()).toEqual(["budgetInr", "dates", "participantCount", "serverNow", "state", "wishlistLocked"]);
    expect(overview.participantCount).toBeGreaterThan(0);
    expect(overview.serverNow).toBeInstanceOf(Date);
  });
});
