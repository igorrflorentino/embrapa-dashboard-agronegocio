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
    `qualify` below) and is rebuilt whole on every build.

    A TABLE, NOT INCREMENTAL (v1.108.80, measured on the prod builds of 2026-12-21/22).
    Until then this model and its four siblings (silver_ibge_pam, silver_ibge_ppm,
    silver_ibge_silvicultura, silver_comtrade_flows) were incremental: insert_overwrite by
    reference_year, re-processing only the years with a newer Bronze ingestion. That never
    saved a byte. The year filter was a JOIN against the affected years, not a constant,
    on a column that is neither Bronze's partition (the ingestion day) nor its leading
    cluster column (municipio_codigo), so BigQuery pruned nothing: each incremental build
    read the whole Bronze and then paid a second job to merge the partitions. With 2 of
    the 40 years affected here, it billed 1.392 GiB (1.337 read + 0.055 merge) where the
    full rebuild of the same day billed 1.314 GiB; across the five models, 8.30 GiB per
    build against 7.64. A rebuild is cheaper, is one job instead of two, and retires the
    two traps the incremental contract carried: a seed edit (historical_currency_factors,
    unit_family_conversions, product_unit_factors) needed --full-refresh to reach the
    years already built, and the `>=` boundary of v1.33.22 decided which years re-ran.
    What WOULD shrink the scan (reading only the newest ingestion partitions and merging
    by natural key) is in docs/operations_runbook.md § BigQuery spend, with the point at
    which it becomes worth its risk.

    THE BRONZE IT SCANS ACCUMULATES DEAD WEIGHT. Every full re-ingest (reconcile, --full,
    a retried failure) appends another copy of the history, which this model reads and its
    `qualify` discards. Superseded rows were 88.4% of bronze_ibge.sidra_t289_raw (34.4M of
    38.9M) and 70.2% of bronze_pam.sidra_t5457_raw (39.7M of 56.6M) when they were deleted
    on 2026-09-26, keeping the latest row per natural key and, for the 89 keys IBGE revised,
    the first ingestion of each value. A read-only proof showed this model picks the
    identical row per key before and after, and a verified backup is in
    gs://…-datalake/backups/bronze-pre-poda-20260926T031526Z/. The revision rows must stay:
    the GCS raw zone does NOT keep history (files are overwritten per window, noncurrent
    versions deleted after 30 days), so Bronze is the only record of an older fetch.
    Copies re-accumulate with every full re-ingest — procedure, proof and restore in
    docs/operations_runbook.md.
-#}

with deduplicated as (

    -- Bronze is append-only; keep only the latest ingestion per natural key.
    select *
    from {{ source('bronze_ibge', 'sidra_raw') }}
    where variavel_codigo in (
              '{{ var("ibge_variable_quantity") }}',
              '{{ var("ibge_variable_value") }}'
          )
      and nivel_territorial = 'Município'
    -- NORMALIZE the unit in the dedup key with lower(trim(...)) — the SAME normalization the
    -- unit_family_conversions / historical_currency_factors joins already apply. Without it, a
    -- cosmetic source RE-LABEL (case/whitespace) of an already-ingested cell would land the
    -- revised row in a DIFFERENT partition from the stale one, so BOTH survive latest-wins and
    -- Gold's max() pivot collapses them by magnitude, not recency. Never observed in the ingested
    -- history and guarded downstream by assert_pevs_conserved_silver_to_gold, so this is defensive.
    qualify row_number() over (
        partition by ano, municipio_codigo, tipo_de_produto_extrativo_codigo, variavel_codigo, lower(trim(unidade_de_medida))
        order by ingestion_timestamp desc
    ) = 1

),

parsed as (

    select
        cast(ano as int64)                                                          as reference_year,
        municipio_codigo                                                            as city_code,
        regexp_replace(municipio, r'\s-\s[A-Z]{2}$', '')                            as city_name,
        regexp_extract(municipio, r'\s-\s([A-Z]{2})$')                              as state_acronym,
        -- Product code comes directly from SIDRA (the classification-193
        -- category id, e.g. "3405"). The product_description is also taken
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
        tipo_de_produto_extrativo_codigo                                            as product_code,
        trim(regexp_replace(tipo_de_produto_extrativo, r'^[0-9]+(?:\.[0-9]+)*\s-\s', ''))       as product_description,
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
    -- 289, the native-extraction half of PEVS.
    -- So the Gold unions are a plain `select *` and no consumer branches on the banco to
    -- learn whether it has a table. See docs/audits/chave_produto_audit_2026-08-30.md.
    '{{ var("ibge_table_id") }}' as tabela,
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
        when p.variable_code = '{{ var("ibge_variable_value") }}' then
            p.raw_numeric_value * fx.brl_factor
        else
            p.raw_numeric_value
    end as numeric_value,

    case when p.variable_code = '{{ var("ibge_variable_value") }}' then true else false end as is_monetary_value,

    -- ── Physical-unit family (quantity rows only) ────────────────────────────
    -- unit_native is the source label, kept verbatim for display/audit.
    -- family / base_unit / to_base come from the unit-family seeds: the
    -- per-product crosswalk (ufp) overrides the generic table (ufc); an unknown
    -- unit falls to 'desconhecida' with a NULL qty_base (never an invented
    -- conversion — surfaced for curation by a dedicated test). Commodity units
    -- (saca/@/bushel/barril) carry a family but a NULL generic factor, so
    -- qty_base stays NULL until the product crosswalk supplies to_base.
    case when p.variable_code = '{{ var("ibge_variable_quantity") }}'
        then p.unit_of_measure end                          as unit_native,
    case when p.variable_code = '{{ var("ibge_variable_quantity") }}'
        then coalesce(ufp.family, ufc.family, 'desconhecida') end as family,
    case when p.variable_code = '{{ var("ibge_variable_quantity") }}'
        then coalesce(ufp.base_unit, ufc.base_unit) end     as base_unit,
    case when p.variable_code = '{{ var("ibge_variable_quantity") }}'
        then p.raw_numeric_value end                        as qty_native,
    case when p.variable_code = '{{ var("ibge_variable_quantity") }}'
        then p.raw_numeric_value * coalesce(ufp.to_base, ufc.to_base) end as qty_base,

    p.ingestion_timestamp
from parsed p
left join {{ ref('historical_currency_factors') }} fx
    on lower(trim(p.unit_of_measure)) = lower(trim(fx.unit_of_measure))
    and p.reference_year between fx.year_from and fx.year_to
left join {{ ref('unit_family_conversions') }} ufc
    on lower(trim(p.unit_of_measure)) = ufc.unit_raw
-- Per-product unit override. Staged/inert today: the seed ships only
-- source='_reference' sentinel rows (which this 'pevs' filter excludes by
-- design), so no PEVS unit is overridden yet — see seeds/_seeds.yml. The join
-- is wired and correct; it activates the moment a real 'pevs' row is added.
left join {{ ref('product_unit_factors') }} ufp
    on ufp.source = 'pevs'
    and ufp.product_code = p.product_code
    and lower(trim(p.unit_of_measure)) = ufp.unit_raw
