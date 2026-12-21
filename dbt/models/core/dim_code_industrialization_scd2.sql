{{
    config(
        materialized='view',
        schema=env_var('BQ_SERVING_DATASET', 'serving'),
        enabled=var('enable_curation', false)
    )
}}

-- Researcher-editable per-produto industrialization (an 8-level scale, Commodity Pura →
-- Manufaturado Especializado). This model is gated by the `enable_curation` var in the
-- config above, which dbt_project.yml sets to true, so it builds unless a run turns it off
-- (and with it the value-added analysis + the industrialization editor's reads). The SAME
-- var gates dim_flow_market_scd2 (the
-- (customs procedure × flow) market-nature) — both derived attributes are edit-driven again.

-- ────────────────────────────────────────────────────────────────────────────
-- dim_code_industrialization_scd2 — Type-2 SCD over the researchers' append-only
-- per-produto industrialization log. Classifies a raw Gold CODE (the SIDRA product of
-- PEVS, PAM or PPM / NCM / HS6) on an open-vocabulary 8-level ordinal scale from a raw
-- commodity (Commodity Pura) to a specialized manufactured good (Manufaturado
-- Especializado) — the level the value-added analysis needs to split COMEX exports.
--
-- Each "Aplicar" in the Curadoria panel appends ONE immutable row to
-- research_inputs.code_industrialization_log (written by the Python data-access
-- layer, never by dbt) — the Gold tables are NEVER overwritten. This view derives
-- the timeline per (source, code, tabela):
--   valid_from = edited_at of this version
--   valid_to   = LEAD(edited_at) — when the next edit superseded it (NULL = open)
--   is_current = valid_to IS NULL
--
-- Materialized as a VIEW on purpose: the log is small, and a view means a fresh
-- INSERT from the curation panel is visible to the UI immediately, with no dbt
-- rebuild. The dashboard reads the is_current rows by (source, code, tabela)
-- (serving/sql.current_code_industrialization) and matches them to the catalog's
-- produtos — an unclassified produto surfaces as "a classificar" (the dynamic
-- worklist). That reader matched on the pair (source, code) until v1.108.65.
--
-- Grain: one row per (source, code, tabela, version). `tabela` is in the key
-- because PEVS and PPM each join two SIDRA tables under one source token.
-- ────────────────────────────────────────────────────────────────────────────

with log as (

    select
        source,
        code,
        industrialization_level,
        note,
        edited_by,
        edited_at,
        change_id,
        -- Part of the produto identity (banco/source + TABELA + code): PPM and PEVS
        -- each join two SIDRA tables under one token. It has to reach this point
        -- because the versioning window partitions by it.
        -- The banco's default when the historical log carries no table (comex/comtrade/pam
        -- were born without one). The ONLY place in the project that handles the absence;
        -- from here down the trio is NOT NULL in every layer.
        {{ tabela_com_padrao('tabela', 'source') }} as tabela
    from {{ source('research_inputs', 'code_industrialization_log') }}

),

versioned as (

    select
        source,
        code,
        industrialization_level,
        note,
        edited_by,
        edited_at,
        tabela,
        -- Order by edit time, breaking ties on the surrogate change_id so two
        -- edits in the same instant still get a deterministic version sequence.
        row_number() over w     as version,
        lead(edited_at) over w  as valid_to
    from log
    window w as (partition by {{ chave_produto('code', 'source') }} order by edited_at, change_id)

)

select
    source,
    code,
    -- See dim_produto_catalog: part of the produto identity.
    tabela,
    version,
    industrialization_level,
    note,
    edited_by,
    edited_at        as valid_from,
    valid_to,
    valid_to is null as is_current
from versioned
