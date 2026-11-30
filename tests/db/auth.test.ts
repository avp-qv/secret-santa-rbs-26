import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type postgres from "postgres";
import { approveUser, disableUser, enableUser, listPeople, resetPassword } from "@/lib/server/admin/people";
import { changePassword, logIn, signUp } from "@/lib/server/auth/accounts";
import { findSessionUser, type SessionUser } from "@/lib/server/auth/sessions";
import { hashPassword } from "@/lib/server/password";
import { closeAppDb, ownerSql, uniqueUsername } from "../helpers/db";

let owner: postgres.Sql;
let ipSeq = 0;
// A fresh client IP per call keeps the per-IP limits out of unrelated tests.
const ctx = () => ({ ip: `10.0.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}` });

beforeAll(() => {
  owner = ownerSql();
});

afterEach(async () => {
  await owner`UPDATE santa.event_settings SET state = 'registration_open', signup_requires_approval = true`;
});

afterAll(async () => {
  await owner.end();
  await closeAppDb();
});

async function signedUp(overrides: { displayName?: string; isRemote?: boolean } = {}) {
  const username = uniqueUsername();
  const password = "jingle-bells-2026";
  const { token, status } = await signUp(
    { username, displayName: overrides.displayName ?? "Test Person", password, isRemote: overrides.isRemote ?? false },
    ctx(),
  );
  return { username, password, token, status };
}

async function makeAdmin(): Promise<SessionUser> {
  const username = uniqueUsername("admin");
  const [row] = await owner<{ id: string }[]>`
    INSERT INTO santa.users (username, display_name, password_hash, role, status)
    VALUES (${username}, 'Admin', ${await hashPassword("admin-password-1")}, 'admin', 'active')
    RETURNING id`;
  return {
    id: row.id,
    username,
    displayName: "Admin",
    role: "admin",
    status: "active",
    isRemote: false,
    mustChangePassword: false,
    passwordResetAt: null,
  };
}

async function userRow(username: string) {
  const [row] = await owner<{ id: string; status: string; password_hash: string; must_change_password: boolean; display_name: string; is_remote: boolean }[]>`
    SELECT id, status, password_hash, must_change_password, display_name, is_remote FROM santa.users WHERE username = ${username}`;
  return row;
}

describe("sign up", () => {
  it("creates a pending account with a working session and an argon2id hash", async () => {
    const { username, password, token, status } = await signedUp({ isRemote: true });
    expect(status).toBe("pending");
    const user = await findSessionUser(token);
    expect(user).toMatchObject({ username, status: "pending", role: "participant", isRemote: true });
    const row = await userRow(username);
    expect(row.password_hash.startsWith("$argon2id$")).toBe(true);
    expect(row.password_hash).not.toContain(password);
  });

  it("normalises the username to lowercase and rejects duplicates", async () => {
    const username = uniqueUsername();
    await signUp({ username: `  ${username.toUpperCase()} `, displayName: "A", password: "long-enough-pw", isRemote: false }, ctx());
    expect(await userRow(username)).toBeDefined();
    await expect(signUp({ username, displayName: "B", password: "long-enough-pw", isRemote: false }, ctx())).rejects.toThrow(
      "That username is taken.",
    );
  });

  it("validates input", async () => {
    const base = { displayName: "A", password: "long-enough-pw", isRemote: false };
    await expect(signUp({ ...base, username: "a!" }, ctx())).rejects.toThrow(/Username/);
    await expect(signUp({ ...base, username: uniqueUsername(), password: "short" }, ctx())).rejects.toThrow(/at least 8/);
    await expect(signUp({ ...base, username: uniqueUsername(), displayName: "   " }, ctx())).rejects.toThrow(/name/);
    const u = uniqueUsername();
    await expect(signUp({ ...base, username: u, password: `x${u}x` }, ctx())).rejects.toThrow(/username/);
  });

  it("strips control and bidi-override characters from display names", async () => {
    const { username } = await signedUp({ displayName: "\u202ESai\u200B\u0007\nGanesh\n" });
    expect((await userRow(username)).display_name).toBe("Sai Ganesh");
  });

  it("is closed once registration closes", async () => {
    await owner`UPDATE santa.event_settings SET state = 'registration_closed'`;
    await expect(signedUp()).rejects.toThrow(/Registration is closed/);
  });

  it("creates active accounts when approval is switched off", async () => {
    await owner`UPDATE santa.event_settings SET signup_requires_approval = false`;
    expect((await signedUp()).status).toBe("active");
  });
});

