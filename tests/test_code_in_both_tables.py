"""One code naming a produto in BOTH tables of the PEVS: the panel's readers keep the halves apart.

A produto is (banco, tabela, código) in every banco since v1.47.0, and the PEVS joins two
SIDRA tables under one source: the extração vegetal (289) and the silvicultura (291). No code
repeats between them today (measured on prod 2026-12-18, for v1.108.62), so nothing here
changes a published number. Until v1.108.65 the panel's cross-source readers identified a
produto by the pair (source, code), and the day a code repeated they would have merged the
halves in silence:

- the catalog read the agrupamento bridge without its table, hid a produto by the pair, and
  listed a code registered in both tables twice;
- the export coefficient read every code in both tables of its survey;
- the farm-gate price read the PEVS codes with no table, summing both;
- the family index joined the bridge to the Gold tables by the pair;
- the industrialization levels were keyed by (source, code), so the row read last decided
  the level of both halves, and the reverse index kept one agrupamento per code.

Until v1.108.69 the per-banco product readers (the picker's list, and what a UF or a município
produces) grouped by the code and lifted the table with ``any_value``, and the family index
read the bridge without the visibility gate.

Each test builds the case prod cannot show: the same code in both tables, registered or
classified differently. The readers run on fakes, or on their real SQL in sqlite (the
``_para_sqlite`` shim of ``test_cross_prices_same_rows.py``); nothing here reaches BigQuery.
The catalogs are written with the registry key as a literal, so the same tests run against
the code before v1.108.65 for the counter-proof.
"""

from __future__ import annotations

import sqlite3
from pathlib import Path

import pandas as pd
import pytest
import yaml

flask = pytest.importorskip("flask")
pytest.importorskip("flask_caching")

from embrapa_dashboard.config import Settings  # noqa: E402
from embrapa_dashboard.serving import gateway  # noqa: E402
from embrapa_dashboard.serving import sql as sqlbuild  # noqa: E402
from embrapa_dashboard.serving.cache import cache  # noqa: E402
from embrapa_dashboard.webapi import (  # noqa: E402
    seam,
    seam_attribute_engineering,
    seam_base,
    seam_cross,
    seam_curation,
    serializers,
)
from tests.test_cross_prices_same_rows import _para_sqlite  # noqa: E402
from tests.test_unit_pick_counts_gold_rows import _to_sqlite  # noqa: E402
from tests.test_webapi_seam import _gold_exportacao, _gold_producao  # noqa: E402

# The catalog's per-code table registry, written as a literal so these catalogs also run
# against the code that predates it; `test_the_registry_key_is_the_one_these_catalogs_write`
# keeps the two from drifting apart.
_TABLES_KEY = "_tabelas"

_ROOT = Path(__file__).resolve().parents[1]


def _settings():
    return Settings(_env_file=None, gcp_project_id="p")


@pytest.fixture
def app_cache():
    """A Flask app with an empty SimpleCache: the catalog and the indices are memoized."""
    app = flask.Flask(__name__)
    cache.init_app(app, config={"CACHE_TYPE": "SimpleCache", "CACHE_DEFAULT_TIMEOUT": 300})
    with app.app_context():
        cache.clear()
        yield


@pytest.fixture
def warehouse(monkeypatch, app_cache):
    """An empty sqlite warehouse behind ``gateway.run_query``: each test creates its tables."""
    con = sqlite3.connect(":memory:")

    def run_query(sql, params, **_kw):
        return pd.read_sql_query(_para_sqlite(sql, params), con)

    monkeypatch.setattr(gateway, "run_query", run_query)
    for module in (gateway, seam_base, seam_cross):
        monkeypatch.setattr(module, "get_settings", _settings, raising=False)
    yield con
    con.close()


def _bridge(con, rows, hidden=()):
    """The agrupamento bridge and the visibility view, with the given rows."""
    con.executescript(
        """
        create table gold_produto_agrupamento (agrupamento_id text, agrupamento_nome text,
            source text, code text, tabela text);
        create table dim_produto_visibility (source text, code text, tabela text);
        """
    )
    con.executemany("insert into gold_produto_agrupamento values (?, ?, ?, ?, ?)", rows)
    con.executemany("insert into dim_produto_visibility values (?, ?, ?)", hidden)


