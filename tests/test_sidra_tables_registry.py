"""The SPA's registry of the SIDRA table names agrees with the server on the table ids.

`frontend/src/ui/sidraTables.js` (`window.SIDRA_TABLES`) names every SIDRA table of the three
IBGE bancos, and the screens find a row's table by the id the data carries: the filter
"Origem da produção", the Cadastro de produtos' table field, the industrialization editor's
chapters and the export coefficient's halves. The ids are config.py's, which also feed the dbt
vars that Silver stamps as `tabela` (`test_dbt_config_defaults_parity.py` holds those two
together). Until v1.108.84 the SPA's copy of the PEVS ids said "match config.py by hand:
nothing compares them", and the PPM ids were written in the Cadastro alone.

What this file holds, against the server's own definitions rather than a third copy:

* the registry names exactly the bancos whose tables are SIDRA tables: the ones the curation
  writer asks a table for (`curation._BANCOS_MULTI_TABELA`), and the single-table ones whose
  default table is a SIDRA id (`sql.tabela_padrao_por_banco`; COMEX's `ncm` and COMTRADE's
  `hs` are names this project chose);
* a banco has more than one table in the registry exactly when the writer asks for one: the
  Cadastro derives its required table field by that rule;
* each banco lists exactly its configured tables (`curation._tabelas_validas_por_banco`, or the
  single default), read from config.py's DECLARED defaults, not from the local `.env`.
"""

from __future__ import annotations

from pathlib import Path

from embrapa_dashboard.config import Settings
from embrapa_dashboard.serving import curation
from embrapa_dashboard.serving import sql as sqlbuild
from tests.test_filter_schema_columns import _JsLiteral

ROOT = Path(__file__).resolve().parents[1]
REGISTRY_JS = ROOT / "frontend" / "src" / "ui" / "sidraTables.js"

# config.py's declared defaults: `model_construct` reads no environment, so a checkout whose
# `.env` sets another table id still tests the code's own values.
DEFAULTS = Settings.model_construct()


def spa_sidra_tables() -> dict[str, list[dict]]:
    """`window.SIDRA_TABLES` of the SPA, as the browser builds it."""
    src = REGISTRY_JS.read_text("utf-8")
    start = src.index("{", src.index("window.SIDRA_TABLES = "))
    return _JsLiteral(src, start, REGISTRY_JS.name).value()


def _sidra_bancos() -> dict[str, list[str]]:
    """{source id: the banco's SIDRA table ids}, from the server's definitions."""
    valid = curation._tabelas_validas_por_banco(DEFAULTS)
    defaults = sqlbuild.tabela_padrao_por_banco(DEFAULTS)
    out: dict[str, list[str]] = {}
    for token, source in sqlbuild.BANCO_TO_SOURCE.items():
        if token in curation._BANCOS_MULTI_TABELA:
            out[source] = sorted(valid[token])
        elif str(defaults.get(token, "")).isdigit():
            out[source] = [defaults[token]]
    return out


def test_the_reader_finds_every_table() -> None:
    """Guard the guard: a reader that stopped early would compare an empty registry. Every
    table has an id, a name and a short name, and no banco lists an id twice."""
    registry = spa_sidra_tables()
    assert registry, "no banco read from sidraTables.js"
    for banco, tables in registry.items():
        assert tables, f"{banco}: no table"
        for table in tables:
            assert set(table) == {"value", "label", "short"}, f"{banco}: {table}"
            assert all(isinstance(v, str) and v for v in table.values()), f"{banco}: {table}"
        ids = [t["value"] for t in tables]
        assert len(ids) == len(set(ids)), f"{banco}: an id written twice in {ids}"


def test_the_server_definitions_cover_the_three_ibge_bancos() -> None:
    """Guard of the derivation: the server side is read, not assumed. Only the bancos and
    how many tables each has are pinned; the ids are config.py's to decide."""
    bancos = _sidra_bancos()
    assert sorted(bancos) == ["ibge_pam", "ibge_pevs", "ibge_ppm"]
    assert {banco: len(ids) for banco, ids in bancos.items()} == {
        "ibge_pevs": 2,
        "ibge_pam": 1,
        "ibge_ppm": 2,
    }


def test_the_registry_names_exactly_the_sidra_bancos() -> None:
    assert sorted(spa_sidra_tables()) == sorted(_sidra_bancos())


def test_a_banco_has_two_tables_exactly_when_the_writer_asks_for_one() -> None:
    multi = {sqlbuild.BANCO_TO_SOURCE[t] for t in curation._BANCOS_MULTI_TABELA}
    assert {banco for banco, tables in spa_sidra_tables().items() if len(tables) > 1} == multi


def test_each_banco_lists_exactly_its_configured_tables() -> None:
    registry = {
        banco: sorted(t["value"] for t in tables) for banco, tables in spa_sidra_tables().items()
    }
    assert registry == _sidra_bancos()
