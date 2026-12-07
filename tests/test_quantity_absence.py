"""A quantity family a GROUP has no row of is absent, not a zero the source wrote.

Every reader splits the quantity by family, ``sum(case when family = … then qty_base end)``,
and that sum is NULL for a group (a UF-year, a município-year, a year) with no row of the
family, though no row ever lacks its ``qty_base``. ``_num`` turned that NULL into 0.0 in the
grids that sum ACROSS products, and the screens then said the source recorded a quantity of
zero. Measured on prod 2026-12-04 (read-only, the real routes through the Flask test client):

* the PAM snapshot's volume, in all 1.403 UF-years and all 52 years of the overview — PAM has
  no volume product at all;
* COMEX's volume in 251 of its 868 UF-years (MA, PI, DF, SE and PB in 2026), and its two count
  totals in every row, since the COMEX readers have no count column;
* a PEVS açaí + timber basket's mass in 34 UF-years (DF and RJ record timber and no açaí) and
  in 8 município-years of Pará (Santa Maria das Barreiras in 2024 among them).

The server now sends every such quantity as ``None``. Whether a missing family IS a zero is
the banco's to say, and the client says it (``recordsEveryOperation`` in ``bancos.js``, COMEX
only); a survey's missing family stays absent.
"""

from __future__ import annotations

import ast
from pathlib import Path

import pandas as pd
import pytest

from embrapa_dashboard.webapi import seam
from embrapa_dashboard.webapi import serializers as s

_SERIALIZERS = Path(s.__file__)
_QTY_FIELDS = ("q_mass", "q_vol", "q_count", "q_count_stock", "q_count_flow")


def _overview(product_ts: pd.DataFrame) -> list[dict]:
    years = sorted(product_ts["reference_year"].unique())
    overview_ts = pd.DataFrame({"reference_year": years, "total_value": [1e9] * len(years)})
    return s._overview_ts(seam._with_overview_quantities(overview_ts, product_ts))


def test_overview_year_without_a_family_is_absent_and_a_measured_zero_stays_zero():
    nan = float("nan")
    product_ts = pd.DataFrame(
        [
            # 2020: only a mass product → no volume row that year.
            {"reference_year": 2020, "product_code": "A", "q_mass": 5_000.0, "q_vol": nan},
            # 2021: both families.
            {"reference_year": 2021, "product_code": "A", "q_mass": 6_000.0, "q_vol": nan},
            {"reference_year": 2021, "product_code": "M", "q_mass": nan, "q_vol": 3_000_000.0},
            # 2022: the volume product has a row, and the source wrote 0 in it.
            {"reference_year": 2022, "product_code": "A", "q_mass": 7_000.0, "q_vol": nan},
            {"reference_year": 2022, "product_code": "M", "q_mass": nan, "q_vol": 0.0},
        ]
    )
    by_year = {p["y"]: p for p in _overview(product_ts)}
    assert by_year[2020]["q_vol"] is None  # was 0.0: groupby.sum() of an all-NaN year
    assert by_year[2021]["q_vol"] == pytest.approx(3.0)
    assert by_year[2022]["q_vol"] == 0.0
    assert by_year[2020]["q_mass"] == pytest.approx(5.0)


def test_overview_of_a_banco_without_the_family_column_is_absent():
    product_ts = pd.DataFrame([{"reference_year": 2020, "product_code": "A", "q_mass": 1e3}])
    (ponto,) = _overview(product_ts)
    assert ponto["q_vol"] is None
    assert ponto["q_mass"] == pytest.approx(1.0)


def test_grid_rows_carry_the_absent_family_as_none():
    """The UF tiles, the UF × year grid and the município cube, one shape each."""
    base = {
        "state_acronym": "PA",
        "state_name": "Pará",
        "region_abbrev": "N",
        "reference_year": 2024,
        "city_code": "1506583",
        "total_value": 2_000_000.0,
        # açaí only: mass, and NULL in every other family (the PAM/PEVS structural stock too)
        "q_mass": 4_000.0,
        "q_vol": None,
        "q_count_stock": None,
        "q_count_flow": None,
    }
    df = pd.DataFrame([base])
    for linha in (s._uf_data(df)[0], s._uf_yearly(df)[0], s._municipio_yearly(df)[0]):
        assert linha["q_mass"] == pytest.approx(4.0)
        assert linha["q_vol"] is None
        assert linha["q_count_stock"] is None
        assert linha["q_count_flow"] is None


