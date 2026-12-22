{#-
    The SILVICULTURE half of PEVS (SIDRA t291, planted forest) — the sibling of
    silver_ibge_pevs, which carries the EXTRACTION half (t289, native forest).

    Deliberately a mirror rather than a parameterized shared model: the two feed one
    Gold table (`gold_pevs_production`, discriminated by `tabela`) but they read
    different Bronze tables with different product-code columns, and keeping each
    model local is what let PAM and PPM ship without touching the live PEVS path.
    silver_ibge_pevs's header applies here as written — including why both are tables
    rebuilt whole on every build, not incremental, since v1.108.80 (here the incremental
    run billed 0.296 GiB, 0.267 read + 0.029 merge, against 0.261 for the full rebuild).

    See PLANS/silvicultura_source.md.
-#}

{{
    config(
        materialized='table',
        partition_by={
            'field': 'reference_year',
            'data_type': 'int64',
            'range': {'start': 1970, 'end': 2050, 'interval': 1}
        },
        cluster_by=['state_acronym', 'product_code', 'variable_code']
    )
}}

{#-
    Bronze is append-only; this model keeps the latest ingestion per natural key (the
    `qualify` below). The dead-weight note in silver_ibge_pevs's header applies to
    bronze_ibge.sidra_t291_raw the same way: every full re-ingest appends another copy of
    the history, which this model reads and its `qualify` discards.
-#}

with deduplicated as (

    -- Bronze is append-only; keep only the latest ingestion per natural key.
    select *
    from {{ source('bronze_ibge', 'sidra_silvicultura_raw') }}
    where variavel_codigo in (
              '{{ var("silvicultura_variable_quantity") }}',
              '{{ var("silvicultura_variable_value") }}'
          )
      and nivel_territorial = 'Município'
    -- NORMALIZE the unit in the dedup key with lower(trim(...)) — the SAME normalization the
    -- unit_family_conversions / historical_currency_factors joins already apply. Without it, a
    -- cosmetic source RE-LABEL (case/whitespace) of an already-ingested cell would land the
    -- revised row in a DIFFERENT partition from the stale one, so BOTH survive latest-wins and
    -- Gold's max() pivot collapses them by magnitude, not recency. Never observed in the ingested
    -- history and guarded downstream by assert_silvicultura_conserved_silver_to_gold, so this is defensive.
    qualify row_number() over (
        partition by ano, municipio_codigo, tipo_de_produto_da_silvicultura_codigo, variavel_codigo, lower(trim(unidade_de_medida))
        order by ingestion_timestamp desc
    ) = 1

),

parsed as (

    select
        cast(ano as int64)                                                          as reference_year,
        municipio_codigo                                                            as city_code,
        regexp_replace(municipio, r'\s-\s[A-Z]{2}$', '')                            as city_name,
        regexp_extract(municipio, r'\s-\s([A-Z]{2})$')                              as state_acronym,
        -- Product code comes directly from SIDRA (the classification-194
        -- category id, e.g. "3455"). The product_description is also taken
        -- from SIDRA — the leading display ordinal (e.g. "1.3 - ") is stripped.
        --
        -- The ordinal is anchored to DIGITS AND DOTS ONLY. The earlier pattern was
        -- `^([^-]+)\s-\s`, which strips ANY prefix without a hyphen: a produto named
        -- "Açaí - fruto" would have lost "Açaí" and displayed as "fruto". No SIDRA value
        -- has ever tripped it (10 distinct, all numeric ordinals), but "it has not
        -- happened yet" is not a guarantee — and this one IS guaranteeable, because
        -- informative text can never match [0-9.]+.
        --
        -- Why strip at all: the ordinal is a POSITION IN SIDRA'S MENU, not an attribute of
        -- the produto — carvão vegetal is "7.1" in t289 and "1.1" in t291, so keeping it
        -- would show the same produto under two different numbers depending on the half.
        tipo_de_produto_da_silvicultura_codigo                                            as product_code,
        trim(regexp_replace(tipo_de_produto_da_silvicultura, r'^[0-9]+(?:\.[0-9]+)*\s-\s', ''))       as product_description,
        variavel_codigo                                                             as variable_code,
        variavel                                                                    as variable_name,
        unidade_de_medida                                                           as unit_of_measure,
        {{ safe_numeric('valor', dash_is_zero=true) }}                              as raw_numeric_value,
        ingestion_timestamp
    from deduplicated

)

select
    -- The source's TABLE, stamped HERE, in the first typed layer: each Silver model knows
    -- which table it reads, so the fact is born where it is known instead of being rebuilt
    -- later. It closes the trio `(banco, tabela, código)` in EVERY banco:
    -- 291, the silviculture half of PEVS.
    -- So the Gold unions are a plain `select *` and no consumer branches on the banco to
    -- learn whether it has a table. See docs/audits/chave_produto_audit_2026-08-30.md.
    '{{ var("silvicultura_table_id") }}' as tabela,
    p.reference_year,
    p.city_code,
    p.city_name,
    p.state_acronym,
    p.product_code,
    p.product_description,
    p.variable_code,
    p.variable_name,
    p.unit_of_measure,

    -- Monetary values: apply the currency seed factor (which embeds both the
    -- "Mil" multiplier AND the cumulative reform divisions Cz$→...→R$). The
    -- seed join is date-aware because the name "Mil Cruzeiros" was used for
    -- three distinct currencies (1942 Cr$, 1970 Cr$, 1990 Cr$) with different
    -- factors; the year range disambiguates. The IPCA chain index only
    -- captures inflation, NOT currency reforms — without this factor,
    -- pre-1994 values come out 10^6 to 10^9 times too large.
    -- Quantity values are NOT scaled here: physical-unit conversion is owned by
    -- the unit-family seeds below (qty_base). The old "x1000 if mil" branch was
    -- removed — it never fired for the current units and would wrongly inflate
    -- 'milheiro' (which now converts via to_base=1000).
    case
        when p.variable_code = '{{ var("silvicultura_variable_value") }}' then
            p.raw_numeric_value * fx.brl_factor
        else
            p.raw_numeric_value
    end as numeric_value,

    case when p.variable_code = '{{ var("silvicultura_variable_value") }}' then true else false end as is_monetary_value,

    -- ── Physical-unit family (quantity rows only) ────────────────────────────
    -- unit_native is the source label, kept verbatim for display/audit.
    -- family / base_unit / to_base come from the unit-family seeds: the
    -- per-product crosswalk (ufp) overrides the generic table (ufc); an unknown
    -- unit falls to 'desconhecida' with a NULL qty_base (never an invented
    -- conversion — surfaced for curation by a dedicated test). Commodity units
    -- (saca/@/bushel/barril) carry a family but a NULL generic factor, so
    -- qty_base stays NULL until the product crosswalk supplies to_base.
    case when p.variable_code = '{{ var("silvicultura_variable_quantity") }}'
        then p.unit_of_measure end                          as unit_native,
    case when p.variable_code = '{{ var("silvicultura_variable_quantity") }}'
        then coalesce(ufp.family, ufc.family, 'desconhecida') end as family,
    case when p.variable_code = '{{ var("silvicultura_variable_quantity") }}'
        then coalesce(ufp.base_unit, ufc.base_unit) end     as base_unit,
    case when p.variable_code = '{{ var("silvicultura_variable_quantity") }}'
        then p.raw_numeric_value end                        as qty_native,
    case when p.variable_code = '{{ var("silvicultura_variable_quantity") }}'
        then p.raw_numeric_value * coalesce(ufp.to_base, ufc.to_base) end as qty_base,

    p.ingestion_timestamp
from parsed p
left join {{ ref('historical_currency_factors') }} fx
    on lower(trim(p.unit_of_measure)) = lower(trim(fx.unit_of_measure))
    and p.reference_year between fx.year_from and fx.year_to
left join {{ ref('unit_family_conversions') }} ufc
    on lower(trim(p.unit_of_measure)) = ufc.unit_raw
-- Per-product unit override. Staged/inert today: the seed ships only
-- source='_reference' sentinel rows (which this 'pevs' filter excludes by design),
-- so nothing is overridden yet — see seeds/_seeds.yml. `source='pevs'` is deliberate
-- and not a copy-paste slip: the seed's source is the BANCO, and silviculture shares
-- `ibge_pevs` with the extraction half. The product codes differ (3455-3457 vs
-- 3433-3435), so one namespace cannot cross-apply an override to the wrong half.
left join {{ ref('product_unit_factors') }} ufp
    on ufp.source = 'pevs'
    and ufp.product_code = p.product_code
    and lower(trim(p.unit_of_measure)) = ufp.unit_raw
