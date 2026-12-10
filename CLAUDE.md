# RBS Secret Santa 2026: project context

@AGENTS.md

Private Secret Santa web app for the RBS team at Qvantel (~25–30 people). The full design
and every decision made so far are in **`docs/DESIGN.md`**. Read it before changing
behaviour. This file is the quick hand-over for a new session.

## Working agreement (from the user)

- Build phase by phase. After each phase, summarise what works, what is tested and what
  comes next, then **wait for the user's go-ahead**.
- Ask before changing anything that affects **privacy or assignment logic**. For everything
  else, use sensible defaults and say what was assumed.
- The user writes casually and briefly. Keep answers clear and well structured.
- Don't commit to git unless asked (nothing is committed yet; the repo is initialised on `main`).

## Status (as of 2026-11-30)

| # | Phase | Status |
|---|---|---|
| 1 | Setup, schema, roles/RLS | ✅ done |
| 2 | Auth (username + password, admin approval, admin password reset) | ✅ done |
| 3 | Dashboard + wishlists | ✅ done |
| 4 | Draw (generation) + one-time spin + My Mission | ✅ done |
| 5 | Anonymous messaging + moderation | ✅ done |
| 6 | Admin (overview, settings/dates, rules, announcement, drop-out / late-join) | ✅ done |
| 7 | Dinner voting | ✅ done |
| 8 | Break-glass emergency access + audit log viewer | ✅ done |
| 10 | UI polish (Christmas theme, interactive tree, lights, transitions) | ✅ done; 2026-12-01: Santa loader + blur overlay, admin redesign, timeline polish |
| — | **Wish pictures** (up to 3 photos per wish, shrunk in the browser to ≤30 KB WebP, stored in Neon Object Storage; 3D "Peek inside" gift reveal, cards fan out, click to enlarge) | ✅ done 2026-12-02; 0011 + 0012 applied to Neon |
| — | **Hint Board** (`/hints`: anonymous clues from Santas for their own Child, signed comments + @mention guesses with a suspects tally, admin hide) | ✅ done 2026-12-10; 0013 applied to Neon. Admins can hide or delete hints/comments. Desktop nav: no icons below xl, name only in the user menu (7 tabs must fit on one line) |
| — | **Big Reveal page** (admin moves locked → revealed; everyone sees their own Santa; optional full list) | ⏳ not started |
| 9 | **Hardening** (strict CSP with nonces, log/error leak review, `npm audit`, Playwright e2e + privacy tests, 30-day data retention clean-up) | ⏸ skipped for now at the user's request |
| 11 | **Deploy** (Vercel + Neon Postgres, production secrets incl. `SANTA_MASTER_KEY` + backup copy, migrations, create admins Sai & Alan) | ⏳ not started |

**Next session:** the user will ask for **a few UI changes** first. Then likely the Big Reveal
page, then Phase 9 and Phase 11. Event dates are set by the admins in Admin → Settings.

## Key decisions (don't silently change)