describe("log in", () => {
  it("works with the right password", async () => {
    const { username, password } = await signedUp();
    const { token } = await logIn({ username: username.toUpperCase(), password }, ctx());
    expect((await findSessionUser(token))?.username).toBe(username);
  });

  it("gives the same message for a wrong password and an unknown user", async () => {
    const { username } = await signedUp();
    await expect(logIn({ username, password: "wrong-password" }, ctx())).rejects.toThrow("Incorrect username or password.");
    await expect(logIn({ username: uniqueUsername(), password: "whatever-pw" }, ctx())).rejects.toThrow(
      "Incorrect username or password.",
    );
    await expect(logIn({ username: null, password: undefined }, ctx())).rejects.toThrow("Incorrect username or password.");
  });

  it("is rate-limited per username, even from different IPs", async () => {
    const { username, password } = await signedUp();
    for (let i = 0; i < 10; i++) {
      await expect(logIn({ username, password: "nope-nope" }, ctx())).rejects.toThrow("Incorrect");
    }
    await expect(logIn({ username, password }, ctx())).rejects.toThrow(/Too many attempts/);
  });

  it("is rate-limited per IP", async () => {
    const ip = { ip: "192.0.2.77" };
    for (let i = 0; i < 50; i++) {
      await expect(logIn({ username: uniqueUsername(), password: "nope-nope" }, ip)).rejects.toThrow("Incorrect");
    }
    await expect(logIn({ username: uniqueUsername(), password: "nope-nope" }, ip)).rejects.toThrow(/Too many attempts/);
  });

  it("stores rate-limit buckets without usernames or IPs in plain text", async () => {
    const rows = await owner<{ bucket: string }[]>`SELECT bucket FROM santa.rate_limits`;
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(r.bucket).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(r.bucket).not.toContain("192.0.2");
      expect(r.bucket).not.toContain("user_");
    }
  });

  it("refuses disabled accounts and ignores their old sessions", async () => {
    const admin = await makeAdmin();
    const { username, password, token } = await signedUp();
    await disableUser(admin, (await userRow(username)).id);
    expect(await findSessionUser(token)).toBeNull();
    await expect(logIn({ username, password }, ctx())).rejects.toThrow(/disabled/);
  });

  it("does not write logins to the audit log", async () => {
    const { username, password } = await signedUp();
    const before = await owner`SELECT count(*)::int AS n FROM santa.audit_log`;
    await logIn({ username, password }, ctx());
    const after = await owner`SELECT count(*)::int AS n FROM santa.audit_log`;
    expect(after[0].n).toBe(before[0].n);
  });
});

describe("sessions", () => {
  it("rejects unknown, oversized and expired tokens", async () => {
    expect(await findSessionUser(undefined)).toBeNull();
    expect(await findSessionUser("not-a-token")).toBeNull();
    expect(await findSessionUser("x".repeat(500))).toBeNull();
    const { token } = await signedUp();
    await owner`UPDATE santa.sessions SET expires_at = now() - interval '1 second'`;
    expect(await findSessionUser(token)).toBeNull();
  });

  it("stores only a hash of the token", async () => {
    const { token } = await signedUp();
    const rows = await owner<{ token_hash: Buffer }[]>`SELECT token_hash FROM santa.sessions`;
    for (const r of rows) expect(r.token_hash.toString("base64url")).not.toBe(token);
  });
});

describe("change password", () => {
  it("needs the current password, then logs out every other session", async () => {
    const { username, password, token } = await signedUp();
    const other = (await logIn({ username, password }, ctx())).token;
    const me = (await findSessionUser(token))!;

    await expect(changePassword(me, { currentPassword: "wrong-one", newPassword: "fresh-snowfall" })).rejects.toThrow(
      /current password is incorrect/,
    );
    await expect(changePassword(me, { currentPassword: password, newPassword: password })).rejects.toThrow(/different/);

    const { token: fresh } = await changePassword(me, { currentPassword: password, newPassword: "fresh-snowfall" });
    expect(await findSessionUser(token)).toBeNull();
    expect(await findSessionUser(other)).toBeNull();
    expect((await findSessionUser(fresh))?.username).toBe(username);

    await expect(logIn({ username, password }, ctx())).rejects.toThrow("Incorrect");
    await expect(logIn({ username, password: "fresh-snowfall" }, ctx())).resolves.toHaveProperty("token");
  });
});

