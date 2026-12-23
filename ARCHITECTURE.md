# Architecture — Embrapa Agricultural, Livestock & Forestry Dashboard

> "Under the hood" technical document: folder structure, stack decisions, data flow, and diagrams.

> 📊 **Historical and scientific analysis tool** (Embrapa researchers) — it is not a business-metrics or real-time product; data is processed in batch. Gold is consumed through **two parallel, first-class paths**: (1) **Looker Studio** directly on the Gold table, available now; (2) the **dedicated React SPA + Flask REST API (`webapi`) + Plotly.js dashboard, live on Cloud Run behind IAP** — built in the 2026-06 Dash→React migration, which replaced the previous Dash UI entirely (removed on 2026-05-29; don't look for `dashboard/`). The backend described below is independent of the visualization and already feeds both.

---

## Pipeline Overview

The project implements a **Medallion architecture** (Bronze → Silver → Gold) for historical analysis of Brazilian extractive vegetable production (IBGE PEVS) — alongside crop (PAM) and livestock (PPM) production and foreign trade (MDIC COMEX, UN Comtrade) — enriched with FX rates (USD, EUR) and inflation indices — IPCA, IGP-M and IGP-DI from Brazil's Central Bank, plus US CPI-U (BLS) and euro-area HICP (ECB), so a value in dollars or euros can be deflated by the prices of its own economy instead of Brazil's.

```
 ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌──────────────┐
 │ IBGE SIDRA │ │ IBGE SIDRA │ │  BCB SGS   │ │  BCB SGS   │ │ MDIC COMEX │ │ UN Comtrade  │
 │  (PEVS)    │ │ (PAM·PPM)  │ │(Inflation) │ │    (FX)    │ │ (bulk CSV) │ │ (API keyed)  │
 └─────┬──────┘ └─────┬──────┘ └─────┬──────┘ └─────┬──────┘ └─────┬──────┘ └──────┬───────┘
       │              │              │              │              │               │
       └──────┬───────┴──────────────┴──────────────┴──────────────┴───────────────┘
              ▼
 ┌─────────────────────────────────────────────────────┐
 │  Python  (src/embrapa_dashboard) — two-phase      │
 │  Phase 1  extract → raw/ (verbatim Parquet on GCS)  │
 │  Phase 2  raw/ → filter/shape → BigQuery Bronze     │
 └───────────────────────┬─────────────────────────────┘
                         ▼
 ┌─────────────────────────────────────────────────────┐
 │  dbt-bigquery  (dbt/)                               │
 │  Silver:  typing, dedup, IPCA chain index           │
 │  Gold:    denormalization, FX, real deflation       │
 │  core:    dim_date, dim_geo_br (conformed)          │
 │  serving: pre-aggregated marts (Pushdown Computing) │
 └───────────────────────┬─────────────────────────────┘
                         ▼
 ┌─────────────────────────────────────────────────────┐
 │  Consumption (two parallel paths)                   │
 │  • Looker Studio (direct on the Gold table)         │
 │  • React SPA + Flask REST (webapi) @ Cloud Run,     │
 │    behind IAP — stateless: filters → @param SQL on  │
 │    serving + flask-caching · Plotly.js charts       │
 │    curation: append-only log + SCD Type 2           │
 └─────────────────────────────────────────────────────┘
```

---

## Technology Stack

| Layer | Technology | Rationale |
|---|---|---|
| Language | Python 3.12 (`pyenv` + `.python-version`) | Mature data ecosystem, modern type hints |
| Package management | `uv` + `uv.lock` | Deterministic resolution, 10–100× faster than pip |
| Build system | `hatchling` | Native PEP 517, zero-config wheel |
| Ingestion | `requests`, `tenacity`, `pandas`, `pyarrow` | Resilient HTTP with retry, native columnar Parquet |
| Data Lake | Google Cloud Storage (Parquet) | Object-store storage, partitioned by source/date |
| Data Warehouse | BigQuery | Serverless, standard SQL, native Looker integration |
| Transforms | `dbt-core` + `dbt-bigquery` | Versioned, testable transforms |
| CI/CD | GitHub Actions | Lint + test + dbt parse on every PR |
| Lint / Format | Ruff | Replaces flake8 + isort + black; extremely fast |
| SQL Lint | SQLFluff | SQL style validation on the dbt models |
| Pre-commit | gitleaks, ruff, file-hygiene hooks | Credential security + code quality |
| Tests | pytest, responses, pytest-cov | HTTP mocks, coverage, custom markers |
| Configuration | pydantic-settings + `.env` | Typed validation, zero hardcoding |
| Consumption / Visualization | Looker Studio · React SPA + Flask REST (`webapi`) @ Cloud Run | Two parallel paths over the same Gold tables (see Consumption section) |
| Frontend | React + Vite + Plotly.js (`frontend/`) | Design System UI (`src/ui/`, adopted verbatim — runs in prod); API-backed data layer; Plotly for the analytical charts (zoom/hover/pan) |
| REST API / SPA host | Flask app factory + gunicorn (`webapi` extra) | Serves the built SPA **and** `/api` from one origin behind IAP |
| Dashboard data access | `google-cloud-bigquery` + `flask-caching` | Pushdown Computing: UI filters → `@param` SQL on `serving`, cached results |

> The **dedicated visualization** layer shipped in the 2026-06 Dash→React migration and is **live on Cloud Run** (private + IAP, 3-stage node-build→python image in [`deploy/webapi/`](deploy/webapi/); auto-deploys on merge to `main` via [`.github/workflows/webapi-deploy.yml`](.github/workflows/webapi-deploy.yml); `make webapi-deploy` is the **env-change** path). Looker Studio is the second consumption path and remains available in parallel. Spec/history of the migration: [`PLANS/react_migration_contract_map.md`](PLANS/react_migration_contract_map.md).

---

## Folder Structure

```
embrapa-dashboard-commodities/
│
├── src/embrapa_dashboard/          # Main Python package
│   ├── __init__.py
│   ├── cli.py                        # Typer entrypoint (`embrapa`) + INGESTS registry
│   ├── config.py                     # pydantic-settings — reads .env
│   ├── discover.py                   # Auxiliary helpers (not used in the pipeline)
│   ├── doctor.py                     # Diagnostics + SOURCE_CHECKS / BRONZE_TARGETS registry
│   ├── backup.py                     # Gold snapshot → GCS (introspection via list_tables)
│   ├── reconcile_check.py            # Read-only: did any OLD year change upstream? (pre-`reconcile` evidence)
│   ├── release.py                    # Running version + its CHANGELOG release date (Sobre page)
│   ├── monitor/                      # Live progress monitor (`embrapa monitor`)
│   │   ├── state.py                  # State + JSONL event parsing
│   │   └── render.py                 # Rich rendering (progress table)
│   ├── observability.py              # Structured logging
│   │
│   ├── core/                         # ⭐ Shared primitives across sources
│   │   ├── exceptions.py             # SourceTransientError (marker for retry)
│   │   ├── http.py                   # http_retry_policy + get_drained (resilient HTTP)
│   │   └── observability_helpers.py  # pipeline_run (events for embrapa monitor)
│   │
│   ├── gcp/                          # GCP clients
│   │   ├── bigquery.py               # Load Parquet → BQ, auto-create datasets
│   │   └── storage.py                # Upload → GCS, auto-create bucket
│   │
│   ├── serving/                      # ⭐ Dashboard data-access layer (Pushdown)
│   │   ├── sql.py                    # Parameterized SQL (@param) + anti-injection allowlist
│   │   ├── gateway.py                # Cached fetch_* (flask-caching) over the marts
│   │   ├── cache.py                  # flask-caching instance (SimpleCache/Redis)
│   │   ├── iap.py                    # Author via IAP (signed JWT when IAP_AUDIENCE set) → edited_by
│   │   └── curation.py               # Append-only SCD2 writer + cache invalidation
│   │
│   ├── webapi/                       # ⭐ Flask REST API + SPA host (one origin/IAP)
│   │   ├── app.py                    # App factory; serves the built SPA + /api; /healthz
│   │   ├── routes.py                 # /api blueprint (snapshot, cross/*, curation writers)
│   │   ├── seam.py                   # Composes seam_base/seam_cross/seam_attribute_engineering per view
│   │   ├── seam_base.py              # Per-view gateway readers (base snapshot)
│   │   ├── seam_cross.py             # Cross-source seam readers (cross/*)
│   │   ├── seam_attribute_engineering.py  # Engenharia de Atributos seam readers (classification state)
│   │   ├── serializers.py            # Shapes seam output to the SPA's contracts.js
│   │   ├── auth.py                   # Curation author via serving/iap.py
│   │   ├── format.py                 # pt-BR formatting + monetary column naming
│   │   └── registries.py             # Banco/metric/view registries (ex-Dash package)
│   │
│   ├── ibge/                         # IBGE SIDRA pipelines (PEVS + PAM + PPM)
│   │   ├── client.py                 # HTTP client SIDRA API
│   │   ├── pipeline.py               # PEVS Bronze orchestration (table 289)
│   │   ├── pam_pipeline.py           # PAM Bronze orchestration (table 5457)
│   │   └── ppm_pipeline.py           # PPM Bronze orchestration (tables 3939 herd + 74 animal)
│   │
│   ├── bcb/                          # Central Bank pipelines
│   │   ├── client.py                 # SGS API HTTP client
│   │   ├── series.py                 # Generic SGS pipeline (inflation/currency)
│   │   ├── inflation.py              # IPCA/IGP-M/IGP-DI spec
│   │   └── currency.py               # USD/EUR spec (PTAX daily, via BCB SGS)
│   │
│   ├── comex/                        # MDIC Comex Stat pipeline (bulk CSV)
│   │   ├── client.py                 # CSV downloader (stream to disk + filter)
│   │   ├── pipeline.py               # Bronze orchestration (delta by flow×year)
│   │   └── _ca.py                    # Vendored TLS intermediate CA
│   │
│   └── comtrade/                     # UN Comtrade pipeline (keyed JSON API, global)
│       ├── client.py                 # Keyed GET; key only in the header; enumerates reporters
│       └── pipeline.py               # Bronze chunked/resumable by (year, reporter batch)
│
├── dbt/                              # dbt transforms (Silver + Gold)
│   ├── dbt_project.yml               # dbt project configuration
│   ├── packages.yml                  # Dependencies (dbt_utils)
│   ├── profiles.yml.example          # Profile template (the real one is never committed)
│   ├── models/
│   │   ├── _sources.yml              # Bronze source declarations
│   │   ├── silver/
│   │   │   ├── _silver.yml           # Silver schema + tests
│   │   │   ├── silver_ibge_pevs.sql  # Typed PEVS + dedup
│   │   │   ├── silver_ibge_silvicultura.sql  # Typed PEVS silvicultura (SIDRA t291) + dedup
│   │   │   ├── silver_ibge_pam.sql   # Typed PAM + dedup
│   │   │   ├── silver_ibge_ppm.sql   # Typed PPM (herd 3939 + animal 74 union) + dedup
│   │   │   ├── silver_bcb_inflation.sql  # IPCA chain index
│   │   │   ├── silver_foreign_inflation.sql # US CPI-U + euro-area HICP (index levels)
│   │   │   ├── silver_inflation.sql      # BCB + foreign deflators, unioned for Gold
│   │   │   ├── silver_bcb_currency.sql   # BCB FX (daily USD/EUR PTAX)
│   │   │   ├── silver_currency.sql       # BCB FX, normalized for Gold
│   │   │   ├── silver_comex_flows.sql    # Typed COMEX + dedup (source grain)
│   │   │   └── silver_comtrade_flows.sql # COMTRADE HS6, export/import totals; aggregate record only (anti-double-counting)
│   │   ├── gold/
│   │   │   ├── _gold.yml             # Gold schema + tests
│   │   │   ├── gold_pevs_production.sql  # Gold IBGE PEVS (form: production)
│   │   │   ├── gold_pam_production.sql   # Gold IBGE PAM (form: production; área × rendimento)
│   │   │   ├── gold_ppm_production.sql   # Gold IBGE PPM (form: production; herd stock + animal flow)
│   │   │   ├── gold_comex_flows.sql      # Gold COMEX (form: flows, Brazil)
│   │   │   ├── gold_comtrade_flows.sql   # Gold COMTRADE (form: flows, global bilateral)
│   │   │   ├── gold_produto_agrupamento.sql  # Cross-source bridge (source,code,tabela)→agrupamento_id
│   │   │   └── gold_source_metadata.sql  # Per-source provenance (view; dataStore.meta seam)
│   │   │                                 # New sources: gold_<source>_<form>
│   │   ├── core/                     # ⭐ Conformed dimensions (Pushdown Computing)
│   │   │   ├── _core.yml
│   │   │   ├── dim_date.sql          # Calendar (month grain, pt-BR labels)
│   │   │   ├── dim_geo_br.sql        # 27 UFs → name/region/abbrev (N·NE·CO·SE·S)
│   │   │   ├── dim_geo_municipio.sql # ~5570 municípios → both sub-UF divisions (meso/micro + intermediária/imediata)
│   │   │   ├── dim_code_industrialization_scd2.sql  # Per-code curation SCD2 (view; gated)
│   │   │   ├── dim_produto_visibility.sql  # F7 gate: (source, code, tabela) the curator hid ("Oculto" in the Cadastro) — excluded from every researcher-facing read
│   │   │   └── dim_flow_market_scd2.sql    # (customs × flow) → market nature — FROZEN (data-blocked: totals-only COMTRADE base)
│   │   └── serving/                  # ⭐ Pre-aggregated marts for the webapi dashboard
│   │       ├── _serving.yml
│   │       ├── serving_pevs_annual.sql
│   │       ├── serving_pam_annual.sql
│   │       ├── serving_ppm_annual.sql
│   │       ├── serving_comex_annual.sql
│   │       ├── serving_comex_seasonality.sql
│   │       ├── serving_comtrade_annual.sql
│   │       ├── serving_quality_by_source.sql
│   │       └── serving_quality_history.sql     # append-only, one donut per build (doctor quality-drift)
│   ├── macros/
│   │   ├── generate_schema_name.sql  # Dev/prod schema separation
│   │   ├── safe_numeric.sql          # Safe conversion (no-data placeholders → NULL; SIDRA '-' exact-zero → 0)
│   │   ├── data_quality_flag.sql     # OK/MISSING_VALUE/etc. flag
│   │   ├── state_dimensions.sql      # Region/UF lookup
│   │   └── apply_dev_ttl.sql         # Dev table auto-expiration (7 days)
│   ├── seeds/
│   │   ├── _seeds.yml                # Seed schema
│   │   ├── historical_currency_factors.csv  # Currency-reform factors
│   │   ├── comex_unit.csv            # Statistical-unit dimension (CO_UNID)
│   │   ├── comex_country.csv         # Country dimension (CO_PAIS → ISO/name)
│   │   ├── comex_ncm.csv             # NCM dimension (PT description, ch. 08+44)
│   │   ├── comex_via.csv             # Transport-mode dimension (CO_VIA → PT)
│   │   ├── comtrade_country.csv      # M49 → ISO3/name dimension (partnerAreas.json)
│   │   ├── comtrade_unit.csv         # qtyUnitCode → label + family dimension
│   │   ├── comtrade_hs.csv           # HS dimension (0801 + ch. 44; HS.json)
│   │   ├── product_unit_factors.csv  # Statistical-unit → base factor (mass/volume) by NCM
│   │   ├── unit_family_conversions.csv  # Unit families and conversions (mass/volume)
│   │   ├── comex_ncm_succession.csv  # Retired→current NCM map (code-history, silver_comex)
│   │   ├── comtrade_hs_succession.csv  # Retired→current HS6 map (code-history, silver_comtrade)
│   │   └── ibge_municipio_mesh.csv   # ~5570-município sub-UF mesh (v1.5.2 geography cascade)
│   └── tests/                        # Custom dbt tests
│
├── frontend/                         # ⭐ React SPA (Vite) — the dashboard UI
│   ├── src/ui/                       # Design System UI (adopted verbatim — runs in prod)
│   ├── src/data/                     # API-backed data layer (dataStore, producers, resource)
│   ├── src/charts/                   # Plotly.js chart components (zoom/hover/pan)
│   ├── vite.config.js                # `npm run dev` (:5173, proxies /api → Flask :8000)
│   └── package.json                  # `npm run build` → dist (baked into the webapi image)
│
├── deploy/                           # ⭐ Cloud Run deploy artifacts (operator-run)
│   ├── webapi/                       # Dashboard SERVICE: 3-stage Dockerfile (node build →
│   │                                 #   python deps → runtime), cloudbuild.yaml, deploy.sh
│   │                                 #   (auto-deploys on merge; private + IAP)
│   ├── ingestion/                    # Ingestion JOB: Dockerfile, deploy.sh, schedule*.sh
│   │                                 #   (weekly batch / daily câmbio / monthly reconcile / Comtrade / PAM / PPM), alert.sh
│   └── iam/                          # grant_least_privilege.sh (`make iam-grant`)
│
├── tests/                            # Python tests (pytest)
│   ├── test_cli.py                   # CLI tests
│   ├── test_config.py                # Configuration tests
│   ├── test_ibge_client.py           # IBGE client tests (mocked HTTP)
│   ├── test_ibge_pipeline.py         # IBGE pipeline tests
│   ├── test_pam_pipeline.py          # IBGE PAM pipeline tests
│   ├── test_bcb_client.py            # BCB client tests
│   ├── test_bcb_series.py            # Generic SGS pipeline tests
│   ├── test_bcb_inflation_pipeline.py
│   ├── test_bcb_currency_pipeline.py
│   ├── test_bcb_pipeline.py
│   ├── test_comex_client.py          # COMEX downloader tests
│   ├── test_comex_pipeline.py        # COMEX pipeline tests (two-phase)
│   ├── test_comtrade_client.py       # UN Comtrade client tests
│   ├── test_comtrade_pipeline.py     # COMTRADE pipeline tests (chunked/resumable)
│   ├── test_core_http.py             # Shared HTTP primitives tests
│   ├── test_core_raw.py              # Raw-zone tests (land/read/provenance/marker)
│   ├── test_serving.py               # Serving BFF tests (sql/gateway/cache/curation)
│   ├── test_webapi_routes.py         # Flask route tests (health, curation auth)
│   ├── test_webapi_seam.py           # Seam tests (gateway composition)
│   ├── test_webapi_serializers.py    # Contract-shaping tests
│   ├── test_gcp_bigquery.py
│   ├── test_gcp_storage.py
│   ├── test_backup.py
│   ├── test_doctor.py
│   ├── test_reconcile_check.py
│   ├── test_monitor.py
│   ├── test_observability.py
│   └── test_observability_helpers.py
│
├── scripts/                          # Auxiliary tooling
│   ├── README.md                     # Scripts documentation
│   ├── setup_dev_env.py              # Unified cross-platform setup
│   ├── test_setup.py                 # Setup tests
│   ├── refresh_comtrade_country_seed.py  # Updates the comtrade_country.csv seed (M49)
│   ├── refresh_ibge_municipio_mesh.py  # Regenerates the ibge_municipio_mesh seed (sub-UF, v1.5.2)
│   ├── dbt-with-env.sh               # Runs dbt with the project's .env exported
│   ├── grant-sa-iam-roles.ps1        # IAM roles
│   ├── setup-claude-code-web-sa.sh   # SA for Claude Code Web
│   └── claude-hooks/                 # Security hooks (block-dangerous-commands, protect-secrets)
│
├── docs/                             # Detailed documentation
│   ├── adding_a_data_source.md       # Extension guide: adding a new source
│   ├── auth_architecture.md          # Authentication architecture (Chain of Trust)
│   ├── cost_safety.md                # Budget alert + custom quota
│   ├── frontend_data_contract.md     # Gold → frontend data contract
│   ├── gold_data_model.md            # Gold ER diagram + join guide
│   ├── iam_setup.md                  # IAM and Service Accounts setup
│   ├── looker_studio_setup.md        # Looker Studio → Gold connection
│   ├── migration_history.md          # Historical migration notes
│   ├── operations_runbook.md         # Occasional prod ops (curators, IAP, backups)
│   ├── ownership_transfer.md         # Company handoff checklist
│   ├── setup.md                      # Complete setup guide
│   └── testing.md                    # Testing strategy and guide
│
├── .github/workflows/                # CI/CD
│   ├── ci.yml                        # PR gate: lint + pytest + dbt parse + Vitest + SQLFluff
│   ├── dbt-build-prod.yml            # Prod build: push to main + Mon/Thu schedule + manual
│   ├── dbt-source-freshness.yml      # Daily Bronze staleness check
│   ├── doctor-weekly.yml             # Weekly `embrapa doctor` on prod, as the read-only sa-doctor-ci
│   ├── geo-mesh-check.yml            # Quarterly: is the vendored IBGE municipal mesh still current?
│   ├── gitleaks.yml                  # Server-side secret scanning on every push/PR
│   ├── ingestion-job-deploy.yml      # Merge to main touching the Job's code → build + deploy it
│   ├── reconcile-reminder.yml        # Monthly issue: nudge an operator-run reconcile
│   ├── release.yml                   # GitHub Release notes from the CHANGELOG on v* tags
│   └── webapi-deploy.yml             # Merge to main touching the panel's code → build + deploy it
│
├── .claude/                          # Claude Code configuration
│   ├── settings.json
│   └── skills/                       # Skills for Claude Code (backend)
│
├── CLAUDE.md                         # Guide for AI assistants
├── README.md                         # Main documentation
├── ARCHITECTURE.md                   # ← This file
├── pyproject.toml                    # Python manifest (deps, scripts, tools)
├── uv.lock                           # Deterministic lockfile
├── Makefile                          # Development shortcuts
├── LICENSE                           # Apache License 2.0
├── .env.example                      # Environment-variable template
├── .pre-commit-config.yaml           # Pre-commit hooks
├── .python-version                   # Python pin (3.12.11)
├── .gitignore                        # Git exclusions
├── .dockerignore                     # Build-context hygiene for the deploy/ images
├── setup.sh / setup.bat / setup.ps1  # Per-platform automated setup
├── test.sh / test.bat                # Testing shortcuts
└── init_dev_env.sh                   # Sandbox initialization
```

> The old Dash UI was deleted on 2026-05-29 (`src/embrapa_dashboard/dashboard/`, `Dockerfile`, `scripts/dashboard*`, `scripts/check_dashboard_size.py`, `tests/test_dashboard_*`, `.github/workflows/dashboard-smoke.yml`, `docs/auth.md`, and the Claude Code skills `run-dashboard` / `dash-page-scaffold` / `new-chart-component` / `deploy-cloud-run`) and **replaced** in the 2026-06 React migration by `frontend/`, `src/embrapa_dashboard/webapi/` and `deploy/webapi/` above — see [`PLANS/react_migration_contract_map.md`](PLANS/react_migration_contract_map.md).

---

## Detailed Data Flow

### 0. Raw zone + two-phase ingestion (all sources)

Before Bronze, **every source archives the verbatim extract** at
`gs://<bucket>/raw/<source>/<dataset>/<basename>.parquet` (with provenance
metadata: URL, ETag/Last-Modified, `fetched_at`, `rows`). Bronze derives
from that raw. This way, re-filtering / changing products / re-deriving Bronze
**does not hit the source again** — only a real data revision triggers a re-fetch. Each
`embrapa ingest <source>` has `--from-raw` (rebuilds Bronze from raw, with no
internet). Shared contract in [`core/raw.py`](src/embrapa_dashboard/core/raw.py);
details in [`PLANS/raw_zone_architecture.md`](PLANS/raw_zone_architecture.md).
Per source: COMEX re-downloads only when the ETag changes (filters in Phase 2 via
`iter_batches`); IBGE archives the SIDRA response; BCB archives each delta window
as a per-run stamped object (append-only trail).

### 1. Bronze (raw → BigQuery)

- **Append-only**: each ingestion adds records; it never overwrites.
- All columns are `STRING` except `ingestion_timestamp` — typing happens in Silver.
- **IBGE and BCB are delta by default**: they query the max already in Bronze and fetch only a recent window. BCB: 12-month overlap (inflation) / 30-day overlap (FX). IBGE: from `latest_bronze_year - IBGE_DELTA_OVERLAP_YEARS` forward (absorbing PEVS revisions and picking up a newly published year), instead of re-pulling 1986→today (a huge request that blows the SIDRA slow-byte deadline on an unattended job); cold Bronze → full window. Phase 2 appends what Phase 1 archived.
- Auto-creation: the GCS bucket and BigQuery datasets are created automatically on the first run.

### 2. Silver (dbt, `materialized=table`)

- `silver_ibge_pevs`: **table**, rebuilt whole on every build, like every Silver model since v1.108.80 — the five that were incremental (`insert_overwrite` by `reference_year`) read their whole Bronze anyway, because the year filter was a join BigQuery cannot prune on (the measurement is in the model's header). Dedup via `qualify row_number() ... order by ingestion_timestamp desc`.
- `silver_comtrade_flows`: **table** (incremental until v1.108.80). Products at the **HS6** level; the two direction **totals** only (X export, M import — the RX/RM re-export/re-import sub-flows are subsets of them, neither ingested, `COMTRADE_FLOWS=X,M`, nor kept). Keeps **only the fully aggregated record** (`motCode=0`/`customsCode=C00`/`partner2Code=0`/`mosCode=0`) — the breakdowns by transport mode/customs/2nd partner **sum into the aggregate**, so re-summing them would double-count (~2.5×). Drops the World partner (`0`); quantity sentinel `0.0` → NULL.
- `silver_bcb_inflation`: **table** (needs the full window to compute the IPCA chain index).
- `silver_foreign_inflation`: **table** (small; the published CPI-U / HICP index levels,
  used as-is rather than chain-linked). Behind `enable_foreign_inflation` — a build-order
  gate, since its Bronze source 404s until the first `embrapa ingest foreign-inflation`.
- `silver_inflation`: **view** (a thin union of the two above, so the Gold deflation CTEs
  read one source for every deflator — the counterpart of `silver_currency` for FX).
- `silver_bcb_currency`: **table** (small table).
- `silver_comex_flows`: **table** (dedup at the full source grain via `qualify`, incl. transport route `CO_VIA`; `safe_numeric` on VL_FOB/KG/QT/freight/insurance). If the chapter-44 volume ever makes it costly, an incremental only helps with a filter BigQuery can prune on (see `silver_ibge_pevs`).
- **Seed `historical_currency_factors`**: a multiplier factor that absorbs Brazilian currency reforms (Cz$ → NCz$ → Cr$ → CR$ → R$). Without it, pre-1994 values are 10⁶–10⁹× inflated.

### 3. Gold (dbt, `materialized=table`)

- IBGE PEVS table: `gold_pevs_production` — one row per `(reference_year, state_acronym, city_code, product_code, tabela)`. **Multi-table** source, like PPM: PEVS is ONE survey with two halves — extração vegetal (SIDRA t289, native forest) and silvicultura (t291, planted forest) — so `silver_ibge_pevs` and `silver_ibge_silvicultura` are unioned here and told apart by **`tabela`**, the SIDRA table id itself (`289` | `291`; the prose `origem` column it replaced was retired in v1.46.1). The halves are far apart in value, and the gap moves: silvicultura was 0.29× extração in 1990, has been above it every year since 1998, and was 7.2× in 2025, the latest year (nominal value of the same year, `serving_pevs_annual`, measured 2026-12-18). So `tabela` is a first-class server-side filter axis all the way to the chip, the ABNT citation and the CSV; a total that mixed them silently would be a wrong number wearing a right label.
  Since v1.47.0 `tabela` is part of the produto's identity `(banco, tabela, código)` — in the uniqueness test above and in the cross-source bridge's join — so the halves stay apart even if IBGE ever reused a product code across them (today the codes are disjoint: 3403–3450 vs 3455–3457). Spec: `PLANS/silvicultura_source.md`.
- IBGE PAM table: `gold_pam_production` — annual crop production (SIDRA table 5457), same `production` form and monetary conventions as PEVS, plus the área plantada/colhida and rendimento médio measures that back the *Produtividade* (área × rendimento) view.
- IBGE PPM table: `gold_ppm_production` — annual livestock (SIDRA tables 3939 herd + 74 animal production), same `production` form and monetary conventions as PEVS. **Multi-table** source: `silver_ibge_ppm` unions the two SIDRA tables, tagging each row with its `tabela` (`3939` | `74`, part of the produto's identity like in PEVS) and `measure_kind` (`stock` = herd headcount in Cabeças, no value; `flow` = animal production with value). No área/rendimento (livestock) → no *Produtividade* view. Multiple unit families coexist (Cabeças/contagem, Mil litros/volume, Mil dúzias/contagem, Quilogramas/massa) — `family` stays in the serving grain so quantities are never summed across families.
- MDIC COMEX table: `gold_comex_flows` — one row per `(flow, reference_year, reference_month, ncm_code, tabela, country_code, state_acronym, transport_route_code)` (`tabela` is the constant `ncm`, carried so the produto identity `(banco, tabela, código)` has one shape in every banco; the transport route `via` is part of the grain; `via_name` via the `comex_via` seed). The currency conventions are applied over `VL_FOB` (US$): `val_yearfx_*` at the registration month's FX, and the BRL-routed `val_real_{ipca,igpm,igpdi}_*` converting US$→BRL at the month's FX, deflating by the BCB chain and reconverting at the current FX (**monthly** deflation, not annual, because the grain is monthly). `val_real_cpi_usd` skips every FX step — the source value already IS dollars — which is why it is the one real column here with no pre-1994 gap.
- UN Comtrade table: `gold_comtrade_flows` — **global** bilateral trade, one row per `(flow, customs_code, reference_year, reporter_code, partner_code, cmd_code, tabela)` (totals-only since v1.13.0: `customs_code` is always `C00` and `flow` is `export` or `import`; `tabela` is the constant `hs`). Same conventions over `primaryValue` (US$), but **annual** deflation (year-average FX, yearly-MEAN inflation index — like PEVS) because the grain is annual. Bilateral geography: `reporter` + `partner` (both M49 → name/ISO3). No double-counting (World dropped in Silver), so `SUM` over partners is the true bilateral total.
- **Cross-source dimension** (an exception to "one table per source"): `gold_produto_agrupamento` — `(source, code, tabela) → agrupamento_id`, one row per produto of the five Gold fact tables (PEVS, PAM, PPM, COMEX, COMTRADE), resolved from the editable Curadoria catalog (`research_inputs.produto_catalog_log` → `core/dim_produto_catalog`; the prefix-based links that used to live in the now-retired `commodity_crosswalk` seed) by an exact join on the whole trio against the produtos that actually appear in Gold. Links the same produto across the bancos for cross analyses; a consumer joins on the trio, never on the pair `(source, code)`.
- **Per-source metadata** (view): `gold_source_metadata` — one row per source with provenance derived from Gold (table, cadence, coverage, counters, `last_refresh`). Feeds the frontend's `dataStore.meta(id)` seam; `maturity`/`visible` are runtime config (see [docs/frontend_data_contract.md](docs/frontend_data_contract.md)).
- **Gold is per-source, ONE comprehensive table per source.** Naming: `gold_<source>_<form>`, where `<form>` is the semantic grain — `production` (measurement of productive output, no origin→destination; PEVS, PAM, PPM) or `flows` (origin→destination flow; the trade databases: COMEX, COMTRADE, NFe). Each source has its own lineage consuming the same deflation/FX Silver tables. Gold is the **comprehensive analytical grain** per source; ad-hoc aggregations (Looker, exploration) come from it via `GROUP BY` at query time. **To enable the dashboard's Pushdown Computing without blowing up cost and latency on BigQuery**, a **`serving/`** layer materializes pre-aggregated marts at the exact chart grains (see [§ Serving Layer](#serving-layer--pushdown-computing-webapi-dashboard)) — it **derives** from Gold, it does not replace it. Incompatible grains (monthly × country × HS code for COMEX, event × UF for NFe) also justify separate lineages — see [docs/adding_a_data_source.md](docs/adding_a_data_source.md).
- Monetary conventions (applicable to any monetary Gold table). They are **not** a `correction × currency` product: an index measures one economy's prices, so it can only correct that economy's money.
  - `val_yearfx_*` — nominal value converted at the year-average FX. NULL for foreign currencies pre-1994.
  - `val_real_{ipca,igpm,igpdi}_{brl,usd,eur}` — deflated by the IPCA / IGP-M / IGP-DI chain and, for a foreign currency, converted at the **latest PTAX in the base** (`fx_{usd,eur}_base_date`). Measures **Brazilian** purchasing power, merely printed in that currency.
  - `val_real_cpi_usd` / `val_real_hicp_eur` — converted at the **record's** FX and then deflated by US CPI-U / euro-area HICP. This is the dollar (or euro) corrected by its own inflation. Behind the `enable_foreign_inflation` build-order gate; NULL until the first `embrapa ingest foreign-inflation`.
  - The two readings diverge by however much the REAL exchange rate moved, and neither corrects the other. `val_real_cpi_brl` and friends do not exist by design — see `PLANS/correcao_inflacionaria_multimoeda.md`. **Use any `val_real_*` for cross-year comparisons**, but say which one on screen.
  - **The price base travels with the data (v1.105.0).** Every `val_real_*` column is at the prices of ONE month — its index's latest reading when Gold was built — and that month moves with every build that ingests a new one (the 2026-11-17 build moved every IPCA value by +0.14%, Sep → Oct, and no screen said so). Gold stamps it as constant DATE columns (`{ipca,igpm,igpdi,cpi,hicp}_base_month`, plus `fx_{usd,eur}_base_date` for the cross columns' PTAX day), each mart carries their `max()`, and every BFF reader asks for it **in the same SELECT that sums the value** (`serving/sql.py` `price_base=True`), so the month a screen names cannot come from a different read than the number it dates. A reader asks only once the table carries the columns (`gateway.fetch_table_columns`, failing closed), so the app can ship before the build: the screen then says *"a preços do mês mais recente do índice"*. The month is never computed at compile time nor written into a persisted description — either would change the build fingerprint (v1.97.0) every time new data lands. Deflating changes the **unit**, it adds no interest: a corrected value is not a present value, and the editorial vocabulary forbids *"valor presente"*, *"reais de hoje"* and *"câmbio de hoje"*.
- **ER diagram + join guide:** for the entity-relationship map of the Gold tables, the conformed dims, and the serving marts — plus a "how do I join this in Looker?" cheat-sheet — see [docs/gold_data_model.md](docs/gold_data_model.md).

### 4. Consumption

Two parallel paths, both reading the same Gold tables — they are not exclusive and can coexist:

- **Looker Studio** (no-code): direct connection to the Gold tables (`gold.gold_pevs_production`, `gold.gold_comex_flows`). Good for standardized reports and quick exploration without a deploy. Available now.
- **Dedicated dashboard (React SPA + Flask REST API) on Cloud Run, behind IAP — stateless, Pushdown Computing**: a tailored frontend for researchers, live since the 2026-06 Dash→React migration. It does **not** load Gold tables into memory (Pandas) behind a global lock — that design was dropped due to OOM and concurrency risk. The Flask backend ([`src/embrapa_dashboard/webapi/`](src/embrapa_dashboard/webapi/)) translates each UI filter into **parameterized SQL** (`@param`) over the **`serving`** layer (pre-aggregated marts), with **flask-caching** on the results; curation uses an **append-only log + SCD Type 2** (see §§ [Serving Layer](#serving-layer--pushdown-computing-webapi-dashboard) and [Dynamic Curation](#dynamic-curation--append-only-log--scd-type-2)). The data-access layer (BFF) lives in [`src/embrapa_dashboard/serving/`](src/embrapa_dashboard/serving/); the SPA in [`frontend/`](frontend/) (React/Vite UI + Plotly.js charts); the Dockerfile/Cloud Run deploy in [`deploy/webapi/`](deploy/webapi/) — auto-deploys on merge to `main` via [`.github/workflows/webapi-deploy.yml`](.github/workflows/webapi-deploy.yml); `make webapi-deploy` is the **env-change** path.

---

## `core/` Layer — common contract across sources

`src/embrapa_dashboard/core/` concentrates the genuinely shared primitives, keeping IBGE/BCB/… lean:

- **`SourceTransientError`** (in `core/exceptions.py`): a marker for transient upstream failures. `SidraTransientError` and `BcbTransientError` inherit via a mixin, and any new source does the same. This lets the shared decorator `core.http.http_retry_policy` catch all transients without having to list each class by name.
- **`http_retry_policy` + `get_drained`** (in `core/http.py`): the tenacity retry policy (`stop_after_attempt(5) | stop_after_delay(deadline_s)` + `wait_exponential(1, 2, 30)`) and the manual body drain under a wall-clock deadline (a defense against slow-byte hangs that bypass `requests`' per-read timeout). Each source composes it with its own local deadlines and its transient exception. Adopted by `ibge/client._http_get` and `bcb/client._fetch_window`.
- **Raw zone** (in `core/raw.py`): the two-phase ingestion contract — `land_raw(df)` / `land_raw_file(path)` archive the verbatim extract at `raw/<source>/<dataset>/<basename>.parquet` with provenance metadata; `read_raw` / `download_raw` read it back (`download_raw` + `iter_batches` keeps the large-file filter memory-bounded); `list_raw` enumerates a source's trail (for `--from-raw`); `raw_provenance` reads the metadata (the basis of the ETag freshness check). The BQ tail uses `gcp/bigquery.load_dataframe`. Adopted by all sources.
- **`pipeline_run`** (in `core/observability_helpers.py`): a context manager that wraps the event sequence of a single-chunk ingest (`pipeline_start → chunk_start → chunk_end/chunk_error → pipeline_end`). The `ingest ibge`, `ingest bcb-inflation`, `ingest bcb-currency` and `ingest foreign-inflation` commands use the same path, so every single-shot source appears identically in `embrapa monitor`. Multi-chunk flows (`ingest ibge-batch`) emit the per-state/chunk sequence by hand and do **not** use this helper.

Important point: **do not migrate** existing clients (IBGE/BCB) to shared abstractions just for the sake of DRY — the SIDRA slow-byte / period-halving is a hard-won defense that is fine right where it is. The `core/` primitives are adopted consciously, source by source, as appropriate. See the "Deferred items" section of the prep plan.

Does not live in `core/`: source-specific logic (IBGE's per-UF parallelism, BCB's series chunking, etc.) — that stays in `<source>/`.

---

<a id="serving-layer--pushdown-computing-webapi-dashboard"></a>

## Serving Layer — Pushdown Computing (webapi dashboard)

> **Architectural pivot (2026-06).** The dashboard backend does **not** load whole
> Gold tables into memory (Pandas) behind a global `threading.Lock()` — a design
> dropped due to OOM risk and concurrency failures. Cloud Run is
> **stateless**: the UI translates each filter into **parameterized SQL** (`@param`)
> executed by BigQuery, and the (small) result is cached by `flask-caching`.

**Why a `serving/` layer.** Naive pushdown directly on Gold would scan
gigabytes on every filter. To keep cost and latency viable, `dbt/models/serving/`
materializes **pre-aggregated marts at the exact chart grains** (mapped in
[`docs/frontend_data_contract.md`](docs/frontend_data_contract.md)), reducing the
scan from **GB → MB**. They are **tables**, not views: a view over Gold
would re-scan the entire fact on every query and save nothing — the gain comes from
materialized pre-aggregation, partitioned by year and clustered by the filters.

| Mart (`serving`) | Grain | Feeds |
|---|---|---|
| `serving_pevs_annual` | year × UF × produto × `tabela` × família × `absent_measures` | overviewTS · productTS · ufData (PEVS) |
| `serving_pam_annual` | year × UF × produto × `tabela` × família × `absent_measures` | overview · produtividade (área × rendimento) (PAM) |
| `serving_ppm_annual` | year × UF × produto × `tabela` × família × `absent_measures` (measure_kind stock\|flow) | overview · Rebanho (PPM herd + animal production) |
| `serving_comex_annual` | year × flow × NCM × `tabela` × UF × country × família × `absent_measures` | overview · produto · UF · partner · flow (COMEX) |
| `serving_comex_seasonality` | year × month × flow × NCM × `tabela` × UF × `absent_measures` | monthlyData / sazonalidade (dual-metric value\|weight) |
| `serving_comtrade_annual` | year × flow × `customs_code` × cmd × `tabela` × reporter × partner × `absent_measures` | partner · flow · market-share (COMTRADE) |
| `serving_quality_by_source` | source × data_quality_flag | quality donut |
| `serving_quality_history` | build × source × data_quality_flag | not read by the BFF — append-only history the `doctor` `quality-drift` check compares builds against (`full_refresh=false`) |

`absent_measures`, the **presence key** (`dbt/macros/absent_measures.sql`), lists the summed
measures a mart row's Gold rows lack (`''` when none). It adds a row only while some Gold rows
of a key lack a measure others carry, as when a COMEX month lands before its deflator. Every
Gold row under a mart row then agrees on which measures it has, so the value ÷ quantity the BFF
conditions at the mart row (`serving/sql._priced_pair`) pairs the same Gold rows. A uniform
absence (the dollar before 1994, a herd's value) splits nothing. In `serving_comtrade_annual`
each group is one Gold row, so there the key never adds a row.
`tests/test_serving_presence_grain.py` holds every mart that sums a value and a quantity to
this rule.

**Conformed dimensions** (`dbt/models/core/`): `dim_date` (month grain, pt-BR
labels, quarter/semester), `dim_geo_br` (27 UFs → name / region / abbreviation
N·NE·CO·SE·S), and `dim_geo_municipio` (~5570 municípios → UF + grande região + BOTH
sub-UF divisions: classic mesorregião/microrregião and 2017 intermediária/imediata) are
the **single source** of the serving joins. They live in the Gold dataset (they are
*build* inputs baked into the marts, not read live by the UI). `dim_geo_municipio` is the
near-live exception: it backs the SPA geography cascade via `GET /api/geo-mesh` (static
universe, cached) and the city-scoped `POST /api/municipio-yearly` cube (read straight
from Gold — basket + `city_codes` scoped, `maximum_bytes_billed`-guarded), since the
sub-UF levels are too fine to pre-aggregate as a mart. The marts
carry `agrupamento_id` (via `gold_produto_agrupamento`) so a row can be linked to
its cross-source agrupamento.

**Own dataset + least privilege.** The marts live in the `serving` dataset
(`BQ_SERVING_DATASET`), separate from Gold, so that the dashboard's SA
(`sa-web-dashboard-prod`) is scoped **only** to the serving surface.

**Data-access layer (Python).** [`src/embrapa_dashboard/serving/`](src/embrapa_dashboard/serving/)
is the **UI-agnostic** BFF that the `webapi` Flask app imports — **no
pages/charts** (those live in `frontend/`; `webapi/seam.py` composes these
readers per view and `webapi/serializers.py` shapes them to the SPA's
`contracts.js`):

- `sql.py` — builders for **parameterized** SQL (`@param`); the measure column
  (which cannot be a bind param) goes through an **allowlist** against injection.
- `gateway.py` — **cached** `fetch_*` functions (`@cache.memoize()`) that run the
  marts. No global Pandas DataFrame, no lock — the state lives in BigQuery.
- `cache.py` — `flask-caching` instance. **Multi-instance on Cloud Run is free
  with `SimpleCache`:** the marts converge within the TTL (overnight data) and the
  classification read uses a short TTL (`CACHE_CLASSIFICATION_TIMEOUT`, 30s)
  that bounds the staleness across instances — the one that edits invalidates immediately, the
  others converge within ≤30s. `CACHE_TYPE=RedisCache` (Memorystore) is **optional**,
  only for instant cross-instance consistency under high traffic.
- `iap.py` — extracts the curation author (`edited_by`) from IAP: the **signed
  `X-Goog-IAP-JWT-Assertion`** when `IAP_AUDIENCE` is set (production — see
  [docs/operations_runbook.md](docs/operations_runbook.md)), else the plaintext
  header / `CURATION_DEV_AUTHOR` (local dev).
- `curation.py` — the append-only curation writer (below).

**Cache policy.** Marts change **only** in the overnight dbt rebuild → cache by
**TTL** (`CACHE_DEFAULT_TIMEOUT`). The curation classification **can** change
between rebuilds → cache **explicitly invalidated** on write **+ short TTL**
(`CACHE_CLASSIFICATION_TIMEOUT`, 30s): the invalidation resolves the instance that
writes; the short TTL resolves the others (eventual consistency ≤30s) — this is what
allows scaling to several instances **without Redis**.

### Running the dashboard locally (dev + preview)

Two ways to bring it up against the **real** BigQuery serving/Gold data (queries
are on-demand and cheap — pre-aggregated marts scan MB):

1. **Two processes (frontend dev with HMR)** — best when editing the SPA:
   - `make webapi-run` → the Flask BFF on `:8000` (API-only; `app.run`, threaded).
   - `cd frontend && npm run dev` → Vite on `:5173`, which proxies `/api` → `:8000`.
     Open `http://localhost:5173`.
2. **One process (single origin, mirrors prod)** — simplest for a quick check or
   the Claude Code preview: `make webapi-run` alone. When a built SPA exists at
   `frontend/dist` (run `npm --prefix frontend run build` once), the same Flask app
   serves the SPA **and** `/api` from `:8000` — the prod topology. Open
   `http://localhost:8000`. The repo ships `.claude/launch.json` with both servers
   (`webapi` :8000, `frontend-react` :5173) for the preview tooling.

**Prerequisites — `.env` + ADC (this is the usual local-run gotcha):** the backend
reads config from a repo-root `.env` (pydantic-settings) and authenticates to
BigQuery via your **Application Default Credentials** (`gcloud auth
application-default login`). A **fresh `git worktree` has no `.env`** — it is
gitignored, so it is **not** copied when the worktree is created. Without it
`GCP_PROJECT_ID` is unset, `Settings()` fails, and the data endpoints return a
clear error (the cache binding falls back to a no-op `NullCache` rather than
masking the cause — see `serving/cache.py:init_cache_safely`). Fix it by
materializing a `.env` in the worktree/clone root:

```bash
cp /path/to/main/checkout/.env .env        # reuse a known-good config, OR
uv run python scripts/setup_dev_env.py      # generate .env + ~/.dbt/profiles.yml
```

`/healthz` and the static SPA work even without config; only the BigQuery-backed
`/api/*` endpoints need it.

---

## Engenharia de Atributos — append-only log + SCD Type 2 (one axis LIVE, one FROZEN)

> **Only the market-nature axis is frozen.** This feature (historically called "Curadoria") was
> renamed **Engenharia de Atributos** and has two axes:
>
> - **Nível de industrialização (per-code) — LIVE.** Editor in the sidebar, the *Valor agregado*
>   view is `status: 'live'`, `enable_curation` is **`true`** in `dbt/dbt_project.yml`, and
>   `serving.dim_code_industrialization_scd2` holds 303 classifications across 5 levels in prod
>   (measured 2026-08-28).
> - **Tipo de mercado (customs × flow market-nature) — FROZEN.** Sidebar entry commented out,
>   `curated_market_nature` deliberately unmapped so a stale deep link degrades to a neutral
>   notice, and `serving_comtrade_annual.market_nature` has 0 distinct values. **Data-blocked,
>   not merely deferred**: the totals-only COMTRADE base (`customsCode=C00`, v1.13.0) carries no
>   customs-procedure detail to classify.
>
> This section said the WHOLE feature was frozen, hidden from the UI, gated behind a var
> "default false" and "NOT activatable today" — three claims the code and prod contradict.
> The name *Curadoria* now means the LIVE editable catálogo de produtos — see
> [`PLANS/curadoria_catalogo.md`](PLANS/curadoria_catalogo.md) and the F7 visibility gate + Q1
> quality flags in [`PLANS/quality_outliers_and_visibility_gate.md`](PLANS/quality_outliers_and_visibility_gate.md).

Engenharia de Atributos curates at **two grains**, each backed by its own append-only
log in `research_inputs` (written by `serving.attribute_engineering`, never by dbt). The flow
**never overwrites Gold**:

- **Per-CODE industrialization** (`record_code_industrialization` →
  `research_inputs.code_industrialization_log`) — the primary grain. Each
  "Aplicar" classifies one produto of any of the five bancos, identified by
  `(banco, tabela, código)` (a SIDRA product, an NCM or an HS6), on the 8-level ordinal
  scale the editor offers (`window.ENRICH_LEVELS`: Commodity Pura → Manufaturado
  Especializado; the column itself is open-vocabulary); the value-added analysis splits
  COMEX exports by the current level.
- **(Customs procedure × flow) → market nature** (`record_flow_market` →
  `research_inputs.flow_market_log`) — classifies a (customs_code, flow_code) pair
  as `consumo | processamento`. The market-nature analysis it was built for is FROZEN
  (#168/#169) and data-blocked: since v1.13.0 the COMTRADE serving table keeps only C00 and
  the two direction totals, so none of the 25 current classifications (regimes C01–C09 and
  C12–C15, measured 2026-12-18) can reach it.

Each write follows the same pattern:

1. **Write ("Aplicar" button).** The writer appends **one immutable row** via a
   parameterized `INSERT` DML (consistent for immediate read). The author comes
   from the **IAP** header `X-Goog-Authenticated-User-Email` into the `edited_by`
   column — every edit is attributable to a person, never to the Service Account.
   Then the relevant classification cache is invalidated. The log tables are
   **auto-created** on first write (the house pattern).
2. **History (SCD Type 2).** The `dim_code_industrialization_scd2` view
   (`dbt/models/core/`) derives, per `(source, code, tabela)`, `valid_from` / `valid_to` /
   `is_current` via `lead(edited_at)` over the log. It is a **view**, not a table:
   a new `INSERT` appears to the UI **immediately**, with no dbt rebuild. It is
   gated by `var('enable_curation')`, which `dbt_project.yml` sets to `true` (the log
   table must exist before a build). The flow-market log has its own SCD2 view,
   `dim_flow_market_scd2`, which the BFF reads through `fetch_current_flow_market`.
3. **Read (UI).** The dashboard reads the **live** current classification through
   the short-TTL cached gateway readers, filtering `is_current` for "now" (or a
   point-in-time `valid_from <= as_of < valid_to` reconstruction for traceability).

```
"Aplicar"  ─► INSERT append-only ─► research_inputs.code_industrialization_log
                                              │  (lead() → valid_from/valid_to/is_current)
                                              ▼
                                   dim_code_industrialization_scd2 (view, gated)
                                              is_current = true
```

---

## Extension points for adding sources

Adding a new source touches three lightweight registries + creating two files. Everything is documented in [docs/adding_a_data_source.md](docs/adding_a_data_source.md). The registries are:

- `cli.INGESTS` (`src/embrapa_dashboard/cli.py`) — registers the source in `embrapa ingest all`.
- `doctor.SOURCE_CHECKS` (`src/embrapa_dashboard/doctor.py`) — adds the `embrapa doctor` probe for the new API.
- `doctor.BRONZE_TARGETS` (`src/embrapa_dashboard/doctor.py`) — makes the "does the Bronze table exist?" check include the new table.

Each `@ingest_app.command()` stays hand-maintained (heterogeneous observability across sources — IBGE emits state events, BCB does not). Only `ingest all` uses the registry.

---

## Dev / Prod Separation

The `generate_schema_name.sql` macro ensures:

| Target | Silver Dataset | Gold Dataset |
|---|---|---|
| `dev` (default) | `dbt_dev_silver` | `dbt_dev_gold` |
| `prod` | `silver` | `gold` |

Dev tables auto-expire in **7 days** (the `apply_dev_ttl` macro).

---

## Configuration Model

**Nothing is hardcoded.** All parameters flow via `.env` → `pydantic-settings` (`config.py`):

- GCS bucket, prefixes, dataset names
- IBGE product codes, BCB series
- GCP project, BQ location
- Authentication method (impersonation vs. keyfile)

Transferring to another GCP project = copy `.env.example`, adjust, and run `embrapa ingest all`.

---

## Security and Authentication

A **Service Account Impersonation** model (OAuth 2.0) with no distributed keyfiles:

- **`sa-secret-reader-prod`**: impersonation target for developers (dbt + queries)
- **`sa-data-pipeline-prod`**: ingestion pipelines (write GCS + BQ)
- **`sa-ai-agent-admin-prod`**: AI agents (BQ editor + GCS)

> The `sa-web-dashboard-prod` SA is the **runtime of the stateless dashboard on Cloud Run**. With Pushdown Computing it is scoped to **least privilege**: `roles/bigquery.dataViewer` **only on the `serving` dataset** (marts + `dim_code_industrialization_scd2`) — not on all of Gold — plus `roles/bigquery.jobUser` (project-level) to run the queries, and `roles/bigquery.dataEditor` **only on the `research_inputs` dataset** for the append-only curation `INSERT`. The dashboard sits **behind Cloud Run _direct_ IAP** as a **hard deploy requirement** — the Service runs with `run.googleapis.com/iap-enabled=true` + `--no-allow-unauthenticated` on its `*.run.app` URL (ingress `all`, **no external load balancer**: direct IAP is free and scale-to-zero, an LB would be a fixed cost), so that the `X-Goog-Authenticated-User-Email` header (the source of the auditable `edited_by`) cannot be forged. Details and the rationale for each control in [`docs/auth_architecture.md` § Dashboard ingress](docs/auth_architecture.md#dashboard-ingress--cloud-run-direct-iap-hard-requirement). It is the **live runtime SA of the deployed webapi Service** (`deploy/webapi/deploy.sh` deploys as this SA). **Looker Studio does not use this SA** — it consumes Gold via the end user's OAuth (an independent consumption path).

Full details in [`docs/auth_architecture.md`](docs/auth_architecture.md) and [`docs/iam_setup.md`](docs/iam_setup.md).

---

## CI/CD

### GitHub Actions (`ci.yml`)

Runs on every PR to `main` (three parallel jobs):
1. `ci` — `make lint` (Ruff check + format), `make test` (pytest, no GCP credentials), `dbt deps` + `dbt parse` (Jinja + ref/source validation without a warehouse), non-blocking `pip-audit`.
2. `frontend` — ESLint + Vitest over `frontend/` (Node-only, no GCP), non-blocking `npm audit`.
3. `sqlfluff` — SQL lint via the dbt templater (needs a real `dbt compile`, so it authenticates via keyless WIF; skipped on fork PRs).

### dbt build prod (`dbt-build-prod.yml`)

A push to `main` that touches `dbt/**`, `config.py` or the workflow file itself triggers a prod Silver/Gold build via Workload Identity Federation; a **twice-weekly schedule** (Mondays and Thursdays, 11:30 UTC trigger — GitHub starts it hours later, measured 3h35–9h58) also rebuilds prod so ingested Bronze reaches Silver/Gold/serving without a code push. It was daily until 2026-08-26: the build was 98.9% of the billed BigQuery bytes, mostly rebuilding identical inputs. For data that should not wait for the next slot (a backfill, a one-off ingest), dispatch it by hand: `gh workflow run dbt-build-prod.yml --ref main` — a plain build is enough, since every Silver/Gold model is `materialized='table'` (v1.108.80), rebuilt from the whole Bronze on every build. The repo variables `DBT_ENABLE_CURATION` and `DBT_ENABLE_FOREIGN_INFLATION` (both `true` in prod) are handed to dbt in ONE `--vars` mapping — dbt keeps only the last `--vars` flag, and until v1.88.4 the workflow passed one per variable, so the curation flag never arrived (harmless only because `dbt_project.yml` also defaults `enable_curation: true`; see [docs/operations_runbook.md](docs/operations_runbook.md)). Gold snapshots remain manual (`make dbt-build-prod-with-backup` locally, before release boundaries).

### Other workflows

- `dbt-source-freshness.yml` — daily Bronze staleness check against the dbt freshness thresholds.
- `doctor-weekly.yml` — `embrapa doctor` against production every Monday, as the read-only `sa-doctor-ci`; keeps one issue open while a check fails. Without the `GCP_DOCTOR_SERVICE_ACCOUNT` variable it skips with a notice ([docs/operations_runbook.md](docs/operations_runbook.md) § Weekly doctor).
- `geo-mesh-check.yml` — quarterly; one request to IBGE's Localidades roster checks that the vendored municipal mesh (`dbt/seeds/ibge_municipio_mesh.csv` + the per-UF GeoJSON under `frontend/public/geo/municipios/`) is still current, and opens an issue only when it diverged.
- `gitleaks.yml` — server-side secret scanning on every push/PR (full history).
- `ingestion-job-deploy.yml` — on a push to `main` that touches `src/embrapa_dashboard/**`, `pyproject.toml`, `uv.lock` or `deploy/ingestion/**`, builds the image and points the ingestion Cloud Run Job (`embrapa-ingest-all`) at it with `gcloud run jobs update --image`; before it, the Job ran a month-old image (the workflow's header has the incident).
- `release.yml` — on a `v*` tag, builds a versioned image to Artifact Registry and cuts the GitHub Release. Pointing the service at that image needs no rebuild (`gcloud run services update --image`, which keeps env, secrets and IAP) while Artifact Registry keeps it: the repositories keep the 20 newest images of each package ([docs/operations_runbook.md](docs/operations_runbook.md) § Artifact Registry spend). An older version is rebuilt from its tag with the workflow's manual run.
- `reconcile-reminder.yml` — monthly reminder issue; reconcile is operator-triggered, not a scheduled run.
- `webapi-deploy.yml` — on a push to `main` that touches `src/embrapa_dashboard/**`, `frontend/**`, `pyproject.toml`, `uv.lock` or `deploy/webapi/**`, builds the image and points the webapi Cloud Run Service (`embrapa-dashboard`) at it with `gcloud run services update --image`; env, secrets and the IAP annotations persist.

---

## Ingestion orchestration (Cloud Run Job + Cloud Scheduler)

The `embrapa ingest all` CLI is packaged as a **Cloud Run Job** — **not** a
Service. The distinction is deliberate:

| | **Job** (ingestion) | **Service** (webapi dashboard) |
|---|---|---|
| Nature | batch, ephemeral — runs to completion and stops | stateless, request-driven — scales to zero (min-instances=0, no provisioned/always-allocated CPU) |
| HTTP port | no | yes (Gunicorn) |
| Trigger | **Cloud Scheduler** (cron) | user request (behind IAP) |

A **Cloud Scheduler** triggers the Job **overnight** (e.g., a daily cron at a
low-contention time, outside the analysis window). Unattended
execution is safe because the current resilience already absorbs the
typical failures of a public source:

- **`tenacity`** via `core.http.http_retry_policy` (`stop_after_attempt(5)` +
  `wait_exponential` + drain under a wall-clock deadline) re-absorbs transients
  (HTTP 5xx, timeouts, slow-byte).
- **IBGE and BCB are delta by default** — IBGE re-fetches only recent years (from
  `latest_bronze_year - IBGE_DELTA_OVERLAP_YEARS`), BCB uses an overlap window;
  COMEX re-downloads only when the ETag changes; COMTRADE is resumable by daily quota.
  No leg re-pulls the entire history — re-running the Job is idempotent
  enough for a blind cron.
- A total failure emits an event (the basis for the ingestion failure-notification alert).

> **Artifacts** in [`deploy/ingestion/`](deploy/ingestion/): `Dockerfile` (the Job's
> image — distinct from the dashboard *Service*'s Dockerfile in `deploy/webapi/`),
> `cloudbuild.yaml`, `deploy.sh` (build + create/update the Job by reading the `.env`),
> `schedule.sh` (weekly batch trigger — nightly until 2026-08-28),
> `schedule_currency.sh` (daily BCB câmbio, the only source that advances every
> business day), `schedule_reconcile.sh` (monthly deep-refresh),
> `schedule_comtrade.sh` (monthly UN Comtrade backfill), `schedule_pam.sh` (monthly
> IBGE PAM trigger), `schedule_ppm.sh` (monthly IBGE PPM trigger) and `alert.sh`
> (failure alert).
> Shortcuts: `make ingest-job-deploy`, `make ingest-job-schedule`,
> `make ingest-job-reconcile-schedule`, `make ingest-job-comtrade-schedule`,
> `make ingest-job-pam-schedule`, `make ingest-job-ppm-schedule`, `make ingest-job-alert`. The actual deploy
> (running the scripts in the GCP project) is
> an operator step — the backend they invoke (`embrapa ingest all`) is already
> ready and is the same path tested locally. Note: `reconcile` is **operator-triggered**
> with a monthly reminder issue (`.github/workflows/reconcile-reminder.yml`), **not**
> wired as an active cron — `schedule_reconcile.sh` re-enables a monthly trigger on demand.

---

## Related Documentation

A complete index of all project documentation (root + `docs/`) is available in the [`README.md`](README.md#-documentation).