def test_a_reader_without_count_columns_sends_no_count():
    """The COMEX readers have no count column at all; ``getattr(row, …, 0)`` sent 0."""
    df = pd.DataFrame(
        [
            {
                "state_acronym": "MA",
                "state_name": "Maranhão",
                "region_abbrev": "NE",
                "reference_year": 2026,
                "total_value": 1e6,
                "q_mass": 10.0,
                "q_vol": None,
            }
        ]
    )
    (linha,) = s._uf_data(df)
    assert linha["q_count_stock"] is None and linha["q_count_flow"] is None
    assert linha["q_vol"] is None


def test_a_measured_zero_in_the_grid_stays_zero():
    df = pd.DataFrame(
        [
            {
                "state_acronym": "PA",
                "state_name": "Pará",
                "region_abbrev": "N",
                "reference_year": 2024,
                "total_value": 0.0,
                "q_mass": 0.0,
                "q_vol": 0.0,
                "q_count_stock": 0.0,
                "q_count_flow": 0.0,
            }
        ]
    )
    (linha,) = s._uf_yearly(df)
    assert [linha[k] for k in ("q_mass", "q_vol", "q_count_stock", "q_count_flow")] == [0.0] * 4


@pytest.mark.parametrize(
    ("stock", "flow", "esperado"),
    [
        (32_000_000.0, None, 32.0),  # a herd: its heads
        (None, 5_000_000.0, 5.0),  # a counted production: its eggs or fruits
        (0.0, None, 0.0),  # a herd the source wrote at zero
        (None, None, None),  # a product of another family: no count, not a count of 0
    ],
)
def test_product_uf_count_is_the_present_total(stock, flow, esperado):
    df = pd.DataFrame(
        [
            {
                "state_acronym": "MT",
                "state_name": "Mato Grosso",
                "region_abbrev": "CO",
                "total_value": 1.0,
                "q_mass": 3_000.0 if stock is None and flow is None else None,
                "q_vol": None,
                "q_count_stock": stock,
                "q_count_flow": flow,
            }
        ]
    )
    (linha,) = s.serialize_product_uf(df)["uf"]
    assert linha["q_count"] == esperado


def _num_calls_on_quantities(tree: ast.AST) -> list[str]:
    """``_num(...)`` calls whose argument names a contract quantity field."""
    achados = []
    for no in ast.walk(tree):
        if not (isinstance(no, ast.Call) and isinstance(no.func, ast.Name)):
            continue
        if no.func.id != "_num":
            continue
        nomes = set()
        for sub in ast.walk(ast.Module(body=[ast.Expr(a) for a in no.args], type_ignores=[])):
            if isinstance(sub, ast.Constant) and isinstance(sub.value, str):
                nomes.add(sub.value)
            elif isinstance(sub, ast.Attribute):
                nomes.add(sub.attr)
        if nomes & set(_QTY_FIELDS):
            achados.append(f"linha {no.lineno}: {ast.unparse(no)}")
    return achados


def test_no_contract_quantity_goes_through_num():
    """``_num`` is for COUNTS of rows, where none really is zero. A quantity field of the
    contract goes through ``_measure``/``_measure_scaled``, which keep the absence."""
    achados = _num_calls_on_quantities(ast.parse(_SERIALIZERS.read_text(encoding="utf-8")))
    assert not achados, (
        "quantidade do contrato passando pelo _num, que transforma a família ausente do grupo "
        "num zero medido — use _measure_scaled:\n" + "\n".join(achados)
    )


def test_the_guard_finds_the_shape_it_exists_for():
    """Counter-proof of the derivation itself: the shape the serializers used must be caught."""
    amostra = 'x = {"q_vol": _num(getattr(r, "q_vol", 0)) / 1e6, "n": _num(r.n_rows)}'
    assert len(_num_calls_on_quantities(ast.parse(amostra))) == 1
    amostra_attr = "y = _num(r.q_count_stock) + _num(r.share)"
    assert len(_num_calls_on_quantities(ast.parse(amostra_attr))) == 1