# Code 3433 is registered in the extração for one agrupamento and in the silvicultura for
# another; code 3434 is registered in BOTH tables for the same agrupamento. Neither happens in
# prod today; both are what the trio allows. 3404 is an ordinary extração code.
_BRIDGE = [
    ("castanha", "Castanha-do-pará", "pevs", "3404", "289"),
    ("carvao_nativo", "Carvão nativo", "pevs", "3433", "289"),
    ("carvao_plantado", "Carvão plantado", "pevs", "3433", "291"),
    ("lenha", "Lenha", "pevs", "3434", "289"),
    ("lenha", "Lenha", "pevs", "3434", "291"),
    ("soja", "Soja", "pam", "40124", "5457"),
    ("soja", "Soja", "comex", "12010010", "ncm"),
]
_BRIDGE_COLUMNS = ("agrupamento_id", "agrupamento_nome", "source", "code", "tabela")


def test_the_registry_key_is_the_one_these_catalogs_write():
    assert seam_base._TABELAS == _TABLES_KEY


# ── the catalog: the bridge read with its table, the gate on the trio ────────────


def test_a_code_registered_in_both_tables_is_listed_once(warehouse):
    """Two bridge rows, one per table, are one code of the agrupamento: listed twice, every
    reader given the list would read it twice."""
    _bridge(warehouse, _BRIDGE)
    entry = seam_base.produto_catalog()["lenha"]
    assert entry["pevs"] == ["3434"]
    assert seam_base._code_tables("lenha", "pevs") == (("3434", "289"), ("3434", "291"))
    # Each agrupamento of the shared code 3433 carries only its own table.
    assert seam_base._code_tables("carvao_nativo", "pevs") == (("3433", "289"),)
    assert seam_base._code_tables("carvao_plantado", "pevs") == (("3433", "291"),)


def test_hiding_one_half_keeps_the_other_half_in_the_catalog(warehouse):
    """A researcher hides the extração half of 3433 (a gate row WITH its table): the
    silvicultura half and its agrupamento stay. The pair gate hid both."""
    _bridge(warehouse, _BRIDGE, hidden=[("pevs", "3433", "289")])
    catalog = seam_base.produto_catalog()
    assert "carvao_nativo" not in catalog  # its only produto is hidden
    assert catalog["carvao_plantado"]["pevs"] == ["3433"]
    # Other codes, in the same table too, are untouched: the gate compares the bridge row's
    # code and table (``x.code``, and the unqualified ``tabela`` that only the bridge exposes).
    assert catalog["castanha"]["pevs"] == ["3404"]
    assert seam_base._code_tables("lenha", "pevs") == (("3434", "289"), ("3434", "291"))
    assert catalog["soja"]["comex"] == ["12010010"]


def test_a_gate_row_without_a_table_hides_both_halves_and_a_single_table_code_by_code(warehouse):
    """What did not change: a gate row with no table (NULL or '') is a wildcard over both
    halves, and a single-table banco is hidden by its code. The catalog takes the predicate
    of the gateway readers verbatim (``sql.visibility_clause``), so both must hold here."""
    _bridge(
        warehouse,
        _BRIDGE,
        hidden=[("pevs", "3433", None), ("pevs", "3434", ""), ("comex", "12010010", "ncm")],
    )
    catalog = seam_base.produto_catalog()
    assert {"carvao_nativo", "carvao_plantado", "lenha"}.isdisjoint(catalog)
    assert catalog["soja"]["comex"] == [] and catalog["soja"]["pam"] == ["40124"]


def test_the_union_reads_every_source_the_bridge_accepts():
    """The catalog reads the bridge one source at a time (the gate names one source), over
    ``GOLD_CODE_SOURCES``: a source the bridge accepts and the union does not name would leave
    the catalog in silence. The bridge's ``accepted_values`` are the other side."""
    doc = yaml.safe_load((_ROOT / "dbt" / "models" / "gold" / "_gold.yml").read_text("utf-8"))
    (bridge,) = [m for m in doc["models"] if m["name"] == "gold_produto_agrupamento"]
    (source,) = [c for c in bridge["columns"] if c["name"] == "source"]
    tests = source.get("data_tests") or source.get("tests") or []
    (accepted,) = [
        t["accepted_values"] for t in tests if isinstance(t, dict) and "accepted_values" in t
    ]
    values = accepted.get("values") or accepted["arguments"]["values"]
    assert set(values) == set(sqlbuild.GOLD_CODE_SOURCES)


