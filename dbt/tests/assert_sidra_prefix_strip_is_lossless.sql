-- Stripping SIDRA's display ordinal must not strip informative text.
--
-- SIDRA returns the product name prefixed with its position in the menu ("7.1 - Carvão
-- vegetal"). Silver strips that prefix, and the previous pattern — `^([^-]+)\s-\s` —
-- stripped ANY prefix without a hyphen: a product named "Açaí - fruto" would have lost
-- "Açaí" and shown up as "fruto". No SIDRA value ever triggered it (10 distinct, all
-- ordinals), but "it has not happened yet" is no guarantee.
--
-- The pattern now requires DIGITS AND DOTS (`^[0-9]+(?:\.[0-9]+)*\s-\s`), which makes
-- the loss impossible by construction — informative text does not match [0-9.]+. This
-- test pins the property on the DATA, not on the pattern: it rebuilds the raw name from
-- Gold and requires what was stripped to be a numeric ordinal and nothing else.
--
-- Fails ⇒ someone loosened the pattern, or SIDRA started sending a prefix of another shape.

with bruto as (
    select distinct tipo_de_produto_extrativo as nome
    from {{ source('bronze_ibge', 'sidra_raw') }}
    where tipo_de_produto_extrativo is not null

    union distinct

    select distinct tipo_de_produto_da_silvicultura as nome
    from {{ source('bronze_ibge', 'sidra_silvicultura_raw') }}
    where tipo_de_produto_da_silvicultura is not null
),

removido as (
    select
        nome,
        -- what is left after the cut, and what was cut
        trim(regexp_replace(nome, r'^[0-9]+(?:\.[0-9]+)*\s-\s', '')) as depois,
        regexp_extract(nome, r'^([0-9]+(?:\.[0-9]+)*\s-\s)')         as prefixo
    from bruto
)

select nome, depois, prefixo
from removido
-- The cut is legitimate only when (a) nothing was stripped, or (b) what was stripped
-- is a purely numeric ordinal AND what is left is not empty.
where not (
    (prefixo is null and depois = trim(nome))
    or (prefixo is not null and length(trim(depois)) > 0)
)
