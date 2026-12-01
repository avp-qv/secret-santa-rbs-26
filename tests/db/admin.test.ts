import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type postgres from "postgres";
import { getAdminOverview } from "@/lib/server/admin/overview";
import { createAccount, deleteAccount } from "@/lib/server/admin/people";
import { getSettings, updateSettings, type SettingsInput } from "@/lib/server/admin/settings";
import type { SessionUser } from "@/lib/server/auth/sessions";
import { logIn } from "@/lib/server/auth/accounts";
import { findSessionUser } from "@/lib/server/auth/sessions";
import { generateAssignments } from "@/lib/server/draw/admin";
import { spin } from "@/lib/server/draw/mission";
import { getAnnouncement, getEventInfo } from "@/lib/server/event";
import { sendMessage } from "@/lib/server/messages";
import { addItem } from "@/lib/server/wishlist";
import { closeAppDb, ownerSql, uniqueUsername } from "../helpers/db";
import { freshEvent, resetEvent } from "../helpers/draw";
import { makeUser } from "../helpers/users";

let owner: postgres.Sql;
let admin: SessionUser;
let players: SessionUser[];

beforeAll(() => {
  owner = ownerSql();
});

afterAll(async () => {
  await owner`
    UPDATE santa.event_settings SET announcement = '', rules_md = '', timeline_md = '', budget_inr = NULL,
      wishlist_opens_at = NULL, registration_closes_at = NULL, generation_at = NULL, exchange_at = NULL,
      dinner_at = NULL, reveal_at = NULL, signup_requires_approval = true`;
  await resetEvent(owner);
  await owner.end();
  await closeAppDb();
});

beforeEach(async () => {
  ({ admin, players } = await freshEvent(owner, 4));
});

const blank: SettingsInput = {
  dates: {},
  budgetInr: "",
  signupRequiresApproval: true,
  rulesMd: "",
  timelineMd: "",
  announcement: "",
};

describe("settings", () => {
  it("saves dates as India time, budget, texts and the announcement", async () => {
    await updateSettings(admin, {
      ...blank,
      dates: { exchangeAt: "2026-12-24T17:30", revealAt: "2026-12-26T10:00" },
      budgetInr: "₹1,000",
      rulesMd: "# Rules\r\n- Be kind",
      timelineMd: "Bring your gift to the 3rd floor.",
      announcement: "  Dinner venue   changed!  ",
    });
    const s = await getSettings(admin);
    expect(s.dates.exchangeAt?.toISOString()).toBe("2026-12-24T12:00:00.000Z"); // 17:30 IST
    expect(s.dates.revealAt?.toISOString()).toBe("2026-12-26T04:30:00.000Z");
    expect(s.dates.dinnerAt).toBeNull();
    expect(s).toMatchObject({ budgetInr: 1000, rulesMd: "# Rules\n- Be kind", announcement: "Dinner venue changed!" });

    const member = players[1];
    expect(await getAnnouncement(member)).toBe("Dinner venue changed!");
    const info = await getEventInfo(member);
    expect(info.timeline.map((t) => t.label)).toEqual(["Gift exchange", "Big Reveal"]);
    expect(info.budgetInr).toBe(1000);
  });

  it("rejects bad input with a clear message", async () => {
    await expect(updateSettings(admin, { ...blank, dates: { dinnerAt: "next tuesday" } })).rejects.toThrow("Team dinner");
    await expect(updateSettings(admin, { ...blank, dates: { dinnerAt: "2026-02-30T10:00" } })).rejects.toThrow("Team dinner");
    await expect(updateSettings(admin, { ...blank, budgetInr: "12.5" })).rejects.toThrow("whole number");
    await expect(updateSettings(admin, { ...blank, announcement: "x".repeat(1001) })).rejects.toThrow("1,000");
  });

  it("only admins, and the audit lists which fields changed", async () => {
    await expect(updateSettings(players[1], blank)).rejects.toThrow("Only admins");
    await expect(getSettings(players[1])).rejects.toThrow("Only admins");
    await updateSettings(admin, blank); // reset to a known state
    await updateSettings(admin, { ...blank, budgetInr: "500", announcement: "Hi" });
    const [entry] = await owner`
      SELECT metadata FROM santa.audit_log WHERE actor_id = ${admin.id} AND action = 'settings.updated' ORDER BY id DESC LIMIT 1`;
    expect(entry.metadata).toEqual({ fields: "budgetInr,announcement" });
  });
});

describe("admin overview", () => {
  it("has counts only, and they add up", async () => {
    await addItem(players[1], { text: "Socks", priority: "2" });
    await makeUser(owner, { status: "pending" });
    await generateAssignments(admin);
    await spin(players[2]);
    await sendMessage(players[3], "Hello");

    const o = await getAdminOverview(admin);
    expect(o).toEqual({
      state: "generated",
      activeCount: 4,
      pendingCount: 1,
      wishlistsStarted: 1,
      drawn: true,
      spunCount: 1,
      inDrawCount: 4,
      messagesSent: 1,
      openReports: 0,
      votesCast: 0,
      activityVotesCast: 0,
    });
    await expect(getAdminOverview(players[1])).rejects.toThrow("Only admins");
  });
});

describe("accounts created by admins", () => {
  it("start pending with a one-time password that must be changed", async () => {
    const username = uniqueUsername("made");
    const { tempPassword } = await createAccount(admin, { username, displayName: "Made By Admin" });
    const { token } = await logIn({ username, password: tempPassword }, { ip: "198.51.100.9" });
    expect(await findSessionUser(token)).toMatchObject({ status: "pending", mustChangePassword: true });
    await expect(createAccount(admin, { username, displayName: "Again" })).rejects.toThrow("taken");
    await expect(createAccount(players[1], { username: uniqueUsername(), displayName: "X" })).rejects.toThrow("Only admins");
  });

  it("deleting needs the typed username and is refused for people in the draw", async () => {
    const pending = await makeUser(owner, { status: "pending" });
    await expect(deleteAccount(admin, pending.id, "wrong")).rejects.toThrow(`Type ${pending.username}`);
    await deleteAccount(admin, pending.id, pending.username);
    expect(await owner`SELECT 1 FROM santa.users WHERE id = ${pending.id}`).toHaveLength(0);

    await generateAssignments(admin);
    await expect(deleteAccount(admin, players[1].id, players[1].username)).rejects.toThrow("Drop out");
    await expect(deleteAccount(admin, admin.id, admin.username)).rejects.toThrow("your own account");
  });
});
