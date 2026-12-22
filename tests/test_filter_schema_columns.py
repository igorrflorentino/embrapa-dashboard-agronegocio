"""The `column` of a filter dimension names a column that exists.

Each banco's filter schema (`FILTER_SCHEMAS`) says, per dimension, which column of the
banco's table it filters on. The registry lives in two places: the SPA's
`frontend/src/ui/filtersSchema.js`, which the menu reads, and `webapi/registries.py`, a
reference copy that only tests read. Until v1.108.71 the field was mostly the prototype's
naming: 36 of the SPA's 46 names (`ano`, `uf`, `municipio`, `uf_origem`, `val_fob_usd`…)
were columns of no dbt model, while the backend's 16 were all real but covered three
bancos out of six. The screen prints the field only in the preview of a banco with no
data, so nothing wrong reached a live banco; a developer reading it as the Gold column was
misled all the same.

What this file holds, for BOTH registries:

* every column of a schema whose table exists is a column the dbt YAML declares for that
  table, or a `model.column` of another dbt model (the industrialization level is curated
  per produto in `dim_code_industrialization_scd2`, not stored in Gold);
* a schema is `planned` exactly when its table is no dbt model, and a planned schema backs
  no dimension: with no table, there is nothing to filter;
* a planned schema previews a dimension for every filterable capability its banco provides
  (filterable: some banco has a backed dimension requiring it). Until v1.108.79 SEFAZ
  provided 'quality' with no quality dimension among the 7 of its preview, and the
  perspectives menu offered "Qualidade dos dados" for it;
* the backend copy mirrors the SPA's STRUCTURE: the bancos, each table, the capabilities a
  banco provides with no filter by them (`unfilteredCapabilities`, copied since v1.108.84),
  the dimensions in order, and what each one is (tier, type, requires, backed, column,
  options). Labels and hints are prose and are not pinned, for the reason
  `test_view_registry_parity.py` gives: a test that demands two identical proses gets in the
  way, and a test that gets in the way is a test someone turns off;
* the backend's banco registry declares what each banco provides as the SPA's does. This one
  is not reference data: the SPA offers a perspective by its own `provides` and the seam
  refuses a read by the backend's, so a difference is a perspective offered and then refused.
  Until v1.108.84 each registry was checked only against its own schemas.

The dbt YAML is the reference because every Gold column is documented there
(`test_glossary_schema_claims.py` relies on the same fact).
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest
import yaml

from embrapa_dashboard.webapi import registries as reg

ROOT = Path(__file__).resolve().parents[1]
SCHEMA_JS = ROOT / "frontend" / "src" / "ui" / "filtersSchema.js"
BANCOS_JS = ROOT / "frontend" / "src" / "ui" / "bancos.js"
DBT_MODELS = ROOT / "dbt" / "models"

# The separator a composite `column` uses ('state_acronym · city_code').
SEPARATOR = " · "

# The structural fields the backend copy must mirror (see the module docstring).
STRUCTURE = ("id", "tier", "type", "requires", "backed", "column", "options")

_IDENT = re.compile(r"[A-Za-z_$][\w$]*")
_SCALAR = re.compile(r"(?:true|false|null)\b|-?\d+(?:\.\d+)?")


class _JsLiteral:
    """A reader for the JS object-literal subset the registry is written in: objects with
    bare or quoted keys, arrays, single- or double-quoted strings joined by `+`, numbers,
    true/false/null, `//` and `/* */` comments, trailing commas. Anything else raises, so a
    construct the reader does not know fails the test instead of being misread. A key
    written twice in one object raises too: the browser silently keeps the last one."""

    def __init__(self, src: str, start: int, name: str = "filtersSchema.js") -> None:
        self.src = src
        self.i = start
        self.name = name

    def _fail(self, what: str) -> ValueError:
        near = self.src[self.i : self.i + 40]
        return ValueError(f"{self.name} offset {self.i}: {what}: {near!r}")

    def _skip(self) -> None:
        while self.i < len(self.src):
            if self.src[self.i].isspace():
                self.i += 1
            elif self.src.startswith("//", self.i):
                end = self.src.find("\n", self.i)
                self.i = len(self.src) if end < 0 else end + 1
            elif self.src.startswith("/*", self.i):
                self.i = self.src.index("*/", self.i + 2) + 2
            else:
                return

    def _string(self) -> str:
        quote = self.src[self.i]
        self.i += 1
        out: list[str] = []
        while True:
            c = self.src[self.i]
            if c == quote:
                self.i += 1
                return "".join(out)
            if c == "\n":
                raise self._fail("unterminated string")
            if c == "\\":
                nxt = self.src[self.i + 1]
                if nxt == "u":
                    out.append(chr(int(self.src[self.i + 2 : self.i + 6], 16)))
                    self.i += 6
                else:
                    out.append({"n": "\n", "t": "\t"}.get(nxt, nxt))
                    self.i += 2
                continue
            out.append(c)
            self.i += 1

    def _object(self) -> dict:
        self.i += 1
        out: dict = {}
        while True:
            self._skip()
            if self.src[self.i] == "}":
                self.i += 1
                return out
            if self.src[self.i] in "'\"":
                key = self._string()
            else:
                m = _IDENT.match(self.src, self.i)
                if not m:
                    raise self._fail("expected a key")
                key, self.i = m.group(0), m.end()
            self._skip()
            if self.src[self.i] != ":":
                raise self._fail("expected ':'")
            self.i += 1
            if key in out:
                raise self._fail(f"key {key!r} written twice")
            out[key] = self.value()
            self._skip()
            if self.src[self.i] == ",":
                self.i += 1
            elif self.src[self.i] != "}":
                raise self._fail("expected ',' or '}'")

    def _array(self) -> list:
        self.i += 1
        out: list = []
        while True:
            self._skip()
            if self.src[self.i] == "]":
                self.i += 1
                return out
            out.append(self.value())
            self._skip()
            if self.src[self.i] == ",":
                self.i += 1
            elif self.src[self.i] != "]":
                raise self._fail("expected ',' or ']'")

    def value(self) -> object:
        self._skip()
        c = self.src[self.i]
        if c == "{":
            return self._object()
        if c == "[":
            return self._array()
        if c in "'\"":
            text = self._string()
            while True:  # 'a ' + 'b' is one string, as the browser joins it
                before = self.i
                self._skip()
                if self.src[self.i] != "+":
                    self.i = before
                    return text
                self.i += 1
                self._skip()
                if self.src[self.i] not in "'\"":
                    raise self._fail("'+' joins only string literals here")
                text += self._string()
        m = _SCALAR.match(self.src, self.i)
        if not m:
            raise self._fail("unsupported construct")
        self.i = m.end()
        word = m.group(0)
        if word in ("true", "false", "null"):
            return {"true": True, "false": False, "null": None}[word]
        return float(word) if "." in word else int(word)


def spa_filter_schemas() -> dict:
    """`window.FILTER_SCHEMAS` of the SPA, as the browser builds it."""
    src = SCHEMA_JS.read_text("utf-8")
    start = src.index("{", src.index("window.FILTER_SCHEMAS = "))
    return _JsLiteral(src, start).value()


def spa_bancos_provides() -> dict[str, tuple[str, ...]]:
    """What each banco of the SPA's `window.BANCOS` provides, as the browser reads it."""
    src = BANCOS_JS.read_text("utf-8")
    start = src.index("[", src.index("window.BANCOS = "))
    bancos = _JsLiteral(src, start, BANCOS_JS.name).value()
    return {b["id"]: tuple(b.get("provides") or ()) for b in bancos}


