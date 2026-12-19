"""Runtime settings loaded from environment / .env file."""

from __future__ import annotations

from datetime import UTC, datetime

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


def _current_year() -> int:
    return datetime.now(UTC).year


def _parse_code_label(raw: str) -> dict[str, str]:
    """Parse 'CODE:LABEL,CODE:LABEL' into {code: label}.

    Whitespace around items is ignored. Duplicate codes raise ValueError.
    """
    result: dict[str, str] = {}
    for item in raw.split(","):
        item = item.strip()
        if not item:
            continue
        if ":" not in item:
            raise ValueError(f"Expected 'CODE:LABEL', got {item!r}")
        code, label = item.split(":", 1)
        code, label = code.strip(), label.strip()
        if not code or not label:
            raise ValueError(f"Empty code or label in {item!r}")
        if not (code.isascii() and code.isdigit()):
            # SGS/NCM ids are ASCII-numeric; a non-numeric code usually means the
            # CODE:LABEL pair was transposed (e.g. 'IPCA:433' instead of
            # '433:IPCA'). `isascii()` also rejects unicode digits (fullwidth
            # '４３３', superscripts) that pass isdigit() but aren't valid ids.
            # Fail loudly here instead of downstream.
            raise ValueError(
                f"Series code must be numeric, got {code!r} in {item!r} "
                "(expected 'CODE:LABEL', e.g. '433:IPCA')"
            )
        if code in result:
            raise ValueError(f"Duplicate series code {code!r}")
        result[code] = label
    return result


