{{
    config(
        materialized='table',
        partition_by={
            'field': 'reference_year',
            'data_type': 'int64',
            'range': {'start': 1970, 'end': 2050, 'interval': 1}
        },
        cluster_by=['flow', 'ncm_code', 'country_code']
    )
}}

-- ────────────────────────────────────────────────────────────────────────────
-- serving_comex_annual — pre-aggregated COMEX mart (annual; month + transport
-- route collapsed).
--
-- gold_comex_flows is monthly and carries `transport_route_code` (via) in its
-- grain — a heavy multiplier the dashboard's annual/partner/UF views never need.
-- This mart sums over month and via down to
-- (year × flow × NCM × UF × country). Seasonality (which DOES need the month)
-- is served separately by serving_comex_seasonality.
--
-- Backs: overviewTS / productTS (annual rollup), ufData (by state_acronym),
-- partnerData & flowData (by country_code, flow), products (distinct ncm_code +
-- unit/family). Carries the same family/unit/qty AND currency set as
-- serving_pevs_annual so the BFF reads products/productTS uniformly across
-- sources. The monetary measures span {nominal, real IPCA/IGP-M/IGP-DI} ×
-- {BRL, USD, EUR} — the REAL year-FX / deflated values Gold computes (triangulated
-- through BRL, NULL pre-1994) — so a BRL/EUR display serves the real column instead
-- of cross-converting USD client-side. Raw US$ / kg / native-unit magnitudes — the
-- BFF scales to display units per the data contract.
--
-- Grain: one row per
-- (reference_year, flow, ncm_code, state_acronym, country_code, family, absent_measures).
-- The last key adds a row only while some Gold rows of a key lack a measure others carry
-- (macros/absent_measures.sql); every other day the grain is the first six.
-- ────────────────────────────────────────────────────────────────────────────

