"""O piso do preço FOB por UF vive em DOIS lugares — e os dois falam em kg.

Quem APLICA o corte é o Python (``seam_cross._FOB_PRICE_FLOOR``), ano a ano, porque a prova
relativa compara a UF com o que o BRASIL exportou do agrupamento no mesmo ano, e só o servidor
lê esse todo. Quem ENUNCIA a regra na tela é o JS (``window.PRICE_SPREAD_FLOOR``), porque a
nota "Fora da comparação por peso exportado" tem de dizer ao pesquisador qual limiar foi
aplicado — e uma nota que anuncia um número diferente do que o servidor usou é pior que nota
nenhuma. Este arquivo lê os dois textos-fonte e confere, e prende a calibração às leituras
de produção que a escolheram.
"""

from __future__ import annotations

import ast
import re
from pathlib import Path

import pytest

pytest.importorskip("flask_caching")

from embrapa_dashboard.webapi import measures, seam_cross, serializers

_JS = Path(__file__).resolve().parents[1] / "frontend" / "src" / "ui" / "seriesUtils.js"


def _js_floor() -> dict[str, float]:
    """A calibração declarada no seriesUtils.js, lida do texto-fonte e ancorada pelo nome:
    uma linha ausente ou reescrita falha aqui em vez de devolver um dicionário vazio."""
    texto = _JS.read_text(encoding="utf-8")
    m = re.search(r"window\.PRICE_SPREAD_FLOOR\s*=\s*\{([^}]*)\}", texto)
    assert m, "window.PRICE_SPREAD_FLOOR sumiu do seriesUtils.js"
    saida = {
        chave: float(ast.literal_eval(valor))
        for chave, valor in re.findall(r"(\w+)\s*:\s*([0-9.eE+-]+)", m.group(1))
    }
    assert set(saida) == {"minShare", "minAbs"}, f"chaves inesperadas: {sorted(saida)}"
    return saida


def test_o_piso_absoluto_e_o_mesmo_dos_dois_lados():
    # Os dois em kg: o JS enuncia `belowFloor[].weightKg`, que é a unidade do servidor.
    assert _js_floor()["minAbs"] == pytest.approx(seam_cross._FOB_PRICE_FLOOR["min_abs"])


def test_o_piso_relativo_e_o_mesmo_dos_dois_lados():
    assert _js_floor()["minShare"] == pytest.approx(seam_cross._FOB_PRICE_FLOOR["min_share"])


def test_a_metade_absoluta_e_a_do_preco_por_parceiro():
    """A mesma pergunta — um preço por kg sobre esse peso é medida? — tem a mesma barra nos
    dois preços que o painel põe em ranking ou em série. Mudar uma sem a outra é uma decisão,
    e este teste a torna visível."""
    assert seam_cross._FOB_PRICE_FLOOR["min_abs"] == serializers._PARTNER_PRICE_FLOOR["min_abs"]


def test_a_calibracao_e_a_medida_em_producao():
    """ÂNCORA EXTERNA, medida em 2026-12-04 sobre ``serving_comex_annual`` (o peso dos embarques
    com valor E peso, por UF e por Brasil, no agrupamento e no ano).

    Saem os três casos que as Notas da v1.108.13 registraram, com o multiplicador que o
    painel publicava; ficam o Alagoas de 2018, que exportou 24.805 t a 1,05× o FOB do Brasil, e
    o Pará do açaí em 2023, que exportou só 48,7 t, mas 70,8% de todo o açaí exportado pelo país
    no ano, a 0,99× o FOB do Brasil: é para ele que existe a metade relativa.
    """
    linhas = [
        {"caso": "soja AL 2018", "kg": 24_805_047.0, "br": 1.013444e11},
        {"caso": "soja PE 2021 (×372)", "kg": 2.0, "br": 1.049098e11},
        {"caso": "soja AL 2022 (×135)", "kg": 359.0, "br": 1.016798e11},
        {"caso": "soja CE 2022 (×12,5)", "kg": 310.0, "br": 1.016798e11},
        {"caso": "açaí PA 2023", "kg": 48_720.0, "br": 68_799.0},
    ]
    fica, sai = measures.materiality_floor_against_whole(
        linhas, "kg", "br", **seam_cross._FOB_PRICE_FLOOR
    )
    assert [r["caso"] for r in fica] == ["soja AL 2018", "açaí PA 2023"]
    assert len(sai) == 3
