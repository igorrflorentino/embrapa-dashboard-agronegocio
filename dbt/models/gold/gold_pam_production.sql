{{
    config(
        materialized='table',
        partition_by={
            'field': 'reference_year',
            'data_type': 'int64',
            'range': {'start': 1970, 'end': 2050, 'interval': 1}
        },
        cluster_by=['state_acronym', 'product_code', 'city_name']
    )
}}

-- ────────────────────────────────────────────────────────────────────────────
-- gold_pam_production — comprehensive IBGE PAM (crop production) fact.
--
-- Pivots silver_ibge_pam's LONG measure rows into one row per
-- (year × UF × CITY × product × tabela) carrying ALL five PAM measures:
--   area_planted_ha / area_harvested_ha (ha) · qty_native (t, the 'massa'
--   quantity) · yield_kg_ha (kg/ha) · val_raw (nominal R$).
-- The monetary measure gets the SAME FX + inflation deflation matrix as
-- gold_pevs_production (val_yearfx_* / val_real_{ipca,igpm,igpdi}_*), so PAM
-- rides the identical currency/correction toggles in the dashboard.
--
-- NOTE: val_raw is nominal R$ for the FULL history — silver_ibge_pam applies the
-- date-aware historical_currency_factors join (same as PEVS), so pre-1994 years
-- (Mil Cruzeiros/Cruzados/…) are reform-corrected. Foreign-FX columns
-- (val_yearfx_{usd,eur}) stay NULL pre-1994 (old-currency PTAX would mix scales);
-- val_real_* (BRL, inflation-deflated) is valid wherever the index covers the year,
-- expressed at the index's latest month — dated per build by the *_base_month /
-- fx_*_base_date columns (v1.105.0; see macros/annual_deflation_ctes.sql).
-- The dashboard surfaces qty + value + area/yield (productivity is live).
-- ────────────────────────────────────────────────────────────────────────────

with base_pam as (

    select
        reference_year,
        state_acronym,
        city_code,
        any_value(city_name)            as city_name,
        product_code,
        -- The TABLE in the base CTE's grain, from Silver — the trio crosses the whole
        -- Gold instead of being rebuilt in the final select.
        tabela,
        any_value(product_description)  as product_description,
        -- One physical unit per product at this grain (Toneladas for the lean
        -- crops) → max() lifts the quantity row's family/unit/qty (NULL on the
        -- non-quantity measure rows). Same single-unit assumption as PEVS.
        max(family)                     as family,
        max(unit_native)                as unit_native,
        max(base_unit)                  as base_unit,
        max(qty_native)                 as qty_native,
        max(qty_base)                   as qty_base,
        -- TRUE when the quantity was CONVERTED from a count (mil frutos / mil cachos, up to
        -- 2000) by IBGE's preliminary weight per fruit — see seed pam_fruit_unit_eras. An
        -- estimate, so anyone filtering or citing it can tell it from a measured quantity.
        -- coalesce: written when silver_ibge_pam was incremental (until v1.108.80), and a
        -- plain build left the new column NULL in the partitions it did not re-scan.
        -- Silver is now rebuilt whole, so every row carries the column; the coalesce
        -- stays as the guard it was. NULL means "not converted", i.e. FALSE — never let
        -- it through, or a not_null test would skip the serving marts downstream.
        logical_or(coalesce(is_unit_estimated, false)
                   and variable_code = '{{ var("pam_variable_quantity") }}')
                                        as qty_is_estimated,
        -- Pivot the remaining PAM measures by their SIDRA variable code.
        -- area_planted_ha / area_harvested_ha are SIDRA's reported hectares AS-IS; a few
        -- historical source rows even violate the agronomic invariant planted >= harvested
        -- (surfaced by assert_pam_area_planted_ge_harvested.sql, WARN) — carried faithfully,
        -- not silently corrected (project rule: mark anomalies, never substitute).
        max(case when variable_code = '{{ var("pam_variable_area_planted")   }}' then numeric_value end) as area_planted_ha,
        max(case when variable_code = '{{ var("pam_variable_area_harvested") }}' then numeric_value end) as area_harvested_ha,
        -- yield_kg_ha is SIDRA's REPORTED rendimento (var 112), carried RAW and
        -- NON-AUTHORITATIVE: it can diverge 15-30% from qty/area on some source rows, and it
        -- is a RATIO (never summable). The serving layer does NOT surface it — serving_pam_annual
        -- drops it and the dashboard RECOMPUTES productivity as Σqty ÷ Σarea. Keep this column
        -- only for auditing the source; do not sum or treat it as the canonical yield.
        max(case when variable_code = '{{ var("pam_variable_yield")          }}' then numeric_value end) as yield_kg_ha,
        max(case when is_monetary_value then numeric_value end) as val_raw,
        max(ingestion_timestamp)        as last_refresh
    from {{ ref('silver_ibge_pam') }}
    group by reference_year, state_acronym, city_code, product_code, tabela
    having qty_native is not null
        or val_raw    is not null
        or area_planted_ha   is not null
        or area_harvested_ha is not null

),