with comex as (

    select
        reference_year,
        flow,
        ncm_code,
        -- `tabela` is in the grain, as in every banco. It is constant here (a banco with
        -- ONE table), and that is exactly why it must be here: with the trio holding in
        -- all five bancos, every mart has the SAME shape and no consumer branches on the banco.
        tabela,
        state_acronym,
        country_code,
        -- family in the grain (like serving_pevs_annual) keeps qty_base summable
        -- WITHIN a family; an NCM maps to one family in the common case, so this
        -- adds no rows there and correctly splits the rare mixed-unit NCM.
        family,
        -- Which of the summed measures these Gold rows lack, IN the grain: every Gold row
        -- under a mart row then agrees on which measures it has, so a reader's value ÷
        -- quantity, conditioned at the mart row, pairs the same Gold rows
        -- (macros/absent_measures.sql). It splits a group only where its rows disagree:
        -- here, the months of the current year whose deflator had not been published yet,
        -- which Gold leaves with a weight and no corrected value.
        {{ absent_measures([
            'qty_native', 'qty_base',
            'val_yearfx_brl', 'val_yearfx_usd', 'val_yearfx_eur',
            'val_real_ipca_brl', 'val_real_ipca_usd', 'val_real_ipca_eur',
            'val_real_igpm_brl', 'val_real_igpm_eur',
            'val_real_igpdi_brl', 'val_real_igpdi_eur',
            'val_real_cpi_usd', 'val_real_hicp_eur',
            'net_weight_kg', 'val_freight_usd', 'val_insurance_usd'
        ]) }}                          as absent_measures,
        any_value(hs_chapter)       as hs_chapter,
        any_value(ncm_description)  as ncm_description,
        any_value(country_name)     as country_name,
        any_value(country_iso_a3)   as country_iso_a3,
        any_value(unit_native)      as unit_native,
        any_value(base_unit)        as base_unit,
        sum(qty_native)             as qty_native,
        sum(qty_base)               as qty_base,
        -- Full currency matrix carried forward from Gold (same column set as
        -- serving_pevs_annual) so the dashboard can serve BRL/EUR — at the REAL
        -- year-FX / deflated values Gold already computes — instead of the
        -- frontend cross-converting USD via a frozen mock rate. The BRL/EUR (and
        -- all val_real_*) columns are NULL pre-1994 because Gold's FX/deflation
        -- LEFT JOINs find no matching pre-1994 rows (COMEX starts 1997, so this
        -- never actually bites) — NOT an explicit year guard; that NULL semantics
        -- carries through this SUM automatically.
        sum(val_yearfx_brl)         as val_yearfx_brl,
        sum(val_yearfx_usd)         as val_yearfx_usd,
        sum(val_yearfx_eur)         as val_yearfx_eur,
        sum(val_real_ipca_brl)      as val_real_ipca_brl,
        sum(val_real_ipca_usd)      as val_real_ipca_usd,
        sum(val_real_ipca_eur)      as val_real_ipca_eur,
        -- IGP-M / IGP-DI deflation is carried in BRL and EUR only. The USD-deflated
        -- combos (val_real_{igpm,igpdi}_usd) are intentionally NOT served: the BFF
        -- allowlist (serving/sql.ALLOWED_VALUE_COLUMNS) omits them, so the serving
        -- layer can never SELECT them — materializing them here would be dead bytes.
        sum(val_real_igpm_brl)      as val_real_igpm_brl,
        sum(val_real_igpm_eur)      as val_real_igpm_eur,
        sum(val_real_igpdi_brl)     as val_real_igpdi_brl,
        sum(val_real_igpdi_eur)     as val_real_igpdi_eur,
        -- The own-currency deflators (v1.82.0): US CPI corrects the dollar, euro-area
        -- HICP the euro. Distinct columns, not variants of the ones above — the FX
        -- moment differs too (the month's rate, not the latest one), so the numbers are
        -- not two roundings of one answer. Served for their OWN currency only: a
        -- val_real_cpi_brl would be 'the dollar's purchasing power, printed in reais',
        -- which nothing on screen asks for.
        sum(val_real_cpi_usd)       as val_real_cpi_usd,
        sum(val_real_hicp_eur)      as val_real_hicp_eur,
        sum(net_weight_kg)          as net_weight_kg,
        sum(val_freight_usd)        as val_freight_usd,
        sum(val_insurance_usd)      as val_insurance_usd,
        count(*)                    as source_rows,
        max(last_refresh)           as last_refresh,
        -- The price base of the val_real columns above (v1.105.0). Constant across Gold,
        -- so max() only lifts it through the GROUP BY; the BFF reads it back with max()
        -- in the SAME select that sums a value, which is what dates that value.
        max(ipca_base_month)        as ipca_base_month,
        max(igpm_base_month)        as igpm_base_month,
        max(igpdi_base_month)       as igpdi_base_month,
        max(cpi_base_month)         as cpi_base_month,
        max(hicp_base_month)        as hicp_base_month,
        max(fx_usd_base_date)       as fx_usd_base_date,
        max(fx_eur_base_date)       as fx_eur_base_date
    from {{ ref('gold_comex_flows') }}
    where {{ hidden_code_predicate('comex', 'ncm_code') }}
    group by
        reference_year, flow, ncm_code, tabela, state_acronym, country_code, family,
        absent_measures

)

select
    c.reference_year,
    date(c.reference_year, 12, 31)  as reference_date,
    c.flow,
    c.ncm_code,
    c.tabela,
    c.hs_chapter,
    c.ncm_description,
    c.state_acronym,
    g.state_name,
    g.region,
    g.region_abbrev,
    c.country_code,
    c.country_name,
    c.country_iso_a3,
    x.agrupamento_id,
    x.agrupamento_nome,
    c.family,
    c.unit_native,
    c.base_unit,
    c.qty_native,
    c.qty_base,
    c.val_yearfx_brl,
    c.val_yearfx_usd,
    c.val_yearfx_eur,
    c.val_real_ipca_brl,
    c.val_real_ipca_usd,
    c.val_real_ipca_eur,
    c.val_real_igpm_brl,
    c.val_real_igpm_eur,
    c.val_real_igpdi_brl,
    c.val_real_igpdi_eur,
    c.val_real_cpi_usd,
    c.val_real_hicp_eur,
    c.net_weight_kg,
    c.val_freight_usd,
    c.val_insurance_usd,
    c.source_rows,
    c.absent_measures,
    c.ipca_base_month,
    c.igpm_base_month,
    c.igpdi_base_month,
    c.cpi_base_month,
    c.hicp_base_month,
    c.fx_usd_base_date,
    c.fx_eur_base_date,
    c.last_refresh
from comex c
left join {{ ref('dim_geo_br') }} g
    on g.state_acronym = c.state_acronym
left join {{ ref('gold_produto_agrupamento') }} x
    on x.source = 'comex' and x.code = c.ncm_code
    -- The TRIO in the join: without the table, a code present in both tables of a banco
    -- would match TWO bridge rows and the LEFT JOIN would double the sums.
    and x.tabela = c.tabela
