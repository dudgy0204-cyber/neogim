#!/usr/bin/env bash
# ============================================================================
# Neogim keep-alive — defends the judging window against the 7-day idle pause
# ============================================================================
#
# Amplify Gen 3 on the Basic ($0) plan pauses a whole backend when no branch has
# been used for 7 days, and a paused backend does NOT wake up on requests. The
# judging window runs 2027-01-17 → 2027-02-13 KST, so this script is meant to be
# called by a scheduled action every 4 days (well inside the 7-day limit).
#
# What one run does:
#   1. Checks the static site URL (works even while the backend is paused).
#   2. Sends one tiny anon Data API read so the backend branch counts as "used".
#   3. Reads `aws amplifygen3 app get` for the pause state / BCU usage.
#   4. If the backend is paused, calls `aws amplifygen3 backend resume` and re-checks.
#   5. Appends one summary line to the log file.
#
# Environment (all optional):
#   NEOGIM_APP_URL          static site URL        (default https://neogim.amplify.app)
#   NEOGIM_AMPLIFY_APP      Amplify app name/id    (default neogim)
#   NEOGIM_ENV              backend environment    (default production)
#   NEOGIM_BACKEND_URL      backend base URL       (default: `aws amplifygen3 backend info`)
#   NEOGIM_PUBLISHABLE_KEY  anon publishable key   (default: `aws amplifygen3 backend info`)
#   NEOGIM_KEEPALIVE_LOG    log file               (default <repo>/keepalive.log)
#   DRY_RUN=1               print the plan and exit 0 without network/AWS calls
#
# Exit codes:
#   0  healthy — or resumed and healthy again
#   2  AWS CLI credentials missing/expired  → main agent: run `aws login`
#   3  backend still unreachable after resume → inspect `aws amplifygen3 app get`
#   4  static site URL did not return HTTP 200 (hosting/CDN problem)
# ============================================================================
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_URL="${NEOGIM_APP_URL:-https://neogim.amplify.app}"
AMPLIFY_APP="${NEOGIM_AMPLIFY_APP:-neogim}"
ENV_NAME="${NEOGIM_ENV:-production}"
BACKEND_URL="${NEOGIM_BACKEND_URL:-}"
PUBLISHABLE_KEY="${NEOGIM_PUBLISHABLE_KEY:-}"
LOG_FILE="${NEOGIM_KEEPALIVE_LOG:-$SCRIPT_DIR/../keepalive.log}"
DRY_RUN="${DRY_RUN:-0}"
DATA_PATH="/rest/shift_handovers?select=id&limit=1"

# ---------- helpers ---------------------------------------------------------

if [ "$DRY_RUN" != "1" ]; then
  mkdir -p "$(dirname "$LOG_FILE")" 2>/dev/null || true
  touch "$LOG_FILE" 2>/dev/null || LOG_FILE="/dev/null"
fi

log() {
  local line
  line="$(date -u +%Y-%m-%dT%H:%M:%SZ) [neogim-keepalive] $*"
  printf '%s\n' "$line"
  if [ "$DRY_RUN" != "1" ]; then
    printf '%s\n' "$line" >>"$LOG_FILE" 2>/dev/null || true
  fi
}

require_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    log "ERROR required command not found: $1"
    exit 2
  fi
}

http_code() {
  # $1 = url, rest = extra curl args
  local url="$1"
  shift
  curl -sS -m 20 -o /dev/null -w '%{http_code}' "$@" "$url" 2>/dev/null || printf '000'
}

json_field() {
  # $1 = json text, $2 = field name (case/space/-/_ insensitive)
  python3 - "$1" "$2" <<'PY' 2>/dev/null
import json, sys
raw, wanted = sys.argv[1], sys.argv[2].lower().replace(' ', '').replace('-', '').replace('_', '')
try:
    data = json.loads(raw)
except Exception:
    sys.exit(1)
def norm(k):
    return k.lower().replace(' ', '').replace('-', '').replace('_', '')
def walk(node):
    if isinstance(node, dict):
        for k, v in node.items():
            if norm(k) == wanted and not isinstance(v, (dict, list)):
                return v
        for v in node.values():
            found = walk(v)
            if found is not None:
                return found
    elif isinstance(node, list):
        for v in node:
            found = walk(v)
            if found is not None:
                return found
    return None
value = walk(data)
if value is None:
    sys.exit(1)
print(value)
PY
}

