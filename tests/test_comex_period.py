"""The single zero rule of COMEX, by the code period (``webapi.comex_period``; data contract §3.9).

Three layers:

- the rule's arithmetic, held to the SAME answers as its JS half (``frontend/src/data/
  comexPeriod.js``) by one fixture, ``tests/fixtures/comex_period_parity.json``, which
  ``frontend/src/data/comexPeriod.test.js`` reads too;
- the two readers it is built from, whose real SQL runs here over a sqlite: the period of a
  code is any flow and any origin, and a hidden code is one Gold carries and the annual mart
  does not (the gate as the mart was BUILT, not as it stands now);
- both readers or neither: with one of them down there is no rule, and every caller serves
  COMEX as before it. A period without its guard would write the zeros the guard exists to stop.
"""

from __future__ import annotations

import json
import sqlite3
from pathlib import Path

import pandas as pd
import pytest

flask = pytest.importorskip("flask")
pytest.importorskip("flask_caching")

from embrapa_dashboard.config import Settings  # noqa: E402
from embrapa_dashboard.serving import gateway  # noqa: E402
from embrapa_dashboard.serving.cache import cache  # noqa: E402
from embrapa_dashboard.webapi import comex_period  # noqa: E402
from tests.test_cross_prices_same_rows import _para_sqlite  # noqa: E402

# The two readers as the gateway defines them, taken before any test runs: conftest's autouse
# `_no_live_comex_zero_rule` makes both raise in every test, and the SQL tests below put these
# back over a sqlite.
_LER_PERIODOS = gateway.fetch_comex_code_periods
_LER_CELULAS = gateway.fetch_comex_hidden_cells

_PARIDADE = json.loads(
    (Path(__file__).parent / "fixtures" / "comex_period_parity.json").read_text(encoding="utf-8")
)


def _regra() -> comex_period.Rule:
    """The fixture's rule, as ``load`` would build it."""
    return comex_period.Rule(
        periods={c: tuple(p) for c, p in _PARIDADE["codePeriods"].items()},
        hidden=_PARIDADE["hiddenCells"],
    )


def _caso(c: dict) -> str:
    return c["case"]


# ── the arithmetic, in parity with the JS half ──────────────────────────────────


@pytest.mark.parametrize("caso", _PARIDADE["periodYears"], ids=_caso)
def test_period_years_parity(caso):
    assert sorted(comex_period.period_years(_regra().periods, caso["codes"])) == caso["expect"]


@pytest.mark.parametrize("caso", _PARIDADE["guardedCells"], ids=_caso)
def test_guarded_cells_parity(caso):
    cells = comex_period.guarded_cells(_regra().hidden, caso["codes"], caso["flow"])
    assert sorted([y, origin] for y, origin in cells) == caso["expect"]


@pytest.mark.parametrize("caso", _PARIDADE["guardedYears"], ids=_caso)
def test_guarded_years_parity(caso):
    cells = comex_period.guarded_cells(_regra().hidden, caso["codes"], caso["flow"])
    assert sorted(comex_period.guarded_years(cells, caso["ufCodes"])) == caso["expect"]


@pytest.mark.parametrize("caso", _PARIDADE["zeroYears"], ids=_caso)
def test_zero_years_parity(caso):
    zeros = comex_period.zero_years(
        _regra() if caso["rule"] else None,
        caso["codes"],
        caso["flow"],
        caso["withRows"],
        y0=caso["y0"],
        y1=caso["y1"],
        uf_codes=caso["ufCodes"],
    )
    assert sorted(zeros) == caso["expect"]