def _require_code_lengths(
    mapping: dict[str, str], valid_lengths: set[int], kind: str
) -> dict[str, str]:
    """Raise if any code's digit-length is outside ``valid_lengths``.

    COMEX codes have fixed widths (NCM=8, HS heading=4, HS chapter=2). Without this
    check a misconfigured code — e.g. a 7-digit NCM — passes ``_parse_code_label``
    (numeric+ASCII only) but then matches ZERO rows in the ingest product filter
    (``client.py`` does an exact ``isin``), so the chunk is silently marked
    "skipped — no configured products". Fail loudly at config-load instead.
    """
    for code in mapping:
        if len(code) not in valid_lengths:
            expected = " or ".join(str(n) for n in sorted(valid_lengths))
            raise ValueError(
                f"{kind} code {code!r} has {len(code)} digits; expected {expected}. "
                "A wrong-width code silently matches no rows in the ingest filter."
            )
    return mapping


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # ─── GCP / GCS ────────────────────────────────────────────────────────────
    gcp_project_id: str = Field(..., description="GCP project that owns BigQuery + GCS")
    gcs_bucket: str | None = Field(default=None, description="Defaults to <project>-datalake")
    # Verbatim source extracts (two-phase ingestion): raw/<source>/<dataset>/...
    # Bronze derives from this; re-filtering never re-hits the source.
    gcs_raw_prefix: str = Field(default="raw")
    # "US" multi-region is a portable fallback; .env.example and
    # dbt/profiles.yml use the project's actual region (us-central1). Keep
    # BQ_LOCATION set so this default never silently disagrees with them.
    bq_location: str = Field(default="US")
    gcp_impersonation_sa: str | None = Field(
        default=None,
        description="SA email to impersonate via ADC (enterprise mode). "
        "Set to sa-secret-reader-prod@<project>.iam.gserviceaccount.com.",
    )

    # ─── BigQuery dataset / table names ───────────────────────────────────────
    bq_bronze_ibge_dataset: str = Field(default="bronze_ibge")
    bq_bronze_pam_dataset: str = Field(default="bronze_pam")
    bq_bronze_ppm_dataset: str = Field(default="bronze_ppm")
    bq_bronze_bcb_dataset: str = Field(default="bronze_bcb")
    bq_bronze_comex_dataset: str = Field(default="bronze_comex")
    bq_bronze_ibge_table: str = Field(default="sidra_t289_raw")
    bq_bronze_pam_table: str = Field(default="sidra_t5457_raw")
    # PPM spans two SIDRA tables → two Bronze tables in one dataset (Silver unions).
    bq_bronze_ppm_herd_table: str = Field(default="sidra_t3939_raw")
    bq_bronze_ppm_animal_table: str = Field(default="sidra_t74_raw")
    bq_bronze_bcb_inflation_table: str = Field(default="inflation_series_raw")
    bq_bronze_bcb_currency_table: str = Field(default="currency_series_raw")
    bq_bronze_comex_flows_table: str = Field(default="comex_flows_raw")
    # Foreign price indices (US CPI · euro-area HICP). Their own dataset: they are
    # neither BCB nor a banco — reference series that feed the deflation, like
    # bronze_bcb's inflation table, but from BLS/ECB. ONE table, two providers,
    # told apart by the `provider` column (Silver never guesses from the code).
    bq_bronze_foreign_dataset: str = Field(default="bronze_foreign")
    bq_bronze_foreign_inflation_table: str = Field(default="inflation_series_raw")
    bq_silver_dataset: str = Field(default="silver")  # consumed by dbt, not Python runtime
    # Un-prefixed name. dbt's generate_schema_name macro adds the dev prefix
    # (dev → dbt_dev_gold, prod → gold), so this must stay "gold". Also what
    # `backup-gold` / doctor read.
    bq_gold_dataset: str = Field(default="gold")

    # ─── IBGE ─────────────────────────────────────────────────────────────────
    ibge_table_id: str = Field(default="289")
    ibge_classification_id: str = Field(default="193")
    # The 2 SIDRA t289 variables silver_ibge_pevs pivots: 144 (quantidade) + 145
    # (valor). PEVS fetches v/all into Bronze, then Silver FILTERS to these two.
    # ⚠ NAME coupling: dbt/dbt_project.yml reads the SAME env vars —
    # `env_var('IBGE_VARIABLE_QUANTITY_CODE', '144')` / `..._VALUE_CODE`, '145')`.
    # Keep the key names AND defaults identical in both files: a typo drops that
    # variable from Silver, emptying the Gold column silently. `embrapa doctor`
    # checks this side against 144/145 (doctor._check_ibge_variable_codes), mirroring
    # PAM; nothing checks the dbt_project.yml side.
    ibge_variable_quantity_code: str = Field(default="144")
    ibge_variable_value_code: str = Field(default="145")
    # PEVS = EXTRACTIVE vegetal/forestry production. SIDRA t289/c193 codes:
    #   3405 Castanha-do-pará · 3435 Madeira em tora · 3434 Lenha ·
    #   3433 Carvão vegetal · 3450 Pinheiro brasileiro (Araucária, em tora) ·
    #   3403 Açaí (fruto, extractive). Cultivated crops (soja, milho, arroz,
    #   banana, mandioca, açaí cultivated) live in PAM, not here.
    # 3404 Castanha-de-caju (extractive) added 2026-08: the "Castanha-de-caju"
    # agrupamento existed in the catalog with ONLY comtrade codes and NO data at all —
    # an empty group in the dashboard. PEVS carries the extractive angle and PAM the
    # cultivated one, so the produto is now comparable across both, which is the point.
    ibge_product_codes: str = Field(default="3405,3435,3434,3433,3450,3403,3404")
    ibge_start_year: int | None = Field(
        default=None,
        description="None requires user to run `embrapa discover ibge-periods` first.",
    )
    ibge_end_year: int = Field(default_factory=_current_year)
    # Delta overlap (years). A routine `ingest ibge` (and `ingest all`) re-fetches
    # only from (latest Bronze year − this) forward — absorbing PEVS revisions of
    # recent years and picking up a newly published year — instead of re-pulling
    # the whole 1986→today window (a huge SIDRA request that can blow the slow-byte
    # deadline on an unattended Cloud Run job). `--full` ignores this; a cold
    # Bronze table also falls back to the full configured window.
    # ge=0: a NEGATIVE overlap would push the delta floor ABOVE latest_bronze_year,
    # skipping not-yet-absorbed recent years on a warm table (silent data gap).
    ibge_delta_overlap_years: int = Field(default=1, ge=0)

    # ─── IBGE PEVS · silvicultura (SIDRA table 291) ───────────────────────────
    # PEVS has TWO halves and t289 above is only the first. This is the second:
    # planted forest. It is the SAME survey and the SAME banco (`ibge_pevs`) —
    # `gold_pevs_production` discriminates the two with its `origem` column — so this
    # is deliberately NOT a new banco. See PLANS/silvicultura_source.md.
    #
    # Shares the `bronze_ibge` dataset with t289 (same source, same survey) but its own
    # TABLE and its own raw-zone segment (raw/ibge/silvicultura/), so a --from-raw replay
    # of one half can never pick up the other's archives.
    bq_bronze_silvicultura_table: str = Field(default="sidra_t291_raw")
    silvicultura_table_id: str = Field(default="291")
    silvicultura_classification_id: str = Field(default="194")
    # t291's variables: 142 (quantidade) + 143 (valor) — the analogues of t289's
    # 144/145. Fetched explicitly rather than v/all: the third series (1000143) is a
    # percentage share that Silver would have to filter out anyway.
    # ⚠ Same NAME coupling as PEVS: dbt/dbt_project.yml reads these env vars.
    silvicultura_variable_quantity_code: str = Field(default="142")
    silvicultura_variable_value_code: str = Field(default="143")
    # The three TOP-LEVEL products of c194. Their species/purpose children
    # (33247–33258: eucalipto / pinus / outras, papel e celulose / outras finalidades)
    # are SUBSETS that these three already sum — ingesting both levels is exactly how a
    # total silently doubles, so only the parents are taken.
    #   3455 Carvão vegetal (t) · 3456 Lenha (m³) · 3457 Madeira em tora (m³)
    # Same units as their t289 counterparts (3433/3434/3435), which is what lets the two
    # halves share one Gold table and one agrupamento.
    silvicultura_product_codes: str = Field(default="3455,3456,3457")
    silvicultura_start_year: int = Field(default=1986)
    silvicultura_end_year: int = Field(default_factory=_current_year)
    # Same rationale (and the same ge=0 guard) as ibge_delta_overlap_years above.
    silvicultura_delta_overlap_years: int = Field(default=1, ge=0)

    # ─── IBGE PAM (Produção Agrícola Municipal — SIDRA table 5457) ─────────────
    # The second IBGE/SIDRA source: ANNUAL crop production by municipality. Same
    # SIDRA client + two-phase Bronze as PEVS (see ibge/pam_pipeline.py), just a
    # different table/classification/products and its OWN Bronze + raw-zone segment
    # (dataset "pam"), so the two never collide on --from-raw replays.
    pam_table_id: str = Field(default="5457")
    # Classification 782 = "produto das lavouras temporárias e permanentes".
    pam_classification_id: str = Field(default="782")
    # CULTIVATED crops (PAM is annual ag production by municipality). SIDRA c782:
    #   40124 Soja · 40122 Milho · 40139 Café (Total) · 40106 Cana-de-açúcar ·
    #   40102 Arroz · 40136 Banana (cacho) · 40119 Mandioca · 45982 Açaí
    #   (cultivated — distinct from PEVS extractive açaí 3403). Café/cana are
    #   kept from the first cut though they're outside the core commodity list.
    # 40143 Castanha de caju + 40145 Coco-da-baía added 2026-08 (see ibge_product_codes).
    # 40330 "Caju" (the pseudofruit) is deliberately NOT included: it is a different produto
    # from the nut, and folding it into the "Castanha-de-caju" agrupamento would conflate
    # fruit with nut. It deserves its own agrupamento if a researcher wants it.
    # 40092 Abacaxi added 2026-08. SIDRA labels it "Abacaxi*" and the asterisk IS a unit
    # warning: IBGE counts abacaxi and coco-da-baía in mil frutos in EVERY year (the only two
    # asterisked products of table 5457, and the two IBGE's own note says "continuam a ser
    # pesquisados por unidade"), while the API labels both "Toneladas". The 2026-08 check
    # compared that label to the API, which proves nothing: the label is "Toneladas" even for
    # the fruits that were counted until 2000. Verified 2026-10-21 against IBGE's Anuário
    # Estatístico do Brasil 2023; both are COUNTS through the seed pam_count_unit_products
    # (family contagem, ×1000), never weight (test_pam_counted_pair_is_a_count_not_a_weight).
    # 40151 Laranja · 40152 Limão · 40271 Tangerina added 2026-10. Codes confirmed with
    # `discover ibge-products --table-id 5457`. Until 2000 IBGE counted these fruits (mil
    # frutos) and only from 2001 weighed them (t), while SIDRA labels every year "Toneladas":
    # the national quantity falls x0.16 / x0.12 / x0.19 between 2000 and 2001. The same break
    # sits in Banana (cacho), x10.9 the other way. silver_ibge_pam converts the counted years
    # with IBGE's own weight per fruit through the seed pam_fruit_unit_eras and marks them
    # `qty_is_estimated`; adding any of these codes WITHOUT that seed publishes a count as
    # tonnes (test_pam_fruit_products_have_a_unit_era pins the pairing). The seed carries ALL 17
    # fruits of IBGE's note (abacate, caqui, figo, goiaba, maçã, mamão, manga, maracujá,
    # marmelo, melancia, melão, pêra, pêssego beyond these four), so registering one of them
    # later needs no new seed row — only the product code, read from SIDRA 782 (the seed has
    # it). The detector alone would NOT have caught five of them (a step under 4x).
    pam_product_codes: str = Field(
        default=(
            "40124,40122,40139,40106,40102,40136,40119,45982,40143,40145,40092,40151,40152,40271"
        )
    )
    # Full PAM history (SIDRA 5457 runs to 1974). The monetary value is now
    # reform-correct via the historical_currency_factors join in silver_ibge_pam,
    # so pre-1994 years (Mil Cruzeiros/Cruzados/…) land in nominal R$ — no lean
    # floor needed. The END floats with the current year (like IBGE PEVS) so the
    # delta absorbs PAM's recent-year revisions and auto-picks-up a newly published
    # year; SIDRA simply returns no rows for years not yet published. The first
    # backfill is heavy — use `ingest ibge-pam --full` (or chunk it) once.
    pam_start_year: int | None = Field(default=1974)
    pam_end_year: int = Field(default_factory=_current_year)
    # Same delta semantics as IBGE PEVS (PAM also revises only recent years).
    pam_delta_overlap_years: int = Field(default=1, ge=0)
    # SIDRA variables to FETCH for PAM (the client requests only these, not v/all).
    # Table 5457 publishes 8 variables via v/all, but 3 are useless "percentual"
    # series — fetching all 8 inflates each (state, year) response past SIDRA's
    # per-request cell limit for a dense state (MG × 8 crops), making even a
    # 1-year backfill window impossible. These 5 are exactly the substantive ones
    # silver_ibge_pam keeps. MUST stay in sync with the dbt vars pam_variable_*
    # (dbt_project.yml): 8331 área plantada · 216 área colhida · 214 quantidade ·
    # 112 rendimento · 215 valor. `embrapa doctor` is the place for that parity check,
    # and has it (pam-variable-codes): each of the five must be listed here, checked
    # against its own copy of the dbt roles; nothing checks the dbt_project.yml side.
    pam_variable_codes: str = Field(default="8331,216,214,112,215")

    # ─── IBGE PPM (Pesquisa da Pecuária Municipal — SIDRA tables 3939 + 74) ────
    # The THIRD IBGE/SIDRA source: ANNUAL livestock survey by municipality. Unlike
    # PEVS/PAM (one SIDRA table each), PPM spans TWO tables with different measures,
    # ingested into two Bronze tables and unioned in silver_ibge_ppm (see
    # ibge/ppm_pipeline.py). Both tables run 1974→latest; END floats like PEVS/PAM.
    #
    # Table 3939 "Efetivo dos rebanhos" — herd HEADCOUNT, a STOCK with NO value.
    # Classification 79 (tipo de rebanho). Variable 105 (Cabeças). The herd codes
    # EXCLUDE the subset categories 32795 (Suíno - matrizes) and 32793 (Galináceos
    # - galinhas): both are SUBSETS of their "- total" parent, so summing a national
    # headcount across products would double-count them.
    ppm_herd_table_id: str = Field(default="3939")
    ppm_herd_classification_id: str = Field(default="79")
    ppm_herd_product_codes: str = Field(default="2670,2675,2672,32794,2681,2677,32796,2680")
    ppm_herd_variable_codes: str = Field(default="105")

    # Table 74 "Produção de origem animal" — milk/eggs/honey/wool, a FLOW with value.
    # Classification 80 (tipo de produto de origem animal). Variables 106 (quantity,
    # unit varies by product: Mil litros / Mil dúzias / Quilogramas) + 215 (Valor da
    # produção, Mil Reais 1994+). The 1000215 "percentual do total geral" series is
    # intentionally EXCLUDED (a derived share, not a substantive measure — like PAM).
    ppm_animal_table_id: str = Field(default="74")
    ppm_animal_classification_id: str = Field(default="80")
    ppm_animal_product_codes: str = Field(default="2682,2685,2686,2687,2683,2684")
    ppm_animal_variable_codes: str = Field(default="106,215")

    # Both PPM tables run 1974→2024 today; END floats with the current year (like
    # PEVS/PAM) so the delta absorbs recent-year revisions and auto-picks-up a newly
    # published year. Same delta semantics as PEVS/PAM (PPM also revises only recent
    # years). The first backfill is heavy — use `ingest ibge-ppm --full` once.
    ppm_start_year: int | None = Field(default=1974)
    ppm_end_year: int = Field(default_factory=_current_year)
    ppm_delta_overlap_years: int = Field(default=1, ge=0)

    # ─── Catalog-driven ingestion (Curadoria as source of truth) ──────────────
    # When TRUE, the IBGE/SIDRA pipelines resolve their product-code list from the
    # editable Curadoria catalog (research_inputs.produto_catalog_log, active rows
    # per banco) instead of the *_product_codes env fields — making the "Cadastro
    # de produtos" admin view the single source of truth for WHAT is ingested. The
    # engineering metadata (table/classification/variable ids, delta windows) stays
    # here regardless. Default FALSE keeps the current env-driven behaviour, so the
    # inversion is a one-flag, fully reversible cutover: flip it per environment
    # only after `embrapa catalog-seed-from-env` + a green `embrapa doctor` parity
    # check. Even when TRUE the resolver ALWAYS falls back to the env codes if the
    # catalog is absent/empty/unreachable, so a missing catalog never breaks a run.
    catalog_authoritative_ingestion: bool = Field(default=False)
    # Safety cap for the catalog-driven resolver: if the catalog resolves MORE than
    # this many codes for a single banco, the resolver refuses it (logs + falls back
    # to the env codes) instead of firing an accidental huge/expensive SIDRA pull —
    # a fat-finger guard, since a researcher edit now drives the nightly job. Well
    # above the real ~6-8 codes per banco, below a runaway. ge=1.
    catalog_resolver_max_codes: int = Field(default=500, ge=1)

    # ─── BCB ──────────────────────────────────────────────────────────────────
    bcb_inflation_series: str = Field(default="433:IPCA,189:IGPM,190:IGPDI")
    # The 3 series codes the Gold pivot wires into val_real_{ipca,igpm,igpdi}_*.
    # dbt reads each via env_var(); each MUST appear in bcb_inflation_series or
    # the matching Gold columns silently come out NULL. `embrapa doctor`
    # validates this (see doctor._check_inflation_pivot_codes).
    #
    # ⚠ NAME coupling: these three env-var NAMES are read INDEPENDENTLY here and in
    # dbt/dbt_project.yml — `env_var('BCB_INFLATION_SERIES_IPCA_CODE', '433')` etc. The
    # literal key names AND the hardcoded fallbacks (433/189/190) must stay identical in
    # both files. Renaming a key in only one place makes dbt silently fall back to its
    # default while config.py reads the new name — a divergence doctor's value-check
    # won't catch. Change both files together.
    bcb_inflation_series_ipca_code: str = Field(default="433")
    bcb_inflation_series_igpm_code: str = Field(default="189")
    bcb_inflation_series_igpdi_code: str = Field(default="190")
    # Daily PTAX "venda" rates (BRL per foreign unit): SGS 1 = USD, 21619 = EUR.
    # The Gold deflation averages these per year (PEVS) / per month (COMEX), so a
    # daily series is the most accurate base. The previous 3694/4393 were
    # wrong: 3694 is annual and 4393 is not a BRL-per-unit FX rate at all.
    bcb_currency_series: str = Field(default="1:USD,21619:EUR")
    # Every configured inflation/FX series is ingested from this single start year: 1974,
    # the first reference year of PAM/PPM (v1.81.0). It was 1980 until then, which cut
    # IGP-DI (SGS 190, monthly since 1944) at the same year IPCA starts — so PAM/PPM had
    # no corrected value at all in 1974–1979, though IGP-DI alone can deflate them. The
    # series that start later answer 404 for the windows before they exist and the client
    # skips those windows (IPCA 1980, PTAX-USD 1984, IGP-M 1989, PTAX-EUR 1999). The delta
    # ingest never rewinds this far: lowering it takes one `ingest bcb-inflation --full`.
    bcb_start_year: int = Field(default=1974)
    bcb_end_year: int = Field(default_factory=_current_year)

    # ─── Foreign inflation (US CPI · euro-area HICP) ───────────────────────────
    # A value in US$ or € is corrected by the inflation of ITS OWN economy — never by a
    # Brazilian index. The three BCB series above answer "what is this worth in R$ of
    # today"; these two answer "what is this worth in US$/€ of today", which is a
    # different question and, for the customs bancos (whose source value IS US$), the
    # only one that never passes through an exchange rate at all.
    #
    # Providers are the PRIMARY publisher of each index, matching the project's rule of
    # going to the source (IBGE, BCB, MDIC, UN):
    #   • CPI-U  — US Bureau of Labor Statistics, series CUUR0000SA0 (all items, US city
    #     average, NOT seasonally adjusted — the published index, monthly since 1913).
    #   • HICP   — ECB Data Portal, series HICP.M.U2.N.000000.4D0.INX (euro area changing
    #     composition, all items, index 2025=100, monthly since 1996-01).
    #     The ECB FROZE its older `ICP` dataflow at 2025-12 — all 458 euro-area series in
    #     it stop there — and carries on in the `HICP` dataflow, rebased 2025=100
    #     (measured 2026-09-23: the old/new ratio is a constant 1.2873 across 2024-12 →
    #     2025-12, i.e. the same index rescaled). The old key still answers 200, with
    #     data, for any window up to 2025 — nothing fails; the deflator just stops
    #     advancing. `embrapa doctor` now checks each series' LATEST observation.
    # Both are INDEX LEVELS, not the monthly % change the SGS series carry, so Silver
    # uses them directly instead of chain-linking them (see silver_foreign_inflation).
    #
    # ⚠ NAME coupling, same as BCB_INFLATION_SERIES_*_CODE above: these two env-var NAMES
    # and their defaults are read INDEPENDENTLY here and in dbt/dbt_project.yml
    # (`env_var('FOREIGN_INFLATION_CPI_CODE', …)`). Change both files together, or dbt
    # silently pivots on the default while config.py reads the new value — a drift that
    # `embrapa doctor` (foreign-inflation-codes) does not see: it reads only this side.
    foreign_inflation_cpi_code: str = Field(default="CUUR0000SA0")
    foreign_inflation_hicp_code: str = Field(default="HICP.M.U2.N.000000.4D0.INX")
    # BLS public API. The keyless v1 GET IGNORES startyear/endyear and always answers
    # the latest three years (measured 2026-09-23: a 1990-1995 request returned
    # 2024-2026). So keyless, a delta run works — its window IS the recent years — but
    # a backfill cannot: the 2026-09-14 "full" run stored the same 32 months six times,
    # once per window. A key upgrades the call to v2, which honours the window (20-year
    # windows, 500 requests/day of the KEY's own quota). The client refuses a window
    # whose answer falls entirely outside it, so the keyless backfill now fails loudly.
    bls_api_base_url: str = Field(default="https://api.bls.gov/publicAPI")
    bls_api_key: str = Field(default="")
    # ECB Data Portal (SDMX REST). Keyless. The series key's FIRST dot-segment is the
    # dataflow (HICP) and the rest is the series within it — the client splits it.
    ecb_api_base_url: str = Field(default="https://data-api.ecb.europa.eu/service/data")
    # Same start year as the BCB series: the deflator window has to cover the data
    # window, and a provider answers with whatever part of it exists (CPI reaches back
    # to 1913, HICP only to 1996 — the client keeps the empty early windows silent).
    foreign_inflation_start_year: int = Field(default=1974)

    # ─── COMEX (MDIC Comex Stat bulk CSV) ─────────────────────────────────────
    # MDIC moved the files from balanca.economia.gov.br (leaf certificate EXPIRED) to
    # balanca.mdic.gov.br (measured 2026-10-21). The new host also omits its intermediate,
    # which comex/_ca.py vendors, so verification stays ON.
    comex_csv_base_url: str = Field(
        default="https://balanca.mdic.gov.br/balanca/bd/comexstat-bd/ncm"
    )
    # The banco's TABLE id, which closes the trio `(banco, tabela, código)` in the
    # single-table bancos too. COMEX and COMTRADE do not come from SIDRA, so they have no
    # official id: these are PROJECT names, chosen to be stable and readable.
    #
    # Why give an id to a banco with a single table instead of leaving it NULL: the trio
    # becomes the key in EVERY banco, so every identity function has ONE shape, with no
    # "this banco has a table / that one does not" branch. The symmetry is the point: that
    # branch is what kept the rule from propagating (v1.46.1, v1.46.5 and the seven
    # findings in docs/audits/chave_produto_audit_2026-08-30.md).
    #
    # PEVS (289/291), PPM (3939/74) and PAM (5457) use the real SIDRA id; only these two
    # are invented.
    #
    # SHORT on purpose (`ncm`, not `comex_ncm`): the banco already sits beside it in the
    # key and on screen, so the prefix repeated its neighbour, and `comex_ncm` did not fit
    # the Tabela column of the Cadastro de produtos screen, sized for an id like `3939`:
    # 199 of the 234 rows overflowed and the row grew from 56 to 76px (measured
    # 2026-08-31). In `(comex, ncm, 20079921)` the middle term is not redundant. Do NOT
    # confuse it with the SEEDS `comex_ncm` / `comtrade_hs`, the code-description tables,
    # which have nothing to do with this id.
    comex_table_id: str = Field(default="ncm")
    # Which flows to ingest — closed domain {export, import}, mapped to the
    # EXP_/IMP_ file prefixes by the client.
    comex_flows: str = Field(default="export,import")
    # CODE:LABEL of full 8-digit NCMs to keep regardless of chapter. Codes verified
    # against the official Siscomex NCM table (Res. Gecex 812/2025). Used ONLY for
    # commodities whose HS4 heading is NOT clean (would pull unrelated products):
    #   castanha — 0801 also holds coconut + cashew, so the exact Brazil-nut leaves
    #     (the MDIC NCM already reports 08012100/08012200 across the whole 1997+
    #     series — no pre-split code needed here, unlike COMTRADE's international HS);
    #   açaí/cupuaçu — only the dedicated "purê" leaves (2007.99.21/.26) are
    #     isolable (the generic fruit buckets mix dozens of fruits → omitted);
    #   mandioca — its forms span 0714 (also other roots) / 1106 / 1108 / 1903, so
    #     the exact leaves (these are stable across NCM revisions).
    # Commodities with a CLEAN heading (soja, milho, arroz, banana) use
    # comex_heading_codes instead — that captures EVERY NCM under the heading across
    # all revisions (the MDIC bulk reports each year under the NCM then in force —
    # e.g. soja is 12010090 pre-2017, not 12019000), giving complete history.
    comex_ncm_codes: str = Field(
        default=(
            "08012100:castanha_com_casca,08012200:castanha_sem_casca,"
            "20079921:acai_pure,20079926:cupuacu_pure,"
            "07141000:mandioca_raiz,11062000:mandioca_farinha,"
            "11081400:mandioca_fecula,19030000:tapioca,"
            "14011000:bambu_cestaria,20059100:bambu_brotos,"
            # Coco + castanha de caju (2026-08). Leaves, not the 0801 heading: that
            # heading also holds castanha-do-pará, already listed explicitly above.
            #
            # The three SH6-080111 leaves are one produto across a revision, and the
            # direction is CONSOLIDATION, not a split: 08011110 (secos sem casca) and
            # 08011190 (outros secos) both run 1997-2014 and stop, while 08011100
            # (cocos secos/dessecados) carries it from 2015 on. Ingesting only the two
            # retired codes — as this first shipped — made coco dessecado end in 2014
            # and silently vanish. All three are ingested and the seed maps the retired
            # pair onto 08011100 (a merge has an unambiguous target, unlike a split).
            "08011100:coco_seco,08011110:coco_seco_sem_casca,08011190:coco_seco_outros,"
            "08011200:coco_endocarpo,08011900:coco_fresco,"
            "08013100:caju_com_casca,08013200:caju_sem_casca,"
            # Laranja, limão, tangerina e abacaxi (2026-10), with the PAM crops of the same
            # names. EXPLICIT leaves, never the 0805/0804/2009 headings: 0805 also holds
            # toranja and "outros citros", 0804 tâmaras/figos/abacates/mangas, and 2009 every
            # juice there is — none of them in the PAM. The codes were read off the UNFILTERED
            # raw archive (every NCM, 1997-2026), not from the current table, because the NCM
            # was revised and a code retired by a revision is still in the history:
            #   laranja   08051000 (stable) + suco 20091100 / 20091200 (desde 2002) / 20091900
            #   tangerina 08052000 (until 2016) -> SPLIT in 2017 into 08052100 mandarinas,
            #             08052200 clementinas and 08052900 outros. A split has no single
            #             successor, so there is NO comex_ncm_succession row: all four are
            #             members of the same agrupamento and the series is continuous by it.
            #   limão     08053000 (1997-2008) and 08055000 (2002-) COEXIST for six years — two
            #             codes in use at once, not a renumbering, so no succession either.
            #   abacaxi   08043000 (stable)
            # The juice is a PROCESSED product: it joins the agrupamento of its fruit, and the
            # industrialization level (Curadoria) is what keeps it apart from the fresh fruit.
            "08051000:laranja_fresca,20091100:suco_laranja_congelado,"
            "20091200:suco_laranja_nao_congelado,20091900:suco_laranja_outros,"
            "08052000:tangerina_ate_2016,08052100:tangerina_mandarina,"
            "08052200:tangerina_clementina,08052900:tangerina_outros,"
            "08053000:limao_ate_2008,08055000:limao_lima,"
            "08043000:abacaxi_fresco"
        )
    )
    # CODE:LABEL of 2-digit HS chapters to keep wholesale. Empty by default —
    # madeira moved to explicit 4-digit headings (see comex_heading_codes) to drop
    # manufactured-wood articles (móveis/marcenaria) that polluted the whole-chapter
    # scope and are not comparable to PEVS extractive output.
    # Bambu (2026-08): registered in the Curadoria catalog and ingested by EXPLICIT NCM,
    # not by heading. Each bamboo HS6 has a single NCM (no Brazilian subdivision), and
    # the headings would be too broad: 1401 drags in rattan/wicker/rush, and 2005 would
    # bring in the rest of its heading (other preserved vegetables). Scope = agricultural
    # raw material only (bamboo for basketry + edible shoots); bamboo manufactures
    # (furniture, flooring, utensils, pulp) stay OUT, for the same reason madeira dropped
    # the whole chapter.
    comex_chapter_codes: str = Field(default="")
    # CODE:LABEL of 4-digit HS headings (prefix match on NCM[:4]) — captures EVERY
    # 8-digit NCM under the heading across all NCM revisions (so a code retired by a
    # revision is still ingested; retired→current is then normalized in silver via
    # comex_ncm_succession). Wood (raw/primary forms only): 4401 lenha/resíduos ·
    # 4402 carvão · 4403 toras · 4407 serrada. Clean-heading commodities: 0803
    # banana · 1005 milho · 1006 arroz · 1201 soja (grão) · 1507 soja (óleo) ·
    # 2304 soja (farelo). Each heading contains ONLY its commodity.
    comex_heading_codes: str = Field(
        default=(
            "4401:madeira_lenha_residuos,4402:madeira_carvao,"
            "4403:madeira_tora,4407:madeira_serrada,"
            "0803:banana,1005:milho,1006:arroz,"
            "1201:soja_grao,1507:soja_oleo,2304:soja_farelo"
        )
    )
    comex_start_year: int = Field(default=1997)
    comex_end_year: int = Field(default_factory=_current_year)

    # ─── UN COMTRADE (global trade, keyed API) ────────────────────────────────
    # Free registered subscription key — read from .env, never committed. Empty
    # means "not configured" (doctor warns; ingest errors with a clear message).
    comtrade_api_key: str = Field(default="")
    comtrade_api_base_url: str = Field(default="https://comtradeapi.un.org/data/v1/get")
    bq_bronze_comtrade_dataset: str = Field(default="bronze_comtrade")
    bq_bronze_comtrade_flows_table: str = Field(default="comtrade_flows_raw")
    # See `comex_table_id`: the banco's TABLE id, a PROJECT name (COMTRADE is not SIDRA),
    # so that the trio `(banco, tabela, código)` holds in all five bancos.
    comtrade_table_id: str = Field(default="hs")
    # HS code prefixes to keep (CODE:LABEL) — mirror the COMEX scope so Brazil can
    # be compared against the world for the same commodities. These are the SCOPE
    # codes; the ingest expands each to its 6-digit HS leaves via the public HS
    # reference (Comtrade returns data only at the requested code level). Prefixes
    # of any length work (client.list_hs6_codes does startswith). açaí and cupuaçu
    # have NO isolable HS6 (the purê falls in the mixed 200799 bucket) so they are
    # deliberately absent here.
    #
    # FULL-HISTORY (retired codes): the public HS reference is COMBINED across
    # revisions, so a 4-digit prefix already enumerates BOTH the current and the
    # retired 6-digit leaves under it — banana 0803 → {080300 (pre-HS2012), 080310,
    # 080390}; soja 1201 → {120100, 120110, 120190}; wood 4401/4403/4407 → the old
    # AND new ch.44 leaves. The ONLY retired code a prefix misses is castanha's
    # 080120 (pre-HS2007), because castanha is narrowed to the exact 080121/080122
    # leaves (the bare 0801 would also pull coconut + cashew) — so 080120 is added
    # explicitly below. Retired codes are then TRANSLATED to their current
    # equivalent in silver_comtrade_flows (comtrade_hs_succession seed), so the Gold
    # / serving / dashboard only ever expose current codes.
    comtrade_cmd_codes: str = Field(
        default=(
            "080121:castanha_com_casca,080122:castanha_sem_casca,"
            "080120:castanha_historica,"
            "4401:madeira_lenha_residuos,4402:madeira_carvao,"
            "4403:madeira_tora,4407:madeira_serrada,"
            "0803:banana,"
            "071410:mandioca_raiz,110620:mandioca_farinha,"
            "110814:mandioca_fecula,190300:tapioca,"
            "1201:soja_grao,150710:soja_oleo_bruto,150790:soja_oleo_refinado,"
            "230400:soja_farelo,"
            "1005:milho,"
            "1006:arroz,"
            # Bambu — the HS6 twins of the NCMs in comex_ncm_codes (140110 basketry /
            # 200591 shoots), so the same "Bambu" agrupamento crosses both trade sources.
            "140110:bambu_cestaria,200591:bambu_brotos,"
            # Coco + castanha de caju — the HS6 twins of the NCMs in comex_ncm_codes.
            "080111:coco_seco,080112:coco_endocarpo,080119:coco_fresco,"
            "080131:caju_com_casca,080132:caju_sem_casca,"
            # Laranja, limão, tangerina, abacaxi + suco de laranja (2026-10): the HS6 twins of
            # the NCMs above, listed as 6-digit leaves (NOT the 0805/0804/2009 prefixes, which
            # would pull toranja, "outros citros" and every other juice). 080520 (mandarinas,
            # before it was split into 080521/22/29) and 080530 (limões e limas, retired) are the
            # codes a reporter used in the older HS revisions; they are in the scope so those
            # reporter-years are not lost. Confirmed to expand to exactly themselves in the UN
            # HS reference (client.list_hs6_codes). A widened scope back-fills by itself: the
            # raw archive records its cmd_scope and the pipeline re-fetches the settled years
            # for the codes added (_codes_added_since) — quota permitting, over the next runs.
            "080510:laranja_fresca,200911:suco_laranja_congelado,"
            "200912:suco_laranja_nao_congelado,200919:suco_laranja_outros,"
            "080520:tangerina_historica,080521:tangerina_mandarina,"
            "080522:tangerina_clementina,080529:tangerina_outros,"
            "080530:limao_historico,080550:limao_lima,"
            "080430:abacaxi_fresco"
        )
    )
    # Flow codes (UN Comtrade flowCode). TOTALS-ONLY design (2026-07): only the two
    # direction TOTALS are ingested — X=export (grand total, INCLUDES its DX/RX
    # sub-flows) and M=import (grand total, INCLUDES FM/RM/MIP…). The sub-flows
    # (RX/RM/DX/FM/…) are deliberately NOT requested: they are subsets of X/M, so
    # summing them alongside X/M double-counts. Keeping only the totals makes every
    # country's data homogeneous (all report X/M) — see the totals-only rationale on
    # comtrade_customs_code below and the frozen "tipo de mercado" memory.
    comtrade_flows: str = Field(default="X,M")
    # Customs procedure (UN Comtrade customsCode) to pull. TOTALS-ONLY: request ONLY
    # the aggregate C00 ("todos os regimes / total"). Most reporters (Brazil: 100%)
    # provide ONLY C00; where a reporter also breaks C00 into per-regime rows (C01…),
    # C00 = Σ(breakdowns), so keeping only C00 is lossless for the total and avoids the
    # C00-vs-breakdown double-count. This also FREEZES the "tipo de mercado" feature:
    # with no customs-procedure detail in the base, there is nothing to classify. Empty
    # string ⇒ omit the filter (pull every customsCode — the pre-2026-07 behaviour).
    # silver_comtrade_flows also hard-filters customs_code = C00, so this is a
    # download-reduction knob, not the correctness guarantee.
    comtrade_customs_code: str = Field(default="C00")
    # Reporters to pull ("all" = every reporting country, expanded by the client
    # from the Comtrade Reporters reference; or a comma list of M49 codes). The
    # keyed endpoint rejects "all" literally, so the client enumerates and batches.
    # DEFAULT = "all" (2026-07): every reporter × ALL partners, so the base carries the
    # complete bilateral matrix (Brazil's own trade AND the mirror — what every partner
    # declares about Brazil — AND world market-share). Duplication is guarded downstream:
    # the serving readers reporter-pin (never sum a country's exports AND another's
    # imports of the same trade), Silver drops the World partner + keeps only the
    # customs/flow/mode totals, and latest-batch dedup replaces re-published years. A
    # global pull is expensive/slow (multi-day, quota-bounded) — see
    # docs/comtrade_world_backfill.md; narrow to "76" (Brazil) for a cheap partial pull.
    comtrade_reporters: str = Field(default="all")
    # ISO-A3 of the reporter treated as "home" (Brazil) when the serving layer
    # splits Brazil's own trade from the world total — COMTRADE ingests ALL
    # reporters, so this filter is applied at query time (serving), never at
    # ingestion. Backs crossSeries: exp_value/imp_value filter to this reporter;
    # world_exp sums over all reporters.
    comtrade_brazil_iso: str = Field(default="BRA")
    # History window. START = 2000 (2026-07 decision): the all-reporters × all-partners
    # totals-only base is anchored at the year-2000 boundary — earlier years add little
    # for a homogeneous cross-country panel and multiply the (already multi-day) global
    # pull. The END floats with the current year (the pipeline always re-fetches the
    # latest year — Comtrade revises it — and lands an empty sentinel for past years with
    # no data so they resume-skip without re-billing quota). Retired pre-revision codes
    # are fetched (the combined HS reference enumerates them under the 4-digit prefixes,
    # plus the explicit castanha 080120) and then mapped to their current equivalent in
    # silver_comtrade_flows — see comtrade_cmd_codes above. silver_comtrade_flows also
    # floors reference_year at var('comtrade_min_year', 2000) — keep the two in sync.
    comtrade_start_year: int = Field(default=2000)

    # `doctor`'s per-source freshness tolerance, in reference YEARS, for sources whose
    # gold_source_metadata.cadence is 'annual'. Default 2 = one full year of slack beyond
    # the ~1yr publication lag these sources already carry (IBGE publishes a reference year
    # roughly a year later), so a source only trips after a publication window has passed
    # WITHOUT the new year arriving. Lower it to tighten, raise it for a slower publisher.
    source_freshness_annual_slack_years: int = Field(default=2, ge=1)

    # The same tolerance for a 'monthly' source, in MONTHS off gold_source_metadata.
    # period_end. Its own setting because the annual one cannot serve: measured in years, a
    # monthly source that stalled mid-year still reports the current year_end and only
    # trips in January of the year AFTER next — 13 to 24 months late. Default 3 covers
    # COMEX's real publication lag (MDIC releases a month at ~D+30, and the ETag-gated
    # re-download adds slack) with room for one missed release.
    source_freshness_monthly_slack_months: int = Field(default=3, ge=1)

    # Grace added to each source's own `IngestSpec.cadence_days` before `doctor` calls a
    # missing heartbeat overdue. 3 days absorbs one skipped run plus clock drift on every
    # cadence: a daily source trips at 4 days, a weekly one at 10, a monthly one at 34.
    heartbeat_slack_days: int = Field(default=3, ge=1)
    comtrade_end_year: int = Field(default_factory=_current_year)
    # How many recent years (at/below comtrade_end_year) get RE-FETCHED on every run so
    # late reporter submissions and revisions are absorbed. UN Comtrade reporters file an
    # annual year with a ~1-2y lag, so a year fetched early lands with only a few of its
    # reporters present (a NON-empty but incomplete raw); without re-fetching that year the
    # other reporters' later submissions — and any revision to the early ones — are frozen
    # out forever (COMTRADE is also excluded from `reconcile`, so this window is the ONLY
    # convergence path). The re-fetch covers real AND empty raws within the window; older
    # years beyond it are settled and resume-skip. Set ≥ the true publication lag; 0 disables.
    comtrade_recent_refetch_years: int = Field(default=2)

    # ─── Cold-storage backup ──────────────────────────────────────────────────
    # `embrapa doctor` warns when the most recent gs://${GCS_BUCKET}/backups/
    # snapshot is older than this. Default 14d matches a typical bi-weekly
    # release cadence — bump it for projects that ship monthly.
    backup_staleness_days: int = Field(default=14)

    # `embrapa backup-gold` lists the Gold dataset and snapshots every table
    # whose name starts with this prefix. "gold_" matches every dbt-produced
    # Gold table while excluding ad-hoc / temp exploration tables.
    backup_gold_prefix: str = Field(default="gold_")

    # ─── Serving layer / dashboard data access ────────────────────────────────
    # Pre-aggregated marts + the SCD2 curation view the dashboard BFF (the Flask
    # webapi serving the React SPA) reads via Pushdown Computing. Un-prefixed
    # name (dbt's generate_schema_name adds the dev prefix: dev →
    # dbt_dev_serving, prod → serving). Point the deployed dashboard at
    # "serving"; a developer testing against dev data sets it to
    # "dbt_dev_serving".
    bq_serving_dataset: str = Field(default="serving")
    # Append-only researcher curation inputs (written by the dashboard, not dbt).
    bq_research_inputs_dataset: str = Field(default="research_inputs")
    # Per-CODE industrialization log — the primary curation grain. Backs
    # dim_code_industrialization_scd2 + the value-added analysis (COMEX exports
    # split by the curated 8-level Commodity → Manufaturado scale).
    bq_code_industrialization_log_table: str = Field(default="code_industrialization_log")
    # (customs procedure × flow) market-nature log — the SECOND curation grain,
    # reverted from the comtrade_market_nature seed (v1.9.0) back to the researcher-
    # editable matrix. Backs dim_flow_market_scd2, LEFT JOINed into
    # serving_comtrade_annual.market_nature (the "Tipo de mercado" filter + the
    # "Finalidade econômica" analysis).
    bq_flow_market_log_table: str = Field(default="flow_market_log")
    # ─── User feedback ("Reportar problema") ──────────────────────────────────
    # Append-only feedback/issue reports (bug/dúvida/sugestão) written by ANY
    # IAP-authenticated user, in the research_inputs dataset (auto-created on first write).
    bq_feedback_log_table: str = Field(default="feedback_log")
    # "Loop fechado": when BOTH are set, each report is ALSO opened as a GitHub issue
    # (best-effort — a failure never blocks/loses the BigQuery write). Repo as
    # "owner/name"; the token needs issues:write and comes from the env/Secret Manager,
    # NEVER committed. Leave both unset to keep feedback BigQuery-only.
    feedback_github_repo: str | None = Field(default=None)
    feedback_github_token: str | None = Field(default=None)
    # Per-author cooldown (seconds) on POST /api/feedback — debounces double-click duplicates
    # and basic abuse (audit SEC-2). 0 disables the throttle.
    feedback_cooldown_seconds: int = Field(default=5)

    # ─── Cache (flask-caching) ────────────────────────────────────────────────
    # SimpleCache (per-instance) scales to N Cloud Run instances for free: marts
    # converge within cache_default_timeout (nightly data), and the curation read
    # uses a SHORT TTL (cache_classification_timeout) so cross-instance staleness
    # is bounded — eventual consistency, no shared Redis. CACHE_TYPE=RedisCache +
    # CACHE_REDIS_URL is optional, only for *instant* cross-instance consistency
    # (see src/embrapa_dashboard/serving/cache.py).
    cache_type: str = Field(default="SimpleCache")
    cache_default_timeout: int = Field(default=600, description="Seconds; mart read TTL.")
    # Short TTL for the curation classification read; gateway.py reads the same
    # env var (CACHE_CLASSIFICATION_TIMEOUT) at decoration time. Keep it small —
    # it's the bound on cross-instance staleness that makes multi-instance free.
    cache_classification_timeout: int = Field(default=30, description="Seconds; curation read TTL.")
    cache_redis_url: str | None = Field(default=None)
    # Author email used when the IAP header is absent (local dev only). Leave
    # unset in production — IAP always supplies the header, and an unset fallback
    # makes an un-attributed write fail loudly instead of writing 'unknown'.
    dev_author: str | None = Field(default=None)
    # IAP backend audience for verifying the signed X-Goog-IAP-JWT-Assertion.
    # When SET (production behind IAP), the curation author is taken from the
    # cryptographically verified JWT, not the spoofable plaintext email header —
    # a direct request to the backend can no longer forge the audit author. With
    # the prod posture (Cloud Run DIRECT IAP) the value is the Cloud-Run-resource
    # audience code (Console → Security → IAP → ⋮ → "Get JWT audience code"); only
    # the future external-LB topology would use the backendServices form
    # /projects/<PROJECT_NUMBER>/global/backendServices/<BACKEND_SERVICE_ID>.
    # Leave UNSET for local dev (no IAP): the plaintext header + dev_author
    # path is used. See src/embrapa_dashboard/serving/iap.py.
    iap_audience: str | None = Field(default=None)

    # ─── Authorization + serving-path cost ceiling ────────────────────────────
    # Attribute editor ALLOWLIST — authorization (may you curate), distinct from IAP
    # authentication (who you are). NON-EMPTY → only these emails may POST a
    # curation edit (others get 403); EMPTY (default) preserves current behaviour:
    # any IAP-authenticated caller may curate. ATTRIBUTE_EDITORS_ALLOWED_EMAILS=a@x,b@y.
    attribute_editors_allowed_emails: str = Field(default="")
    # Attribute editor allowlist TABLE (research_inputs.<this>) — the Console-managed
    # alternative to the env var above: add/remove attribute editors by INSERT/DELETE rows
    # in the BigQuery Console, no redeploy. The effective allowlist is the UNION of
    # this table and ATTRIBUTE_EDITORS_ALLOWED_EMAILS; if BOTH are empty/absent, any
    # IAP-authenticated caller may curate (current behaviour). Auto-created.
    bq_attribute_editors_table: str = Field(default="attribute_editors")
    # Operator-editable banco metadata OVERRIDES (research_inputs.<this>) — the
    # Console-managed way to change a banco's maturity stage / note / planned date /
    # coverage labels WITHOUT a rebuild+redeploy of the SPA. Sparse: a row overrides
    # only the columns it sets; NULL columns (or no row) fall back to the registry
    # default (registries.py / bancos.js), which stays the source of truth. The API
    # merges it into /api/source-meta with the short curation TTL, so a flip like
    # beta→estavel reflects within cache_classification_timeout. Auto-created.
    bq_banco_metadata_table: str = Field(default="banco_metadata")
    # One row per ingest RUN (see ingestion_heartbeat.py) — the signal that separates
    # "the trigger never fired" from "it fired and the source had nothing new".
    bq_heartbeat_table: str = Field(default="ingestion_heartbeat")
    # ─── Curadoria (catalog — what enters/exits the dashboard) ────────────────
    # Append-only log of the researcher-managed COMMODITY CATALOG: which commodities
    # are in the dashboard, their agrupamento (cross-source concept) and ciclo de vida
    # (in/out), keyed by the EXACT source code (one code = one entry; no prefixes). The
    # current catalog = latest row per (codigo_produto, banco); a row with
    # active=false is a tombstone (removed → its Gold data becomes an orphan). Backs
    # dim_produto_catalog (→ gold_produto_agrupamento). Auto-created on first write.
    bq_produto_catalog_log_table: str = Field(default="produto_catalog_log")
    # Append-only GROUPS (agrupamentos) registry — the first-class commodity-concept
    # registry keyed by group_id (== a catalog entry's agrupamento_id). Promotes groups
    # from "derived from the distinct agrupamento names" to a real entity with its own
    # lifecycle: create (incl. EMPTY groups), rename, delete (blocked while it has
    # members). Latest-wins per group_id; active=false is a tombstone. Auto-created.
    bq_agrupamento_log_table: str = Field(default="agrupamento_log")
    # Per-CATALOG authorization allowlist (research_inputs.<this>) — distinct from the
    # attribute-engineering `attribute editors` table: each cadastro (resource) has its OWN list
    # of editors, keyed by (resource, email). Empty/absent → no allowlist (any
    # IAP-authenticated caller may edit that catalog). Console-managed, auto-created.
    bq_catalog_editors_table: str = Field(default="catalog_editors")
    # Catalog-editor allowlist ENV override — the env-var twin of the
    # `catalog_editors` table, mirroring ATTRIBUTE_EDITORS_ALLOWED_EMAILS for the attribute-
    # engineering attribute editors. NON-EMPTY → the effective editor allowlist is the UNION of
    # this and the table; EMPTY (default) + empty table preserves current behaviour
    # (any IAP-authenticated caller may edit). CATALOG_EDITORS_ALLOWED_EMAILS=a@x,b@y.
    catalog_editors_allowed_emails: str = Field(default="")
    # Append-only catalog LIFECYCLE log: orphan→Descontinuado events + the eventual
    # human purge. An orphan is a commodity that WAS in the catalog, was removed
    # (tombstoned), and whose Gold data still lingers ("ficou órfão") — auto-marked
    # "descontinuado" with a deletion warning, but NEVER auto-deleted (a human runs the
    # purge, backup-first). Auto-created on first mark.
    bq_catalog_lifecycle_log_table: str = Field(default="catalog_lifecycle_log")
    # Per-query byte ceiling on the /api serving path (gateway.run_query): caps a
    # pathological/cold scan so BigQuery FAILS the job visibly instead of silently
    # billing a runaway read. ~100 GiB default (~US$0.50/query at on-demand pricing)
    # — above the pre-aggregated mart reads, below a true runaway. 0/None disables.
    bq_max_bytes_billed: int | None = Field(default=100 * 1024**3)

    @property
    def attribute_editors_allowed_emails_list(self) -> list[str]:
        """Parsed, lower-cased attribute editor allowlist (empty → any authed caller may curate)."""
        return [
            e.strip().lower() for e in self.attribute_editors_allowed_emails.split(",") if e.strip()
        ]

    @property
    def catalog_editors_allowed_emails_list(self) -> list[str]:
        """Parsed, lower-cased catalog-editor allowlist ENV override (unioned with the
        `catalog_editors` table; empty → any authed caller may edit the catalog)."""
        return [
            e.strip().lower() for e in self.catalog_editors_allowed_emails.split(",") if e.strip()
        ]

    @model_validator(mode="after")
    def _default_bucket(self) -> Settings:
        if not self.gcs_bucket:
            self.gcs_bucket = f"{self.gcp_project_id}-datalake"
        return self

    # ─── Helpers ──────────────────────────────────────────────────────────────
    @property
    def product_codes(self) -> list[str]:
        codes = [c.strip() for c in self.ibge_product_codes.split(",") if c.strip()]
        if not codes:
            raise ValueError("IBGE_PRODUCT_CODES is empty.")
        return codes

    @property
    def silvicultura_product_codes_list(self) -> list[str]:
        """Parsed silviculture product codes (SIDRA c194). Named *_list to avoid
        shadowing the raw env field, as PAM's does."""
        codes = [c.strip() for c in self.silvicultura_product_codes.split(",") if c.strip()]
        if not codes:
            raise ValueError("SILVICULTURA_PRODUCT_CODES is empty.")
        return codes

    @property
    def silvicultura_variable_codes(self) -> str:
        """The `v/` selector for t291 — quantity + value, in that order."""
        return f"{self.silvicultura_variable_quantity_code},{self.silvicultura_variable_value_code}"

    @property
    def pam_product_codes_list(self) -> list[str]:
        """Parsed PAM crop codes (SIDRA c782). Named *_list to avoid shadowing the
        ``pam_product_codes`` raw env field (cf. ``product_codes`` for PEVS)."""
        codes = [c.strip() for c in self.pam_product_codes.split(",") if c.strip()]
        if not codes:
            raise ValueError("PAM_PRODUCT_CODES is empty.")
        return codes

    @property
    def pam_variable_codes_list(self) -> list[str]:
        """Parsed PAM SIDRA variable codes (the substantive 5 fetched into Bronze).
        Named *_list to avoid shadowing the ``pam_variable_codes`` raw env field.
        ``embrapa doctor`` cross-checks these against the dbt pam_variable_* roles."""
        codes = [c.strip() for c in self.pam_variable_codes.split(",") if c.strip()]
        if not codes:
            raise ValueError("PAM_VARIABLE_CODES is empty.")
        return codes

    @property
    def ppm_herd_product_codes_list(self) -> list[str]:
        """Parsed PPM herd codes (SIDRA t3939 c79). ``_list`` avoids shadowing the
        ``ppm_herd_product_codes`` raw env field."""
        codes = [c.strip() for c in self.ppm_herd_product_codes.split(",") if c.strip()]
        if not codes:
            raise ValueError("PPM_HERD_PRODUCT_CODES is empty.")
        return codes

    @property
    def ppm_animal_product_codes_list(self) -> list[str]:
        """Parsed PPM animal-production codes (SIDRA t74 c80)."""
        codes = [c.strip() for c in self.ppm_animal_product_codes.split(",") if c.strip()]
        if not codes:
            raise ValueError("PPM_ANIMAL_PRODUCT_CODES is empty.")
        return codes

    @property
    def ppm_herd_variable_codes_list(self) -> list[str]:
        """Parsed PPM herd SIDRA variable codes (efetivo dos rebanhos)."""
        codes = [c.strip() for c in self.ppm_herd_variable_codes.split(",") if c.strip()]
        if not codes:
            raise ValueError("PPM_HERD_VARIABLE_CODES is empty.")
        return codes

    @property
    def ppm_animal_variable_codes_list(self) -> list[str]:
        """Parsed PPM animal-production SIDRA variable codes (quantity + value)."""
        codes = [c.strip() for c in self.ppm_animal_variable_codes.split(",") if c.strip()]
        if not codes:
            raise ValueError("PPM_ANIMAL_VARIABLE_CODES is empty.")
        return codes

    @property
    def inflation_series_map(self) -> dict[str, str]:
        return _parse_code_label(self.bcb_inflation_series)

    @property
    def inflation_pivot_codes(self) -> dict[str, str]:
        """{label: code} the Gold val_real_* pivot uses; each must be a key in
        ``inflation_series_map`` or the corresponding column comes out NULL."""
        return {
            "IPCA": self.bcb_inflation_series_ipca_code,
            "IGPM": self.bcb_inflation_series_igpm_code,
            "IGPDI": self.bcb_inflation_series_igpdi_code,
        }

    @property
    def foreign_inflation_pivot_codes(self) -> dict[str, str]:
        """{label: provider series id} the Gold ``val_real_{cpi,hicp}_*`` pivot uses.

        The BCB counterpart above checks membership in an ingested CODE:LABEL map; here
        the ingested set IS this map (the two indices are declared in code, not in a
        free-form string), so the only drift left to guard is an EMPTY code — which
        would make dbt pivot on '' and silently NULL the column.
        """
        return {
            "CPI": self.foreign_inflation_cpi_code,
            "HICP": self.foreign_inflation_hicp_code,
        }

    @property
    def currency_series_map(self) -> dict[str, str]:
        return _parse_code_label(self.bcb_currency_series)

    @property
    def comex_flows_list(self) -> list[str]:
        """Validated flow names. Each must be 'export' or 'import' (file prefixes)."""
        allowed = {"export", "import"}
        flows = [f.strip().lower() for f in self.comex_flows.split(",") if f.strip()]
        if not flows:
            raise ValueError("COMEX_FLOWS is empty.")
        invalid = [f for f in flows if f not in allowed]
        if invalid:
            raise ValueError(
                f"COMEX_FLOWS has invalid flow(s) {invalid}; allowed: {sorted(allowed)}"
            )
        return flows

    @property
    def comex_ncm_map(self) -> dict[str, str]:
        return _require_code_lengths(_parse_code_label(self.comex_ncm_codes), {8}, "COMEX NCM")

    @property
    def comex_chapter_map(self) -> dict[str, str]:
        return _require_code_lengths(
            _parse_code_label(self.comex_chapter_codes), {2}, "COMEX HS chapter"
        )

    @property
    def comex_heading_map(self) -> dict[str, str]:
        """4-digit HS headings kept by prefix match on NCM[:4] (e.g. wood)."""
        return _require_code_lengths(
            _parse_code_label(self.comex_heading_codes), {4}, "COMEX HS heading"
        )

    @property
    def comtrade_cmd_map(self) -> dict[str, str]:
        return _parse_code_label(self.comtrade_cmd_codes)

    @property
    def comtrade_flows_list(self) -> list[str]:
        """Validated UN Comtrade flow (trade regime) codes. The DEFAULT ingests ONLY the two
        direction TOTALS (X=export, M=import) — the totals-only design (the sub-flows RX/RM/
        DX/FM/… are subsets of X/M and would double-count). The eight sub-flows stay in the
        allowed set so an operator CAN widen COMTRADE_FLOWS and re-ingest for a bespoke
        analysis — but note silver_comtrade_flows then keeps only X/M anyway (totals-only),
        so a widened flow set surfaces nothing extra without also relaxing Silver."""
        allowed = {"X", "M", "RX", "RM", "DX", "FM", "MIP", "MOP", "XIP", "XOP"}
        flows = [f.strip().upper() for f in self.comtrade_flows.split(",") if f.strip()]
        if not flows:
            raise ValueError("COMTRADE_FLOWS is empty.")
        invalid = [f for f in flows if f not in allowed]
        if invalid:
            raise ValueError(
                f"COMTRADE_FLOWS has invalid flow(s) {invalid}; "
                "allowed: X, M, RX, RM, DX, FM, MIP, MOP, XIP, XOP"
            )
        return flows


def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]


def get_credentials(settings: Settings | None = None):
    """Return GCP credentials, impersonating GCP_IMPERSONATION_SA when set.

    Returns None to let the google-cloud libraries fall back to ADC directly.
    """
    import google.auth
    from google.auth import impersonated_credentials

    cfg = settings or get_settings()
    if not cfg.gcp_impersonation_sa:
        return None

    source_creds, _ = google.auth.default(scopes=["https://www.googleapis.com/auth/cloud-platform"])
    return impersonated_credentials.Credentials(
        source_credentials=source_creds,
        target_principal=cfg.gcp_impersonation_sa,
        target_scopes=["https://www.googleapis.com/auth/cloud-platform"],
    )
