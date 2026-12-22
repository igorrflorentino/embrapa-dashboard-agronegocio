"""Writes by code name ONE produto, and the orphan lifecycle carries the table end to end.

A produto is (banco, tabela, código) in every banco since v1.47.0, and the panel's readers
identify it by the trio since v1.108.65. Until v1.108.70 two paths still named it by the pair
(banco, code):

- the per-code writers (an industrialization level, a catalog update or tombstone, the
  agrupamento rename's re-stamp) took the table from the catalog by the pair, and a code with
  entries in both tables of PEVS (289/291) or PPM (3939/74) got whichever row BigQuery
  returned first: the read had no ORDER BY;
- orphan detection joined Gold by the pair, the lifecycle keyed its elements by it, and
  ``purge-orphan`` printed a DELETE by code that would take both halves.

No code has catalog entries in two tables today (measured on prod 2026-12-21, counting every
current entry, active or removed), so nothing here changes a published number. Each test
builds the case prod cannot show. The writers and the detectors run their real SQL in sqlite
(the ``_para_sqlite`` shim of ``test_cross_prices_same_rows.py``): nothing here reaches
BigQuery, and no test writes to ``research_inputs``.
"""

from __future__ import annotations

import ast
import itertools
import re
import sqlite3
from pathlib import Path
from types import SimpleNamespace

import pandas as pd
import pytest

flask = pytest.importorskip("flask")
pytest.importorskip("flask_caching")

from typer.testing import CliRunner  # noqa: E402

from embrapa_dashboard import cli, doctor  # noqa: E402
from embrapa_dashboard.config import Settings  # noqa: E402
from embrapa_dashboard.gcp import clients  # noqa: E402
from embrapa_dashboard.serving import (  # noqa: E402
    agrupamentos,
    attribute_engineering,
    catalog_lifecycle,
    curation,
    gateway,
)
from embrapa_dashboard.serving.cache import cache  # noqa: E402
from embrapa_dashboard.webapi import seam, seam_attribute_engineering, seam_curation  # noqa: E402
from tests.test_cross_prices_same_rows import _para_sqlite  # noqa: E402
from tests.test_webapi_routes import _client  # noqa: E402

_ROOT = Path(__file__).resolve().parents[1]

_DDL = """
create table produto_catalog_log (codigo_produto text, banco text, agrupamento text,
    descricao_produto text, ciclo_de_vida text, ingestao text, visibilidade text,
    agrupamento_id text, tabela text, active int, edited_by text, edited_at text,
    change_id text);
create table code_industrialization_log (source text, code text,
    industrialization_level text, note text, edited_by text, edited_at text,
    change_id text, tabela text);
create table catalog_lifecycle_log (element_kind text, banco text, code text, tabela text,
    status text, reason text, scheduled_purge_note text, edited_by text, edited_at text,
    change_id text);
create table gold_pevs_production (product_code text, tabela text);
create table gold_pam_production (product_code text, tabela text);
create table gold_ppm_production (product_code text, tabela text);
create table gold_comex_flows (ncm_code text, tabela text);
create table gold_comtrade_flows (cmd_code text, tabela text);
"""

# Fixture rows are stamped before anything the code under test writes: the fake client's
# `current_timestamp()` is in December, these are in January, and both are zero-padded ISO
# text, so latest-wins compares them as BigQuery compares timestamps.
_CLOCK = itertools.count(1)


def _when() -> str:
    return f"2026-01-01T00:00:00.{next(_CLOCK):06d}+00:00"


def _sqlite_text(sql: str, params) -> str:
    """The BigQuery SQL in sqlite's dialect: ``_para_sqlite``, plus the one construct it does
    not cover here (``ignore nulls``, which only shapes the orphan's agrupamento label)."""
    return re.sub(r"\s+ignore\s+nulls", "", _para_sqlite(sql, params), flags=re.I)


class _BqRow(SimpleNamespace):
    """A result row read as BigQuery's ``Row`` is: by attribute (``r.code``) or by key
    (``r["code"]``). The change_id read-backs use the second form."""

    def __getitem__(self, key):
        return getattr(self, key)


class _SqliteBigQuery:
    """A ``bigquery.Client`` stand-in over one sqlite connection. Every statement the code
    sends runs there, reads and DML alike, so a write is visible to the next read exactly as
    in BigQuery. ``current_timestamp()`` becomes a strictly increasing literal."""

    def __init__(self, con: sqlite3.Connection):
        self.con = con
        self.statements: list[str] = []
        self._tick = 0

    def query(self, sql, job_config=None):
        self._tick += 1
        sql = sql.replace("current_timestamp()", f"'2026-12-21T00:00:00.{self._tick:06d}+00:00'")
        text = _sqlite_text(sql, list(getattr(job_config, "query_parameters", None) or []))
        self.statements.append(text)
        cur = self.con.execute(text)
        if cur.description is None:
            self.con.commit()
            rows = []
        else:
            names = [d[0] for d in cur.description]
            rows = [_BqRow(**dict(zip(names, r, strict=True))) for r in cur.fetchall()]
        return SimpleNamespace(result=lambda: rows)


