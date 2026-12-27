# Neogim: I Turned the 6 A.M. Shift Handover Into a Signed Receipt

> **DRAFT — publish-time checklist at the bottom. `[LIVE_URL]` and `[REPO_URL]` are filled in
> (production verified 2026-12-27). Still pending: `[VIDEO_URL]`. Delete this block before publishing.**

**Short description (≤512 chars):**
Neogim turns a 24/7 shift handover into a signed checklist. Critical items block closing the shift
until the incoming shift acknowledges them, and every closed shift gets a SHA-256 receipt. Built with
AWS Amplify Gen 3 (PostgreSQL 17, Better Auth, Data API, RLS) at $0/month on the Basic plan.

**Tags (max 5):** `aws-amplify`, `amplify-gen3`, `postgresql`, `workplace-efficiency`,
`amplify-your-ideas`

---

## (a) Overview — the problem I keep seeing at 6 a.m.

For about a year I worked security and guest-services shifts at a casino resort in Korea: a 24/7
operation where the building never closes and the people who know what happened never overlap. The
handover happened at shift change — a few minutes of talking, a chat message, a line or two in a paper
log. Then the outgoing team went home.

The failure mode is always the same. A wallet is handed in at 1:35 a.m. and sealed in the safe. A CCTV
camera at the loading dock is offline. A VIP delegation is arriving at nine and two credentials are
still pending. A fire panel threw a transient fault at 4:05. These are exactly the items that vanish
between "I told the next shift" and "nobody told me" — and they are the items that turn into an incident
report, or a lost guest's property, or a dispute about who said what.

Every tool I tried treats the handover as a **message**. Messages are easy to send and impossible to
prove. There is no record that the next shift actually read the one line that mattered.

**Neogim** (Korean for "handing over") treats a handover as a **receipt**. The outgoing shift writes a
short checklist in four categories — Security, Facility, Guest, Handover — and marks the items that must
not slip through as **critical**. The incoming shift signs each critical item. Until every critical item
has a signature, **the shift cannot be closed**. When it closes, Neogim issues a timestamped receipt
with a SHA-256 root hash over every item and every acknowledgement.

It is built for the shift lead of a 3–15 person 24/7 team: hotel front desk, hospital ward, factory
line, convenience store, security control room. The first user is me — and the first dataset is a
fictional resort property so nobody's real guest data is ever at risk.

*Screenshot 1 — Dashboard (desktop): open handovers, critical items awaiting signature, recent receipts.*
`![Neogim dashboard showing 2 open handovers, 6 critical items awaiting signature, 15 signed acknowledgements and 3 receipts](docs/screenshots/desktop.png)`

---

## (b) The "aha" moment

I started by building a checklist app. Halfway through, I realized the unit of value is not the
checklist and not the message — it is the **acknowledgement**. The feature that makes Neogim different
is a refusal: the **Close shift** button says *no* while a critical item is unsigned. The close guard is
not a warning banner; it is a hard gate. Click it and nothing happens except a message: *"Close blocked ·
4 critical items need a signature."*

The second aha was about *where* the rule should live. A guard that only exists in the browser is a
suggestion — anyone can call the API directly. So Neogim enforces the same rule twice:

1. in the web app (`src/lib/guard.ts`) so people see it immediately, and
2. in PostgreSQL, in a `BEFORE UPDATE` trigger called `guard_close_shift()` that raises
   `CLOSE_BLOCKED` if any critical item of that handover still has `acknowledged_at IS NULL`.

A database trigger also locks what should never change: once an item is acknowledged, its signer,
time, and signature cannot be edited. A closed handover cannot be reopened and its header (site, shifts,
leads, date) is frozen. Receipts are append-only — there is no `UPDATE` or `DELETE` grant on the receipts
table at all. And the guard cannot be side-stepped before closing either: an unsigned critical item
cannot be deleted or downgraded to non-critical, and a team member cannot flip a handover's demo flag
to expose it to anonymous readers.

And a third small one: **the guard is deterministic code, not a model's opinion.** Neogim makes zero AI
calls. I use AI for writing and review every day, but a rule that decides whether a shift can close
should be a few lines of arithmetic, not a probabilistic answer. "4 of 4 critical items signed" is
something anyone can verify in a second — and the receipt can be verified offline by recomputing the
SHA-256 root hash. It is tamper-evident, not tamper-proof: the API path is locked, and a change that
does land in the stored rows no longer matches the hash.