pause_state() {
  # $1 = JSON text. Prints: paused | active | unknown
  python3 - "$1" <<'PY' 2>/dev/null || echo unknown
import json, sys
raw = sys.argv[1]
try:
    data = json.loads(raw)
except Exception:
    print('unknown'); sys.exit(0)
def state_from(v):
    if isinstance(v, bool):
        return 'paused' if v else 'active'
    if isinstance(v, str):
        s = v.lower()
        if 'not' in s and 'paus' in s:
            return 'active'
        if 'paus' in s:
            return 'paused'
        if s in ('active', 'running', 'available', 'healthy'):
            return 'active'
        return None
    if isinstance(v, dict):
        for k, vv in v.items():
            kl = k.lower()
            if 'state' in kl or 'status' in kl or 'paus' in kl:
                r = state_from(vv)
                if r:
                    return r
    return None
def walk(node):
    if isinstance(node, dict):
        for k, v in node.items():
            kl = k.lower()
            if 'paus' in kl or kl in ('state', 'status', 'statecode', 'backendstate', 'backendstatus'):
                r = state_from(v)
                if r:
                    return r
            r = walk(v)
            if r:
                return r
    elif isinstance(node, list):
        for v in node:
            r = walk(v)
            if r:
                return r
    return None
print(walk(data) or 'unknown')
PY
}

# ---------- 0. dry run plan -------------------------------------------------

if [ "$DRY_RUN" = "1" ]; then
  log "DRY RUN — no network or AWS calls will be made"
  log "  static URL check : curl -sS -o /dev/null -w '%{http_code}' '$APP_URL'"
  log "  credentials check: aws sts get-caller-identity"
  log "  backend info     : aws amplifygen3 backend info --env '$ENV_NAME' --app '$AMPLIFY_APP' --output json"
  log "  data API ping    : curl -H 'apikey: <publishable key>' '$BACKEND_URL$DATA_PATH'"
  log "  usage check      : aws amplifygen3 app get --app '$AMPLIFY_APP' --output json"
  log "  resume if paused : aws amplifygen3 backend resume --app '$AMPLIFY_APP'"
  exit 0
fi

# ---------- 1. prerequisites ------------------------------------------------

require_cmd curl
require_cmd aws
if ! command -v python3 >/dev/null 2>&1; then
  log "WARN python3 not found — JSON parsing falls back to grep/sed"
fi

if ! AWS_ID="$(aws sts get-caller-identity --query Arn --output text 2>/dev/null)" || [ -z "$AWS_ID" ] || [ "$AWS_ID" = "None" ]; then
  log "ERROR AWS credentials are missing or expired. Run: aws login  (then re-run this script)"
  exit 2
fi
log "credentials ok: $AWS_ID"

# ---------- 2. static site --------------------------------------------------

STATIC_CODE="$(http_code "$APP_URL")"
log "static site $APP_URL -> HTTP $STATIC_CODE"

# ---------- 3. resolve backend URL / publishable key ------------------------

if [ -z "$BACKEND_URL" ] || [ -z "$PUBLISHABLE_KEY" ]; then
  INFO_JSON="$(aws amplifygen3 backend info --env "$ENV_NAME" --app "$AMPLIFY_APP" --output json 2>>"$LOG_FILE" || true)"
  if [ -z "$INFO_JSON" ] || ! printf '%s' "$INFO_JSON" | grep -q '{'; then
    INFO_JSON="$(aws amplifygen3 backend info --env "$ENV_NAME" --output json 2>>"$LOG_FILE" || true)"
  fi
  if [ -z "$BACKEND_URL" ] && printf '%s' "$INFO_JSON" | grep -q '{'; then
    BACKEND_URL="$(printf '%s' "$INFO_JSON" | json_field "$(printf '%s' "$INFO_JSON")" "BackendUrl" || true)"
  fi
  if [ -z "$PUBLISHABLE_KEY" ] && printf '%s' "$INFO_JSON" | grep -q '{'; then
    PUBLISHABLE_KEY="$(printf '%s' "$INFO_JSON" | json_field "$(printf '%s' "$INFO_JSON")" "PublishableKey" || true)"
  fi