def _run_query_over(con: sqlite3.Connection):
    """``gateway.run_query`` over sqlite, with the timestamp columns as BigQuery returns them."""

    def run_query(sql, params, **_kw):
        df = pd.read_sql_query(_sqlite_text(sql, params), con)
        for col in ("removed_at", "flagged_at"):
            if col in df:
                df[col] = pd.to_datetime(df[col], utc=True)
        return df

    return run_query


def _settings() -> Settings:
    return Settings(
        _env_file=None, gcp_project_id="p", dev_author="pesquisa@embrapa.br", iap_audience=None
    )


@pytest.fixture
def warehouse(monkeypatch):
    """One sqlite database behind every reader and writer under test. The memoized readers
    run under a NullCache, so each call re-reads and a test sees its own writes."""
    con = sqlite3.connect(":memory:")
    con.executescript(_DDL)
    cfg = _settings()
    bq = _SqliteBigQuery(con)
    monkeypatch.setattr(gateway, "run_query", _run_query_over(con))
    for module in (gateway, curation, catalog_lifecycle, attribute_engineering, agrupamentos):
        monkeypatch.setattr(module, "get_settings", lambda: cfg, raising=False)
    for module in (curation, catalog_lifecycle, attribute_engineering):
        monkeypatch.setattr(module, "_bq_client", lambda *_a, **_k: bq)
    monkeypatch.setattr(curation, "ensure_produto_catalog_log_table", lambda *_a, **_k: None)
    monkeypatch.setattr(
        attribute_engineering, "ensure_code_industrialization_log_table", lambda *_a, **_k: None
    )
    monkeypatch.setattr(
        catalog_lifecycle, "ensure_catalog_lifecycle_log_table", lambda *_a, **_k: None
    )
    monkeypatch.setattr(catalog_lifecycle, "_backup_status", lambda _cfg: (True, "test snapshot"))
    # A new registration asks Gold whether the code has data yet: advisory, and not under test.
    monkeypatch.setattr(gateway, "fetch_source_code_stats", lambda *_a, **_k: None)
    app = flask.Flask(__name__)
    cache.init_app(app, config={"CACHE_TYPE": "NullCache"})
    with app.app_context():
        yield SimpleNamespace(con=con, bq=bq, cfg=cfg)
    con.close()


def _catalog(con, *rows):
    """Catalog log rows: (code, banco, tabela, agrupamento_id, note, active). The table is
    in the log's form: None for a single-table banco."""
    for code, banco, tabela, grupo, nota, active in rows:
        con.execute(
            "insert into produto_catalog_log values (?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (
                code,
                banco,
                grupo.capitalize(),
                nota,
                None,
                curation.INGESTAO_ATIVA,
                curation.VISIBILIDADE_VISIVEL,
                grupo,
                tabela,
                int(active),
                "fixture",
                _when(),
                f"fixture-{next(_CLOCK)}",
            ),
        )
    con.commit()


def _lifecycle(con, *rows):
    """Lifecycle log rows: (banco, code, tabela, status), the table in the log's form."""
    for banco, code, tabela, status in rows:
        con.execute(
            "insert into catalog_lifecycle_log values (?,?,?,?,?,?,?,?,?,?)",
            (
                "commodity",
                banco,
                code,
                tabela,
                status,
                "fixture",
                None,
                "fixture",
                _when(),
                f"fixture-{next(_CLOCK)}",
            ),
        )
    con.commit()


def _gold(con, table, *rows):
    """Gold rows: (code, tabela). Every Gold table carries the table id, single-table ones
    included (``ncm``, ``hs``, ``5457``)."""
    con.executemany(f"insert into {table} values (?, ?)", rows)
    con.commit()


def _latest(con, table, key, cols):
    return con.execute(
        f"""
        select {key}, {cols} from (
          select *, row_number() over (
            partition by {key} order by edited_at desc, change_id desc) as _rn
          from {table}
        ) where _rn = 1
        """
    ).fetchall()


def _catalog_now(con) -> dict:
    """{(code, banco, tabela): (active, agrupamento, note)}: the latest row per produto."""
    rows = _latest(
        con,
        "produto_catalog_log",
        "codigo_produto, banco, tabela",
        "active, agrupamento, descricao_produto",
    )
    return {(c, b, t): (bool(a), g, n) for c, b, t, a, g, n in rows}


def _levels(con) -> dict:
    """{(source, code, tabela): level}: the latest level per produto."""
    rows = _latest(
        con, "code_industrialization_log", "source, code, tabela", "industrialization_level"
    )
    return {(s, c, t): lvl for s, c, t, lvl in rows}


