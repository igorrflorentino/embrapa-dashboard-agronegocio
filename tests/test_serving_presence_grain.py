"""Every serving mart that sums a value AND a quantity groups by its presence key.

A mart row is a SUM over Gold rows, and the BFF divides two of its sums (value ÷ quantity)
under ONE condition taken at the mart row: both sums present (``serving.sql._priced_pair``).
That is the reading layer's pair rule only when every Gold row folded into the mart row
agrees on which measures it has, and ``absent_measures`` in the GROUP BY is what makes them
agree (``dbt/macros/absent_measures.sql``). Without it, a month whose deflator is not
published yet sums into the same COMEX row as the months that have one, and the price reads
eleven months of corrected value over twelve months of weight.

Four ways to undo it in silence, one test each:

1. a mart that sums both halves of a price and has no presence key;
2. a measure summed under its own name and left out of the key's list: the key stops seeing
   that measure's absence, and the mixed row comes back for exactly that column;
3. the key computed and left out of the GROUP BY, where it splits nothing;
4. the key left out of the YAML uniqueness test, which then fails the build on the first
   day a key does split (a mart whose groups are one Gold row each is the exception, and
   says why in ``_ONE_GOLD_ROW_PER_GROUP``).

The anchors are outside this file: the marts' ``.sql`` and ``_serving.yml``.
"""

from __future__ import annotations

import pathlib
import re

import pytest
import yaml

_ROOT = pathlib.Path(__file__).resolve().parents[1]
_SERVING = _ROOT / "dbt" / "models" / "serving"
_YAML = _SERVING / "_serving.yml"

# A mart whose GROUP BY folds exactly ONE Gold row into each output row cannot split, so its
# YAML uniqueness key leaves the presence key out on purpose: the narrower key is the stronger
# test, and fails first if a group ever holds two Gold rows. Name -> why. A stale entry fails.
_ONE_GOLD_ROW_PER_GROUP = {
    "serving_comtrade_annual": (
        "Silver dedups COMTRADE to one row per (year, reporter, partner, cmd, flow) and Gold "
        "is tested unique on that key, which the mart's grain contains"
    ),
}

# The marts this sweep must see. Not an allowlist: a mart outside it is swept all the same.
# It is the anchor that a broken parser (which would find nothing and pass forever) trips on.
_KNOWN_PRICE_MARTS = {
    "serving_pevs_annual",
    "serving_pam_annual",
    "serving_ppm_annual",
    "serving_comex_annual",
    "serving_comex_seasonality",
    "serving_comtrade_annual",
}

_SELF_NAMED_SUM = re.compile(r"\bsum\(\s*(\w+)\s*\)\s+as\s+(\w+)\b", re.I)
_KEY_CALL = re.compile(r"absent_measures\(\s*\[(.*?)\]\s*\)", re.S)
_GROUP_BY = re.compile(r"\bgroup\s+by\b(.*?)(?:\)|$)", re.S | re.I)


def _sql(path: pathlib.Path) -> str:
    """The model without its `--` comments: the key's name survives in the prose of every
    mart, and a raw grep would pass on the comment alone."""
    return re.sub(r"--[^\n]*", "", path.read_text(encoding="utf-8"))


def _is_value(col: str) -> bool:
    return col.startswith("val_")


def _is_quantity(col: str) -> bool:
    return col.startswith(("qty_", "area_")) or col == "net_weight_kg"


def _summed(sql: str) -> list[str]:
    """Measures summed under their own name (`sum(x) as x`), in the order the model sums
    them. A renamed sum (`sum(x) as y`) is a derived figure, not a measure the key tracks."""
    return [a for a, b in _SELF_NAMED_SUM.findall(sql) if a == b]


def _price_marts() -> dict[str, str]:
    """Every serving model that sums at least one value and one quantity: the ones a reader
    can divide. Derived from the SQL, so a new mart is swept the day it is written."""
    marts = {}
    for path in sorted(_SERVING.glob("*.sql")):
        sql = _sql(path)
        cols = _summed(sql)
        if any(_is_value(c) for c in cols) and any(_is_quantity(c) for c in cols):
            marts[path.stem] = sql
    return marts