def test_api_catalog_payload_keeps_its_shape(monkeypatch, app_cache):
    """The registry is for the server's readers: ``/api/catalog`` keeps the keys it had."""
    monkeypatch.setattr(
        seam_base, "_crosswalk_df", lambda: pd.DataFrame(_BRIDGE, columns=list(_BRIDGE_COLUMNS))
    )
    monkeypatch.setattr(seam_cross, "_production_family_by_agrupamento", lambda: {})
    for entry in seam_cross.produto_catalog_with_family().values():
        assert set(entry) == {"id", "name", *sqlbuild.GOLD_CODE_SOURCES, "family"}


# ── the export coefficient: each code read only where the catalog registers it ──────────


def _catalog(monkeypatch, entries):
    """A hand-built catalog ``{id: {source: {código: [tabela, ...]}}}``, in the shape
    ``seam_base.produto_catalog`` returns: the code lists and the registry."""
    catalog = {
        cid: {"id": cid, "name": cid}
        | {src: list(sources.get(src, {})) for src in sqlbuild.GOLD_CODE_SOURCES}
        | {_TABLES_KEY: {src: dict(codes) for src, codes in sources.items()}}
        for cid, sources in entries.items()
    }
    monkeypatch.setattr(seam_base, "produto_catalog", lambda: catalog)
    monkeypatch.setattr(seam_cross, "_is_mass_basis", lambda cid: True)
    monkeypatch.setattr(seam_cross, "get_settings", _settings, raising=False)
    return catalog


def test_export_coefficient_reads_a_code_only_in_the_table_it_is_registered_in(monkeypatch):
    """3433 is the agrupamento's extração (289). The silvicultura (291) has rows under the
    same code, a produto the agrupamento never registered: reading them would put 6 mil t of
    someone else's production in the denominator, 20% where the coefficient is 50%."""
    _catalog(monkeypatch, {"x": {"pevs": {"3433": ["289"]}, "comex": {"44021000": ["ncm"]}}})
    reads = _gold_producao(
        monkeypatch,
        {("3433", "289"): {"PA": {2000: 4.0}}, ("3433", "291"): {"PA": {2000: 6.0}}},
    )
    _gold_exportacao(monkeypatch, {2000: 2e6}, {"PA": 2e6})  # 2 mil t exported
    out = seam_cross.export_coefficient("x")
    # The number first, then how it was read: the number is what the researcher sees.
    assert out["national"]["production"] == pytest.approx(4.0)
    assert out["timeseries"] == [{"y": 2000, "v": pytest.approx(50.0)}]
    assert reads == [("ibge_pevs", ("3433",), "289")]
    assert out["side_tables"] == {"pevs": ["289"], "pam": []}


_BRIDGE_X = [
    ("x", "X", "pevs", "3434", "289"),
    ("x", "X", "pevs", "3434", "291"),
    ("x", "X", "comex", "44011000", "ncm"),
]


def test_export_coefficient_counts_a_code_registered_in_both_tables_once(monkeypatch, app_cache):
    """3434 is registered in BOTH tables for the agrupamento, through the real catalog: each
    table is read once and summed once, 4 + 6 = 10 mil t. A code listed once per bridge row
    was read twice per table, 20 mil t."""
    monkeypatch.setattr(
        seam_base, "_crosswalk_df", lambda: pd.DataFrame(_BRIDGE_X, columns=list(_BRIDGE_COLUMNS))
    )
    monkeypatch.setattr(seam_cross, "_is_mass_basis", lambda cid: True)
    monkeypatch.setattr(seam_cross, "get_settings", _settings, raising=False)
    reads = _gold_producao(
        monkeypatch,
        {("3434", "289"): {"PA": {2000: 4.0}}, ("3434", "291"): {"PA": {2000: 6.0}}},
    )
    _gold_exportacao(monkeypatch, {2000: 2e6}, {"PA": 2e6})
    out = seam_cross.export_coefficient("x")
    assert out["national"]["production"] == pytest.approx(10.0)
    assert out["timeseries"] == [{"y": 2000, "v": pytest.approx(20.0)}]
    assert sorted(reads) == [("ibge_pevs", ("3434",), "289"), ("ibge_pevs", ("3434",), "291")]


