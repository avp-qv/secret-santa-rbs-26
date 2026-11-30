# RBS Secret Santa 2026

Private Secret Santa web app for the RBS team at Qvantel. Design and privacy
model: [docs/DESIGN.md](docs/DESIGN.md).

Stack: Next.js (App Router) + TypeScript + Tailwind, plain Postgres via
`postgres.js`, Vitest. No third-party auth: username + password, with admin
resets.

## Local setup (WSL)

Requires Node 24+ and the Postgres 16 binaries in `/usr/pgsql-16/bin`
(override with `PG_BIN=...`). No sudo or Docker needed.

```bash
npm install
npm run db:init      # writes .env.local with random secrets, creates a private
                     # cluster in ./.pgdata on port 54329, plus santa_dev/santa_test
npm run db:migrate   # applies db/migrations to santa_dev
npm test             # unit + database security tests (rebuilds santa_test)
npm run dev          # http://localhost:3100
```

After a reboot, run `npm run db:start` (and `npm run db:stop` to stop it).
`bash scripts/db-local.sh psql` opens a shell on the dev database as the owner.

## Admin accounts

Admins are created from the command line (never through signup):

```bash
npm run admin:create -- sai "Sai"       # prints a one-time temporary password
npm run admin:create -- alan "Alan"
npm run admin:create -- sai --reset-password   # if an admin is locked out
```

Everyone else signs up at `/signup` and waits until an admin approves them
under **People**. Forgotten passwords: an admin uses **Reset password** there
and shares the temporary password privately.

## Scripts

| Script | What it does |
|---|---|
| `npm test` | All tests (`test:unit`, `test:db`) |
| `npm run typecheck` | Generates Next route types, then `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run db:migrate` | Apply pending migrations as the owner, set the `santa_app` password |
| `npm run admin:create` | Create or promote an admin (see above) |

## Layout

```
db/migrations/        SQL migrations (schema, roles, grants, RLS)
scripts/              local Postgres helper, migration runner
src/app/              Next.js routes
src/lib/server/       server-only code: env, db pool, encryption
tests/unit/           pure tests
tests/db/             tests against a real Postgres
```