---

## (c) Tips and resources for builders (Amplify Gen 3)

- **New tables are private by default.** Amplify turns row-level security on for every new table in
  `public` and adds no grants. Write the table, its `grant`s, and its policies in the **same migration**.
  My `db/schema.sql` is one file that does all three for five tables.
- **Match the type of `auth.uid()`.** It returns `text`. Owner columns should be
  `text not null default auth.uid()`, and policies should compare `(select auth.uid()) = owner_id`
  (wrapping it in `select` lets Postgres evaluate it once per statement).
- **Team isolation without policy recursion.** Put a `security definer` helper in a `private` schema —
  `private.team_ids()` returns the caller's `team_id`s from `team_members` — then every policy on
  handovers, items, and receipts can say `team_id in (select private.team_ids())`. Give the app an
  atomic `public.create_team()` / `public.join_team()` RPC so nobody needs direct write access to
  `teams` or `team_members`. Rate-limit `join_team()` too (10 failed codes per user per hour); a
  6-character join code is guessable without it.
- **The Data API is PostgREST-shaped at `/rest`.** Tables are `/rest/<table>`, functions are
  `/rest/rpc/<name>`; the browser client is `@aws-amplifygen3/backend-client-js`
  (`createClient(url, publishableKey)` → `from('shift_handovers').select('*')`, `.rpc('create_team', …)`).
  The publishable key is safe to embed: it only grants `anon`, and RLS is the real boundary.
- **Amplify injects `AMPLIFY_BACKEND_URL` and `AMPLIFY_BACKEND_PUBLISHABLE_KEY` at build time — with
  no `VITE_` prefix.** Vite only exposes `VITE_*` variables to client code, so `vite.config.ts` inlines
  both through `define`. Skipping this is why the Cloud workspace would otherwise say "not configured"
  in a deployed build.
- **Plan for the 7-day idle pause.** On the Basic ($0) plan, a backend with no traffic for seven days
  pauses and does not wake on requests. I ship `scripts/keepalive.sh`: one tiny anon read, one
  `aws amplifygen3 app get`, a `backend resume` if paused, and a log line — scheduled every four days
  during judging. The app's Sandbox demo is fully static and keeps working even if the backend pauses.
- Resource I used most: the AWS docs pages **"Data API"**, **"Secure your data"**, and **"API keys and
  roles"** for the new Amplify Gen 3 backend, plus the `@aws-amplifygen3/backend-client-js` README.

---

## (d) What I learned — and what I would do differently

- **Local-first is a feature, not a shortcut.** Neogim has two workspaces behind one adapter interface:
  a browser **Sandbox** (localStorage, seeded with a fictional property) and the **Cloud** workspace
  (Amplify Data API + Better Auth). Judges can try every action without an account, I could build and
  test the whole flow before spending a minute on AWS, and the public demo survives a paused backend.
- **Enforce rules where they cannot be bypassed.** The UI guard, the Postgres close trigger, and the
  signature-lock trigger were three small pieces of code that together make the receipt trustworthy.
  If I had started with the trigger, the client code would have been simpler.
- **Hashing is a product feature when you show your work.** The receipt page re-computes every
  acknowledgement signature and the root hash in front of the user and prints **Chain verified** or
  lists exactly which item broke. The canonical strings (`neogim-ack-v1`, `neogim-receipt-v1`) are
  documented in `src/lib/receipt.ts` so anyone can verify a receipt offline. It is tamper-evident
  rather than tamper-proof: the API path is locked, and a database owner who rewrote a row would break
  the recomputed hash.
- **What I would do differently:** test the anon/authenticated RLS split with `curl` on day one (my
  deploy checklist now starts there), and move the receipt insert into the same transaction as closing
  — right now the app updates the handover and then appends the receipt, which is safe (a retry
  succeeds) but not atomic.
- **Honest limits:** Neogim proves that the next shift *signed* an item; it cannot prove they
  understood it. A signature is a receipt, not a guarantee. In a real rollout I would add a shift
  roster, push reminders for unsigned critical items, and an export for incident reviews.

---

## (e) Cost of running the app