def test_a_code_without_a_table_is_a_server_fault_never_a_bad_request(monkeypatch):
    """A bridge row with no table cannot be built (the bridge's ``tabela`` is ``not_null``
    since v1.108.62), but if one reached the catalog, reading its code in every table of the
    banco would publish the sum of both halves. The reader refuses the code instead, as a
    fault of the server: the generic 500, in Portuguese and logged. Not the 400 of a
    ``ValueError``, whose handler shows the exception's text to the researcher as a mistake of
    the request. Every reader is stubbed, so no version of the code reaches BigQuery here."""
    from tests.test_webapi_routes import _client

    client = _client(monkeypatch)
    monkeypatch.setattr(
        seam_base,
        "_crosswalk_df",
        lambda: pd.DataFrame(
            [("x", "X", "pevs", "3433", None), ("x", "X", "comex", "44021000", "ncm")],
            columns=list(_BRIDGE_COLUMNS),
        ),
    )
    monkeypatch.setattr(seam_cross, "_is_mass_basis", lambda cid: True)
    monkeypatch.setattr(seam_cross, "get_settings", _settings, raising=False)
    _gold_producao(
        monkeypatch,
        {("3433", "289"): {"PA": {2000: 4.0}}, ("3433", "291"): {"PA": {2000: 6.0}}},
    )
    _gold_exportacao(monkeypatch, {2000: 2e6}, {"PA": 2e6})
    resp = client.get("/api/cross/export-coef?commodity=x")
    assert resp.status_code == 500
    assert resp.get_json() == {"error": "Erro interno do servidor. Tente novamente."}
    with client.application.app_context():
        # The missing table is left out, never registered as the text "None".
        assert seam_base.produto_catalog()["x"][_TABLES_KEY]["pevs"] == {"3433": []}


# ── the farm-gate price: the PEVS read one registered table at a time ─────────────────


def test_farm_gate_price_reads_the_pevs_code_only_in_its_registered_table(warehouse, monkeypatch):
    """On the real SQL: 3404 is the agrupamento's extração, US$ 100 mil for 50 t, 2 US$/kg.
    The silvicultura carries the same code at US$ 900 mil for 50 t; summed in, the farm-gate
    price would read 10 US$/kg and the multiplier over the FOB 1×, not 5×."""
    warehouse.executescript(
        """
        create table serving_comex_annual (reference_year int, ncm_code text, flow text,
            state_acronym text, val_yearfx_usd real, net_weight_kg real, val_real_cpi_usd real);
        create table serving_pevs_annual (product_code text, reference_year int, tabela text,
            state_acronym text, family text, qty_native real, qty_base real,
            val_yearfx_usd real, source_rows int);
        create table serving_pam_annual (product_code text, reference_year int, tabela text,
            state_acronym text, family text, qty_native real, qty_base real,
            val_yearfx_usd real, source_rows int);
        """
    )
    warehouse.execute(
        "insert into serving_comex_annual values "
        "(2020, '08012200', 'export', 'PA', 1000.0, 100.0, 2000.0)"
    )
    warehouse.executemany(
        "insert into serving_pevs_annual values (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [
            ("3404", 2020, "289", "PA", "massa", 50.0, 50.0, 100_000.0, 3),
            ("3404", 2020, "291", "PA", "massa", 50.0, 50.0, 900_000.0, 1),
        ],
    )
    _catalog(
        monkeypatch,
        {"castanha": {"pevs": {"3404": ["289"]}, "comex": {"08012200": ["ncm"]}}},
    )
    (point,) = seam_cross.price_spread("castanha")["series"]
    assert point["fob"] == pytest.approx(10.0)
    assert point["gate"] == pytest.approx(2.0)
    assert point["markup"] == pytest.approx(5.0)


# ── the family index: the bridge joined to the Gold tables on the trio ─────────────────


def test_family_index_takes_the_family_of_the_registered_table_only(warehouse):
    """3433 is the agrupamento's extração, in tonnes. The silvicultura's 3433 is in m³: joined
    by the pair, the agrupamento would be mixed and leave every mass view."""
    _bridge(warehouse, [("carvao", "Carvão", "pevs", "3433", "289")])
    warehouse.executescript(
        """
        create table gold_pevs_production (product_code text, tabela text, family text);
        create table gold_pam_production (product_code text, tabela text, family text);
        insert into gold_pevs_production values ('3433', '289', 'massa');
        insert into gold_pevs_production values ('3433', '291', 'volume');
        """
    )
    assert seam_cross._production_family_by_agrupamento()["carvao"] == {"massa"}
    assert seam_cross._is_mass_basis("carvao") is True