def test_guarded_gap_years_are_the_years_the_guard_alone_keeps_out():
    """What the export coefficient names (``hidden_code_years``): inside the period, no row, and
    a guarded cell among the origins. Server only, so not in the parity fixture: the client
    draws its guarded gaps as absences and names none of them."""
    regra = _regra()
    carvao = ["44021000"]
    # Export, nationally: the guarded cells are 2008 (AL) and 2010 (ND, PA); 2010 has rows, and
    # a year with rows is no gap of the guard, whatever they sum to.
    assert comex_period.guarded_gap_years(regra, carvao, "export", [2007, 2009, 2010]) == {2008}
    # In PA only 2010 is guarded: AL's 2008 is not PA's.
    assert comex_period.guarded_gap_years(regra, carvao, "export", [2007], uf_codes=["PA"]) == {
        2010
    }
    # Each flow has its own cells.
    assert comex_period.guarded_gap_years(regra, carvao, "import", []) == {2012}
    # Next to the zeros they cover every year of the period with no row, and never overlap.
    linhas = [2007, 2009]
    zeros = comex_period.zero_years(regra, carvao, "export", linhas)
    guardados = comex_period.guarded_gap_years(regra, carvao, "export", linhas)
    assert not zeros & guardados
    assert zeros | guardados == set(range(2007, 2027)) - set(linhas)
    # Without the rule, nothing.
    assert comex_period.guarded_gap_years(None, carvao, "export", []) == set()


def test_the_payload_is_the_shape_the_client_reads():
    """The fixture IS the snapshot's payload: what the server sends is what the JS half reads."""
    assert comex_period.payload(_regra()) == {
        "codePeriods": _PARIDADE["codePeriods"],
        "hiddenCells": _PARIDADE["hiddenCells"],
    }
    assert comex_period.payload(None) == {}


def test_restrict_narrows_the_periods_and_keeps_the_guard_whole():
    """A snapshot under a level filter sums only some codes: their periods are the series'. The
    guard stays whole, since which agrupamentos a series touches is decided by the codes."""
    regra = _regra()
    estreita = comex_period.restrict(regra, ["44021000"])
    assert estreita.periods == {"44021000": (2007, 2026)}
    assert estreita.hidden is regra.hidden
    assert comex_period.restrict(regra, ()) is regra  # no filter
    assert comex_period.restrict(None, ["44021000"]) is None


# ── both readers or neither ─────────────────────────────────────────────────────

_PERIODOS = pd.DataFrame([{"ncm_code": "44021000", "first_year": 2007, "last_year": 2026}])
_CELULAS = pd.DataFrame(
    [
        {
            "kind": "cell",
            "agrupamento_id": "carvao",
            "ncm_code": "44029000",
            "reference_year": 2008,
            "flow": "export",
            "origin": "AL",
        },
        {
            "kind": "visible",
            "agrupamento_id": "carvao",
            "ncm_code": "44021000",
            "reference_year": None,
            "flow": None,
            "origin": None,
        },
    ]
)


def _fora(*_a, **_k):
    raise RuntimeError("reader down")


def test_with_both_readers_the_rule_has_both_halves(monkeypatch):
    monkeypatch.setattr(gateway, "fetch_comex_code_periods", lambda: _PERIODOS)
    monkeypatch.setattr(gateway, "fetch_comex_hidden_cells", lambda: _CELULAS)
    regra = comex_period.load()
    assert regra.periods == {"44021000": (2007, 2026)}
    assert regra.hidden == {
        "carvao": {
            "codes": ["44021000"],
            "hidden": ["44029000"],
            "export": [(2008, "AL")],
            "import": [],
        }
    }
    assert set(comex_period.payload(regra)) == {"codePeriods", "hiddenCells"}


@pytest.mark.parametrize(
    ("periodos", "celulas"),
    [
        (_fora, lambda: _CELULAS),
        (lambda: _PERIODOS, _fora),
        (lambda: None, lambda: _CELULAS),
        (lambda: _PERIODOS, lambda: None),
        (_fora, _fora),
    ],
    ids=["periods-fail", "cells-fail", "periods-none", "cells-none", "both-fail"],
)
def test_without_both_readers_there_is_no_rule(monkeypatch, periodos, celulas):
    """With either reader down, nothing: no period without its guard (it would write the zeros
    the guard exists to stop), and no guard without a period (it would guard nothing)."""
    monkeypatch.setattr(gateway, "fetch_comex_code_periods", periodos)
    monkeypatch.setattr(gateway, "fetch_comex_hidden_cells", celulas)
    assert comex_period.load() is None
    assert comex_period.payload(comex_period.load()) == {}


# ── the two readers' SQL, over a sqlite ─────────────────────────────────────────