def _lifecycle_now(con) -> dict:
    """{(banco, code, tabela): status}: the latest event per element."""
    rows = _latest(con, "catalog_lifecycle_log", "element_kind, banco, code, tabela", "status")
    return {(b, c, t): st for _k, b, c, t, st in rows}


# One code in BOTH tables of the PEVS: extração (289) and silvicultura (291), two produtos.
_BOTH_HALVES = (
    ("4403", "pevs", "289", "madeira", "nativa", True),
    ("4403", "pevs", "291", "madeira", "plantada", True),
)


# ── 1. Writes by code ────────────────────────────────────────────────────────────────────


def test_a_level_for_a_code_in_both_tables_names_its_half_or_is_refused(warehouse):
    _catalog(warehouse.con, *_BOTH_HALVES, ("3404", "pevs", "289", "castanha", None, True))
    gravar = attribute_engineering.record_code_industrialization
    kw = {"settings": warehouse.cfg, "client": warehouse.bq, "invalidate_cache": False}

    with pytest.raises(ValueError) as erro:
        gravar("ibge_pevs", "4403", "commodity_pura", {}, **kw)
    # The researcher reads this: routes turn a ValueError into a 400, verbatim.
    assert "mais de uma tabela do banco 'pevs' (289 e 291)" in str(erro.value)
    assert "Informe a tabela" in str(erro.value)
    assert _levels(warehouse.con) == {}

    # Named, the level lands on that half; a code with ONE entry still takes it from the
    # catalog, as before.
    gravar("ibge_pevs", "4403", "manufaturado_industrial", {}, tabela="291", **kw)
    gravar("ibge_pevs", "3404", "commodity_pura", {}, **kw)
    assert _levels(warehouse.con) == {
        ("ibge_pevs", "4403", "291"): "manufaturado_industrial",
        ("ibge_pevs", "3404", "289"): "commodity_pura",
    }


def test_a_level_never_lands_on_a_table_of_another_banco(warehouse):
    _catalog(warehouse.con, *_BOTH_HALVES)
    with pytest.raises(ValueError, match="inválida para o banco 'pevs'"):
        attribute_engineering.record_code_industrialization(
            "ibge_pevs",
            "4403",
            "commodity_pura",
            {},
            tabela="3939",
            settings=warehouse.cfg,
            client=warehouse.bq,
            invalidate_cache=False,
        )
    assert _levels(warehouse.con) == {}


def test_a_single_table_banco_places_a_level_without_reading_the_catalog(warehouse):
    _catalog(warehouse.con, ("4407", "comex", None, "madeira", None, True))
    kw = {"settings": warehouse.cfg, "client": warehouse.bq, "invalidate_cache": False}
    attribute_engineering.record_code_industrialization(
        "mdic_comex", "4407", "commodity_pura", {}, **kw
    )
    # Its log stores NULL for every entry: there is no table to look up.
    assert not [s for s in warehouse.bq.statements if "produto_catalog_log" in s]
    # The table the screens send back for COMEX is its default, stored as NULL too.
    attribute_engineering.record_code_industrialization(
        "mdic_comex", "08012200", "manufaturado_industrial", {}, tabela="ncm", **kw
    )
    assert _levels(warehouse.con) == {
        ("mdic_comex", "4407", None): "commodity_pura",
        ("mdic_comex", "08012200", None): "manufaturado_industrial",
    }
    assert not [s for s in warehouse.bq.statements if "produto_catalog_log" in s]


def test_a_tombstone_lands_on_the_half_it_names(warehouse):
    _catalog(warehouse.con, *_BOTH_HALVES)
    curation.remove_produto_catalog(
        "4403",
        "pevs",
        {},
        tabela="291",
        settings=warehouse.cfg,
        client=warehouse.bq,
        invalidate_cache=False,
    )
    agora = _catalog_now(warehouse.con)
    assert agora[("4403", "pevs", "289")][0] is True
    assert agora[("4403", "pevs", "291")][0] is False


def test_a_tombstone_by_code_alone_is_refused_when_the_code_has_two_entries(warehouse):
    _catalog(warehouse.con, *_BOTH_HALVES)
    with pytest.raises(ValueError, match="mais de uma tabela"):
        curation.remove_produto_catalog(
            "4403",
            "pevs",
            {},
            settings=warehouse.cfg,
            client=warehouse.bq,
            invalidate_cache=False,
        )
    assert all(active for active, _g, _n in _catalog_now(warehouse.con).values())