def dbt_model_columns() -> dict[str, set[str]]:
    """Every dbt model the YAML declares, with the columns it documents."""
    models: dict[str, set[str]] = {}
    for path in sorted([*DBT_MODELS.rglob("*.yml"), *DBT_MODELS.rglob("*.yaml")]):
        for model in (yaml.safe_load(path.read_text("utf-8")) or {}).get("models") or []:
            assert model["name"] not in models, f"{model['name']} declared twice in the YAML"
            models[model["name"]] = {c["name"] for c in model.get("columns") or []}
    return models


def dbt_model_names() -> set[str]:
    """A model exists when the YAML declares it OR a .sql file builds it: a table that
    lands without YAML still turns a `planned` schema into a stale claim."""
    return set(dbt_model_columns()) | {p.stem for p in DBT_MODELS.rglob("*.sql")}


REGISTRIES = {
    "spa": spa_filter_schemas,
    "backend": lambda: reg.FILTER_SCHEMAS,
}

# What each banco provides, read from the registry that sits beside each FILTER_SCHEMAS.
PROVIDES = {
    "spa": spa_bancos_provides,
    "backend": lambda: {b.id: tuple(b.provides) for b in reg.BANCOS},
}


def test_the_reader_finds_a_schema_for_every_banco() -> None:
    """Guard the guard: a reader that stopped early would make every check below pass over
    an empty registry."""
    schemas = spa_filter_schemas()
    assert set(schemas) == {b.id for b in reg.BANCOS}
    assert all(schema["dims"] for schema in schemas.values())
    assert "dim_code_industrialization_scd2" in dbt_model_columns()
    assert {"gold_pevs_production", "gold_comex_flows"} <= dbt_model_names()


def test_the_reader_finds_what_every_banco_provides() -> None:
    """The same guard for `window.BANCOS`: a banco read with no `provides` would claim
    nothing, and the planned-preview check below would pass over it."""
    provides = spa_bancos_provides()
    assert set(provides) == {b.id for b in reg.BANCOS}
    assert all(provides.values())
    assert "product" in provides["sefaz_nf"]


