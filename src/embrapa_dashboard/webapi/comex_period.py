"""The single zero rule of COMEX, by the code period (data contract §3.9) — the Python half.

COMEX registers every operation (``bancos.js`` ``recordsEveryOperation``), so a missing row
can be a measured zero: nothing was exported or imported. It is one only where the code
EXISTED, and only where no hidden code operated:

- The PERIOD of a code is the span from the first to the last year in which it has a row in
  the annual mart, in either flow and from any origin (``gateway.fetch_comex_code_periods``).
  The period of a series is the UNION of the periods of the codes it sums, since each code
  proves its own existence; the period of a quantity family, the union over the codes the
  series measures in it (the client reads a code's family from the product list).
- Inside the period, a missing row is 0. Outside it, the missing row is an absence: before
  its first row the code did not exist yet, and after its last one the base cannot say
  whether it was revoked or just stopped trading (no NCM validity dates here), so it never
  claims the extra zero.
- The GUARD: a cell (year, origin) in which a hidden code of an agrupamento the series
  touches has a row stays an absence. The visibility gate took that operation out of the
  marts, and a zero there would deny an operation the source registered (carvão vegetal:
  44029000, hidden, is 95,3% of the agrupamento's export value from 2007 to 2025, measured
  on 2026-12-11: US$ 49,29 mi of 51,74 mi). A total over
  several origins is 0 only when none of them is guarded that year.

The JS half is ``frontend/src/data/comexPeriod.js``. ``tests/fixtures/comex_period_parity.json``
holds the two to the same answers (``tests/test_comex_period.py`` and
``frontend/src/data/comexPeriod.test.js``).

BOTH readers or neither: :func:`load` returns None when either fails, and every caller then
serves COMEX as before the rule. A period without its guard would write the zeros the guard
exists to stop.
"""

from __future__ import annotations

import logging
from collections.abc import Iterable, Mapping
from typing import NamedTuple

from embrapa_dashboard.serving import gateway

logger = logging.getLogger(__name__)

FLOWS = ("export", "import")


class Rule(NamedTuple):
    """The two halves of the rule, as the readers serve them.

    ``periods`` is ``{code: (first, last)}``. ``hidden`` is ``{agrupamento_id: {"codes":
    [visible codes], "hidden": [hidden codes], "export": [(year, origin)], "import": [...]}}``;
    a hidden code with no agrupamento is under ``""``, with no visible code.
    """

    periods: dict[str, tuple[int, int]]
    hidden: dict[str, dict]


def load() -> Rule | None:
    """Both readers, or None when either fails (and every caller serves today's COMEX)."""
    try:
        periods_df = gateway.fetch_comex_code_periods()
        cells_df = gateway.fetch_comex_hidden_cells()
    except Exception:
        logger.warning("comex zero rule: a reader failed; COMEX is served without the rule")
        return None
    if periods_df is None or cells_df is None:
        return None
    return Rule(periods=_periods(periods_df), hidden=_hidden(cells_df))


def _periods(df) -> dict[str, tuple[int, int]]:
    out: dict[str, tuple[int, int]] = {}
    for r in df.itertuples():
        out[str(r.ncm_code)] = (int(r.first_year), int(r.last_year))
    return out


def _texto(x) -> str:
    """A string column of the frame, '' for null (pandas hands a null over as NaN/None)."""
    return x if isinstance(x, str) else ""


def _hidden(df) -> dict[str, dict]:
    slots: dict[str, dict] = {}
    for r in df.itertuples():
        slot = slots.setdefault(
            _texto(r.agrupamento_id),
            {"codes": set(), "hidden": set(), "export": set(), "import": set()},
        )
        code = str(r.ncm_code)
        if r.kind == "visible":
            slot["codes"].add(code)
            continue
        slot["hidden"].add(code)
        flow = _texto(r.flow)
        if flow in FLOWS:
            slot[flow].add((int(r.reference_year), _texto(r.origin)))
    return {
        ag: {
            "codes": sorted(s["codes"]),
            "hidden": sorted(s["hidden"]),
            "export": sorted(s["export"]),
            "import": sorted(s["import"]),
        }
        for ag, s in sorted(slots.items())
    }