def test_a_catalog_update_names_its_half_or_is_refused(warehouse):
    _catalog(warehouse.con, *_BOTH_HALVES)
    kw = {"settings": warehouse.cfg, "client": warehouse.bq, "invalidate_cache": False}
    with pytest.raises(ValueError, match="mais de uma tabela"):
        curation.record_produto_catalog(
            "4403", "pevs", {}, agrupamento="Madeira", agrupamento_id="madeira", **kw
        )
    assert len(warehouse.con.execute("select * from produto_catalog_log").fetchall()) == 2

    # Named, the update keeps THIS half's note: read by the pair, it took the first row's.
    curation.record_produto_catalog(
        "4403",
        "pevs",
        {},
        tabela="291",
        agrupamento="Madeira de lei",
        agrupamento_id="madeira",
        **kw,
    )
    agora = _catalog_now(warehouse.con)
    assert agora[("4403", "pevs", "291")] == (True, "Madeira de lei", "plantada")
    assert agora[("4403", "pevs", "289")] == (True, "Madeira", "nativa")


def test_renaming_an_agrupamento_re_stamps_each_half_of_a_shared_code(warehouse):
    _catalog(warehouse.con, *_BOTH_HALVES)
    agrupamentos._restamp_members(warehouse.bq, warehouse.cfg, {}, "madeira", "Madeira Nova")
    agora = _catalog_now(warehouse.con)
    assert agora[("4403", "pevs", "289")] == (True, "Madeira Nova", "nativa")
    assert agora[("4403", "pevs", "291")] == (True, "Madeira Nova", "plantada")


def test_the_worklist_row_carries_the_table_the_editor_sends_back(monkeypatch):
    entradas = [
        {
            "codigo_produto": "4403",
            "banco": "pevs",
            "tabela": t,
            "agrupamento_id": "madeira",
            "agrupamento": "Madeira",
            "descricao_fonte": "Madeira em tora",
        }
        for t in ("289", "291")
    ]
    monkeypatch.setattr(seam_curation, "catalog_worklist", lambda: {"entries": entradas})
    monkeypatch.setattr(
        seam_attribute_engineering,
        "_current_code_levels",
        lambda: {("ibge_pevs", "291", "4403"): "commodity_pura"},
    )
    rows = seam_attribute_engineering.curation_worklist()["rows"]
    assert sorted((r["tabela"], r["level"]) for r in rows) == [
        ("289", None),
        ("291", "commodity_pura"),
    ]


def test_the_code_level_route_names_the_half_or_answers_400(warehouse, monkeypatch):
    client = _client(monkeypatch, dev_author="pesquisa@embrapa.br")
    _catalog(warehouse.con, *_BOTH_HALVES)
    corpo = {"source": "ibge_pevs", "code": "4403", "level": "commodity_pura"}

    resp = client.post("/api/attributes/code-level", json=corpo)
    assert resp.status_code == 400
    assert "mais de uma tabela" in resp.get_json()["error"]

    # The editor sends the row's table; a numeric one is coerced like the other fields.
    resp = client.post("/api/attributes/code-level", json={**corpo, "tabela": 291})
    assert resp.status_code == 200, resp.get_json()
    assert _levels(warehouse.con) == {("ibge_pevs", "4403", "291"): "commodity_pura"}


def test_a_level_write_returns_the_table_it_landed_on(warehouse, monkeypatch):
    """The response names the table, as the log stores it, on all three paths. Most useful
    when the caller left the table out and the catalog chose it: without it in the answer, a
    caller could not tell which half it wrote."""
    _catalog(
        warehouse.con,
        *_BOTH_HALVES,
        ("3404", "pevs", "289", "castanha", None, True),
        ("4407", "comex", None, "madeira", None, True),
    )
    write = attribute_engineering.record_code_industrialization
    kw = {"settings": warehouse.cfg, "client": warehouse.bq, "invalidate_cache": False}

    named = write("ibge_pevs", "4403", "commodity_pura", {}, tabela="291", **kw)
    assert (named["tabela"], named["deduped"]) == ("291", False)
    # Omitted on a code with ONE entry: the catalog chose the table, and the answer says which.
    assert write("ibge_pevs", "3404", "commodity_pura", {}, **kw)["tabela"] == "289"
    # A single-table banco stores NULL, its default included, and answers what it stored.
    assert write("mdic_comex", "4407", "commodity_pura", {}, tabela="ncm", **kw)["tabela"] is None

    # The replay fallback (the stored row vanished between the two reads) answers it too.
    monkeypatch.setattr(attribute_engineering, "_code_row_for_change_id", lambda *_a: None)
    replay = write(
        "ibge_pevs", "4403", "commodity_pura", {}, tabela="291", change_id=named["change_id"], **kw
    )
    assert (replay["tabela"], replay["deduped"]) == ("291", True)


