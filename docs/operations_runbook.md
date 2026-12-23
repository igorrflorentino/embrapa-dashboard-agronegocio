# Operations Runbook

Occasional, get-it-right operational procedures for the prod deployment — the
things you don't do every day and that bite you on a fresh machine. Day-to-day
commands live in [`README.md`](../README.md) / [`CLAUDE.md`](../CLAUDE.md); this
is the "how do I safely do X against prod" reference.

## Managing attribute editors (who may save curation edits)

The curation write endpoints (`POST /api/attributes/*`) are gated by an
**authorization allowlist**, distinct from IAP authentication. The effective
allowlist is the **union** of:

- the `ATTRIBUTE_EDITORS_ALLOWED_EMAILS` env var (comma-separated), and
- the Console-managed BigQuery table `<dataset>.attribute_editors`
  (`<dataset>` = `BQ_RESEARCH_INPUTS_DATASET`, default `research_inputs`; table
  name = `BQ_ATTRIBUTE_EDITORS_TABLE`, default `attribute editors`).

If **both** are empty/absent, any IAP-authenticated caller may curate (open mode).

**Add/remove an attribute editor without a redeploy** — edit the table in the BigQuery
Console (or via SQL). No deploy, no code change:

```sql
-- add
INSERT INTO `<project>.research_inputs.attribute_editors` (email, added_by, added_at)
VALUES ('new.attribute editor@embrapa.br', 'you@embrapa.br', CURRENT_TIMESTAMP());

-- remove
DELETE FROM `<project>.research_inputs.attribute_editors` WHERE email = 'old@embrapa.br';

-- list current
SELECT email FROM `<project>.research_inputs.attribute_editors` ORDER BY email;
```

Notes:
- Changes take effect within the classification cache TTL
  (`CACHE_CLASSIFICATION_TIMEOUT`, ~30s) — no instant invalidation needed.
- Emails are matched case-insensitively (lower + trim).
- The table auto-creates on the **first curation write attempt**: the curation
  POST authorization path (`routes._authorize_attribute_editor`) calls
  `serving.research_inputs.ensure_attribute_editors_table` (idempotent), so it exists for the
  Console INSERT above the first time anyone tries to save an edit. The runtime SA
  needs write access to the dataset to create it — the prod web SA
  `sa-web-dashboard-prod` already has WRITER on `research_inputs`. (If you prefer
  to create it up front, before any write, run the INSERT against the dataset and
  it self-heals, or call the helper directly.)
- Curation writes also accept an optional client `change_id` (idempotency key):
  a retried/double-clicked save reusing the same key is a no-op, not a duplicate
  audit row.

## Managing catalog editors (the "Cadastro de produtos" admin view)

The **live Curadoria catalog** edits (the "Cadastro de produtos" admin view → the catalog
write routes) are gated by a **per-catalog** allowlist, separate from the curation attribute editors
above: the Console-managed table `<dataset>.catalog_editors` (`<dataset>` =
`BQ_RESEARCH_INPUTS_DATASET`, default `research_inputs`; table = `BQ_CATALOG_EDITORS_TABLE`,
default `catalog_editors`), keyed by `(resource, email)` where `resource` is the catalog id
(`produto_catalog`). If **no** rows exist for a resource, any IAP-authenticated caller may
edit that catalog (open mode); add a row to lock it down.

```sql
-- add an editor for the produto catalog
INSERT INTO `<project>.research_inputs.catalog_editors` (resource, email, added_by, added_at)
VALUES ('produto_catalog', 'new.editor@embrapa.br', 'you@embrapa.br', CURRENT_TIMESTAMP());

-- remove
DELETE FROM `<project>.research_inputs.catalog_editors`
WHERE resource = 'produto_catalog' AND email = 'old@embrapa.br';

-- list current
SELECT email FROM `<project>.research_inputs.catalog_editors`
WHERE resource = 'produto_catalog' ORDER BY email;
```

Like the attribute editors table: changes take effect within the ~30s classification cache TTL, emails are
matched case-insensitively, and the table **auto-creates on the first catalog write attempt**
(`routes._ensure_catalog_editors_table` → `serving.curation.ensure_catalog_editors_table`,
idempotent; the prod web SA `sa-web-dashboard-prod` already has WRITER on `research_inputs`).

## Curadoria orphan lifecycle: `mark-orphans` and `purge-orphan`

When a commodity is removed from the live Curadoria catalog, its already-ingested Gold
data does **not** vanish — it lingers as an *orphan*. The lifecycle that resolves this is
deliberately split: **detection + marking is automatic and NON-destructive; the actual
delete is human-gated and backup-first.** Both commands require the `webapi` extra
(`uv run --extra webapi embrapa …`) and append to the append-only
`research_inputs.catalog_lifecycle_log`.

### `mark-orphans` — auto-mark orphans Descontinuado (safe, idempotent)

```bash
uv run --extra webapi embrapa mark-orphans
```

Detects orphans (a catalog removal that left Gold data behind — not every uncataloged Gold
code) and appends a `descontinuado` lifecycle event carrying a deletion warning. It
**never deletes data**, is **idempotent** (re-running is a no-op), and its author is the
reserved SYSTEM identity `system:orphan-detector`. Run it on the ops cadence — e.g. right
after a prod `dbt build` (scheduled Mondays and Thursdays, on every push to `main` that
touches `dbt/**`, or dispatched by hand), on the
same boundary the catalog diff is computed.

### `purge-orphan` — human-gated, backup-first Gold delete

```bash
# 1. Print the scoped DELETE plan (backup-gated; nothing is deleted):
uv run --extra webapi embrapa purge-orphan --banco pevs --code 3405

# 2. After you have run the printed DELETEs yourself, record the terminal event (the plan
#    prints this line; on PEVS and PPM it names the table, here 289, the extração):
uv run --extra webapi embrapa purge-orphan --banco pevs --code 3405 --tabela 289 --mark-purged
```

`purge-orphan` **never deletes anything itself** — by default it only **prints** the
scoped `DELETE` statements for you to run manually (the repo's destructive-command hooks
block `bq rm` / `DROP` for automation anyway; see *Destructive-command safety hooks*
below). Three guards:

- **Backup-first hard gate.** Without a fresh Gold snapshot the DELETEs are **not even
  printed** — run `make dbt-build-prod-with-backup` first. `--force` overrides the gate
  and prints them anyway with a warning (NOT recommended: no restore point).
- **Descontinuado-only.** Only a produto currently marked Descontinuado (by `mark-orphans`)
  can be purged; one re-added to the catalog or never marked is refused.
- **One produto, not one code** (since v1.108.70). An orphan is a produto, (banco, tabela,
  código). On the two banks that hold two SIDRA tables, PEVS (289 extração / 291
  silvicultura) and PPM (3939 rebanho / 74 produção animal), the printed DELETE also
  filters `AND tabela = '<table>'`, so the other table's rows of the same code stay, and
  the other table being back in the catalog does not block the purge. The table is read
  from the lifecycle; `--tabela` is required only when the code is marked in both tables,
  where the plan refuses to guess. A single-table banco's DELETE is by code, as before:
  its Gold table holds one table.

`--mark-purged` appends the terminal `purged` audit event **after** you have run the
DELETEs (who/when — it does not delete data). It is idempotent per descontinuado
generation. `--author` stamps who purged; it defaults to the OS login user
(`operator:<user>`) so the audit row names a real operator — pass
`--author you@embrapa.br` to record a specific identity.

> **Permanence caveat.** Gold is rebuilt from Bronze by dbt, so the DELETEs alone are
> temporary. For a purge to survive the next build you must ALSO: (1) delete the matching
> Bronze rows; (2) drop the product from the ingestion scope (`config.py` or the catalog).
> Otherwise the data returns on the next `dbt build` while the lifecycle stays `purged` —
> a silent divergence. The command prints this reminder after the plan. Silver needs
> nothing more: it is rebuilt from the whole Bronze on every build (until v1.108.80, when
> `silver_ibge_pevs` and `silver_comtrade_flows` were incremental, it took a
> `--full-refresh`).

Spec: [`PLANS/curadoria_catalogo.md`](../PLANS/curadoria_catalogo.md).

## Q1 quality outlier/problemático detection (enable / revert)

`data_quality_flag` carries the 4 implied-price tiers (`OUTLIER_*` / `PROBLEMATIC_*`) only when the
dbt var `enable_quality_outliers` is `true` — it is **on in prod**. The setting lives in
`dbt/dbt_project.yml`, so the scheduled `dbt-build-prod` picks it up automatically; flipping it
requires a **Gold rebuild** (it rewrites `data_quality_flag` row-by-row). After a build, sanity-check
the per-source problemático rates (of all rows: PEVS ≈0.0009% / COMEX ≈0.0057% / PAM ≈0.020% / PPM
≈0.0003% / COMTRADE ≈0.15%). To **revert**: set `enable_quality_outliers: false` + rebuild → the gold
models compile byte-identical to the legacy 4-value flag (the flag is recomputed from Silver every
build — fully reversible, no data loss). Full method + spec:
[`PLANS/quality_outliers_and_visibility_gate.md`](../PLANS/quality_outliers_and_visibility_gate.md).

## Changing a banco's maturity / note / coverage without a redeploy

The dashboard's per-banco lifecycle metadata — **maturity stage** (`planejado` ·
`desenvolvimento` · `ingestao` · `beta` · `estavel` · `manutencao` · `descontinuado`), the
caveat **note**, the planned **date**, and the **coverage** labels — lives in two
places, and which one depends on the field:

- **The maturity, the note and the date live ONLY in the table below.** Neither
  registry carries them (`registries.Banco` and `bancos.js` say so), so nothing
  falls back: a banco with no row, or with `maturity` NULL, shows the neutral "…"
  loading tag. Every banco needs its row.