| Item | What it uses | Monthly cost |
|---|---|---|
| AWS Amplify **Hosting + Backend, Basic plan** | Static Vite site on the CDN; 1 backend branch: PostgreSQL 17 (1 GB), Better Auth, Data API | **$0** (Basic never bills; limits: 100 BCU-hours/backend, 5 vCPU-hours, 1M requests, 100 GB CDN) |
| AI / LLM calls | **None** — the guard is deterministic code and signatures are SHA-256 | **$0** |
| Keep-alive (`scripts/keepalive.sh`) | One anon `select … limit 1` every 4 days | within the free backend compute |
| **Total** | | **$0 / month** |

There is no card charge and no model bill to watch. If I later add an optional AI summary for the
handover narrative, Amplify Gen 3's Bedrock integration can pin a cheap in-region model — but the core
product, and the close guard, would stay deterministic.

---

## (f) Category

**`#workplace-efficiency`** — Neogim helps shift teams finish the handover correctly and close the shift
with proof. It is a tool teams use at work every day, and a window into how it runs is one URL away.

---

## (g) Links

- **Live app:** https://neogim.amplify.app
- **GitHub repository (MIT):** https://github.com/dudgy0204-cyber/neogim
- **Demo video (2:52, under the 3:00 limit):** [VIDEO_URL]
- **Agent Toolkit proof (Amplify skill install + usage):** https://github.com/dudgy0204-cyber/neogim/blob/main/docs/agent-toolkit-proof.md
- **Architecture & run instructions:** `README.md` in the repository

---

## Build notes (optional section for the article)

Neogim is a Vite + React + TypeScript app. The UI is a single hash-routed SPA with five screens —
Dashboard, New handover, Handover detail (checklist, guard, signing), Receipt, and History — plus a
Cloud page for account and team setup. Data access goes through one `BackendAdapter` interface with a
`LocalAdapter` (Sandbox) and an `AmplifyAdapter` (Cloud).

- **Signatures:** each acknowledgement hashes `neogim-ack-v1|handoverId|itemId|category|criticality|title|signer|timestamp` with SHA-256.
- **Receipts:** the root hash covers the handover header, the issue time, and every item line
  (`position:id:category:criticality:title:signature-or-UNSIGNED`).
- **Database:** `db/schema.sql` — 5 public tables plus the private `join_attempts` rate-limit table,
  15 RLS policies, 3 triggers, 6 functions (2 app-callable RPCs `create_team()` / `join_team()`, the
  `private.team_ids()` helper, and 3 trigger functions).
- **Verification:** `npm run build` passes with 0 TypeScript errors, 7/7 unit tests pass (`npm test`),
  and a headless-browser run checks the desktop flow (blocked close → 4 signatures → receipt →
  **Chain verified**), the history filters, creating a new handover, and the 390 px mobile layout —
  0 console errors.
- **Agent Toolkit:** built with the AWS Amplify skill; install command and screenshots are recorded in
  [docs/agent-toolkit-proof.md](agent-toolkit-proof.md).

*Screenshot 2 — Close blocked: the incoming shift has not signed the four critical items.*
`![Handover detail page with a red banner: Close blocked — 4 critical items need a signature](docs/screenshots/desktop-handover-blocked.png)`

*Screenshot 3 — Receipt: SHA-256 root hash and Chain verified.*
`![Receipt page with receipt number NG-20261227-…, a CLOSED-SIGNED stamp, a root hash, and a green Chain verified card](docs/screenshots/desktop-receipt.png)`

*Screenshot 4 — Mobile 390 px.*
`![Mobile view of the same handover at 390 px with a bottom navigation bar and a locked Close blocked button](docs/screenshots/mobile.png)`

---

## Publish-time checklist (delete before publishing)

- [x] Production URL live and checked → https://neogim.amplify.app
- [x] GitHub repository public with `LICENSE` (MIT) → https://github.com/dudgy0204-cyber/neogim
- [ ] Demo video uploaded public, description first line `#AWSAmplifyCompetition` → replace `[VIDEO_URL]`.
- [x] `docs/agent-toolkit-proof.md` committed → linked as the GitHub file in (g).
- [ ] Confirm the screenshots on the live URL are current (retake after deploy if the UI changed).
- [ ] Word count ≥ 500 (this draft: ~1,620 words in (a)–(g), ~1,910 with Build notes); every number matches the deployed app.
- [ ] Pre-publish cross-check (Seoyun + Bbosongi) completed before `Publish` on Builder Center.
