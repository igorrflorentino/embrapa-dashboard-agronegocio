# IAM Setup Guide

Step-by-step instructions for administrators to set up Google Cloud IAM roles and Service Accounts for the enterprise architecture.

## Prerequisites

- **Google Cloud Project:** `embrapa-dashboard-commodities`
- **gcloud CLI installed:** https://cloud.google.com/sdk/docs/install
- **Admin access** to the GCP project

## Overview

This guide creates:

1. **Four service accounts** with distinct responsibilities
2. **IAM role bindings** for developers and automation

A **fifth** identity exists that this guide does not create — `sa-claude-code-web-dev`,
the Claude Code Web sandbox account. It is documented in [§2.5](#25-claude-code-web-dev-sa)
because it holds real grants on the prod datalake bucket and on BigQuery, and until
2026-09-09 nothing in this repo recorded that.

The architecture needs no JSON keyfile: people reach GCP through OAuth + service-account
impersonation, the Cloud Run resources through their runtime identity, and CI through
Workload Identity Federation. **Two downloadable keys nevertheless exist** (measured
2026-11-29), and neither expires: one on the developer impersonation target, recorded
nowhere until v1.108.32, and the sandbox's (§2.5). The inventory, how it was measured
and what retiring them takes are in [Step 8](#step-8-credential-rotation).

**Estimated time:** 10-15 minutes

## CI service accounts (keyless, via Workload Identity Federation)

Separate from the human/pipeline identities below: GitHub Actions authenticates with
**no service-account keys**, through a WIF pool (`github`) that maps this repository to a
dedicated identity **per purpose**. There is one SA per workflow rather than a shared
"CI" SA, so a compromised workflow cannot do another one's job.

| Service account | Used by | Can do |
|---|---|---|
| `sa-dbt-build-ci` | `ci.yml`, `dbt-build-prod.yml`, `dbt-source-freshness.yml` | build prod Silver/Gold in BigQuery |
| `sa-release-ci` | `release.yml` | push the release image |
| `sa-ingest-deploy-ci` | `ingestion-job-deploy.yml` | push + update the ingestion **Job** |
| `sa-webapi-deploy-ci` | `webapi-deploy.yml` | push + update the webapi **Service** image |
| `sa-doctor-ci` | `doctor-weekly.yml` | read production to run `embrapa doctor` weekly ([below](#sa-doctor-ci)) |

> ✅ **`sa-dashboard-smoke-ci` — retired 2026-08-20, GCP half completed 2026-09-07.**
> It belonged to the smoke test removed along with the Dash UI, and no workflow had
> referenced it since. It was not harmless: it held **`bigquery.dataViewer` + `jobUser` +
> `readSessionUser` on the whole project**, assumable by any workflow in this repo via its
> `workloadIdentityUser` binding — standing read access to every dataset, for nothing.
>
> **Done (2026-08-20):** the `GCP_SMOKE_SERVICE_ACCOUNT` repo variable deleted. Its value
> was `sa-dashboard-smoke-ci@embrapa-dashboard-commodities.iam.gserviceaccount.com`,
> recorded here in case the smoke check is ever revived.
>
> **Done (2026-09-07):** the `workloadIdentityUser` binding removed, then the three project
> roles stripped, then the account deleted — in that order. Verified after: the account is
> absent from `service-accounts list`, the project policy carries **no**
> `deleted:serviceAccount:` tombstone, the four remaining CI service accounts still hold
> exactly one `attribute.repository` member each, and a `dbt build prod` run authenticated
> and finished `PASS=372 ERROR=0 SKIP=0`.
>
> ⚠️ **The trap this fell into, for whoever retires the next identity.** The v1.52.0 repo
> rename enumerated the LIVE `attribute.repository` bindings and re-created every one of
> them under the new repo name — including this account's, three weeks after this very note
> declared it retired. Enumerating the live state answers "what exists", never "what should
> exist"; this file was the only place that knew, and it was not read. **When a rename
> touches a set of identities, check each one against this table first** — an identity
> already marked for retirement must be dropped from the migration, not carried across it.
>
> ℹ️ Deleting a service account is intentionally **not** runnable by automation here: this
> repo's destructive-command safety hooks block it (see
> [`operations_runbook.md`](operations_runbook.md)). It is an operator action, on purpose.

**The exact `gcloud` commands for each live in the header comment of the workflow that
uses it** — deliberately, so the grant and the thing it enables never drift apart. This
table is the index; the workflow header is the source of truth. The one exception is
`sa-doctor-ci`, whose commands are [below](#sa-doctor-ci), where they were reviewed before
being applied; its workflow's header points here.

Two recurring gotchas, both already documented in those headers:

- Bindings are scoped to the **resource** (this Artifact Registry repo, this Cloud Run
  service, this runtime SA), never project-wide. Deploying a service that *runs as*
  another SA additionally needs `roles/iam.serviceAccountUser` **on that runtime SA**.
- A fresh `workloadIdentityUser` binding takes **~2 minutes to propagate**. A workflow run
  started immediately fails with a 403 on `iam.serviceAccounts.getAccessToken`; just re-run
  it — no config change is needed.

### `sa-doctor-ci`

**Status: applied on 2026-12-22,** with the maintainer's approval, before v1.108.81 merged.
Read back the same day from each resource's policy: the two project roles, the bucket role,
the ten dataset grants (`gold`, `serving` and `research_inputs` list theirs as `READER`, the
legacy name of `dataViewer`), the `workloadIdentityUser` binding, and the repository
variable. The display name uses an ASCII hyphen, like `sa-release-ci`'s. Should the
variable be deleted, the workflow's gate job prints a notice and the doctor does not run.
Unlike the four identities above, the commands live here rather than in the workflow
header, so that they sit where IAM is reviewed.

**What it is for:** the whole of `embrapa doctor`, against production, once a week. It only
reads. No role below writes anything, and none reaches a secret.

| Role | Granted on | Why: the doctor checks that need it |
|---|---|---|
| `roles/bigquery.jobUser` | the project | Runs query jobs, for every check that reads `gold`, `serving` or `research_inputs`. Also covers `projects.getServiceAccount`, which `bq` (BigQuery reachable) calls and which needs `bigquery.jobs.create`. It grants no data. |
| `roles/bigquery.dataViewer` | datasets `gold`, `serving`, `research_inputs` | Reads rows. `gold`: the Gold scans of catalog-arrival, orphans and shared-code, and the `gold_source_metadata` view of source-freshness (it reads only `gold` tables). `serving`: `serving_quality_history` (quality-drift) and the marts' metadata (serving). `research_inputs`: the catalog, agrupamento, level and lifecycle logs (catalog-parity, curation-integrity, orphans, catalog-arrival) and `ingestion_heartbeat` (heartbeat). |
| `roles/bigquery.metadataViewer` | the 7 `bronze_*` datasets | `tables.get` on each Bronze table, for the bronze check: schema and row count, no rows. A new Bronze dataset needs this grant too, or that check turns red. |
| `roles/storage.objectViewer` | bucket `gs://embrapa-dashboard-commodities-datalake` | Lists and reads objects: gcs, and the three backup checks (backup, curation-backup, history-backup), which read the `_SUCCESS` manifests under `backups/`. |
| `roles/cloudscheduler.viewer` | the project, the lowest level this role takes | Lists Cloud Scheduler jobs, the live call of the billing check. Without it that check says `skipped:`, in green, and billing is the check this workflow exists for. |
| `roles/iam.workloadIdentityUser` | the service account itself | Lets a GitHub Actions run of this repository act as it, through WIF, as for the four identities above. |

Without the BigQuery and bucket grants, five checks turn red rather than `skipped:`: bq, gcs,
bronze, serving and backup catch any error as a failure.

**Deliberately NOT granted:**
- **`bigquery.jobs.listAll`** (`roles/bigquery.resourceViewer`). The `bq-spend` check needs
  it to read `INFORMATION_SCHEMA.JOBS_BY_PROJECT`, and without it the check says `skipped:`.
  That view holds the SQL text and the principal of every job, and the check prints the
  principals' names. In this public repository, the run log and the issue are public too.
  The spend check only ever warns; run it by hand.
- **Any Secret Manager role.** Without `BLS_API_KEY`, the foreign-inflation check probes the
  keyless BLS endpoint. Without `COMTRADE_API_KEY`, the COMTRADE check warns. Neither is
  worth putting a key within reach of every workflow in the repository.
- **Any write role.**

**Who can act as it:** any workflow run of this repository, like the four identities above,
because the binding is on `attribute.repository`. That includes reading `research_inputs`,
whose author columns and editor allowlists hold the curators' e-mail addresses. The doctor
never selects them, but the identity could.

```bash
PROJECT_ID=embrapa-dashboard-commodities
SA="sa-doctor-ci@${PROJECT_ID}.iam.gserviceaccount.com"

gcloud iam service-accounts create sa-doctor-ci \
  --project="${PROJECT_ID}" \
  --display-name="GitHub CI - weekly embrapa doctor (read-only)"

gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
  --member="serviceAccount:${SA}" --role="roles/bigquery.jobUser" --condition=None

gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
  --member="serviceAccount:${SA}" --role="roles/cloudscheduler.viewer" --condition=None

gcloud storage buckets add-iam-policy-binding "gs://${PROJECT_ID}-datalake" \
  --member="serviceAccount:${SA}" --role="roles/storage.objectViewer"

# Dataset-level grants are BigQuery statements, not gcloud commands. GRANT takes any
# predefined role, including metadataViewer, which has no legacy READER/WRITER/OWNER form.
# Every dataset here is in us-central1.
for DS in gold serving research_inputs; do
  bq query --project_id="${PROJECT_ID}" --location=us-central1 --nouse_legacy_sql \
    "GRANT \`roles/bigquery.dataViewer\` ON SCHEMA \`${PROJECT_ID}\`.${DS} TO \"serviceAccount:${SA}\""
done
for DS in bronze_ibge bronze_pam bronze_ppm bronze_bcb bronze_foreign bronze_comex bronze_comtrade; do
  bq query --project_id="${PROJECT_ID}" --location=us-central1 --nouse_legacy_sql \
    "GRANT \`roles/bigquery.metadataViewer\` ON SCHEMA \`${PROJECT_ID}\`.${DS} TO \"serviceAccount:${SA}\""
done

PROJECT_NUMBER=$(gcloud projects describe "${PROJECT_ID}" --format='value(projectNumber)')
gcloud iam service-accounts add-iam-policy-binding "${SA}" --project="${PROJECT_ID}" \
  --role="roles/iam.workloadIdentityUser" \
  --member="principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/github/attribute.repository/igorrflorentino/embrapa-dashboard-agronegocio"

gh variable set GCP_DOCTOR_SERVICE_ACCOUNT --body "${SA}"
```

**Then prove it,** about two minutes later, once the binding has propagated:
`gh workflow run doctor-weekly.yml --ref main`. What each check should say there is in
[`operations_runbook.md`](operations_runbook.md) § Weekly doctor. In short: every row ✓,
`BigQuery spend` says `skipped:`, and `COMTRADE reachable` warns that the key is unset. The
first run, on 2026-12-22, gave exactly that after one re-run of the failed job: the ECB's
data endpoint had not answered the first attempt (runbook § Weekly doctor, *The first run*).

**A repository rename now touches six places, not five** (Step 7 below).

---

## Step 1: Authenticate as Admin

```bash
gcloud auth login igorlopesc@gmail.com
gcloud config set project embrapa-dashboard-commodities
```

Verify:
```bash
gcloud config list
# Output:
# [core]
# project = embrapa-dashboard-commodities
```

## Step 2: Create Service Accounts

### 2.1 Developer Impersonation Target SA

```bash
gcloud iam service-accounts create sa-secret-reader-prod \
  --display-name="Developer Workflow (Prod)" \
  --description="Impersonation target for developer workflows (dbt + ad-hoc queries)."
```

Grant developer-workflow permissions:
```bash
# Read/write to BigQuery (dbt builds, ad-hoc queries)
gcloud projects add-iam-policy-binding embrapa-dashboard-commodities \
  --member=serviceAccount:sa-secret-reader-prod@embrapa-dashboard-commodities.iam.gserviceaccount.com \
  --role=roles/bigquery.dataEditor

# Run BigQuery jobs + create own datasets (dbt builds the dbt_dev_* schemas)
gcloud projects add-iam-policy-binding embrapa-dashboard-commodities \
  --member=serviceAccount:sa-secret-reader-prod@embrapa-dashboard-commodities.iam.gserviceaccount.com \
  --role=roles/bigquery.user

# Read GCS landing data
gcloud projects add-iam-policy-binding embrapa-dashboard-commodities \
  --member=serviceAccount:sa-secret-reader-prod@embrapa-dashboard-commodities.iam.gserviceaccount.com \
  --role=roles/storage.objectViewer

# Allow the SA to make API calls to GCP services (storage.objectViewer does not include this)
gcloud projects add-iam-policy-binding embrapa-dashboard-commodities \
  --member=serviceAccount:sa-secret-reader-prod@embrapa-dashboard-commodities.iam.gserviceaccount.com \
  --role=roles/serviceusage.serviceUsageConsumer
```

> Note: the `sa-secret-reader-prod` name is historical — it pre-dates the
> decision to drop Secret Manager. The account is now purely an impersonation
> target. Feel free to rename it in your IAM console if you prefer.

> **No `bigquery.datasets.update` needed on the dev datasets (since v1.88.7).** The
> `on-run-end` hook `apply_dev_ttl` used to run
> `ALTER SCHEMA dbt_dev_* SET OPTIONS (default_table_expiration_days = 7)` on every dev
> build. That needs `bigquery.datasets.update`, which neither `dataEditor` nor a dataset
> `WRITER` entry grants, and this SA does not OWN the `dbt_dev_*` datasets (a human created
> them; the same holds for `sa-claude-code-web-dev` in §2.5). So every local dev build
> exited 2 AFTER `Done. PASS=… ERROR=0` (observed 2026-09-24). The hook now reads the
> current TTL (`INFORMATION_SCHEMA.SCHEMATA_OPTIONS`, which needs only `datasets.get`) and
> ALTERs only a dataset whose TTL is missing or different, so the fix needed no new
> permission. If a dev build does exit 2 on that hook now, a TTL really had to change:
> apply it once as the dataset owner, or grant `roles/bigquery.dataOwner` ON SCHEMA for
> that dataset only.
>
> **It must NOT hold `roles/secretmanager.secretAccessor`** — REMOVED 2026-09-24. A
> project-level grant of that role had made it the ONLY principal able to read EVERY
> secret in the project (`bls-api-key`, `comtrade-un-key`, `feedback-github-token`). Two
> humans hold `iam.serviceAccountTokenCreator` on it, so each of them could too. After the
> removal, `testIamPermissions` called AS this SA returns nothing on all three secrets,
> and local dbt through it still works. Nothing needed the role:
>
> - no code in `src/` calls the Secret Manager API (local runs take `BLS_API_KEY` from the
>   environment);
> - no Cloud Run service, Job or Scheduler trigger runs as this SA, and no GitHub variable
>   names it;
> - every secret already grants its real consumer at the SECRET level: `bls-api-key` and
>   `comtrade-un-key` → `sa-data-pipeline-prod` (the ingestion Job, which Cloud Run mounts
>   them into); `feedback-github-token` → `sa-web-dashboard-prod`.
>
> Past use cannot be ruled out: until 2026-09-24 the Data Access audit logs were off for
> Secret Manager, so no read by anyone was recorded. They are ON now (ADMIN_READ,
> DATA_READ, DATA_WRITE), so every read from here on is attributable. The name ("secret
> reader") is a leftover, and the grant set above never included the role. Nobody should
> hold `secretAccessor` at project level; this must print nothing:
>
> ```bash
> gcloud projects get-iam-policy embrapa-dashboard-commodities --flatten=bindings --filter="bindings.role:roles/secretmanager.secretAccessor" --format="value(bindings.members)"
> ```
>
> Who read which secret value:
>
> ```bash
> gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access" AND protoPayload.serviceName="secretmanager.googleapis.com" AND protoPayload.methodName:"AccessSecretVersion"' --project embrapa-dashboard-commodities --freshness=7d --format='value(timestamp,protoPayload.authenticationInfo.principalEmail,protoPayload.resourceName)'
> ```
>
> Only `sa-data-pipeline-prod` (the two API keys) and `sa-web-dashboard-prod` (the
> feedback token, at every instance start: each deploy and each cold start) should appear.
> Any other principal reading a secret value is an incident.
>
> **How many pipeline reads to expect — the count is predictable, so check it.** Measured
> on 2026-09-25 from the first recorded read (the config took effect between 2026-09-24
> 12:19 and 13:02 UTC): 28 reads of EACH key = 24 × 1 + 2 × 2, exactly, every read paired
> with an event.
>
> - **Every deploy of the Job reads each key once**, about 1–2 min after the workflow
>   starts, with NO execution. Each merge to `main` runs `ingestion-job-deploy.yml`, whose
>   `gcloud run jobs update --image` makes Cloud Run resolve the Job's secret env vars as
>   the runtime SA. This is most of the volume on a day of merges, and it is why "reads
>   per execution" alone came out wrong (26 against the 2 per execution first expected).
> - **Every execution reads each key twice**: when the execution is created and when its
>   container starts. A retried task attempt (the Job has `maxRetries=2`) plausibly reads
>   again; that one is not measured yet.
>
> So, per key: `(successful "Deploy ingestion job" runs) + 2 × (Job executions)` over the
> same window. The inputs:
>
> ```bash
> gh run list --workflow ingestion-job-deploy.yml --limit 100 --json createdAt,conclusion
> gcloud run jobs executions list --job embrapa-ingest-all --region us-central1 --project embrapa-dashboard-commodities --limit 50
> ```
>
> A count ABOVE the formula is not an incident by itself: first look for a retried
> execution and for a deploy outside the workflow (`deploy/ingestion/deploy.sh`, a manual
> `gcloud run jobs update`), then list the reads that pair with no event. A count BELOW
> it means some deploy or execution did not resolve the secret. A NEW principal is the
> finding that matters.

### 2.2 Data Pipeline SA

```bash
gcloud iam service-accounts create sa-data-pipeline-prod \
  --display-name="Data Pipeline (Prod)" \
  --description="Runs IBGE and BCB ingestion pipelines. No human access."
```

Grant data pipeline permissions:
```bash
# Read + write GCS raw/ — the ingestion is TWO-PHASE: Phase 1 writes the raw
# archive, Phase 2 reads it back to derive Bronze (and `--from-raw` re-reads it).
# objectCreator alone (write-only) is therefore INSUFFICIENT — the pipeline SA
# must also read. objectAdmin grants both; or pair objectCreator + objectViewer.
gcloud projects add-iam-policy-binding embrapa-dashboard-commodities \
  --member=serviceAccount:sa-data-pipeline-prod@embrapa-dashboard-commodities.iam.gserviceaccount.com \
  --role=roles/storage.objectAdmin

# Write to BigQuery (Bronze)
gcloud projects add-iam-policy-binding embrapa-dashboard-commodities \
  --member=serviceAccount:sa-data-pipeline-prod@embrapa-dashboard-commodities.iam.gserviceaccount.com \
  --role=roles/bigquery.dataEditor

# Run BigQuery jobs
gcloud projects add-iam-policy-binding embrapa-dashboard-commodities \
  --member=serviceAccount:sa-data-pipeline-prod@embrapa-dashboard-commodities.iam.gserviceaccount.com \
  --role=roles/bigquery.jobUser
```

### 2.3 Web Dashboard SA

> **One-command path:** §2.3 + §2.4 are codified idempotently in
> [`deploy/iam/grant_least_privilege.sh`](../deploy/iam/grant_least_privilege.sh) —
> run `make iam-grant` (or `DRY_RUN=1 make iam-grant` to preview). It reads
> `GCP_PROJECT_ID` / dataset names from `.env`, creates the SAs if missing, and
> re-asserts the grants without appending duplicate ACL entries. Run it **after**
> the `serving` / `research_inputs` datasets exist (first prod dbt build / first
> curation write). The manual steps below document exactly what it does.

```bash
gcloud iam service-accounts create sa-web-dashboard-prod \
  --display-name="Web Dashboard (Prod)" \
  --description="Stateless Cloud Run dashboard: read 'serving', append to 'research_inputs'."
```

**Least privilege — dataset-scoped, NOT project-wide.** The dashboard only ever
reads the pre-aggregated `serving` marts and appends curation rows to
`research_inputs`. It must **not** be able to read the whole Gold dataset, nor
write anywhere except the curation log. So grant:

- `roles/bigquery.dataViewer` **scoped to the `serving` dataset** (read marts + `dim_code_industrialization_scd2`),
- `roles/bigquery.dataEditor` **scoped to the `research_inputs` dataset** (the append-only `INSERT`),
- `roles/bigquery.jobUser` **at project level** (required to *run* a query job — this role grants no data access on its own).

BigQuery dataset-level roles are granted on the dataset resource (not via
`gcloud projects add-iam-policy-binding`, which is project-wide). The portable
way is to merge an access entry into the dataset with `bq`:

```bash
SA="sa-web-dashboard-prod@embrapa-dashboard-commodities.iam.gserviceaccount.com"

# READ on the serving dataset only.
bq show --format=prettyjson embrapa-dashboard-commodities:serving > /tmp/serving.json
jq --arg sa "$SA" \
  '.access += [{"role":"READER","userByEmail":$sa}]' /tmp/serving.json > /tmp/serving.patched.json
bq update --source /tmp/serving.patched.json embrapa-dashboard-commodities:serving

# WRITE (append) on the research_inputs dataset only.
bq show --format=prettyjson embrapa-dashboard-commodities:research_inputs > /tmp/research.json
jq --arg sa "$SA" \
  '.access += [{"role":"WRITER","userByEmail":$sa}]' /tmp/research.json > /tmp/research.patched.json
bq update --source /tmp/research.patched.json embrapa-dashboard-commodities:research_inputs

# jobUser is the ONLY project-level role — needed to execute query jobs, grants no data access.
gcloud projects add-iam-policy-binding embrapa-dashboard-commodities \
  --member="serviceAccount:${SA}" \
  --role=roles/bigquery.jobUser
```

> BigQuery's legacy dataset roles `READER`/`WRITER`/`OWNER` map to
> `dataViewer`/`dataEditor`/`dataOwner`. The `serving` and `research_inputs`
> datasets are auto-created on first prod build / first curation write — run
> these grants **after** those datasets exist. Looker Studio does **not** use
> this SA (it reads Gold via end-user OAuth), so scoping the SA to `serving`
> does not affect the no-code path.

### 2.4 AI Agent Admin SA

```bash
gcloud iam service-accounts create sa-ai-agent-admin-prod \
  --display-name="AI Agent Admin (Prod)" \
  --description="AI agents: read-only analysis; writes confined to one report sandbox."
```

**Least privilege — read-only on data, writes confined to a sandbox.** An AI
agent analyzes the warehouse and emits reports. It must be able to *read* and
*run queries*, but it must **never** hold project-wide `dataEditor` — that would
let it overwrite Gold prod tables or, worse, tamper with the append-only
curation log in `research_inputs` (which would destroy the `edited_by` audit
trail). So grant read-only data access project-wide, `jobUser` to run queries,
and confine all *write* to a single dedicated report/sandbox dataset.

```bash
SA="sa-ai-agent-admin-prod@embrapa-dashboard-commodities.iam.gserviceaccount.com"
AGENT_SANDBOX_DATASET=ai_reports   # one dedicated dataset for agent output; create it first.

# Create the sandbox dataset the agent is allowed to write to.
bq mk --dataset --location=us-central1 embrapa-dashboard-commodities:${AGENT_SANDBOX_DATASET}

# Read-only on data (project-wide) — analysis across Bronze/Silver/Gold.
gcloud projects add-iam-policy-binding embrapa-dashboard-commodities \
  --member="serviceAccount:${SA}" \
  --role=roles/bigquery.dataViewer

# Run query jobs (no data access on its own).
gcloud projects add-iam-policy-binding embrapa-dashboard-commodities \
  --member="serviceAccount:${SA}" \
  --role=roles/bigquery.jobUser

# WRITE confined to the sandbox dataset ONLY (never project-wide, never on gold/research_inputs).
bq show --format=prettyjson embrapa-dashboard-commodities:${AGENT_SANDBOX_DATASET} > /tmp/agent.json
jq --arg sa "$SA" \
  '.access += [{"role":"WRITER","userByEmail":$sa}]' /tmp/agent.json > /tmp/agent.patched.json
bq update --source /tmp/agent.patched.json embrapa-dashboard-commodities:${AGENT_SANDBOX_DATASET}

# Read from GCS + write reports to GCS.
gcloud projects add-iam-policy-binding embrapa-dashboard-commodities \
  --member="serviceAccount:${SA}" \
  --role=roles/storage.objectViewer
gcloud projects add-iam-policy-binding embrapa-dashboard-commodities \
  --member="serviceAccount:${SA}" \
  --role=roles/storage.objectCreator
```

> The previous version granted project-wide `roles/bigquery.dataEditor`, which
> let this SA write **any** dataset — including `gold` prod and the
> `research_inputs` curation log. Read-only + a write-scoped sandbox closes that
> gap while still letting the agent materialize its own report tables.

### 2.5 Claude Code Web Dev SA

**This one is NOT created by this guide** — it is created by a script, and no IAM doc
recorded it until now, so it was absent from the inventory this file is supposed to be. It
is the identity a Claude Code Web sandbox session runs as.

It is created by **`scripts/setup-claude-code-web-sa.sh`** — read that script before
changing anything here; its comments carry the reasoning for each grant.

```bash
# Already created. Recorded for parity with the sections above:
gcloud iam service-accounts create sa-claude-code-web-dev \
  --display-name="Claude Code Web Development" \
  --description="Limited-scope dev account for Claude Code Web sandbox (dbt_dev only, no prod access)."
```

**What it holds today (verified 2026-09-09):**

| Scope | Role | Why |
|---|---|---|
| project | `roles/bigquery.dataViewer` | read Bronze/Silver/Gold — the dev build's sources |
| project | `roles/bigquery.user` | run jobs + create its OWN datasets (subsumes `jobUser`) |
| dataset `dbt_dev_{silver,gold,serving}` | `WRITER` (dataset ACL) | the dev write path — see the note below on why the ACL entry is required |
| bucket `…-datalake` | `roles/storage.objectUser` | read/write/delete objects — `backup-gold` and the raw ingestion archive |
| bucket `…-datalake` | `projects/…/roles/bucketConfigReaderWriter` (custom) | `storage.buckets.get` + `update` |

**No project-wide write.** Confirmed by asking the API as the SA itself
(`cloudresourcemanager…:testIamPermissions`, impersonated, 2026-09-09): it holds
`bigquery.tables.getData`, `bigquery.jobs.create` and `bigquery.datasets.create`, and it
does **not** hold `tables.create`, `tables.updateData`, `tables.delete` or
`datasets.update`. Prefer this over reading the policy — the policy says what was granted,
`testIamPermissions` says what is *effective*, and it needs no write to prove a write is
impossible.

⚠️ **The dataset `WRITER` entries are load-bearing — do not drop them as redundant.** The
creating script's premise is that the SA "becomes OWNER of the `dbt_dev_*` datasets it
creates". The datasets that actually exist were created by a **human** operator, so the SA
owns none of them, and `bigquery.user` only covers datasets it creates itself. Without the
explicit ACL entry, removing project-wide `dataEditor` takes the sandbox's dev write access
with it. This was only invisible while `dataEditor` was masking it.

**Why the custom role exists — do not "simplify" it away.** `roles/storage.objectUser`
grants **no bucket permissions at all** (`gcloud iam roles describe roles/storage.objectUser`
— not one `storage.buckets.*`). But `ensure_bucket()` calls `bucket.exists()` and
`bucket.reload()` (both `storage.buckets.get`) and patches lifecycle/versioning when they
drift (`storage.buckets.update`) — and it runs on **every** `backup-gold`
(`src/embrapa_dashboard/backup.py`) and **every** ingestion
(`src/embrapa_dashboard/core/raw.py`). Object roles alone therefore break both at the first
call, before a single byte is written. `doctor.py` carries the same warning inline.

```bash
SA="sa-claude-code-web-dev@embrapa-dashboard-commodities.iam.gserviceaccount.com"
BUCKET="gs://embrapa-dashboard-commodities-datalake"

gcloud iam roles create bucketConfigReaderWriter --project=embrapa-dashboard-commodities \
  --title="Bucket config get/update" \
  --permissions=storage.buckets.get,storage.buckets.update --stage=GA

gcloud storage buckets add-iam-policy-binding "$BUCKET" \
  --member="serviceAccount:${SA}" --role="roles/storage.objectUser"
gcloud storage buckets add-iam-policy-binding "$BUCKET" \
  --member="serviceAccount:${SA}" \
  --role="projects/embrapa-dashboard-commodities/roles/bucketConfigReaderWriter"
```

> **Held `roles/storage.admin` on the datalake bucket until 2026-09-09.** The binding was
> bucket-scoped (not project-wide), so the blast radius was one bucket — but that bucket is
> where **the Gold + `research_inputs` backups live**, and `storage.admin` let this dev
> identity delete the bucket, its objects, and rewrite its IAM and retention.
>
> Replaced by `objectUser` + the custom role above, in the order **grant → prove → revoke**,
> so no window existed without permission. Proven *after* the revocation by impersonating
> the SA: `bucket.exists()` → `True`, `bucket.reload()` → versioning on + 7 lifecycle rules,
> object create/get/delete → ok, `buckets.getIamPolicy` → **denied**.
>
> ⚠️ Deleting a custom role blocks reusing its name for ~37 days. Rename rather than
> recreate if it ever needs to change.

> **Reconciled with the script on 2026-09-09.** The live grants had drifted toward MORE
> privilege than `scripts/setup-claude-code-web-sa.sh` intends, and the script argues in its
> own comments against exactly what was live: it holds `roles/bigquery.dataViewer` and
> explains *"NOT dataEditor: a project-wide dataEditor would let this 'dbt_dev only, no prod
> access' SA WRITE/DELETE prod silver/gold — so a leaked key = full prod-data write."*
> The account held project-wide `dataEditor`.
>
> | | before | after |
> |---|---|---|
> | BigQuery data | `dataEditor` (write everywhere) | `dataViewer` (read) |
> | BigQuery jobs | `jobUser` | `bigquery.user` |
> | dev write path | (implicit, via `dataEditor`) | explicit `WRITER` on the three `dbt_dev_*` datasets |
>
> Applied **grant → prove → revoke** so no window existed without permission, and proven
> *after* the revocations with `testIamPermissions` (see above), which needs no write.
>
> ⚠️ **Not yet exercised end-to-end.** The dev datasets are empty (7-day expiry), so there
> was no table to test the sandbox's write path against, and creating one to prove it is a
> write this repo's safety hooks decline to make against a production project. The ACL entry
> is verified by reading it back; the first `dbt build --target dev` from the sandbox is what
> closes the loop. If it fails on a write to `dbt_dev_*`, the ACL entry is what to check.

> ⚠️ **A never-expiring USER_MANAGED key is outstanding.** It is one of the project's two
> (the other, on `sa-secret-reader-prod`, reaches more: [Step 8](#step-8-credential-rotation)).
> Step 5 of the creating script issues a downloadable JSON key, base64'd into the Claude Code
> Web sandbox env. Measured 2026-09-09: key `490bfb9a…`, created 2026-05-21,
> `validBeforeTime` **9999-12-31** — it never expires and cannot be rotated by anything in
> this repo.
>
> **Re-measured 2026-11-29: unchanged.** Same key, still enabled, never rotated. It is 192
> days old; the rotation "at least every 90 days" that
> [`auth_architecture.md`](auth_architecture.md#credential-management) asks for fell due on
> 2026-08-19. Cloud Monitoring records no
> authentication with it between 2026-08-27, the oldest day it still holds, and
> 2026-11-29. The account itself has not authenticated at all since 2026-09-09, so no
> sandbox has reached GCP since then.
>
> Good news first: it was **never committed** (`git log --all` finds no such path) and
> `.gitignore` covers `**/sa-*.json`.
>
> The narrowing above shrank what a leak of that key would reach — no prod write, no bucket
> admin — but the key itself is unchanged. Rotating or removing it **breaks the sandbox until
> a human pastes the replacement**, so it is deliberately an operator action, like deleting a
> service account:
>
> ```bash
> # inventory first — --managed-by=user leaves out Google's own SYSTEM_MANAGED keys
> gcloud iam service-accounts keys list --managed-by=user \
>   --iam-account=sa-claude-code-web-dev@embrapa-dashboard-commodities.iam.gserviceaccount.com
> ```
>
> The durable fix is to stop using a key at all: the four CI identities in this file already
> authenticate keylessly through the WIF pool. Until the sandbox can do the same, treat the
> key as a production secret and rotate it on a schedule.

### 2.6 Default Compute SA — the Cloud Build builder (`roles/run.builder` only)

`1085662235842-compute@developer.gserviceaccount.com` is created by GCP, not by this guide.
Its only job here is being the **default Cloud Build service account**
(`gcloud builds get-default-service-account`). Cloud Build runs as it when an operator
deploys by hand: `make ingest-job-deploy` / `make webapi-deploy` → `deploy.sh` →
`gcloud builds submit --config deploy/*/cloudbuild.yaml`. Those builds only
`docker build` and push the image. The deploy itself (`gcloud run … deploy`) runs
afterwards as the OPERATOR, outside the build. The CI deploy workflows do not use it: they
build in GitHub Actions and push with their own keyless SAs. No Cloud Run service, Job,
Scheduler trigger or VM runs as it (checked 2026-09-24).

**It holds `roles/run.builder` and nothing else** (since 2026-09-24). Until then it held the
GCP default, `roles/editor`: about 12,000 permissions, so any build step could modify
almost anything in the project. The IAM recommender measured 4 permissions actually used
in 90 days:

- `storage.objects.get` (download the uploaded source);
- `artifactregistry.repositories.uploadArtifacts` and `downloadArtifacts` (push the image,
  pull cached layers);
- `logging.logEntries.create` (the configs set `logging: CLOUD_LOGGING_ONLY`).

All four are in `roles/run.builder` (6 permissions). Verified after the change with a real
throwaway build (busybox image pushed to `embrapa-jobs`, then deleted): SUCCESS, 31 log
lines in Cloud Logging.

⚠️ If a future `cloudbuild.yaml` step needs more — a `gcloud run deploy` INSIDE the build,
a secret, a different logging mode (a GCS logs bucket needs `storage.objects.create`) —
it will fail with a permission error. Grant that permission narrowly, or keep the step
outside the build as `deploy.sh` does today. Do NOT hand `roles/editor` back.

```bash
gcloud projects get-iam-policy embrapa-dashboard-commodities --flatten=bindings --filter="bindings.members:serviceAccount:1085662235842-compute@developer.gserviceaccount.com" --format="value(bindings.role)"
# expected: roles/run.builder
```

### 2.7 Verify Service Accounts Created

```bash
gcloud iam service-accounts list --filter="displayName:*Prod"

# Output:
# NAME                                             EMAIL
# sa-secret-reader-prod                           sa-secret-reader-prod@embrapa-dashboard-commodities.iam.gserviceaccount.com
# sa-data-pipeline-prod                           sa-data-pipeline-prod@embrapa-dashboard-commodities.iam.gserviceaccount.com
# sa-web-dashboard-prod                           sa-web-dashboard-prod@embrapa-dashboard-commodities.iam.gserviceaccount.com
# sa-ai-agent-admin-prod                          sa-ai-agent-admin-prod@embrapa-dashboard-commodities.iam.gserviceaccount.com
```

> ⚠️ **This filter does not list every identity.** `displayName:*Prod` matches the four
> accounts above and misses `sa-claude-code-web-dev` (§2.5), whose display name is "Claude
> Code Web Development". Enumerating with it and treating the result as the full inventory
> is exactly the trap that carried `sa-dashboard-smoke-ci` across the v1.52.0 repo rename
> three weeks after it had been declared retired. **This file is the inventory; the
> command is a spot check.** To see them all:
>
> ```bash
> gcloud iam service-accounts list --format="table(email,displayName)"
> ```

## Step 3: Grant Developer Impersonation Access

Developers need permission to impersonate `sa-secret-reader-prod` so dbt and
ad-hoc queries can run as that service account.

### 3.1 For Individual Developer

```bash
# Replace with actual email
DEVELOPER_EMAIL="florenciaitalo@gmail.com"

gcloud iam service-accounts add-iam-policy-binding \
  sa-secret-reader-prod@embrapa-dashboard-commodities.iam.gserviceaccount.com \
  --member=user:${DEVELOPER_EMAIL} \
  --role=roles/iam.serviceAccountTokenCreator
```

### 3.2 For Development Team (Batch)

```bash
# Create batch_developers.txt with one email per line
cat > batch_developers.txt << 'EOF'
florenciaitalo@gmail.com
dev2@gmail.com
dev3@gmail.com
EOF

# Grant all at once
while read email; do
  gcloud iam service-accounts add-iam-policy-binding \
    sa-secret-reader-prod@embrapa-dashboard-commodities.iam.gserviceaccount.com \
    --member=user:${email} \
    --role=roles/iam.serviceAccountTokenCreator
done < batch_developers.txt
```

### 3.3 Verify Developer Permissions

```bash
gcloud iam service-accounts get-iam-policy \
  sa-secret-reader-prod@embrapa-dashboard-commodities.iam.gserviceaccount.com \
  --format=json | jq '.bindings[] | select(.role=="roles/iam.serviceAccountTokenCreator")'

# Output:
# {
#   "role": "roles/iam.serviceAccountTokenCreator",
#   "members": [
#     "user:florenciaitalo@gmail.com",
#     "user:dev2@gmail.com"
#   ]
# }
```

## Step 4: Authenticate Developers

Each developer runs this **once per machine** (or after gcloud is installed):

```bash
# Developer command
gcloud auth application-default login

# Or for specific account
gcloud auth login florenciaitalo@gmail.com
```

This opens a browser, developer logs in with their Google account, and an OAuth token is cached locally.

## Step 5: Developer Setup

Each developer runs the setup script:

```bash
# Developer command
cd embrapa-dashboard-commodities
python3 scripts/setup_dev_env.py
```

The script will:
1. Detect OAuth context (gcloud auth)
2. Validate impersonation permissions
3. Create `.env` with `GCP_AUTH_METHOD=impersonation`
4. Create `~/.dbt/profiles.yml` with `method: oauth` + `impersonate_service_account`

## Step 6: Verify Setup

### 6.1 Developer Verifies Setup

```bash
# Developer runs:
uv run embrapa doctor

# Output should include:
# ✅ BigQuery connection: OK (impersonating sa-secret-reader-prod)
# ✅ GCS bucket access: OK
# ✅ dbt: OK (using OAuth)
```

### 6.2 Admin Checks Audit Logs

```bash
# Admin verifies audit trail
gcloud logging read \
  "protoPayload.authenticationInfo.principalEmail=florenciaitalo@gmail.com AND
   protoPayload.request.policy.bindings.members=*sa-secret-reader-prod*" \
  --limit=10 \
  --format=table(timestamp,protoPayload.methodName,protoPayload.authenticationInfo.principalEmail)

# Output shows impersonation events:
# 2026-05-21T15:30:45.123Z  compute.instances.setServiceAccount  florenciaitalo@gmail.com
```

## Step 7 (Optional): Grant Additional Service Account Roles

### For CI/CD (Cloud Run / Cloud Scheduler)

If you want automated pipelines to run as `sa-data-pipeline-prod`:

```bash
# Service: Cloud Run Jobs
gcloud iam service-accounts add-iam-policy-binding \
  sa-data-pipeline-prod@embrapa-dashboard-commodities.iam.gserviceaccount.com \
  --member=serviceAccount:cloud-run-service-account@embrapa-dashboard-commodities.iam.gserviceaccount.com \
  --role=roles/iam.serviceAccountUser
```

### For GitHub Actions Workload Identity Federation (No Secret Keys in GitHub)

The pool and the provider already exist. The commands below reproduce what is live, read
back on 2026-11-29 with `gcloud iam workload-identity-pools list` and `… providers describe`.
Until v1.108.32 this block did not match the project: it named the pool `github-pool`,
mapped two attributes the live provider does not map, set no attribute condition, and bound
GitHub to `sa-data-pipeline-prod`.

```bash
# One-time setup (done). Pool id `github`, provider id `github-provider`.
gcloud iam workload-identity-pools create "github" \
  --project="embrapa-dashboard-commodities" \
  --location="global" \
  --display-name="GitHub Actions Pool"

gcloud iam workload-identity-pools providers create-oidc "github-provider" \
  --project="embrapa-dashboard-commodities" \
  --location="global" \
  --workload-identity-pool="github" \
  --display-name="GitHub OIDC" \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
  --attribute-condition="assertion.repository == 'igorrflorentino/embrapa-dashboard-agronegocio'" \
  --issuer-uri="https://token.actions.githubusercontent.com"
```

**The attribute condition is the first gate.** The provider rejects a token from any other
repository before any service-account binding is consulted. The v1.52.0 rename widened it
to accept the old name as well (`embrapa-dashboard-produtos-agricolas`), then narrowed it
back as its last step. On 2026-11-29 it read exactly
`assertion.repository == 'igorrflorentino/embrapa-dashboard-agronegocio'`.

**Then each CI identity gets its own binding.** The exact command for each lives in the
header of the workflow that uses it (the table at the top of this file). They all have this
shape:

```bash
PROJECT_NUMBER=$(gcloud projects describe embrapa-dashboard-commodities --format='value(projectNumber)')
gcloud iam service-accounts add-iam-policy-binding \
  "sa-<purpose>-ci@embrapa-dashboard-commodities.iam.gserviceaccount.com" \
  --project="embrapa-dashboard-commodities" \
  --role="roles/iam.workloadIdentityUser" \
  --member="principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/github/attribute.repository/igorrflorentino/embrapa-dashboard-agronegocio"
```

Never bind GitHub to a runtime identity. `sa-data-pipeline-prod` runs the ingestion Job,
and it holds no `workloadIdentityUser` binding (measured 2026-11-29). Until v1.108.32 the
command in this block would have created one.

**Live on 2026-12-22, and therefore everything a repository rename touches: six places.**

- The five bindings, one member each, all on this repository's name: `sa-dbt-build-ci`,
  `sa-release-ci`, `sa-ingest-deploy-ci`, `sa-webapi-deploy-ci` and, since 2026-12-22,
  `sa-doctor-ci` ([above](#sa-doctor-ci)). No other service account holds a
  `workloadIdentityUser` binding.
- The provider's attribute condition.
- No WIF principal is granted directly anywhere else: not on the project, the two Artifact
  Registry repositories, the Cloud Run service or Job, or the datalake bucket. On
  2026-12-22 a Cloud Asset search of every IAM policy in the project found WIF principals
  on exactly those five service accounts.

A rename goes in this order:

1. Widen the condition to accept both names.
2. Add the new bindings.
3. Rename.
4. Prove that a CI run authenticates.
5. Narrow the condition and drop the old bindings.

## Step 8: Credential Rotation

**Nothing the architecture issues needs rotating.** OAuth tokens are short-lived (~1 hour)
and gcloud refreshes them. Impersonation and Workload Identity Federation mint a fresh
short-lived token on each use. None of these is a file anyone keeps.

**What does need it: two user-managed (downloadable) service-account keys, and neither
expires.** Until v1.108.32 this section said no such key existed, while §2.5 of this same
file recorded one. Measured 2026-11-29 over all ten service accounts of the project, with
`keys list --managed-by=user` on each (Google's own `SYSTEM_MANAGED` keys are left out):

| Service account | Key | Created (UTC) | Expires | What a copy of it reaches |
|---|---|---|---|---|
| `sa-secret-reader-prod` (§2.1, the developer impersonation target) | `c684d07d…` | 2026-05-20 22:29 | never (`9999-12-31`) | project-wide `bigquery.dataEditor`: write and delete in every dataset, `research_inputs` included |
| `sa-claude-code-web-dev` (§2.5, the sandbox) | `490bfb9a…` | 2026-05-21 14:30 | never (`9999-12-31`) | read on every dataset; write on `dbt_dev_*`; read, write and delete on the datalake bucket's objects |

Both keys are enabled. Neither is stored in GitHub, because the repository has no Actions
secrets at all. Cloud Monitoring records **no authentication with either key** between
2026-08-27, the oldest day it still returned, and 2026-11-29.

**The `sa-secret-reader-prod` key is the larger exposure, and no doc recorded it until
v1.108.32.**

- It was created about 3.6 hours before impersonation landed in the repository (commit
  `3415fed`, 2026-05-21 02:05 UTC), while the bootstrap's only mode was the legacy
  `.gcp-credentials.json` keyfile. So it is most likely that file's key. The dates suggest
  it; nothing proves it.
- It bypasses what Step 3 and Step 9 control. Removing someone's Token Creator grant stops
  their impersonation, not a copy of this key.
- The account itself is in use: local dbt impersonates it, and Cloud Monitoring counts its
  authentications on a few days between 2026-09-24 and 2026-11-17. None of them went
  through the key, so retiring the key leaves impersonation untouched.
- `.gcp-credentials.json` is absent from the main checkout on the maintainer's machine
  (checked by name on 2026-11-29, without opening anything). Other machines were not
  checked.

**Retiring them is an operator action**, like deleting a service account.

1. **Disable the key.** This is reversible (`keys enable` undoes it), and anything still
   using the key fails loudly instead of the key living on unnoticed.
2. **Wait a quiet period, then delete it.** Deleting is irreversible.

The full key id comes from the inventory, since this file truncates it:

```bash
SA=sa-secret-reader-prod@embrapa-dashboard-commodities.iam.gserviceaccount.com
gcloud iam service-accounts keys list --managed-by=user --iam-account="$SA"
gcloud iam service-accounts keys disable KEY_ID --iam-account="$SA"
# ...after the quiet period:
gcloud iam service-accounts keys delete KEY_ID --iam-account="$SA"
```

The same commands retire the sandbox key, at the cost §2.5 describes: the sandbox breaks
until it receives a new credential. The sandbox has not reached GCP since 2026-09-09.

**How it was measured (read-only, both commands as run on 2026-11-29).** The inventory:

```bash
for SA in $(gcloud iam service-accounts list --project=embrapa-dashboard-commodities \
    --format="value(email)" | tr -d '\r'); do
  echo "== $SA"
  gcloud iam service-accounts keys list --managed-by=user --iam-account="$SA" \
    --format="table[no-heading](name.basename(),validAfterTime,validBeforeTime,disabled)"
done
```

Use comes from Cloud Monitoring's per-key counter,
`iam.googleapis.com/service_account/key/authn_events_count` (label `key_id`). An answer
with no `timeSeries` field means no key authenticated in the window. The account-level
counter, `iam.googleapis.com/service_account/authn_events_count`, is the control: it does
return series, so the metric is being written. The Policy Analyzer's last-authentication
query would reach further back, but its API is disabled in this project, and enabling it
is a project change.

```bash
curl -s -G "https://monitoring.googleapis.com/v3/projects/embrapa-dashboard-commodities/timeSeries" \
  -H "Authorization: Bearer $(gcloud auth print-access-token)" \
  --data-urlencode 'filter=metric.type="iam.googleapis.com/service_account/key/authn_events_count"' \
  --data-urlencode "interval.startTime=$(date -u -d '-120 days' +%FT%TZ)" \
  --data-urlencode "interval.endTime=$(date -u +%FT%TZ)" \
  --data-urlencode 'aggregation.alignmentPeriod=86400s' \
  --data-urlencode 'aggregation.perSeriesAligner=ALIGN_SUM'
```

## Step 9: Offboarding (Revoke Developer Access)

When a developer leaves:

```bash
DEPARTING_EMAIL="departed@gmail.com"

# Remove impersonation permission
gcloud iam service-accounts remove-iam-policy-binding \
  sa-secret-reader-prod@embrapa-dashboard-commodities.iam.gserviceaccount.com \
  --member=user:${DEPARTING_EMAIL} \
  --role=roles/iam.serviceAccountTokenCreator

# Immediate effect: they can no longer impersonate the account
```

This revokes impersonation, and only that. A copy of the user-managed key that
`sa-secret-reader-prod` still holds keeps working whatever this binding says. While that
key exists ([Step 8](#step-8-credential-rotation)), offboarding someone who may have had
it means retiring the key too. The same holds for the sandbox key (§2.5) and anyone who
could read the sandbox's environment.

Verify removal:
```bash
gcloud iam service-accounts get-iam-policy \
  sa-secret-reader-prod@embrapa-dashboard-commodities.iam.gserviceaccount.com \
  --format=json | jq '.bindings[] | select(.role=="roles/iam.serviceAccountTokenCreator") | .members'

# Output should NOT include the departing email
```

## Troubleshooting

### "Permission denied: cannot impersonate sa-secret-reader-prod"

**Problem:** Developer's account is missing the Token Creator role.

**Solution:** Verify developer is in `iam.serviceAccountTokenCreator` role:
```bash
gcloud iam service-accounts get-iam-policy \
  sa-secret-reader-prod@embrapa-dashboard-commodities.iam.gserviceaccount.com
```

If missing, re-run Step 3 for that developer.

### "Failed to impersonate: Invalid Compute Credential"

**Problem:** gcloud auth not working.

**Solution:**
```bash
gcloud auth application-default login
# or
gcloud auth login florenciaitalo@gmail.com
```

### "Service account sa-secret-reader-prod does not exist"

**Problem:** Service account not created.

**Solution:** Run Step 2.1 to create it.

### "embrapa doctor: BigQuery connection failed"

**Problem:** Setup script detected impersonation, but it doesn't actually work.

**Solution:**
1. Verify `gcloud auth` is configured:
   ```bash
   gcloud config list
   ```
2. Verify developer has impersonation permission (Step 3)
3. Check audit logs for permission errors:
   ```bash
   gcloud logging read "resource.type=service_account" --limit=10
   ```

## Reference: Complete IAM Permission Matrix

| Component | Service Account | Roles | Purpose |
|---|---|---|---|
| **Developer Local** | (user email) | `roles/iam.serviceAccountTokenCreator` on `sa-secret-reader-prod` | Can impersonate developer workflow SA |
| **Developer Workflow** | `sa-secret-reader-prod` | `roles/bigquery.user`<br/>`roles/bigquery.dataEditor`<br/>`roles/storage.objectViewer`<br/>`roles/serviceusage.serviceUsageConsumer` | dbt builds + ad-hoc queries |
| **Data Pipeline** | `sa-data-pipeline-prod` | `roles/storage.objectCreator`<br/>`roles/bigquery.dataEditor`<br/>`roles/bigquery.jobUser` | IBGE/BCB ingestion |
| **Web Dashboard (Cloud Run)** | `sa-web-dashboard-prod` | `roles/bigquery.dataViewer` **on `serving`**<br/>`roles/bigquery.dataEditor` **on `research_inputs`**<br/>`roles/bigquery.jobUser` (project) | Dataset-scoped: read marts, append curation log. NOT project-wide on Gold. Looker uses end-user OAuth, not this SA. |
| **AI Agent Admin** | `sa-ai-agent-admin-prod` | `roles/bigquery.dataViewer` (project, read-only)<br/>`roles/bigquery.jobUser` (project)<br/>`roles/bigquery.dataEditor` **on `ai_reports` sandbox only**<br/>`roles/storage.objectViewer`<br/>`roles/storage.objectCreator` | Read-only analysis; writes confined to a sandbox dataset (never Gold prod / curation log) + GCS reports |

## Common Commands

### List all service accounts
```bash
gcloud iam service-accounts list
```

### View service account details
```bash
gcloud iam service-accounts describe sa-data-pipeline-prod@embrapa-dashboard-commodities.iam.gserviceaccount.com
```

### List all IAM roles on a project
```bash
gcloud projects get-iam-policy embrapa-dashboard-commodities --flatten="bindings[].members" --format=table
```

### Check specific member's roles
```bash
gcloud projects get-iam-policy embrapa-dashboard-commodities \
  --flatten="bindings[].members" \
  --filter="bindings.members:user:florenciaitalo@gmail.com" \
  --format=table(bindings.role)
```

### View recent audit logs
```bash
gcloud logging read "resource.type=gce_instance OR resource.type=bigquery_resource" \
  --limit=20 \
  --format=table(timestamp,protoPayload.methodName,protoPayload.authenticationInfo.principalEmail)
```

## Support

- **GCP Console:** https://console.cloud.google.com/iam-admin/serviceaccounts
- **Audit Logs:** https://console.cloud.google.com/logs
- **gcloud reference:** https://cloud.google.com/sdk/gcloud/reference/iam
- **IAM Roles:** https://cloud.google.com/iam/docs/understanding-roles

## Next Steps

1. **Admin:** Complete all steps in this guide
2. **Admin:** Share `scripts/setup_dev_env.py` and `auth_architecture.md` with developers
3. **Developers:** Run `python3 scripts/setup_dev_env.py`
4. **Everyone:** Review audit logs quarterly
