"""The unit and the family of a product are picked by rows of the analytical base (v1.108.40).

``products`` names a code's unit, and ``product_timeseries`` each year's family, by the rule
``sql._FAMILY_RANK``: a known family first, then the one with the most rows, then the unit with
the most rows inside it. Until v1.108.40 "rows" were the MART's rows (``count(*)``). A mart row
folds many Gold rows, and since v1.108.33 one Gold group can fold into two mart rows (the
``absent_measures`` column splits the rows that disagree on which measures they have), so a
split added one to its unit's count. Now the count is ``sum(source_rows)``, the Gold rows.

No pick changes in production (measured 2026-12-04, 256 codes and 5.784 code-years): in PEVS,
PAM, PPM and COMEX every code has one candidate unit, and in UN Comtrade, the one mart whose
codes mix units, each mart row is one Gold row. So these tests pin the construction on the
real SQL the builders emit, run in sqlite with the ordered pick translated faithfully: a unit
whose 3 Gold rows sit in 2 mart rows against one whose 4 sit in 1. Counter-proof: against the
``src/`` of main (40edbe3) both tests fail, picking the unit and the family with fewer rows.
"""

from __future__ import annotations

import re
import sqlite3

import pandas as pd
import pytest

from embrapa_dashboard.serving import sql

_TABLE = "p.serving.serving_comtrade_annual"


def _to_sqlite(query: str, params) -> str:
    """BigQuery → sqlite for the two pickers, keeping the ORDER of the pick.

    ``array_agg(x order by k limit 1)[offset(0)]`` is the first ``x`` by ``k``: sqlite 3.44+
    orders inside an aggregate, so it becomes the first element of an ordered
    ``json_group_array``. A struct becomes a JSON array, read back field by field.
    """
    assert tuple(int(p) for p in sqlite3.sqlite_version.split(".")[:2]) >= (3, 44)
    by_name = {p.name: p for p in params}
    query = re.sub(r"`[^`]*\.([A-Za-z0-9_]+)`", r"\1", query)
    query = re.sub(
        r"array_agg\(\s*struct\(family, base_unit, unit_native\)\s+order by\s+(.+?)\s+limit 1"
        r"\s*\)\[offset\(0\)\]",
        r"json_extract(json_group_array(json_array(family, base_unit, unit_native)"
        r" order by \1), '$[0]')",
        query,
        flags=re.S,
    )
    for i, field in enumerate(("family", "base_unit", "unit_native")):
        query = query.replace(f"unit_pick.{field}", f"json_extract(unit_pick, '$[{i}]')")
    query = re.sub(
        r"array_agg\(family order by\s+(.+?)\s+limit 1\)\[offset\(0\)\]",
        r"json_extract(json_group_array(family order by \1), '$[0]')",
        query,
        flags=re.S,
    )
    query = re.sub(r"\bany_value\(", "min(", query)
    query = re.sub(
        r"@(\w+)",
        lambda m: (
            repr(by_name[m.group(1)].value)
            if isinstance(by_name[m.group(1)].value, int)
            else "'" + str(by_name[m.group(1)].value) + "'"
        ),
        query,
    )
    assert "array_agg" not in query and "offset(" not in query
    return query


@pytest.fixture
def mart():
    """One code, two candidate units: 't' in 3 Gold rows split over 2 mart rows, 'kg' in 4
    Gold rows in 1 mart row. In 2020 the same shape on the family: 'massa' 2 Gold rows over 2
    mart rows, 'volume' 5 Gold rows in 1. Every row carries the mart's one table, 'hs': the
    product list groups by it (v1.108.69)."""
    con = sqlite3.connect(":memory:")
    con.execute(
        "create table serving_comtrade_annual (cmd_code text, tabela text, cmd_description text,"
        " reference_year int, family text, base_unit text, unit_native text,"
        " val_yearfx_usd real, qty_native real, qty_base real, source_rows int)"
    )
    con.executemany(
        "insert into serving_comtrade_annual values (?, 'hs', ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [
            # 2019: the unit. A Gold group with a weight and one without it: two mart rows.
            ("X", "Produto", 2019, "massa", "t", "Toneladas", 10.0, 1.0, 1.0, 2),
            ("X", "Produto", 2019, "massa", "t", "Toneladas", 5.0, None, None, 1),
            ("X", "Produto", 2019, "massa", "t", "Quilogramas", 40.0, 4.0, 4.0, 4),
            # 2020: the family.
            ("X", "Produto", 2020, "massa", "t", "Toneladas", 10.0, 1.0, 1.0, 1),
            ("X", "Produto", 2020, "massa", "t", "Toneladas", 5.0, None, None, 1),
            ("X", "Produto", 2020, "volume", "m3", "Metros cúbicos", 50.0, 5.0, 5.0, 5),
        ],
    )
    yield con
    con.close()


def _run(con, built) -> pd.DataFrame:
    query, params = built
    return pd.read_sql_query(_to_sqlite(query, params), con)


def test_the_unit_is_the_one_with_the_most_gold_rows(mart):
    # Restricted to 2019, the year that holds the unit's case.
    mart.execute("delete from serving_comtrade_annual where reference_year <> 2019")
    (row,) = _run(
        mart, sql.products(_TABLE, code_column="cmd_code", name_column="cmd_description")
    ).itertuples()
    # 'Quilogramas': 4 Gold rows against 3. Counting mart rows picked 'Toneladas' (2 against 1).
    assert (row.family, row.unit, row.unit_native) == ("massa", "t", "Quilogramas")


def test_the_years_family_is_the_one_with_the_most_gold_rows(mart):
    series = _run(mart, sql.product_timeseries(_TABLE, code_column="cmd_code"))
    families = dict(zip(series["reference_year"], series["family"], strict=True))
    # 2020: 'volume', 5 Gold rows against 2. Counting mart rows picked 'massa' (2 against 1).
    assert families[2020] == "volume"
    # 2019 has one family: nothing to decide, and the translation keeps it.
    assert families[2019] == "massa"


def test_the_translation_keeps_the_rank_order(mart):
    """Guard of the instrument: with equal counts the pick falls to the next key, as in
    BigQuery — the family name ascending — so the translated query is a pick, not a min()."""
    mart.execute("update serving_comtrade_annual set source_rows = 1 where reference_year = 2020")
    mart.execute(
        "insert into serving_comtrade_annual values"
        " ('X', 'hs', 'Produto', 2020, 'volume', 'm3', 'Metros cúbicos', 1.0, 1.0, 1.0, 1)"
    )
    series = _run(mart, sql.product_timeseries(_TABLE, code_column="cmd_code"))
    families = dict(zip(series["reference_year"], series["family"], strict=True))
    assert families[2020] == "massa"  # 2 against 2: 'massa' < 'volume'
