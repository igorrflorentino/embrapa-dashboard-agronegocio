"""Unit tests for the sub-UF + live-município geography backend.

Covers the new serving SQL builders (município cube + the IBGE mesh universe), the
serializers (city-grain scaling + the mesh shape), the seam threading, and the
gateway gating that keeps COMEX/COMTRADE out of the município cube. Pure-ish: the
gateway is monkeypatched, so no BigQuery.
"""

from __future__ import annotations

import pandas as pd
import pytest

from embrapa_dashboard.serving import sql as sqlbuild


def _seam():
    pytest.importorskip("flask_caching")
    from embrapa_dashboard.webapi import seam

    return seam


def _bind_simplecache():
    from flask import Flask

    from embrapa_dashboard.serving.cache import cache

    app = Flask(__name__)
    cache.init_app(app, config={"CACHE_TYPE": "SimpleCache", "CACHE_DEFAULT_TIMEOUT": 300})
    return app, cache


# ── SQL builders ───────────────────────────────────────────────────────────────
def test_production_by_municipio_yearly_groups_by_city_code():
    sql, params = sqlbuild.production_by_municipio_yearly(
        "proj.gold.gold_pevs_production",
        year_start=2000,
        year_end=2020,
        product_codes=("3405", "3409"),
        value_column="val_real_ipca_brl",
    )
    assert "group by city_code, state_acronym, reference_year" in sql
    assert "val_real_ipca_brl" in sql
    # family-split quantities (only summed within a family), the count in two totals
    assert "q_mass" in sql and "q_vol" in sql
    assert "as q_count_stock" in sql and "as q_count_flow" in sql
    # PEVS has no measure_kind: no herd total, every count is a flow
    assert "cast(null as float64) as q_count_stock" in sql
    # basket + year window are bound as params (no interpolation of user values)
    assert any(getattr(p, "name", "") == "product_codes" for p in params)


def test_production_by_municipio_yearly_splits_the_herd_from_the_eggs():
    """PPM's município cube carries the herd and the counted production apart.

    Mato Grosso 2025 summed 80.4 mi heads and 3.80 bi eggs into one figure on the map,
    labelled "cabeças". The gateway passes ``has_measure_kind`` for PPM so the cube can
    tell them apart."""
    sql, _ = sqlbuild.production_by_municipio_yearly(
        "proj.gold.gold_ppm_production", has_measure_kind=True
    )
    assert "measure_kind = 'stock' then qty_base end) as q_count_stock" in sql
    assert "coalesce(measure_kind, '') != 'stock' then qty_base end) as q_count_flow" in sql
    # the value is untouched: only the count is split
    assert "sum(val_real_ipca_brl)" in sql
    assert "measure_kind = 'flow'" not in sql


def test_production_by_municipio_yearly_scopes_to_city_codes():
    # city_codes is the cost control: the client passes the narrowed selection's
    # município codes so Gold is scanned for only those cities (bound as an array param).
    sql, params = sqlbuild.production_by_municipio_yearly(
        "proj.gold.gold_pevs_production", city_codes=("1100015", "1100023")
    )
    assert "city_code IN UNNEST(@city_codes)" in sql
    assert any(getattr(p, "name", "") == "city_codes" for p in params)


def test_production_by_municipio_yearly_rejects_bad_value_column():
    with pytest.raises(ValueError):
        sqlbuild.production_by_municipio_yearly(
            "proj.gold.gold_pevs_production", value_column="val; drop table"
        )


def test_geo_municipio_mesh_selects_both_divisions():
    sql, params = sqlbuild.geo_municipio_mesh("proj.gold.dim_geo_municipio")
    assert params == []
    # classic + 2017 divisions both present
    for col in ("meso_code", "micro_code", "intermediaria_code", "imediata_code", "city_code"):
        assert col in sql


# ── Serializers ──────────────────────────────────────────────────────────────
def test_serialize_municipio_yearly_scales_like_uf_cube():
    from embrapa_dashboard.webapi import serializers

    df = pd.DataFrame(
        [
            {
                "reference_year": 2023,
                "city_code": "1500602",
                "state_acronym": "PA",
                "total_value": 5e6,
                "q_mass": 2e3,
                "q_vol": 1e6,
                "q_count_stock": 3e6,
                "q_count_flow": 4e6,
            }
        ]
    )
    out = serializers.serialize_municipio_yearly(df)["municipioYearly"]
    assert out[0]["cityCode"] == "1500602"
    assert out[0]["uf"] == "PA"
    assert out[0]["value"] == 5.0  # ÷1e6 → mi
    assert out[0]["q_mass"] == 2.0  # ÷1e3 → mil t
    assert out[0]["q_vol"] == 1.0  # ÷1e6 → mi m³
    assert out[0]["q_count_stock"] == 3.0  # ÷1e6 → mi un (heads)
    assert out[0]["q_count_flow"] == 4.0  # ÷1e6 → mi un (eggs, fruits)
    assert "q_count" not in out[0]  # the herd + eggs sum is gone for good