- **The coverage labels have defaults** in `registries.py` (backend) and `bancos.js`
  (the SPA), and editing a default needs a rebuild + Cloud Run redeploy. A coverage
  column of the table overrides its default, with no rebuild and no redeploy.

So the **Console-managed table** is how a maturity changes at all (e.g. promoting a
banco `beta → estavel` once its backfill lands), and how a coverage label changes
without a redeploy:

- `<dataset>.banco_metadata` (`<dataset>` = `BQ_RESEARCH_INPUTS_DATASET`, default
  `research_inputs`; table name = `BQ_BANCO_METADATA_TABLE`, default
  `banco_metadata`). One row per banco. A `NULL` coverage column falls back to the
  registry default; a `NULL` maturity has nothing to fall back to. The API merges
  the row into `/api/source-meta`, so the SPA's MaturityTag / MaturityBanner /
  coverage chips reflect the edit.

```sql
-- Promote UN COMTRADE beta → estavel (removes the caveat banner):
MERGE `<project>.research_inputs.banco_metadata` t
USING (SELECT 'un_comtrade' AS banco_id, 'estavel' AS maturity) s
ON t.banco_id = s.banco_id
WHEN MATCHED THEN UPDATE SET maturity = s.maturity, updated_at = CURRENT_TIMESTAMP()
WHEN NOT MATCHED THEN INSERT (banco_id, maturity, updated_at)
  VALUES (s.banco_id, s.maturity, CURRENT_TIMESTAMP());

-- Update only a coverage label (the row's maturity stays as it is):
MERGE `<project>.research_inputs.banco_metadata` t
USING (SELECT 'ibge_pam' AS banco_id, '1974 → presente' AS cobertura_years) s
ON t.banco_id = s.banco_id
WHEN MATCHED THEN UPDATE SET cobertura_years = s.cobertura_years, updated_at = CURRENT_TIMESTAMP()
WHEN NOT MATCHED THEN INSERT (banco_id, cobertura_years, updated_at)
  VALUES (s.banco_id, s.cobertura_years, CURRENT_TIMESTAMP());

-- Return a coverage label to its registry default. UPDATE, never DELETE: the row also
-- holds the maturity, which has no default, and deleting it leaves the "…" tag:
UPDATE `<project>.research_inputs.banco_metadata`
SET cobertura_years = NULL, updated_at = CURRENT_TIMESTAMP()
WHERE banco_id = 'un_comtrade';
```

Override columns: `maturity`, `maturity_note`, `maturity_date`, `cobertura_years`,
`cobertura_atualizacao`, `cobertura_granularidade`. Notes:
- `maturity_note` **REPLACES** the stage's standard caveat text for that banco — it is
  not appended to it. So a banco with a note stops showing "Disponível para testes e
  validações, resultados podem mudar." and shows the note instead, for every reader.
  Use it ONLY for a caveat that is true of THAT banco and not of its stage — the way
  `sefaz_nf` does ("Contrato provisório — sem fonte confirmada neste projeto."). A
  description of what the banco **covers** is not a caveat and belongs in `bancos.js`
  (`sub` / `about` / `domain`); pasted into this column it silently displaces the
  standard message. That is what happened to `ibge_ppm` between 2026-06-20 and
  2026-08-28 (v1.33.6). To clear one: `UPDATE … SET maturity_note = NULL WHERE banco_id = '…'`.
- Changes take effect within the classification cache TTL
  (`CACHE_CLASSIFICATION_TIMEOUT`, ~30s) — no redeploy, no invalidation needed.
- The table auto-creates on the **first `/api/source-meta` read**
  (`routes._ensure_banco_metadata_table`, idempotent). The prod web SA
  `sa-web-dashboard-prod` already has WRITER on `research_inputs`.
- `maturity` must be one of the seven stage ids above (`ingestao` = pipeline built but data
  still loading, order 3, no data yet; an unknown id falls back to
  `planejado` rendering in the SPA). It has no registry copy: the table is its only
  source of truth, so a maturity change is done once the MERGE lands.
- **A lasting COVERAGE change** belongs in `registries.py` + `bancos.js` at the next
  release, so the default says it too.
- **Then DROP the override** (`SET <col> = NULL`) — do not leave it duplicating the
  value you just folded back. A duplicate that agrees today is precisely what goes
  stale tomorrow: `un_comtrade` carried `cobertura_years = '1989 → presente'` next to a
  registry that said the same, so nothing looked inconsistent, and when the v1.13.0
  redesign moved the real floor to 2000 BOTH copies were wrong and neither could notice
  (v1.33.7). `ibge_pam`/`ibge_ppm` were dropped the same way in v1.33.8 while still
  matching — the cleanup is a no-op for the reader by design. **Never NULL `maturity`
  itself**: it has no registry fallback, so an emptied row leaves the banco showing the
  neutral "…" loading tag forever. Clear the `cobertura_*` / note columns, keep the row.

## Um ✓ verde do `doctor` que diz `skipped:` — leia com atenção

`embrapa doctor` distingue **duas** razões para um check não produzir veredito, e desde a
v1.46.4 elas têm cores diferentes:

- **`skipped:` (verde)** — não há dado para julgar. A tabela não existe, falta permissão de
  leitura, não há ADC, ou o BigQuery está fora do ar. Legítimo numa instalação fria ou numa
  máquina de dev sem acesso ao prod; não é defeito do projeto.
- **`CHECK QUEBRADO (…)` (vermelho)** — o check em si falhou: a consulta não compila porque
  uma coluna foi renomeada, ou o código levantou `TypeError`/`KeyError`. **O doctor está
  degradado**, e o número de ✓ no rodapé não significa o que parece.

Vale inclusive para os checks *advisory*: "advisory" governa o que o check faz quando
**consegue** julgar. Quando não consegue rodar, o operador precisa saber.

**Por que a distinção existe.** Até a v1.46.3, seis checks devolviam verde para qualquer
exceção. Um deles — `Shared code across SIDRA tables` — consultava a coluna `origem`,
removida do Gold na v1.46.1. Passou a receber `400 Unrecognized name`, respondeu com um ✓
verde e um `skipped:` ao lado, e ficou assim por três versões: o guarda do invariante
daquela própria migração, cegado por ela. Num relatório de 27 linhas verdes, um `skipped:`
não se lê.

Se você vir `CHECK QUEBRADO`, o conserto é no check, não no ambiente.

## Is a source still arriving? — `embrapa doctor` § Source data freshness

The ingestion alert (`deploy/ingestion/alert_policy.json`) fires on a **failed** Cloud Run
execution. A monthly trigger that runs green and ingests **nothing** looks exactly like
"the source has not published yet" — and for the annual sources (IBGE PEVS/PAM/PPM,
COMTRADE) that quiet state is normal ~11 months a year, so a real stall could sit unnoticed.

`embrapa doctor`'s **Source data freshness** check closes the half of that gap which is
knowable from the data: for every row of `gold_source_metadata` it compares `year_end`
against what the row's own `cadence` implies —

- `annual` → must be ≥ `current_year − SOURCE_FRESHNESS_ANNUAL_SLACK_YEARS` (default **2**:
  one full year of slack beyond the ~1yr publication lag, so it trips only after a
  publication window passed WITHOUT the new year arriving);
- `monthly` → must be ≥ `current_year − 1` (January still carries December).

It **warns**, never fails: a lagging source is a reason to look, not a broken environment.

**What it cannot do**, deliberately: tell a healthy quiet source from a broken one BETWEEN
publication windows — the data is identical in both cases. It catches the stall at the
window, not before it.

That other half is now covered by the **Ingest heartbeat** check. Every ingest run writes
one row to `research_inputs.ingestion_heartbeat` (source, timestamp, outcome, duration)
**whether or not it had anything to ingest** — so the three states finally separate:

| what you see | what it means |
|---|---|
| no row inside the source's window | the **trigger** did not fire — check Cloud Scheduler and the Job's executions |
| row, `outcome='ok'`, data unchanged | it ran and the source had nothing new — the healthy quiet state |
| row, `outcome='failed'` | it ran and did not complete. A hard failure also fires the Cloud Monitoring alert; a transient-only failure and a COMTRADE quota stop exit 0, so this row is the only trace of them. `detail` says which, and a chunked run adds its tally (`1/2 chunk(s) ok`) |

Windows come from each source's own `IngestSpec.cadence_days` in `cli.INGESTS` (1 for BCB
câmbio, 7 for the weekly batch, 31 for the monthly triggers) plus `HEARTBEAT_SLACK_DAYS`
(default 3) of grace — so a daily source trips at 4 days, a weekly one at 10, a monthly one
at 34, measured on the last `ok`. That cadence is declared per source rather than inferred
from `in_all`, which stopped meaning "daily" when the batch went weekly. A source that has
NEVER reported is flagged (`nunca rodou`) only once the table itself is older than that
source's window.

**`ingest comtrade` wrote no heartbeat until v1.104.3.** Its monthly trigger runs it outside
`ingest all`, through `chunked_run` alone, so the 2026-10-15 run finished all 432 chunks with
exit 0 and doctor still reported `nunca rodou: comtrade`. The first row lands with the next
monthly run after the ingestion Job is redeployed (automatic on merge). A quota stop is
recorded as `failed`, on purpose: it exits 0, and an `ok` would let a run that keeps stopping
short read green.

The heartbeat write can never fail an ingest (`ingestion_heartbeat.record` swallows every
error with a warning): a monitor that can take down what it monitors is worse than none.

To see the raw trail, including the runs that ingested nothing:

```sql
SELECT source, run_ts, outcome, duration_s
FROM `<project>.research_inputs.ingestion_heartbeat`
ORDER BY run_ts DESC LIMIT 50;
```

## IAP author verification — set `IAP_AUDIENCE` in prod

Curation writes attribute every edit to a person (`edited_by`). That author can
come from two places, and **which one is active depends on `IAP_AUDIENCE`**:

- **`IAP_AUDIENCE` set** (production): the author is read from the **signed
  `X-Goog-IAP-JWT-Assertion`**, cryptographically verified against this
  audience. A direct request to the backend cannot forge the audit author, and
  an ingress misconfiguration (e.g. an accidentally public service) fails
  closed.
- **`IAP_AUDIENCE` unset**: the in-app JWT double-check is **skipped**. With Cloud
  Run **direct IAP** enabled (the prod posture), the platform still authenticates
  every request and **overwrites** the `X-Goog-Authenticated-User-Email` header, so
  author capture stays trustworthy — the in-app check is defense-in-depth. The
  header is only spoofable when IAP is **not** in front (e.g. local dev), which is
  why this mode is paired with `DEV_AUTHOR` for local dev only.

> **Note (2026-06):** with **Curadoria frozen**, the live consumer of this verified
> identity is the **feedback channel** — `submitted_by` in `feedback_log` flows
> through the same `serving/iap.py` path, and the per-author feedback cooldown
> (SEC-2) only engages when `IAP_AUDIENCE` is set. So this stays a prod concern even
> though curation writes are dormant — keep it armed.

Operator steps (one-time per deployment):

1. Get the audience string: Console → Security → Identity-Aware Proxy → ⋮ on the
   **Cloud Run resource** → "Get JWT audience code" (the direct Cloud Run IAP form).
   *(Only in the future external-LB + IAP topology would it instead take the form
   `/projects/<PROJECT_NUMBER>/global/backendServices/<BACKEND_SERVICE_ID>`.)*
2. Set `IAP_AUDIENCE=<that string>` in **`deploy/webapi/.env.prod`** (copy
   `deploy/webapi/.env.prod.example`). That git-ignored file holds prod-only env
   that must NOT live in the dev/worktree repo-root `.env`; `deploy.sh` layers it on
   top of `.env` (prod values win), so a routine `make webapi-deploy` **keeps**
   `IAP_AUDIENCE` armed instead of dropping it — which previously forced an
   out-of-band / image-only deploy to restore. (`FEEDBACK_GITHUB_REPO` belongs here
   too.) Then run `make webapi-deploy`.

   > ℹ️ This is the **env-change** path, and the only one that needs `.env.prod`. A
   > **code-only** change needs none of this: merging to `main` triggers
   > `.github/workflows/webapi-deploy.yml`, which swaps ONLY the image
   > (`gcloud run services update --image`) and leaves env, secrets and the IAP
   > annotations untouched. Don't reach for `deploy.sh` to ship code — from a machine
   > without `.env.prod` it would strip `IAP_AUDIENCE` and disarm the in-app IAP check.
3. Verify: a curation save in prod records the IAP identity; with a wrong
   audience the write is rejected rather than silently mis-attributed.

Details: `src/embrapa_dashboard/serving/iap.py` and
[`docs/auth_architecture.md`](auth_architecture.md).

## Curation in the prod build (`enable_curation`)

