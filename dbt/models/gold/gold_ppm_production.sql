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
-- gold_ppm_production — comprehensive IBGE PPM (livestock) fact.
--
-- Pivots silver_ibge_ppm's LONG measure rows into one row per
-- (year × UF × CITY × product × tabela) carrying qty_native (in the product's own family —
-- Cabeças/contagem for herd, Mil litros/volume + Quilogramas/massa + Mil dúzias/
-- contagem for animal production) and val_raw (nominal R$, animal production only).
-- The monetary measure gets the SAME FX + inflation deflation matrix as
-- gold_pevs_production / gold_pam_production, so PPM rides the identical currency/
-- correction toggles in the dashboard.
--
-- DIVERGES from gold_pam_production: PPM is LIVESTOCK, so it has NO planted/harvested
-- area and no yield (no 'yield' capability). It DOES carry a `measure_kind`
-- discriminator: 'stock' (efetivo dos rebanhos — a headcount with NO price) vs
-- 'flow' (animal production — quantity + value). A stock row's val_* are NULL by
-- design, so the completeness rule for it is the HEADCOUNT alone (value is N/A, not
-- "missing") and the implied-price detector has nothing to score — which makes a
-- complete stock row UNSCORED, not OK. See the quality CASE below.
--
-- NOTE: val_raw is nominal R$ for the FULL history — silver_ibge_ppm applies the
-- date-aware historical_currency_factors join, so pre-1994 years (Mil Cruzeiros/
-- Cruzados/…) are reform-corrected. Foreign-FX columns (val_yearfx_{usd,eur}) stay
-- NULL pre-1994; val_real_* (BRL, inflation-deflated) is valid wherever the index
-- covers the year, expressed at the index's latest month — dated per build by the
-- *_base_month / fx_*_base_date columns (v1.105.0; see macros/annual_deflation_ctes.sql).
-- ────────────────────────────────────────────────────────────────────────────

with base_ppm as (

    select
        reference_year,
        state_acronym,
        city_code,
        any_value(city_name)            as city_name,
        product_code,
        any_value(product_description)  as product_description,
        -- `tabela` is part of the produto's IDENTITY (banco, tabela, código), so it is part
        -- of the GRAIN — the same as gold_pevs_production and gold_pam_production. Until
        -- v1.89.0 this lifted it with any_value(), which was exact only because no
        -- (year, city, code) spans both tables (3939 herd | 74 animal production; 0 such
        -- keys, measured 2026-09-24). Were one ever to, any_value would have merged a
        -- headcount and a production quantity into one row under a single table id.
        -- `measure_kind` is derived from the table upstream and rides along because it
        -- answers a different question — "does this row have a price?" — that five views
        -- ask directly.
        tabela,
        any_value(measure_kind)         as measure_kind,
        max(family)                     as family,
        max(unit_native)                as unit_native,
        max(base_unit)                  as base_unit,
        max(qty_native)                 as qty_native,
        max(qty_base)                   as qty_base,
        max(case when is_monetary_value then numeric_value end) as val_raw,
        max(ingestion_timestamp)        as last_refresh
    from {{ ref('silver_ibge_ppm') }}
    group by reference_year, state_acronym, city_code, product_code, tabela
    having qty_native is not null
        or val_raw    is not null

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

    from base_ppm b
    left join fx_year            fy  on b.reference_year = fy.reference_year
    left join inflation_year_avg iy  on b.reference_year = iy.reference_year
    cross join inflation_latest  il
    cross join fx_latest         fxl

)
{{ isolated_spike_ctes('val_real_igpdi_brl') }}

select
    -- ── Time ─────────────────────────────────────────────────────────────────
    reference_year,
    date(reference_year, 12, 31)                             as reference_date,

    -- ── Geography ────────────────────────────────────────────────────────────
    state_acronym,
    {{ state_name('state_acronym') }}                        as state_name,
    {{ state_region('state_acronym') }}                      as region,
    city_code,
    city_name,

    -- ── Product + measure nature ─────────────────────────────────────────────
    product_code,
    product_description,
    -- 'stock' (herd headcount, no price) vs 'flow' (animal production, qty + value).
    tabela,
    measure_kind,

    -- ── Quantities (physical-unit family — contagem/volume/massa per product) ──
    family,
    unit_native,
    qty_native,
    qty_base,
    base_unit,

    -- ── Year-FX: val_raw converted via FX of THAT year ──────────────────────
    -- Foreign-FX columns are NULL pre-1994; stock rows have NULL val_raw → all NULL.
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
    -- Stock rows (efetivo) have NO value by design, so completeness is the HEADCOUNT alone;
    -- flow rows use the standard qty+value rule via data_quality_flag (the full taxonomy when
    -- enable_quality_outliers is on, legacy 4-value when off).
    --
    -- A COMPLETE stock row is UNSCORED, not OK. Since v1.49.0 'OK' means the implied-price
    -- detector EXAMINED the row and cleared it, and a headcount has no price to examine —
    -- it is the textbook "no basis to evaluate", which is what UNSCORED names. Marking it OK
    -- made 2.022.856 rows (57% of the whole banco, measured on prod 2026-09-08) assert an
    -- examination that never happened, and it is what made PPM look like the healthiest banco
    -- (69,7% OK) when it was only the one where the distinction had not been applied. The
    -- ROW share drops hard and the VALUE share does not move at all: a herd is worth R$ 0
    -- here by construction, so serving_quality_by_source's value_share is untouched.
    --
    -- Gated on the same vars as the flag itself, so a build with the feature off compiles to
    -- the previous OK/MISSING_QUANTITY pair.
    case
        when measure_kind = 'stock'
            then case
                when qty_native is null then 'MISSING_QUANTITY'
                {%- if var('enable_quality_outliers', false) and var('quality_unscored_scope', 'absent') %}
                else 'UNSCORED'
                {%- else %}
                else 'OK'
                {%- endif %}
            end
        else {{ data_quality_flag('qty_native', 'val_raw',
                 quality_qty_level('val_real_igpdi_brl', 'qty_native'),
                 quality_val_level('val_real_igpdi_brl', 'qty_native'),
                 quality_scored('val_real_igpdi_brl', 'qty_native'),
             spike='_q_isolated_spike') }}
    end                                                      as data_quality_flag,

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
    -- The window is the grain of the produto's IDENTITY — (banco, TABELA, código) — plus
    -- the family. Without `tabela`, two produtos of different halves that shared a code
    -- would share the price median, and the detector would score one against the other's
    -- distribution. Today the code sets of the two tables are DISJOINT (verified in prod
    -- 2026-09-09), so including it changes not a single number: it moves from correct by
    -- accident to correct by construction, the same lesson as v1.46.5, when the visibility
    -- gate matched only (source, code) and both halves vanished together — invisible for
    -- the same reason, until it was not.
    window _qw as (partition by product_code, tabela, family)
) enriched
{%- else -%}
enriched
{%- endif %}
