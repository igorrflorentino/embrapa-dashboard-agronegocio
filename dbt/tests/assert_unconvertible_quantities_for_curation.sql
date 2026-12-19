-- Curation surface (WARN, not error): quantity readings that carry a value but
-- could NOT be normalised to a family base unit (qty_base IS NULL while a
-- qty_native exists). We never invent a conversion, so these rows ship with
-- qty_base NULL; this test keeps them visible instead of letting them disappear.
--
-- THREE causes, and only the first two are actionable:
--   1. family = 'desconhecida' WITH `unit_native` filled — the source unit is not in the
--      5 families; add a row to unit_family_conversions (or decide it is genuinely out
--      of scope).
--   2. a commodity unit (saca/@/bushel/barril) with no row in
--      product_unit_factors — supply the per-product to_base.
--   3. ⚠ `unit_native` NULL — the source reported a quantity number and NO unit. It is
--      not an unmapped unit, it is an ABSENT unit: no conversion table resolves it, and
--      inventing one would be inventing the data. The right handling is what already
--      happens (qty_base null, so the row never enters an aggregate).
--      It is the ONLY case firing today: 871 rows of gold_comtrade_flows with
--      family='desconhecida' and a null unit_native (measured 2026-08-30, 0,04% of the
--      banco). An earlier version of this comment listed only the first two causes and
--      sent the operator after a conversion row that would not exist.
--
-- Reading the result: split by the columns. `unit_native` filled = curation work;
-- `unit_native` null = a limitation of the source, nothing to do.
{{ config(severity='warn') }}

select 'gold_pevs_production' as model, family, unit_native, count(*) as n
from {{ ref('gold_pevs_production') }}
where qty_native is not null and qty_base is null
group by 1, 2, 3

union all

select 'gold_comex_flows' as model, family, unit_native, count(*) as n
from {{ ref('gold_comex_flows') }}
where qty_native is not null and qty_base is null
group by 1, 2, 3

union all

-- PPM spans contagem/volume/massa via the generic seed (arguably the most exposed to
-- an unmapped unit); COMTRADE degrades an unknown qty_unit_code to 'desconhecida' with
-- a NULL base. Both carry qty_native/qty_base, so surface their unconvertible rows on
-- the same curation worklist (DBT-2).
select 'gold_ppm_production' as model, family, unit_native, count(*) as n
from {{ ref('gold_ppm_production') }}
where qty_native is not null and qty_base is null
group by 1, 2, 3

union all

select 'gold_comtrade_flows' as model, family, unit_native, count(*) as n
from {{ ref('gold_comtrade_flows') }}
where qty_native is not null and qty_base is null
group by 1, 2, 3

union all

-- PAM shares the same unit-family seed path (the monetary + family-coherence tests
-- already cover it), so include it on the curation worklist too. Vacuous today (PAM's
-- only quantity unit is Toneladas, always convertible) but a future SIDRA 5457 revision
-- reporting an unmapped unit would otherwise produce a qty_native-not-null/qty_base-NULL
-- row that no curation surface catches (DBT-5).
select 'gold_pam_production' as model, family, unit_native, count(*) as n
from {{ ref('gold_pam_production') }}
where qty_native is not null and qty_base is null
group by 1, 2, 3