def test_a_retried_level_write_on_a_half_echoes_the_stored_row(warehouse, monkeypatch):
    """A retry carries the same change_id, and the writer must echo the row it stored. The
    replay guard compares (source, code, tabela) with that row, and the read-back did not
    select the table: on PEVS and PPM, whose table is never None, every retry was a 409."""
    client = _client(monkeypatch, dev_author="pesquisa@embrapa.br")
    _catalog(warehouse.con, *_BOTH_HALVES)
    body = {
        "source": "ibge_pevs",
        "code": "4403",
        "tabela": "291",
        "level": "commodity_pura",
        "change_id": "chg-metade-291",
    }

    first = client.post("/api/attributes/code-level", json=body)
    replay = client.post("/api/attributes/code-level", json=body)
    # The statuses first: what the retry answered is the defect, whatever the body says.
    assert (first.status_code, replay.status_code) == (200, 200), replay.get_json()
    assert (first.get_json()["tabela"], first.get_json()["deduped"]) == ("291", False)
    assert (replay.get_json()["tabela"], replay.get_json()["deduped"]) == ("291", True)

    # The same change_id naming the OTHER half is another produto: that one is a conflict.
    other_half = client.post("/api/attributes/code-level", json={**body, "tabela": "289"})
    assert other_half.status_code == 409
    assert warehouse.con.execute("select count(*) from code_industrialization_log").fetchone() == (
        1,
    )


def _stats(by_banco):
    """``gateway.fetch_source_code_stats`` as the reader answers: one row per (code, tabela),
    the table in Gold's form (``ncm`` on COMEX), which every Gold row carries."""

    def read(banco):
        rows = [{"code": c, "tabela": t, "n_rows": 1} for c, t in by_banco.get(banco, ())]
        return pd.DataFrame(rows, columns=["code", "tabela", "n_rows"])

    return read


def _pending_lines(caplog) -> list[str]:
    return [r.getMessage() for r in caplog.records if "has no Gold data yet" in r.getMessage()]


def test_a_new_half_is_pending_when_only_the_other_half_has_gold_rows(
    warehouse, monkeypatch, caplog
):
    """Registering silvicultura's half of a code whose Gold rows are all extração's is a
    produto with no data yet. Compared by the code alone, it read as ingested and the
    pending-ingestion line never came."""
    monkeypatch.setattr(
        gateway, "fetch_source_code_stats", _stats({"pevs": [("4403", "289"), ("3404", "289")]})
    )
    caplog.set_level("INFO", logger=curation.logger.name)
    _catalog(warehouse.con, ("4403", "pevs", "289", "madeira", None, True))
    kw = {"settings": warehouse.cfg, "client": warehouse.bq, "invalidate_cache": False}

    curation.record_produto_catalog(
        "4403", "pevs", {}, tabela="291", agrupamento="Madeira", agrupamento_id="madeira", **kw
    )
    curation.record_produto_catalog(
        "3404", "pevs", {}, tabela="289", agrupamento="Castanha", agrupamento_id="castanha", **kw
    )
    assert _pending_lines(caplog) == [
        "Catalog: pevs:4403 (table 291) has no Gold data yet — registering as pendente de "
        "ingestão (the next ingestion run will attempt to fetch it)."
    ]


def test_a_single_table_banco_is_checked_under_its_default_table(warehouse, monkeypatch, caplog):
    """A single-table banco writes NULL to the log and ``ncm`` sits on every Gold row: the
    check fills the default the way the readers do, so an ingested code is not pending."""
    monkeypatch.setattr(gateway, "fetch_source_code_stats", _stats({"comex": [("4407", "ncm")]}))
    caplog.set_level("INFO", logger=curation.logger.name)
    kw = {"settings": warehouse.cfg, "client": warehouse.bq, "invalidate_cache": False}

    for code in ("4407", "9999"):
        curation.record_produto_catalog(
            code, "comex", {}, agrupamento="Madeira", agrupamento_id="madeira", **kw
        )
    pending = _pending_lines(caplog)
    assert len(pending) == 1 and "comex:9999" in pending[0]


def test_a_two_table_banco_without_a_table_logs_no_pending_line(warehouse, monkeypatch, caplog):
    """A new PEVS entry with no table names no produto: the check has nothing to look for and
    logs nothing, and the gate right after it refuses the write. A pending line there would
    announce the ingestion of a produto that is never registered."""
    monkeypatch.setattr(gateway, "fetch_source_code_stats", _stats({"pevs": [("4403", "289")]}))
    caplog.set_level("INFO", logger=curation.logger.name)
    kw = {"settings": warehouse.cfg, "client": warehouse.bq, "invalidate_cache": False}

    with pytest.raises(ValueError, match="tabela é obrigatória"):
        curation.record_produto_catalog(
            "5555", "pevs", {}, agrupamento="Madeira", agrupamento_id="madeira", **kw
        )
    assert _pending_lines(caplog) == []


