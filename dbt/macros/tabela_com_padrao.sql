{#-
  The TABLE of a curation-log row, with the banco's default when it is null.

  The logs in `research_inputs` are APPEND-ONLY and keep rows written before the table
  existed as a concept for that banco. Measured 2026-08-30: comex (303), comtrade (519)
  and pam (29) have the column null in EVERY row — there was never another possible value
  for them, because each of these bancos has a single table. (The writer still stores
  NULL for them: serving.curation._sem_tabela_padrao turns the default back into None.)

  This macro does NOT rewrite the log; it completes the read at the boundary. It is the
  only place in the project where the absence is handled, and after it the trio
  `(banco, tabela, código)` is non-null in every layer — which is the point: without
  this, the comex Gold (which carries `tabela = 'ncm'`) would not match a null catalog
  and EVERY comex produto would lose its agrupamento.

  Multi-table bancos (pevs, ppm) have NO default, on purpose: guessing the half would be
  inventing data. Measured 2026-08-30: none of their live rows has a null table (the only
  two belong to the test code 9999999, and the current one is a tombstone). The `not_null`
  on the column in the dims turns that into a build error, should it stop being true.

  Args:
    tabela_col — the table column in the log.
    banco_col  — the banco/source column in the log.
-#}
{% macro tabela_com_padrao(tabela_col='tabela', banco_col='banco') -%}
    coalesce(
        {{ tabela_col }},
        case {{ banco_col }}
            when 'pam'         then '{{ var("pam_table_id") }}'
            when 'ibge_pam'    then '{{ var("pam_table_id") }}'
            when 'comex'       then '{{ var("comex_table_id") }}'
            when 'mdic_comex'  then '{{ var("comex_table_id") }}'
            when 'comtrade'    then '{{ var("comtrade_table_id") }}'
            when 'un_comtrade' then '{{ var("comtrade_table_id") }}'
        end
    )
{%- endmacro %}