def test_serialize_municipio_yearly_empty():
    from embrapa_dashboard.webapi import serializers

    assert serializers.serialize_municipio_yearly(None) == {
        "municipioYearly": [],
        "priceBase": None,
    }


def test_serialize_municipio_yearly_names_the_base_and_drops_its_columns():
    """The cube reads Gold directly, so its price base can differ from the snapshot's
    (a build between the two requests): it carries its own, read off the same select, and
    the DATE columns never reach the rows (v1.105.0)."""
    from embrapa_dashboard.webapi import serializers

    df = pd.DataFrame(
        [
            {
                "reference_year": 2023,
                "city_code": "1500602",
                "state_acronym": "PA",
                "total_value": 5e6,
                "price_base_month": pd.Timestamp("2026-10-01"),
                "price_base_fx_date": pd.NaT,
            }
        ]
    )
    out = serializers.serialize_municipio_yearly(df)
    assert out["priceBase"] == {"column": None, "month": "2026-10", "fxDate": None}
    assert not {"price_base_month", "price_base_fx_date"} & set(out["municipioYearly"][0])


def test_serialize_municipio_yearly_keeps_absence_absent_and_zero_zero():
    """NaN/None must never reach JSON (TEST-4) — but a VALUE and a QUANTITY differ.

    A município producing only a value-less stock has NULL total_value: its monetary
    value is not zero, it is NOT APPLICABLE, so the value serializes to ``None`` (JSON
    ``null``) via ``_measure``. Until v1.49.0 it was 0.0, which is what let a year the
    deflator does not reach be drawn as a zero on the map. The quantities of the families
    the município has no row of are absent too: the reader pivots by family, so their NULL
    says the group has none of that family, and the survey never said it was zero. A
    zero the source measured arrives as a 0 and stays one."""
    import numpy as np

    from embrapa_dashboard.webapi import serializers

    df = pd.DataFrame(
        [
            {
                "reference_year": 2023,
                "city_code": "1500602",
                "state_acronym": "PA",
                "total_value": np.nan,  # value-less stock
                "q_mass": np.nan,
                "q_vol": np.nan,
                "q_count_stock": 3e6,
                "q_count_flow": np.nan,
            }
        ]
    )
    row = serializers.serialize_municipio_yearly(df)["municipioYearly"][0]
    assert row["value"] is None  # ausente, não zero
    assert row["q_mass"] is None
    assert row["q_vol"] is None
    assert row["q_count_stock"] == 3.0  # the one present family still scales (÷1e6)
    assert row["q_count_flow"] is None  # no counted-production row → absent

    # A zero the source measured is a row with 0, and it stays 0.
    medido = df.assign(q_mass=0.0, q_count_flow=0.0)
    row = serializers.serialize_municipio_yearly(medido)["municipioYearly"][0]
    assert row["q_mass"] == 0.0 and row["q_count_flow"] == 0.0


def test_serialize_geo_mesh_empty_frame():
    """An empty DataFrame (not just None) → {municipios: []}, never a NaN-bearing row (TEST-4)."""
    from embrapa_dashboard.webapi import serializers

    assert serializers.serialize_geo_mesh(pd.DataFrame()) == {"municipios": []}


def test_serialize_geo_mesh_shape_and_blank_levels():
    from embrapa_dashboard.webapi import serializers

    df = pd.DataFrame(
        [
            {
                "city_code": "3550308",
                "city_name": "São Paulo",
                "state_acronym": "SP",
                "region_abbrev": "SE",
                "meso_code": "3515",
                "meso_name": "Metropolitana de São Paulo",
                "micro_code": "35061",
                "micro_name": "São Paulo",
                "intermediaria_code": "3501",
                "intermediaria_name": "São Paulo",
                "imediata_code": "350001",
                "imediata_name": "São Paulo",
            },
            # a post-classic município: blank meso/micro must serialize to {code:'',name:''}
            {
                "city_code": "5101837",
                "city_name": "Boa Esperança do Norte",
                "state_acronym": "MT",
                "region_abbrev": "CO",
                "meso_code": "",
                "meso_name": "",
                "micro_code": "",
                "micro_name": "",
                "intermediaria_code": "5103",
                "intermediaria_name": "Sinop",
                "imediata_code": "510008",
                "imediata_name": "Sinop",
            },
        ]
    )
    out = serializers.serialize_geo_mesh(df)["municipios"]
    sp = out[0]
    assert sp["meso"] == {"code": "3515", "name": "Metropolitana de São Paulo"}
    assert sp["imediata"]["code"] == "350001"
    boa = out[1]
    assert boa["meso"] == {"code": "", "name": ""}  # no classic division
    assert boa["intermediaria"]["code"] == "5103"  # but has the 2017 one
    assert boa["uf"] == "MT"