def _gold_families(con, pevs=(), pam=()):
    """The two Gold tables the family index joins, as (code, tabela, family) rows."""
    con.executescript(
        """
        create table gold_pevs_production (product_code text, tabela text, family text);
        create table gold_pam_production (product_code text, tabela text, family text);
        """
    )
    con.executemany("insert into gold_pevs_production values (?, ?, ?)", pevs)
    con.executemany("insert into gold_pam_production values (?, ?, ?)", pam)


def test_family_index_leaves_out_a_hidden_half(warehouse):
    """3433 is registered in BOTH tables for the carvão agrupamento, in tonnes in the extração
    and in m³ in the silvicultura. A researcher hides the silvicultura half: what is left is
    pure mass. Read without the gate, the hidden half still counted, and the agrupamento stayed
    out of every mass view."""
    _bridge(
        warehouse,
        [("carvao", "Carvão", "pevs", "3433", "289"), ("carvao", "Carvão", "pevs", "3433", "291")],
        hidden=[("pevs", "3433", "291")],
    )
    _gold_families(warehouse, pevs=[("3433", "289", "massa"), ("3433", "291", "volume")])
    assert seam_cross._production_family_by_agrupamento()["carvao"] == {"massa"}
    assert seam_cross._is_mass_basis("carvao") is True


def test_family_index_keeps_only_what_the_gate_leaves_in(warehouse):
    """A gate row with no table hides both halves of a PEVS code, and a single-table banco is
    hidden by its code: an agrupamento with nothing left has no family, so no mass basis. The
    ``'*'`` basis keeps the families of what stays visible (9001 has no agrupamento)."""
    _bridge(
        warehouse,
        [
            ("carvao", "Carvão", "pevs", "3433", "289"),
            ("carvao", "Carvão", "pevs", "3433", "291"),
            ("castanha", "Castanha-do-pará", "pevs", "3404", "289"),
            ("soja", "Soja", "pam", "40124", "5457"),
        ],
        hidden=[("pevs", "3433", None), ("pam", "40124", "5457")],
    )
    _gold_families(
        warehouse,
        pevs=[("3433", "289", "massa"), ("3433", "291", "volume"), ("3404", "289", "massa")],
        pam=[("40124", "5457", "massa"), ("9001", "5457", "contagem")],
    )
    idx = seam_cross._production_family_by_agrupamento()
    assert "carvao" not in idx and "soja" not in idx
    assert idx["castanha"] == {"massa"}
    assert idx["*"] == {"massa", "contagem"}
    assert seam_cross._is_mass_basis("soja") is False


# ── the industrialization levels: one per produto ────────────────────────────────────


def _levels(monkeypatch):
    """3433 is commodity pura in the extração and manufaturado industrial in the silvicultura;
    the view orders by (source, code, tabela), so the silvicultura's row comes last."""
    df = pd.DataFrame(
        [
            ("ibge_pevs", "3433", "289", "commodity_pura"),
            ("ibge_pevs", "3433", "291", "manufaturado_industrial"),
        ],
        columns=["source", "code", "tabela", "industrialization_level"],
    )
    monkeypatch.setattr(gateway, "fetch_current_code_industrialization", lambda: df)


def test_worklist_gives_each_half_its_own_level(monkeypatch):
    """Each half of 3433 shows its own level. Keyed by (source, code), the row read last, the
    silvicultura's, labelled both."""
    _levels(monkeypatch)
    monkeypatch.setattr(
        seam_curation,
        "catalog_worklist",
        lambda: {
            "entries": [
                {"banco": "pevs", "codigo_produto": "3433", "tabela": "289"},
                {"banco": "pevs", "codigo_produto": "3433", "tabela": "291"},
            ]
        },
    )
    rows = seam_attribute_engineering.curation_worklist()["rows"]
    assert [r["level"] for r in rows] == ["commodity_pura", "manufaturado_industrial"]