- Auth: username + password (Argon2id via Node's built-in `crypto.argon2`); no email at all.
  Forgotten password → admin resets it (one-time temp password, forced change, audited).
- Signups start **pending** until an admin approves. "Registration" = having an approved account.
- Admins: Sai and Alan (both also play). Remote teammates are in the pool.
- Drop-out / late join: only the **Santa** whose Child changed is notified; the Child's
  messages follow them to their new Santa.
- No Supabase: plain Postgres via `postgres.js`. The app connects as the least-privilege
  role `santa_app`; migrations run as the owner.
- Next.js Cache Components are **off** on purpose (nothing per-user is cached).
- Wish pictures live in the **private** Neon bucket `uploads` (declared in `neon.ts`). Keys are
  read as `NEON_STORAGE_ENDPOINT` / `_ACCESS_KEY_ID` / `_SECRET_ACCESS_KEY` (set these in
  Vercel); locally the `AWS_*` names from `neon env pull` work as a fallback. Never rely on
  the `AWS_*` chain on Vercel: Lambda fills those with its own keys (`src/lib/storage-config.ts`). `santa.wishlist_images` rows keep only
  a random key (`wishes/<uuid>.webp`), up to 3 per wish; `/wish-image/<uuid>.<ext>` serves it to signed-in members only.

## Privacy invariants (tests enforce these; keep them green)

- `santa.assignments` holds no plaintext user ids: HMAC tags (domain-separated,
  per-generation) plus AES-256-GCM ciphertexts. Crypto runs only in Node
  (`src/lib/server/crypto.ts`); the key never reaches the DB or the browser.
- No endpoint or admin page lists pairings. Admins see counts only. The only exception is
  break-glass (one answer, second-admin approval, 10 minutes, audited, never stored).
- The spin takes no input except the session user; it is idempotent and transactional.
- Messages store no sender or recipient columns; bodies are encrypted; no read receipts to
  the sender.
- The audit log is append-only (DB trigger + grants) and never contains a pairing,
  password or message text.
- Child names never go in page titles or URLs; the mission page is `no-store`; the
  wishlist board uses in-page filtering (no per-person URLs).
- Hints: no sender column, only a keyed per-generation `sender_tag`; the board has no
  sender field, no "mine" flag and an hour-rounded time; posting checks the spin
  **before** the recipient, then that the recipient is the sender's own Child.
- Wish pictures: the board loads **every** picture up front (never lazily), so peeking
  makes no request of its own; My Mission inlines the Child's pictures as data URIs.

## Code map

```
db/migrations/              SQL migrations 0001–0013 (schema, security, announcement, voting
                            status, break-glass, activities, …, wishlist links + note, pictures ×3,
                            hint board + comments)
scripts/                    db-local.sh (private Postgres), migrate.ts, create-admin.ts,
                            storage-check.mts (`npm run storage:check`: bucket round trip;
                            .mts because files-sdk is ESM-only and tsx loads .ts as CJS)
src/lib/server/             server-only logic: auth/, admin/, draw/ (cycle, admin, mission,
                            changes), messages.ts, wishlist.ts, dinner.ts, crypto.ts, …
src/app/(auth)/             login, signup, pending, change-password (snowy night layout)
src/app/(app)/              signed-in pages: dashboard, mission, wishlist(s), messages,
                            dinner, rules, admin/*
src/components/             ui.tsx (Button, Surface, PageHeader, Badge, LinkTabs, …),
                            page.tsx (<ViewTransition> wrapper), site-header/nav,
                            festive/ (christmas-tree, StringLights, Snowfall, TreeLogo,
                            effects-toggle), countdown, simple-markdown, results-bars
tests/unit, tests/db        Vitest (unit + real-Postgres tests); helpers in tests/helpers
```

## UI conventions

- Theme tokens are in `src/app/globals.css`: `cream`, `paper`, `ink`, `muted`, `santa`,
  `pine`, `pine-deep`, `gold`, `gold-ink` (use for gold *text*), `berry`; fonts `font-script`
  (Caveat, headings) and Quicksand (body); easing `ease-out-soft` / `ease-spring`.
- Utility classes: `.rise` (staggered entrance via `style={{"--i": n}}`), `.pop`, `.grow-x`.
  Looping decorations must carry `.fx` (paused by the lights switch, a hidden tab and
  reduced motion).
- Every page wraps its content in `<Page>` (admin pages get it from `admin/template.tsx`)
  for the smooth page transition.
- Icons are `lucide-react`, not emoji. Animate transform/opacity only. Keep touch targets
  ≥ 44px. Respect `prefers-reduced-motion`.
- Server-rendered SVG: round trig output / use integer hashing (float differences between
  Node and the browser break hydration).
- The user wants a rich Christmas look with interactive bits and **very smooth transitions**.
  They asked to use the **ui-ux-pro-max** skill: cloned at `~/ext/ui-ux-pro-max-skill`
  (untrusted third-party code; run it only via `~/ext/uxskill.sh "<query>" --domain <d>`,
  which runs it in Python isolated mode). It had no Christmas palette/style match; the
  brief's palette is used.

## Running things (WSL OracleLinux_9_5, no sudo)

- From Windows tools use `wsl.exe -d OracleLinux_9_5 --exec bash -lc '…'`. **`--exec` is
  required**; without it an outer shell expands `$(…)`.
- **`.env.local` in this folder points at the Neon database** (the local Postgres cluster
  belongs to the older `~/Secret_Santa_2026` copy). Don't set up local databases, run
  migrations or seed data from here. Test only against the user's dev server on 3100.
  The dev passwords below are out of date; ask the user to log in.
- `npm run db:start` (private Postgres 16 on port 54329, data in `.pgdata/`), then
  `npm run dev` → http://localhost:3100 (port 3000 is used by another app).
- The user often runs **their own** dev server on 3100 and edits local data (dates,
  announcement, extra users). Don't kill their server or reset their data; if a test
  needs to change it, say so and restore it.
- Checks: `npm run typecheck`, `npm run lint`, `npm test` (304 tests; rebuilds the
  `santa_test` DB on 54329, whose cluster lives in `~/Secret_Santa_2026`: start it with
  `bash scripts/db-local.sh start` from there), `npm run build`.
- Local dev accounts (dev DB only): `sai` / `north-pole-2026` (admin),
  `alan` / `reindeer-games-26` (admin), `rahul` / `snowman-builder-9`, plus `priya`
  (password unknown; reset via Admin → People). Admins can be created or reset with
  `npm run admin:create -- <username> "<Name>" [--reset-password]`.
- Browser testing via the Playwright MCP tools works against localhost:3100. Screenshots go
  in `.playwright-mcp/` (git-ignored; delete afterwards). Elements with looping
  animations (e.g. the tree star) need `click({ force: true })`.

## Testing habits that worked

- For each new rule, write the test, then do a quick **mutation check** (break the code,
  confirm the test fails, restore it).
- DB tests share one database and the audit log is append-only. Filter by this test's
  freshly created users, and use `tests/helpers/draw.ts` (`freshEvent`, `storedPairs`).
- Admins also play, so a randomly drawn Santa/Child may be the admin. Pick explicit
  non-admins when a test needs one.
