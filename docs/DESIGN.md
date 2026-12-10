# Design: RBS Secret Santa 2026

Source of requirements: the Build Brief (v2). This file records the agreed
design and every decision made on top of the brief.

## Decisions (2026-11-30)

| Topic | Decision |
|---|---|
| Auth | Username + password (argon2id). No email anywhere. Forgotten password: an admin resets it (one-time temporary password, forced change on next login, all sessions revoked, audited, user is told on login). |
| Signup | Anyone with the link can create an account; it starts **pending** until an admin approves it (`event_settings.signup_requires_approval`). |
| Registration | "Registration" = having an approved, active account. The draw uses all active users. |
| Admins | Sai and Alan. Admins also play. |
| Remote teammates | In the pool (`users.is_remote`). Gift logistics happen outside the app; no addresses are stored. |
| Assignment changes | On drop-out or late join, only the **Santa** whose Child changed is notified (and re-spins). The Child is never told, because that would reveal who their Santa is or was. The Child's earlier messages follow them to their new Santa. |
| Moderation | Admin can hide a reported message, warn the whole group, or send a private warning that the server delivers to the sender without revealing who they are. |
| Break-glass | Needs a second admin's approval when there are two admins; with one admin, it proceeds with the audit entry only. |
| Audit log | Kept; no retention purge. |
| Event dates | To be supplied after the site is built. |
| Hosting | Vercel + any managed Postgres (Neon recommended). |
| Poster images in `Assests/` | The owner's files; not used by the app. |

## Architecture

```
Browser ──HTTPS, httpOnly session cookie──▶ Next.js server
                                             ├─ server-only modules (src/lib/server)
                                             │    ├─ encryption with the master key from env
                                             │    └─ postgres.js as role santa_app
                                             ▼
                                          Postgres (schema `santa`)
```

* The browser never talks to the database. All reads/writes go through server
  code that takes the caller's identity from the session only.
* `santa_app` is not the owner, has no BYPASSRLS, and only the grants it needs.
  `audit_log` is SELECT/INSERT only. Every other role (including PUBLIC and
  any hosting-provider API roles) has no schema usage and no table grants.
* RLS is enabled on every table with policies for `santa_app` only.

## Privacy: pairing data

* `assignments` stores, per Santa:
  * `santa_tag = HMAC(K_tag, "santa" | generation_id | user_id)`, and the same with
    `"child"` for `child_tag`. Domain separation stops anyone from chaining rows
    into the cycle; the generation id makes tags differ after a regenerate.
  * `santa_ct`, `child_ct`: AES-256-GCM, AAD = row id + field + row version.
* `messages` reference the assignment row and store an encrypted body. No
  santa/child/sender/recipient columns.
* Keys: one 32-byte `SANTA_MASTER_KEY` in the server env, HKDF-derived into an
  encryption key and a tag key; `key_version` is stored per row.
* Not logged, cached or put in URLs/analytics: pairings, message bodies,
  per-viewer wishlist views. Child pages use no ids in URLs; responses are `no-store`.

What this protects against: browsing the DB or a leaked backup/dump without
the key; pairings in DB error text. What it does not: someone holding both
the DB and the server env/deploy rights (they can decrypt), timing
correlation with platform logs, screenshots, people telling each other.
Admin password resets let an admin briefly hold a working password for that
account. This is visible to the user and in the audit log.

## State machine

```
registration_open ⇄ registration_closed ──Generate──▶ generated ──Lock──▶ locked ──Reveal──▶ revealed
                          ▲                               │
                          └───────────Reset───────────────┘
```

* Spin / my Child / send message: `generated`, `locked`. Inbox also in `revealed`.
* Generate needs ≥ 3 active users. Cycle via Fisher-Yates with `crypto.randomInt`
  (uniform over all cycles; rejection sampling for exclusions), validated, encrypted
  and inserted in one transaction together with the state change.
* Spin: one transaction (state check, row lock, decrypt, set `spun_at` if null).
  Idempotent, session-derived identity, request body ignored.
* No unlock. After `locked`, reset only through break-glass with typed confirmation.
* Drop-out (S→X→C ⇒ S→C) and late join (A→B ⇒ A→L→B) re-point one Santa's row,
  bump its version, clear `spun_at`, set `santa_notice_pending`.

## Build phases

1. Setup + schema + roles/RLS ✅
2. Auth (signup, approval, login, sessions, admin password reset, admin bootstrap) ✅

## Auth implementation notes

* Passwords: Argon2id (Node built-in, m=19456 KiB, t=2, p=1), PHC string format.
  Unknown usernames are checked against a dummy hash so timing does not reveal them.
