-- One dim row per (source, code) for pam and ppm: what a catalog join on the PAIR assumes.
--
-- Since v1.39.0 the dim's grain is (codigo_produto, source, tabela), so a code present in
-- BOTH tables of a multi-table banco returns TWO rows, and a join on the pair fans out,
-- DOUBLING the fact's values. Silently: no error, just doubled numbers.
--
-- No serving mart joins the catalog on the pair any more. `serving_ppm_annual` did, and
-- there it WAS an assumption: until v1.46.0 Gold carried a semantic discriminator
-- (`measure_kind`) and not the table id. Its catalog join took the whole key from v1.46.0,
-- and the join that brings the catalog row back to the fact took it in v1.108.68.
-- `serving_pam_annual` joined on the pair because PAM has one table (5457), and takes the
-- whole key since v1.108.68 too, so that every banco joins its catalog in one shape.
--
-- The test stays as the loud failure for any reader that still matches a produto on the
-- pair. If it fires, the fix is NOT to loosen it: give that reader the table, or decide
-- that the code must not exist in both halves. `embrapa doctor` → `shared-code` warns
-- earlier, in Gold, without a build, and its docstring lists what still matches on the pair.

select source, codigo_produto, count(*) as linhas
from {{ ref('dim_produto_catalog') }}
where source in ('pam', 'ppm')
group by source, codigo_produto
having linhas > 1