@pytest.fixture
def armazem(monkeypatch):
    """The annual mart, the Gold flows and the produto→agrupamento bridge, at the columns the
    two readers touch. Gold carries every mart row plus the rows of two hidden codes."""
    con = sqlite3.connect(":memory:")
    con.executescript(
        """
        create table serving_comex_annual (reference_year int, ncm_code text, flow text,
            state_acronym text);
        create table gold_comex_flows (reference_year int, ncm_code text, flow text,
            state_acronym text);
        create table gold_produto_agrupamento (source text, code text, agrupamento_id text);
        """
    )
    mart = [
        (2007, "44021000", "export", "SP"),
        (2026, "44021000", "import", "RJ"),  # the other flow proves the code existed too
        (1997, "08013100", "export", "CE"),
        (2003, "08013100", "export", "ND"),  # and so does a pseudo-origin
    ]
    ocultas = [
        (2008, "44029000", "export", "AL"),
        (2010, "44029000", "export", "PA"),
        (2010, "44029000", "export", None),  # no origin: ''
        (2012, "44029000", "import", "SP"),
        (2001, "99999999", "export", "ZN"),  # a hidden code of no COMEX agrupamento
    ]
    con.executemany("insert into serving_comex_annual values (?, ?, ?, ?)", mart)
    con.executemany("insert into gold_comex_flows values (?, ?, ?, ?)", mart + ocultas)
    con.executemany(
        "insert into gold_produto_agrupamento values (?, ?, ?)",
        [
            ("comex", "44021000", "carvao"),
            ("comex", "44029000", "carvao"),
            ("comex", "44039999", "carvao"),  # in the agrupamento, never in the mart: not visible
            ("comex", "08013100", "caju"),  # an agrupamento with no hidden code: not guarded
            ("pevs", "99999999", "lenha"),  # another banco's code is no COMEX agrupamento
        ],
    )

    def run_query(sql, params, **_kw):
        return pd.read_sql_query(_para_sqlite(sql, params), con)

    monkeypatch.setattr(gateway, "run_query", run_query)
    monkeypatch.setattr(
        gateway, "get_settings", lambda: Settings(_env_file=None, gcp_project_id="p")
    )
    monkeypatch.setattr(gateway, "fetch_comex_code_periods", _LER_PERIODOS)
    monkeypatch.setattr(gateway, "fetch_comex_hidden_cells", _LER_CELULAS)
    app = flask.Flask(__name__)
    cache.init_app(app, config={"CACHE_TYPE": "SimpleCache", "CACHE_DEFAULT_TIMEOUT": 300})
    with app.app_context():
        cache.clear()
        yield con
    con.close()


def test_the_readers_build_the_rule_from_the_mart_and_gold(armazem):
    regra = comex_period.load()
    # The period runs from the first to the last row in ANY flow and from ANY origin.
    assert regra.periods == {"08013100": (1997, 2003), "44021000": (2007, 2026)}
    # Hidden = in Gold, not in the mart. Its cells, under its agrupamento, beside the visible
    # codes of that agrupamento that the mart carries; a hidden code of no agrupamento under ''.
    assert regra.hidden == {
        "": {"codes": [], "hidden": ["99999999"], "export": [(2001, "ZN")], "import": []},
        "carvao": {
            "codes": ["44021000"],
            "hidden": ["44029000"],
            "export": [(2008, "AL"), (2010, ""), (2010, "PA")],
            "import": [(2012, "SP")],
        },
    }


def test_the_hidden_cells_reader_carries_its_own_byte_ceiling(armazem, monkeypatch):
    """A direct Gold read, so it is capped like the other direct readers: 128 MiB, ~8x the
    16,37 MB it processed in production on 2026-12-07."""
    tetos = []
    sqlite_run = gateway.run_query

    def gravador(sql, params, **kw):
        tetos.append(kw.get("max_bytes"))
        return sqlite_run(sql, params, **kw)

    monkeypatch.setattr(gateway, "run_query", gravador)
    gateway.fetch_comex_hidden_cells()
    assert tetos == [128 * 1024**2] == [gateway.COMEX_HIDDEN_CELLS_MAX_BYTES]