> **Status (2026-09-24): LIVE.** The per-code *Nível de industrialização* curation has been
> active in prod since 2026-07-05 (#218 unfroze it). `dbt_project.yml` sets
> `enable_curation: true`, so EVERY build — CI, the scheduled/dispatched `dbt-build-prod`
> workflow, `make dbt-build-prod`, `make reconcile`, a plain local `dbt build` — builds
> `dim_code_industrialization_scd2`. Only the *Tipo de mercado* axis is still FROZEN, and
> it is data-blocked rather than gated by this var (see CLAUDE.md, "Engenharia de
> Atributos"). An earlier version of this section said the whole curation was frozen and
> must not be activated; that stopped being true in July.

The var still exists for a **fresh** project, where the curation log tables are not there
yet and the SCD2 model would fail on its missing source: build it with
`enable_curation: false` until `make ensure-curation` provisions the logs (the per-code
log also auto-creates on the first editor write).

The repo variable `DBT_ENABLE_CURATION=true` makes the `dbt-build-prod` workflow also put
`enable_curation: true` in its `--vars` mapping. Because the project default is already
true, the variable only reasserts it — **unsetting it does NOT turn curation off**; that
takes the project default.

> ⚠️ **One `--vars` per command — dbt keeps only the LAST one.** It does not merge them:
> `--vars 'enable_curation: false' --vars 'enable_foreign_inflation: true'` compiles
> `enable_curation` as the project default (measured on dbt 1.11.10 and 1.12.5, v1.88.4).
> Until v1.88.4 the workflow itself passed one flag per repo variable, so the curation flag
> never reached dbt. And a direct prod build must carry the foreign-deflator gate too, or
> every `val_real_{cpi,hicp}_*` column is rebuilt NULL without any error. So, for a direct
> prod build, one mapping with both:
>
> ```bash
> bash scripts/dbt-with-env.sh build --target prod --vars '{enable_curation: true, enable_foreign_inflation: true}'
> ```
>
> Prefer `make dbt-build-prod` (or `gh workflow run dbt-build-prod.yml --ref main`), which
> already pass the right vars.

## Triaging user feedback ("Reportar problema")

The dashboard's **Reportar problema** button writes each report (bug / dúvida / sugestão)
to the append-only `research_inputs.feedback_log` BigQuery table (auto-created on first
write), with the submitter captured from IAP and a permalink to the current view/filters
attached. Triage by querying the table:

```bash
bq query --use_legacy_sql=false \
  "SELECT submitted_at, category, submitted_by, message, url, issue_url
   FROM \`${GCP_PROJECT_ID}.research_inputs.feedback_log\`
   ORDER BY submitted_at DESC LIMIT 50"
```

Reply to the reporter directly — their e-mail is the `submitted_by` column.

**Closing the loop with GitHub (optional).** Each report is ALSO opened as a GitHub issue
(labelled `feedback` + category) when the service has `FEEDBACK_GITHUB_REPO` (`owner/name`)
**and** the `FEEDBACK_GITHUB_TOKEN` secret. The forward is best-effort — if GitHub is
unreachable the report is still durably in BigQuery (`issue_url` then null), never lost or
blocked.

Wire it up (one-time):

1. Create a **fine-grained** GitHub token scoped to **only** that repo with **Issues:
   Read and write** (not a broad classic PAT), then store it in Secret Manager:

   ```bash
   printf '%s' "<TOKEN>" | gcloud secrets create feedback-github-token \
     --data-file=- --project="$GCP_PROJECT_ID"
   gcloud secrets add-iam-policy-binding feedback-github-token \
     --member="serviceAccount:sa-web-dashboard-prod@${GCP_PROJECT_ID}.iam.gserviceaccount.com" \
     --role="roles/secretmanager.secretAccessor" --project="$GCP_PROJECT_ID"
   ```

2. Set `FEEDBACK_GITHUB_REPO` in the deploy `.env` (it is in the deploy allowlist). The token
   is mounted automatically: `deploy/webapi/deploy.sh` adds
   `--set-secrets FEEDBACK_GITHUB_TOKEN=feedback-github-token:latest` whenever the secret
   exists (override the name with `FEEDBACK_GITHUB_TOKEN_SECRET`), so a routine redeploy
   **keeps** the loop active — it is never a plaintext env var.

## The BLS API key (foreign deflators): where it lives, rotating it, verifying it

The US CPI-U deflator needs a registered BLS key: the keyless v1 endpoint IGNORES
`startyear/endyear` and answers only the latest three years, so without the key no
backfill can reach 1974 (see `PLANS/correcao_inflacionaria_multimoeda.md`).

| What | Where |
|---|---|
| The key | Secret Manager `bls-api-key` (versions; the Job reads `:latest`) |
| Who may read it | `sa-data-pipeline-prod` — `roles/secretmanager.secretAccessor` on that secret only |
| How the Job gets it | env `BLS_API_KEY` ← `bls-api-key:latest` (mounted 2026-09-23) |
| Local runs | `BLS_API_KEY` in the process env — never written to `.env` or a commit |

**Rotating** (or setting it the first time). A new version is enough — the mount reads
`:latest` at each execution, so nothing else changes. Run as-is; paste the key only at the
prompt. The format guard refuses anything that is not 32 hex characters, which is what a
BLS key is — it exists because a password once went into the secret in its place:

```powershell
$P = 'embrapa-dashboard-commodities'
$s = Read-Host 'BLS key (32 hex characters, from the e-mail)' -AsSecureString
$k = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
if ($k -notmatch '^[0-9a-fA-F]{32}$') { Write-Host 'Not a BLS key. Nothing stored.' -ForegroundColor Red }
else { $t = New-TemporaryFile; [IO.File]::WriteAllText($t.FullName, $k); gcloud secrets versions add bls-api-key --data-file="$($t.FullName)" --project $P; Remove-Item $t.FullName -Force }
Remove-Variable s, k, t -ErrorAction SilentlyContinue
```

`WriteAllText` instead of a pipe is deliberate: PowerShell 5.1 appends `\r\n` to a string
piped into a native program, and the secret would be stored as `key\r\n`. A new key must
also be ACTIVATED through the link in the BLS e-mail before it works.

**Verifying without reading the value** — metadata only:

```bash
gcloud secrets versions list bls-api-key --project embrapa-dashboard-commodities
gcloud run jobs describe embrapa-ingest-all --region us-central1 --project embrapa-dashboard-commodities --format='value(spec.template.spec.template.spec.containers[0].env[].name)'
```

The real test is a run: `gcloud run jobs execute embrapa-ingest-all --region us-central1
'--args=foreign-inflation' --wait`, then the coverage query in the PLANS runbook.

**If a WRONG value was stored** (what happened on 2026-09-23). BLS repeats a refused key
verbatim in its error ("The key:… provided by the User is invalid"); since v1.85.0 the
client scrubs it, but an older image copied it into the Job's stderr and into
`research_inputs.ingestion_heartbeat.detail`. The clean-up, in this order:

1. Stop further use: `gcloud run jobs update embrapa-ingest-all --region us-central1
   --remove-secrets BLS_API_KEY` (restores the keyless Job; remount later with
   `--update-secrets BLS_API_KEY=bls-api-key:latest`). Unmount BEFORE disabling the
   version — a mount pointing at a disabled `:latest` fails the WHOLE execution.
2. `gcloud secrets versions disable <n>`, then `… destroy <n>` (permanent — a human step).
3. Redact the heartbeat rows (keeps the failure record, drops the value). From PowerShell,
   collapse the SQL to one line — `bq` is a `.cmd`, and cmd.exe reads only the first line
   of a multi-line argument (the first attempt ran just `UPDATE <table>` and failed):
   `UPDATE research_inputs.ingestion_heartbeat SET detail = REGEXP_REPLACE(detail,
   r'The key:\S+ provided', 'The key:[removido] provided') WHERE source =
   'foreign-inflation' AND STRPOS(detail, 'provided by the User is invalid') > 0` —
   `bq query --dry_run` first. BigQuery time travel keeps the old rows for 7 days.
4. Cloud Logging entries cannot be deleted one by one (only the whole `stderr` log); they
   expire with the `_Default` bucket (30 days). If the value was a password, change it —
   it also reached BLS's servers in a URL, which nothing here can recall.

**PowerShell and `gcloud` lists.** Quote any comma-separated value
(`'--args=foreign-inflation,--full'`, `'--remove-env-vars=A,B'`): unquoted, the comma is
PowerShell's array operator, `gcloud.ps1` joins the array with a space, and gcloud gets ONE
token. `--remove-env-vars A,B` answered "successfully updated" while removing nothing — only
a before/after diff of the Job showed it.

## Editing a dbt seed (currency factors, unit conversions) → a plain build applies it

**Since v1.108.80 a seed edit reaches every year on the next plain `dbt build`.** Every
model that joins a seed is a table, rebuilt whole on every build. Until then
`silver_ibge_pevs`, `silver_ibge_pam` and their siblings were incremental, keyed on NEW
Bronze `ingestion_timestamp`s: a seed edit bumped none, so without a `--full-refresh` it
never reached the years already built — most dangerously the **pre-1994** years that
depend on `historical_currency_factors` for the currency-reform correction.

A seed whose COLUMNS change is the one case left for `--full-refresh` (workflow dispatch
with `full_refresh=true`), which drops and recreates the seed table.

When the edit changes values already published, run `backup-gold` before the build, and
re-run `embrapa doctor` after. (The dbt guard tests — `assert_currency_factor_no_overlap`,
`assert_pre1994_real_per_unit_bounded`, … — are post-hoc: they validate the built output.)

That is how **`pam_fruit_unit_eras`** (v1.99.0) went out: `silver_ibge_pam` joins it to
turn the pre-2001 *mil frutos* / *mil cachos* of laranja, limão, tangerina and banana (and,
inert until registered, the 13 other fruits of IBGE's list) into tonnes, and its first
rollout changed already-published banana values. `assert_pam_quantity_no_unit_cliff` warns
on a fruit's 2000→2001 step when a conversion is missing.

### Adding a PAM product in prod (the catalog decides, not `config.py`)

The ingest Job runs with `CATALOG_AUTHORITATIVE_INGESTION=true` and carries **no** `PAM_*`
variable (read from `gcloud run jobs describe embrapa-ingest-all`, 2026-10-20), so
`PAM_PRODUCT_CODES` is only the dev/fallback list. What enters prod is what the Curadoria
catalog lists for banco `ibge_pam`. Order that avoids publishing a wrong series:

1. Merge the code (seed + Silver conversion) and let a prod build run, so the conversion is
   live BEFORE any new fruit lands (a plain build applies a seed edit since v1.108.80). **For a
   fruit on IBGE's list of 17 this step is already done** (v1.102.0): just confirm its row is
   in the prod seed table
   (`select * from <silver-dataset>.pam_fruit_unit_eras where product_code = '<code>'`).
2. Register the produto in "Cadastro de produtos" (banco PAM, ingestão ativa, visível).
3. Ingest it. **Prefer a run restricted to the NEW codes** (used for laranja/limão/tangerina,
   v1.99.0, ~10 min, 4.3 M rows): the delta notices a code absent from Bronze and re-fetches the
   FULL window for every code it resolves (`pam_pipeline._delta_start_year`), so letting the Job
   resolve all 14 from the catalog re-appends the history of the 11 crops already present
   (~16.8 M rows, Bronze is append-only — see "Pruning superseded Bronze rows" below). Locally,
   with the prod env injected (read it from `gcloud run jobs describe embrapa-ingest-all`):
   `CATALOG_AUTHORITATIVE_INGESTION=false PAM_PRODUCT_CODES=<new codes> GCP_IMPERSONATION_SA=
   uv run embrapa ingest ibge-pam` — with the flag off the resolver returns exactly the env list.
   Check Bronze against the SIDRA API (sum of municipalities = the national value) before building.
4. Build prod (`dbt-build-prod`), then `embrapa doctor`.

### Widening the COMEX / COMTRADE scope for a product (v1.100.0)

1. **Read the real code history, never the current table.** The raw COMEX archive is UNFILTERED
   (every NCM, `raw/comex/comex_flows/{EXP,IMP}_<year>.parquet`, 1997–2026): scan `CO_NCM` by year
   to see which codes existed when, which were retired and which were split. The Siscomex API
   (`portalunico.siscomex.gov.br/classif/api/publico/nomenclatura/download/json`) serves only the
   CURRENT table and ignores a date parameter, so it names today's codes, not the old ones.
2. **Scope = explicit leaves** in `comex_ncm_codes` / `comtrade_cmd_codes`, never a heading that
   holds other products. A SPLIT (one retired code → several) has no successor: list every code in
   the same agrupamento instead of a `*_succession` row. Confirm the HS6 codes expand to themselves
   with `client.list_hs6_codes`.
3. **Descriptions are official text only** (MDIC `NCM.csv` / `NCM_SH.csv`; Siscomex for current
   codes). MDIC's tables KEEP retired codes (the four retired fruit codes got their official text
   from them on 2026-10-21); the Siscomex API does not. A retired code whose text truly cannot be
   had keeps the parent's wording plus "texto oficial pendente";
   `assert_trade_descriptions_are_official` (warn) lists them until
   `uv run python scripts/audit_nomenclature_seeds.py` can run again.
4. **Validate in dev without touching the prod raw objects.** `ingest comex --from-raw` STAMPS each
   prod raw object with the filter fingerprint it loaded. For a dev check, filter the raw with
   `client.filter_products` and load a throwaway dataset yourself (no `mark_bronze_loaded`), point
   `BQ_BRONZE_COMEX_DATASET` at it, build `silver_comex_flows gold_comex_flows serving_comex_*`, and
   compare Gold to the raw per (NCM, flow): weight and value must conserve exactly.
5. **Prod COMEX:** with MDIC unreachable (it was, 2026-10, until the files moved to
   `balanca.mdic.gov.br`), `ingest comex --from-raw` WITH THE FULL SCOPE (so the
   stamped fingerprint equals the final one and the next normal run skips). It re-appends the
   products already present (~3.6 M rows, 300 MB; Silver dedups) — cheaper than a second pass later.
6. **COMTRADE needs nothing extra**: it detects the widened scope (`_codes_added_since`) and
   re-fetches the settled years for the added codes on its next runs, over the daily API quota.
7. Register the codes in the Curadoria catalog under their agrupamento (banco `comex` / `comtrade`),
   then classify their industrialization level (a juice is processed; the fresh fruit is not).

**Adding a PAM fruit: IBGE's list is the guard, not a threshold.** SIDRA 5457 labels every
quantity "Toneladas"; the label is not evidence. IBGE's note (`https://sidra.ibge.gov.br/content/
documentos/pam/AlteracoesUnidadesMedidaFrutas.pdf`, linked from the seed) names **17** fruits
counted in *mil frutos* (*mil cachos*, banana) until 2000 and weighed from 2001: abacate, banana,
caqui, figo, goiaba, laranja, limão, maçã, mamão, manga, maracujá, marmelo, pêra, pêssego,
tangerina, melancia, melão — plus abacaxi and coco-da-baía, still counted today. **Since v1.102.0
`pam_fruit_unit_eras` carries all 17** (the 13 not yet in the catalog are inert until their
product is ingested) and `pam_count_unit_products` carries abacaxi and coco, so registering any
of them needs **no new seed row** — the conversion is live the day it lands, and
`tests/test_pam_counted_fruits.py` pins the list. Order for one of these: let a prod `dbt build`
load the seed (any build after v1.102.0 does), then register and ingest. No `--full-refresh` is
needed: Silver is rebuilt whole on every build, with the conversion applied.

**Before registering ANY product of an IBGE table (PAM, PEVS, PPM), run the check on its
national series** — it takes seconds and reads only SIDRA:

```bash
uv run embrapa discover ibge-series-check --table-id 5457 --codes 40124,40151
```

It exits 1 and says why for: a persistent level shift (the median of the 3 years from a year on
at ≥ 3× or ≤ 1/3 of the 3 before it), a unit with no row in `unit_family_conversions`, a `*` in
the name that `pam_count_unit_products` lacks, a category with a single year, a hole in the series,
a unit label that changes inside it. A fruit already in `pam_fruit_unit_eras` has its 2001 step
reported as explained, not as a finding. Without `--codes` it scans the whole table (the 193 series
of the five tables give 109 shifts, so the full scan is a map, not an alarm). **A shift is a prompt,
not proof**: a crop that really vanished (juta, rami) leaves a new stable level too — read IBGE's
notes for the table, then either add the unit change to the seeds BEFORE registering or accept it.
The same rule runs after ingestion as `assert_ibge_production_no_persistent_level_shift` (warn).

The cheaper check by year-over-year step is what `assert_pam_quantity_no_unit_cliff` does at build
time, as a warning, AFTER the data is in Gold — a symptom check with a blind spot: it would have
missed five of the 17 (abacate ×0.45, manga ×0.36, marmelo ×0.25, melão ×1.5, mamão ×0.88;
measured 2026-10-21, `docs/audits/unidades_e_deflacao_audit_2026-10-21.md`). The level check
catches marmelo; abacate, manga, melão and mamão stay inside both, which is why IBGE's list is the
guard for those. SIDRA also marks the two count-based crops
with an asterisk in the product NAME ("Abacaxi*", "Coco-da-baía*") while the unit label says
"Toneladas": an asterisk on a new PAM product is a unit warning, and
`assert_pam_asterisked_products_are_counts` fails the build if such a product is ingested without
a row in `pam_count_unit_products`.

## Backing up prod Gold from a local / dev machine

`embrapa backup-gold` snapshots the Gold tables to
`gs://<bucket>/backups/run=<ts>/`, plus the two things no build can recreate:
the authored `research_inputs` tables under `_curation/`, and the append-only
serving tables (`backup.HISTORY_TABLES`, today `serving_quality_history`) under
`_history/` (since v1.93.2). The `_SUCCESS` manifest lists all three groups, and
`embrapa doctor` fails `curation-backup` / `history-backup` when the newest snapshot
predates either coverage. Check which dataset a run copied with
`gcloud storage cat gs://<bucket>/backups/run=<ts>/_SUCCESS` (`"dataset": "gold"`
is prod). Two gotchas when running it **locally**
(outside the prod-targeted CI / Makefile path):

1. **It targets the DEV gold dataset by default** — a local `.env` resolves
   `BQ_GOLD_DATASET` to `dbt_dev_gold`, so a bare run snapshots dev, not prod.
   Override with `BQ_GOLD_DATASET=gold`.
2. **The impersonation SA can't write GCS** — the configured
   `GCP_IMPERSONATION_SA` (`sa-secret-reader-prod`) lacks object-write on the
   datalake bucket (403). Clear it so the client uses your own ADC.

Correct standalone local **prod** snapshot:

```bash
BQ_GOLD_DATASET=gold GCP_IMPERSONATION_SA= uv run embrapa backup-gold
```

The prod path `make dbt-build-prod-with-backup` sets the prod target itself, so
this override is only needed for a one-off local backup. `embrapa doctor` warns
when the latest snapshot is older than `BACKUP_STALENESS_DAYS` (default 14).

## Pruning superseded Bronze rows (IBGE PEVS extração / PAM) — done 2026-09-26

Bronze is append-only, and every full re-ingest (`reconcile`, `--full`, a retried
failure) appends another copy of the whole history. Silver reads ALL of it on every build
(its `>=` boundary re-includes every year — see the header of `silver_ibge_pevs.sql`) and
its dedupe `qualify` throws the copies away. So the copies cost scan on every build, not
storage: the table is 6.8 GB logical but 146 MB physical.

**Why it was done (measured 2026-09-25/26):**
- The project billed **2.63 TiB of queries in 30 days**, above BigQuery's free 1 TiB. (That morning's totals counted BigQuery script children twice, so they are ~3% high. The per-model figures below are right; see § BigQuery spend.)
- The prod build accounted for 1.72 TiB of it (61 builds).
- `silver_ibge_pam` + `silver_ibge_pevs` were 774 GiB of that (45%).
- Superseded rows were **88.4%** of `bronze_ibge.sidra_t289_raw` (34.4 M of 38.9 M; 24.1 M from the two failed `reconcile` runs of 2026-08/09) and **70.2%** of `bronze_pam.sidra_t5457_raw` (39.7 M of 56.6 M).

**The keep rule.** Per Silver natural key — `ano, municipio_codigo, <produto>_codigo, variavel_codigo, lower(trim(unidade_de_medida))` — a row stays if either:
- it is at the key's LATEST `ingestion_timestamp`; or
- the key was REVISED by IBGE (more than one distinct `valor`) and the row is the FIRST ingestion of its value.

Only identical re-fetches go. The revision history must stay in Bronze because **the GCS raw zone does not keep it**:
- raw files are named by product/year window and overwritten by each fetch;
- the bucket deletes noncurrent object versions after 30 days.

So for anything older than a month, Bronze is the only record of what IBGE served on a given date. In PEVS, 89 keys (1,045 rows) had been revised between 2026-05-17 and 2026-09-25; in PAM, none.

**How it was proven before anything was deleted (read-only).** On each table, one query compared the full table with the kept subset:
- the row Silver picks per key: identical, fingerprint and count;
- the row `reconcile-check` picks per its coarser key: identical;
- the key count and the `(key, valor)` pair count: all preserved;
- ties at the latest ingestion: 0.

**Backup and results.**
- Backup: both tables were exported whole to `gs://embrapa-dashboard-commodities-datalake/backups/bronze-pre-poda-20260926T031526Z/`, then read back through an external table. Row count and `BIT_XOR(FARM_FINGERPRINT(TO_JSON_STRING(row)))` matched the originals. Kept 365 days by the `backups/` lifecycle rule. `doctor` ignores it, since it only lists `run=` prefixes.
- Deleted: 34,423,951 rows (PEVS) and 39,747,635 (PAM), exactly the counts the proof predicted.
- Remaining: 4,504,169 rows (the 4,504,080 keys + the 89 revisions' earlier values) and 16,855,890 rows. Keys and value pairs unchanged.
- The two DELETEs billed 14.8 GB.

The DELETE (PEVS shown). For PAM, swap the table for `bronze_pam.sidra_t5457_raw` and the product column for `produto_das_lavouras_temporarias_e_permanentes_codigo`. No key column is NULL in either table, so plain equality identifies each `(key, ingestion_timestamp, valor)`, and a row's fate depends only on that triple.

```sql
DELETE FROM `embrapa-dashboard-commodities.bronze_ibge.sidra_t289_raw` AS t
WHERE EXISTS (
  SELECT 1
  FROM (
    SELECT ano, municipio_codigo, tipo_de_produto_extrativo_codigo AS produto, variavel_codigo,
      LOWER(TRIM(unidade_de_medida)) AS unidade, valor, ingestion_timestamp,
      MAX(ingestion_timestamp) OVER (PARTITION BY ano, municipio_codigo, tipo_de_produto_extrativo_codigo, variavel_codigo, LOWER(TRIM(unidade_de_medida))) AS ts_max,
      MIN(ingestion_timestamp) OVER (PARTITION BY ano, municipio_codigo, tipo_de_produto_extrativo_codigo, variavel_codigo, LOWER(TRIM(unidade_de_medida)), valor) AS ts_valor,
      COUNT(DISTINCT valor) OVER (PARTITION BY ano, municipio_codigo, tipo_de_produto_extrativo_codigo, variavel_codigo, LOWER(TRIM(unidade_de_medida))) AS n_valores
    FROM `embrapa-dashboard-commodities.bronze_ibge.sidra_t289_raw`
  ) AS s
  WHERE NOT (s.ingestion_timestamp = s.ts_max OR (s.n_valores > 1 AND s.ingestion_timestamp = s.ts_valor))
    AND s.ano = t.ano AND s.municipio_codigo = t.municipio_codigo
    AND s.produto = t.tipo_de_produto_extrativo_codigo AND s.variavel_codigo = t.variavel_codigo
    AND s.unidade = LOWER(TRIM(t.unidade_de_medida))
    AND s.ingestion_timestamp = t.ingestion_timestamp AND s.valor = t.valor
)
```

**Doing it again.**
- Copies re-accumulate with every full re-ingest, and the weekly delta adds a small overlap.
- Re-measure the superseded share first (`COUNTIF(rn = 1)` over the same key, ordered by `ingestion_timestamp DESC`). Prune only when the scan matters, and in the same order: read-only proof → verified backup → DELETE → count check.
- Don't run it while an ingestion loads the table: PEVS runs Monday 05:00 BRT, PAM runs the 2nd at 04:00.
- The `bq` CLI crashes on a DML `--dry_run` (a recursion error in its output formatting). Dry-run DML through the Python client (`QueryJobConfig(dry_run=True)`) instead.

**Restoring, if it is ever needed.**
- Within 48 h, time travel works: these datasets keep 48 h, not the default 7 days. Copy from the table as it was before the DELETE, e.g. `bq cp 'bronze_ibge.sidra_t289_raw@<epoch_ms_before>' bronze_ibge.sidra_t289_raw_restore`.
- After 48 h, load the Parquet backup into a NEW table.
- Either way, check count + fingerprint against the numbers above before swapping anything.

## Billing disabled

**What `doctor` shows.** `Billing enabled ✗ BILLING DISABLED on <project>` (key `billing`, since v1.108.74). The check lists one Cloud Scheduler job, a free read-only call to an API that requires billing. It turns red only when the refusal carries the reason `BILLING_DISABLED`. A 403 with any other reason means the identity lacks the role, so the row says `skipped:` instead.

**It only sees what a run sees.** Until v1.108.81 no workflow or Job called `embrapa doctor`: the ingestion Job runs `embrapa ingest`, and the prod build runs `embrapa mark-orphans`. So the check reported an outage the next time someone ran `doctor`, never on its own, and every other `doctor` warning had the same limit: the Gold backup threshold is 14 days, and the snapshot of 2026-11-18 had reached 33 days when `doctor` ran on 2026-12-21. Since v1.108.81, `.github/workflows/doctor-weekly.yml` runs it every Monday, but only once its read-only identity exists, which is still pending (§ [Weekly doctor](#weekly-doctor--githubworkflowsdoctor-weeklyyml)). Even then, weekly would not have caught this outage: it started on a Saturday evening and ended on Sunday night.

**Why there is a check: the one outage so far went unnoticed.** Billing went off between 20:05 and 20:25Z on 2026-12-19 and was found back on at 22:10Z on 2026-12-20. What each part of the project did meanwhile:
- **BigQuery fell back to *sandbox mode*, and reads kept answering:** a 10 MiB query returned its row mid-outage. So every `doctor` check that reads Gold would have stayed green, and the panel stayed up.
- **Writes did not.** The CI's dbt unit tests failed: 32 jobs refused with `billingNotEnabled` between 20:25 and 20:29Z, reading *"Billing has not been enabled for this project … while in sandbox mode"*. That is how the outage was found, by chance.
- **The 2026-12-20 08:00Z ingestion never started.** It failed with `ContainerPermissionDenied`, "Cloud Run Service Agent must have permission to read the image". That reads like an IAM fault and was not one: the image existed, and the agent held the role it holds today. An execution that never starts has no completion time and lists like one still running; its verdict is in `status.conditions` (`Completed`, `False`, with the reason).
- **Cloud Asset Inventory still showed `billingEnabled: true`**, a delayed snapshot. A live call shows the real state, which is why the check makes one.

**What to do.**
1. **Re-enable billing** in the Cloud console (Billing → link the project to an open billing account). It takes a billing administrator; no CI identity can do it. Re-run `embrapa doctor` until the row is green.
2. **Check that no expiration reached production.** Sandbox mode requires dataset expirations below 60 days. After the 2026-12-19 outage none had reached production: the 11 production datasets had no default expiration, and none of their 74 tables had one (re-measured 2026-12-21: the same 74, none). Only the four development datasets carry their usual 7 days. The datasets are in `us-central1`, so query `region-us-central1`; `region-us` answers empty without an error:
   ```sql
   SELECT schema_name, option_name, option_value
   FROM `embrapa-dashboard-commodities`.`region-us-central1`.INFORMATION_SCHEMA.SCHEMATA_OPTIONS
   WHERE option_name LIKE '%expiration%'
   ORDER BY schema_name, option_name
   ```
   For the tables, list each production dataset with `bq ls --format=json --max_results=10000 embrapa-dashboard-commodities:<dataset>` and look for `expirationTime`; the listing is free. The region-wide `INFORMATION_SCHEMA.TABLE_OPTIONS` refuses an identity without `bigquery.routines.list` on every dataset.
3. **Re-run what failed in the window:**
   - a CI job: `gh run rerun <run-id> --failed`;
   - an ingestion execution that never started: usually nothing, because the next scheduled run is delta and covers the missed days (BCB rewinds the whole year, and weekends have no PTAX). Start the Job by hand only if a source must catch up before its next trigger;
   - a dbt build that ran in the window: its table writes are jobs like the 32 CI ones that failed, so dispatch it again with `gh workflow run dbt-build-prod.yml --ref main`.

## Weekly doctor — `.github/workflows/doctor-weekly.yml`

**Its identity was created on 2026-12-22.** The workflow (v1.108.81) runs `embrapa doctor` against production every Monday at 12:37 UTC, and on demand with `gh workflow run doctor-weekly.yml --ref main`. It authenticates as `sa-doctor-ci`, a read-only service account whose roles and commands are in [`iam_setup.md`](iam_setup.md#sa-doctor-ci). Without the repository variable `GCP_DOCTOR_SERVICE_ACCOUNT`, each run prints the notice *Weekly doctor skipped* and ends green without running the doctor.

**Why Monday 12:37 UTC.**
- It comes after the weekly ingestion (`embrapa-ingest-all-weekly`, 05:00 America/Sao_Paulo = 08:00 UTC; on 2026-12-21 it ran 08:01–08:05 UTC), so the heartbeat check reads this week's run.
- It is off the hour, because GitHub's documentation names the start of every hour as the load peak that delays scheduled runs and can drop them.
- A scheduled run starts late, never early: the reconcile reminder, due at 12:00 UTC, started 6h18, 5h49 and 22h33 late from 2026-10 to 2026-12.

**The issue: one at a time, titled "🩺 Weekly doctor: checks failing in production" and assigned to the repository owner.**
- A run opens it when the doctor's second try did not exit 0 (a ✗ row, or a crash before its table), or when an earlier step failed, such as the install or the authentication. A broken identity must not go quiet.
- While it is open, each failing run rewrites its body with the failing rows, whole, and adds a comment naming the run.
- The first run in which the doctor exits 0, on either try, closes it, with a comment.
- Warnings never open it and never keep it open. A ✓ row carrying ⚠ is the doctor saying "look", not "broken". Every run's summary lists the rows marked ⚠ and carries the whole report, so read the summary, not only the issue. Some advisories carry no ⚠ and show only in the whole report: an orphan left unmarked, a cataloged produto with no Gold rows, a catalog that drifted from the defaults, a missing Bronze table or mart.
- A run cancelled by hand changes nothing. A failing scheduled run is also red, and GitHub notifies the user who last changed its cron line.

The verdict is the doctor's exit code, never a reading of its table. The table is parsed only to quote the failing rows (`scripts/doctor_weekly_report.py`).

**A doctor that does not exit 0 gets one second try, 5 minutes later, and only the second decides** (v1.108.86, `SECOND_TRY_AFTER_S` in the doctor step).
- **Why.** The first run on a runner (2026-12-22, run `51065499537`) failed on one row: the ECB's data endpoint did not answer either of the doctor's own two attempts, 2 seconds apart. Re-running the job 3 minutes later passed. Without that re-run the issue would have stayed open until the next Monday.
- **It follows any failure**, not only a source row. A broken grant, billing off or a stale backup fail the second try too, and are reported 5 minutes later. Telling the rows apart would tie the workflow to the doctor's check names.
- **The first try is kept and reported,** from files the step writes before the pause, so a second try cut by the step's 20-minute timeout does not erase it: the run then says that the second try did not finish. The summary names the first try's failing rows and carries its whole report. The issue says there were two tries, a comment on an open issue says *on both tries*, and the closing comment names what failed in the first. The first try's whole report stays out of the issue, whose body GitHub caps at 65,536 characters.
- **A pass on the second try is green and closes an open issue,** and it leaves the warning annotation *Weekly doctor passed on its second try* on the run. A source that needs the second try every week shows there.
- **Time.** Measured on the runner: 65 s for the try that failed, 38 s for the one that passed. A network that answers nothing costs a try about 242 s in the source probes (at most 11 requests, each timing out at 10 s, pausing 2 s and timing out again), and two of them plus the pause fit the step's 20 minutes (`tests/test_doctor_weekly_workflow.py` holds that sum, from the doctor's own timeout and pause).

**What it still does not catch.**
- **Anything that starts and ends between two Mondays.** It would not have seen the 2026-12-19/20 billing outage (§ [Billing disabled](#billing-disabled)), which ran from Saturday evening to Sunday night.
- **The prod Job's environment.** The runner has no `.env`, so the configuration checks prove `config.py`'s defaults, not what `deploy/ingestion/deploy.sh` put on the Job.
- **A quiet repository.** GitHub disables the scheduled workflows of a public repository after 60 days without activity, and this one would stop with them.

**Each check on the runner.** Measured on 2026-12-22: the eight configuration checks pass with no `.env` and only `GCP_PROJECT_ID` and `BQ_LOCATION` set. The first run on a runner, the same day, gave every row what this table expects, apart from one source that did not answer (*The first run*, below). Every check that queries BigQuery also needs `roles/bigquery.jobUser`, granted once on the project.

| Check (key) | Needs on the runner | Expected |
|---|---|---|
| `.env parsed` (`env`) | `GCP_PROJECT_ID`, which the workflow sets | ✓, on `config.py`'s defaults |
| `pinned-end-years`, `inflation-codes`, `currency-codes`, `foreign-inflation-codes`, `pam-variable-codes`, `ibge-variable-codes`, `silvicultura-variable-codes` | nothing: they read the settings | ✓, on the defaults |
| `ADC credentials` (`adc`) | the credentials the auth step writes | ✓ |
| `Billing enabled` (`billing`) | `roles/cloudscheduler.viewer` | ✓; `skipped:` without the role; ✗ only on `BILLING_DISABLED` |
| `BigQuery reachable` (`bq`) | `roles/bigquery.jobUser` | ✓; ✗ without it |
| `GCS bucket` (`gcs`) | `roles/storage.objectViewer` on the bucket | ✓; ✗ without it |
| `ibge`, `silvicultura`, `pam`, `ppm` | `servicodados.ibge.gov.br` | ✓, seen on 2026-12-22 |
| `bcb` | `api.bcb.gov.br` | ✓, seen on 2026-12-22 |
| `Foreign inflation reachable` (`foreign-inflation`) | `api.bls.gov`, keyless, and `data-api.ecb.europa.eu` | ✓, usually with ⚠: the keyless BLS endpoint ignores the requested years. ✗ if the runner's IP has used up BLS's keyless quota of 25 requests a day, which every caller on that IP shares (not yet seen), or when the ECB's data endpoint does not answer (seen on 2026-12-22, below) |
| `comex` | `balanca.mdic.gov.br` | ✓, seen on 2026-12-22 |
| `COMTRADE reachable` (`comtrade`) | `comtradeapi.un.org` | ✓ with ⚠: `COMTRADE_API_KEY` unset |
| `Bronze tables` (`bronze`) | `roles/bigquery.metadataViewer` on the 7 `bronze_*` datasets | ✓, naming any missing table; ✗ without the grant, including on a new Bronze dataset |
| `Serving marts` (`serving`) | `roles/bigquery.dataViewer` on `serving` and `gold` | ✓, naming any missing mart, with ⚠ on an empty one; ✗ without the grant |
| `quality-drift` | `dataViewer` on `serving` | ✓, with ⚠ on a drift |
| `BigQuery spend (30 days)` (`bq-spend`) | `bigquery.jobs.listAll`, deliberately not granted | `skipped:` (§ [BigQuery spend](#bigquery-spend--embrapa-doctor--bq-spend)) |
| `catalog-parity` | `dataViewer` on `research_inputs` | ✓ always. It compares the catalog with `config.py`'s defaults, so a `DRIFT` here is not the prod Job's |
| `curation-backup`, `history-backup` | `objectViewer` on the bucket | ✓; ✗ when the newest sealed snapshot lacks `research_inputs` or the history tables |
| `Gold backup freshness` (`backup`) | `objectViewer` on the bucket | ✓; ⚠ past 14 days; ✗ with no snapshot, or without the grant |
| `curation-integrity` | `dataViewer` on `research_inputs`, and the `webapi` extra the workflow installs | ✓; ✗ on a dangling agrupamento or an off-scale level |
| `shared-code` | `dataViewer` on `gold` | ✓; ✗ on a code in both tables of a banco |
| `orphans`, `catalog-arrival` | `dataViewer` on `research_inputs` and `gold` | ✓ always. The detail says when there is something to do, without ⚠ |
| `source-freshness` | `dataViewer` on `gold` (the `gold_source_metadata` view) | ✓, with ⚠ on a lagging source |
| `heartbeat` | `dataViewer` on `research_inputs` | ✓, with ⚠ on a missed run |

**Reading the first run.**
- Five checks turn red, not `skipped:`, when a grant is missing: `bq`, `gcs`, `bronze`, `serving` and `backup`.
- `Catalog↔env product codes` reads any error as an empty catalog. If it says `vazio→.env` for every banco, the identity cannot read `research_inputs`.
- Every other check that reads BigQuery or the bucket says `skipped:` without its grant (§ [Um ✓ verde do `doctor` que diz `skipped:`](#um--verde-do-doctor-que-diz-skipped--leia-com-atenção)).

**The first run, 2026-12-22** (dispatched by hand after the merge, run `51065499537`).
- Every row matched the table above but one: 33 ✓, `bq-spend` among them as `skipped:`, and `Foreign inflation reachable` ✗. The BLS half answered. The ECB's data endpoint did not answer within 10 seconds, on the first attempt or on the retry, and the run opened the issue (#692).
- Re-running the failed job three minutes later gave 34 ✓ and closed the issue with a comment, as designed.
- The fault was the ECB's, not the runner's. Its metadata endpoint answered throughout, and the same data query, sent from outside GitHub at 13:19 UTC, got a 504 after 11 seconds.
- **The workflow now makes that re-run itself** (v1.108.86, the second try above): a doctor that does not exit 0 runs once more 5 minutes later, and only the second try's exit code decides. When the only ✗ is on a source's `reachable` row and it failed both tries, one re-run of the failed job, `gh run rerun <id> --failed`, is still worth it before the row is investigated: an outage can last past the second try, and otherwise an issue opened on a Monday stays open until the next Monday's run.

## BigQuery spend — `embrapa doctor` § `bq-spend`

**What the check does.** `doctor` sums the bytes the project's queries billed in the last 30 days and names the top three principals. It warns at 80% of the free 1 TiB/month and says by how much the total exceeds it. It never fails: spend is a budget question, not a broken pipeline.

**What the number is, and is not:**
- **The free tier is per BILLING ACCOUNT.** Another project on the same account shares it, so the real headroom can be smaller than the check shows.
- **The view is regional.** It covers only jobs that ran in `BQ_LOCATION`.
- **It needs `bigquery.jobs.listAll`.** An identity without that permission gets `skipped:`, not a number.
- **It costs ~20 MB per doctor run**, the minimum for that view.

**Why it exists.** A code comment said the project sat at ~15% of the free tier, measured 2026-08-28. A month later it was at 2.63 TiB, and it was found by chance.

**Measuring it yourself — count each job ONCE.** dbt's incremental models run as BigQuery scripts, and a script's parent job bills the sum of its children, which are listed too. Summing every row counts those bytes twice: 3% of the total on 2026-09-26, and parent equalled children to the byte across 425 scripts. Sum TOP-LEVEL jobs only (`parent_job_id IS NULL`). The parent is also the row that carries the dbt node id, so the same filter gives a correct per-model breakdown:

```sql
SELECT REGEXP_EXTRACT(query, r'"node_id": "([^"]+)"') AS node,
       COUNT(*) AS jobs, ROUND(SUM(total_bytes_billed) / POW(1024, 3), 2) AS gib
FROM `embrapa-dashboard-commodities`.`region-us-central1`.INFORMATION_SCHEMA.JOBS_BY_PROJECT
WHERE creation_time > TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 30 DAY)
  AND job_type = 'QUERY' AND state = 'DONE' AND parent_job_id IS NULL
  AND REGEXP_CONTAINS(user_email, r'^sa-dbt-build-ci@')
GROUP BY node ORDER BY gib DESC
```

**Baseline, 2026-09-26 (30 days, counted once): 2.63 TiB.**

| Principal | Billed | Share |
|---|---|---|
| Prod build (`sa-dbt-build-ci`) | 1.65 TiB | 63% |
| Local development and audits (`igorlopesC`) | 0.68 TiB | 26% |
| The panel (`sa-web-dashboard-prod`) | 0.10 TiB | 4% |

The earlier figures in § Pruning superseded Bronze rows (2.63 TiB / 1.72 TiB, measured that morning) counted script children twice, so they are ~3% high. The per-model numbers there were counted by node and are right.

**Two levers pulled that day:**
1. **Bronze pruning** (§ above). The build right after read 18.0 GiB against ~28 GiB before (−36%); `silver_ibge_pevs` fell 5.96 → 0.77 GiB and `silver_ibge_pam` 6.99 → 2.12 GiB. Both sides of that comparison include the script children, so the ratio holds.
2. **Skipping a push-triggered build that changes nothing** (v1.97.0, `scripts/dbt_build_fingerprint.py`). In the backtest, 12 of 46 push builds would have been skipped.

**The build after both: 17.46 GiB, counted once.** Where it goes now:
- `silver_ibge_pam` 2.12 GiB;
- `silver_comtrade_flows` 2.02;
- `gold_pam_production` 1.32;
- `silver_ibge_ppm` 0.86;
- `silver_ibge_pevs` 0.77;
- the PAM uniqueness test 0.71;
- `serving_comtrade_annual` 0.66.

**Baseline, 2026-12-22 (30 days, counted once): 0.647 TiB, 65% of the free 1 TiB/month.**

| Principal | Billed | Share |
|---|---|---|
| Prod build (`sa-dbt-build-ci`) | 433.6 GiB | 65% |
| Local development and audits (user accounts) | 168.6 GiB | 25% |
| `sa-secret-reader-prod` (the identity `dbt/profiles.yml.example` impersonates) | 35.3 GiB | 5% |
| The panel (`sa-web-dashboard-prod`) | 22.9 GiB | 3% |
| Ingestion (`sa-data-pipeline-prod`) | 1.9 GiB | 0.3% |

**The five incremental Silvers became tables (v1.108.80).** On the prod builds of
2026-12-21/22 each incremental build read the whole Bronze — the year filter was a join,
which BigQuery cannot prune on — and then merged the partitions in a second job: 8.30 GiB
per build for the five, against 7.64 GiB for the full rebuild of the same day. The `>=`
boundary of v1.33.22, listed here as the biggest lever until then, was never the cost: that
day it re-ran 2 of PEVS' 40 years and 2 of PAM's 52, and each scan was still the whole
table. `silver_ibge_pam`, `silver_ibge_pevs` and `silver_ibge_ppm` billed 116.0 GiB over the
30 days, about 18% of the project.

**Levers not pulled yet**, in the order the numbers suggest:
- **Reading only the newest Bronze.** Each Silver build reads its whole Bronze (per build:
  PAM 2.51 GiB, COMTRADE 2.72, PEVS 1.31, PPM 0.83). What would cut it: an incremental
  model that reads only the newest ingestion partitions — a CONSTANT `ingestion_timestamp`
  filter, which the DAY partitioning prunes — and merges them by natural key, keeping the
  newer row. It must reproduce the full dedup exactly (ties, the unit normalization in the
  key), keep the constant out of the compiled SQL the build fingerprint hashes (or every
  push builds), and it brings back the seed trap v1.108.80 retired. Worth that risk only
  near the free tier: the trigger is `doctor`'s `bq-spend` warning at 80%.
- local development, which is the second-largest consumer. Two cheap habits:
  - **Build only the touched models in dev, deferring the rest to prod:** `dbt parse --target prod --target-path <dir>` writes the prod manifest without querying anything; then `dbt build --target dev --select <models> --defer --favor-state --state <dir>` reads unselected upstream from prod instead of rebuilding it. The full dev build in `docs/testing.md` is for dbt upgrades, where every model must be compared.
  - **Run `--dry_run` before any large ad-hoc query.**

## Artifact Registry spend — image cleanup and vulnerability scanning

**Why this section exists.** On 2026-12-22 the maintainer reported a bill of about R$ 200 a month, and almost all of it came from Artifact Registry, where the panel's and the Job's images live. The repository said otherwise: [`cost_safety.md`](cost_safety.md) promised under R$ 5 a month and no fixed cost. The Cloud Billing API is disabled on the project, so the bill itself was not read. The table below is usage measured that day, times the list prices: US$ 0.26 per image scanned, and US$ 0.10 per GiB-month stored past the free 0.5 GiB.

**Where the images come from.**
- `webapi-deploy.yml` and `ingestion-job-deploy.yml` each push one image per merge to `main` that touches their paths. Both path lists include `pyproject.toml` and `uv.lock`, which every version bump changes, so every merge pushes two images, tests-only and docs-only ones included.
- A real `v*` tag pushes a third: `release.yml` builds the panel's image again instead of retagging it.

**What they cost, by month** (US$; storage at that month's average size, estimated from each image's size):

| Month | New images | Scanning | Storage |
|---|---|---|---|
| 2026-08 | 283 | 73.58 | 3.64 |
| 2026-09 | 266 | 69.16 | 8.57 |
| 2026-10 | 32 | 8.32 | 11.46 |
| 2026-11 | 132 | 34.32 | 13.30 |
| 2026-12 (1–22) | 170 | 44.20 | 16.72 |

The rest of the project stayed near US$ 1 a month: BigQuery queries inside the free 1 TiB since 2026-10 (§ [BigQuery spend](#bigquery-spend--embrapa-doctor--bq-spend)), ~21 GiB of BigQuery storage, ~21 GiB in the bucket, the Cloud Run service at zero instances when idle, the Job at about 1.3 hours of runs in 30 days, and 2.7 GiB of logs against 50 GiB free.

**Why both charges grew.**
- **Scanning was on by inheritance.** With the Container Scanning API enabled, each repository scanned every new image (`vulnerabilityScanningConfig`: `INHERITED`, `SCANNING_ACTIVE`). Nothing read the results: the project has no Pub/Sub subscription, and no workflow queries them.
- **No image was ever deleted.** The only delete rule, `delete-untagged-older-than-7-days`, matched untagged images, and every image the workflows push carries a tag (the commit SHA or the version). On 2026-12-22 the two repositories held 959 images, all tagged, ~201 GB (gcloud's *Repository Size*: 123.8 GB in `embrapa-services`, 77.1 GB in `embrapa-jobs`).

**What changed on 2026-12-22 and 2026-12-23**, with the maintainer's approval:
1. **Automatic vulnerability scanning is off on both repositories** (`SCANNING_DISABLED`):
   ```bash
   gcloud artifacts repositories update <repo> --project=embrapa-dashboard-commodities \
     --location=us-central1 --disable-vulnerability-scanning
   ```
   What is lost is the scan of the operating-system packages inside each built image, and nothing else watches them. Dependabot proposes updates to the Python and npm dependencies, but its docker updaters have nothing to propose for the base images: the Dockerfiles name them by floating tag (`python:3.12-slim`, `node:24-slim`), the only newer tags of that form are Python minors and Node majors, and `.github/dependabot.yml` ignores both (the updaters' only PRs, #158–#160 on 2026-06-23, were closed). Those packages get their fixes only because every merge rebuilds both images from the current tag. To scan one image on demand, enable `ondemandscanning.googleapis.com` (it is off) and run `gcloud artifacts docker images scan <image> --remote`, also US$ 0.26 a scan. `--allow-vulnerability-scanning` in the command above turns automatic scanning back on, and every pushed image is billed again.

   The last scan, of the `70da1f5` images on 2026-12-22, listed 104 vulnerabilities in the Job image and 105 in the panel image. None of those in operating-system packages had a fix. The six that did were all in pip 25.0.1, which the python base image installs and nothing in either image runs, found in two places: the installed copy and the wheel `ensurepip` keeps to reinstall it. Dependabot never sees that pip, because it is not in `uv.lock`. Since v1.108.97 the runtime stage of both Dockerfiles deletes both copies, and since v1.108.99 the build fails if any copy is left, which nothing else would notice with scanning off (`tests/test_runtime_images_without_pip.py`).
2. **A cleanup rule that deletes tagged images too.** Since 2026-12-23 each repository keeps only the 20 newest images of each package. The rule on both repositories is [`deploy/artifact_registry_cleanup_policy.json`](../deploy/artifact_registry_cleanup_policy.json), and both `deploy.sh` scripts give it, with scanning off, to a repository they have to create (`tests/test_artifact_registry_settings.py`):
   ```json
   [
     {"name": "delete-any-version", "action": {"type": "Delete"},
      "condition": {"tagState": "any"}},
     {"name": "keep-last-20-versions", "action": {"type": "Keep"},
      "mostRecentVersions": {"keepCount": 20}}
   ]
   ```
   ```bash
   gcloud artifacts repositories set-cleanup-policies <repo> --project=embrapa-dashboard-commodities \
     --location=us-central1 --policy=deploy/artifact_registry_cleanup_policy.json --no-dry-run
   ```
   - **The command replaces the repository's whole set of rules**, which Google's page does not say: on 2026-12-22 the old `delete-untagged-older-than-7-days` disappeared. A keep rule beats a delete rule. `keepCount` counts per package. The images are in one package per repository (`embrapa-dashboard`, `embrapa-ingest-all`); `embrapa-jobs` also holds an empty package, `iam-smoke` (created 2026-09-24, no versions, and nothing in this repository pushes to it). A background job applies the rules within about a day.
   - **What it keeps:** the 20 newest images of each package, whatever their age or tags. The images the panel and the Job run, and the previous image of each, which the deploy summaries' *Roll back with* command needs, are among them. No rule protects the image tagged `latest` (the newest real release, which `release.yml` moves) anymore: it goes once 20 newer panel images exist.
   - **Why a fixed count.** The first rule (2026-12-22) kept every image of the last 7 days plus the 10 newest of each package. On 2026-12-23 it deleted 860 of those 959 images (522 + 338) and kept 99; with the 5 pushed after the count, 104 were left. But a week of merges takes it far past that: replayed over the push history it reached 218 images (2026-08-31 to 2026-09-02). The maintainer then asked for a ceiling of 20 per package. Artifact Registry cannot keep "7 days, but at most 20": a keep rule cannot mix an age condition with a count ("You can't use conditions and most recent versions in the same keep policy"), and a delete rule has no count condition. So a ceiling can only be "keep the N newest", which is also a floor. The rules run about once a day, so on a day with many merges a repository holds more than 20 images until the next pass.
   - **Replayed over the 964 images pushed from 2026-06 to 2026-12-23**, one day at a time, with each push uploading ~250 MB of its own layers and reusing a ~44 MB python base:
     - Counted once a day, the 20-newest rule averages 7.7 GiB (US$ 0.77 a month) and never passes 40 images or 9.5 GiB (US$ 0.95 a month). Both prices are before the free 0.5 GiB: US$ 0.72 and US$ 0.90 after it.
     - The 7-day rule it replaced averaged 8.6 GiB and peaked at 35.8 GiB.
     - The 20th newest panel image was less than a day old on 10 of 180 days. Its median age was 8.7 days.
   - **Measured before it ran** (2026-12-23, 16:30 UTC): it deletes 44 of the 64 panel images and 20 of the 40 Job images, all pushed between 2026-12-19 and 2026-12-22.
   - **Deleting an image does not free its storage at once.** Google's page says so: "Deleting images doesn't immediately delete the referenced layers. Unreferenced layers are deleted daily." On 2026-12-23 the 860 images were already gone by 13:24 UTC. Yet *Repository Size* read 202.2 GB at 16:00 UTC, exactly the sum of the files `gcloud artifacts files list` shows: 4,543 layers, most of them left by deleted images, and 104 manifests. The sweep started between 16:00 and 16:30 UTC and was done by 16:42 UTC: 26.2 GB, the layers of the 104 images left (595 files). Read the size a day after a deletion.
   - **A dry run shows nothing by default.** Its results go only to Artifact Registry's Data Access audit logs (*data write*), which must be enabled first. To preview without them, list the images with `gcloud artifacts docker images list <repository path> --include-tags --format=json` and apply the rules by hand.

**Going back further than that.**
- An image outside the kept set is gone, even when a GitHub Release names it. Releases up to v1.108.97 call it *Deployable image (no rebuild)*; since v1.108.99 the body says how long the image is kept and how to rebuild it.
- To run an older version again, rebuild it from its tag. For the panel, `gh workflow run release.yml --ref vX.Y.Z -f version=vX.Y.Z` builds that tag's code and pushes `embrapa-dashboard:vX.Y.Z`, without moving `latest` or creating a Release. Then point the service at it with `gcloud run services update embrapa-dashboard --region us-central1 --image <that image>`. For the Job, `gh workflow run ingestion-job-deploy.yml --ref vX.Y.Z` builds and deploys in one step. Neither has been run from an old tag yet.
- A rebuild is not the old image byte for byte: the Dockerfiles name `python:3.12-slim` and `node:24-slim` by tag, so the base layers are the current ones.

**What to expect now.** Artifact Registry should cost under US$ 1 a month: at most 20 images per package after each daily pass, ~250 MB each, at about US$ 0.10 per GiB a month, with no scanning charge.

**Levers not pulled.** `release.yml` could retag the image the deploy workflow already built for the tagged commit, and a merge that changes only tests or docs could skip both deploys. With scanning off and a fixed count, an extra image costs nothing more: it only pushes an older one out sooner, so neither change pays for itself now.

**Checking it.**
- The rules, the scanning state and the size: `gcloud artifacts repositories describe <repo> --project=embrapa-dashboard-commodities --location=us-central1`. The size is its *Repository Size* line.
- The bill: Cloud console → Billing → Reports, grouped by SKU. With the Cloud Billing API disabled on the project, `gcloud billing` cannot read it.

## Destructive-command safety hooks

[`scripts/claude-hooks/block-dangerous-commands.js`](../scripts/claude-hooks/block-dangerous-commands.js)
is a `PreToolUse` hook (registered in `.claude/settings.json`) that blocks
destructive command patterns before execution, at `SAFETY_LEVEL = 'high'`.
Relevant gated patterns:

- `bq rm` and `bq query … DROP {TABLE,DATASET,SCHEMA}` — BigQuery deletion
- `gcloud run services delete` — Cloud Run service deletion
- `gcloud storage rm … gs://…` / `gsutil rm` — GCS bucket/object deletion
- `gcloud projects delete`, force-push to `main`/`master`/`prod`, `rm -rf ~`,
  `dd` to a disk device, etc.

Implication: **deleting BigQuery datasets, Cloud Run services, or GCS objects is
blocked for assistants/automation in this repo and must be run manually** in your
own shell. Not gated: `gcloud run revisions delete` (only `services delete` is) —
and note it takes one revision per invocation, not a list. To lift the hook,
remove its entry from `.claude/settings.json` and restart the session.
