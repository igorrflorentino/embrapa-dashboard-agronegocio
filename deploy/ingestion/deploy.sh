#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# Build + deploy the `embrapa ingest all` Cloud Run JOB (batch, not a Service).
#
# Reads config from the repo-root .env (the project's single source of truth).
# Idempotent: re-running rebuilds the image and updates the job in place.
#
# Prereqs:
#   - gcloud authenticated, project APIs enabled: run, cloudbuild,
#     artifactregistry (cloudscheduler for schedule.sh).
#   - The ingestion SA exists (default sa-data-pipeline-prod) with write access
#     to GCS + BigQuery. See docs/iam_setup.md.
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ENV_FILE="${ENV_FILE:-$REPO_ROOT/.env}"
[ -f "$ENV_FILE" ] || { echo "ERROR: $ENV_FILE not found (copy .env.example → .env)"; exit 1; }

# Read a single value from .env without sourcing it (avoids bash interpreting
# odd values); strips a trailing CR so Windows CRLF files work too.
# `|| true`: a key absent from .env (e.g. optional COMTRADE_KEY_SECRET) must
# return empty, not crash the script under `set -euo pipefail` (grep exits 1 on
# no match, which pipefail would propagate). Mirrors schedule_*.sh's get_env.
get_env() { { grep -E "^$1=" "$ENV_FILE" || true; } | head -n1 | cut -d= -f2- | tr -d '\r'; }

# Resolve the Cloud Run region. Cloud Run requires a SINGLE region (e.g.
# us-central1) and rejects a BigQuery multi-region locator like "US"/"EU" —
# `gcloud run jobs deploy --region US` fails. So INGEST_JOB_REGION is a
# first-class input, DECOUPLED from BQ_LOCATION, defaulting to us-central1.
# As a convenience, an explicitly-set multi-region locator is mapped to a
# concrete region; a bare/unmapped multi-region is rejected with a clear error
# rather than passed through to gcloud (which would fail cryptically).
resolve_region() {
  local r="${INGEST_JOB_REGION:-}"
  if [ -z "$r" ]; then
    echo us-central1
    return 0
  fi
  case "$r" in
    US|us) echo us-central1 ;;       # BigQuery "US" multi-region → default Cloud Run region
    EU|eu) echo europe-west1 ;;      # BigQuery "EU" multi-region → a concrete EU region
    *-*)   echo "$r" ;;              # already a concrete region (has a hyphen, e.g. us-east1)
    *)
      echo "ERROR: INGEST_JOB_REGION='$r' is not a Cloud Run region. Cloud Run needs a" >&2
      echo "       single region (e.g. us-central1, europe-west1), not a multi-region." >&2
      echo "       Set INGEST_JOB_REGION explicitly in .env (it is decoupled from BQ_LOCATION)." >&2
      exit 1
      ;;
  esac
}

PROJECT="${GCP_PROJECT_ID:-$(get_env GCP_PROJECT_ID)}"
[ -n "$PROJECT" ] || { echo "ERROR: GCP_PROJECT_ID not set"; exit 1; }
REGION="$(INGEST_JOB_REGION="${INGEST_JOB_REGION:-$(get_env INGEST_JOB_REGION)}" resolve_region)"
JOB_NAME="${INGEST_JOB_NAME:-embrapa-ingest-all}"
AR_REPO="${INGEST_JOB_AR_REPO:-embrapa-jobs}"
INGEST_SA="${INGEST_JOB_SA:-sa-data-pipeline-prod@${PROJECT}.iam.gserviceaccount.com}"
# Image tag = explicit INGEST_JOB_TAG, else the current git SHA — never a silent
# ':latest' fallback when git can't resolve a SHA, which would deploy an unintended
# image (INFRA-3, mirrors deploy/webapi/deploy.sh).
if [ -n "${INGEST_JOB_TAG:-}" ]; then
  TAG="$INGEST_JOB_TAG"
else
  TAG="$(git -C "$REPO_ROOT" rev-parse --short HEAD 2>/dev/null || true)"
  [ -n "$TAG" ] || { echo "ERROR: cannot resolve a git SHA for the image tag and INGEST_JOB_TAG is unset; set INGEST_JOB_TAG explicitly (refusing to deploy the mutable ':latest')." >&2; exit 1; }
