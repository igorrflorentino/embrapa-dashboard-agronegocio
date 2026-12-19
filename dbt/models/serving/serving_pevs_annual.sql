{{
    config(
        materialized='table',
        partition_by={
            'field': 'reference_year',
            'data_type': 'int64',
            'range': {'start': 1970, 'end': 2050, 'interval': 1}
        },
        cluster_by=['state_acronym', 'product_code']
    )
}}

-- ────────────────────────────────────────────────────────────────────────────
-- serving_pevs_annual — pre-aggregated PEVS mart for Pushdown Computing.
--
-- Rolls gold_pevs_production (year × UF × CITY × product) up to
-- (year × UF × product × family), dropping the municipality grain — the row
-- multiplier the dashboard never charts directly. This is the GB→MB reduction
-- that lets the stateless webapi BFF (Flask REST behind the React SPA) push a
-- parameterized GROUP BY down to BigQuery and scan a small, clustered table
-- instead of the full Gold fact.
--
-- Backs (frontend_data_contract.md §3): overviewTS (GROUP BY year), productTS
-- (GROUP BY year, product_code), ufData (GROUP BY state_acronym). Carries the
-- cross-source agrupamento_id (from gold_produto_agrupamento) so a row can be
-- linked to its commodity — column-identical with serving_pam_annual.
--
-- Grain: one row per (reference_year, state_acronym, product_code, family).
-- `tabela` (t289 | t291) rides along as a filterable axis AND as the third
-- component of a produto's identity (banco, tabela, código). It does NOT split the
-- grain: the product code determines the table (3433-3435 vs 3455-3457), so it is
-- functionally dependent on a column already in the key and every pre-existing row
-- count and total is unchanged by its presence. Until v1.46.0 this carried the prose
-- `tabela` instead; the human name of each half is now derived from the id.
-- `absent_measures` IS in the grain (macros/absent_measures.sql): it adds a row only while
-- some Gold rows of a key lack a measure others carry.
-- ────────────────────────────────────────────────────────────────────────────

