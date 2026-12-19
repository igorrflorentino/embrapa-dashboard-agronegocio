{{ config(materialized='table') }}

-- ────────────────────────────────────────────────────────────────────────────
-- gold_produto_agrupamento — cross-source product bridge (RESOLVED to exact codes).
--
-- The same physical produto wears a different code in each banco: the IBGE surveys
-- (PEVS, PAM, PPM) use a SIDRA product code within one SIDRA table (PEVS and PPM span
-- two), COMEX an 8-digit NCM, COMTRADE a 6-digit HS. Every cross-source analysis
-- (export coefficient, world market share, price spread, trade mirror, harvest→shipment
-- lag) must join the SAME produto across them — and that link is domain knowledge, not
-- a SELECT DISTINCT.
--
-- The editable Curadoria catalog registers each produto by its identity, the trio
-- (banco, tabela, código), with an EXACT code (`codigo_produto`; no prefixes). This
-- model joins those trios to the ones that actually appear in the five Gold fact
-- tables, emitting exact (source, code, tabela) → agrupamento rows so a consumer joins
-- on equality, over the whole trio. A Gold produto not in the catalog is simply absent
-- here → "unlinked" (graceful degradation), never an error.
--
-- Grain: one row per (source, code, tabela) — the trio, as everywhere in the project.
--
-- ⚠ INVARIANT (load-bearing): `(codigo_produto, source, tabela)` is unique in the
-- catalog, and the join below matches the WHOLE trio, so a Gold produto resolves to AT
-- MOST one agrupamento_id — the marts' cross-source LEFT JOIN cannot FAN OUT and double
-- sums of qty_base/val_*. Until v1.46.9 this text claimed `(codigo_produto, source)` was
-- unique in the catalog: it was not (the catalog's test was always on the trio), and the
-- join matched only the pair — a code in both tables of a banco, with different
-- agrupamentos, would have doubled the sums. The `unique_combination_of_columns` on
-- (source, code, tabela) in _gold.yml is the build guard, and
-- `assert_serving_conserved_gold` is the value guard.
-- ────────────────────────────────────────────────────────────────────────────

with xwalk as (

    -- The editable Curadoria catalog (dim_produto_catalog), the SOT that replaced
    -- the commodity_crosswalk seed. Each row is one exact (source, codigo_produto, tabela).
    -- A produto registered WITHOUT an agrupamento (agrupamento_id null) can't be
    -- cross-linked, so it is excluded from the crosswalk — matching the serving
    -- layer's produto_catalog() skip. Keeps agrupamento_id/_nome NOT NULL here (and
    -- those produtos still appear in single-banco views via gold_<source>_production).
    select agrupamento_id, agrupamento_nome, source, codigo_produto, tabela
    from {{ ref('dim_produto_catalog') }}
    where agrupamento_id is not null

),

source_codes as (

    -- PAM and PPM joined the bridge in v1.24.18 (the coordinated change this note
    -- used to reserve: union below + accepted_values in _gold.yml + the buckets in
    -- webapi/seam_base.produto_catalog, which would KeyError on an unknown source).
    --
    -- Joining the bridge changes no computation by itself: every cross-source view asks
    -- for its sources BY NAME (seam_base._codes(agrupamento_id, source)), so a banco
    -- enters a view only when that view names it. The views that divide by production
    -- (export coefficient, price spread) name BOTH IBGE surveys, 'pevs' and 'pam', on
    -- purpose: the customs side cannot tell native extraction from a planted crop (the
    -- NCM separates processing, not origin), and the two surveys are disjoint by
    -- construction, so the sum does not double-count. Market share names
    -- 'comex'/'comtrade'. In the multi-fonte picker every banco is a series of its own,
    -- which a researcher places on the axis.
    select distinct 'pevs' as source, product_code as code, tabela
    from {{ ref('gold_pevs_production') }}
    union all
    select distinct 'pam' as source, product_code as code, tabela
    from {{ ref('gold_pam_production') }}
    union all
    select distinct 'ppm' as source, product_code as code, tabela
    from {{ ref('gold_ppm_production') }}
    union all
    select distinct 'comex' as source, ncm_code as code, tabela
    from {{ ref('gold_comex_flows') }}
    union all
    select distinct 'comtrade' as source, cmd_code as code, tabela
    from {{ ref('gold_comtrade_flows') }}

)

select distinct
    x.agrupamento_id,
    x.agrupamento_nome,
    c.source,
    c.code,
    c.tabela
from source_codes c
join xwalk x
    on c.source = x.source
    and c.code = x.codigo_produto
    -- The TABLE is part of the join (v1.47.0). Without it the join matched `(source,
    -- code)` against a catalog that is unique on the TRIO: a code in both tables of a
    -- banco, with different agrupamentos, would FAN OUT and double the sums of
    -- qty_base/val_*. This model's header used to state as an invariant that
    -- `(codigo_produto, source)` was unique in the catalog — it was not, and this is
    -- the fix.
    and c.tabela = x.tabela
