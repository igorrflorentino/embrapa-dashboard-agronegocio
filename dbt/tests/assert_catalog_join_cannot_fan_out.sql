-- One dim row per (source, code) for pam and ppm: what a catalog join on the PAIR assumes.
--
-- `serving_pam_annual` joins `dim_produto_catalog` on `(source, codigo_produto)` — without
-- the SIDRA table, and there that is NOT an assumption: PAM is a single-table banco
-- (5457), so a code cannot appear twice in the dim.
--
-- `serving_ppm_annual` used to join the same way, and there it WAS an assumption — Gold
-- carried a semantic discriminator (`measure_kind`) and not the table id, so writing the
-- `stock↔3939 / flow↔74` mapping into the join would have been a fourth copy of a decision
-- that already lives in `.env`, in the curation validator and in the doctor registry.
-- Since v1.46.0 the id travels in the fact and that join uses the whole key.
--
-- Since v1.39.0 the dim's grain is (codigo_produto, source, tabela), so a code present in
-- BOTH tables of a multi-table banco would return TWO rows — and a join on the pair would
-- fan out, DOUBLING the fact's values. Silently: no error, just doubled numbers in a mart.
--
-- This test turns that silence into a loud failure. For PPM it no longer guards a mart's
-- join (that one carries the table since v1.46.0): it guards the disjointness itself,
-- which every reader still matching on the pair relies on. If it fires, the fix is NOT to
-- loosen it: give that join the table, or decide that the code must not exist in both
-- halves. `embrapa doctor` → `shared-code` warns earlier, in Gold, without a build.

select source, codigo_produto, count(*) as linhas
from {{ ref('dim_produto_catalog') }}
where source in ('pam', 'ppm')
group by source, codigo_produto
having linhas > 1