fi
IMAGE="${REGION}-docker.pkg.dev/${PROJECT}/${AR_REPO}/${JOB_NAME}:${TAG}"
TASK_TIMEOUT="${INGEST_JOB_TASK_TIMEOUT:-3600s}"
MEMORY="${INGEST_JOB_MEMORY:-2Gi}"
CPU="${INGEST_JOB_CPU:-1}"

echo "Project=$PROJECT  Region=$REGION  Job=$JOB_NAME"
echo "Image=$IMAGE"
echo "Runtime SA=$INGEST_SA"

# 1) Artifact Registry repo (idempotent). A repo created here gets the settings the
#    live ones have. Google's defaults are vulnerability scanning on (US$ 0.26 per pushed
#    image) and no cleanup rule (images never deleted), the pair behind almost all of a
#    bill of about R$ 200 a month until 2026-12-22 (docs/operations_runbook.md
#    § Artifact Registry spend).
#    tests/test_artifact_registry_settings.py
if ! gcloud artifacts repositories describe "$AR_REPO" \
      --location "$REGION" --project "$PROJECT" >/dev/null 2>&1; then
  echo "Creating Artifact Registry repo '$AR_REPO'…"
  gcloud artifacts repositories create "$AR_REPO" --repository-format docker \
    --location "$REGION" --project "$PROJECT" \
    --description "Embrapa Cloud Run job images" \
    --disable-vulnerability-scanning
  gcloud artifacts repositories set-cleanup-policies "$AR_REPO" \
    --location "$REGION" --project "$PROJECT" \
    --policy "$REPO_ROOT/deploy/artifact_registry_cleanup_policy.json" --no-dry-run
fi

# 2) Build + push the image via Cloud Build (no local Docker required).
echo "Building image via Cloud Build…"
gcloud builds submit "$REPO_ROOT" --project "$PROJECT" \
  --config "$REPO_ROOT/deploy/ingestion/cloudbuild.yaml" \
  --substitutions "_IMAGE=${IMAGE}"

