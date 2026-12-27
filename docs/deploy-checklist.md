# Neogim — 5-minute pre-flight checklist (before AWS sign-up, GitHub, deploy)

> Status when this scaffold was authored: **nothing below has been executed against AWS or GitHub.**
> No AWS account, no card, no repository, no deployment. Everything in `work/neogim-mvp/` was built,
> type-checked, unit-tested (7/7) and exercised in a headless browser (desktop 1440 px + mobile 390 px,
> 0 console errors). Do these checks right before you spend the first minute on AWS.

## 0. Hard rules for the deploy session

- [ ] **Do not upgrade from the Amplify Basic ($0) plan.** Basic never bills; it only pauses.
- [ ] **Do not add a payment method** unless AWS asks for identity verification (a temporary $1 hold is
      not a charge). Card registration is an "always ask the user" decision.
- [ ] **No Bedrock / no paid API calls.** Neogim is deterministic: the guard is code and the signature
      is SHA-256. There is no model call to pay for.
- [ ] **One entry per person.** Publish the Builder Center project for **Neogim** only; do not also
      submit a second app.
- [ ] Keep the production URL fixed after the first production deploy (redeploys keep it).

## 1. Local gates (2 minutes, no cloud)

Run from `work/neogim-mvp/` with Node 24+:

```bash
node -v                      # v24.x (needed for the Amplify Gen 3 client tooling)
npm ci                       # clean install from package-lock.json
npm run build                # tsc --noEmit && vite build  -> dist/   (expected: 0 errors)
npm test                     # node --test tests/*.test.ts  -> 7 pass
npm run preview              # http://127.0.0.1:4173  (Ctrl+C to stop)
```

- [ ] Build prints `✓ built` and no TypeScript errors.
- [ ] `npm test` prints `pass 7`, `fail 0`.
- [ ] `preview` → dashboard shows **2 open handovers, 6 critical pending, 15 acknowledgements, 3 receipts**.
- [ ] Open the first handover → banner **“Close blocked · 4 critical items need a signature”** → click
      the locked button (toast, no navigation) → sign the 4 critical items → banner turns green →
      **Close shift & issue receipt** → receipt shows **Chain verified**.
- [ ] DevTools console has 0 errors at 390 px and at desktop width.

## 2. AWS account & CLI (user action — ask first)

```bash
aws --version                              # must be >= 2.43.0 (aws update if older)
aws login                                  # browser sign-in
aws sts get-caller-identity                # confirm the right account
aws amplifygen3 help | head -20            # Gen 3 CLI responds
```

- [ ] AWS Free plan created with the user's own phone/email; **marketing emails unchecked**.
- [ ] Region confirmed in AWS Settings → Project (South Korea → expected `ap-southeast-2`, Sydney).
      If the assigned region differs, record it; nothing in the schema is region-specific.
- [ ] `aws amplifygen3 help` lists `local`, `deploy`, `backend`, `integration`, `app`, `logs`.

## 3. Agent Toolkit proof (submission requirement ①)

```bash
aws agent-toolkit add-skill --skill-name aws-amplify
# screenshot the terminal output, then restart the coding agent
```

- [ ] Screenshot of the install output saved (e.g. `docs/proof/agent-toolkit-install.png`).
- [ ] Screenshot of `ls` on the installed `aws-amplify` skill directory (or `aws agent-toolkit list-skills`).
- [ ] Screenshot of the agent session where `aws amplifygen3` commands were run, plus `git log --oneline`.
- [ ] Add `docs/agent-toolkit-proof.md` to the repo with those images, dates, and commands, and link it
      from README. **Never claim this step before it is actually done.**

## 4. GitHub repository (user action — ask first)

- [ ] Create a **public** repository `neogim` under the user's GitHub account, license **MIT**
      (`LICENSE` is already in the repo root).
- [ ] First push includes: `src/`, `db/schema.sql`, `scripts/keepalive.sh`, `docs/`, `README.md`,
      `LICENSE`, `package.json`, `package-lock.json`, `vite.config.ts`, `tsconfig.json`, `index.html`,
      `.env.example`, `.gitignore`, `public/`, `tests/`.
- [ ] Confirm no secrets are committed: `node_modules/`, `dist/`, `.env.local`, `keepalive.log` are
      git-ignored. (The Amplify publishable key and backend URL are not secrets; they are still only
      injected at deploy time.)
- [ ] `package-lock.json` is committed (reproducible `npm ci`).

## 5. Amplify Gen 3 init + schema migration

```bash
aws amplifygen3 local init --type fullstack     # creates amplify.jsonc, migrations/, client config
cp db/schema.sql migrations/0001_neogim.sql     # the migration to apply (RLS + grants + triggers)
git add -A && git commit -m "chore: amplify gen3 init + neogim schema"
```

- [ ] `migrations/0001_neogim.sql` is byte-identical to `db/schema.sql`.
- [ ] `npm run build` still passes after `local init` (it may add a client package or config file).
- [ ] `vite.config.ts` was NOT overwritten — it inlines `AMPLIFY_BACKEND_URL` and
      `AMPLIFY_BACKEND_PUBLISHABLE_KEY` at build time (Amplify injects them; they lack the `VITE_` prefix).
- [ ] Optional lint before deploy: `aws amplifygen3 db lint --schema public,private` (needs a local or
      deployed backend).

## 6. Preview deploy (first live URL)

```bash
aws amplifygen3 deploy                 # preview environment, first deploy also creates app + backend
aws amplifygen3 backend info --env preview --output json     # BackendUrl + PublishableKey
```