{{ annual_deflation_ctes() }},

enriched as (

    select
        b.*,
        fy.brl_per_usd_avg,
        fy.brl_per_eur_avg,
        fxl.brl_per_usd_current,
        fxl.brl_per_eur_current,
        -- The price base: constant across rows, read from the SAME CTE rows as the
        -- *_current values the real columns below divide by.
        il.ipca_base_month,
        il.igpm_base_month,
        il.igpdi_base_month,
        il.cpi_base_month,
        il.hicp_base_month,
        fxl.fx_usd_base_date,
        fxl.fx_eur_base_date,

        -- Real BRL via each inflation chain (val_raw already nominal present-era R$).
        b.val_raw * safe_divide(il.ipca_current,  iy.ipca_year_avg)  as val_real_ipca_brl,
        b.val_raw * safe_divide(il.igpm_current,  iy.igpm_year_avg)  as val_real_igpm_brl,
        b.val_raw * safe_divide(il.igpdi_current, iy.igpdi_year_avg) as val_real_igpdi_brl,
        -- ── Correction at the currency's OWN price level ────────────────────────
        -- The columns above answer "what is this worth in R$ at the index's latest month"
        -- and then, in the final select, divide by the LATEST exchange rate — so the dollar figure they
        -- produce is a Brazilian purchasing-power measurement wearing a US$ symbol.
        -- These two answer a different question: convert at the exchange rate of the
        -- YEAR OF RECORD (what the transaction was actually worth in dollars/euros at
        -- the time) and bring THAT forward by the inflation of the issuing economy.
        --
        -- The two numbers diverge by however much the real exchange rate moved, which
        -- over this history is a lot — they are not two roundings of one answer, and
        -- neither is a correction of the other. Which one a researcher wants depends on
        -- whether the comparison is about Brazilian purchasing power or about dollars.
        --
        -- Same >= 1994 guard as val_yearfx_{usd,eur}, and for the same reason: before
        -- the Plano Real the PTAX of the year is quoted in the currency OF the year, so
        -- the year-FX conversion would mix scales. EUR is additionally NULL before 1999
        -- through brl_per_eur_avg, which the macro already nulls at the source.
        case when b.reference_year >= 1994
            then safe_divide(b.val_raw, fy.brl_per_usd_avg)
                 * safe_divide(il.cpi_current, iy.cpi_year_avg) end     as val_real_cpi_usd,
        case when b.reference_year >= 1994
            then safe_divide(b.val_raw, fy.brl_per_eur_avg)
                 * safe_divide(il.hicp_current, iy.hicp_year_avg) end   as val_real_hicp_eur

    from base_pam b
    left join fx_year            fy  on b.reference_year = fy.reference_year
    left join inflation_year_avg iy  on b.reference_year = iy.reference_year
    cross join inflation_latest  il
    cross join fx_latest         fxl

)
{{ isolated_spike_ctes('val_real_igpdi_brl') }}

