"""Absence vs. zero — the Python half of the v1.49.0 rule.

The defect these functions eliminate: **answering ZERO to an UNDEFINED question**.
v1.49.0 fixed it in 15 places of the frontend and centralized the primitives in
``seriesUtils.js``; the same form survived here in the backend, as ``x if den else 0``,
feeding metrics the researcher reads:

* the **export coefficient** came out ``0%`` for a UF with no production — the SAME value
  as one that exports nothing, and semantically inverted, since whoever falls in that
  case is precisely one that exports without producing (undeclared origin, bonded
  warehouse);
* the **divergence between sources** came out ``0%`` in a year when NEITHER of the two
  has data, which reads as "the two sources agree perfectly";
* **prices** and **markup** came out ``0`` instead of "no price".

Zero is an ASSERTION. When the denominator does not exist, the honest answer is ``None`` —
which becomes ``null`` in the JSON and ``'—'`` on screen, because ``numBR``/``pctBR`` already
know how to render absence. This module is the only place where that distinction lives on
the Python side; no call site should reimplement the guard.

See ``frontend/src/ui/seriesUtils.js`` (the same primitives in JS) and
``tests/test_absence_guard.py`` (the sweep that prevents the next recurrence).
"""

from __future__ import annotations

import math
from collections.abc import Iterable


def _finite(value) -> float | None:
    """The number, or ``None`` when there is no usable number (None/NaN/non-numeric)."""
    if value is None:
        return None
    try:
        f = float(value)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(f) or math.isinf(f) else f


def present(value) -> float | None:
    """The measure read from a row, or ``None`` when it is missing.

    It is what ``float(x or 0)`` should have been: that form turns absence into zero
    BEFORE any division, and the zero reaches the screen as an assertion (market share 0%,
    price US$ 0/kg). The ``tests/test_absence_guard.py`` sweep rejects the old form.
    """
    return _finite(value)


def scale_present(value, divisor: float) -> float | None:
    """``value / divisor`` to change scale (US$ → US$ bi), preserving absence.

    The Python half of ``scalePresent`` (seriesUtils.js): ``None / 1e9`` breaks, and
    ``float(None or 0) / 1e9`` draws a point at zero where there should be a gap.
    """
    v = _finite(value)
    return None if v is None else v / divisor


def ratio_present(numerator, denominator) -> float | None:
    """``numerator / denominator``, or ``None`` when the ratio is undefined.

    Undefined = either end absent, or a non-positive denominator. A ZERO denominator is
    not a "zero ratio": it is a question with no answer.
    """
    num, den = _finite(numerator), _finite(denominator)
    if num is None or den is None or den <= 0:
        return None
    return num / den


def pct_present(numerator, denominator) -> float | None:
    """:func:`ratio_present` in PERCENTAGE POINTS (already multiplied by 100)."""
    r = ratio_present(numerator, denominator)
    return None if r is None else r * 100.0


def materiality_floor(
    rows: list[dict],
    key: str,
    *,
    min_share: float = 0.0,
    min_abs: float = 0.0,
) -> tuple[list[dict], list[dict]]:
    """Materiality floor over a ratio. The Python half of ``materialityFloor``
    in ``seriesUtils.js``, with the SAME shape: two tests, and passing ONE is enough.

    A ratio measures INTENSITY (price = value ÷ weight, yield = t ÷ ha), and intensity
    over a tiny base is not a measurement. Measured in production 2026-09-07 in the COMEX
    partner ranking: the top of "Preço médio" was **Lesoto with 1 kg** — US$ 11,00 of
    trade in its whole history — followed by Mônaco (1.522 kg) and Nauru (600 kg).

    * ``min_abs`` — the base stands on its own. A price is a price regardless of the size
      of the total trade, so this test is ABSOLUTE by nature.
    * ``min_share`` — the fraction is material to the recorte. It rescues whoever is small
      in absolute terms but relevant in a narrow recorte (one NCM, one year, one UF), where
      the absolute test alone would empty the ranking.

    Returns ``(kept, dropped)`` — never just ``kept``: the caller is REQUIRED to receive
    the dropped ones so it can name them on screen (project rule: invisible filtering is
    forbidden). An unconfigured floor is a NON-EXISTENT test, not one everybody passes;
    an absent or non-positive total base ⇒ it does not discriminate; and if it would drop
    everybody it does not discriminate either, and returning everything beats an empty
    list.
    """
    total = sum(f for f in (_finite(r.get(key)) for r in rows) if f is not None)
    provas = []
    if min_share > 0 and total > 0:
        provas.append(lambda r: (ratio_present(r.get(key), total) or 0.0) >= min_share)
    if min_abs > 0:
        provas.append(lambda r: (_finite(r.get(key)) or 0.0) >= min_abs)
    if not provas:
        return list(rows), []
    kept = [r for r in rows if any(p(r) for p in provas)]
    if not kept:
        return list(rows), []
    keptset = {id(r) for r in kept}
    return kept, [r for r in rows if id(r) not in keptset]


def materiality_floor_against_whole(
    rows: list[dict],
    key: str,
    whole_key: str,
    *,
    min_share: float = 0.0,
    min_abs: float = 0.0,
) -> tuple[list[dict], list[dict]]:
    """:func:`materiality_floor` for rows that are not competitors in a ranking but the
    years of ONE scope, each measured against the whole it is part of.

    The same two tests, and passing ONE is enough; an unconfigured test is NON-EXISTENT. The
    first use is the FOB price of a UF in Preço: porteira vs. FOB (v1.108.40): a row is a
    year, ``key`` the weight behind the UF's price and ``whole_key`` what Brazil exported of
    the same agrupamento that year. Two differences from the ranking floor, both deliberate:

    * the relative test divides by each row's OWN whole, never by the sum of the rows. The
      sum of a UF's years is the UF's own history, and a UF that only ever exports a trickle
      would pass against itself;
    * nothing is put back when every row fails. A ranking with nobody left is better shown
      whole; a scope whose every year is a trickle has no price to show, and showing them all
      would be the floor switching itself off in silence. The caller names the dropped rows.

    A row whose whole is absent or not positive cannot prove its share, only its size.
    Returns ``(kept, dropped)``, in the order of ``rows``.
    """
    provas = []
    if min_share > 0:
        provas.append(lambda r: (ratio_present(r.get(key), r.get(whole_key)) or 0.0) >= min_share)
    if min_abs > 0:
        provas.append(lambda r: (_finite(r.get(key)) or 0.0) >= min_abs)
    if not provas:
        return list(rows), []
    kept: list[dict] = []
    dropped: list[dict] = []
    for r in rows:
        (kept if any(p(r) for p in provas) else dropped).append(r)
    return kept, dropped


def mean_present(values: Iterable) -> float | None:
    """Mean of the PRESENT values, or ``None`` when there is none.

    An absent value enters neither the numerator nor the denominator — counting it as zero
    would pull the mean down with observations nobody made. The mean of nothing is
    "no mean", not "zero mean".
    """
    presentes = [f for f in (_finite(v) for v in values) if f is not None]
    if not presentes:
        return None
    return sum(presentes) / len(presentes)
