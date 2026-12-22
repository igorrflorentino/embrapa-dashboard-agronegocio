"""The floor of the average price per partner lives in TWO places, in different units.

What APPLIES the cut is Python (``serializers._PARTNER_PRICE_FLOOR``, in kg): the SQL of
``trade_by_partner`` has no ``LIMIT``, and the serializer's ``head(max_rows)`` IS the top-N
cut, so a floor applied downstream would receive a page already made up of artifacts only.

What STATES the rule on screen is JS (``window.PARTNER_PRICE_FLOOR``, in mil t), because the
note has to tell the researcher which threshold was applied, and a note that announces a
different number from the one the server used is worse than no note.

The conversion between the two units is where a divergence would creep in silently: 1e5 kg
is 0,1 mil t, and changing one without the other would leave the screen asserting a floor
that nobody applied. This file reads both source texts and checks them.
"""

from __future__ import annotations

import ast
import re
from pathlib import Path

import pytest

from embrapa_dashboard.webapi import serializers

_JS = Path(__file__).resolve().parents[1] / "frontend" / "src" / "ui" / "seriesUtils.js"
_KG_POR_MIL_T = 1e6  # 1 mil t = 1.000 t = 1.000.000 kg


def _js_floor() -> dict[str, float]:
    """The calibration declared in seriesUtils.js, read from the source text.

    No loose regex: the line is anchored by name, and the object body is converted to a
    real dict. A missing or rewritten line fails here instead of silently returning an
    empty dictionary that would pass any comparison.
    """
    texto = _JS.read_text(encoding="utf-8")
    m = re.search(r"window\.PARTNER_PRICE_FLOOR\s*=\s*\{([^}]*)\}", texto)
    assert m, "window.PARTNER_PRICE_FLOOR sumiu do seriesUtils.js"
    corpo = m.group(1)
    saida: dict[str, float] = {}
    for chave, valor in re.findall(r"(\w+)\s*:\s*([0-9.eE+-]+)", corpo):
        saida[chave] = float(ast.literal_eval(valor))
    assert set(saida) == {"minShare", "minAbs"}, f"chaves inesperadas: {sorted(saida)}"
    return saida


def test_o_piso_absoluto_e_o_mesmo_nas_duas_unidades():
    py_kg = serializers._PARTNER_PRICE_FLOOR["min_abs"]
    js_mil_t = _js_floor()["minAbs"]
    assert js_mil_t * _KG_POR_MIL_T == pytest.approx(py_kg), (
        f"a tela anuncia {js_mil_t} mil t ({js_mil_t * _KG_POR_MIL_T:,.0f} kg) mas o "
        f"servidor corta em {py_kg:,.0f} kg"
    )


def test_o_piso_relativo_e_o_mesmo_dos_dois_lados():
    # A fraction has no unit, so here the equality is direct — and it is precisely because it is
    # direct that it disappears when someone adjusts only one side.
    assert _js_floor()["minShare"] == pytest.approx(serializers._PARTNER_PRICE_FLOOR["min_share"])


def test_a_calibracao_e_a_medida_em_producao():
    """EXTERNAL ANCHOR, measured on 2026-09-07 over ``serving_comex_annual``.

    100 t is the boundary the data indicates, not a round number picked: below it, the 16
    excluded partners add up to between US$ 11 (Lesoto, 1 kg) and US$ 68 mil of trade
    ACCUMULATED over the whole series; just above it is Estonia, with 3.604 t at US$ 2,20/kg,
    a small high-value market, which is exactly the answer this ranking exists to find. This
    test fails if someone tightens the floor to the point of cutting Estonia along with the
    artifacts, which is the mistake the tightest relative floor made.
    """
    piso = serializers._PARTNER_PRICE_FLOOR
    assert piso["min_abs"] == 1e5, "o piso absoluto saiu dos 100 t medidos"
    estonia_kg = 3_604_334
    assert estonia_kg >= piso["min_abs"], "o piso passou a cortar a Estônia (3.604 t)"
    monaco_kg = 1_522
    assert monaco_kg < piso["min_abs"], "o piso deixou de cortar Mônaco (1.522 kg)"