* Sessions: 32 random bytes in an httpOnly, SameSite=Lax cookie (`__Host-` prefixed
  and Secure in production). Only the SHA-256 of the token is stored. 30-day expiry.
  A password change or admin reset revokes all of the user's sessions.
* Rate limits (Postgres, fixed window, bucket names are HMACs so the table is not an
  activity log): login 10/15 min per username and 50/15 min per IP, signup 10/h per IP,
  password change 10/15 min per user.
* Logins are not audited or logged (that would be a timing trail). Admin actions are.
* Next.js Cache Components are off: every session-dependent page renders per request
  and nothing per-user is cached. Dev logging of server action arguments is off.
* Approve/enable/disable only before the draw; afterwards the drop-out / late-join
  tools (phase 6) must be used so the assignment cycle stays valid.

## Dashboard and wishlist notes (phase 3)

* Wishlist: up to 3 items per person, text ≤ 200 chars (invisible/bidi characters
  stripped), priority (Would love / Nice to have / Just an idea), up to 3 optional shop
  links (http/https only, no credentials in the URL, de-duplicated) and an optional note
  ≤ 500 chars. No price (one budget for everyone). Links show as the site name
  ("nike.com"), open in a new tab with `noopener noreferrer`; URLs pasted into the text
  are shown the same way. Owners add, edit, delete and reorder; every write re-checks
  ownership and the lock inside the same transaction.
* Board: one page listing every approved member, with in-page `#anchors` only, so no
  per-person URL reaches request logs. No user ids are sent to the browser.
* Moderation: admins hide/unhide items (reversible, audited without the item text).
  Hidden items vanish for everyone except the owner (flagged) and admins.
  Admins lock/unlock all wishlists (audited).
* Countdowns use the database clock to correct for devices with a wrong clock.
* Forms echo back non-password input on errors, because React resets forms after an
  action runs.

## Draw and spin notes (phase 4)

* Code: `src/lib/server/draw/cycle.ts` (pure cycle logic), `admin.ts` (generate, lock,
  reset, registration, counts-only status), `mission.ts` (spin, mission view).
* Generate (admin, `registration_closed` only, ≥ 3 active members): takes a row lock on
  the settings, shuffles with `crypto.randomInt`, validates, encrypts and inserts the
  rows (sorted by random row id so the on-disk order can't be read back as the chain),
  moves to `generated` and audits `{participants, exclusions}`, all in one transaction.
  Concurrent Generate clicks produce exactly one draw.
* Spin: no input except the session user. In one transaction it checks the state, row-locks
  the caller's row, decrypts and sanity-checks the Child, and sets `spun_at` only if it is
  still null. Concurrent or repeated calls return the same Child, with exactly one
  `firstReveal`. A failure before commit leaves the spin unused. Rate-limited to 30/min.
* Mission page: generic title, `Cache-Control: no-store`, name blurred on return visits
  (tap to show). The wheel is cosmetic and lands on the name the server returned.
  Reduced motion skips the animation. After the Big Reveal the Child stays visible
  but spinning is closed.
* Reset: only in `generated`, needs typed `RESET`, deletes the assignments (and their
  messages), returns to `registration_closed`, audits how many had already spun.
  Lock is one-way; after it, reset is refused (break-glass comes in phase 8).
* Exclusions are supported by the generator (rejection sampling keeps the draw uniform)
  but stay off; there is no admin UI for them yet.

## Messaging notes (phase 5)

* Code: `src/lib/server/messages.ts` (send, outbox, inbox, report, notices) and
  `src/lib/server/admin/moderation.ts`.
* Send takes only the text. The row is found by the sender's `child_tag`, so the message
  always goes to the sender's own Santa. Body: plain text, ≤ 1000 chars, line breaks kept,
  invisible/control characters stripped, AES-GCM encrypted (AAD = message id).
  10/hour and 30/day per user. Open in `generated`/`locked`, closed at the Big Reveal.
* Message rows hold `assignment_id` + `assignment_version`, with no sender or recipient columns.
  * Outbox (sender): only messages on their Santa's row with the row's current version,
    and no read/delivery fields.
  * Inbox (Santa): needs the spin first and shows "Anonymous message". Messages from an
    earlier version are labelled "from your previous Child".
  * **Phase 6 relink must move the remaining Child's messages to their new row and set
    `assignment_version` to that row's version** (decision: the Child's messages follow
    them to their new Santa).
* Reading never writes: rendering or prefetching `/messages` marks nothing read. The page
  calls `markThreadRead` from the browser after it has been shown.