def test_level_filter_reads_the_level_in_the_table_on_screen(monkeypatch):
    """The screen filtered to the extração asks for commodity pura: 3433 is pura there. Keyed
    by the code, the silvicultura's row (read last) made it manufaturado on both halves."""
    _levels(monkeypatch)
    products = pd.DataFrame({"code": ["3433", "3403"]})

    def pick(levels, tabela=None):
        summary = {"niveis": list(levels)} | ({"tabela": tabela} if tabela else {})
        return seam._apply_levels("ibge_pevs", summary, (), products=products)

    assert pick(["commodity_pura"], "289") == ("3433",)
    assert pick(["manufaturado_industrial"], "291") == ("3433",)
    assert pick(["commodity_pura"], "291") == (seam._NO_CODE_SENTINEL,)
    # With no table on screen the readers sum both halves of a code: it is in every level one
    # of its halves is in.
    assert pick(["commodity_pura"]) == ("3433",)
    # Unclassified is a produto with no level in the table on screen: 3433 has one in both.
    assert pick(["sem_classificacao"], "289") == ("3403",)


def test_reverse_index_keeps_both_agrupamentos_of_a_shared_code(monkeypatch, app_cache):
    _catalog(
        monkeypatch,
        {
            "carvao_nativo": {"pevs": {"3433": ["289"]}},
            "carvao_plantado": {"pevs": {"3433": ["291"]}},
        },
    )
    idx = seam_attribute_engineering._code_to_agrupamento()
    assert set(idx.values()) == {"carvao_nativo", "carvao_plantado"}
    assert idx[("ibge_pevs", "289", "3433")] == "carvao_nativo"
    assert idx[("ibge_pevs", "291", "3433")] == "carvao_plantado"


# ── the per-banco product readers: one entry per produto ───────────────────────────────

_PRODUCTION_COLUMNS = (
    "product_code text, tabela text, product_description text, reference_year int,"
    " state_acronym text, city_code text, family text, base_unit text, unit_native text,"
    " qty_base real, val_yearfx_brl real, source_rows int"
)
# 3433 in both tables of PEVS: tonnes in the extração, m³ in the silvicultura, in one município
# of Pará (Breves) in one year. 3404 is an ordinary extração code.
_PLACE = (2020, "PA", "1501808")
_PRODUCTION_ROWS = [
    ("3433", "289", "Carvão vegetal", *_PLACE, "massa", "t", "Toneladas", 10.0, 2.0e6, 1),
    ("3433", "291", "Carvão vegetal", *_PLACE, "volume", "m³", "Metros cúbicos", 50.0, 9.0e6, 1),
    ("3404", "289", "Castanha-do-pará", *_PLACE, "massa", "t", "Toneladas", 5.0, 1.0e6, 1),
]
_NOMINAL_BRL = {"currency": "BRL", "correction": "Nominal"}


@pytest.fixture
def marts(monkeypatch, app_cache):
    """A sqlite warehouse behind ``gateway.run_query`` with what the readers read: the PEVS
    pre-aggregated table and Gold table, the COMEX one and the visibility view (empty). The
    product list's ordered unit pick runs through the faithful translation of
    ``test_unit_pick_counts_gold_rows``; the place readers need ``_para_sqlite``'s arrays."""
    con = sqlite3.connect(":memory:")

    def run_query(sql, params, **_kw):
        if "struct(family, base_unit, unit_native)" in sql:
            return pd.read_sql_query(_to_sqlite(sql, params), con)
        return pd.read_sql_query(_para_sqlite(sql, params), con)

    monkeypatch.setattr(gateway, "run_query", run_query)
    monkeypatch.setattr(gateway, "get_settings", _settings)
    con.executescript(
        f"""
        create table serving_pevs_annual ({_PRODUCTION_COLUMNS});
        create table gold_pevs_production ({_PRODUCTION_COLUMNS});
        create table serving_comex_annual (ncm_code text, tabela text, ncm_description text,
            reference_year int, flow text, state_acronym text, family text, base_unit text,
            unit_native text, qty_base real, val_yearfx_usd real, source_rows int);
        create table dim_produto_visibility (source text, code text, tabela text);
        """
    )
    for table in ("serving_pevs_annual", "gold_pevs_production"):
        con.executemany(f"insert into {table} values ({', '.join('?' * 12)})", _PRODUCTION_ROWS)
    con.execute(
        "insert into serving_comex_annual values ('44029000', 'ncm', 'Carvão vegetal', 2020,"
        " 'export', 'PA', 'massa', 't', 'Quilograma líquido', 3.0, 4.0e6, 1)"
    )
    yield con
    con.close()


