"""The per-UF FOB price floor lives in TWO places, and both speak in kg.

Whoever APPLIES the cut is Python (``seam_cross._FOB_PRICE_FLOOR``), year by year, because
the relative proof compares the UF with what BRAZIL exported of the agrupamento in the same
year, and only the server reads that whole. Whoever STATES the rule on screen is JS
(``window.PRICE_SPREAD_FLOOR``), because the note "Fora da comparação por peso exportado"
has to tell the researcher which threshold was applied, and a note that announces a number
different from the one the server used is worse than no note. This file reads both source
texts and checks them, and ties the calibration to the production readings that chose it.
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
    """The calibration declared in seriesUtils.js, read from the source text and anchored by
    name: a missing or rewritten line fails here instead of returning an empty dictionary."""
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
    # Both in kg: the JS states `belowFloor[].weightKg`, which is the server's unit.
    assert _js_floor()["minAbs"] == pytest.approx(seam_cross._FOB_PRICE_FLOOR["min_abs"])


def test_o_piso_relativo_e_o_mesmo_dos_dois_lados():
    assert _js_floor()["minShare"] == pytest.approx(seam_cross._FOB_PRICE_FLOOR["min_share"])


def test_a_metade_absoluta_e_a_do_preco_por_parceiro():
    """The same question (is a price per kg over this weight a measurement?) has the same bar
    in the two prices the panel puts in a ranking or a series. Changing one without the other
    is a decision, and this test makes it visible."""
    assert seam_cross._FOB_PRICE_FLOOR["min_abs"] == serializers._PARTNER_PRICE_FLOOR["min_abs"]


def test_a_calibracao_e_a_medida_em_producao():
    """EXTERNAL ANCHOR, measured on 2026-12-04 over ``serving_comex_annual`` (the weight of
    the shipments with value AND weight, per UF and for Brazil, in the agrupamento and the
    year).

    Out go the three cases the v1.108.13 Notes recorded, with the multiplier the panel was
    publishing; what stays is Alagoas in 2018, which exported 24.805 t at 1,05× Brazil's FOB,
    and Pará's açaí in 2023, which exported only 48,7 t but 70,8% of all the açaí the country
    exported that year, at 0,99× Brazil's FOB: the relative half exists for it.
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
