# Neogim (넘김) — A handover is not a message. It's a receipt.

**Neogim** turns 24/7 shift handovers into signed checklists. The outgoing shift writes what the next
shift must know; the incoming shift signs the **critical** items; and a shift **cannot close** until
every critical item has a signature. Each closed shift gets a timestamped, SHA-256-verifiable receipt.

- **Category:** `#workplace-efficiency` — built for the **AWS Amplify Your Ideas Competition**
- **Live demo:** [https://neogim.amplify.app](https://neogim.amplify.app) (production · backend `https://neogim.backend.amplify.app`)
- **Source (MIT):** [github.com/dudgy0204-cyber/neogim](https://github.com/dudgy0204-cyber/neogim)
- **Stack:** Vite + React + TypeScript · AWS Amplify Gen 3 (Hosting · PostgreSQL 17 · Better Auth · Data API · Row-Level Security)
- **Cost:** **$0/month** on the Amplify Basic plan — no AI calls, deterministic guard
- **License:** [MIT](LICENSE)

![Neogim dashboard on desktop](docs/screenshots/desktop.png)

---

## The problem

A handover happens in a chat message or a paper log — and there is no proof anyone read it. The line
that mattered (a sealed lost-and-found wallet, an offline CCTV camera, a fire-panel fault, restricted
access for a VIP arrival) disappears by the next shift, and after an incident the answer is always
"nobody told me."

Neogim's rule is simple:

> **A shift cannot close while a critical item is unsigned.**

The guard is enforced twice — in the web app (`src/lib/guard.ts`) **and** in PostgreSQL
(`guard_close_shift()` trigger in `db/schema.sql`) — so bypassing the UI does not bypass the rule.

## What you can do in the app

| Screen | What it does |
|---|---|
| **Dashboard** (`/`) | Open handovers with critical-signature progress, aggregate stats, recent receipts |
| **New handover** (`/new`) | Write a checklist in four categories — **Security · 보안**, **Facility · 설비**, **Guest · 고객**, **Handover · 인계** — with quick-add templates and a **Critical — requires a signature** switch |
| **Handover detail** (`/handover/:id`) | Close guard banner, progress bars, "Signing as" name, per-item **Acknowledge & sign**, locked **Close blocked** button, **Close shift & issue receipt** |
| **Receipt** (`/receipt/:id`) | Receipt number, `CLOSED · SIGNED` stamp, SHA-256 root hash, signature per item, live **Chain verified** check, Print / Save PDF, Copy Markdown |
| **History** (`/history`) | Timeline grouped by day with status filter (Open / Closed), category filter, and text search |
| **Cloud** (`/cloud`) | Workspace switch (Sandbox ↔ Cloud team), Better Auth sign-up/sign-in, create or join a team with a 6-character code |

### Screenshots

| Close blocked (desktop) | Receipt with Chain verified |
|---|---|
| ![Close blocked banner with 4 critical items pending](docs/screenshots/desktop-handover-blocked.png) | ![Receipt page with root hash and Chain verified card](docs/screenshots/desktop-receipt.png) |

| History timeline | Mobile 390 px |
|---|---|
| ![Handover history timeline with filters](docs/screenshots/desktop-history.png) | ![Mobile 390px handover detail with bottom navigation](docs/screenshots/mobile.png) |

> All demo data is **fictional** — "Northlight Resort & Convention", its people, and every incident are
> invented. No real guest, employee, or company information is included (`is_demo = true` on every
> seeded handover).

---

## Quick start

Requires **Node.js 24+** (tested on v24.24.0).

```bash
npm ci
npm run dev        # http://127.0.0.1:5173
npm run build      # tsc --noEmit && vite build  -> dist/
npm run preview    # http://127.0.0.1:4173 (serves dist/)
npm test           # node --test tests/*.test.ts  -> 7 passing
```

No AWS account is needed: the app opens in the **Sandbox** workspace, a localStorage-backed copy of
the demo dataset (key `neogim.sandbox.v1`). Use **Reset demo data** on the dashboard or in Cloud to
restore it.

### 90-second walkthrough

1. Open the dashboard → the first card is **Night A → Day B** with *4 critical pending*.
2. Open it → banner **“Close blocked · 4 critical items need a signature.”** Click the locked
   **Close blocked · 4 critical pending** button → a warning toast appears and nothing closes.
3. The signer field is prefilled with the incoming lead (`S. Han`). Click **Acknowledge & sign** on the
   four critical items. Each one flips to *Signed by S. Han · time · sig 3f9a…*.
4. The banner turns green → **Close shift & issue receipt** → the receipt opens with
   **Chain verified**.
5. Open **History** → filter by status/category or search "wallet"; try the **390 px** mobile view.

---

## Architecture

```
┌──────────────────────────────── Browser (Vite + React + TypeScript SPA) ────────────────────────────────┐
│  Dashboard · New handover · Handover detail · Receipt · History · Cloud                                │
│                                                                                                         │
│  src/lib/workspace.tsx ── BackendAdapter interface (src/lib/adapter.ts)                                 │
│        │                                                                                                │
│        ├── LocalAdapter   (Sandbox: localStorage, seeded demo data, works offline)                      │
│        └── AmplifyAdapter (Cloud: @aws-amplifygen3/backend-client-js — lazily loaded)                   │
│                                                                                                         │
│  src/lib/guard.ts  → deterministic close guard (criticalPending === 0)                                  │
│  src/lib/receipt.ts → SHA-256 ack signatures, receipt root hash, offline verification                  │
└───────────────────────────────────────┬─────────────────────────────────────────────────────────────────┘
                                        │ publishable key (anon) + user JWT (authenticated)
                                        ▼
┌──────────────────────────── AWS Amplify Gen 3 backend branch (Basic, $0) ──────────────────────────────┐
│  Amplify Hosting (static CDN)                                                                           │
│  PostgreSQL 17 · migrations/0001_neogim.sql (from db/schema.sql)                                        │
│    teams · team_members · shift_handovers · handover_items · receipts                                   │
│    RLS: team isolation via private.team_ids(); anon reads only is_demo rows; anon can never write      │
│    Triggers: guard_close_shift() → CLOSE_BLOCKED · guard_item_ack() · guard_receipt()                   │
│    RPC: public.create_team(p_name, p_display_name) · public.join_team(p_code, p_display_name)           │
│  Better Auth at /auth (email + password)                                                                │
│  Data API at /rest/<table>, /rest/rpc/<name> (PostgREST-compatible)                                     │
└─────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

No AI service is called. The guard is arithmetic ("every critical item has `acknowledged_at`") and the
signature is SHA-256 — nothing to pay for and nothing probabilistic about whether a shift may close.

### Project structure

```
neogim-mvp/
├── src/
│   ├── App.tsx · main.tsx · styles.css · types.ts
│   ├── lib/
│   │   ├── guard.ts            # close-shift guard (pure function)
│   │   ├── receipt.ts          # canonical strings, SHA-256, verification, Markdown export
│   │   ├── seed.ts             # fictional demo dataset (is_demo, relative dates)
│   │   ├── localAdapter.ts     # Sandbox workspace (localStorage)
│   │   ├── amplifyAdapter.ts   # Cloud workspace (Amplify Data API + Better Auth)
│   │   ├── adapter.ts · env.ts · workspace.tsx · constants.ts · format.ts
│   ├── components/             # Layout, Icons, Toast, HandoverCard, ui atoms
│   └── pages/                  # Dashboard · NewHandover · HandoverDetail · ReceiptPage · History · CloudPage
├── db/schema.sql               # PostgreSQL 17 migration: tables, RLS policies, grants, triggers, RPCs
├── scripts/keepalive.sh        # 4-day keep-alive for the judging window (7-day idle pause defense)
├── tests/neogim.test.ts        # 7 unit tests (guard, hashing, tamper detection, seed integrity)
├── docs/
│   ├── demo-script.md          # <3:00 demo video script (+ YouTube description)
│   ├── article-draft.md        # Builder Center article draft (500+ words, sections a–g)
│   ├── deploy-checklist.md     # 5-minute pre-flight before AWS sign-up / GitHub / deploy
│   └── screenshots/            # desktop.png · mobile.png · desktop-receipt.png · …
├── index.html · vite.config.ts · tsconfig.json · package.json · package-lock.json
├── LICENSE (MIT) · .env.example · .gitignore
```

---

## Signatures and receipts (verifiable offline)

Every acknowledgement and every receipt is a SHA-256 hash (Web Crypto) over a documented canonical
string — see `src/lib/receipt.ts`.

```
ack:     neogim-ack-v1|handoverId|itemId|category|criticality|title|signer|acknowledgedAt
receipt: neogim-receipt-v1
         handoverId
         siteName
         teamName
         shiftDate
         outgoingShift
         incomingShift
         outgoingLead
         incomingLead
         issuedAt
         position:id:category:criticality:title:ackSignature-or-UNSIGNED   (one line per item, ordered)
```

- `ackSignature` = SHA-256 of the `ack` string. Stored on the item with the signer and timestamp.
- `rootHash` = SHA-256 of the `receipt` string. The receipt number is `NG-<UTC yyyymmdd>-<first 6 hex>`.
- The receipt page recomputes **every** acknowledgement signature and the root hash from the stored rows
  and reports **Chain verified** — or exactly which item/signer/timestamp broke.
- Changing an item title, a signer, or a time breaks the root hash; the database also rejects edits to
  acknowledged fields (`guard_item_ack()` trigger) and has no `UPDATE`/`DELETE` grant on `receipts`.
- **Tamper-evident, not tamper-proof.** "Chain verified" means every stored row still hashes to the
  stored signatures and the stored root hash — there is no previous-hash chain. Triggers and grants
  block edits made through the Data API; the database owner (service_role / SQL console) could still
  rewrite rows, and that would surface as a failed verification rather than a silent pass.

## Data model & row-level security (`db/schema.sql`)

| Table | Purpose | Access |
|---|---|---|
| `teams` | Team name + 6-char join code | `authenticated` select own teams only; created via `create_team()` |
| `team_members` | Membership, display name, role | select own teams; writes only via `create_team()` / `join_team()` |
| `shift_handovers` | One handover (shift route, leads, status, `is_demo`) | team members select/insert/update; creator delete only while `open`; `anon` select where `is_demo` |
| `handover_items` | Checklist items + acknowledgement columns | team members select/insert/update/delete while parent is `open`; `anon` select demo only |
| `receipts` | Append-only receipt ledger (one per closed handover) | team members select/insert; `anon` select demo only; **no update/delete** |

- Owner/user columns are `text not null default auth.uid()` to match `auth.uid()::text`.
- Policies use `(select auth.uid())` and a `security definer` helper `private.team_ids()` for team
  checks (no recursive policies).
- `anon` (publishable key only) can read `is_demo = true` rows and never write anything.
- A `BEFORE UPDATE` trigger `guard_close_shift()` raises `CLOSE_BLOCKED` if any critical item is
  unsigned, stamps `closed_at`, forbids reopening, and freezes a closed handover (header, status,
  timestamps, `is_demo`) with `CLOSED_FROZEN`. A closed handover cannot be deleted (creator delete
  requires `status = 'open'`), so its receipt cannot be cascaded away.
- `guard_item_ack()` locks the acknowledgement fields, forbids moving an item to another handover,
  and rejects making a critical item non-critical (`CRITICAL_LOCKED`). Item writes are allowed only
  while the parent handover is `open`, and an unsigned critical item cannot be deleted.
- `handovers_update_team` requires `is_demo = false` in `WITH CHECK`, so a team member cannot expose
  a real handover to `anon` by flipping its demo flag.
- `join_team()` returns one team row for a valid code and zero rows for an unknown one (the app
  shows "The team was not found."). Failed attempts are recorded in the private `join_attempts`
  table — 10 per user per hour — and the next attempt raises `JOIN_RATE_LIMITED`. Join codes use 6
  characters from a 31-symbol alphabet (31⁶ ≈ 8.9 × 10⁸).
- These rules apply to requests made as `anon` / `authenticated` through the Data API; the database
  owner is not constrained by them (see "Tamper-evident, not tamper-proof" above).

## Connecting the Cloud workspace (AWS Amplify Gen 3)

The Cloud adapter is already in the bundle but activates only when the build has a backend URL and
publishable key. Amplify injects both while building an app with a backend; `vite.config.ts` inlines
them via `define` (they are not `VITE_`-prefixed):

| Variable | Meaning |
|---|---|
| `AMPLIFY_BACKEND_URL` | `https://…` base URL of the backend branch (`/rest` and `/auth` are appended by the SDK) |
| `AMPLIFY_BACKEND_PUBLISHABLE_KEY` | branch publishable key — **not a secret**; grants the `anon` role and is gated by RLS |
| `VITE_AMPLIFY_BACKEND_URL` / `VITE_AMPLIFY_BACKEND_PUBLISHABLE_KEY` | optional overrides for local dev (`.env.local`; see `.env.example`) |

```bash
aws amplifygen3 local init --type fullstack
cp db/schema.sql migrations/0001_neogim.sql
aws amplifygen3 deploy                        # preview
aws amplifygen3 deploy --env production       # https://<app>.amplify.app
```

See **[docs/deploy-checklist.md](docs/deploy-checklist.md)** for the 5-minute pre-flight (build gates,
Agent Toolkit proof, GitHub, RLS/trigger tests, keep-alive, ship gate). The adapter is type-checked and
bundled in `npm run build`, and it runs against the live production backend (`https://neogim.backend.amplify.app`,
deployed 2026-12-27: anonymous reads return `[]` and anonymous writes are refused with `42501`, an unsigned
critical item blocks close with `CLOSE_BLOCKED`, and a signed, closed shift's receipt verifies as **Chain verified**).

### Keep-alive during judging

Amplify Basic pauses a backend after **7 days without traffic**, and a paused backend does not wake on
requests. `scripts/keepalive.sh` is designed for a **4-day interval** schedule during
2027-01-17 → 2027-02-13 KST: it checks the static URL, sends one anon Data API read, reads
`aws amplifygen3 app get`, resumes the backend when paused, and appends a log line. Exit codes:
`0` healthy · `2` AWS login expired · `3` still unreachable after resume · `4` static site down.
`DRY_RUN=1 scripts/keepalive.sh` prints the plan without any network call.

---

## How this maps to the judging rubric (4 × 25%)

| Criterion | How Neogim answers it |
|---|---|
| **Technical innovation and originality** | A close-shift *guard* enforced in the app **and** in a PostgreSQL trigger; tamper-evident SHA-256 acknowledgement signatures and a receipt root hash recomputed in the browser; locked acknowledgements, frozen closed handovers and a non-bypassable guard in the database; team RLS built on `security definer` helpers; Amplify Gen 3's new backend (PostgreSQL 17 + Better Auth + Data API) with the official JS client |
| **Craft and execution** | Responsive 390 px and desktop layouts, accessible labels/aria-live, empty/loading/error states, toast feedback, offline Sandbox fallback, clean TypeScript build, 7 unit tests, 0 console errors in the headless-browser run |
| **Usefulness and impact** | A specific user (the shift lead of a 3–15 person 24/7 team), a daily failure mode drawn from the author's casino security and guest-services experience, and a hard rule that prevents the "nobody told me" gap before the shift closes |
| **Creativity and storytelling** | "A handover is not a message. It's a receipt." — the product, the visual language (paper checklist, signature stamp, receipt document) and the demo all carry one idea; the receipt is the artifact and the proof |

---

## Docs

- [docs/demo-script.md](docs/demo-script.md) — under-3-minute English demo script + YouTube description (`#AWSAmplifyCompetition` first line)
- [docs/article-draft.md](docs/article-draft.md) — Builder Center article draft (sections a–g incl. cost)
- [docs/deploy-checklist.md](docs/deploy-checklist.md) — AWS / GitHub / deploy pre-flight
- [docs/agent-toolkit-proof.md](docs/agent-toolkit-proof.md) — Agent Toolkit proof: `aws agent-toolkit add-skill --skill-name aws-amplify` (v3) install transcript and the `aws amplifygen3` commands it guided (see deploy checklist step 3)

## Tests & verification

- `npm run build` — TypeScript strict check + Vite production build (0 errors)
- `npm test` — 7 unit tests: guard blocks/allow rules, deterministic signature binding, tamper
  detection, demo-seed receipt verification, root hash sensitivity to time
- A headless Chromium run (not committed) checks the full desktop flow (blocked close → 4 signatures →
  close → receipt **Chain verified**), history filters and search, creating a handover through the form,
  the 390 px mobile layout, and zero console errors

## Limits & next steps

- The receipt insert happens right after the handover update (safe to retry, but not one transaction
  yet — a `close_handover()` RPC could make it atomic).
- `db/schema.sql` is applied as migration `20261227101542_neogim_schema` on the preview and
  production branches. The preview branch passed the step-6 guard-bypass checks 42/42 before
  production went live (`docs/proof/preview-security-results-2026-12-27.json`); production repeated
  the core smoke flow (anon read `[]` / write refused, `CLOSE_BLOCKED`, sign, close, receipt
  **Chain verified**).
- A signature is tamper-evident (a stored row changed later no longer hashes to its signature or the
  receipt root), not a legal e-signature or an external timestamp.
- Neogim proves that the next shift *signed* an item, not that they understood it.
- Ideas next: shift roster, push reminders for unsigned critical items, CSV export for incident reviews.
- Demo data is fictional and lives in the browser Sandbox; do not enter real guest or company data there.

## License

[MIT](LICENSE) © 2026 dudgy0204-cyber
