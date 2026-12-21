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
)
from tests.test_cross_prices_same_rows import _para_sqlite  # noqa: E402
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