def _key_list(sql: str) -> list[str] | None:
    calls = _KEY_CALL.findall(sql)
    if not calls:
        return None
    assert len(calls) == 1, "more than one presence key in one model"
    return re.findall(r"'(\w+)'", calls[0])


def _yaml_models() -> dict[str, dict]:
    doc = yaml.safe_load(_YAML.read_text(encoding="utf-8")) or {}
    return {m["name"]: m for m in doc.get("models") or []}


def _uniqueness_key(model: dict) -> list[str] | None:
    for t in model.get("tests") or []:
        if isinstance(t, dict):
            for name, cfg in t.items():
                if "unique_combination" in name:
                    return list((cfg or {}).get("arguments", {}).get("combination_of_columns", []))
    return None


def test_the_sweep_sees_every_known_price_mart() -> None:
    """Guards the tests below: a wrong path or a broken regex would return nothing and let
    them pass forever."""
    found = set(_price_marts())
    assert found >= _KNOWN_PRICE_MARTS, f"the sweep lost {sorted(_KNOWN_PRICE_MARTS - found)}"


@pytest.mark.parametrize("mart", sorted(_KNOWN_PRICE_MARTS))
def test_every_price_mart_lists_exactly_its_summed_measures(mart: str) -> None:
    sql = _price_marts()[mart]
    key = _key_list(sql)
    assert key is not None, (
        f"{mart} sums a value and a quantity with no presence key: a row that folds Gold rows "
        f"with and without a measure makes the reader's pair condition pass over two "
        f"different populations"
    )
    summed = _summed(sql)
    assert key == summed, (
        f"{mart}: the presence key must list the summed measures, in the order summed.\n"
        f"  missing from the key: {[c for c in summed if c not in key]}\n"
        f"  not summed:           {[c for c in key if c not in summed]}"
    )


def test_no_unknown_mart_escapes_the_sweep() -> None:
    """A NEW mart that sums both halves of a price is held to the same rule without anyone
    remembering to add it above."""
    missing = [m for m, sql in _price_marts().items() if _key_list(sql) is None]
    assert not missing, f"price marts without a presence key: {missing}"


@pytest.mark.parametrize("mart", sorted(_KNOWN_PRICE_MARTS))
def test_the_presence_key_is_in_the_group_by(mart: str) -> None:
    clauses = _GROUP_BY.findall(_price_marts()[mart])
    assert any(re.search(r"\babsent_measures\b", c) for c in clauses), (
        f"{mart} computes the presence key and does not group by it: it splits nothing"
    )


@pytest.mark.parametrize("mart", sorted(_KNOWN_PRICE_MARTS))
def test_the_yaml_declares_the_key_in_the_grain(mart: str) -> None:
    model = _yaml_models().get(mart)
    assert model, f"{mart} has no entry in _serving.yml"
    key = _uniqueness_key(model)
    assert key, f"{mart} has no uniqueness test"
    if mart in _ONE_GOLD_ROW_PER_GROUP:
        assert "absent_measures" not in key, (
            f"{mart} is listed as one Gold row per group, yet its key carries the presence "
            f"key: drop it from _ONE_GOLD_ROW_PER_GROUP or from the YAML"
        )
    else:
        assert "absent_measures" in key, (
            f"{mart}: the presence key is in the GROUP BY and not in the uniqueness test, "
            f"which fails the build the first day a key splits"
        )
    cols = {c["name"]: c for c in model.get("columns") or []}
    assert "absent_measures" in cols, f"{mart}: the column is not documented"
    assert "not_null" in (cols["absent_measures"].get("tests") or []), (
        f"{mart}: absent_measures needs not_null — '' is the complete row, NULL is a bug"
    )


def test_the_exemptions_are_not_stale() -> None:
    marts = _price_marts()
    stale = [m for m in _ONE_GOLD_ROW_PER_GROUP if m not in marts]
    assert not stale, f"_ONE_GOLD_ROW_PER_GROUP names marts that no longer exist: {stale}"