# 3) Build the Job env vars from .env via an EXPLICIT ALLOWLIST — forward ONLY
#    the keys `embrapa ingest all` actually reads, not the whole .env. The job
#    runs AS the ingestion SA (no impersonation, no API key) and is a batch with
#    no UI, so the serving/cache/dbt and deploy-time INGEST_*/INGEST_SCHEDULE_*
#    vars are irrelevant to it; shipping them would only leak config surface
#    into the Job's environment. COMTRADE is excluded from `ingest all`
#    (key-gated), so its Bronze/scope vars are omitted too. A YAML file handles
#    values with commas/colons (e.g. BCB_INFLATION_SERIES=433:IPCA,189:IGPM).
#
# Allowlist (anchored, prefix-based so new per-source knobs are auto-covered):
#   GCP_PROJECT_ID, GCS_*                       — project + landing/raw bucket + prefixes
#   BQ_LOCATION                                 — dataset region
#   BQ_BRONZE_{IBGE,PAM,PPM,BCB,COMEX,FOREIGN}_* — Bronze dataset/table names for the
#                                                 sources `all` runs + PAM/PPM (their own
#                                                 monthly triggers; NOT COMTRADE: key-gated)
#   IBGE_* / PAM_* / PPM_* / BCB_* / COMEX_*    — per-source scope (codes, years, flows, delta)
#   FOREIGN_INFLATION_* + {BLS,ECB}_API_BASE_URL — the foreign deflators (US CPI-U · euro-area
#                                                 HICP), which ride `ingest all`. BLS_API_KEY is
#                                                 never forwarded FROM .env — it is a credential,
#                                                 so it rides Secret Manager via BLS_KEY_SECRET
#                                                 (step 3c), exactly like the Comtrade key.
#   CATALOG_* + BQ_RESEARCH_INPUTS_DATASET/BQ_PRODUTO_CATALOG_LOG_TABLE — catalog-driven
#                                                 ingestion: the CATALOG_AUTHORITATIVE_INGESTION
#                                                 flag + safety cap, and the catalog log the
#                                                 resolver reads (defaults work; forwarded so a
#                                                 non-default .env dataset/table still resolves)
# PAM_*/PPM_* are forwarded even though PAM/PPM are out of `ingest all` (in_all=False):
# their monthly schedulers override args to `ibge-pam`/`ibge-ppm`, and the Job must carry
# their PRODUCT_CODES / START_YEAR / … for those runs to use your .env scope.
INGEST_ALLOWLIST='^(GCP_PROJECT_ID|GCS_[A-Z0-9_]+|BQ_LOCATION|BQ_BRONZE_(IBGE|PAM|PPM|BCB|COMEX|FOREIGN)_[A-Z0-9_]+|BQ_RESEARCH_INPUTS_DATASET|BQ_PRODUTO_CATALOG_LOG_TABLE|CATALOG_[A-Z0-9_]+|IBGE_[A-Z0-9_]+|PAM_[A-Z0-9_]+|PPM_[A-Z0-9_]+|BCB_[A-Z0-9_]+|COMEX_[A-Z0-9_]+|FOREIGN_INFLATION_[A-Z0-9_]+|(BLS|ECB)_API_BASE_URL)='
# …minus every *_END_YEAR. The Job's upper year bound is NEVER taken from an operator
# .env: every END_YEAR defaults to the current year, and a pin freezes its source at that
# year — for IBGE worse than freezes, since once Bronze reaches the pin the delta skips
# ENTIRELY and absorbs no revision either. The production Job ran that way with
# IBGE_END_YEAR=2024 (every weekly PEVS-extração run a no-op, measured 2026-09-21) and
# BCB_END_YEAR=2026 (câmbio, inflação and the foreign deflators would have stopped in
# January 2027), both inherited from a .env on the last deploy. A deliberate pin for a
# bounded historical run belongs on that run's command line, not in the Job.
INGEST_DENYLIST='^[A-Z0-9_]+_END_YEAR='
DROPPED_END_YEARS="$({ grep -E "$INGEST_ALLOWLIST" "$ENV_FILE" || true; } | { grep -E "$INGEST_DENYLIST" || true; } | cut -d= -f1 | tr '\n' ' ')"
if [ -n "$DROPPED_END_YEARS" ]; then
  echo "Not forwarding pinned end years from .env (they float in the Job): $DROPPED_END_YEARS"
fi
ENV_YAML="$(mktemp)"; trap 'rm -f "$ENV_YAML"' EXIT
grep -E "$INGEST_ALLOWLIST" "$ENV_FILE" \
  | { grep -vE "$INGEST_DENYLIST" || true; } \
  | while IFS='=' read -r key val; do
      printf "%s: '%s'\n" "$key" "$(printf '%s' "$val" | tr -d '\r')"
    done > "$ENV_YAML"
[ -s "$ENV_YAML" ] || { echo "ERROR: no ingestion config matched in $ENV_FILE (check GCP_PROJECT_ID etc.)"; exit 1; }

# 3b) OPTIONAL — UN Comtrade backfill support. Comtrade is key-gated and excluded
#     from the nightly `all` (cli.IngestSpec in_all=False), so its scope vars + key
#     are NOT forwarded by default. When COMTRADE_KEY_SECRET names a Secret
#     Manager secret holding the UN key, ALSO forward the COMTRADE_* / Bronze
#     config and mount the key as a secret env var — so the Job can run
#     `embrapa ingest comtrade` (driven by schedule_comtrade.sh). The key itself
#     never touches .env or this script: it lives only in Secret Manager.
COMTRADE_SECRET="${COMTRADE_KEY_SECRET:-$(get_env COMTRADE_KEY_SECRET)}"
if [ -n "$COMTRADE_SECRET" ]; then
  echo "Comtrade enabled: forwarding COMTRADE_* config + mounting key from secret '$COMTRADE_SECRET'."
  # Append Comtrade scope/Bronze config (NOT the key — that comes from the secret).
  grep -E '^(BQ_BRONZE_COMTRADE_[A-Z0-9_]+|COMTRADE_[A-Z0-9_]+)=' "$ENV_FILE" \
    | grep -vE '^COMTRADE_API_KEY=' \
    | { grep -vE "$INGEST_DENYLIST" || true; } \
    | while IFS='=' read -r key val; do
        printf "%s: '%s'\n" "$key" "$(printf '%s' "$val" | tr -d '\r')"
      done >> "$ENV_YAML"
