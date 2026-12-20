"""The grain of every model is guarded and documented in its layer's YAML.

A model's grain is the key of its uniqueness test: the columns that, together, name one
row. When a key grows, the YAML around it has to grow with it, and twice it did not.
In v1.47.0 the produto identity became the trio (banco, tabela, código): `tabela` entered
the grain of the five fact tables, of gold_produto_agrupamento and of the core dims that
read the curation logs. Earlier, v1.24.18 had put PAM and PPM in the bridge. The bridge's
description still said "(source, code)" and "PEVS / COMEX / COMTRADE". It did not declare
`tabela` at all, and no fact table guarded `tabela` with `not_null`. In core,
dim_produto_catalog and dim_code_industrialization_scd2 had `tabela` in their uniqueness
test without declaring it. Silver and serving had the same findings: 38 grain columns
undeclared or without `not_null` (`tabela` among them, in the four IBGE silver models and
in all six marts that key on it), and 16 model descriptions that did not name the whole
grain.

The rules below are read offline from the YAML, like tests/test_glossary_schema_claims.py,
over the four layers of models: silver, core (the conformed dims the bridge and the
visibility gate read), gold and serving.

0. Every model declares a grain: the views silver_currency and silver_inflation included,
   since a union is where a key can collide even when each half is unique.
1. Every grain column is declared and carries `not_null`. The uniqueness test alone admits
   a NULL. GROUP BY treats NULLs as one value, so a row whose key holds a NULL passes as
   long as it is alone in its group. A consumer that joins on the key, an equality where
   NULL never matches, then drops that row without a word.
2. Every grain column has a description. An undescribed key column is a part of the
   identity the reader has to guess.
3. The model description names every grain column. It is where a reader learns what one
   row is.
4. If the model description enumerates a grain column's accepted values (it names two or
   more of them), it names all of them. One name can be incidental, two are a list, and a
   list that misses a value reads as if the value did not exist. The bridge named three of
   its five sources.
5. No column is declared twice in a model. dbt keeps only the last entry, so whatever the
   first one says never reaches the docs. silver_comex_flows.ncm_code and
   silver_comtrade_flows.cmd_code each had two entries, a description in the first and
   the `not_null` in the second, and both reached the manifest with an empty description.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest
import yaml

REPO = Path(__file__).resolve().parents[1]
MODELS = REPO / "dbt" / "models"
# Each layer keeps its models' YAML in ONE file named after the folder.
LAYERS = ("gold", "core", "silver", "serving")

_UNIQUE_COMBINATION = "dbt_utils.unique_combination_of_columns"


def _models(layer: str) -> list[dict]:
    path = MODELS / layer / f"_{layer}.yml"
    return yaml.safe_load(path.read_text(encoding="utf-8"))["models"]


def _tests(node: dict) -> list:
    # dbt accepts both spellings; this repo writes `tests:`.
    return list(node.get("tests") or node.get("data_tests") or [])


def _test_name(test: str | dict) -> str:
    return test if isinstance(test, str) else next(iter(test))


def _test_args(test: dict) -> dict:
    body = next(iter(test.values())) or {}
    return body.get("arguments", body)


def _grain(model: dict) -> list[str]:
    """The columns of the model's uniqueness tests, in order, without repeats."""
    cols: list[str] = []
    for test in _tests(model):
        if _test_name(test) == _UNIQUE_COMBINATION:
            cols += _test_args(test)["combination_of_columns"]
    for col in model.get("columns") or []:
        if any(_test_name(t) == "unique" for t in _tests(col)):
            cols.append(col["name"])
    return list(dict.fromkeys(cols))


def _accepted_values(col: dict) -> list[str]:
    for test in _tests(col):
        if _test_name(test) == "accepted_values":
            return [str(v) for v in _test_args(test)["values"]]
    return []


def _names(text: str, word: str, *, ignore_case: bool = False) -> bool:
    """`word` appears in `text` as a whole identifier (not inside a longer one)."""
    pattern = rf"(?<![A-Za-z0-9_]){re.escape(word)}(?![A-Za-z0-9_])"
    return re.search(pattern, text, re.IGNORECASE if ignore_case else 0) is not None


@pytest.mark.parametrize("layer", LAYERS)
def test_every_model_declares_its_grain(layer: str) -> None:
    """Without a grain the other rules would pass on nothing: every model of the layer
    has a YAML entry with a uniqueness test."""
    grains = {m["name"]: _grain(m) for m in _models(layer)}
    sql = sorted(p.stem for p in (MODELS / layer).glob("*.sql"))
    assert sql
    assert [name for name in sql if not grains.get(name)] == []


@pytest.mark.parametrize("layer", LAYERS)
def test_every_grain_column_is_declared_with_not_null(layer: str) -> None:
    problems = []
    for model in _models(layer):
        cols = {c["name"]: c for c in model.get("columns") or []}
        for key in _grain(model):
            if key not in cols:
                problems.append(f"{model['name']}.{key}: in the grain but not declared")
            elif "not_null" not in [_test_name(t) for t in _tests(cols[key])]:
                problems.append(f"{model['name']}.{key}: in the grain without not_null")
    assert problems == []


@pytest.mark.parametrize("layer", LAYERS)
def test_every_grain_column_has_a_description(layer: str) -> None:
    problems = []
    for model in _models(layer):
        cols = {c["name"]: c for c in model.get("columns") or []}
        for key in _grain(model):
            if not str((cols.get(key) or {}).get("description") or "").strip():
                problems.append(f"{model['name']}.{key}")
    assert problems == []


@pytest.mark.parametrize("layer", LAYERS)
def test_model_description_names_every_grain_column(layer: str) -> None:
    problems = []
    for model in _models(layer):
        description = model.get("description") or ""
        for key in _grain(model):
            if not _names(description, key):
                problems.append(f"{model['name']}: description does not name {key}")
    assert problems == []


@pytest.mark.parametrize("layer", LAYERS)
def test_model_description_enumerates_all_accepted_values_or_none(layer: str) -> None:
    problems = []
    for model in _models(layer):
        description = model.get("description") or ""
        cols = {c["name"]: c for c in model.get("columns") or []}
        for key in _grain(model):
            values = _accepted_values(cols.get(key) or {})
            named = [v for v in values if _names(description, v, ignore_case=True)]
            if len(named) >= 2 and len(named) < len(values):
                missing = [v for v in values if v not in named]
                problems.append(f"{model['name']}.{key}: names {named}, not {missing}")
    assert problems == []


@pytest.mark.parametrize("layer", LAYERS)
def test_no_column_is_declared_twice(layer: str) -> None:
    problems = []
    for model in _models(layer):
        names = [c["name"] for c in model.get("columns") or []]
        problems += [f"{model['name']}.{n}" for n in sorted(set(names)) if names.count(n) > 1]
    assert problems == []
