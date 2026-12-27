# Agent Toolkit proof — `aws-amplify` skill (submission requirement ①)

Recorded from the real deploy session on **2026-12-27 (KST)** in the agent's Linux workspace
(aws-cli/2.44.8, Node.js v24.24.0). Nothing here is staged: the transcript below is the actual
command output, saved to [`docs/proof/agent-toolkit-add-skill.txt`](proof/agent-toolkit-add-skill.txt).

> Note on format: this agent runs in a headless Linux workspace, so there is no GUI terminal to
> screenshot. The evidence is the saved terminal transcript plus the installed files themselves
> (`~/.claude/skills/aws-amplify/`), not a mocked-up screenshot.

## 1. Install

```text
$ aws --version
aws-cli/2.44.8 Python/3.14.10 Linux/6.12.123-guest-1.2 exe/x86_64.debian.13

$ aws agent-toolkit add-skill --skill-name aws-amplify --region us-east-1
  Installed aws-amplify (v3) to Claude Code — ~/.claude/skills.

$ aws agent-toolkit list-installed-skills
{
    "skills": [
        {
            "agent": "Claude Code",
            "name": "aws-amplify",
            "path": "/workspace/.claude/skills/aws-amplify/SKILL.md"
        }
    ]
}
```

- Skill version: **v3** (`.aws-skill-metadata` → `{"version": "v3"}`)
- Installed files: `SKILL.md` (11.6 KB) + **98 reference documents** under `references/`
  (e.g. `getting-started.md`, `backend-start.md`, `backend-migrations-create.md`,
  `backend-deploy.md`, `backend-auth-config.md`, `backend-auth-data-api.md`, `deployment-deploy.md`).
- The Agent Toolkit endpoint is only available in `us-east-1`, hence `--region us-east-1`.

## 2. Use — commands run with the skill's guidance

The skill's workflow (`references/getting-started.md`, `backend-start.md`,
`backend-migrations-create.md`, `backend-deploy.md`, `backend-auth-data-api.md`) drove the deploy:

| Step | Command (run by the agent in `work/neogim-mvp/`) | Result |
|---|---|---|
| Credentials check | `aws amplifygen3 app list` | `No apps found in this account and region.` |
| Local init | `aws amplifygen3 local init --type fullstack --app neogim` | `amplify.jsonc`, `migrations/`, `.secrets/`, client SDK packages added |
| Migration file | `aws amplifygen3 local migration create --description "neogim schema"` | `migrations/20261227101542_neogim_schema.sql` (byte-identical to `db/schema.sql`) |
| Preview deploy | `aws amplifygen3 deploy --app neogim --env preview --no-wait --yes` | `DeploymentID kmnbfp9kqy`; build + migration + deploy `SUCCEEDED`; migration applied, backend READY |
| Redeploy after fix | `aws amplifygen3 deploy --app neogim --env preview --no-wait` | `DeploymentID vszargpxa2` `SUCCEEDED` (migration skipped — already applied) |
| Status | `aws amplifygen3 deployment get --id kmnbfp9kqy --app neogim --env preview --watch` | `Deployment 'kmnbfp9kqy' succeeded.` |
| Env | `aws amplifygen3 env get --env preview --app neogim` | `URL: https://preview-gnuh--neogim.amplify.app` |
| DB lint | `aws amplifygen3 db lint --app neogim --env preview --schema public,private --psql /usr/bin/psql` | could not connect: the agent sandbox blocks outbound TCP 5432 (`Connection refused`); lint not run |

Git history produced during the session (`git log --oneline`):

```text
29a818a fix(cloud): normalise Data API timestamptz (+00:00) to ISO Z so cloud receipts verify
25fa63c chore: amplify gen3 init + neogim schema migration + agent toolkit install transcript
56729ce feat: Neogim (넘김) MVP — shift handovers as signed receipts
```

## 3. What the deployment verified (preview)

Full results: [`docs/proof/preview-security-results-2026-12-27.json`](proof/preview-security-results-2026-12-27.json)
(42 / 42 checks passed against the preview backend's Data API and auth endpoints).

- anon (publishable key only): `GET /rest/shift_handovers` → `[]`; `POST` → `401` (`42501` no INSERT privilege); `PATCH` → `401`.
- Team isolation: a signed-in user outside the team reads `[]`; after `join_team` with the 6-char code the same user reads the handover, its items and its receipt.
- Close guard: closing with an unsigned critical item → `400 CLOSE_BLOCKED` (Postgres trigger); signing both critical items then closing → `closed` + `closed_at`.
- Guard bypasses: `is_demo=true` PATCH → `409 WRITE_CONFLICT` (RLS `WITH CHECK`); DELETE unsigned critical item → row kept; `is_critical=false` → `CRITICAL_LOCKED`; signed fields edit → “An acknowledged item cannot be changed”; receipt before close → `RECEIPT_BEFORE_CLOSE`.
- Closed handover: header PATCH → `CLOSED_FROZEN`; item PATCH/DELETE → refused/row kept; receipt DELETE/PATCH → `403 42501` (no grant); closed handover DELETE → row and receipt kept.
- Join rate limit: 11th wrong `join_team` code in an hour → `JOIN_RATE_LIMITED`.
- Browser smoke test on `https://preview-gnuh--neogim.amplify.app`: Sandbox dashboard (2 open · 6 critical pending · 15 acknowledgements · 3 receipts); Cloud sign-up → create team → publish a 1-critical handover → Close blocked → Acknowledge & sign → Close shift & issue receipt → **Chain verified**.

**Bug found and fixed during this verification:** the first live Cloud receipt failed the
browser's offline check because PostgreSQL returns `timestamptz` as `…+00:00` while signatures
and the root hash are computed over `Date#toISOString()` (`…Z`). `AmplifyAdapter` now maps
`acknowledged_at`, `issued_at`, `closed_at` and `created_at` through `toIsoTimestamp()`
(commit `29a818a`, regression test in `tests/neogim.test.ts`), and the same receipt now shows
**Chain verified** on the redeployed preview.
