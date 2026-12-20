-- Every município must be filterable at SOME sub-UF level. This is the invariant the
-- product actually uses (the geography cascade), and it replaces the `not_null` tests that
-- sat on `meso_code`/`micro_code` in the seed.
--
-- Why the swap (v1.46.9). IBGE keeps TWO sub-UF divisions that do not nest: the classic
-- one of 1990 (mesorregião → microrregião), FROZEN, and the 2017 one (região
-- intermediária → imediata), LIVE. A município created after 2017 never gets the classic
-- one. The old `not_null` tests warned forever about 5101837 · Boa Esperança do Norte (MT),
-- which has the modern division complete and is fully filterable — a warning no action
-- resolves. Permanent noise treated as a pending item trains people to ignore warnings,
-- which is the defect v1.46.4 fixed in `doctor`.
--
-- The right question is not "does it have a meso?" but "can this município be filtered?".
-- A município that lost BOTH divisions would vanish from the sub-UF cascade with nothing
-- breaking — that silence is exactly what this test closes, and no per-column `not_null`
-- reached it: each looked at its own column, and the condition is about the combination.
--
-- WARN (not error): a município outside the cascade degrades navigation for that place,
-- but corrupts no number — the same criterion as its siblings on `intermediaria_code` /
-- `imediata_code`, which keep `not_null` because the live division must cover them all.
--
-- Fails (returns rows) if a município has NO complete pair.

{{ config(severity='warn') }}

select
    city_code,
    city_name,
    state_acronym,
    meso_code,
    micro_code,
    intermediaria_code,
    imediata_code
from {{ ref('ibge_municipio_mesh') }}
where (meso_code is null or micro_code is null)
  and (intermediaria_code is null or imediata_code is null)
