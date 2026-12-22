"""Remove the 4 HS-4 entries (`4401`/`4402`) from the COMEX and COMTRADE catalog.

They were created on 2026-08-29 by the reorganization of the madeira agrupamentos, which
added the HS-4 HEADING to the `lenha` and `carvao_vegetal` groups without checking that the
specific codes were already there. COMEX is indexed by NCM-8 and COMTRADE by HS-6, and the
catalog matches on the EXACT code — so a 4-digit code never finds any data.

No coverage is lost: the 29 corresponding long codes are already registered, in the same
agrupamentos (comex 12+4, comtrade 10+3). The removal is an append-only tombstone
(`active=false`), reversible by another write, and it creates no orphan — there is no Gold
data for these entries to keep pointing at.

Dry run by default; `APPLY=1` to write.
"""

from __future__ import annotations

import os
import sys

from embrapa_dashboard.config import get_settings
from embrapa_dashboard.gcp.clients import resolve_bq_client
from embrapa_dashboard.serving import curation
from embrapa_dashboard.serving import sql as sqlbuild

DRY = os.environ.get("APPLY") != "1"
ALVOS = [("comex", "4401"), ("comex", "4402"), ("comtrade", "4401"), ("comtrade", "4402")]

s = get_settings()
bq = resolve_bq_client(s)
LOG = sqlbuild.table_ref(s, "bq_research_inputs_dataset", s.bq_produto_catalog_log_table)

ativos = {
    (r.banco, r.codigo_produto)
    for r in bq.query(
        f"""
        select banco, codigo_produto from (
          select *, row_number() over (
            partition by codigo_produto, banco order by edited_at desc, change_id desc
          ) rn from `{LOG}`
        ) where rn = 1 and active
        """
    ).result()
}
plano = [a for a in ALVOS if a in ativos]

print(f"alvos: {len(ALVOS)} · ainda ativos (a remover): {len(plano)}")
for banco, cod in plano:
    print(f"  {banco:9} {cod}")
if not plano:
    print("\nnada a fazer (já removidos).")
    sys.exit(0)
if DRY:
    print("\n(ensaio — nada escrito; APPLY=1 para executar)")
    sys.exit(0)

from embrapa_dashboard.webapi.app import app  # noqa: E402

HEADERS = {"x-goog-authenticated-user-email": "accounts.google.com:igorlopesc@gmail.com"}
ok = err = 0
with app.app_context():
    for banco, cod in plano:
        try:
            curation.remove_produto_catalog(cod, banco, HEADERS, settings=s, client=bq)
            ok += 1
        except Exception as exc:
            err += 1
            print(f"  ✗ {banco}/{cod}: {str(exc)[:120]}")
print(f"\nremovidos: {ok} · falhas: {err}")
