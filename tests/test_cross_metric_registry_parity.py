"""The cross metrics: the same in both registries, and no year window in either.

"Cruzamento de fontes" draws its chips from ``frontend/src/ui/bancos.js``, and the BFF serves
the series from ``webapi/registries.py``. Until v1.108.40 every metric in both files carried a
literal ``years`` pair, and the comparable window intersected them. The literals froze where
they were typed, and drifted apart. Measured on prod 2026-11-29 against what Gold serves:

    COMEX     both files 1997–2024                          Gold 1997–2026 (2025 complete,
                                                                 2026 with 10 months)
    COMTRADE  registries.py 1989–2024, bancos.js 2000–2025  Gold 2000–2025
    world     registries.py 2022–2023, bancos.js 2000–2025  Gold 2000–2025

So the landing pair (PEVS × COMEX) closed at 2024 with 2025 complete on both sides. The window
is now the banco's SERVED coverage, ``gold_source_metadata``: ``seam_base.banco_coverage`` in the
BFF, ``/api/source-meta`` in the SPA. This sweep keeps it that way. No metric in either registry
writes a year, under any key, and the two registries declare the same metrics field by field.

It replaces ``test_no_metric_claims_data_older_than_its_banco_coverage``, which checked the SPA's
ranges against the banco's label and never read the backend's: the backend still said 1989.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from embrapa_dashboard.webapi.registries import BANCOS, banco_by_id

REPO = Path(__file__).resolve().parents[1]
BANCOS_JS = REPO / "frontend" / "src" / "ui" / "bancos.js"

# The bancos whose metrics the cross picker offers, with how many each declares today: the
# instrument guard below fails if the parser stops seeing any of them.
CROSS_BANCOS = {"ibge_pevs": 6, "mdic_comex": 4, "un_comtrade": 3}

# A year as it would be written in a registry: 1900–2099.
_YEAR = re.compile(r"\b(?:19|20)\d\d\b")


def _js_metric_lines() -> dict[str, list[str]]:
    """{banco_id: the object-literal lines of its ``metrics: [...]`` block} for EVERY banco of
    the SPA registry, SEFAZ included (its planned metrics carried a window too)."""
    src = BANCOS_JS.read_text(encoding="utf-8")
    out: dict[str, list[str]] = {}
    for block in re.split(r"\n  \{\n    id:\s*'", src)[1:]:
        banco_id = block.split("'")[0]
        m = re.search(r"\n    metrics: \[\n(.*?)\n    \],", block, re.S)
        if m:
            out[banco_id] = [ln for ln in m.group(1).splitlines() if ln.strip().startswith("{ id:")]
    return out


def _js_metrics(banco_id: str) -> list[dict]:
    """The metrics of one banco in the SPA registry, as {field: value} dicts. A year pair
    is read as a list, the way the backend declares one, so two copies that both carry a
    window are compared on it rather than skipped."""
    campo = r"(\w+):\s*(?:'([^']*)'|\[(\d{4}), (\d{4})\])"
    saida = []
    for ln in _js_metric_lines().get(banco_id, []):
        saida.append(
            {k: [int(y0), int(y1)] if y0 else txt for k, txt, y0, y1 in re.findall(campo, ln)}
        )
    return saida


def test_the_parser_sees_every_cross_metric():
    """Guard of the instrument: a parser that sees nothing makes every check below vacuous."""
    js = _js_metric_lines()
    vistos = {b: len(js.get(b, [])) for b in CROSS_BANCOS}
    assert vistos == CROSS_BANCOS
    assert {b: len(banco_by_id(b).metrics) for b in CROSS_BANCOS} == CROSS_BANCOS
    assert "sefaz_nf" in js, "the sweep must also read the planned banco's metrics"


@pytest.mark.parametrize("banco_id", sorted(CROSS_BANCOS))
def test_spa_and_backend_declare_the_same_cross_metrics(banco_id):
    """The chip (SPA) and the series (BFF) must describe the same metric — label, family,
    unit, the hover text and, for PEVS, the SIDRA table. Fixing one copy and leaving the
    other is how the COMTRADE window stayed at 1989 in one file and 2000 in the other."""
    py = [dict(m) for m in banco_by_id(banco_id).metrics]
    assert _js_metrics(banco_id) == py


def test_no_cross_metric_writes_a_year():
    """The window belongs to the data. A year typed into a metric is a claim nothing
    recomputes, under ``years`` or under any other key."""
    offenders = [
        f"registries.py {b.id}.{m.get('id')}: {k}={v!r}"
        for b in BANCOS
        for m in b.metrics
        for k, v in m.items()
        if _YEAR.search(str(v))
    ]
    offenders += [
        f"bancos.js {banco_id}: {ln.strip()[:90]}"
        for banco_id, linhas in _js_metric_lines().items()
        for ln in linhas
        if _YEAR.search(ln) or re.search(r"\byears\s*:", ln)
    ]
    assert offenders == [], (
        "a cross metric declares a year — the window comes from gold_source_metadata "
        "(seam_base.banco_coverage / /api/source-meta), never from the registry:\n"
        + "\n".join(offenders)
    )