fi

# 3c) OPTIONAL — the BLS API key. The keyless v1 endpoint the Job falls back to has a
#     25 requests/day quota counted PER CALLING IP, not per project or per key. The Job
#     therefore shares it with everything else egressing from the same address and can
#     find it already spent without having made a single request — measured 2026-09-13,
#     when BLS answered `REQUEST_NOT_PROCESSED` (HTTP 200, zero observations) to a first
#     call. A registered key moves the call to v2, whose 500/day quota is the KEY's
#     alone, and widens the window from 10 to 20 years. Like the Comtrade key it never
#     touches .env or this script: BLS_KEY_SECRET names a Secret Manager secret.
#       gcloud secrets create bls-api-key --replication-policy=automatic --project "$PROJECT"
#       printf '%s' 'YOUR_BLS_KEY' | gcloud secrets versions add bls-api-key --data-file=- --project "$PROJECT"
#       gcloud secrets add-iam-policy-binding bls-api-key --project "$PROJECT" \
#         --member "serviceAccount:<INGEST_JOB_RUNTIME_SA>" --role roles/secretmanager.secretAccessor
#     The key is not only about quota: the keyless v1 GET IGNORES startyear/endyear and
#     answers the latest three years, so without it no backfill can reach 1974.
#     If the Job already exists and the key is the ONLY change, this script is the heavy
#     path: it rebuilds the whole env from .env (--env-vars-file REPLACES it) and
#     --set-secrets replaces every mount. The surgical equivalent adds just the one:
#       gcloud run jobs update embrapa-ingest-all --region us-central1 --project "$PROJECT" \
#         --update-secrets BLS_API_KEY=bls-api-key:latest
BLS_SECRET="${BLS_KEY_SECRET:-$(get_env BLS_KEY_SECRET)}"
if [ -n "$BLS_SECRET" ]; then
  echo "BLS key enabled: mounting BLS_API_KEY from secret '$BLS_SECRET' (v2 endpoint)."
fi

# 3d) Collect every mounted secret into ONE --set-secrets value. gcloud parses a
#     repeated flag as a REPLACEMENT, not an addition, so passing two --set-secrets
#     would silently drop the first and leave that key unmounted at runtime. Omitting
#     the flag entirely (neither secret configured) leaves the Job's existing secrets
#     untouched, which is the long-standing behaviour when only Comtrade was possible.
#     Built with plain `if` blocks, not `[ -n "$x" ] && arr+=(…)`: under `set -e` an
#     AND-list whose test fails is a non-zero statement, and the empty-array expansion
#     that follows is the other half of the same trap under `set -u`.
SECRET_MOUNTS=()
if [ -n "$COMTRADE_SECRET" ]; then
  SECRET_MOUNTS+=("COMTRADE_API_KEY=${COMTRADE_SECRET}:latest")
fi
if [ -n "$BLS_SECRET" ]; then
  SECRET_MOUNTS+=("BLS_API_KEY=${BLS_SECRET}:latest")
fi
SECRETS_ARG=""
if [ ${#SECRET_MOUNTS[@]} -gt 0 ]; then
  SECRETS_ARG="$(IFS=,; printf '%s' "${SECRET_MOUNTS[*]}")"
fi

# 4) Deploy / update the Cloud Run Job (create-or-update).
echo "Deploying Cloud Run Job…"
gcloud run jobs deploy "$JOB_NAME" --project "$PROJECT" --region "$REGION" \
  --image "$IMAGE" \
  --service-account "$INGEST_SA" \
  --env-vars-file "$ENV_YAML" \
  --task-timeout "$TASK_TIMEOUT" \
  --max-retries 2 \
  --memory "$MEMORY" \
  --cpu "$CPU" \
  ${SECRETS_ARG:+--set-secrets "$SECRETS_ARG"}

cat <<EOF

Done. The job is deployed but NOT yet scheduled.
  Run once now:   gcloud run jobs execute $JOB_NAME --region $REGION --project $PROJECT
  Schedule nightly: deploy/ingestion/schedule.sh   (or: make ingest-job-schedule)
EOF
