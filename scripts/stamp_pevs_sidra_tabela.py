"""Stamp `sidra_tabela` on the PEVS entries of the curation catalog.

PEVS became a banco of TWO SIDRA tables on 2026-08-29 (extração vegetal t289 +
silvicultura t291), but every catalog entry predates the distinction and has no tag.
While they stay untagged, the catalog-driven ingestion resolver cannot tell the halves
apart: asking t289 for the silvicultura codes returns an empty slice that the pipeline
reports as a clean no-op — the worst kind of wrong (see the docstring of
`ibge/silvicultura_pipeline._product_codes`).

Dry run by default; `APPLY=1` to write. Each code's table is DERIVED from
`SILVICULTURA_PRODUCT_CODES`, never retyped here — a second list of the same codes is
exactly how the two diverge.
"""

from __future__ import annotations

import os
import sys

from embrapa_dashboard.config import get_settings
from embrapa_dashboard.gcp.clients import resolve_bq_client
from embrapa_dashboard.serving import curation

DRY = os.environ.get("APPLY") != "1"
s = get_settings()
bq = resolve_bq_client(s)

SILVICULTURA = set(s.silvicultura_product_codes_list)
LOG = f"{s.gcp_project_id}.{s.bq_research_inputs_dataset}.{s.bq_produto_catalog_log_table}"

linhas = list(
    bq.query(
        f"""
        select codigo_produto, agrupamento, agrupamento_id, sidra_tabela from (
          select *, row_number() over (
            partition by codigo_produto, banco order by edited_at desc, change_id desc
          ) rn from `{LOG}` where banco = 'pevs'
        ) where rn = 1 and active
        order by codigo_produto
        """
    ).result()
)

plano = []
for r in linhas:
    alvo = s.silvicultura_table_id if r.codigo_produto in SILVICULTURA else s.ibge_table_id
    if r.sidra_tabela == alvo:
        continue  # already stamped — idempotent
    plano.append((r.codigo_produto, r.agrupamento, r.agrupamento_id, alvo))

print(f"entradas pevs ativas: {len(linhas)} · a carimbar: {len(plano)}")
for cod, _nome, gid, alvo in plano:
    metade = "silvicultura" if alvo == s.silvicultura_table_id else "extração"
    print(f"  {cod} → t{alvo} ({metade:12}) · {gid}")

if not plano:
    print("\nnada a fazer.")
    sys.exit(0)
if DRY:
    print("\n(ensaio — nada escrito; APPLY=1 para executar)")
    sys.exit(0)

from embrapa_dashboard.webapi.app import app  # noqa: E402

HEADERS = {"x-goog-authenticated-user-email": "accounts.google.com:igorlopesc@gmail.com"}
ok = err = 0
# No contexto do app: os escritores invalidam caches ligados a ele.
with app.app_context():
    for cod, nome, gid, alvo in plano:
        try:
            # agrupamento is REQUIRED on every write (it is not preserve-on-omit); resend
            # the stored name. The researcher's other fields are preserved by omission.
            curation.record_produto_catalog(
                cod,
                "pevs",
                HEADERS,
                agrupamento=nome,
                agrupamento_id=gid,
                sidra_tabela=alvo,
                settings=s,
                client=bq,
                invalidate_cache=False,
            )
            ok += 1
        except Exception as exc:
            err += 1
            print(f"  ✗ {cod}: {str(exc)[:120]}")
print(f"\ngravados: {ok} · falhas: {err}")
