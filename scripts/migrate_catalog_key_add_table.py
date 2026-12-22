"""One-off migration: complete `sidra_tabela` in the curation catalog's history.

A produto's key becomes **(banco, tabela, código)**. The log is append-only, and the rows
written BEFORE the `sidra_tabela` column existed hold NULL in it. Promoting the column into
the key without handling that would turn **supersession into coexistence**: the old version
(NULL) would stop being "the previous state of the same entry" and become a produto of its
own. Measured beforehand: the 3-column key gave 258 active entries where the 2-column one
gives 234 — 24 ghosts, all from `pevs` (10) and `ppm` (14), the two multi-table bancos.

Why UPDATE and not a new row: filling a column that was NULL **because it did not exist
when the row was written** completes the history, it rewrites no decision. No value a
researcher decided changes — the target of each row is the value the entry ITSELF already
carries today. A synthetic tombstone, the alternative, would leave in the log a removal
that nobody made.

Single-table bancos (comex, comtrade, pam) are not touched: for them the table component
carries no information and the new key is equivalent to the old one.

Take the snapshot first (`make backup-gold`) — this script writes to the one dataset that
cannot be recomputed. Dry run by default; `APPLY=1` to execute.
"""

from __future__ import annotations

import os
import sys

from embrapa_dashboard.config import get_settings
from embrapa_dashboard.gcp.clients import resolve_bq_client
from embrapa_dashboard.serving import sql as sqlbuild

DRY = os.environ.get("APPLY") != "1"
s = get_settings()
bq = resolve_bq_client(s)
LOG = sqlbuild.table_ref(s, "bq_research_inputs_dataset", s.bq_produto_catalog_log_table)

# The target of each entry: the most recent row that HAS a tag (the `is null` first in the order
# by pushes the untagged ones to the end, so rn=1 is always a row with a value, if any).
ALVOS = f"""
    select codigo_produto, banco, sidra_tabela
    from (
      select codigo_produto, banco, sidra_tabela,
             row_number() over (partition by codigo_produto, banco
                                order by (sidra_tabela is null), edited_at desc, change_id desc) rn
      from `{LOG}`
    )
    where rn = 1 and sidra_tabela is not null
"""


def _conta(sql: str) -> int:
    return next(iter(bq.query(sql).result())).n


antes_2 = _conta(f"""
    select count(*) n from (
      select row_number() over (partition by codigo_produto, banco
                                order by edited_at desc, change_id desc) rn, active
      from `{LOG}`) where rn = 1 and active
""")
antes_3 = _conta(f"""
    select count(*) n from (
      select row_number() over (partition by codigo_produto, banco, ifnull(sidra_tabela,'@')
                                order by edited_at desc, change_id desc) rn, active
      from `{LOG}`) where rn = 1 and active
""")
pendentes = _conta(f"""
    select count(*) n from `{LOG}` l join ({ALVOS}) a
      using (codigo_produto, banco)
    where l.sidra_tabela is null
""")

print(f"  ativos com chave (banco, codigo)          : {antes_2}")
print(f"  ativos com chave (banco, tabela, codigo)  : {antes_3}")
print(f"  linhas historicas a completar             : {pendentes}")

if antes_2 == antes_3 and pendentes == 0:
    print("\n  nada a fazer — a migracao ja e neutra.")
    sys.exit(0)
if DRY:
    print("\n(ensaio — nada escrito; APPLY=1 para executar)")
    sys.exit(0)

bq.query(f"""
    update `{LOG}` l
    set sidra_tabela = a.sidra_tabela
    from ({ALVOS}) a
    where l.codigo_produto = a.codigo_produto
      and l.banco = a.banco
      and l.sidra_tabela is null
""").result()

depois_3 = _conta(f"""
    select count(*) n from (
      select row_number() over (partition by codigo_produto, banco, ifnull(sidra_tabela,'@')
                                order by edited_at desc, change_id desc) rn, active
      from `{LOG}`) where rn = 1 and active
""")
print(f"\n  ativos com a chave de 3 colunas DEPOIS    : {depois_3}")
print("  ->", "MIGRACAO NEUTRA" if depois_3 == antes_2 else f"DIVERGE de {antes_2} — investigue")