def test_the_catalog_remove_route_lands_on_the_half_the_screen_names(warehouse, monkeypatch):
    client = _client(monkeypatch, dev_author="pesquisa@embrapa.br")
    monkeypatch.setattr(seam, "catalog_editor_emails", lambda resource=None: set())
    _catalog(warehouse.con, *_BOTH_HALVES)
    corpo = {"codigo_produto": "4403", "banco": "pevs"}

    resp = client.post("/api/catalog/entry/remove", json=corpo)
    assert resp.status_code == 400
    assert "mais de uma tabela" in resp.get_json()["error"]

    resp = client.post("/api/catalog/entry/remove", json={**corpo, "tabela": 291})
    assert resp.status_code == 200, resp.get_json()
    agora = _catalog_now(warehouse.con)
    assert agora[("4403", "pevs", "289")][0] is True
    assert agora[("4403", "pevs", "291")][0] is False


# ── 2. The orphan lifecycle ──────────────────────────────────────────────────────────────


def test_removing_one_half_is_no_orphan_while_only_the_other_half_has_gold_rows(warehouse):
    _catalog(
        warehouse.con,
        ("4403", "pevs", "289", "madeira", None, True),
        ("4403", "pevs", "291", "madeira", None, False),
    )
    _gold(warehouse.con, "gold_pevs_production", ("4403", "289"))
    assert gateway.fetch_orphan_produtos().empty


def test_an_orphan_is_the_half_whose_own_gold_rows_remain(warehouse):
    _catalog(
        warehouse.con,
        ("4403", "pevs", "289", "madeira", None, True),
        ("4403", "pevs", "291", "madeira", None, False),
        ("4407", "comex", None, "madeira", None, False),
    )
    _gold(warehouse.con, "gold_pevs_production", ("4403", "289"), ("4403", "291"))
    _gold(warehouse.con, "gold_comex_flows", ("4407", "ncm"))
    orfaos = gateway.fetch_orphan_produtos()
    # A single-table banco's NULL comes back as its default, the value its Gold rows carry.
    assert sorted(zip(orfaos.banco, orfaos.codigo_produto, orfaos.tabela, strict=True)) == [
        ("comex", "4407", "ncm"),
        ("pevs", "4403", "291"),
    ]


def test_each_orphan_half_is_marked_on_its_own_key(warehouse, monkeypatch):
    removido = pd.Timestamp("2026-12-01T10:00:00Z")
    orfaos = pd.DataFrame(
        [
            {
                "codigo_produto": "4403",
                "banco": "pevs",
                "tabela": t,
                "agrupamento": "Madeira",
                "removed_at": removido,
            }
            for t in ("289", "291")
        ]
        + [
            {
                "codigo_produto": "140110",
                "banco": "comtrade",
                "tabela": "hs",
                "agrupamento": None,
                "removed_at": removido,
            }
        ]
    )
    monkeypatch.setattr(gateway, "fetch_orphan_produtos", lambda: orfaos)
    marcar = catalog_lifecycle.auto_mark_orphans
    out = marcar(settings=warehouse.cfg, client=warehouse.bq)
    assert out == {"detected": 3, "newly_marked": 3, "already_marked": 0}

    gen = removido.isoformat()
    eventos = warehouse.con.execute(
        "select banco, code, tabela, status, change_id from catalog_lifecycle_log "
        "order by change_id"
    ).fetchall()
    assert eventos == [
        # A single-table banco keeps the change_id it always had (prod's one event is one).
        (
            "comtrade",
            "140110",
            None,
            "descontinuado",
            f"descontinuado:commodity:comtrade:140110:{gen}",
        ),
        ("pevs", "4403", "289", "descontinuado", f"descontinuado:commodity:pevs:289:4403:{gen}"),
        ("pevs", "4403", "291", "descontinuado", f"descontinuado:commodity:pevs:291:4403:{gen}"),
    ]
    # A re-run marks nothing: each element's event covers its own removal.
    assert marcar(settings=warehouse.cfg, client=warehouse.bq)["newly_marked"] == 0


def test_the_purge_plan_deletes_only_the_half_that_was_marked(warehouse):
    _lifecycle(warehouse.con, ("pevs", "4403", "291", "descontinuado"))
    plano = catalog_lifecycle.purge_plan("pevs", "4403", settings=warehouse.cfg)
    assert plano["tabela"] == "291"
    deletes = [s for s in plano["statements"] if s.startswith("DELETE")]
    assert len(deletes) == 1
    assert deletes[0].endswith("WHERE product_code = '4403' AND tabela = '291';")
    # The plan says so to whoever runs it.
    assert any(s.startswith("-- only table 291 of pevs") for s in plano["statements"])
    nomeado = catalog_lifecycle.purge_plan("pevs", "4403", tabela="291", settings=warehouse.cfg)
    assert nomeado["statements"] == plano["statements"]


