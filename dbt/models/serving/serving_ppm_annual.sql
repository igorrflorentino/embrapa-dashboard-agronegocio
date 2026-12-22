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
-- serving_ppm_annual — pre-aggregated PPM (livestock) mart for Pushdown Computing.
--
-- Rolls gold_ppm_production (year × UF × CITY × product) up to
-- (year × UF × product × family), dropping the municipality grain. Column-shaped
-- like serving_pevs_annual (NO área/yield — PPM is livestock), plus measure_kind so
-- a herd STOCK (Cabeças) is never conflated with an animal-production FLOW.
--
-- Keeping `family` IN the grain is non-negotiable for PPM: its products span
-- contagem (herd/eggs), volume (milk) and massa (honey/wool), so qty_native/qty_base
-- are only ever summed WITHIN a family — never the forbidden cross-family sum.
--
-- Backs (frontend_data_contract.md §3): overviewTS (GROUP BY year), productTS
-- (GROUP BY year, product_code), ufData (GROUP BY state_acronym).
--
-- Grain: one row per (reference_year, state_acronym, product_code, tabela, family,
-- absent_measures). `tabela` keeps a herd (3939) apart from an animal product (74): a produto
-- is (banco, tabela, código), so a code in both tables is two produtos. The last key adds a
-- row only while some Gold rows of a key lack a measure others carry
-- (macros/absent_measures.sql).
-- ────────────────────────────────────────────────────────────────────────────

with ppm as (

    select
        reference_year,
        state_acronym,
        product_code,
        family,
        -- `tabela` goes INTO the GRAIN; it is not lifted with `any_value`. It used to be,
        -- and `any_value` over a discriminator is the signature of the defect: it says "I
        -- know this varies and I am collapsing it". With a code in both PPM tables the rows
        -- would be SUMMED and the half on display would be arbitrary. The sibling
        -- `serving_pevs_annual` already grouped right: one rule, applied to one and not the other.
        tabela,
        -- Which of the summed measures these Gold rows lack, IN the grain: every Gold row
        -- under a mart row then agrees on which measures it has, so a reader's value ÷
        -- quantity, conditioned at the mart row, pairs the same Gold rows
        -- (macros/absent_measures.sql). A herd is STOCK and has no value in any row, by
        -- design: that absence is uniform, so it splits nothing and is not a defect.
        {{ absent_measures([
            'qty_native', 'qty_base',
            'val_yearfx_brl', 'val_yearfx_usd', 'val_yearfx_eur',
            'val_real_ipca_brl', 'val_real_ipca_usd', 'val_real_ipca_eur',
            'val_real_igpm_brl', 'val_real_igpm_eur',
            'val_real_igpdi_brl', 'val_real_igpdi_eur',
            'val_real_cpi_usd', 'val_real_hicp_eur'
        ]) }}                              as absent_measures,
        any_value(product_description)  as product_description,
        -- `measure_kind` IS still lifted, and that is right: it is DERIVED from the table
        -- (silver_ibge_ppm), so it is constant within the group now that the table is in
        -- the grain. Guarded by `assert_ppm_measure_kind_matches_tabela`.
        any_value(measure_kind)         as measure_kind,
        any_value(base_unit)            as base_unit,
        any_value(unit_native)          as unit_native,
        -- Summed WITHIN a family (family is in the grain) — never cross-family.
        sum(qty_native)                 as qty_native,
        sum(qty_base)                   as qty_base,
        sum(val_yearfx_brl)             as val_yearfx_brl,
        sum(val_yearfx_usd)             as val_yearfx_usd,
        sum(val_yearfx_eur)             as val_yearfx_eur,
        sum(val_real_ipca_brl)          as val_real_ipca_brl,
        sum(val_real_ipca_usd)          as val_real_ipca_usd,
        sum(val_real_ipca_eur)          as val_real_ipca_eur,
        -- IGP-M / IGP-DI deflation carried in BRL and EUR only (the BFF allowlist
        -- omits the USD-deflated combos, so materializing them would be dead bytes).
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
    from {{ ref('gold_ppm_production') }}
    where {{ hidden_code_predicate('ppm', 'product_code') }}
    group by reference_year, state_acronym, product_code, tabela, family, absent_measures

),

ppm_codes as (

    -- `tabela` is in the distinct because both joins below use it: without it the CTE would
    -- collapse the two halves into one code and the joins would lose the key they came for.
    select distinct product_code, tabela
    from ppm

),

-- Cross-source linkage, resolved here directly against dim_produto_catalog, the same
-- catalog gold_produto_agrupamento reads, on the whole identity (source, code, tabela).
-- This CTE predates PPM joining that bridge (v1.24.18) and was kept. A PPM produto with
-- no catalog row, or catalogued without an agrupamento, comes out with
-- agrupamento_id/agrupamento_nome NULL (the dashboard handles a NULL agrupamento).
ppm_xwalk as (

    select distinct
        x.agrupamento_id,
        x.agrupamento_nome,
        c.product_code as code,
        c.tabela
    from ppm_codes c
    -- Joins on the WHOLE KEY (source, code, tabela), the dim's grain since v1.39.0.
    -- Until v1.46.0 this join left the table out, and that was a documented ASSUMPTION:
    -- Gold carried a semantic discriminator (`measure_kind`), not the table id, and
    -- writing the `stock↔3939 / flow↔74` mapping here would have been a fourth copy of it.
    -- A code present in both tables would return TWO rows and the join would silently
    -- duplicate the fact's values.
    join {{ ref('dim_produto_catalog') }} x
        on x.source = 'ppm'
        and c.product_code = x.codigo_produto
        and c.tabela = x.tabela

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
    p.measure_kind,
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
from ppm p
left join {{ ref('dim_geo_br') }} g
    on g.state_acronym = p.state_acronym
-- The catalog row comes back to the fact on the same whole key. This join used to take the
-- code alone, so the agrupamento of a code registered in ONE table reached the other table's
-- rows too, and a code registered in both tables under two agrupamentos joined two rows here
-- and doubled its fact's values.
left join ppm_xwalk x
    on x.code = p.product_code
    and x.tabela = p.tabela