select
    -- The source TABLE, carried from Silver (which stamps it). It closes the trio
    -- `(banco, tabela, código)` in this single-table banco — the symmetry is the point:
    -- with the trio holding in all five, no consumer branches on the banco.
    tabela,
    -- ── Time ─────────────────────────────────────────────────────────────────
    reference_year,
    date(reference_year, 12, 31)                             as reference_date,

    -- ── Geography ────────────────────────────────────────────────────────────
    state_acronym,
    {{ state_name('state_acronym') }}                        as state_name,
    {{ state_region('state_acronym') }}                      as region,
    city_code,
    city_name,

    -- ── Product ──────────────────────────────────────────────────────────────
    product_code,
    product_description,

    -- ── Quantities (physical-unit family: 'massa'/t, or 'contagem'/un for abacaxi and coco) ─
    family,
    unit_native,
    qty_native,
    qty_base,
    base_unit,
    qty_is_estimated,

    -- ── PAM-specific agronomic measures (carried for the area/yield expansion) ──────
    area_planted_ha,
    area_harvested_ha,
    yield_kg_ha,

    -- ── Year-FX: val_raw converted via FX of THAT year ──────────────────────
    -- Foreign-FX columns are NULL pre-1994 (old-currency PTAX would mix scales);
    -- 1994 itself is valid — fx_year averages only the R$ half (>= 1994-07-01).
    val_raw                                                  as val_yearfx_brl,
    case when reference_year >= 1994
        then safe_divide(val_raw, brl_per_usd_avg) end       as val_yearfx_usd,
    case when reference_year >= 1994
        then safe_divide(val_raw, brl_per_eur_avg) end       as val_yearfx_eur,

    -- ── Real via IPCA ─────────────────────────────────────────────────────────
    val_real_ipca_brl                                        as val_real_ipca_brl,
    safe_divide(val_real_ipca_brl, brl_per_usd_current)      as val_real_ipca_usd,
    safe_divide(val_real_ipca_brl, brl_per_eur_current)      as val_real_ipca_eur,

    -- ── Real via IGP-M ───────────────────────────────────────────────────────
    val_real_igpm_brl                                        as val_real_igpm_brl,
    safe_divide(val_real_igpm_brl, brl_per_usd_current)      as val_real_igpm_usd,
    safe_divide(val_real_igpm_brl, brl_per_eur_current)      as val_real_igpm_eur,

    -- ── Real via IGP-DI ──────────────────────────────────────────────────────
    val_real_igpdi_brl                                       as val_real_igpdi_brl,
    safe_divide(val_real_igpdi_brl, brl_per_usd_current)     as val_real_igpdi_usd,
    safe_divide(val_real_igpdi_brl, brl_per_eur_current)     as val_real_igpdi_eur,

    -- ── Real via CPI (US) — US purchasing power, at cpi_base_month's prices ──
    -- Not "val_real_ipca_usd in another index": the FX moment differs too (the year's
    -- rate, not the latest one). See the enriched CTE for why both exist.
    val_real_cpi_usd                                         as val_real_cpi_usd,

    -- ── Real via HICP (euro area) — at hicp_base_month's prices ─────────────
    val_real_hicp_eur                                        as val_real_hicp_eur,

    -- ── Quality + provenance ─────────────────────────────────────────────────
    -- The base flag measures qty+value completeness only. A PAM row admitted by the base
    -- having-clause on AREA alone (area_planted/harvested present, qty_native AND
    -- val_raw both NULL) is therefore correctly 'INCOMPLETE' w.r.t. those two measures
    -- — the area data it does carry is preserved in area_planted_ha/area_harvested_ha,
    -- not lost (DBT-4: intentional; the OK/MISSING_*/INCOMPLETE taxonomy has no
    -- area-only slot, and an area-only row genuinely lacks both qty and value).
    --
    -- AREA_INCONSISTENT takes PRECEDENCE (PAM-only): a row whose reported planted area is
    -- LESS than its harvested area is an agronomic impossibility (you cannot harvest more land
    -- than you plant) — a SIDRA source error carried faithfully. It is now surfaced in-product
    -- as its own quality flag (the Qualidade donut), not only in the build log
    -- (assert_pam_area_planted_ge_harvested, WARN). It overrides only the completeness flag of
    -- the (very few) affected rows — all of which are otherwise 'OK', so nothing is masked.
    case
        when area_planted_ha is not null and area_harvested_ha is not null
             and area_planted_ha < area_harvested_ha then 'AREA_INCONSISTENT'
        else {{ data_quality_flag('qty_native', 'val_raw',
             quality_qty_level('val_real_igpdi_brl', 'qty_native'),
             quality_val_level('val_real_igpdi_brl', 'qty_native'),
             quality_scored('val_real_igpdi_brl', 'qty_native'),
             spike='_q_isolated_spike') }}
    end as data_quality_flag,

    -- ── Price base (constant per build, like last_refresh) ───────────────────
    -- The month each index's val_real columns are expressed at, and the PTAX day the
    -- cross columns (val_real_{ipca,igpm,igpdi}_{usd,eur}) convert at. In the row so a
    -- reader dates a corrected number from the same table it read the number from.
    ipca_base_month,
    igpm_base_month,
    igpdi_base_month,
    cpi_base_month,
    hicp_base_month,
    fx_usd_base_date,
    fx_eur_base_date,
    last_refresh

from {% if var('enable_quality_outliers', false) -%}
(
    select e.*,
{{ quality_scored_bounds('val_real_igpdi_brl', 'qty_native') }},
        {{ isolated_spike_select() }}
    from enriched e
    {{ isolated_spike_join('e') }}
    -- The produto's identity (banco, tabela, código) + family — the same window as
    -- gold_pevs_production / gold_ppm_production. PAM has one table, so `tabela` changes no
    -- number here; it is here so the three IBGE windows are one shape and none is correct
    -- only by accident.
    window _qw as (partition by product_code, tabela, family)
) enriched
{%- else -%}
enriched
{%- endif %}
