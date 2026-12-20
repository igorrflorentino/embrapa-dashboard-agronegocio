{#-
  The bancos that union TWO SIDRA tables under one token — by the SHORT token, the
  vocabulary of the visibility gate and of the dims (pevs | pam | ppm | comex | comtrade).

  PEVS: extração t289 × silvicultura t291. PPM: rebanho 3939 × produção animal 74.
  The other bancos carry `tabela` in Gold too since v1.47.0, but as a constant (pam 5457,
  comex ncm, comtrade hs) that tells no two produtos apart. Only in these two can one code
  name a produto in each table, so only here does hidden_code_predicate match the table:
  that is what this list decides.

  Mirrors `serving.curation._BANCOS_MULTI_TABELA` on the Python side, and
  `test_the_multi_table_banco_list_agrees_between_dbt_and_python` (tests/test_serving.py)
  keeps the two in sync. A list that changes on one side and not the other is the exact
  shape of the defect this project has had (see `chave_produto`, which documents the same
  trap).
-#}
{% macro bancos_multi_tabela() %}
    {{ return(['pevs', 'ppm']) }}
{% endmacro %}