with pevs as (

    select
        reference_year,
        state_acronym,
        product_code,
        tabela,
        family,
        -- Which of the summed measures these Gold rows lack, IN the grain: every Gold row
        -- under a mart row then agrees on which measures it has, so a reader's value ÷
        -- quantity, conditioned at the mart row, pairs the same Gold rows
        -- (macros/absent_measures.sql). A uniform absence (the dollar before 1994, the
        -- euro before 1999) splits nothing; a município that reports a quantity and no
        -- value gets a row of its own instead of diluting its state's price. A value with
        -- no quantity was split already: Gold leaves its family NULL.
        {{ absent_measures([
            'qty_native', 'qty_base',
            'val_yearfx_brl', 'val_yearfx_usd', 'val_yearfx_eur',
            'val_real_ipca_brl', 'val_real_ipca_usd', 'val_real_ipca_eur',
            'val_real_igpm_brl', 'val_real_igpm_eur',
            'val_real_igpdi_brl', 'val_real_igpdi_eur',
            'val_real_cpi_usd', 'val_real_hicp_eur'
        ]) }}                              as absent_measures,
        any_value(product_description)  as product_description,
        any_value(base_unit)            as base_unit,
        any_value(unit_native)          as unit_native,
        -- qty_native / qty_base are summed WITHIN a family (family is in the grain),
        -- so this is never the forbidden cross-family sum. Monetary values are
        -- family-agnostic. qty_native stays in unit_native — the quantity productTS
        -- charts (frontend_data_contract.md §3.3); qty_base is the normalised one.
        sum(qty_native)                 as qty_native,
        sum(qty_base)                   as qty_base,
        sum(val_yearfx_brl)             as val_yearfx_brl,
        sum(val_yearfx_usd)             as val_yearfx_usd,
        -- EUR carried alongside BRL/USD (real BCB BRL/EUR series).
        sum(val_yearfx_eur)             as val_yearfx_eur,
        sum(val_real_ipca_brl)          as val_real_ipca_brl,
        sum(val_real_ipca_usd)          as val_real_ipca_usd,
        sum(val_real_ipca_eur)          as val_real_ipca_eur,
        -- IGP-M / IGP-DI deflation is carried in BRL and EUR only. The USD-deflated
        -- combos (val_real_{igpm,igpdi}_usd) are intentionally NOT served: the BFF
        -- allowlist (serving/sql.ALLOWED_VALUE_COLUMNS) omits them, so the serving
        -- layer can never SELECT them — materializing them here would be dead bytes.
        sum(val_real_igpm_brl)          as val_real_igpm_brl,
        sum(val_real_igpm_eur)          as val_real_igpm_eur,
        sum(val_real_igpdi_brl)         as val_real_igpdi_brl,
        sum(val_real_igpdi_eur)         as val_real_igpdi_eur,
        -- The own-currency deflators (v1.82.0): US CPI corrects the dollar, euro-area
        -- HICP the euro. Distinct columns, not variants of the ones above — the FX
        -- moment differs too (the year's rate, not the latest one), so the numbers are
        -- not two roundings of one answer. Served for their OWN currency only: a
        -- val_real_cpi_brl would be 'the dollar's purchasing power, printed in reais',
        -- which nothing on screen asks for.
        sum(val_real_cpi_usd)           as val_real_cpi_usd,
        sum(val_real_hicp_eur)          as val_real_hicp_eur,
        -- city_code, not city_name: the name is a display label and two
        -- municipalities can share one (Gold groups by city_code for the same
        -- reason), so counting names could silently undercount.
        count(distinct city_code)       as n_cities,
        count(*)                        as source_rows,
        max(last_refresh)               as last_refresh,
        -- The price base of the val_real columns above (v1.105.0). Constant across Gold,
        -- so max() only lifts it through the GROUP BY; the BFF reads it back with max()
        -- in the SAME select that sums a value, which is what dates that value.
        max(ipca_base_month)            as ipca_base_month,
        max(igpm_base_month)            as igpm_base_month,
        max(igpdi_base_month)           as igpdi_base_month,
        max(cpi_base_month)             as cpi_base_month,
        max(hicp_base_month)            as hicp_base_month,
        max(fx_usd_base_date)           as fx_usd_base_date,
        max(fx_eur_base_date)           as fx_eur_base_date
    from {{ ref('gold_pevs_production') }}
    where {{ hidden_code_predicate('pevs', 'product_code') }}
    group by reference_year, state_acronym, product_code, tabela, family, absent_measures

)

select
    p.reference_year,
    date(p.reference_year, 12, 31)  as reference_date,
    p.state_acronym,
    g.state_name,
    g.region,
    g.region_abbrev,
    x.agrupamento_id,
    x.agrupamento_nome,
    p.product_code,
    p.product_description,
    p.tabela,
    p.family,
    p.base_unit,
    p.unit_native,
    p.qty_native,
    p.qty_base,
    p.val_yearfx_brl,
    p.val_yearfx_usd,
    p.val_yearfx_eur,
    p.val_real_ipca_brl,
    p.val_real_ipca_usd,
    p.val_real_ipca_eur,
    p.val_real_igpm_brl,
    p.val_real_igpm_eur,
    p.val_real_igpdi_brl,
    p.val_real_igpdi_eur,
    p.val_real_cpi_usd,
    p.val_real_hicp_eur,
    p.n_cities,
    p.source_rows,
    p.absent_measures,
    p.ipca_base_month,
    p.igpm_base_month,
    p.igpdi_base_month,
    p.cpi_base_month,
    p.hicp_base_month,
    p.fx_usd_base_date,
    p.fx_eur_base_date,
    p.last_refresh
from pevs p
left join {{ ref('dim_geo_br') }} g
    on g.state_acronym = p.state_acronym
left join {{ ref('gold_produto_agrupamento') }} x
    on x.source = 'pevs' and x.code = p.product_code
    -- The TRIO in the join: without the table, a code present in both tables of a banco
    -- would match TWO bridge rows and the LEFT JOIN would double the sums.
    and x.tabela = p.tabela