* **Two-way chat (migration 0008):** `messages.from_santa` says which side of the row wrote
  a message (false = the row's Child, true = the row's Santa). It names nobody. Each person
  has two threads: with their Santa (current version only) and with their Child (needs the
  spin; earlier Children's messages are labelled). Hidden messages vanish for the recipient
  and show as hidden to the sender. Relinks move only Child-written messages; a Santa's
  replies stay on the Santa's row. Either side can report what they received; a warning goes
  to the real sender (a row's Santa never changes, so it is always safe for Santa messages).
  The page polls `threadsToken` every 5 s while visible and refreshes when it changes.
* Reports: only the recipient can report. Reporter identity isn't stored, and a second
  report of the same message is ignored. Admins see body, times, reason and status only.
  Actions: dismiss, hide, hide and warn. The warning is written server-side to the sender
  found from the row's Child (refused if the row's version changed since sending). Audit
  entries `message.*` carry no target. Group-wide warnings come with announcements (phase 6).

## Admin notes (phase 6)

* `/admin` is an overview of counts only, with a sub-nav for Draw, People, Reports and Settings.
* Settings (`src/lib/server/admin/settings.ts`): the six dates, entered in India time
  (`src/lib/ist.ts`, fixed +05:30), the budget, signup approval, the announcement banner
  (≤ 1000 chars, on every page) and rules/timeline text. The audit records the names
  of the changed fields, not their values.
* Rules page renders a small Markdown subset (`src/components/simple-markdown.tsx`) as
  React elements: no HTML, no links.
* People: admins can create accounts (pending, one-time password) and delete accounts
  (typed username, never someone in the draw). Each row shows whether the person is in
  the draw (this is public anyway).
* Drop-out (`src/lib/server/draw/changes.ts`): S→X→C becomes S→C. S's row is re-sealed at
  version + 1, its spin is cleared and its notice set. C's current messages move to S's row,
  X's row is deleted and X is disabled. Refused for admins, below 3 people, or if S and C
  are excluded from each other.
* Late join: one uniformly random link A→B becomes A→L→B (the result stays uniform over all
  cycles). A's row is re-sealed with a notice, and L's row is inserted. B's current messages
  move to L. Exclusions are respected.
* In both cases only the Santa whose Child changed is notified, and the admin sees only
  "one Santa's assignment changed". The audit records the person who joined or left.

## Dinner voting notes (phase 7)

* `src/lib/server/dinner.ts`. Voting has three stages (`not_started`, `open`, `closed`;
  migration 0004). An optional deadline closes `open` voting by itself.
* One vote per approved member (primary key on `dinner_votes.user_id`), changeable while
  open, rate-limited to 30/hour. Only active members' votes are counted.
* Results are counts only; nobody, admins included, sees who voted for what. Visibility:
  * `after_close`: everyone sees results once voting closes.
  * `after_vote`: voters see them while voting is open, and everyone after it closes.
  * `hidden`: admins only.
* Admins add, edit and remove options (removing clears that option's votes, so those
  people can vote again) and need at least 2 options to open voting. A deadline in the
  past is refused. Audit entries hold no individual votes.

## Break-glass and audit notes (phase 8)

* `src/lib/server/admin/break-glass.ts`, page `/admin/emergency` (a quiet link in the
  admin sub-nav, not on any dashboard).
* A request is for one person's Child, one person's Santa, or a reset of a locked draw.
  It needs a reason (10–500 chars) and the exact phrase "I understand this reveals hidden
  information". Self-lookups are refused, and the target must be in the current draw.
  Limited to 10 requests per admin per day.
* With another active admin, the request stays pending until that admin approves or
  rejects it (pending requests lapse after 60 min). With a single admin it is approved
  immediately and still audited. The requester can never approve their own request.
* Approval opens a 10-minute window. Only the requester can use it. The answer is
  decrypted on demand, returned only in that response (shown in browser memory with a
  countdown) and never stored in any table or the audit log. The request row has no
  answer column.
* An emergency reset needs an approved reset request plus a typed `RESET`. It runs the
  same `discardDraw` as a normal reset, and the request is marked used.
* Audit: `break_glass.requested` / `approved` / `rejected` / `viewed` / `reset`, with the
  actor, time, reason and the person queried, never the answer. Every request and every
  use notifies the other admins (in-app banner in the admin area).
* Known limitation (inherent): an admin could ask about someone whose Child or Santa turns
  out to be the admin themselves. The second-admin approval and the audit trail are the
  safeguard.
* `/admin/audit`: newest 300 entries, filterable by category, read-only (the table is
  append-only at DB level).

## Hint Board notes (2026-12-10)

* Code: `src/lib/server/hints.ts`, page `/hints` (nav "Hint Board"), migration 0013.
* A Santa posts clues about themselves for their own Child; every member reads every hint.
  Posting takes the sender from the session and needs the drawn state plus the sender's
  spin. **The spin is checked before the recipient**, so trying names can't reveal a Child
  early. Then the server decrypts the sender's own row (`spunChildId`) and accepts only that
  Child. Text: ≤ 250 chars, cleaned like messages, rendered as plain text. Limits: 5/hour,
  15/day, at most 10 hints per Santa (hidden ones count), an exact duplicate is refused.
  Closed at the Big Reveal; the board stays readable.
* `hints` stores `recipient_id` (public on the board) and `sender_tag` =
  HMAC(K_tag, "hint" | generation | user). There is no sender column. The board response has
  no sender field and no "mine" flag, and only an hour-rounded time (India time, cut in
  SQL). The caller's own hints come separately and sit folded in the posting dialog, so the
  board looks the same on everyone's screen. Deleting a hint: sender only, and "already
  gone" for anyone else. Admins can hide/unhide or delete for good (e.g. a hint that names
  the Santa, or bad words), audited with no target or text. Admins get no sender mapping
  anywhere.
