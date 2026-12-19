{{ config(materialized='view') }}

-- ────────────────────────────────────────────────────────────────────────────
-- dim_produto_visibility — the HIDDEN-produto registry for the Ciclo de Vida
-- visibility gate (F7).
--
-- A researcher can set a commodity's VISIBILIDADE to 'oculto': keep its data in Gold but
-- HIDE the commodity from the dashboard. (Visibility is now its own axis, independent of
-- INGESTAO — a paused produto stays visible unless it is also hidden. Rows written before
-- the split carry the retired `ciclo_de_vida` prose and are translated by the
-- catalog_visibilidade macro, the single place that knows that mapping.)
-- This view emits ONLY the identity (source, code, tabela) of such hidden produtos
-- (the exact codigo_produto; latest-wins, active). The gate is a NOT EXISTS predicate
-- over this view (see macros/hidden_code_predicate.sql + serving/sql.visibility_clause):
-- a Gold produto with NO row here stays visible — so any produto outside the catalog
-- is unaffected.
--
-- Kept SEPARATE from dim_produto_catalog ON PURPOSE: the Curadoria admin editor,
-- the orphan/lifecycle readers and gold_produto_agrupamento must still see a
-- hidden-but-active row (you have to be able to edit/un-hide it). The gate only
-- touches the RESEARCHER-facing Gold reads (marts, direct-Gold readers, cross-source
-- picker). `banco` is already the short source token (pevs/pam/ppm/comex/comtrade),
-- matching the Gold tables' source — verified on prod data.
--
-- Grain: one row per hidden (source, code, tabela). Empty when nothing is hidden; what
-- it holds changes with each catalog edit, so read it instead of assuming either way.
-- ────────────────────────────────────────────────────────────────────────────

with current_catalog as (

    select
        banco           as source,
        codigo_produto,
        -- Part of the produto identity. The `partition by` below works without it
        -- because it is evaluated over the source relation; the final SELECT does not,
        -- since it reads this CTE.
        -- The banco's default when the historical log carries no table (comex/comtrade/pam
        -- were born without one). The ONLY place in the project that handles the absence;
        -- from here down the trio is NOT NULL in every layer.
        {{ tabela_com_padrao('tabela', 'banco') }} as tabela,
        {{ catalog_visibilidade() }} as visibilidade_efetiva,
        active,
        -- Latest-wins per key; same tie-breaker note as dim_produto_catalog: a
        -- same-microsecond change_id tie is deterministic but not true write-order —
        -- unreachable for human edits, and the unique_combination(source, code, tabela) test on this
        -- model is the backstop. This ORDER BY is replicated across the serving readers.
        row_number() over (
            partition by {{ chave_produto() }}
            order by edited_at desc, change_id desc
        ) as _rn
    from {{ source('research_inputs', 'produto_catalog_log') }}

)

select
    source,
    codigo_produto as code,
    -- See dim_produto_catalog: part of the produto identity.
    tabela
from current_catalog
where _rn = 1
  and active
  and visibilidade_efetiva = 'oculto'