- [ ] `curl -I <preview URL>` → `HTTP/2 200`.
- [ ] Open the preview URL in a private window (no login) → Sandbox demo works fully.
- [ ] Header → **Cloud** → “Create account” → verify email flow (if enabled) → sign in.
- [ ] Create a team (display name e.g. `S. Han`) → copy the 6-character join code.
- [ ] Publish a handover with 1 critical item → close is blocked → acknowledge → close → receipt verifies.
- [ ] Second browser profile joins with the code → sees the same handover (team RLS works).
- [ ] **RLS negative test (anon key only):**

  ```bash
  # returns [] — anon can read only is_demo rows and there are none yet
  curl -s "$BACKEND/rest/shift_handovers?select=id&limit=5" -H "apikey: $KEY"
  # 401/403 — anon can never write
  curl -s -o /dev/null -w '%{http_code}\n' -X POST "$BACKEND/rest/shift_handovers" \
       -H "apikey: $KEY" -H 'content-type: application/json' -d '{}'
  ```

- [ ] **Close-guard trigger test** (run as the DB admin; expect `CLOSE_BLOCKED`):

  ```bash
  aws amplifygen3 db query "update public.shift_handovers set status='closed' where id='<handover with an unsigned critical item>'" --env preview
  ```

- [ ] **Guard-bypass tests (as the signed-in team member through the Data API, so RLS applies):**
  - [ ] `PATCH /rest/shift_handovers?id=eq.<own handover>` with `{"is_demo": true}` → rejected by RLS
        (`handovers_update_team` WITH CHECK requires `is_demo = false`); anon still returns nothing.
  - [ ] `DELETE /rest/handover_items?id=eq.<unsigned critical item>` → 0 rows deleted.
  - [ ] `PATCH /rest/handover_items?id=eq.<unsigned critical item>` with `{"is_critical": false}` →
        trigger error `CRITICAL_LOCKED`.
  - [ ] After closing: `PATCH` the handover header (e.g. `incoming_lead`) → `CLOSED_FROZEN`; `PATCH`/
        `DELETE` any item → closed handover rejected; `DELETE /rest/receipts?id=eq.<id>` → no privilege;
        `DELETE` the closed handover itself → 0 rows deleted (creator delete requires `status = 'open'`).
  - [ ] 11 wrong `join_team` codes within an hour → `JOIN_RATE_LIMITED` (a valid code after a few
        failures still works).
  - [ ] `db/schema.sql` was reviewed line by line but has not been executed before the first preview
        deploy — run this block there **before** production (`aws amplifygen3 db lint --schema
        public,private` too).

- [ ] Signed-out visitor cannot read another team's rows (sees `[]`).

## 7. Production deploy

```bash
aws amplifygen3 deploy --env production
curl -I https://neogim.amplify.app      # or the URL Amplify prints for production
```

- [x] Production URL recorded: `https://neogim.amplify.app` (backend `https://neogim.backend.amplify.app`, deployment `q8aemj7yly`, 2026-12-27)
- [x] Repeat the smoke test on production (sign-up, team, publish, close blocked, sign, close, receipt **Chain verified**) — 24/24 Data API checks plus the browser flow.
- [x] Replace every `[LIVE_URL]`, `[REPO_URL]` / `[GITHUB_URL]` placeholder in README / demo script /
      article draft with the real URLs (`[VIDEO_URL]` stays pending until the video is uploaded).
- [ ] Add the production screenshots (`docs/screenshots/desktop.png`, `mobile.png`, `desktop-receipt.png`)
      — they currently show the Sandbox demo.

## 8. Keep-alive during judging (2027-01-17 → 2027-02-13 KST)

Basic pauses a whole backend after **7 days without traffic**, and a paused backend does not wake on
requests. `scripts/keepalive.sh` runs one tiny anon Data API read, checks `app get`, resumes if paused
and logs usage.

```bash
DRY_RUN=1 scripts/keepalive.sh          # prints the plan, makes no calls
NEOGIM_APP_URL=https://neogim.amplify.app scripts/keepalive.sh
```

- [ ] Dry run prints 6 planned steps and exits 0.
- [ ] Register a scheduled action **every 4 days from 2027-01-17 to 2027-02-13** that runs
      `scripts/keepalive.sh` (env: `NEOGIM_AMPLIFY_APP`, `NEOGIM_ENV=production`, optional
      `NEOGIM_BACKEND_URL` / `NEOGIM_PUBLISHABLE_KEY`).
- [ ] Alert rule: exit code **2** → “AWS login expired, re-run `aws login`”; **3** → inspect
      `aws amplifygen3 app get`; **4** → static hosting problem.
- [ ] Remember: the Sandbox demo pages are static and keep loading **even if the backend is paused**.

## 9. Cost guardrails

- [ ] Amplify app list shows **1 app, 1 backend, 1 production branch** (delete unused preview branches
      after judging starts).
- [ ] AWS Budgets alert at **$1**, Spend limit **$0** (Free plan); no other AWS resources created.
- [ ] `aws amplifygen3 app get --app neogim` — record BCU-hours / vCPU-hours weekly during judging.
- [ ] Never enable overage (Pro-only) and never enable Bedrock integration for this app.

## 10. Ship gate (final 2 minutes)

- [ ] Live URL returns 200 and the Sandbox demo is interactive without login.
- [ ] GitHub repo is public, has `LICENSE` (MIT) and a README that lets someone run it.
- [ ] Demo video is **under 3:00**, mentions the competition **verbally**, description starts with
      `#AWSAmplifyCompetition` on the first line, no third-party logos/music.
- [ ] Builder Center article is **≥ 500 words** and covers (a)–(g), with working links.
- [ ] Builder Center project is **Published** (draft = not submitted), category
      **`#workplace-efficiency`**, tags ≤ 5.
- [ ] Pre-submission cross-check (Seoyun + Bbosongi) and post-submission AI 4-way check completed.