# ── Seam threading + gateway gating ──────────────────────────────────────────
def test_geo_municipio_yearly_threads_basket_to_gateway(monkeypatch):
    seam = _seam()
    captured = {}

    def fake(**k):
        captured.update(k)
        return pd.DataFrame()

    monkeypatch.setattr(seam.gateway, "fetch_production_by_municipio_yearly", fake)
    seam.geo_municipio_yearly(
        "ibge_pevs",
        {"currency": "BRL", "correction": "IPCA"},
        {"basket": ["3405"], "cityCodes": ["1500602", "1500701"]},
    )
    assert captured["product_codes"] == ("3405",)
    assert captured["source"] == "ibge_pevs"
    # The convention→deflation column mapping must thread through this seam (TEST-3):
    # IPCA/BRL resolves to the real-IPCA-BRL column, NOT the nominal val_yearfx_usd —
    # else the município geography would silently show the wrong (nominal) series.
    assert captured["value_column"] == "val_real_ipca_brl"
    # And the city scoping must reach the gateway (cost guard + correct selection).
    # (The default value_column would be the nominal val_yearfx_usd, so asserting the
    # real-IPCA-BRL column above proves the convention is honored, not trivially fixed.)
    assert tuple(captured["city_codes"]) == ("1500602", "1500701")


def test_geo_municipio_yearly_threads_year_window_to_gateway(monkeypatch):
    """The year window must reach the gateway. It is the second cost control and the
    decisive one for a whole-UF municipal choropleth: that needs ONE year over many
    cities, where city_codes no longer narrows anything. sqlbuild always accepted the
    bounds — this seam just never read them off the summary, so the map's request
    pulled all ~39 years (measured over the full 5570-city set: 153.634 rows / 28 s).
    A summary with no dates must still send None/None (full history)."""
    seam = _seam()
    captured = {}

    def fake(**k):
        captured.update(k)
        return pd.DataFrame()

    monkeypatch.setattr(seam.gateway, "fetch_production_by_municipio_yearly", fake)
    conv = {"currency": "BRL", "correction": "IPCA"}
    seam.geo_municipio_yearly(
        "ibge_pevs",
        conv,
        {"cityCodes": ["1500602"], "startDate": "2024-01-01", "endDate": "2024-12-01"},
    )
    assert (captured["year_start"], captured["year_end"]) == (2024, 2024)

    captured.clear()
    seam.geo_municipio_yearly("ibge_pevs", conv, {"cityCodes": ["1500602"]})
    assert (captured["year_start"], captured["year_end"]) == (None, None)


def test_geo_municipio_yearly_none_for_non_geo_banco():
    seam = _seam()
    # COMTRADE is international (no UF/município grain) → the seam returns None before
    # ever calling the gateway.
    assert (
        seam.geo_municipio_yearly("un_comtrade", {"currency": "USD", "correction": "Nominal"}, None)
        is None
    )


def test_municipio_cube_gateway_skips_non_municipal_source():
    pytest.importorskip("flask_caching")
    from embrapa_dashboard.serving import gateway

    app, _ = _bind_simplecache()
    with app.app_context():
        # mdic_comex is UF-origin only — no município cube, returns None WITHOUT a query.
        assert gateway.fetch_production_by_municipio_yearly(source="mdic_comex") is None


def test_municipio_cube_gateway_requires_city_codes():
    # Cost guard (audit D): the cube is ALWAYS city-scoped, so an empty city set returns
    # None WITHOUT a query — never a full ~146k-row município grid scan.
    pytest.importorskip("flask_caching")
    from embrapa_dashboard.serving import gateway

    app, _ = _bind_simplecache()
    with app.app_context():
        assert (
            gateway.fetch_production_by_municipio_yearly(source="ibge_pevs", city_codes=()) is None
        )


