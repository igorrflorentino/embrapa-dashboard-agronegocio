{#-
  A produto's identity in the curation: BANCO + TABELA + CÓDIGO.

  PEVS and PPM union TWO SIDRA tables under a single banco token (extração t289 ×
  silvicultura t291; rebanho 3939 × produção animal 74), so banco+código does not tell the
  halves apart. In the single-table bancos (comex, comtrade, pam) the column carries no
  information: their log rows store NULL, which this key reads either as the sentinel
  (the `ifnull`) or, where tabela_com_padrao ran first, as the banco's own table — a
  constant either way, so for them the new key is equivalent to the old one, which kept
  the migration neutral.

  Mirrors `serving.sql.CHAVE_*` on the Python side. The two sides must agree: Python
  writes and reads the logs, dbt materializes the dims the UI and Gold consume. A key that
  changes on one side and not the other is the exact shape of the defect this project has
  had.
-#}
{% macro chave_produto(codigo='codigo_produto', banco='banco', tabela='tabela') %}
{{ codigo }}, {{ banco }}, ifnull({{ tabela }}, '-')
{%- endmacro %}