* Reset (`discardDraw`) deletes the generation's hints. Drop-out / late join leave hints as
  they are, like messages: removing a Child's hints would tell them their Santa changed.
* Comments (`hint_comments`) are **signed** (they name their author), like chat between
  teammates. A guess is a comment that @mentions a suspect other than the recipient. The card
  tallies "suspects" (one vote per guesser per suspect); nothing ever says whether a guess is
  right. Authors delete their own comments; admins hide or delete any comment (audited with
  the author, never the text). Confirmed 2026-12-10: commenters are named, hint posters
  stay anonymous, and everyone has joined (no more drop-outs expected).
  Comments: ≤ 300 chars, 20/hour, 80/day, and an identical repeat within 10 minutes is refused.
* Mentions are stored as typed (`@username`). `src/lib/mentions.ts` (shared) turns known
  usernames into name chips; the composer suggests teammates after "@".
* The page polls a hash of hint and comment ids (no times) every 8 s, or 30 s when idle,
  and refreshes on change. New hints drop in with a gold glow.

## UI notes (phase 10, polish)

* Direction: the brief's palette (cream, deep red `santa`, evergreen `pine`, gold) as
  tokens in `globals.css`. Gold is decorative only; text on cream uses `gold-ink` for
  contrast. Fonts follow the ui-ux-pro-max "Handwritten Charm" pairing: Caveat for
  festive headings and Quicksand for UI text, self-hosted by `next/font`. Icons are
  `lucide-react` SVGs, not emoji. The skill's database had no Christmas style or palette
  match, so the palette is the brief's, not the tool's.
* Festive components (`src/components/festive/`): header string lights, CSS snowfall,
  an interactive SVG tree (twinkling lights, a star that sparkles and cycles
  twinkle/chase/steady, swinging baubles, presents that wiggle and talk), a tree logo, and
  a lights-and-snow on/off switch (stored in localStorage).
* All looping decoration carries the `fx` class. It pauses when the switch is off or the
  tab is hidden, and it is removed entirely under `prefers-reduced-motion`.
* Motion uses transform/opacity only, with soft ease-out curves. Sections rise in with a
  stagger. Page changes use React `<ViewTransition>` (`components/page.tsx`, plus
  `admin/template.tsx`): a short fade/lift with the header anchored.
* Simplified navigation: six main destinations, account actions in a user menu, a mobile
  menu, and an admin sub-nav with active states.
* The dashboard is a hero (greeting, one primary action, live countdown tiles, tree),
  plus a checklist and a date-ordered timeline. `getSpinStatus` feeds the checklist
  without decrypting anything.
* Server-rendered SVG avoids engine-dependent float output (rounded trig, integer
  hashing), so hydration is stable.
* Loading (the free-tier database can be slow to wake): there are deliberately **no
  `loading.tsx` files**, because they would replace the current page. Instead, the `(app)`
  and admin layouts await nothing and wrap the header and the page in `<Suspense>`, so a
  first visit shows the shell plus the small `<SantaLoader>` straight away. On link clicks
  `<NavigationOverlay>` keeps the old page, blurred, with the Santa on top until the new
  URL renders (20 s safety timeout). Every page still calls its own auth guard.
* Chrome rings mouse-focused SVG buttons via `:focus`; `globals.css` drops the ring for
  `:focus:not(:focus-visible)` and keyboard focus keeps the gold ring.
* Admin area: grouped sticky sidebar, an overview with a stage stepper, "needs your
  attention" list and grouped count cards (`admin/admin-ui.tsx`), Settings in tabs (one
  form, one save), People grouped by status.
3. Dashboard + wishlist ✅
4. Generation + spin ✅
5. Messaging ✅
6. Admin ✅
7. Dinner voting ✅
8. Break-glass + audit ✅ viewer
9. Hardening + tests
10. UI polish ✅ (Big Reveal page still to do)
11. Deploy