fi

DATA_CODE="skipped"
if [ -n "$BACKEND_URL" ] && [ -n "$PUBLISHABLE_KEY" ]; then
  DATA_CODE="$(http_code "${BACKEND_URL%/}$DATA_PATH" -H "apikey: $PUBLISHABLE_KEY")"
  log "data API ping (anon select, limit 1) -> HTTP $DATA_CODE"
else
  log "WARN could not resolve BackendUrl / PublishableKey — set NEOGIM_BACKEND_URL and NEOGIM_PUBLISHABLE_KEY to include the data ping"
fi

# ---------- 4. pause state + usage -----------------------------------------

APP_JSON="$(aws amplifygen3 app get --app "$AMPLIFY_APP" --output json 2>>"$LOG_FILE" || true)"
STATE="$(pause_state "$APP_JSON")"
BCU="$(printf '%s' "$APP_JSON" | json_field "$(printf '%s' "$APP_JSON")" "BCU-hours this month" || true)"
LAST_USED="$(printf '%s' "$APP_JSON" | json_field "$(printf '%s' "$APP_JSON")" "Last used" || true)"
log "app get: state=$STATE bcu_hours_this_month=${BCU:-unknown} last_used=${LAST_USED:-unknown}"

# Treat a failed ping (5xx / timeout) as a pause signal when the state is unclear.
DATA_OK=0
case "$DATA_CODE" in
  200|206) DATA_OK=1 ;;
esac

if [ "$STATE" = "paused" ] || { [ "$DATA_OK" = "0" ] && [ "$DATA_CODE" != "skipped" ] && [ "$DATA_CODE" != "401" ] && [ "$DATA_CODE" != "403" ]; }; then
  log "backend appears paused (state=$STATE, data HTTP $DATA_CODE) — resuming"
  RESUME_OUT="$(aws amplifygen3 backend resume --app "$AMPLIFY_APP" 2>&1 || true)"
  printf '%s\n' "$RESUME_OUT" | tail -n 3 | while IFS= read -r l; do log "  resume: $l"; done

  for attempt in 1 2 3; do
    sleep 15
    if [ -n "$BACKEND_URL" ] && [ -n "$PUBLISHABLE_KEY" ]; then
      DATA_CODE="$(http_code "${BACKEND_URL%/}$DATA_PATH" -H "apikey: $PUBLISHABLE_KEY")"
      log "  post-resume ping $attempt/3 -> HTTP $DATA_CODE"
      case "$DATA_CODE" in
        200|206) DATA_OK=1; break ;;
      esac
    else
      # Without a key we cannot ping; trust `app get` instead.
      APP_JSON="$(aws amplifygen3 app get --app "$AMPLIFY_APP" --output json 2>>"$LOG_FILE" || true)"
      STATE="$(pause_state "$APP_JSON")"
      log "  post-resume app get $attempt/3 -> state=$STATE"
      if [ "$STATE" = "active" ]; then DATA_OK=1; break; fi
    fi
  done

  if [ "$DATA_OK" != "1" ]; then
    log "ERROR backend is still unreachable after resume (state=$STATE, data HTTP $DATA_CODE). Check: aws amplifygen3 app get --app $AMPLIFY_APP"
    exit 3
  fi
  log "backend resumed and responding again"
fi

# ---------- 5. summary ------------------------------------------------------

if [ "$STATIC_CODE" != "200" ]; then
  log "ERROR static site returned HTTP $STATIC_CODE — the hosted page should still be reachable while the backend is paused"
  exit 4
fi

if [ "$DATA_CODE" = "401" ] || [ "$DATA_CODE" = "403" ]; then
  log "WARN data API answered HTTP $DATA_CODE (check publishable key / grants). The backend is awake, so the idle timer is reset."
fi

log "OK next check due in 4 days (keep the gap under the 7-day idle pause limit)"
exit 0