def test_the_purge_plan_will_not_guess_between_two_marked_halves(warehouse):
    _lifecycle(
        warehouse.con,
        ("pevs", "4403", "289", "descontinuado"),
        ("pevs", "4403", "291", "descontinuado"),
    )
    with pytest.raises(ValueError, match=r"more than one table .*--tabela"):
        catalog_lifecycle.purge_plan("pevs", "4403", settings=warehouse.cfg)
    plano = catalog_lifecycle.purge_plan("pevs", "4403", tabela="289", settings=warehouse.cfg)
    deletes = [s for s in plano["statements"] if s.startswith("DELETE")]
    assert [d.rsplit("WHERE ", 1)[1] for d in deletes] == [
        "product_code = '4403' AND tabela = '289';"
    ]


def test_an_element_marked_with_no_table_on_a_two_table_banco_is_not_planned(warehouse):
    """Kept on purpose (decided in v1.108.78): an element marked before the table was part of
    the key names no half, and either guess would invent data. By code alone the DELETE would
    take both halves' rows, so the plan refuses, and naming a half does not unlock it: the
    marked element is the one without a table."""
    _lifecycle(warehouse.con, ("pevs", "4403", None, "descontinuado"))
    with pytest.raises(ValueError, match="DELETE by code alone would take both tables' rows"):
        catalog_lifecycle.purge_plan("pevs", "4403", settings=warehouse.cfg)
    with pytest.raises(ValueError, match="not marked Descontinuado"):
        catalog_lifecycle.purge_plan("pevs", "4403", tabela="291", settings=warehouse.cfg)


def test_a_single_table_purge_plan_is_a_delete_by_code(warehouse):
    _lifecycle(warehouse.con, ("comex", "4407", None, "descontinuado"))
    plano = catalog_lifecycle.purge_plan("comex", "4407", settings=warehouse.cfg)
    # Only the DELETE: its Gold table holds one table, so there is no other half to warn of.
    assert len(plano["statements"]) == 1
    assert plano["statements"][0].endswith("WHERE ncm_code = '4407';")
    assert plano["tabela"] == "ncm"
    with pytest.raises(ValueError, match="single table"):
        catalog_lifecycle.purge_plan("comex", "4407", tabela="289", settings=warehouse.cfg)


def test_the_purge_plan_asks_whether_THIS_half_came_back_to_the_catalog(warehouse):
    _lifecycle(warehouse.con, ("pevs", "4403", "291", "descontinuado"))
    # The other half in use does not block: the DELETE leaves its rows alone.
    _catalog(warehouse.con, ("4403", "pevs", "289", "madeira", None, True))
    assert catalog_lifecycle.purge_plan("pevs", "4403", settings=warehouse.cfg)["tabela"] == "291"
    # This half back in the catalog does.
    _catalog(warehouse.con, ("4403", "pevs", "291", "madeira", None, True))
    with pytest.raises(ValueError, match="re-added"):
        catalog_lifecycle.purge_plan("pevs", "4403", settings=warehouse.cfg)


def test_the_purge_is_recorded_on_the_half_it_names(warehouse):
    _lifecycle(
        warehouse.con,
        ("pevs", "4403", "289", "descontinuado"),
        ("pevs", "4403", "291", "descontinuado"),
    )
    kw = {"edited_by": "operador", "settings": warehouse.cfg, "client": warehouse.bq}
    with pytest.raises(ValueError, match="--tabela"):
        catalog_lifecycle.mark_purged("pevs", "4403", **kw)
    out = catalog_lifecycle.mark_purged("pevs", "4403", tabela="291", **kw)
    assert out == {
        "banco": "pevs",
        "code": "4403",
        "tabela": "291",
        "status": "purged",
        "deduped": False,
    }
    assert _lifecycle_now(warehouse.con) == {
        ("pevs", "4403", "289"): "descontinuado",
        ("pevs", "4403", "291"): "purged",
    }
    (cid,) = warehouse.con.execute(
        "select change_id from catalog_lifecycle_log where status = 'purged'"
    ).fetchone()
    assert cid.startswith("purged:commodity:pevs:291:4403:")


def test_purge_orphan_takes_the_table_and_its_record_hint_repeats_it(warehouse, monkeypatch):
    monkeypatch.setattr(cli, "_with_webapp_context", lambda fn: fn())
    _lifecycle(
        warehouse.con,
        ("pevs", "4403", "289", "descontinuado"),
        ("pevs", "4403", "291", "descontinuado"),
    )
    runner = CliRunner()
    ambiguo = runner.invoke(cli.app, ["purge-orphan", "--banco", "pevs", "--code", "4403"])
    assert ambiguo.exit_code == 1, ambiguo.output
    assert "--tabela" in " ".join(ambiguo.output.split())

    res = runner.invoke(
        cli.app, ["purge-orphan", "--banco", "pevs", "--code", "4403", "--tabela", "291"]
    )
    assert res.exit_code == 0, res.output
    texto = " ".join(res.output.split())  # rich wraps long lines
    assert "pevs:4403 (table 291 only, exact code)" in texto
    assert "WHERE product_code = '4403' AND tabela = '291';" in texto
    assert "--code 4403 --tabela 291 --mark-purged" in texto
    # The tool prints; it never runs a DELETE.
    assert not [s for s in warehouse.bq.statements if s.lstrip().upper().startswith("DELETE")]