@pytest.mark.parametrize("registry", sorted(REGISTRIES))
def test_every_column_of_an_existing_table_is_a_column_of_it(registry: str) -> None:
    schemas = REGISTRIES[registry]()
    models = dbt_model_columns()
    unknown = []
    for banco, schema in schemas.items():
        if schema.get("planned"):
            continue
        table = schema["table"]
        if table not in models:
            unknown.append(f"{banco}: table {table} is no dbt model the YAML declares")
            continue
        for dim in schema["dims"]:
            for token in dim["column"].split(SEPARATOR):
                model, _, column = token.strip().rpartition(".")
                model = model or table
                if column not in models.get(model, set()):
                    unknown.append(f"{banco}.{dim['id']}: {token!r} is not a column of {model}")
    assert not unknown, f"{registry}: " + "; ".join(unknown)


@pytest.mark.parametrize("registry", sorted(REGISTRIES))
def test_a_schema_is_planned_exactly_when_its_table_does_not_exist(registry: str) -> None:
    schemas = REGISTRIES[registry]()
    names = dbt_model_names()
    wrong = {
        banco: schema["table"]
        for banco, schema in schemas.items()
        if bool(schema.get("planned")) == (schema["table"] in names)
    }
    assert not wrong, (
        f"{registry}: `planned` disagrees with dbt/models for {wrong} — a planned table "
        "must not exist yet, and a table that does not exist must be marked planned"
    )


@pytest.mark.parametrize("registry", sorted(REGISTRIES))
def test_a_planned_schema_backs_no_dimension(registry: str) -> None:
    schemas = REGISTRIES[registry]()
    backed = [
        f"{banco}.{dim['id']}"
        for banco, schema in schemas.items()
        if schema.get("planned")
        for dim in schema["dims"]
        if dim.get("backed")
    ]
    assert not backed, f"{registry}: backed dimensions with no table to filter: {backed}"


@pytest.mark.parametrize("registry", sorted(REGISTRIES))
def test_a_planned_schema_previews_every_filterable_capability_its_banco_provides(
    registry: str,
) -> None:
    """A planned banco has no table, so none of its dimensions is backed and the check the
    live bancos get (each filterable capability has a backed dimension) cannot apply. What
    the menu shows for it is the PREVIEW, and the perspectives menu reads the capabilities:
    a capability claimed with no dimension in the preview is a claim nothing planned
    supports. Filterable mirrors the coverage lint in filtersSchema.js: some banco has a
    backed dimension requiring the capability (so 'monthly', which gates perspectives and
    has no filter, is never asked for)."""
    schemas = REGISTRIES[registry]()
    provides = PROVIDES[registry]()
    filterable = {
        dim["requires"]
        for schema in schemas.values()
        for dim in schema["dims"]
        if dim.get("backed") and dim.get("requires")
    }
    assert {"product", "geo", "flow", "quality"} <= filterable  # guard the derivation
    unpreviewed = [
        f"{banco}: provides {capability!r}"
        for banco, schema in schemas.items()
        if schema.get("planned")
        for capability in provides[banco]
        if capability in filterable
        and not any(dim.get("requires") == capability for dim in schema["dims"])
    ]
    assert not unpreviewed, (
        f"{registry}: a planned banco claims a capability its preview lists no dimension "
        f"for: {unpreviewed}"
    )


def _structure(schemas: dict) -> dict:
    return {
        banco: {
            "table": schema["table"],
            "planned": bool(schema.get("planned")),
            "unfilteredCapabilities": list(schema.get("unfilteredCapabilities") or []),
            "dims": [{field: dim.get(field) for field in STRUCTURE} for dim in schema["dims"]],
        }
        for banco, schema in schemas.items()
    }


def test_the_backend_copy_mirrors_the_structure_of_the_spa() -> None:
    """The backend copy declared three bancos of six, PEVS's `nivel`/`tabela` and
    `periodo`/`geografia` under the same `num`, COMTRADE's flow as four sub-flows the
    panel never offered, and neither COMTRADE's countries nor COMEX's `pais` and `via`.
    Until v1.108.84 it had no `unfilteredCapabilities` either, so it could not say that
    COMEX offers no partner filter on purpose."""
    assert _structure(reg.FILTER_SCHEMAS) == _structure(spa_filter_schemas())


def test_the_structure_compares_the_unfiltered_capabilities() -> None:
    """Guard the guard: the one entry today is COMEX's partner, and a `_structure` that
    dropped the field would compare two empty lists."""
    spa = _structure(spa_filter_schemas())
    assert spa["mdic_comex"]["unfilteredCapabilities"] == ["partner"]
    assert _structure(reg.FILTER_SCHEMAS)["mdic_comex"]["unfilteredCapabilities"] == ["partner"]


def test_the_backend_bancos_provide_what_the_spa_bancos_provide() -> None:
    """Compared as sets per banco: the order means nothing to either side, which both read
    with `in` (`viewAppliesTo` in views.js, the `provides` checks in seam.py)."""
    spa = {banco: sorted(caps) for banco, caps in PROVIDES["spa"]().items()}
    backend = {banco: sorted(caps) for banco, caps in PROVIDES["backend"]().items()}
    assert backend == spa
