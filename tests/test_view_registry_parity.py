"""The TWO lists of perspectivas must tell the same story.

The views registry exists in two places: `frontend/src/ui/views.js` (what is live — the
menu, and whoever decides whether there is an export button) and `webapi/registries.py`
(which no route serves and no production code reads). A copy with no reader breaks nothing
when it diverges; it simply **lies to the next person who reads it**.

That was exactly the case. When this file was written (v1.55.0), the Python side had
already rotted in two points, unnoticed:

* **`territory_profile`** — a `live` perspectiva in the SPA, absent here;
* **`productivity`** — declared `exportable=True` here and `exportable: false` in the SPA,
  which is the one that decides (`canExportView` reads the frontend registry).

The alternative was to delete the Python registry. We preferred to **give it a job**: with
this test it stops being dead weight and becomes the second witness — the same role that
`BANCOS` and `FILTER_SCHEMAS` already play (`test_banco_coverage_claims.py`,
`test_pevs_scope_claims.py`).

**What is pinned, and what is not.** We pin what misleads if it diverges: which perspectivas
exist, in which group, whether they are `live`, what they require of the banco, whether they
export and which bancos they read (`sources`, in the declared order, which is the order the
citation prints). We do NOT pin the prose (`desc`, and the header's `align` label) nor
`planned`, which only the JS has — forcing two identical prose texts would turn the test into
a nuisance, and a test that gets in the way is a test somebody turns off.

Until v1.108.77 this paragraph said that `sources` and `align` existed only in Python, and
`sources` was left out of the comparison. Both sides have both fields, and the `sources` the
screen reads is the JS one: that is how the export coefficient went from v1.58.0 to
v1.108.77 declaring PAM only here, where nothing reads it. That the list says what the
SERVER reads is another proof, a behavioural one: `test_view_sources_match_reads.py`.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from embrapa_dashboard.webapi.registries import VIEW_BY_ID, VIEW_GROUPS

VIEWS_JS = Path(__file__).resolve().parents[1] / "frontend" / "src" / "ui" / "views.js"


def _corpo_do_registro() -> str:
    src = VIEWS_JS.read_text(encoding="utf-8")
    ini = src.index("window.VIEW_GROUPS")
    return src[ini : src.index("\n];", ini)]


def _blocos_de_view(src: str) -> dict[str, str]:
    """{view_id: literal block}, delimited by BRACE COUNTING.

    A loose regex will not do: a view with a multiline `planned: [...]` makes a `.{0,N}?`
    stop early and report a divergence where there is none. Counting braces is what makes the
    extraction reliable — the first version of this sweep raised 10 false positives
    before the parser was fixed.
    """
    out: dict[str, str] = {}
    for m in re.finditer(r"\{\s*id:\s*'([^']+)',\s*label:", src):
        prof = 0
        for j in range(m.start(), len(src)):
            if src[j] == "{":
                prof += 1
            elif src[j] == "}":
                prof -= 1
                if prof == 0:
                    out[m.group(1)] = src[m.start() : j + 1]
                    break
    return out


def _campos_js(bloco: str) -> tuple[str | None, bool, tuple[str, ...]]:
    status = re.search(r"status:\s*'([^']+)'", bloco)
    exportable = re.search(r"exportable:\s*(true|false)", bloco)
    requires = re.search(r"requires:\s*\[([^\]]*)\]", bloco)
    return (
        status.group(1) if status else None,
        bool(exportable and exportable.group(1) == "true"),
        tuple(sorted(re.findall(r"'([^']+)'", requires.group(1)))) if requires else (),
    )


def _blocos_js() -> dict[str, str]:
    """{view_id: block} of the PERSPECTIVAS only."""
    corpo = _corpo_do_registro()
    grupos = {g.id for g in VIEW_GROUPS}
    # The GROUP blocks have the same shape `{ id, label, … }`; we tell them apart by the id.
    return {vid: bloco for vid, bloco in _blocos_de_view(corpo).items() if vid not in grupos}


def _views_js() -> dict[str, tuple[str | None, bool, tuple[str, ...]]]:
    return {vid: _campos_js(bloco) for vid, bloco in _blocos_js().items()}


def _fontes_js(bloco: str) -> tuple[str, ...]:
    """`sources` IN the declared order — unsorted, unlike `requires`: the order is that of the
    citation ("fontes: IBGE PEVS · IBGE PAM · MDIC COMEX") and of the header."""
    m = re.search(r"sources:\s*\[([^\]]*)\]", bloco)
    return tuple(re.findall(r"'([^']+)'", m.group(1))) if m else ()


def test_o_extrator_encontra_as_views() -> None:
    """Guard of the sweeper itself: a broken extractor would pass all the tests below."""
    js = _views_js()
    assert len(js) >= 20, f"só {len(js)} views extraídas de views.js — extrator quebrado?"
    assert "overview" in js and "geo" in js
    # The 6 of "Análise cruzada" that declare sources + the 2 curated ones (one of them frozen, in a
    # comment, which the extractor reads on purpose: Python still registers it).
    com_fontes = [vid for vid, bloco in _blocos_js().items() if _fontes_js(bloco)]
    assert len(com_fontes) >= 8, f"só {len(com_fontes)} views com `sources` extraídas"


def test_as_duas_listas_tem_as_mesmas_perspectivas() -> None:
    js, py = set(_views_js()), set(VIEW_BY_ID)
    assert js == py, (
        "as duas listas de perspectivas divergiram — a do Python não tem leitor em "
        "produção, então ela mente em silêncio para quem a ler.\n"
        f"  só no SPA:    {sorted(js - py)}\n"
        f"  só no Python: {sorted(py - js)}"
    )


def test_os_grupos_sao_os_mesmos_e_na_mesma_ordem() -> None:
    corpo = _corpo_do_registro()
    ids_js = [m.group(1) for m in re.finditer(r"\n  \{\n    id:\s*'([^']+)'", corpo)]
    assert ids_js == [g.id for g in VIEW_GROUPS], (
        "a estrutura do menu divergiu entre os dois registros"
    )


@pytest.mark.parametrize("view_id", sorted(VIEW_BY_ID))
def test_status_exportabilidade_e_requisitos_batem(view_id: str) -> None:
    """The SPA is the one that counts: it builds the menu and decides on the export button."""
    js = _views_js()[view_id]
    v = VIEW_BY_ID[view_id]
    assert (v.status, v.exportable, tuple(sorted(v.requires))) == js, (
        f"{view_id}: o registro do backend contradiz o SPA (que é quem está no ar).\n"
        f"  Python: status={v.status!r} exportable={v.exportable} "
        f"requires={tuple(sorted(v.requires))}\n"
        f"  SPA:    status={js[0]!r} exportable={js[1]} requires={js[2]}"
    )


@pytest.mark.parametrize("view_id", sorted(VIEW_BY_ID))
def test_as_fontes_declaradas_batem(view_id: str) -> None:
    """`sources` is not prose. In the SPA it decides whether the perspectiva can be used
    (`crossViewApplies` turns it off when a declared source has no data) and it is what the
    sidebar, the header and the citation print. Here, order included."""
    js = _fontes_js(_blocos_js()[view_id])
    py = VIEW_BY_ID[view_id].sources
    assert py == js, (
        f"{view_id}: as fontes declaradas divergem entre os dois registros.\n"
        f"  Python: {py}\n"
        f"  SPA:    {js}"
    )