def test_the_product_list_has_one_entry_per_table_of_a_shared_code(marts):
    """The picker's list: 3433 in both tables is TWO produtos, each with its own unit. Grouped
    by the code it was one entry, under either half's table and one half's unit, and the
    origin filter (``productsInOrigin``) left it out of the other half."""
    prods = gateway.fetch_products("ibge_pevs")
    assert sorted((r.code, r.tabela, r.family, r.unit) for r in prods.itertuples()) == [
        ("3404", "289", "massa", "t"),
        ("3433", "289", "massa", "t"),
        ("3433", "291", "volume", "m³"),
    ]
    payload = serializers._products(prods)
    assert sorted((p["code"], p["tabela"], p["family"]) for p in payload) == [
        ("3404", "289", "mass"),
        ("3433", "289", "mass"),
        ("3433", "291", "volume"),
    ]


def test_what_a_place_produces_is_one_row_per_produto(marts):
    """What a place produces ("O que este lugar produz"), by UF and by município: 3433 is two
    rows, each with its own value and its quantity in its own family. Grouped by the code, one
    row summed both halves (R$ 11 mi) under either half's table, the tonnes and the m³ side by
    side."""
    by_uf = seam.products_by_uf("ibge_pevs", {"states": ["PA"]}, _NOMINAL_BRL)
    by_city = seam.products_by_municipio("ibge_pevs", _NOMINAL_BRL, {"cityCodes": ["1501808"]})
    for df in (by_uf, by_city):
        rows = {(r.product_code, r.tabela): r for r in df.itertuples()}
        assert set(rows) == {("3433", "289"), ("3433", "291"), ("3404", "289")}
        assert rows[("3433", "289")].total_value == pytest.approx(2.0e6)
        assert rows[("3433", "291")].total_value == pytest.approx(9.0e6)
        assert rows[("3433", "289")].q_mass == pytest.approx(10.0)
        assert rows[("3433", "291")].q_vol == pytest.approx(50.0)
        assert pd.isna(rows[("3433", "291")].q_mass)
        payload = serializers.serialize_products_by_uf(df)["products"]
        assert sorted((p["code"], p["tabela"]) for p in payload) == [
            ("3404", "289"),
            ("3433", "289"),
            ("3433", "291"),
        ]


def test_a_comex_row_carries_its_table_like_every_banco(marts):
    """One shape for every banco: COMEX's export side carries its one table, ``ncm``. Until
    v1.108.69 its reader was the one called without the table, on the grounds that the
    pre-aggregated table had no such column, and the payload said ``tabela: null``."""
    df = seam.products_by_uf(
        "mdic_comex", {"states": ["PA"]}, {"currency": "USD", "correction": "Nominal"}
    )
    (row,) = serializers.serialize_products_by_uf(df)["products"]
    assert (row["code"], row["tabela"]) == ("44029000", "ncm")


def test_a_shared_codes_series_keeps_the_family_of_the_rows_it_read(marts):
    """The per-product series is keyed by the code (``sql.product_timeseries``), the list by
    the produto. Under a table filter the series reads one half, ranked into that half's family
    by the SQL. A code listed in two tables with two families has no single product family, so
    each point keeps its own. Taken from one entry of the list (or, before v1.108.69, from the
    one entry the list had), the other half's series went on the wrong quantity track and its
    quantity read as absent."""
    products = gateway.fetch_products("ibge_pevs")
    for family, column, value, shown in (
        ("massa", "q_mass", 10.0, 10.0 / 1e3),
        ("volume", "q_vol", 50.0, 50.0 / 1e6),
    ):
        series = pd.DataFrame(
            [{"code": "3433", "reference_year": 2020, "family": family, "total_value": 1.0e6}]
        ).assign(**{column: value})
        (point,) = serializers._product_ts(series, products)["3433"]
        assert (point["family"], point["q"]) == (serializers._fam(family), pytest.approx(shown))
    # A code with one family keeps the list's, whatever its year's rows say.
    assert serializers._product_families(products) == {"3404": "massa"}