def test_geo_readers_degrade_to_none_on_missing_table(monkeypatch):
    # A missing dim_geo_municipio / Gold table raises NotFound; the seam must degrade to
    # None (→ serializer empty payload), NOT let it 500 the geography menu (audit C).
    from google.api_core.exceptions import NotFound

    seam = _seam()

    def boom(*a, **k):
        raise NotFound("table not built")

    monkeypatch.setattr(seam.gateway, "fetch_geo_municipio_mesh", boom)
    monkeypatch.setattr(seam.gateway, "fetch_production_by_municipio_yearly", boom)
    assert seam.geo_mesh() is None
    assert (
        seam.geo_municipio_yearly(
            "ibge_pevs", {"currency": "BRL", "correction": "IPCA"}, {"cityCodes": ["1"]}
        )
        is None
    )


# ── products_by_municipio: the seam + gateway gating ─────────────────────────
#
# The território profile ("raio-x" of one place) needs the products behind a city's
# trajectory, which the cube cannot give — it groups by city and sums products away.
# Because it reads Gold directly, it inherits the cube's gating EXACTLY: no município
# grain or no city scope ⇒ None, without a query.


def test_products_by_municipio_threads_scope_and_convention(monkeypatch):
    """Basket, city scope, year window and the convention→deflation column must all
    reach the gateway. The value column is the sharp one: it has to match the cube's,
    or the breakdown and the trajectory above it would be on different bases."""
    import inspect

    seam = _seam()
    real = seam.gateway.fetch_products_by_municipio
    accepted = set(inspect.signature(getattr(real, "uncached", real)).parameters)
    captured = {}

    def fake(**k):
        captured.update(k)
        return pd.DataFrame()

    monkeypatch.setattr(seam.gateway, "fetch_products_by_municipio", fake)
    seam.products_by_municipio(
        "ibge_pevs",
        {"currency": "BRL", "correction": "IPCA"},
        {
            "basket": ["3405"],
            "cityCodes": ["1500602", "1500701"],
            "startDate": "2010-01-01",
            "endDate": "2020-12-01",
        },
    )
    assert captured["source"] == "ibge_pevs"
    assert captured["product_codes"] == ("3405",)
    assert tuple(captured["city_codes"]) == ("1500602", "1500701")
    # Same column the cube resolves for IPCA/BRL — not the nominal default.
    assert captured["value_column"] == "val_real_ipca_brl"
    assert captured["year_start"] == 2010
    assert captured["year_end"] == 2020
    # The fake takes any keyword; the real reader does not. A keyword it lacks (the
    # `include_tabela` it dropped in v1.108.69, say) would be a TypeError in production.
    assert set(captured) <= accepted, set(captured) - accepted


def test_products_by_municipio_seam_none_for_banco_without_geo(monkeypatch):
    """UN Comtrade has no national geography at all, so there is no território to
    profile. None here becomes {"products": []} at the route — the view then says the
    grain is absent rather than implying the place produces nothing."""
    seam = _seam()

    def must_not_run(**k):
        raise AssertionError("gateway reached for a banco with no geo dimension")

    monkeypatch.setattr(seam.gateway, "fetch_products_by_municipio", must_not_run)
    assert (
        seam.products_by_municipio("un_comtrade", {"currency": "USD", "correction": "Nominal"})
        is None
    )


def test_products_by_municipio_gateway_gating():
    """Same two guards as the cube: a source with no município grain, and an empty
    city scope, both return None WITHOUT issuing a query."""
    pytest.importorskip("flask_caching")
    from embrapa_dashboard.serving import gateway

    app, _ = _bind_simplecache()
    with app.app_context():
        # COMEX is UF-origin — no município grain.
        assert gateway.fetch_products_by_municipio(source="mdic_comex") is None
        # Cost guard: always city-scoped, so an empty set is "nothing to fetch".
        assert gateway.fetch_products_by_municipio(source="ibge_pevs", city_codes=()) is None


def test_products_by_municipio_seam_survives_unbuilt_gold(monkeypatch):
    """A dev/CI project without gold_<source>_production must get the documented
    empty answer, not a 500: NotFound is the "table isn't built" signal, and the route
    turns None into {"products": []}. Any OTHER error still propagates — a silent
    catch-all here would hide real query failures behind "este lugar não produz nada"."""
    from google.api_core.exceptions import NotFound

    seam = _seam()

    def boom(**k):
        raise NotFound("gold_pevs_production")

    monkeypatch.setattr(seam.gateway, "fetch_products_by_municipio", boom)
    assert (
        seam.products_by_municipio(
            "ibge_pevs", {"currency": "BRL", "correction": "IPCA"}, {"cityCodes": ["1500107"]}
        )
        is None
    )
