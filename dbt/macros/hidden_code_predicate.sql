{#-
    hidden_code_predicate — the Ciclo de Vida visibility gate (F7), as a SQL predicate.

    Returns a NOT EXISTS clause that EXCLUDES any Gold row whose code equals a hidden
    commodity's code (dim_produto_visibility). Drop it into the WHERE of any model
    that enumerates commodities for a RESEARCHER (the serving marts, the quality union).
    A code with no hidden-code row passes (visible). The Python gateway's direct-Gold
    readers use the equivalent serving/sql.visibility_clause() against the SAME view
    (one source of truth).

    A produto's identity is (banco, TABELA, código), so in the multi-table bancos the
    predicate matches the table too: hiding the extração half (289) of a code leaves the
    silvicultura half (291) visible. Until v1.46.4 it matched only (source, code) and both
    halves vanished together — invisibly, because today the codes of the two tables are
    disjoint and the case never actually happened.

    A gate row WITHOUT a table (null or '') is a WILDCARD: it hides both halves, because an
    absent tag must hide everything — never nothing. Such a row should not exist any more:
    the writer has required the table on a new pevs/ppm entry since v1.39.0, and since
    v1.47.0 the not_null on dim_produto_visibility.tabela fails the build if one appears.

    ⚠ Why the subselect renames the column. Inside the NOT EXISTS, an unqualified `tabela`
    resolves to the INNER scope: `v.tabela = tabela` becomes a tautology that hides both
    halves again while looking correct. Measured against BigQuery on 2026-08-30 — the
    naive form made the 291 half disappear along with the other. By exposing the gate's
    column as `_vis_tabela`, the name `tabela` no longer exists in the inner scope and can
    only resolve to the Gold row, which is what has to be compared. Do not swap this for a
    "simpler" comparison.

    Args:
      source_literal — the short source token of THIS model's Gold table
                       (pevs | pam | ppm | comex | comtrade), matched against
                       dim_produto_visibility.source.
      code_column    — the product/NCM/HS code column in this model.
-#}
{% macro hidden_code_predicate(source_literal, code_column) -%}
    not exists (
        select 1 from (
            select source, code, tabela as _vis_tabela
            from {{ ref('dim_produto_visibility') }}
        ) v
        where v.source = '{{ source_literal }}'
          and {{ code_column }} = v.code
{%- if source_literal in bancos_multi_tabela() %}
          and (
              v._vis_tabela is null
              or v._vis_tabela = ''
              or v._vis_tabela = tabela
          )
{%- endif %}
    )
{%- endmacro %}