def restrict(rule: Rule | None, codes: Iterable[str]) -> Rule | None:
    """The rule over the codes a read sums: the snapshot under a level filter sums only the
    codes of those levels, and the client takes "every code" as every code of ``periods``.
    Empty ``codes`` is no filter. ``hidden`` stays whole: which agrupamentos a series touches
    is decided by the codes it sums."""
    if rule is None or not codes:
        return rule
    keep = set(codes)
    return rule._replace(periods={c: p for c, p in rule.periods.items() if c in keep})


def payload(rule: Rule | None) -> dict:
    """The snapshot's two fields, ``codePeriods`` and ``hiddenCells`` — both, or neither."""
    if rule is None:
        return {}
    return {
        "codePeriods": {c: [a, b] for c, (a, b) in sorted(rule.periods.items())},
        "hiddenCells": {
            ag: {
                "codes": list(s["codes"]),
                "hidden": list(s["hidden"]),
                "export": [[y, uf] for y, uf in s["export"]],
                "import": [[y, uf] for y, uf in s["import"]],
            }
            for ag, s in rule.hidden.items()
        },
    }


def period_years(periods: Mapping[str, tuple[int, int]], codes: Iterable[str] | None) -> set[int]:
    """The years inside the period of a series that sums ``codes`` — the union of each code's
    own span. None or empty is every code of ``periods`` (a read with no code filter sums the
    whole banco); a code with no period adds nothing."""
    chosen = list(codes or ()) or list(periods)
    years: set[int] = set()
    for code in chosen:
        span = periods.get(code)
        if span:
            years.update(range(span[0], span[1] + 1))
    return years


def guarded_cells(
    hidden: Mapping[str, dict], codes: Iterable[str] | None, flow: str | None
) -> set[tuple[int, str]]:
    """The (year, origin) cells of ``flow`` ('export'/'import'; None or 'all' is both) in
    which a hidden code of an agrupamento the series touches has a row. A series touches an
    agrupamento when it sums one of its codes; with no code filter (None or empty) it sums
    the whole banco and touches them all."""
    flows = FLOWS if flow in (None, "", "all") else (flow,)
    wanted = set(codes or ())
    cells: set[tuple[int, str]] = set()
    for slot in hidden.values():
        if wanted and not wanted & (set(slot["codes"]) | set(slot["hidden"])):
            continue
        for f in flows:
            cells.update((int(y), str(uf)) for y, uf in slot.get(f, ()))
    return cells


def guarded_years(cells: Iterable[tuple[int, str]], uf_codes: Iterable[str] = ()) -> set[int]:
    """The years in which a guarded cell falls among ``uf_codes`` (any origin when empty, as
    a national total sums the pseudo-origins too)."""
    ufs = set(uf_codes or ())
    return {y for y, uf in cells if not ufs or uf in ufs}


def zero_years(
    rule: Rule | None,
    codes: Iterable[str] | None,
    flow: str | None,
    with_rows: Iterable[int],
    *,
    y0: int | None = None,
    y1: int | None = None,
    uf_codes: Iterable[str] = (),
) -> set[int]:
    """The years of ``[y0, y1]`` in which a series is a measured zero: inside its period, with
    no row (``with_rows`` — a row whose sum is NULL is a convention gap, not a zero), and no
    guarded cell among its origins. Empty without the rule."""
    if rule is None:
        return set()
    codes = list(codes or ())
    linhas = set(with_rows)
    guard = guarded_years(guarded_cells(rule.hidden, codes, flow), uf_codes)
    return {
        y
        for y in period_years(rule.periods, codes)
        if (y0 is None or y >= y0)
        and (y1 is None or y <= y1)
        and y not in linhas
        and y not in guard
    }


def guarded_gap_years(
    rule: Rule | None,
    codes: Iterable[str] | None,
    flow: str | None,
    with_rows: Iterable[int],
    *,
    uf_codes: Iterable[str] = (),
) -> set[int]:
    """The years :func:`zero_years` leaves out for the guard alone: inside the period, with no
    row, and a guarded cell among the origins. The source registered an operation there under
    a hidden code, which the marts do not carry, so the year is a gap, and a gap a view must
    name. Empty without the rule. Server only: the export coefficient is the one reader that
    names these years (``seam_cross``); the client draws its guarded gaps as absences."""
    if rule is None:
        return set()
    codes = list(codes or ())
    linhas = set(with_rows)
    guard = guarded_years(guarded_cells(rule.hidden, codes, flow), uf_codes)
    return {y for y in period_years(rule.periods, codes) if y not in linhas and y in guard}
