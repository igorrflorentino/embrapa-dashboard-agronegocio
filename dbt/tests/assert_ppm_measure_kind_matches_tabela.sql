-- `measure_kind` is DERIVED from the table, never an independent fact.
--
-- It is the surviving twin of the `origem` column v1.46.1 removed: like that one, it maps
-- 1-to-1 to the table (3939 → stock, 74 → flow). The 2026-08-30 audit decided to KEEP it,
-- for a real difference — `origem` was just another name for the table, while stock/flow
-- is an AGGREGATION RULE (a stock is not summed across years). Replacing it with
-- `tabela = '3939'` would leak a SIDRA table id into every UI branch, and would break the
-- day another banco has stocks.
--
-- What makes the decision safe is that it is derived (`silver_ibge_ppm` computes it with
-- a `case` over the table) and not autonomous. This test is what keeps it from becoming
-- autonomous again: if someone starts writing it by hand, or changes the `case`, the two
-- diverge and the build stops. Without it, keeping it would depend on nobody touching it.
--
-- Fails (returns rows) if any (tabela, measure_kind) pair in Gold contradicts the map.

select
    tabela,
    measure_kind,
    count(*) as n
from {{ ref('gold_ppm_production') }}
where measure_kind != case
        when tabela = '{{ var("ppm_herd_table_id") }}' then 'stock'
        else 'flow'
    end
group by tabela, measure_kind