def test_each_orphan_half_shows_its_own_table_and_status(warehouse):
    _catalog(
        warehouse.con,
        ("4403", "pevs", "289", "madeira", None, False),
        ("4403", "pevs", "291", "madeira", None, False),
    )
    _gold(warehouse.con, "gold_pevs_production", ("4403", "289"), ("4403", "291"))
    _lifecycle(
        warehouse.con,
        ("pevs", "4403", "289", "descontinuado"),
        ("pevs", "4403", "291", "purged"),
    )
    rows = seam_curation.orphan_worklist()["orphans"]
    assert sorted((r["tabela"], r["status"]) for r in rows) == [
        ("289", "descontinuado"),
        ("291", "purged"),
    ]


def test_doctor_counts_an_orphan_only_on_its_own_tables_rows(warehouse, monkeypatch):
    monkeypatch.setattr(clients, "resolve_bq_client", lambda *_a, **_k: warehouse.bq)
    _catalog(
        warehouse.con,
        ("4403", "pevs", "289", "madeira", None, True),
        ("4403", "pevs", "291", "madeira", None, False),
    )
    _gold(warehouse.con, "gold_pevs_production", ("4403", "289"))
    assert doctor._check_orphan_lifecycle(warehouse.cfg).detail == (
        "no orphans (no removal left Gold data behind)"
    )
    _gold(warehouse.con, "gold_pevs_production", ("4403", "291"))
    assert doctor._check_orphan_lifecycle(warehouse.cfg).detail.startswith(
        "1 orphan(s) with Gold data, 0 marked"
    )


def test_doctor_arrival_names_the_half_the_pipeline_is_not_fetching(warehouse, monkeypatch):
    monkeypatch.setattr(clients, "resolve_bq_client", lambda *_a, **_k: warehouse.bq)
    _catalog(
        warehouse.con,
        *_BOTH_HALVES,
        ("4407", "comex", None, "madeira", None, True),
    )
    _gold(warehouse.con, "gold_pevs_production", ("4403", "289"))
    _gold(warehouse.con, "gold_comex_flows", ("4407", "ncm"))
    detalhe = doctor._check_catalog_data_arrival(warehouse.cfg).detail
    assert "pevs: 4403/291" in detalhe
    assert "comex" not in detalhe


# ── 3. The sweep ─────────────────────────────────────────────────────────────────────────

_PAIR_FILTER = re.compile(
    r"codigo_produto\s*=\s*@\w+\s+and\s+banco\s*=\s*@\w+"
    r"|banco\s*=\s*@\w+\s+and\s+codigo_produto\s*=\s*@\w+",
    re.I,
)
_SWEPT = [
    "src/embrapa_dashboard/serving/curation.py",
    "src/embrapa_dashboard/serving/catalog_lifecycle.py",
    "src/embrapa_dashboard/serving/gateway.py",
    "src/embrapa_dashboard/serving/agrupamentos.py",
    "src/embrapa_dashboard/serving/attribute_engineering.py",
    "src/embrapa_dashboard/doctor.py",
    "src/embrapa_dashboard/webapi/seam_curation.py",
]


def _pair_filters(path: Path) -> set[str]:
    """The functions holding a SQL fragment that filters the catalog by the pair (code,
    banco) with no table in the same fragment."""
    tree = ast.parse(path.read_text(encoding="utf-8"))
    funcs = [n for n in ast.walk(tree) if isinstance(n, ast.FunctionDef | ast.AsyncFunctionDef)]
    found = set()
    for node in ast.walk(tree):
        if not (isinstance(node, ast.Constant) and isinstance(node.value, str)):
            continue
        if not _PAIR_FILTER.search(node.value) or "tabela" in node.value:
            continue
        inside = [f for f in funcs if f.lineno <= node.lineno <= (f.end_lineno or f.lineno)]
        found.add(max(inside, key=lambda f: f.lineno).name if inside else "<module>")
    return found


def test_no_catalog_read_names_a_produto_by_code_and_banco_alone():
    """The pair filter survives in ONE read on purpose: ``_current_tabela`` asks which tables
    a code has, to resolve a write that named none and to refuse a code with two. Every other
    read of one produto filters by the whole key (``curation._UM_PRODUTO``); a new one by the
    pair would answer for either half."""
    achados = {(rel, nome) for rel in _SWEPT for nome in _pair_filters(_ROOT / rel)}
    assert achados == {("src/embrapa_dashboard/serving/curation.py", "_current_tabela")}
