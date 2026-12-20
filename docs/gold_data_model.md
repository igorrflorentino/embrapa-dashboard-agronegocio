# Gold data model — ER diagram & join guide

The entity-relationship map of the **Gold** layer (the consumption contract for
both Looker Studio and the React dashboard) plus the conformed dimensions that
join to it. Use this to answer "what tables are there and how do I join them?"
without reading every `dbt/models/gold/*.sql`.

Grains and columns below are the authoritative ones from `dbt/models/gold/_gold.yml`,
`dbt/models/core/_core.yml` and (for the marts) `dbt/models/serving/_serving.yml`; the diagram shows **key columns + a representative
few**, not every column (each fact carries the full
`val_yearfx_{brl,usd,eur}` nominal + `val_real_{ipca,igpm,igpdi}_{brl,usd,eur}` +
`val_real_cpi_usd` / `val_real_hicp_eur` deflated value matrix — see
[§ Value columns](#value-columns)).

## ER diagram

```mermaid
erDiagram
    gold_produto_agrupamento ||--o{ gold_pevs_production : "source=pevs · code=product_code · tabela"
    gold_produto_agrupamento ||--o{ gold_pam_production  : "source=pam · code=product_code · tabela"
    gold_produto_agrupamento ||--o{ gold_ppm_production  : "source=ppm · code=product_code · tabela"
    gold_produto_agrupamento ||--o{ gold_comex_flows     : "source=comex · code=ncm_code · tabela"
    gold_produto_agrupamento ||--o{ gold_comtrade_flows  : "source=comtrade · code=cmd_code · tabela"
    dim_geo_br               ||--o{ gold_pevs_production : "state_acronym"
    dim_geo_br               ||--o{ gold_pam_production  : "state_acronym"
    dim_geo_br               ||--o{ gold_ppm_production  : "state_acronym"
    dim_geo_br               ||--o{ gold_comex_flows     : "state_acronym (UF of NCM)"
    dim_geo_municipio        ||--o{ gold_pevs_production : "city_code (sub-UF geo cube)"
    dim_geo_municipio        ||--o{ gold_pam_production  : "city_code (sub-UF geo cube)"
    dim_geo_municipio        ||--o{ gold_ppm_production  : "city_code (sub-UF geo cube)"
    dim_code_industrialization_scd2  |o--o| gold_produto_agrupamento : "code · tabela · source (banco id here, token there) · is_current (gated)"

    gold_pevs_production {
        int      reference_year     PK
        string   state_acronym      PK "→ dim_geo_br"
        string   city_code          PK "IBGE 7-digit municipality"
        string   product_code       PK "→ gold_produto_agrupamento.code"
        string   tabela             PK "SIDRA table: 289 extração / 291 silvicultura"
        date     reference_date         "Dec 31 of year"
        string   family                 "massa / volume / … — never SUM qty_base across families"
        float    qty_base               "qty_native to the family base_unit (t / m3 / …)"
        float    val_real_ipca_brl      "deflated R$; plus the full val_ matrix"
        string   data_quality_flag      "OK / MISSING_VALUE / MISSING_QUANTITY / INCOMPLETE / OUTLIER_VALUE / OUTLIER_QUANTITY / PROBLEMATIC_VALUE / PROBLEMATIC_QUANTITY / ISOLATED_SPIKE / UNSCORED (the last 6 gated by enable_quality_outliers; OK means EXAMINED and cleared, UNSCORED means the detector had no basis to run; INFERRED_* accepted but reserved, never emitted; no MISSING_WEIGHT: trade only)"
        date     ipca_base_month        "price base (v1.105.0): month of val_real_ipca_*; plus igpm/igpdi/cpi/hicp_base_month + fx_usd/fx_eur_base_date"
        timestamp last_refresh
    }
    gold_pam_production {
        int      reference_year     PK
        string   state_acronym      PK "→ dim_geo_br"
        string   city_code          PK "IBGE 7-digit municipality"
        string   product_code       PK "→ gold_produto_agrupamento.code"
        string   tabela             PK "SIDRA table 5457 (single-table banco)"
        date     reference_date         "Dec 31 of year"
        string   family                 "massa / volume / … — never SUM qty_base across families"
        float    qty_base               "qty_native to the family base_unit (t / m3 / …)"
        boolean  qty_is_estimated       "PAM-only: TRUE when the quantity was converted from a COUNT (mil frutos / mil cachos, 1974-2000) by IBGE's preliminary weight per fruit — seed pam_fruit_unit_eras; today in the catalog: laranja, limao, tangerina, banana (the seed carries IBGE's 17 fruits)"
        float    area_planted_ha        "PAM-only: planted area (ha)"
        float    area_harvested_ha      "PAM-only: harvested area (ha)"
        float    yield_kg_ha            "PAM-only: yield (kg/ha)"
        float    val_real_ipca_brl      "deflated R$; plus the full val_ matrix"
        string   data_quality_flag      "OK / AREA_INCONSISTENT (planted < harvested, PAM only) / MISSING_VALUE / MISSING_QUANTITY / INCOMPLETE / OUTLIER_VALUE / OUTLIER_QUANTITY / PROBLEMATIC_VALUE / PROBLEMATIC_QUANTITY / ISOLATED_SPIKE / UNSCORED (same gating and meaning as PEVS; INFERRED_* reserved; no MISSING_WEIGHT)"
        date     ipca_base_month        "price base: same seven columns as PEVS"
        timestamp last_refresh
    }
    gold_ppm_production {
        int      reference_year     PK
        string   state_acronym      PK "→ dim_geo_br"
        string   city_code          PK "IBGE 7-digit municipality"
        string   product_code       PK "→ gold_produto_agrupamento.code"
        string   tabela             PK "SIDRA table: 3939 rebanho / 74 produção animal"
        string   measure_kind           "stock (herd heads, no value) / flow (animal production)"
        string   family                 "contagem for herds; volume/massa/… for products — never SUM across"
        float    qty_base               "qty_native to the family base_unit"
        float    val_real_ipca_brl      "deflated R$ (0 for a herd by construction); plus the full val_ matrix"
        string   data_quality_flag      "same set as PEVS; a stock row is UNSCORED (no price to score) or MISSING_QUANTITY"
        date     ipca_base_month        "price base: same seven columns as PEVS"
        timestamp last_refresh
    }
    gold_comex_flows {
        string   flow               PK "export / import"
        int      reference_year     PK
        int      reference_month    PK
        string   ncm_code           PK "8-digit NCM → gold_produto_agrupamento.code"
        string   tabela             PK "project-chosen table id ncm (single-table banco)"
        string   country_code       PK "MDIC CO_PAIS"
        string   state_acronym      PK "UF of NCM → dim_geo_br; ND / ZN / MN / RE match no UF (NULL name and region; 2026-12-18)"
        string   transport_route_code PK "CO_VIA (the `via` filter)"
        string   country_iso_a3         "for choropleths"
        string   family                 "plus qty_base per the statistical unit"
        float    val_real_ipca_brl      "US$ FOB origin; plus val_freight_usd / val_insurance_usd (import)"
        string   data_quality_flag
        date     ipca_base_month        "price base: same seven columns as PEVS"
        timestamp last_refresh
    }
    gold_comtrade_flows {
        string   flow               PK "export / import / re-export / re-import"
        int      reference_year     PK
        string   reporter_code      PK "M49 (origin for exports)"
        string   partner_code       PK "M49 — never '0' (World dropped in Silver)"
        string   cmd_code           PK "HS6 → gold_produto_agrupamento.code"
        string   tabela             PK "project-chosen table id hs (single-table banco)"
        string   customs_code       PK "customs procedure; C00 = totals (the only base ingested)"
        string   reporter_iso_a3
        string   partner_iso_a3
        bool     partner_is_group       "true = aggregate area (…, nes)"
        float    net_weight_kg          "always-massa; qty_base often NULL (ch.44)"
        float    val_real_ipca_brl      "US$ primaryValue origin; plus val_cif_usd / val_fob_usd"
        string   data_quality_flag
        date     ipca_base_month        "price base: same seven columns as PEVS"
        timestamp last_refresh
    }
    gold_produto_agrupamento {
        string   source             PK "pevs / pam / ppm / comex / comtrade"
        string   code               PK "SIDRA product code (pevs / pam / ppm) / NCM8 / HS6"
        string   tabela             PK "289/291 · 3939/74 · 5457 · ncm · hs"
        string   agrupamento_id           "stable slug (castanha_do_para, …)"
        string   agrupamento_nome
    }
    dim_geo_br {
        string   state_acronym      PK "27 UFs"
        string   state_name
        string   region                 "Norte / Nordeste / Centro-Oeste / Sudeste / Sul"
        string   region_abbrev          "N / NE / CO / SE / S (frontend ufData)"
    }
    dim_geo_municipio {
        string   city_code          PK "IBGE 7-digit (→ gold_*_production.city_code)"
        string   state_acronym          "→ dim_geo_br"
        string   region_abbrev          "N / NE / CO / SE / S"
        string   meso_code              "classic division: mesorregião"
        string   micro_code             "classic division: microrregião"
        string   intermediaria_code     "2017 division: região intermediária"
        string   imediata_code          "2017 division: região imediata"
    }
    dim_code_industrialization_scd2 {
        string   source             PK "banco id: ibge_pevs / ibge_pam / ibge_ppm / mdic_comex / un_comtrade"
        string   code               PK "SIDRA product code / NCM8 / HS6"
        string   tabela             PK "289/291 · 5457 · 3939/74 · ncm · hs"
        string   industrialization_level "8-level ordinal scale: Commodity Pura → Manufaturado Especializado"
        int      version                "1-based edit sequence within the key"
        bool     is_current             "the key is unique where is_current"
    }
    gold_source_metadata {
        string   source             PK "ibge_pevs / ibge_pam / ibge_ppm / mdic_comex / un_comtrade"
        string   gold_table
        string   cadence                "annual / monthly"
        int      year_start
        int      year_end
        int      total_rows
        int      products_total
        int      ufs_total              "NULL for COMTRADE"
        timestamp last_refresh
    }
```

> `gold_source_metadata` has no foreign key to the facts — it is **one row per
> source**, a provenance summary aggregated from each fact table (it backs the
> dashboard's `dataStore.meta(id)` page hero). It is drawn standalone above.

## Join cheat-sheet

- **Same agrupamento across sources** → join each fact to `gold_produto_agrupamento`
  on the **TRIPLE** `(source, code, tabela)`, where `code` is `product_code` (PEVS/PAM/PPM)
  / `ncm_code` (COMEX) / `cmd_code` (COMTRADE), then group by `agrupamento_id`. Codes
  matching no agrupamento are simply absent ("unlinked").

  ⚠ **Do not join on `(source, code)` alone.** A produto's identity is
  `(banco, tabela, código)` and the catalog is unique on the triple — joining the pair
  against it can match TWO rows for one fact row, and the LEFT JOIN then **doubles**
  `qty_base` / `val_*` sums. That was the load-bearing invariant this model's header stated
  incorrectly until v1.47.0; `assert_serving_conserved_gold` is the value-side guard.

  Every banco carries `tabela`, including the single-table ones (PAM `5457`, COMEX
  `ncm`, COMTRADE `hs`) — deliberately, so a consumer never branches on
  "does this banco have a table". See `docs/audits/chave_produto_audit_2026-08-30.md`.
- **Brazilian geography** → join `state_acronym` to `dim_geo_br` for
  `state_name` / `region` / `region_abbrev`. (COMTRADE is country↔country — no UF.)
- **Curated industrialization level** (an 8-level ordinal scale, Commodity Pura →
  Manufaturado Especializado) → `dim_code_industrialization_scd2` on `(source, code, tabela)`
  filtered to `is_current`. Its `source` is the **banco id** (`ibge_pevs`, …, `un_comtrade`),
  not the short token of `gold_produto_agrupamento`. A VIEW **gated** by the var
  `enable_curation` — `true` in `dbt_project.yml` since the curation went live, so every
  build has it; a fresh project without the curation log sets it `false` (LEFT JOIN so
  rows survive without a classification).
- **Calendar labels** (pt-BR month names) → the serving marts join `dim_date` on
  the month; the Gold facts already carry `reference_date` inline.

## Medallion lineage

```mermaid
flowchart LR
    subgraph sources["External sources"]
        ibge["IBGE PEVS (SIDRA t289 + t291)"]
        pam["IBGE PAM (SIDRA)"]
        ppm["IBGE PPM (SIDRA)"]
        bcb["BCB SGS (FX + inflation)"]
        foreign["BLS CPI-U · ECB HICP"]
        comex["MDIC Comex Stat"]
        comtrade["UN Comtrade"]
    end
    sources -->|"embrapa ingest (Python)"| bronze["Bronze<br/>append-only, all-STRING"]
    bronze -->|"dbt (dedup on natural key)"| silver["Silver<br/>typed, conformed"]
    silver -->|"dbt (1 table per source)"| gold["Gold<br/>gold_*_production / _flows<br/>+ gold_produto_agrupamento + source_metadata"]
    core["core/ dims<br/>dim_date · dim_geo_br · dim_geo_municipio<br/>dim_produto_catalog · dim_produto_visibility · SCD2 views"] --> gold
    gold -->|"pre-aggregated marts"| serving["Serving marts<br/>serving_*"]
    serving --> react["React SPA + Flask BFF<br/>(Pushdown Computing)"]
    gold --> looker["Looker Studio<br/>(direct on Gold)"]
    research["research_inputs<br/>curation logs (append-only)"] -->|"dims + SCD2 views"| core
```

## Serving marts (Pushdown Computing)

Pre-aggregated derivations of the Gold facts at the exact chart grains, so the
dashboard scans MB not GB. They derive **from** Gold, they don't replace it.

| Mart | Grain | From | Backs |
|------|-------|------|-------|
| `serving_pevs_annual` | year × UF × product × `tabela` × family × `absent_measures` | `gold_pevs_production` (municipality dropped) | overviewTS / productTS / ufData |
| `serving_pam_annual` | year × UF × product × `tabela` × family × `absent_measures` | `gold_pam_production` (municipality dropped) | overviewTS / productTS / ufData |
| `serving_ppm_annual` | year × UF × product × `tabela` × family × `absent_measures` | `gold_ppm_production` (municipality dropped; carries `measure_kind`) | overviewTS / productTS / ufData |
| `serving_comex_annual` | year × flow × NCM × `tabela` × UF × country × family × `absent_measures` | `gold_comex_flows` (month + via dropped) | overview / product / uf / partner / flow |
| `serving_comex_seasonality` | year × **month** × flow × NCM × `tabela` × UF × `absent_measures` | `gold_comex_flows` (joins `dim_date`; country + via dropped) | seasonality (the only mart keeping month) |
| `serving_comtrade_annual` | year × flow × `customs_code` × cmd × `tabela` × reporter × partner × `absent_measures` | `gold_comtrade_flows` (column-pruned) | partner / flow / market-share |
| `serving_quality_by_source` | source × data_quality_flag (+ share) | all five Gold facts | quality donut |
| `serving_quality_history` | build × source × data_quality_flag | `serving_quality_by_source`, appended each build | `embrapa doctor` quality-drift (not the BFF) |

`absent_measures` is the presence key (`dbt/macros/absent_measures.sql`): the summed measures
a mart row's Gold rows lack, `''` when none. It adds a row only while some Gold rows of a key
lack a measure others carry, so a mart row's value ÷ quantity pairs the same Gold rows. A
uniform absence splits nothing, and `serving_comtrade_annual` (one Gold row per group) never
splits.

## Value columns

Every fact carries the same value matrix (chosen server-side by the BFF's
currency × correction convention). It is **not** a Cartesian product: an inflation
index measures the prices of ONE economy, so it can only say what something was
worth in THAT economy's money.

- `val_yearfx_{brl,usd,eur}` — **nominal**, at the FX of the record's period.
- `val_real_ipca_{brl,usd,eur}` / `val_real_igpm_*` / `val_real_igpdi_*` —
  **deflated to the prices of the index's latest month** (its *base month*, below) via the
  respective BCB chain index, then converted to a foreign currency at the **latest PTAX in the
  base** (`fx_{usd,eur}_base_date`). For the ANNUAL bancos (PEVS, PAM, PPM, COMTRADE) the
  index of the record's year is the **mean of its twelve monthly indices** (v1.103.0; December's
  before), and only a year the index covers in full is deflated — so IGP-M has no value before
  1990. COMEX is monthly: each row uses its own month's index. Under US$ or € this measures **Brazilian**
  purchasing power printed in that currency — it is not US or euro-area inflation.
- `val_real_cpi_usd` / `val_real_hicp_eur` — converted at the **record's** FX and
  then deflated by **US CPI-U** / **euro-area HICP**. The dollar (or euro)
  corrected by its own economy's prices. On the customs facts, whose source value
  already IS US$, `val_real_cpi_usd` involves no FX at all and is therefore the one
  real column with no pre-1994 gap. Each pairs with **one** currency only:
  `val_real_cpi_brl` does not exist, and `serving.sql.ALLOWED_VALUE_COLUMNS` is what
  makes it unbuildable.
- The two deflated readings diverge by however much the REAL exchange rate moved
  over the period, and neither corrects the other — which is why both are offered
  and why the screen must say which is active.
- The foreign pair rides the `enable_foreign_inflation` build-order gate: the
  columns exist either way and read NULL until the first ingest. See
  [`PLANS/correcao_inflacionaria_multimoeda.md`](../PLANS/correcao_inflacionaria_multimoeda.md).
- **The price base** (v1.105.0): `ipca_base_month` · `igpm_base_month` ·
  `igpdi_base_month` · `cpi_base_month` · `hicp_base_month` (DATE, first day of the month)
  say which month each index's `val_real_*` columns are expressed in — its latest reading
  when Gold was built — and `fx_usd_base_date` · `fx_eur_base_date` say which PTAX day the
  R$-routed USD/EUR columns convert at. Constant across a table (like `last_refresh`), on
  every fact and every mart (as `max()`); it moves with every build that ingests a new index
  month, so two reads of the same row under different base months differ by that month's
  inflation. **In Looker**, show the base next to any `val_real_*` field (*"a preços de
  outubro de 2026"*) — the painel does, in every value label, the citation and the CSV.
  Deflating changes the unit and adds no interest: this is not a present value.
- Trade extras: `val_freight_usd` / `val_insurance_usd` (COMEX imports),
  `val_cif_usd` / `val_fob_usd` (COMTRADE).

> **Physical-unit rule:** `qty_base` is comparable **only within a `family`**
> (massa/volume/energia/contagem/area). NEVER `SUM(qty_base)` across families.
> `net_weight_kg` (always massa) is the cross-family-comparable weight.

See [`ARCHITECTURE.md`](../ARCHITECTURE.md) for the full data-flow narrative and
`docs/frontend_data_contract.md` for the Gold→frontend field contract.
