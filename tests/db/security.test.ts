import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type postgres from "postgres";
import { migrate } from "../../scripts/lib/migrator";
import { appSql, ownerSql, probeSql, testOwnerUrl } from "../helpers/db";

const PERMISSION_DENIED = "42501";

async function pgErrorCode(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (err) {
    return (err as { code?: string }).code ?? "no-code";
  }
  return "no-error";
}

let owner: postgres.Sql;
let app: postgres.Sql;
let probe: postgres.Sql;
let tables: string[];

beforeAll(async () => {
  owner = ownerSql();
  app = appSql();
  probe = probeSql();
  tables = (
    await owner<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'santa' ORDER BY tablename`
  ).map((r) => r.tablename);
});

afterAll(async () => {
  await Promise.all([owner.end(), app.end(), probe.end()]);
});

describe("schema", () => {
  it("has the expected tables", () => {
    expect(tables).toEqual([
      "activity_options",
      "activity_votes",
      "assignments",
      "audit_log",
      "break_glass_requests",
      "dinner_options",
      "dinner_votes",
      "event_settings",
      "exclusions",
      "feedback",
      "generations",
      "group_messages",
      "hint_comments",
      "hints",
      "message_reports",
      "messages",
      "rate_limits",
      "sessions",
      "thanks_images",
      "thanks_notes",
      "user_notices",
      "users",
      "wishlist_images",
      "wishlist_items",
    ]);
  });

  it("re-running migrations is a no-op", async () => {
    await expect(migrate(testOwnerUrl(), undefined, () => {})).resolves.toBeUndefined();
  });
});

describe("row-level security", () => {
  it("is enabled on every table", async () => {
    const rows = await owner<{ relname: string; relrowsecurity: boolean }[]>`
      SELECT c.relname, c.relrowsecurity
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'santa' AND c.relkind = 'r'`;
    expect(rows).toHaveLength(tables.length);
    for (const r of rows) expect(r.relrowsecurity, r.relname).toBe(true);
  });

  it("has policies for santa_app only, and none for any other role", async () => {
    const rows = await owner<{ tablename: string; roles: string[] }[]>`
      SELECT tablename, roles::text[] AS roles FROM pg_policies WHERE schemaname = 'santa'`;
    const covered = new Set(rows.map((r) => r.tablename));
    for (const t of tables) expect(covered.has(t), t).toBe(true);
    for (const r of rows) expect(r.roles, r.tablename).toEqual(["santa_app"]);
  });
});

describe("any other database login gets nothing", () => {
  it("cannot read or write any table", async () => {
    for (const t of tables) {
      expect(await pgErrorCode(probe.unsafe(`SELECT * FROM santa.${t} LIMIT 1`)), t).toBe(PERMISSION_DENIED);
      expect(await pgErrorCode(probe.unsafe(`DELETE FROM santa.${t}`)), t).toBe(PERMISSION_DENIED);
    }
  });

  it("cannot read migration bookkeeping", async () => {
    expect(await pgErrorCode(probe`SELECT * FROM santa_meta.schema_migrations`)).toBe(PERMISSION_DENIED);
  });

  it("PUBLIC (and so every role) has no privileges on the schema or its tables", async () => {
    const [row] = await owner<{ usage: boolean }[]>`
      SELECT has_schema_privilege('public', 'santa', 'USAGE') AS usage`;
    expect(row.usage).toBe(false);
    for (const t of tables) {
      const [p] = await owner<{ any: boolean }[]>`
        SELECT has_table_privilege('public', ${"santa." + t}, 'SELECT,INSERT,UPDATE,DELETE') AS any`;
      expect(p.any, t).toBe(false);
    }
  });
});

describe("santa_app role", () => {
  it("is not a superuser, cannot bypass RLS and owns nothing", async () => {
    const [role] = await owner<{ rolsuper: boolean; rolbypassrls: boolean; rolcreaterole: boolean; rolcreatedb: boolean }[]>`
      SELECT rolsuper, rolbypassrls, rolcreaterole, rolcreatedb FROM pg_roles WHERE rolname = 'santa_app'`;
    expect(role).toEqual({ rolsuper: false, rolbypassrls: false, rolcreaterole: false, rolcreatedb: false });

    const owned = await owner`
      SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'santa' AND pg_get_userbyid(c.relowner) = 'santa_app'`;
    expect(owned).toHaveLength(0);
  });

  it("can use the tables it needs", async () => {
    const [settings] = await app`SELECT state FROM event_settings`;
    expect(settings.state).toBe("registration_open");
  });

  it("cannot create objects or change the schema", async () => {
    expect(await pgErrorCode(app`CREATE TABLE santa.x (id int)`)).toBe(PERMISSION_DENIED);
    expect(await pgErrorCode(app`CREATE TABLE public.x (id int)`)).toBe(PERMISSION_DENIED);
    expect(await pgErrorCode(app`ALTER TABLE santa.assignments DISABLE ROW LEVEL SECURITY`)).toBe(PERMISSION_DENIED);
    expect(await pgErrorCode(app`DROP TABLE santa.audit_log`)).toBe(PERMISSION_DENIED);
  });

  it("cannot read migration bookkeeping", async () => {
    expect(await pgErrorCode(app`SELECT * FROM santa_meta.schema_migrations`)).toBe(PERMISSION_DENIED);
  });

  it("cannot delete event settings or add a second settings row", async () => {
    expect(await pgErrorCode(app`DELETE FROM event_settings`)).toBe(PERMISSION_DENIED);
    expect(await pgErrorCode(app`INSERT INTO event_settings (id) VALUES (1)`)).toBe(PERMISSION_DENIED);
  });
});

describe("audit_log is append-only", () => {
  it("santa_app can append and read", async () => {
    await app`INSERT INTO audit_log (actor_label, action) VALUES ('test', 'test.append')`;
    const rows = await app`SELECT action FROM audit_log WHERE action = 'test.append'`;
    expect(rows.length).toBeGreaterThan(0);
  });

  it("santa_app cannot update, delete or truncate", async () => {
    expect(await pgErrorCode(app`UPDATE audit_log SET reason = 'x'`)).toBe(PERMISSION_DENIED);
    expect(await pgErrorCode(app`DELETE FROM audit_log`)).toBe(PERMISSION_DENIED);
    expect(await pgErrorCode(app`TRUNCATE audit_log`)).toBe(PERMISSION_DENIED);
  });

  it("even the owner is blocked by the trigger", async () => {
    expect(await pgErrorCode(owner`UPDATE santa.audit_log SET reason = 'x'`)).toBe(PERMISSION_DENIED);
    expect(await pgErrorCode(owner`DELETE FROM santa.audit_log`)).toBe(PERMISSION_DENIED);
    expect(await pgErrorCode(owner`TRUNCATE santa.audit_log`)).toBe(PERMISSION_DENIED);
  });
});

describe("no plaintext pairing data in the schema", () => {
  async function columns(table: string) {
    return owner<{ column_name: string; data_type: string }[]>`
      SELECT column_name, data_type FROM information_schema.columns
      WHERE table_schema = 'santa' AND table_name = ${table} ORDER BY ordinal_position`;
  }

  async function foreignKeyTargets(table: string) {
    const rows = await owner<{ target: string }[]>`
      SELECT confrelid::regclass::text AS target FROM pg_constraint
      WHERE contype = 'f' AND conrelid = ${"santa." + table}::regclass`;
    return rows.map((r) => r.target).sort();
  }

  it("assignments hold only tags and ciphertexts, never user ids", async () => {
    const cols = await columns("assignments");
    expect(cols.map((c) => c.column_name)).toEqual([
      "id",
      "generation_id",
      "santa_tag",
      "child_tag",
      "santa_ct",
      "child_ct",
      "key_version",
      "version",
      "spun_at",
      "santa_notice_pending",
      "created_at",
      "updated_at",
    ]);
    for (const c of cols.filter((c) => /_(tag|ct)$/.test(c.column_name))) expect(c.data_type).toBe("bytea");
    expect(await foreignKeyTargets("assignments")).toEqual(["santa.generations"]);
  });

  it("messages reference an assignment, not a santa or child, and the body is encrypted", async () => {
    const cols = await columns("messages");
    const names = cols.map((c) => c.column_name);
    expect(names).not.toContain("body");
    // from_santa only says which side of the row wrote it; it names nobody.
    expect(names.filter((n) => n !== "from_santa").some((n) => /santa|child|sender|recipient|user/.test(n))).toBe(false);
    expect(cols.find((c) => c.column_name === "body_ct")?.data_type).toBe("bytea");
    expect(await foreignKeyTargets("messages")).toEqual(["santa.assignments"]);
  });

  it("hints name their recipient but never their sender", async () => {
    const cols = await columns("hints");
    const names = cols.map((c) => c.column_name);
    expect(names.some((n) => /sender_id|author|santa|user|created_by/.test(n))).toBe(false);
    expect(cols.find((c) => c.column_name === "sender_tag")?.data_type).toBe("bytea");
    expect(await foreignKeyTargets("hints")).toEqual(["santa.generations", "santa.users"]);
  });

  it("message reports do not record who reported", async () => {
    const names = (await columns("message_reports")).map((c) => c.column_name);
    expect(names.some((n) => /reporter|reported_by|user/.test(n))).toBe(false);
  });
});

describe("integrity constraints", () => {
  const userIds: string[] = [];
  let generationId: string;

  beforeAll(async () => {
    for (const name of ["con_a", "con_b", "con_c"]) {
      const [u] = await owner<{ id: string }[]>`
        INSERT INTO santa.users (username, display_name, password_hash, status)
        VALUES (${name}, ${name}, 'not-a-real-hash', 'active') RETURNING id`;
      userIds.push(u.id);
    }
    const [g] = await owner<{ id: string }[]>`
      INSERT INTO santa.generations (participant_count) VALUES (3) RETURNING id`;
    generationId = g.id;
  });

  const assignmentRow = (santaTag: Buffer, childTag: Buffer) => ({
    generation_id: generationId,
    santa_tag: santaTag,
    child_tag: childTag,
    santa_ct: randomBytes(40),
    child_ct: randomBytes(40),
    key_version: 1,
  });

  it("one Santa row and one Child row per person per generation", async () => {
    const s = randomBytes(32);
    const c = randomBytes(32);
    await app`INSERT INTO assignments ${app(assignmentRow(s, c))}`;
    expect(await pgErrorCode(app`INSERT INTO assignments ${app(assignmentRow(s, randomBytes(32)))}`)).toBe("23505");
    expect(await pgErrorCode(app`INSERT INTO assignments ${app(assignmentRow(randomBytes(32), c))}`)).toBe("23505");
  });

  it("tags must be exactly 32 bytes", async () => {
    expect(await pgErrorCode(app`INSERT INTO assignments ${app(assignmentRow(randomBytes(8), randomBytes(32)))}`)).toBe("23514");
  });

  it("only one active generation at a time", async () => {
    expect(await pgErrorCode(app`INSERT INTO generations (participant_count) VALUES (3)`)).toBe("23505");
  });

  it("a generation needs at least 3 participants", async () => {
    await owner`UPDATE santa.generations SET status = 'reset' WHERE id = ${generationId}`;
    try {
      expect(await pgErrorCode(app`INSERT INTO generations (participant_count) VALUES (2)`)).toBe("23514");
    } finally {
      await owner`UPDATE santa.generations SET status = 'active' WHERE id = ${generationId}`;
    }
  });

  it("one dinner vote per person", async () => {
    const [opt] = await app<{ id: string }[]>`INSERT INTO dinner_options (label) VALUES ('Biryani') RETURNING id`;
    await app`INSERT INTO dinner_votes (user_id, option_id) VALUES (${userIds[0]}, ${opt.id})`;
    expect(await pgErrorCode(app`INSERT INTO dinner_votes (user_id, option_id) VALUES (${userIds[0]}, ${opt.id})`)).toBe("23505");
  });

  it("one activity vote per person", async () => {
    const [opt] = await app<{ id: string }[]>`INSERT INTO activity_options (label) VALUES ('Bowling') RETURNING id`;
    await app`INSERT INTO activity_votes (user_id, option_id) VALUES (${userIds[0]}, ${opt.id})`;
    expect(await pgErrorCode(app`INSERT INTO activity_votes (user_id, option_id) VALUES (${userIds[0]}, ${opt.id})`)).toBe("23505");
  });

  it("break-glass: cannot target yourself or approve your own request", async () => {
    const reason = "Testing the constraint here";
    expect(
      await pgErrorCode(app`
        INSERT INTO break_glass_requests (requester_id, target_user_id, scope, reason)
        VALUES (${userIds[0]}, ${userIds[0]}, 'child', ${reason})`),
    ).toBe("23514");
    expect(
      await pgErrorCode(app`
        INSERT INTO break_glass_requests (requester_id, target_user_id, scope, reason, approver_id)
        VALUES (${userIds[0]}, ${userIds[1]}, 'child', ${reason}, ${userIds[0]})`),
    ).toBe("23514");
  });

  it("usernames are lowercase, 3-32 chars, and unique", async () => {
    const insert = (username: string) =>
      app`INSERT INTO users (username, display_name, password_hash) VALUES (${username}, 'X', 'h')`;
    expect(await pgErrorCode(insert("Sai"))).toBe("23514");
    expect(await pgErrorCode(insert("ab"))).toBe("23514");
    expect(await pgErrorCode(insert("con_a"))).toBe("23505");
  });

  it("new users start pending and as participants", async () => {
    const [u] = await app<{ status: string; role: string }[]>`
      INSERT INTO users (username, display_name, password_hash) VALUES ('fresh_user', 'Fresh', 'h')
      RETURNING status, role`;
    expect(u).toEqual({ status: "pending", role: "participant" });
  });
});