describe("admin: people", () => {
  it("only admins can manage people", async () => {
    const { token } = await signedUp();
    const participant = (await findSessionUser(token))!;
    const target = await signedUp();
    const targetId = (await userRow(target.username)).id;
    await expect(listPeople(participant)).rejects.toThrow("Only admins");
    await expect(approveUser(participant, targetId)).rejects.toThrow("Only admins");
    await expect(resetPassword(participant, targetId)).rejects.toThrow("Only admins");
    await expect(approveUser({ ...participant, role: "admin", mustChangePassword: true }, targetId)).rejects.toThrow("Only admins");
  });

  it("approves a pending account and audits it", async () => {
    const admin = await makeAdmin();
    const { username, token } = await signedUp();
    const { id } = await userRow(username);
    await approveUser(admin, id);
    expect((await findSessionUser(token))?.status).toBe("active");
    await expect(approveUser(admin, id)).rejects.toThrow(/not waiting/);
    const [entry] = await owner`SELECT actor_id, action, target_user_id FROM santa.audit_log WHERE target_user_id = ${id}`;
    expect(entry).toEqual({ actor_id: admin.id, action: "user.approved", target_user_id: id });
  });

  it("rejects bad ids", async () => {
    const admin = await makeAdmin();
    await expect(approveUser(admin, "not-a-uuid")).rejects.toThrow("Unknown person.");
    await expect(approveUser(admin, "00000000-0000-4000-8000-000000000000")).rejects.toThrow("Unknown person.");
  });

  it("blocks adding or removing people after the draw", async () => {
    const admin = await makeAdmin();
    const pending = await signedUp();
    const active = await signedUp();
    const activeId = (await userRow(active.username)).id;
    await approveUser(admin, activeId);

    await owner`UPDATE santa.event_settings SET state = 'generated'`;
    await expect(approveUser(admin, (await userRow(pending.username)).id)).rejects.toThrow(/drop-out \/ late-join/);
    await expect(disableUser(admin, activeId)).rejects.toThrow(/drop-out \/ late-join/);
  });

  it("disable and enable round-trip; admins and self are protected", async () => {
    const admin = await makeAdmin();
    const other = await makeAdmin();
    const { username } = await signedUp();
    const { id } = await userRow(username);
    await disableUser(admin, id);
    expect((await userRow(username)).status).toBe("disabled");
    await enableUser(admin, id);
    expect((await userRow(username)).status).toBe("active");
    await expect(disableUser(admin, admin.id)).rejects.toThrow(/own account/);
    await expect(disableUser(admin, other.id)).rejects.toThrow(/Admin accounts/);
  });

  it("lists people without password hashes or activity data", async () => {
    const admin = await makeAdmin();
    await signedUp();
    const people = await listPeople(admin);
    expect(people.length).toBeGreaterThan(0);
    for (const p of people) {
      expect(Object.keys(p).sort()).toEqual(["createdAt", "displayName", "id", "inDraw", "isRemote", "role", "status", "username"]);
    }
  });

  it("password reset: one-time temp password, sessions revoked, forced change, audited without the password", async () => {
    const admin = await makeAdmin();
    const { username, password, token } = await signedUp();
    const { id } = await userRow(username);

    const { tempPassword } = await resetPassword(admin, id);
    expect(await findSessionUser(token)).toBeNull();
    await expect(logIn({ username, password }, ctx())).rejects.toThrow("Incorrect");

    const { token: tempSession } = await logIn({ username, password: tempPassword }, ctx());
    const user = (await findSessionUser(tempSession))!;
    expect(user.mustChangePassword).toBe(true);
    expect(user.passwordResetAt).toBeInstanceOf(Date);

    await changePassword(user, { currentPassword: tempPassword, newPassword: "my-own-password" });
    expect((await userRow(username)).must_change_password).toBe(false);

    const entries = await owner`SELECT * FROM santa.audit_log WHERE target_user_id = ${id}`;
    expect(entries.map((e) => e.action)).toContain("user.password_reset");
    expect(JSON.stringify(entries)).not.toContain(tempPassword);

    await expect(resetPassword(admin, admin.id)).rejects.toThrow(/Change password/);
  });
});
