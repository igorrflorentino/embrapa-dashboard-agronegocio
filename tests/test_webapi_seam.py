"""Unit tests for the seam's analytical core (+ the app's /api 404 contract).

Pure-ish: the gateway readers are monkeypatched with synthetic DataFrames, so no
BigQuery. Locks the curated-purpose contract (market-nature), the base-unit
quantity aggregation, the no-codes guards on the cross producers, the
exp_price/None gap, the export-coefficient window alignment, the COMEX Sankey
export filter, the value-added batching and the TTL-cached catalog.
"""

from __future__ import annotations

import json

import pandas as pd
import pytest

from embrapa_dashboard.config import Settings


def _seam():
    pytest.importorskip("flask_caching")
    from embrapa_dashboard.webapi import seam

    return seam


def _cross():
    pytest.importorskip("flask_caching")
    from embrapa_dashboard.webapi import seam_cross

    return seam_cross


def _curation():
    pytest.importorskip("flask_caching")
    from embrapa_dashboard.webapi import seam_attribute_engineering

    return seam_attribute_engineering


def _base():
    pytest.importorskip("flask_caching")
    from embrapa_dashboard.webapi import seam_base

    return seam_base


def _bind_simplecache():
    """Bind the shared serving cache to a fresh Flask app (SimpleCache)."""
    from flask import Flask

    from embrapa_dashboard.serving.cache import cache

    app = Flask(__name__)
    cache.init_app(app, config={"CACHE_TYPE": "SimpleCache", "CACHE_DEFAULT_TIMEOUT": 300})
    return app, cache


def test_market_nature_sums_value_by_curated_purpose(monkeypatch):
    # Market nature is EDIT-DRIVEN again (dim_flow_market_scd2 LEFT JOINed into the mart):
    # the serving mart carries the market_nature column, so the analysis just sums
    # fetch_market_nature_series (already NULL-filtered + grouped by (market_nature × year))
    # into US$ bi.
    seam = _seam()
    df = pd.DataFrame(
        [
            {"reference_year": 2022, "market_nature": "processamento", "value_usd": 1e9},
            {"reference_year": 2022, "market_nature": "consumo", "value_usd": 2e9},
        ]
    )
    monkeypatch.setattr(seam.gateway, "fetch_market_nature_series", lambda codes=(): df)

    out = seam.market_nature()

    assert out["years"] == [2022]
    row = out["series"][0]
    assert row["y"] == 2022
    assert row["consumo"] == 2.0  # 2e9 USD → US$ bi
    assert row["processamento"] == 1.0  # 1e9 USD → US$ bi
    assert out["latest"] == row


def test_market_nature_empty_when_nothing_classified(monkeypatch):
    # An empty serving frame (no market_nature-mapped rows) → empty analysis.
    seam = _seam()
    monkeypatch.setattr(seam.gateway, "fetch_market_nature_series", lambda codes=(): pd.DataFrame())

    out = seam.market_nature()
    assert out["years"] == [] and out["series"] == [] and out["latest"] == {}


def test_flow_market_worklist_joins_mart_values_with_current_mapping(monkeypatch):
    # The matrix data = COMTRADE traded value (from the serving mart) ⟕ the current
    # market classification (from the live SCD2 view). Cells sort by value desc; the
    # classified count reflects only pairs with a market.
    cur = _curation()
    values = pd.DataFrame(
        [
            {"customs_code": "C04", "flow_code": "export", "value_usd": 5e9},
            {"customs_code": "C01", "flow_code": "import", "value_usd": 2e9},
        ]
    )
    mapping = pd.DataFrame([{"customs_code": "C01", "flow_code": "import", "market": "consumo"}])
    monkeypatch.setattr(cur.gateway, "fetch_flow_market_values", lambda: values)
    monkeypatch.setattr(cur.gateway, "fetch_current_flow_market", lambda: mapping)

    out = cur.flow_market_worklist()

    assert out["total"] == 2
    assert out["classified"] == 1  # only C01×import is classified
    # Highest-value pair first, and it carries no market (unclassified → None).
    assert out["cells"][0] == {
        "customs_code": "C04",
        "flow_code": "export",
        "value_usd": 5e9,
        "market": None,
    }
    assert out["cells"][1]["market"] == "consumo"
    # The flow label is the pt-BR name for the normalized token.
    assert {"code": "export", "label": "Exportação"} in out["flows"]


def test_flow_market_worklist_surfaces_classified_pairs_with_no_data(monkeypatch):
    # A pair classified in the SCD2 view but with NO COMTRADE value (e.g. a regime absent
    # from the data) must still render as a cell (value 0), else the researcher's saved
    # classification silently disappears from the matrix + KPI.
    cur = _curation()
    values = pd.DataFrame([{"customs_code": "C01", "flow_code": "import", "value_usd": 2e9}])
    mapping = pd.DataFrame(
        [
            {"customs_code": "C01", "flow_code": "import", "market": "consumo"},
            {"customs_code": "C09", "flow_code": "import", "market": "processamento"},  # no data
        ]
    )
    monkeypatch.setattr(cur.gateway, "fetch_flow_market_values", lambda: values)
    monkeypatch.setattr(cur.gateway, "fetch_current_flow_market", lambda: mapping)

    out = cur.flow_market_worklist()

    assert out["total"] == 2  # the data cell AND the no-data classified cell
    assert out["classified"] == 2
    c09 = next(c for c in out["cells"] if c["customs_code"] == "C09")
    assert c09 == {
        "customs_code": "C09",
        "flow_code": "import",
        "value_usd": 0.0,
        "market": "processamento",
    }


def test_flow_market_worklist_empty_when_view_absent(monkeypatch):
    # Before activation (SCD2 view / mart absent → NotFound) the matrix renders empty,
    # not a 500 — the classification just isn't available yet.
    from google.api_core.exceptions import NotFound

    cur = _curation()

    def _absent(*a, **k):
        raise NotFound("no view yet")

    monkeypatch.setattr(cur.gateway, "fetch_flow_market_values", _absent)
    monkeypatch.setattr(cur.gateway, "fetch_current_flow_market", _absent)

    out = cur.flow_market_worklist()
    assert out == {"customs": [], "flows": [], "cells": [], "classified": 0, "total": 0}


def test_flow_market_map_empty_when_reader_returns_empty(monkeypatch):
    # An empty SCD2 frame (nobody classified yet) → empty mapping, not a crash.
    cur = _curation()
    monkeypatch.setattr(cur.gateway, "fetch_current_flow_market", lambda: pd.DataFrame())
    assert cur._flow_market_map() == {}


def test_seam_record_flow_market_forwards_to_writer_without_request_context(monkeypatch):
    # The seam wrapper works outside a Flask request (headers={}), delegating to the BFF
    # writer verbatim — the path a CLI-driven write (flow-market-seed) takes.
    cur = _curation()
    from embrapa_dashboard.serving import attribute_engineering

    captured = {}

    def _writer(customs_code, flow_code, market, headers, change_id=None):
        captured.update(
            customs_code=customs_code,
            flow_code=flow_code,
            market=market,
            headers=headers,
            change_id=change_id,
        )
        return {"deduped": False}

    monkeypatch.setattr(attribute_engineering, "record_flow_market", _writer)
    out = cur.record_flow_market("C04", "export", "processamento", change_id="k-9")
    assert out == {"deduped": False}
    assert captured["customs_code"] == "C04" and captured["flow_code"] == "export"
    assert captured["market"] == "processamento" and captured["change_id"] == "k-9"
    assert captured["headers"] == {}  # no request context → empty headers


def test_market_nature_empty_for_commodity_without_comtrade_codes(monkeypatch):
    # A commodity scoped by the selector that has NO COMTRADE HS codes must return
    # empty — NOT silently fall through to the unscoped all-commodities total
    # (an empty codes tuple means "no filter" to fetch_market_nature_series).
    seam = _seam()
    monkeypatch.setattr(
        _base(),
        "produto_catalog",
        lambda: {"manicoba": {"comtrade": [], "comex": ["1"], "pevs": ["2"]}},
    )
    # Data exists in the mart; the no-codes guard must still short-circuit to empty
    # (fetch_market_nature_series must never even be called for a code-less commodity).
    df = pd.DataFrame(
        [{"reference_year": 2022, "market_nature": "processamento", "value_usd": 1e9}]
    )
    monkeypatch.setattr(
        seam.gateway,
        "fetch_market_nature_series",
        lambda codes=(): pytest.fail("must not query the unscoped market-nature total") or df,
    )

    out = seam.market_nature("manicoba")
    assert out["years"] == [] and out["series"] == [] and out["latest"] == {}


# ── overview quantities: base unit (t / m³), never the mixed native units ──────


def test_with_overview_quantities_sums_qty_base_per_family():
    """q_mass/q_vol are the per-family base CASE columns: trade sources mix kg- and
    t-native codes inside 'massa', so summing/scaling the native quantity was
    ~1000× off, and mass and volume are never blended into one total."""
    seam = _seam()
    overview = pd.DataFrame([{"reference_year": 2022, "total_value": 1e9}])
    pts = pd.DataFrame(
        [
            # kg-native NCM: 5e9 kg native, 5e6 t base → q_mass (massa CASE column)
            {
                "code": "08012100",
                "reference_year": 2022,
                "total_qty_native": 5e9,
                "q_mass": 5e6,
                "q_vol": float("nan"),
                "family": "massa",
            },
            # t-native NCM in the same family (native == base)
            {
                "code": "44012200",
                "reference_year": 2022,
                "total_qty_native": 3e3,
                "q_mass": 3e3,
                "q_vol": float("nan"),
                "family": "massa",
            },
            {
                "code": "44071100",
                "reference_year": 2022,
                "total_qty_native": 7e6,
                "q_mass": float("nan"),
                "q_vol": 7e6,
                "family": "volume",
            },
            # two counts of different things: no yearly total may add them
            {"code": "2670", "reference_year": 2022, "q_count": 31.6e6, "family": "contagem"},
            {"code": "2685", "reference_year": 2022, "q_count": 3.74e9, "family": "contagem"},
        ]
    )
    out = seam._with_overview_quantities(overview, pts)
    assert float(out.loc[0, "q_mass"]) == 5_003_000.0  # t — never 5e9 + 3e3
    assert float(out.loc[0, "q_vol"]) == 7_000_000.0  # m³ — never blended with mass
    # heads + eggs is not a quantity: the overview carries no count at all
    assert "q_count" not in out.columns


# ── snapshot: a REAL per-(UF, year) frame backs the ano × UF heatmap ───────────


def _stub_snapshot_readers(seam, monkeypatch, *, uf_yearly, source):
    """Stub every gateway reader snapshot() touches with empty frames, except the
    year×UF reader under test which returns ``uf_yearly``."""
    empty = pd.DataFrame()
    for name in (
        "fetch_products",
        "fetch_quality_by_source",
        "fetch_product_timeseries",
        "fetch_quality_timeseries",
        "fetch_quality_by_product",
        "fetch_production_overview",
        "fetch_production_by_uf",
        "fetch_comex_overview",
        "fetch_comtrade_overview",
        "fetch_comex_by_uf",
    ):
        monkeypatch.setattr(seam.gateway, name, lambda *a, **k: empty)
    reader = (
        "fetch_production_by_uf_yearly" if source == "ibge_pevs" else "fetch_comex_by_uf_yearly"
    )
    monkeypatch.setattr(seam.gateway, reader, lambda *a, **k: uf_yearly)


def test_snapshot_exposes_real_uf_yearly_for_pevs(monkeypatch):
    seam = _seam()
    yearly = pd.DataFrame(
        [
            {
                "state_acronym": "PA",
                "state_name": "Pará",
                "region_abbrev": "N",
                "reference_year": 2020,
                "total_value": 1e6,
                "q_mass": 2e6,
                "q_vol": None,
            }
        ]
    )
    _stub_snapshot_readers(seam, monkeypatch, uf_yearly=yearly, source="ibge_pevs")
    out = seam.snapshot("ibge_pevs", {"currency": "BRL", "correction": "IPCA"})
    assert "uf_yearly" in out
    uy = out["uf_yearly"]
    assert list(uy["state_acronym"]) == ["PA"] and list(uy["reference_year"]) == [2020]


def test_snapshot_renames_comex_uf_yearly_value_column(monkeypatch):
    """The COMEX year×UF reader returns total_value_usd; snapshot() must rename it
    to total_value so the serializer/heatmap read the same field as PEVS/PAM."""
    seam = _seam()
    yearly = pd.DataFrame(
        [
            {
                "state_acronym": "SP",
                "state_name": "São Paulo",
                "region_abbrev": "SE",
                "reference_year": 2022,
                "total_value_usd": 9e6,
                "q_mass": 4e6,
                "q_vol": 0.0,
            }
        ]
    )
    _stub_snapshot_readers(seam, monkeypatch, uf_yearly=yearly, source="mdic_comex")
    out = seam.snapshot("mdic_comex", {})
    uy = out["uf_yearly"]
    assert "total_value" in uy.columns and "total_value_usd" not in uy.columns
    assert float(uy.loc[0, "total_value"]) == 9e6


def test_snapshot_comex_names_the_months_the_convention_cannot_value(monkeypatch):
    """v1.79.0: every COMEX screen but the three trade views sits on annual marts, whose
    build SUMs the months — the latest month without a deflator index vanished inside a
    "2026" total. The snapshot asks the monthly mart which months the convention cannot
    value (measured 2026-09-13: all 2.275 rows of August 2026 in IPCA)."""
    seam = _seam()
    _stub_snapshot_readers(seam, monkeypatch, uf_yearly=pd.DataFrame(), source="mdic_comex")
    pedidos: dict = {}
    monkeypatch.setattr(seam.gateway, "fetch_comex_seasonality_columns", lambda: _SEAS_COLS)
    monkeypatch.setattr(
        seam.gateway,
        "fetch_comex_value_gap_by_month",
        lambda **k: pedidos.update(k) or "meses",
    )
    out = seam.snapshot("mdic_comex", {"currency": "BRL", "correction": "IPCA"})
    assert out["value_gap_rows"] == "meses"
    assert pedidos == {"value_column": "val_real_ipca_brl"}

    # The declared US$ is never missing; and without the column in the monthly mart there is nothing
    # to ask.
    pedidos.clear()
    usd = seam.snapshot("mdic_comex", {"currency": "USD", "correction": "Nominal"})
    assert usd["value_gap_rows"] is None
    euro_ipca = seam.snapshot("mdic_comex", {"currency": "EUR", "correction": "IPCA"})
    assert euro_ipca["value_gap_rows"] is None
    assert pedidos == {}


def test_snapshot_ibge_names_the_years_the_convention_cannot_value(monkeypatch):
    """v1.80.0: the IBGE Gold deflates by the year's index (the mean of its months since
    v1.103.0), so where the index series does not reach, the whole year is valueless —
    PAM/PPM have no R$ · IPCA, the DEFAULT convention, in 1974–1979 (measured 2026-09-13).
    The snapshot asks the annual mart."""
    seam = _seam()
    _stub_snapshot_readers(seam, monkeypatch, uf_yearly=pd.DataFrame(), source="ibge_pevs")
    pedidos: list = []
    monkeypatch.setattr(
        seam.gateway,
        "fetch_annual_value_gap",
        lambda source, **k: pedidos.append((source, k)) or "anos",
    )
    out = seam.snapshot("ibge_pevs", {"currency": "BRL", "correction": "IPCA"})
    assert out["value_gap_rows"] == "anos"
    assert pedidos == [("ibge_pevs", {"value_column": "val_real_ipca_brl"})]

    # R$ without correction is the currency IBGE declares in — never missing, nothing to ask.
    pedidos.clear()
    assert (
        seam.snapshot("ibge_pevs", {"currency": "BRL", "correction": "Nominal"})["value_gap_rows"]
        is None
    )
    assert pedidos == []


def test_snapshot_asks_the_other_corrections_only_when_there_is_a_gap(monkeypatch):
    """v1.81.0: IGP-DI, ingested from 1974, reaches the PAM/PPM years IPCA cannot. The note
    names it only after ASKING the data — so the snapshot fetches the other corrections'
    gaps, in the same currency, and only when the convention actually has a hole."""
    seam = _seam()
    _stub_snapshot_readers(seam, monkeypatch, uf_yearly=pd.DataFrame(), source="ibge_pevs")
    lacuna = pd.DataFrame(
        [
            {"reference_year": 1979, "rows_without_value": 9, "rows_with_value": 0},
            {"reference_year": 1980, "rows_without_value": 0, "rows_with_value": 9},
        ]
    )
    pedidos: list = []

    def leitor(source, value_column):
        pedidos.append(value_column)
        return lacuna if value_column == "val_real_ipca_brl" else f"alt:{value_column}"

    monkeypatch.setattr(seam.gateway, "fetch_annual_value_gap", leitor)
    out = seam.snapshot("ibge_pevs", {"currency": "BRL", "correction": "IPCA"})
    assert out["value_gap_alternatives"] == {
        "IGP-M": "alt:val_real_igpm_brl",
        "IGP-DI": "alt:val_real_igpdi_brl",
    }
    assert pedidos == ["val_real_ipca_brl", "val_real_igpm_brl", "val_real_igpdi_brl"]

    # With no gap, no further question.
    sem_lacuna = lacuna.assign(rows_without_value=0, rows_with_value=9)
    assert seam._value_gap_alternatives("ibge_pevs", "val_real_ipca_brl", sem_lacuna) == {}
    # The nominal one (the euro before 1999, which no index fills) and COMEX stay out.
    assert seam._value_gap_alternatives("ibge_pevs", "val_yearfx_eur", lacuna) == {}
    assert seam._value_gap_alternatives("mdic_comex", "val_real_ipca_brl", lacuna) == {}
    assert seam._value_gap_alternatives("ibge_pevs", "val_real_ipca_brl", None) == {}


# ── snapshot: the server-side flow (export/import) filter ──────────────────────


def _capture_flow_readers(seam, monkeypatch):
    """Stub the snapshot's trade readers; each records the `flow` kwarg it got."""
    empty = pd.DataFrame()
    captured = {}

    def spy(name):
        def _fn(*a, **k):
            captured[name] = k.get("flow", "MISSING")
            return empty

        return _fn

    for name in (
        "fetch_products",
        "fetch_quality_by_source",
        "fetch_quality_timeseries",
        "fetch_quality_by_product",
    ):
        monkeypatch.setattr(seam.gateway, name, lambda *a, **k: empty)
    for name in (
        "fetch_product_timeseries",
        "fetch_comex_overview",
        "fetch_comex_by_uf",
        "fetch_comex_by_uf_yearly",
    ):
        monkeypatch.setattr(seam.gateway, name, spy(name))
    return captured


def test_snapshot_threads_flow_to_every_trade_reader(monkeypatch):
    """A picked direction reaches all four COMEX snapshot readers, so the overview,
    per-product series and per-UF map stay mutually consistent under the filter."""
    seam = _seam()
    captured = _capture_flow_readers(seam, monkeypatch)
    seam.snapshot("mdic_comex", {"currency": "USD", "correction": "Nominal"}, {"flow": "import"})
    assert captured["fetch_product_timeseries"] == "import"
    assert captured["fetch_comex_overview"] == "import"
    assert captured["fetch_comex_by_uf"] == "import"
    assert captured["fetch_comex_by_uf_yearly"] == "import"


def test_snapshot_flow_all_and_absent_resolve_to_none(monkeypatch):
    """'all' and an absent flow both → None (sum every flow), so an unfiltered
    request is byte-identical to before the param existed."""
    seam = _seam()
    conv = {"currency": "USD", "correction": "Nominal"}

    captured = _capture_flow_readers(seam, monkeypatch)
    seam.snapshot("mdic_comex", conv, {"flow": "all"})
    assert captured["fetch_comex_overview"] is None

    captured = _capture_flow_readers(seam, monkeypatch)
    seam.snapshot("mdic_comex", conv, None)
    assert captured["fetch_comex_overview"] is None


# ── geo_yearly: basket-scoped per-(UF, year) cube ──────────────────────────────


def test_geo_yearly_pushes_basket_down_to_production_reader(monkeypatch):
    """geo_yearly threads the active basket into the by-UF-yearly reader so the
    returned (UF × year) cube is narrowed to the selected products (the snapshot's
    ufYearly is all-products; this is what makes the map/hero basket-aware)."""
    seam = _seam()
    captured = {}
    yearly = pd.DataFrame(
        [
            {
                "state_acronym": "PA",
                "state_name": "Pará",
                "region_abbrev": "N",
                "reference_year": 2021,
                "total_value": 5e6,
                "q_mass": 1e6,
                "q_vol": None,
            }
        ]
    )

    def fake(*a, **k):
        captured.update(k)
        return yearly

    monkeypatch.setattr(seam.gateway, "fetch_production_by_uf_yearly", fake)
    out = seam.geo_yearly(
        "ibge_pevs", {"currency": "BRL", "correction": "IPCA"}, {"basket": ["3405"]}
    )
    assert list(out["state_acronym"]) == ["PA"]
    assert captured["product_codes"] == ("3405",)  # basket pushed down to the query
    assert captured["source"] == "ibge_pevs"


def test_geo_yearly_renames_comex_value_column(monkeypatch):
    """COMEX's year×UF reader returns total_value_usd; geo_yearly renames it to
    total_value so the shared _uf_yearly serializer reads the same field as PEVS."""
    seam = _seam()
    yearly = pd.DataFrame(
        [
            {
                "state_acronym": "MT",
                "state_name": "Mato Grosso",
                "region_abbrev": "CO",
                "reference_year": 2022,
                "total_value_usd": 7e6,
                "q_mass": 2e6,
                "q_vol": 0.0,
            }
        ]
    )
    monkeypatch.setattr(seam.gateway, "fetch_comex_by_uf_yearly", lambda *a, **k: yearly)
    out = seam.geo_yearly("mdic_comex", {"currency": "USD", "correction": "Nominal"}, None)
    assert "total_value" in out.columns and "total_value_usd" not in out.columns
    assert float(out.loc[0, "total_value"]) == 7e6


def test_geo_yearly_threads_flow_to_comex_reader(monkeypatch):
    """A picked direction reaches the COMEX by-(UF, year) cube reader — so a product
    basket's map/hero stays consistent with the flow-filtered snapshot. The audit M2
    gap was the cube summing every flow while the snapshot honoured the direction."""
    seam = _seam()
    captured = {}

    def fake(*a, **k):
        captured["flow"] = k.get("flow", "MISSING")
        return pd.DataFrame(
            {"state_acronym": ["PA"], "reference_year": [2022], "total_value_usd": [1.0]}
        )

    monkeypatch.setattr(seam.gateway, "fetch_comex_by_uf_yearly", fake)
    seam.geo_yearly("mdic_comex", {"currency": "USD", "correction": "Nominal"}, {"flow": "export"})
    assert captured["flow"] == "export"


def test_geo_yearly_flow_all_and_absent_resolve_to_none(monkeypatch):
    """'all'/absent flow → None (sum every flow), so an unfiltered basket cube is
    byte-identical to before the flow param threaded through."""
    seam = _seam()
    captured = {}

    def fake(*a, **k):
        captured["flow"] = k.get("flow", "MISSING")
        return pd.DataFrame()

    monkeypatch.setattr(seam.gateway, "fetch_comex_by_uf_yearly", fake)
    seam.geo_yearly("mdic_comex", {"currency": "USD", "correction": "Nominal"}, {"flow": "all"})
    assert captured["flow"] is None
    seam.geo_yearly("mdic_comex", {"currency": "USD", "correction": "Nominal"}, None)
    assert captured["flow"] is None


def test_geo_yearly_none_for_banco_without_geo_grain():
    """COMTRADE is country-pair (no UF) → geo_yearly returns None (the route then
    serializes { ufYearly: [] } and the client keeps its national series)."""
    seam = _seam()
    assert seam.geo_yearly("un_comtrade", {}, None) is None


# ── value label: Comtrade imports are CIF, not FOB ─────────────────────────────


def test_effective_value_column_states_both_valuation_bases_for_comtrade():
    seam = _seam()
    from embrapa_dashboard.webapi.registries import banco_by_id

    # US$-nominal request: the FOB/CIF basis is stated in the label, but the figure
    # IS in the requested currency (the real year-FX US$ column).
    col, label = seam.effective_value_column(
        banco_by_id("un_comtrade"), {"currency": "USD", "correction": "Nominal"}
    )
    assert col == "val_yearfx_usd"
    assert "FOB" in label and "CIF" in label  # exports FOB / imports CIF
    col, label = seam.effective_value_column(
        banco_by_id("mdic_comex"), {"currency": "USD", "correction": "Nominal"}
    )
    assert col == "val_yearfx_usd"
    assert "FOB" in label  # COMEX serves FOB for both flows


def test_effective_value_column_trade_serves_real_brl_eur_columns():
    """A BRL/EUR request on a trade banco now serves the REAL year-FX column the
    mart carries (no more client-side mock FX cross-conversion). The label keeps the
    customs FOB/CIF valuation-basis note so the researcher knows the US$ origin."""
    seam = _seam()
    from embrapa_dashboard.webapi.registries import banco_by_id

    # BRL · Nominal → the real year-FX BRL column.
    col, label = seam.effective_value_column(
        banco_by_id("mdic_comex"), {"currency": "BRL", "correction": "Nominal"}
    )
    assert col == "val_yearfx_brl"
    assert "R$" in label and "FOB" in label
    # EUR · IPCA → the real deflated EUR column.
    col, label = seam.effective_value_column(
        banco_by_id("un_comtrade"), {"currency": "EUR", "correction": "IPCA"}
    )
    assert col == "val_real_ipca_eur"
    assert "€" in label and "FOB" in label and "CIF" in label
    # The route default (BRL · Nominal since v1.88.0, no explicit currency) resolves to
    # the real year-FX BRL column — NOT the old USD hard-lock.
    col, label = seam.effective_value_column(banco_by_id("mdic_comex"), {})
    assert col == "val_yearfx_brl"


def test_effective_value_column_trade_falls_back_for_unmodelled_combo():
    """USD × IGP-M is omitted from the allowlist (no val_real_igpm_usd served), so a
    trade request for it falls back to the same correction in BRL — a REAL column,
    never a mock conversion — and the label flags the substitution + FOB/CIF basis."""
    seam = _seam()
    from embrapa_dashboard.webapi.registries import banco_by_id

    col, label = seam.effective_value_column(
        banco_by_id("un_comtrade"), {"currency": "USD", "correction": "IGP-M"}
    )
    assert col == "val_real_igpm_brl"
    assert "indisponível" in label and "FOB" in label and "CIF" in label


# ── COMEX Sankey: exports only (import rows run country→UF, not UF→country) ────


def test_flow_data_comex_filters_to_exports(monkeypatch):
    seam = _seam()
    recorded = {}

    def fake_flows(year_start=None, year_end=None, ncm_codes=(), flow=None, uf_codes=(), **_k):
        recorded["flow"] = flow
        return pd.DataFrame(
            [
                {
                    "origin_code": "PA",
                    "origin_name": "Pará",
                    "dest_code": "156",
                    "dest_name": "China",
                    "value_usd": 1e6,
                }
            ]
        )

    monkeypatch.setattr(seam.gateway, "fetch_comex_flows", fake_flows)
    out = seam.flow_data("mdic_comex")
    assert recorded["flow"] == "export"
    assert out is not None and not out["links"].empty


def test_flow_data_threads_basket_and_year_window(monkeypatch):
    """A non-None summary (basket + period) reaches the gateway flow reader as
    ncm_codes + year_start/year_end — the bug was the summary being discarded so
    a filtered request returned the unscoped flows."""
    seam = _seam()
    recorded = {}

    cols = ["origin_code", "origin_name", "dest_code", "dest_name", "value_usd"]

    def fake_flows(year_start=None, year_end=None, ncm_codes=(), flow=None, uf_codes=(), **_k):
        recorded.update(year_start=year_start, year_end=year_end, ncm_codes=ncm_codes)
        return pd.DataFrame(columns=cols)

    monkeypatch.setattr(seam.gateway, "fetch_comex_flows", fake_flows)
    seam.flow_data(
        "mdic_comex",
        {"basket": ["0801", "0802"], "startDate": "2018", "endDate": "2022"},
    )
    assert recorded["ncm_codes"] == ("0801", "0802")
    assert recorded["year_start"] == 2018
    assert recorded["year_end"] == 2022


def test_flow_data_comex_threads_uf_filter(monkeypatch):
    """The active origin-UF (``states``) selection reaches the COMEX flow reader as
    ``uf_codes`` — the audit gap was the UF dimension being dropped on the trade
    origin readers."""
    seam = _seam()
    recorded = {}
    cols = ["origin_code", "origin_name", "dest_code", "dest_name", "value_usd"]

    def fake_flows(year_start=None, year_end=None, ncm_codes=(), flow=None, uf_codes=(), **_k):
        recorded.update(uf_codes=uf_codes)
        return pd.DataFrame(columns=cols)

    monkeypatch.setattr(seam.gateway, "fetch_comex_flows", fake_flows)
    seam.flow_data("mdic_comex", {"states": ["PA", "SP"]})
    assert recorded["uf_codes"] == ("PA", "SP")


def test_flow_data_comex_no_uf_filter_passes_empty(monkeypatch):
    """No ``states`` selection → empty ``uf_codes`` tuple (no UF filter — the
    existing 'empty = unfiltered' convention)."""
    seam = _seam()
    recorded = {}
    cols = ["origin_code", "origin_name", "dest_code", "dest_name", "value_usd"]

    def fake_flows(year_start=None, year_end=None, ncm_codes=(), flow=None, uf_codes=(), **_k):
        recorded.update(uf_codes=uf_codes)
        return pd.DataFrame(columns=cols)

    monkeypatch.setattr(seam.gateway, "fetch_comex_flows", fake_flows)
    seam.flow_data("mdic_comex", {"basket": ["0801"]})
    assert recorded["uf_codes"] == ()


def test_flow_data_comtrade_ignores_uf_filter(monkeypatch):
    """COMTRADE's origin is a reporter country (no UF column), so its flow reader
    takes no ``uf_codes`` — a UF selection must NOT reach it (it would error / be
    meaningless). The frontend surfaces the not-applicable note instead."""
    seam = _seam()
    recorded = {}
    cols = ["origin_code", "origin_name", "dest_code", "dest_name", "value_usd"]

    def fake_flows(year_start=None, year_end=None, cmd_codes=(), **kwargs):
        recorded["called"] = True
        recorded["kwargs"] = kwargs
        return pd.DataFrame(columns=cols)

    monkeypatch.setattr(seam.gateway, "fetch_comtrade_flows", fake_flows)
    # No TypeError despite an active states filter: the seam never forwards uf_codes
    # to the COMTRADE reader (whose signature has none).
    out = seam.flow_data("un_comtrade", {"states": ["PA", "SP"]})
    assert recorded.get("called") and out is not None


def test_partner_data_comex_threads_uf_filter(monkeypatch):
    """The active UF (``states``) selection narrows the COMEX partner ranking via
    ``uf_codes``; empty = unfiltered."""
    seam = _seam()
    recorded = {}

    def fake_partners(
        year_start=None,
        year_end=None,
        ncm_codes=(),
        uf_codes=(),
        flow=None,
        rank_by="value",
        value_column="val_yearfx_usd",
        with_price_base=False,
    ):
        recorded.update(
            uf_codes=uf_codes, rank_by=rank_by, flow=flow, with_price_base=with_price_base
        )
        return pd.DataFrame(columns=["partner_code", "partner_name", "total_value"])

    monkeypatch.setattr(seam.gateway, "fetch_comex_partners", fake_partners)
    seam.partner_data("mdic_comex", {"states": ["PA"]})
    assert recorded["uf_codes"] == ("PA",)
    # The ranking asks for the price base of the column it sums (v1.105.0).
    assert recorded["with_price_base"] is True
    recorded.clear()
    seam.partner_data("mdic_comex", {"basket": ["0801"]})
    assert recorded["uf_codes"] == ()
    # rank_by defaults to value and is threaded to the reader
    recorded.clear()
    seam.partner_data("mdic_comex", {}, rank_by="price")
    assert recorded["rank_by"] == "price"


def test_partner_data_sums_the_column_the_conventions_resolve(monkeypatch):
    """The ranking reads the currency × correction the strip shows (v1.77.0).

    Before it both readers always summed nominal US$: Acre × castanha-do-pará showed Peru
    at US$ 78 mi under "Correção IPCA", which is to the dollar the nominal export+import
    sum (77,65 + 0,56, measured in serving_comex_annual 2026-09-12)."""
    seam = _seam()
    recorded = {}

    def fake(**k):
        recorded.update(k)
        return pd.DataFrame()

    # A non-US$ column can have a gap: the seam measures it at the monthly grain (v1.78.0).
    monkeypatch.setattr(seam.gateway, "fetch_comex_seasonality_columns", lambda: _SEAS_COLS)
    monkeypatch.setattr(seam.gateway, "fetch_comex_value_gap", lambda **k: pd.DataFrame())

    monkeypatch.setattr(seam.gateway, "fetch_comex_partners", fake)
    monkeypatch.setattr(seam.gateway, "fetch_comtrade_partners", fake)

    out = seam.partner_data("mdic_comex", {}, conv={"currency": "USD", "correction": "IPCA"})
    assert recorded["value_column"] == "val_real_ipca_usd"
    assert out["value_column"] == "val_real_ipca_usd"
    assert "IPCA" in out["value_label"] and "US$" in out["value_label"]

    # A combo the mart lacks falls back to R$ — and the payload says which column it
    # summed, so the serializer's unit follows the fallback instead of the request.
    out = seam.partner_data("mdic_comex", {}, conv={"currency": "USD", "correction": "IGP-M"})
    assert out["value_column"] == recorded["value_column"] == "val_real_igpm_brl"

    seam.partner_data("un_comtrade", {}, conv={"currency": "EUR", "correction": "Nominal"})
    assert recorded["value_column"] == "val_yearfx_eur"

    # No convention → the customs-native reading, for direct callers.
    assert seam.partner_data("mdic_comex", {})["value_column"] == "val_yearfx_usd"


def test_flow_data_sums_the_column_the_conventions_resolve(monkeypatch):
    """The Sankey reads the currency × correction the strip shows (v1.77.0) — before it,
    both flow readers summed nominal US$ under any convention."""
    seam = _seam()
    recorded = {}

    def fake(**k):
        recorded.update(k)
        return pd.DataFrame()

    # A non-US$ column can have a gap: the seam measures it at the monthly grain (v1.78.0).
    monkeypatch.setattr(seam.gateway, "fetch_comex_seasonality_columns", lambda: _SEAS_COLS)
    monkeypatch.setattr(seam.gateway, "fetch_comex_value_gap", lambda **k: pd.DataFrame())

    monkeypatch.setattr(seam.gateway, "fetch_comex_flows", fake)
    monkeypatch.setattr(seam.gateway, "fetch_comtrade_flows", fake)

    out = seam.flow_data("mdic_comex", {}, conv={"currency": "BRL", "correction": "IPCA"})
    assert recorded["value_column"] == out["value_column"] == "val_real_ipca_brl"
    assert recorded["flow"] == "export"  # the COMEX Sankey stays exports-only
    assert "IPCA" in out["value_label"] and "R$" in out["value_label"]

    seam.flow_data("un_comtrade", {}, conv={"currency": "USD", "correction": "IPCA"})
    assert recorded["value_column"] == "val_real_ipca_usd"

    assert seam.flow_data("mdic_comex", {})["value_column"] == "val_yearfx_usd"


def test_partner_data_comtrade_ignores_uf_filter(monkeypatch):
    """COMTRADE partner reader has no origin-UF column, so a UF selection never
    reaches it (the frontend surfaces not-applicable)."""
    seam = _seam()
    recorded = {}

    def fake_partners(year_start=None, year_end=None, cmd_codes=(), rank_by="value", **kwargs):
        recorded["called"] = True
        recorded["kwargs"] = kwargs
        return pd.DataFrame(columns=["partner_code", "partner_name", "value_usd"])

    monkeypatch.setattr(seam.gateway, "fetch_comtrade_partners", fake_partners)
    seam.partner_data("un_comtrade", {"states": ["PA"]})
    assert recorded.get("called")


def test_productivity_threads_year_window_to_gateway(monkeypatch):
    """ViewProductivity's period filter reaches fetch_productivity as
    year_start/year_end — previously the summary was ignored, so a year window
    left the yield/area trajectory unchanged."""
    seam = _seam()
    recorded = {}

    monkeypatch.setattr(
        seam.gateway,
        "fetch_products",
        lambda banco_id: pd.DataFrame([{"code": "2713", "name": "Café"}]),
    )

    def fake_productivity(
        product_code, source="ibge_pam", year_start=None, year_end=None, uf_codes=()
    ):
        recorded.update(
            product_code=product_code,
            source=source,
            year_start=year_start,
            year_end=year_end,
            uf_codes=uf_codes,
        )
        return pd.DataFrame(columns=["reference_year", "state_acronym"])

    monkeypatch.setattr(seam.gateway, "fetch_productivity", fake_productivity)
    out = seam.productivity("ibge_pam", "2713", {"startDate": "2010", "endDate": "2020"})
    assert out is not None and out["active"] == "2713"
    assert recorded["product_code"] == "2713"
    assert recorded["year_start"] == 2010
    assert recorded["year_end"] == 2020


def test_productivity_carries_the_unit_family_of_the_active_crop(monkeypatch):
    """The serializer needs the crop's family to say fruits/ha for a COUNTED crop (abacaxi,
    coco-da-baía) and kg/ha for a mass. The seam reads it off the products frame."""
    seam = _seam()
    monkeypatch.setattr(
        seam.gateway,
        "fetch_products",
        lambda banco_id: pd.DataFrame(
            [
                {"code": "40124", "name": "Soja", "family": "massa"},
                {"code": "40092", "name": "Abacaxi", "family": "contagem"},
            ]
        ),
    )
    monkeypatch.setattr(
        seam.gateway,
        "fetch_productivity",
        lambda *a, **k: pd.DataFrame(columns=["reference_year", "state_acronym"]),
    )
    soja = seam.productivity("ibge_pam", "40124")
    abacaxi = seam.productivity("ibge_pam", "40092")
    assert soja["active_family"] == "massa"
    assert abacaxi["active_family"] == "contagem"
    assert {c["code"]: c["family"] for c in abacaxi["crops"]} == {
        "40124": "massa",
        "40092": "contagem",
    }


# ── exp_price: a year without weight is a gap (None), never value ÷ 1 ──────────


def _export_price_halves(rows):
    """A stand-in for ``seam_base._export_price_halves``: the frame the SQL returns, one row
    per year — the value of every shipment and the two halves of the price, which exist
    together or not at all (``sql._priced_pair``), and the weight of every shipment
    (``total_qty``, v1.108.40). A row of four takes the priced weight for that total, as when
    every weighed shipment also has a value."""
    cols = ["reference_year", "total_value", "priced_value", "priced_qty", "total_qty"]
    df = pd.DataFrame([r if len(r) == 5 else (*r, r[3]) for r in rows], columns=cols)
    return lambda codes, uf_codes, year_start, year_end: df


def _export_price_halves_cpi(rows, lidos=None, **colunas):
    """A stand-in for ``seam_base._export_price_halves_cpi`` (v1.108.44), the Cruzamento's export
    price corrected by the CPI-U: the frame of :func:`_export_price_halves`, plus any extra
    column given (the coverage pair, the price base). ``lidos`` collects each call's arguments."""
    df = _export_price_halves(rows)((), (), None, None)
    for nome, valores in colunas.items():
        df[nome] = valores

    def ler(uf_codes, year_start, year_end, price_base):
        if lidos is not None:
            lidos.append((uf_codes, year_start, year_end, price_base))
        return df.copy()

    return ler


def test_cross_points_exp_price_emits_none_when_weight_missing(monkeypatch):
    seam = _seam()
    # 2021: the shipments have a value and no weight, so no row carries both measures.
    monkeypatch.setattr(
        _base(),
        "_export_price_halves_cpi",
        _export_price_halves_cpi([(2020, 5e9, 5e9, 1e9), (2021, 6e9, None, None)]),
    )
    pts, base, gap = seam._cross_points("mdic_comex", "exp_price", 2020, 2021, "US$/kg")
    assert pts == [
        {"y": 2020, "v": 5.0, "pricedShare": 1.0},
        {"y": 2021, "v": None, "pricedShare": None},
    ]
    # The mart predates the base columns here (conftest: no schema), so no month is named,
    # and a frame without the coverage pair names no gap either.
    assert base is None and gap is None


# ── an absent VALUE is a gap, not a zero (v1.92.3) ─────────────────────────────
# `float(r.value or 0)` turned a NULL year sum into 0 before any division. No year is NULL
# in COMEX/COMTRADE today, so these pin the construction, not a live defect.


def test_exp_price_is_a_gap_when_the_value_is_absent(monkeypatch):
    seam = _seam()
    # The weight exists and the value does not: no row carries both measures.
    monkeypatch.setattr(
        _base(), "_export_price_halves_cpi", _export_price_halves_cpi([(2020, None, None, None)])
    )
    # Was {"v": 0.0}: a price of US$ 0/kg for a year with no measured value.
    pts, _, _ = seam._cross_points("mdic_comex", "exp_price", 2020, 2020, "US$/kg")
    assert pts == [{"y": 2020, "v": None, "pricedShare": None}]


def test_exp_price_names_the_value_its_shipments_leave_out(monkeypatch):
    """The year's price is over the shipments with both measures, and ``pricedShare`` says
    how much of the year's value they hold: 3 of 4 US$ bi here, so 75%."""
    seam = _seam()
    monkeypatch.setattr(
        _base(), "_export_price_halves_cpi", _export_price_halves_cpi([(2022, 4e9, 3e9, 1e9)])
    )
    pts, _, _ = seam._cross_points("mdic_comex", "exp_price", 2022, 2022, "US$/kg")
    assert pts == [{"y": 2022, "v": 3.0, "pricedShare": 0.75}]


def test_cross_series_point_is_a_gap_when_the_value_is_absent(monkeypatch):
    seam = _seam()
    df = pd.DataFrame(
        [{"reference_year": 2020, "value": 2e9}, {"reference_year": 2021, "value": None}]
    )
    monkeypatch.setattr(seam.gateway, "fetch_cross_series", lambda *a, **k: df)
    pts, _, _ = seam._cross_points("mdic_comex", "exp_value", 2020, 2021, "US$ bi")
    assert pts == [{"y": 2020, "v": 2.0}, {"y": 2021, "v": None}]


# ── the trade of the Cruzamento, corrected by the US CPI-U (v1.108.44) ─────────
# Decided on 2026-12-05 ("corrigir sempre"): the Cruzamento compares years, so every money
# series there is corrected by the index of its own currency. Until v1.108.44 the trade series
# and the export price were in the dollars of each year, under the legend "valores nominais".

_OUTUBRO = {"price_base_month": "2026-10-01", "price_base_fx_date": None}


def test_cross_trade_value_is_read_corrected_by_the_cpi_and_dated(monkeypatch):
    seam = _seam()
    lidos = []

    def ler(metric, **k):
        lidos.append((metric, k))
        return pd.DataFrame(
            [
                {
                    "reference_year": 2024,
                    "value": 7e9,
                    "total_usd": 6e9,
                    "unvalued_usd": None,
                    **_OUTUBRO,
                },
                {
                    "reference_year": 2025,
                    "value": 7.2e9,
                    "total_usd": 6.6e9,
                    "unvalued_usd": None,
                    **_OUTUBRO,
                },
            ]
        )

    monkeypatch.setattr(seam.gateway, "fetch_cross_series", ler)
    pts, base, gap = seam._cross_points(
        "mdic_comex", "exp_value", 2024, 2025, "US$ bi", (), "val_real_cpi_usd"
    )
    assert lidos == [
        (
            "mdic_comex:exp_value",
            {
                "year_start": 2024,
                "year_end": 2025,
                "uf_codes": (),
                "value_column": "val_real_cpi_usd",
                "with_price_base": True,
            },
        )
    ]
    assert pts == [{"y": 2024, "v": 7.0}, {"y": 2025, "v": 7.2}]
    assert base == {"column": "val_real_cpi_usd", "month": "2026-10", "fxDate": None}
    assert gap is None  # every year whole: no declared US$ left without a corrected value


def test_cross_trade_weight_stays_a_quantity_with_no_base(monkeypatch):
    """The export weight has no currency: read in its own column, at no month's prices, even
    if a frame came back carrying a base."""
    seam = _seam()
    lidos = []

    def ler(metric, **k):
        lidos.append(k)
        return pd.DataFrame([{"reference_year": 2025, "value": 1.8e11, **_OUTUBRO}])

    monkeypatch.setattr(seam.gateway, "fetch_cross_series", ler)
    pts, base, gap = seam._cross_points("mdic_comex", "exp_weight", 2025, 2025, "mil t")
    assert lidos[0]["value_column"] is None and lidos[0]["with_price_base"] is False
    assert pts == [{"y": 2025, "v": 180000.0}]
    assert base is None and gap is None


def test_cross_value_gap_names_the_declared_trade_with_no_corrected_value():
    """The latest COMEX month can land before its CPI-U: Gold leaves its corrected value NULL,
    and the year's corrected sum covers the other months only. The gap says which years, which
    of them only in part, how much of each year's declared US$, and the years with value."""
    cross = _cross()
    df = pd.DataFrame(
        [
            {"reference_year": 2025, "value": 70.0, "total_usd": 66.0, "unvalued_usd": None},
            # 2026: 10 of the 66 declared US$ have no CPI-U yet; the rest is corrected.
            {"reference_year": 2026, "value": 60.0, "total_usd": 66.0, "unvalued_usd": 10.0},
            # 2027: a January with no CPI-U at all — declared, never corrected.
            {"reference_year": 2027, "value": None, "total_usd": 5.0, "unvalued_usd": 5.0},
        ]
    )
    assert cross._value_gap(df, "value") == {
        "years": [2026, 2027],
        "partial": [2026],
        "shares": {"2026": 10.0 / 66.0, "2027": 1.0},
        "valuedRange": [2025, 2026],
    }
    # A measured zero left out is nothing left out; and a read with no coverage pair (the
    # declared US$ itself) has no gap to name.
    df["unvalued_usd"] = [0.0, 0.0, None]
    assert cross._value_gap(df, "value") is None
    assert cross._value_gap(df.drop(columns=["unvalued_usd", "total_usd"]), "value") is None
    assert cross._value_gap(None, "value") is None


def test_cross_value_gap_with_no_corrected_year_at_all():
    """The index not ingested at all (the foreign-inflation gate off): every year is a whole
    gap, and the range with value is empty, which the screen reads as 'not in the base yet'."""
    df = pd.DataFrame(
        [
            {"reference_year": y, "value": None, "total_usd": 1.0, "unvalued_usd": 1.0}
            for y in (2024, 2025)
        ]
    )
    assert _cross()._value_gap(df, "value") == {
        "years": [2024, 2025],
        "partial": [],
        "shares": {"2024": 1.0, "2025": 1.0},
        "valuedRange": [None, None],
    }


def test_cross_exp_price_reads_the_cpi_halves_dated_and_names_its_gap(monkeypatch):
    """The export price of the Cruzamento divides the CPI-corrected value by the weight of the
    same shipments, carries the CPI's base month, and names a month with no CPI-U yet in the
    declared US$ — while the price stays a price over the rows it divides."""
    seam, base = _seam(), _base()
    lidos = []
    monkeypatch.setattr(
        seam.gateway, "fetch_table_columns", lambda *a: seam.gateway.sqlbuild.PRICE_BASE_COLUMNS
    )
    monkeypatch.setattr(
        base,
        "_export_price_halves_cpi",
        _export_price_halves_cpi(
            [(2025, 9e9, 9e9, 3e9), (2026, 6e9, 6e9, 2e9)],
            lidos,
            total_usd=[8e9, 6e9],
            unvalued_usd=[None, 1.5e9],
            price_base_month=["2026-10-01", "2026-10-01"],
            price_base_fx_date=[None, None],
        ),
    )
    pts, pb, gap = seam._cross_points("mdic_comex", "exp_price", 2025, 2026, "US$/kg", ("PA",))
    assert lidos == [(("PA",), 2025, 2026, True)]  # the base asked for once the mart has it
    assert pts == [
        {"y": 2025, "v": 3.0, "pricedShare": 1.0},
        {"y": 2026, "v": 3.0, "pricedShare": 1.0},
    ]
    assert pb == {"column": "val_real_cpi_usd", "month": "2026-10", "fxDate": None}
    assert gap == {
        "years": [2026],
        "partial": [2026],
        "shares": {"2026": 0.25},
        "valuedRange": [2025, 2026],
    }


def test_cross_series_payload_carries_the_value_gap(monkeypatch):
    seam = _seam()
    _served_coverage(monkeypatch, seam)
    gap = {"years": [2026], "partial": [2026], "shares": {"2026": 0.1}, "valuedRange": [1997, 2026]}
    monkeypatch.setattr(
        _cross(), "_cross_points", lambda *a, **k: ([{"y": 2026, "v": 1.0}], None, gap)
    )
    out = seam.cross_series("mdic_comex", "exp_value", 2026, 2026)
    assert out["valueGap"] == gap and out["valueColumn"] == "val_real_cpi_usd"


def test_market_share_mirror_and_coefficient_keep_the_metric_own_column(monkeypatch):
    """Only the Cruzamento compares years. `_xyear` (market share, the trade mirror, the export
    coefficient) divides or sets side by side two series of ONE year, where inflation cancels,
    and names the metric's own column: the declared US$, or the weight."""
    base = _base()
    lidos = []

    def ler(metric, **k):
        lidos.append((metric, k.get("value_column"), k.get("with_price_base", False)))
        return pd.DataFrame([{"reference_year": 2020, "value": 1.0}])

    monkeypatch.setattr(base.gateway, "fetch_cross_series", ler)
    for metric in (
        "mdic_comex:exp_value",
        "un_comtrade:world_exp",
        "un_comtrade:partner_exp",
        "mdic_comex:exp_weight",
    ):
        base._xyear(metric, ("0801",))
    assert lidos == [
        ("mdic_comex:exp_value", "val_yearfx_usd", False),
        ("un_comtrade:world_exp", "val_yearfx_usd", False),
        ("un_comtrade:partner_exp", "val_yearfx_usd", False),
        ("mdic_comex:exp_weight", None, False),
    ]


def test_xyear_leaves_an_absent_year_out_instead_of_storing_zero(monkeypatch):
    base = _base()
    df = pd.DataFrame(
        [
            {"reference_year": 2020, "value": 5.0},
            {"reference_year": 2021, "value": None},
            {"reference_year": 2022, "value": float("nan")},
            {"reference_year": 2023, "value": 0.0},  # a MEASURED zero stays
        ]
    )
    monkeypatch.setattr(base.gateway, "fetch_cross_series", lambda *a, **k: df)
    assert base._xyear("mdic_comex:exp_value", ()) == {2020: 5.0, 2023: 0.0}


def test_market_share_skips_a_year_with_no_brazilian_value(monkeypatch):
    """The consumer the `_xyear` change protects: a year with no COMEX value used to reach
    `pct_present(0, world)` and publish a 0% share for a year nobody measured."""
    cross = _cross()
    base = _base()
    frames = {
        "mdic_comex:exp_value": pd.DataFrame(
            [{"reference_year": 2020, "value": 1e9}, {"reference_year": 2021, "value": None}]
        ),
        "un_comtrade:world_exp": pd.DataFrame(
            [{"reference_year": 2020, "value": 4e9}, {"reference_year": 2021, "value": 4e9}]
        ),
    }
    monkeypatch.setattr(base.gateway, "fetch_cross_series", lambda metric, **k: frames[metric])
    monkeypatch.setattr(cross, "_world_latest_complete_year", lambda: None)
    series = cross._market_share_series(("0801",), ("0801",))
    assert [(p["y"], p["share"]) for p in series] == [(2020, 25.0)]


# ── cross producers: no codes for a needed source → honest empty, never the ────
# unscoped ALL-commodities totals (empty codes mean "no filter" to the readers)


def _no_codes_catalog(mod, monkeypatch):
    # `mod` is the seam_base module (the shared toolkit the cross/curation readers
    # resolve produto_catalog/_codes/_xyear through), so a single patch reaches
    # both the direct calls and the indirect _codes -> produto_catalog chain.
    monkeypatch.setattr(
        mod,
        "produto_catalog",
        lambda: {"manicoba": {"name": "Maniçoba", "pevs": ["9"], "comex": [], "comtrade": []}},
    )
    monkeypatch.setattr(
        mod,
        "_xyear",
        lambda metric, codes, uf_codes=(): pytest.fail("must not query the unscoped totals"),
    )


def test_market_share_empty_for_commodity_without_codes(monkeypatch):
    seam = _seam()
    _no_codes_catalog(_base(), monkeypatch)
    out = seam.market_share("manicoba")
    assert out == {"unit": "US$ bi", "series": [], "by_product": []}


def test_trade_mirror_empty_for_commodity_without_codes(monkeypatch):
    seam = _seam()
    _no_codes_catalog(_base(), monkeypatch)
    out = seam.trade_mirror("manicoba")
    assert out == {"unit": "US$ bi", "series": [], "discrepancy": []}


def test_price_spread_empty_for_commodity_without_comex_codes(monkeypatch):
    seam = _seam()
    _no_codes_catalog(_base(), monkeypatch)
    monkeypatch.setattr(_cross(), "_is_mass_basis", lambda cid: True)  # mass PEVS side
    out = seam.price_spread("manicoba")
    assert out == {"unit": "US$/kg", "series": []}


def test_export_coefficient_sem_codigos_recusa_sem_consultar_os_totais(monkeypatch):
    """With no codes, the refusal is honest AND cheap.

    The GUARD that matters stays the same: an empty code list means "no filter" to the
    readers, so querying that way would sum the WHOLE bancos. What changed in v1.58.0 is the
    shape of the refusal — an empty payload left "—" in every KPI, without saying whether
    data was missing or something broke; now it comes out with the reason.
    """
    seam = _seam()
    _no_codes_catalog(_base(), monkeypatch)
    monkeypatch.setattr(_cross(), "_is_mass_basis", lambda cid: True)
    monkeypatch.setattr(
        _cross().gateway,
        "fetch_production_by_uf_yearly",
        lambda **kw: pytest.fail("must not query the unscoped totals"),
    )
    out = seam.export_coefficient("manicoba")
    assert out == {
        "unit": "mil t",
        "incompatible": True,
        "incompatibleReason": "sem-ncm",
        "by_uf": [],
        "national": {},
        "timeseries": [],
        "states": [],
    }


def test_export_coefficient_sem_ncm_recusa_com_motivo(monkeypatch):
    """PAM-only agrupamento with no customs match: a refusal WITH A REASON.

    The family gate now reads both production surveys, so café and cana-de-açúcar — which
    exist only in PAM (abacaxi was a third until v1.100.0) — reach this view. Neither has an
    NCM in the cross-reference: with no numerator there is no coefficient, and returning the
    empty payload left the screen with "—" everywhere, indistinguishable from a failure.
    """
    seam = _seam()
    monkeypatch.setattr(_cross(), "_is_mass_basis", lambda cid: True)
    monkeypatch.setattr(
        _base(),
        "produto_catalog",
        lambda: {
            "cafe": {"name": "Café", "pevs": [], "pam": ["40139"], "comex": [], "comtrade": []}
        },
    )
    out = seam.export_coefficient("cafe")
    assert out["incompatible"] is True
    # The REASON, not just the refusal: 'familia' would say the ratio is dimensionally
    # impossible, which would be false — mass ÷ mass is fine, what is missing is the data.
    assert out["incompatibleReason"] == "sem-ncm"


# ── trade mirror: a linha dos parceiros respeita o teto de cobertura ───────────


def test_trade_mirror_parceiros_ausentes_alem_do_teto_de_cobertura(monkeypatch):
    """Partners lag by 1–2 years; past the ceiling the row is ABSENT, not low.

    EXTERNAL ANCHOR, measured in production 2026-09-08: 2025 carried US$ 21,3 bi from partners
    against US$ 63,2 bi from MDIC — a third, drawn as a collapse beside two complete lines.
    It is not a drop in trade, it is a report that has not arrived yet. It is the same ceiling
    that `market_share` already applied, in the neighbouring perspectiva.
    """
    seam = _seam()
    monkeypatch.setattr(
        _base(),
        "produto_catalog",
        lambda: {"c": {"name": "C", "comex": ["1201"], "comtrade": ["120100"]}},
    )

    def fake_xyear(metric, codes, uf_codes=()):
        return {
            "mdic_comex:exp_value": {2024: 64e9, 2025: 63.2e9},
            "un_comtrade:exp_value": {2024: 64e9, 2025: 63.2e9},
            "un_comtrade:partner_exp": {2024: 63.7e9, 2025: 21.3e9},
        }[metric]

    monkeypatch.setattr(_base(), "_xyear", fake_xyear)
    monkeypatch.setattr(_cross(), "_world_latest_complete_year", lambda: 2024)
    out = seam.trade_mirror("c")
    por_ano = {d["y"]: d for d in out["series"]}
    assert por_ano[2024]["partners"] == pytest.approx(63.7)
    assert por_ano[2025]["partners"] is None, "o ano incompleto foi desenhado como queda"
    # The two COMPLETE sources stay intact in the same year — the cap applies only to the
    # row that depends on third parties.
    assert por_ano[2025]["mdic"] == pytest.approx(63.2)
    assert por_ano[2025]["comtrade"] == pytest.approx(63.2)


# ── valor agregado: the predominant level needs a total ────────────────────────


def test_value_added_predominant_recusa_sem_valor_total():
    """`total = point["totalV"] or 1` masked the denominator.

    With the `or 1`, the fraction became a MULTIPLICATION by 100: a year with levels present
    and the value all zeroed came out as "Nível predominante: X · 0,0% do valor", declaring a
    winner over nothing. It is the Python twin of the `|| 1` swept out of the frontend, in
    the form the regex did not cover — an assignment on one line, the division on the next.
    """
    from embrapa_dashboard.webapi import seam_attribute_engineering as sae

    zerado = {"levels": {"bruto": {"v": 0.0}, "processado": {"v": 0.0}}, "totalV": 0.0}
    assert sae._value_added_predominant(zerado) is None

    # And the normal path still gives the real fraction.
    normal = {"levels": {"bruto": {"v": 30.0}, "processado": {"v": 70.0}}, "totalV": 100.0}
    out = sae._value_added_predominant(normal)
    assert out["level"] == "processado"
    assert out["shareV"] == pytest.approx(70.0)

    # With no level at all, there is no predominant one either.
    assert sae._value_added_predominant({"levels": {}, "totalV": 0.0}) is None


# ── market share: the world share only compares PAIRED produtos ────────────────


def test_market_share_sem_filtro_usa_so_os_agrupamentos_pareados(monkeypatch):
    """With no filter, it divided ALL of COMEX by ALL of COMTRADE.

    The ratio is between two SOURCES, and only means something over the same universe of
    produtos at both ends. The `by_product` loop just below already applied that rule per
    agrupamento; the unfiltered series did not. Measured in production 2026-09-08: açaí and
    cupuaçu have an NCM with no HS match, and their exports went into the numerator with
    nothing in the denominator — 0,0015% of it in 2021, IMMATERIAL today. The rule matters
    for the day an agrupamento with no HS side is large.
    """
    seam = _seam()
    monkeypatch.setattr(
        _base(),
        "produto_catalog",
        lambda: {
            "pareado": {"name": "Pareado", "comex": ["1201"], "comtrade": ["120100"]},
            "so_comex": {"name": "Só COMEX", "comex": ["20079921"], "comtrade": []},
        },
    )
    vistos = {}

    def fake_series(comex_codes, comtrade_codes):
        vistos["comex"] = tuple(comex_codes)
        vistos["comtrade"] = tuple(comtrade_codes)
        return []

    monkeypatch.setattr(_cross(), "_market_share_series", fake_series)
    monkeypatch.setattr(_cross(), "_market_share_latest", lambda *a: None)
    seam.market_share(None)
    # The COMEX-only NCM stays out of the numerator; and neither side goes empty, which
    # would mean "no filter" and return the totals of the whole banco.
    assert vistos == {"comex": ("1201",), "comtrade": ("120100",)}
    assert "20079921" not in vistos["comex"], "o agrupamento sem lado HS entrou no numerador"


# ── price spread: the PORTEIRA side also needs codes ───────────────────────────


def test_price_spread_sem_codigos_de_producao_recusa_em_vez_de_ler_o_banco_inteiro(
    monkeypatch,
):
    """The defect that v1.58.0 made reachable, and that v1.60.0 closes.

    The FOB side was guarded against "empty codes = no filter"; the farm-gate side was not.
    When the family gate started reading both production surveys, soja and milho — which have
    no PEVS side — reached this view and began to show the implied price of ALL of PEVS as
    if it were their own.

    EXTERNAL ANCHOR, measured in production 2026-09-07: soja and milho showed the SAME
    "preço de porteira" (US$ 0,019/kg in 2020, 0,021 in 2021, 0,024 in 2022) — two different
    products with the same number is the signature of the unfiltered read — and from it came
    a markup of 18,85× for soja, entirely fabricated.
    """
    seam = _seam()
    monkeypatch.setattr(_cross(), "_is_mass_basis", lambda cid: True)
    monkeypatch.setattr(
        _base(),
        "produto_catalog",
        lambda: {
            "sem_producao": {
                "name": "Sem produção",
                "pevs": [],
                "pam": [],
                "comex": ["12010010"],
                "comtrade": [],
            }
        },
    )
    monkeypatch.setattr(
        _cross(),
        "_gate_price_by_year",
        lambda *a, **k: pytest.fail("leu um banco de produção sem códigos"),
    )
    out = seam.price_spread("sem_producao")
    assert out == {"unit": "US$/kg", "series": []}


def test_price_spread_le_a_PAM_quando_o_agrupamento_e_de_lavoura(monkeypatch):
    """Soja has a PAM side and no PEVS one: its farm-gate price exists, and comes from PAM."""
    seam = _seam()
    monkeypatch.setattr(_cross(), "_is_mass_basis", lambda cid: True)
    monkeypatch.setattr(
        _base(),
        "produto_catalog",
        lambda: {
            "soja": {
                "name": "Soja",
                "pevs": [],
                "pam": ["40124"],
                "comex": ["12010010"],
                "comtrade": [],
            }
        },
    )
    vistos = {}

    priced = _base().PricedYear

    def fake_gate(pevs_codes, pam_codes, uf_codes=()):
        vistos["pevs"] = tuple(pevs_codes)
        vistos["pam"] = tuple(pam_codes)
        return {2020: priced(0.35, 350.0, 350.0)}

    monkeypatch.setattr(_cross(), "_gate_price_by_year", fake_gate)
    monkeypatch.setattr(
        _cross(), "_fob_price_by_year", lambda ncms, uf=(): {2020: priced(0.42, 84.0, 105.0)}
    )
    out = seam.price_spread("soja")
    assert vistos == {"pevs": (), "pam": ("40124",)}
    assert out["series"] == [
        {
            "y": 2020,
            "fob": 0.42,
            "gate": 0.35,
            "spread": pytest.approx(0.07),
            "markup": pytest.approx(1.2),
            "fobPricedShare": pytest.approx(0.8),
            "gatePricedShare": pytest.approx(1.0),
        }
    ]


# ── export coefficient: the denominator sums the TWO production surveys ────────

_UF_NOMES = {
    "AC": ("Acre", "N"),
    "CE": ("Ceará", "NE"),
    "DF": ("Distrito Federal", "CO"),
    "PA": ("Pará", "N"),
    "RJ": ("Rio de Janeiro", "SE"),
    "RO": ("Rondônia", "N"),
    "SP": ("São Paulo", "SE"),
}


def _settings_padrao(monkeypatch):
    """The default Settings, no ``.env`` read: CI has no ``.env``."""
    monkeypatch.setattr(
        _cross(), "get_settings", lambda: Settings(_env_file=None, gcp_project_id="p")
    )


def _tabelas_do_catalogo(*, pevs=(), pam=(), comex=(), comtrade=(), tabelas=None) -> dict:
    """The ``_tabelas`` registry of a catalog entry, as ``seam_base.produto_catalog`` builds
    it from the bridge: each code in the table the catalog registers it in.

    By default each code gets the table it has in the real catalog — a silvicultura code
    (``silvicultura_product_codes``) the 291, any other PEVS code the 289, PAM the 5457,
    COMEX ``ncm``, COMTRADE ``hs`` — and ``tabelas`` overrides it per code,
    ``{código: (tabela, ...)}`` (a code registered in BOTH tables of the PEVS)."""
    s = Settings(_env_file=None, gcp_project_id="p")
    silvicultura = set(s.silvicultura_product_codes_list)
    tabelas = tabelas or {}

    def _da_pevs(code):
        return (s.silvicultura_table_id,) if code in silvicultura else (s.ibge_table_id,)

    padrao = {
        "pevs": _da_pevs,
        "pam": lambda code: (s.pam_table_id,),
        "comex": lambda code: (s.comex_table_id,),
        "comtrade": lambda code: (s.comtrade_table_id,),
    }
    codigos = {"pevs": pevs, "pam": pam, "comex": comex, "comtrade": comtrade}
    return {
        src: {str(c): list(tabelas.get(str(c), padrao[src](str(c)))) for c in codes}
        for src, codes in codigos.items()
    }


def _catalogo_coef(monkeypatch, *, pevs, pam, comex=("08013100",), tabelas=None):
    """One mass agrupamento ``x`` with the given codes per banco, each code registered in the
    table :func:`_tabelas_do_catalogo` gives it (``tabelas`` overrides it per code)."""
    _settings_padrao(monkeypatch)
    monkeypatch.setattr(_cross(), "_is_mass_basis", lambda cid: True)
    catalogo = {
        "x": {
            "name": "X",
            "pevs": list(pevs),
            "pam": list(pam),
            "comex": list(comex),
            "comtrade": [],
            _base()._TABELAS: _tabelas_do_catalogo(
                pevs=pevs, pam=pam, comex=comex, tabelas=tabelas
            ),
        }
    }
    monkeypatch.setattr(_base(), "produto_catalog", lambda: catalogo)


def _gold_producao(monkeypatch, linhas):
    """Fake ``gateway.fetch_production_by_uf_yearly`` over a Gold given as
    ``{(código, tabela): {uf: {ano: mil t}}}``.

    A (UF, ano) without an entry has NO row, as SIDRA's '...' leaves it; ``None`` is a row
    without quantity. Returns the reads, each ``(source, códigos, tabela)``.
    """
    chamadas = []

    def fake(**kw):
        codes = tuple(kw["product_codes"])
        chamadas.append((kw["source"], codes, kw["tabela"]))
        assert len(codes) == 1, "o coeficiente lê UM código por vez"
        assert kw["value_column"] == "qty_base"
        return pd.DataFrame(
            [
                {
                    "state_acronym": uf,
                    "state_name": _UF_NOMES[uf][0],
                    "region_abbrev": _UF_NOMES[uf][1],
                    "reference_year": y,
                    "total_value": None if q is None else q * 1e3,  # mil t -> t (qty_base)
                }
                for uf, anos in linhas.get((codes[0], kw["tabela"]), {}).items()
                for y, q in anos.items()
            ]
        )

    monkeypatch.setattr(_cross().gateway, "fetch_production_by_uf_yearly", fake)
    return chamadas


def _linhas_por_uf(por_uf):
    """The frame of the exports-by-UF reader for ``{uf: kg | None}``: None is a NULL weight,
    and a UF outside ``_UF_NOMES`` is a COMEX pseudo-code, with no state name."""
    return pd.DataFrame(
        [
            {
                "state_acronym": uf,
                "state_name": _UF_NOMES.get(uf, ("", None))[0],
                "region_abbrev": _UF_NOMES.get(uf, ("", None))[1],
                "total_weight_kg": kg,
            }
            for uf, kg in (por_uf or {}).items()
        ],
        columns=["state_acronym", "state_name", "region_abbrev", "total_weight_kg"],
    )


def _gold_exportacao(monkeypatch, por_ano, por_uf=None):
    """Fake exports of "Brasil": ``por_ano`` ``{ano: kg}`` for the country's series,
    ``por_uf`` ``{uf: kg}`` for the cumulative. Returns the windows the cumulative read asked
    for. A recorte reads its own series too, from the same rows: :func:`_comex`."""
    janelas = []

    def fake_xyear(metric, codes, uf_codes=(), *, rule=None):
        assert not uf_codes, "a recorte reads its own series: use _comex"
        return _base().XYear(dict(por_ano), frozenset(), False)

    def fake_uf(**kw):
        janelas.append((kw["year_start"], kw["year_end"]))
        # The export coefficient is window-CUMULATIVE — never the snapshot's latest-year
        # scoping, which would make it a single-year ratio (FINDING #1/#11).
        assert kw["flow"] == "export" and kw["latest_year_only"] is False
        # Always the read of "Brasil", which a recorte filters (v1.108.41).
        assert tuple(kw["uf_codes"]) == ()
        return _linhas_por_uf(por_uf)

    monkeypatch.setattr(_base(), "_xyear_census", fake_xyear)
    monkeypatch.setattr(_cross().gateway, "fetch_comex_by_uf", fake_uf)
    return janelas


def _comex(monkeypatch, por_uf_ano):
    """Fake COMEX exports from ``{uf: {ano: kg | None}}``: one row per (UF, year), None a NULL
    weight, summed as BigQuery sums them — NULLs skipped, a sum of NULLs only is NULL.

    Every reader of the coefficient sees the SAME rows (v1.108.41): the series of a scope (the
    country, no UF; a recorte, its UFs) through the real ``seam_base._xyear``, which drops a
    NULL year, the rows of that series before it does, and the exports by UF over a window.
    Returns the reads, in order: ``("serie", ufs)`` for the series reader and ``("por_uf",
    (y0, y1), ufs)``.

    Every read of one scope's series must be the SAME call, codes and any extra argument
    included (the key of its cache), or the fake fails: a second read of a scope under another
    key is a second query in production, not a cache hit. The reads are recorded without the
    extra arguments, so that one added to the reader (``value_column``, #641) changes no test as
    long as every caller passes it alike.
    """
    leituras = []
    chaves: dict = {}

    def soma(valores):
        medidos = [v for v in valores if v is not None]
        return sum(medidos) if medidos else None

    def fake_serie(metric, codes=(), uf_codes=(), **extra):
        assert metric == "mdic_comex:exp_weight"
        ufs, chave = tuple(uf_codes), (tuple(codes), tuple(sorted(extra.items())))
        assert chaves.setdefault(ufs, chave) == chave, (
            f"the series of {ufs or 'Brasil'} read under two cache keys: {chaves[ufs]}, {chave}"
        )
        leituras.append(("serie", ufs))
        anos: dict = {}
        for uf, por_ano in por_uf_ano.items():
            if not uf_codes or uf in uf_codes:
                for y, kg in por_ano.items():
                    anos.setdefault(y, []).append(kg)
        return pd.DataFrame(
            [{"reference_year": y, "value": soma(v)} for y, v in sorted(anos.items())],
            columns=["reference_year", "value"],
        )

    def fake_por_uf(**kw):
        assert kw["flow"] == "export" and kw["latest_year_only"] is False
        y0, y1 = kw["year_start"], kw["year_end"]
        leituras.append(("por_uf", (y0, y1), tuple(kw["uf_codes"])))
        return _linhas_por_uf(
            {
                uf: soma([kg for y, kg in por_ano.items() if y0 <= y <= y1])
                for uf, por_ano in por_uf_ano.items()
                if (not kw["uf_codes"] or uf in kw["uf_codes"])
                and any(y0 <= y <= y1 for y in por_ano)
            }
        )

    monkeypatch.setattr(_cross().gateway, "fetch_cross_series", fake_serie)
    monkeypatch.setattr(_cross().gateway, "fetch_comex_by_uf", fake_por_uf)
    return leituras


def test_export_coefficient_soma_pevs_e_pam_no_denominador(monkeypatch):
    """The defect: all exports divided by a FRACTION of the production.

    EXTERNAL ANCHOR, measured in production 2026-09-07: castanha-de-caju has 204.065 t in
    PEVS (extraction from native forest) and 5.291.686 t in PAM (lavoura) — 96% of the
    production was left out. The numerator cannot be split the same way: the cashew NCMs are
    08013100 "com casca" and 08013200 "sem casca", a distinction of PROCESSING, and
    `serving_comex_annual` has no column for productive origin. Result on the screen: 736,2%
    nationally and 1.408.727,8% in Ceará, which plants 409 mil t and extracts ~0.
    """
    _catalogo_coef(monkeypatch, pevs=["3404"], pam=["40143"])
    chamadas = _gold_producao(
        monkeypatch,
        {("3404", "289"): {"CE": {2000: 0.204}}, ("40143", "5457"): {"CE": {2000: 5.292}}},
    )
    # 2,0e6 kg = 2,0 mil t exportadas (o leitor converte kg -> mil t dividindo por 1e6).
    _gold_exportacao(monkeypatch, {2000: 2.0e6}, {"CE": 2.0e6})

    out = _seam().export_coefficient("x")

    # BOTH surveys were read, each with the codes of ITS OWN banco, and each code in the table
    # the catalog registers it in: 3404 is extração (289). Until v1.108.65 every PEVS code was
    # also read in the silvicultura (291), the other half of the survey.
    assert sorted(chamadas) == [
        ("ibge_pam", ("40143",), "5457"),
        ("ibge_pevs", ("3404",), "289"),
    ]
    # E o coeficiente saiu sobre a SOMA (0,204 + 5,292 = 5,496 mil t) → 36,4%.
    # Sobre a PEVS sozinha daria 980,4%: a mesma ordem de grandeza do defeito real.
    assert out["timeseries"] == [{"y": 2000, "v": pytest.approx(100 * 2.0 / 5.496, rel=1e-9)}]
    assert out["timeseries"][0]["v"] < 100.0, "coeficiente ainda calculado só sobre a PEVS"


def test_export_coefficient_agrupamento_sem_lado_pam_nao_consulta_a_pam(monkeypatch):
    """Carvão vegetal and castanha-do-pará exist only in PEVS (`pam: []` in the catalog).

    An EMPTY code list means "no filter" to the readers, so querying PAM that way would sum
    all 11 lavouras into the denominator of an extractive produto — swapping an incomplete
    denominator for an inflated one is no fix.
    """
    _catalogo_coef(monkeypatch, pevs=["3433"], pam=[], comex=["44021000"])
    chamadas = _gold_producao(monkeypatch, {("3433", "289"): {"PA": {2000: 10.0}}})
    _gold_exportacao(monkeypatch, {2000: 1e6}, {"PA": 1e6})

    out = _seam().export_coefficient("x")
    assert [c for c in chamadas if c[0] == "ibge_pam"] == [], "a PAM foi consultada — como?"
    # 1e6 kg = 1,0 mil t over 10,0 mil t → 10%, identical to the previous behaviour.
    assert out["timeseries"] == [{"y": 2000, "v": pytest.approx(10.0)}]


def test_export_coef_by_uf_devolve_as_duas_metades_que_somam_o_total(monkeypatch):
    """The composition is separable and goes to the screen; the RATIO is not and stays one.

    Splitting the denominator into two ratios would give "all exports ÷ only the extração"
    and "all ÷ only the lavoura" — both are the defect itself, under another label.
    """
    cross = _cross()
    componentes = [
        cross._Componente("pevs", "289", {"CE": {2000: 0.043}}, {"CE": ("Ceará", "NE")}),
        cross._Componente("pam", "5457", {"CE": {2000: 409.055}}, {"CE": ("Ceará", "NE")}),
    ]
    _gold_exportacao(monkeypatch, {}, {"CE": 2.0e8})

    (ce,) = cross._export_coef_by_uf(componentes, ("08013100",), 2000, 2000)
    assert ce["productionExtractive"] == pytest.approx(0.043)  # 43 t -> mil t
    assert ce["productionCrop"] == pytest.approx(409.055)
    assert ce["production"] == pytest.approx(ce["productionExtractive"] + ce["productionCrop"])
    # And the coefficient comes out of the SUM: 200 mil t / 409,098 mil t ≈ 48,9%, not the
    # 1.408.727,8% that the PEVS alone produced in Ceará.
    assert ce["coefPct"] == pytest.approx(100 * 200.0 / 409.098, rel=1e-6)
    assert ce["coefPct"] < 100.0
    assert ce["missing"] == []


def test_export_coefficient_producao_por_tabela_separa_a_extracao_e_a_silvicultura(monkeypatch):
    """Carvão vegetal: a PEVS half of TWO tables, 3433 in the extração (289) and 3455 in the
    silvicultura (291), which the composition draws apart since v1.108.53
    (``productionByTable``). ANCHOR, measured on prod 2026-12-07: of the 165.307,4 mil t of
    1997–2025, 36.793,9 are the extração and 128.513,5 the silvicultura; AP's silvicultura is a
    zero in every year (SIDRA '-'), a measured 0, never an absence.

    The figures by table add up to the half; they are None exactly where the halves are (a UF
    refused, a pseudo-code); the keys are the tables of ``side_tables``; and a recorte of one UF
    carries its row of "Brasil", by table too, with a total equal to it.
    """
    _catalogo_coef(monkeypatch, pevs=["3433", "3455"], pam=[], comex=["44029000"])
    _gold_producao(
        monkeypatch,
        {
            ("3433", "289"): {
                "PA": {2000: 5.0, 2001: 5.1},
                "SP": {2000: 0.3, 2001: 0.2},
                "AC": {2000: 1.0, 2001: 1.0},
            },
            ("3455", "291"): {"PA": {2000: 1.0, 2001: 1.2}, "SP": {2000: 0.0, 2001: 0.0}},
        },
    )
    _comex(monkeypatch, {"PA": {2000: 1e6, 2001: 1e6}, "ND": {2000: 5e5}})
    out = _seam().export_coefficient("x")
    assert out["side_tables"] == {"pevs": ["289", "291"], "pam": []}
    nat = out["national"]
    assert nat["productionByTable"] == {"289": pytest.approx(12.6), "291": pytest.approx(2.2)}
    assert set(nat["productionByTable"]) == {t for ts in out["side_tables"].values() for t in ts}
    assert sum(nat["productionByTable"].values()) == pytest.approx(nat["productionExtractive"])
    linhas = {u["uf"]: u for u in out["by_uf"]}
    assert linhas["PA"]["productionByTable"] == {
        "289": pytest.approx(10.1),
        "291": pytest.approx(2.2),
    }
    # A measured zero (SIDRA '-') is a 0.0 under its table, never an absence.
    assert linhas["SP"]["productionByTable"] == {"289": pytest.approx(0.5), "291": 0.0}
    # None exactly where the halves are: AC has no silvicultura (refused), ND is no UF.
    assert linhas["AC"]["productionByTable"] is None and linhas["ND"]["productionByTable"] is None
    for uf, linha in linhas.items():
        assert (linha["productionByTable"] is None) == (linha["productionExtractive"] is None), uf
        if linha["productionByTable"] is not None:
            assert sum(linha["productionByTable"].values()) == pytest.approx(
                linha["productionExtractive"]
            ), uf
    recorte = _seam().export_coefficient("x", ("PA",))
    assert recorte["by_uf"] == [linhas["PA"]]
    assert recorte["national"]["productionByTable"] == {
        t: pytest.approx(v) for t, v in linhas["PA"]["productionByTable"].items()
    }


def test_export_coef_producao_por_tabela_de_pesquisa_de_uma_tabela_e_a_metade_ate_o_bit(
    monkeypatch,
):
    """Where a survey has one table — the PAM always; the PEVS of every mass agrupamento but
    carvão vegetal — that table's figure IS the half: the same terms summed in the same order,
    the same float (==, not approx), in "Brasil", in each row and in a recorte. The screen draws
    those 11 agrupamentos from ``productionByTable`` since v1.108.53, and a figure off in its last
    bit could round apart from the half it replaces. Two codes in the PAM table, and decimals
    that do not add exactly in binary, make the order matter: summed by UF row instead, the PAM
    of "Brasil" here would be 1642.62 and not 1642.6200000000001."""
    _catalogo_coef(monkeypatch, pevs=["3404"], pam=["40143", "40144"])
    anos = range(2000, 2004)
    _gold_producao(
        monkeypatch,
        {
            ("3404", "289"): {"CE": {y: 0.1 for y in anos}, "PA": {y: 0.7 for y in anos}},
            ("40143", "5457"): {"CE": {y: 0.2 for y in anos}, "PA": {y: 0.3 for y in anos}},
            ("40144", "5457"): {"CE": {y: 409.055 for y in anos}, "PA": {y: 1.1 for y in anos}},
        },
    )
    _comex(monkeypatch, {"CE": {y: 2e5 for y in anos}})
    for escopo in ((), ("CE",)):
        out = _seam().export_coefficient("x", escopo)
        assert out["side_tables"] == {"pevs": ["289"], "pam": ["5457"]}, escopo
        for linha in [out["national"], *out["by_uf"]]:
            por_tabela = linha["productionByTable"]
            assert set(por_tabela) == {"289", "5457"}, escopo
            assert por_tabela["289"] == linha["productionExtractive"], escopo
            assert por_tabela["5457"] == linha["productionCrop"], escopo


# ── export coefficient: by-UF/national restricted to the common year window ────


def test_export_coefficient_aligns_by_uf_window_to_common_years(monkeypatch):
    """PEVS starts in 1986 but COMEX in 1997 — the cumulative by-UF/national
    ratios must cover the SAME window the timeseries intersects, or coefPct is
    systematically understated."""
    _catalogo_coef(monkeypatch, pevs=["3405"], pam=[], comex=["08012100"])
    # The survey publishes EVERY year 1986–2000, as PEVS does: 10 mil t a year in PA.
    _gold_producao(monkeypatch, {("3405", "289"): {"PA": {y: 10.0 for y in range(1986, 2001)}}})
    # exp_weight (kg): years 1997/2000/2024; PA exported 2 mil t over the window.
    janelas = _gold_exportacao(monkeypatch, {1997: 2e9, 2000: 4e9, 2024: 1e9}, {"PA": 2e6})

    out = _seam().export_coefficient("x")

    # The export reader is bounded to the intersection window 1997–2000 (1986 excluded), and
    # the production is summed over the SAME years: 4 × 10 mil t, not PEVS's 15 years.
    assert janelas == [(1997, 2000)]
    assert [d["y"] for d in out["timeseries"]] == [1997, 2000]
    (pa,) = out["by_uf"]
    assert pa["production"] == pytest.approx(40.0)
    assert pa["coefPct"] == pytest.approx(5.0)  # 2 mil t / 40 mil t
    assert out["national"]["production"] == pytest.approx(40.0)


# ── export coefficient: the denominator's two absences (v1.108.41) ────────────


def test_export_coefficient_recusa_o_ano_que_uma_pesquisa_com_codigo_nao_publicou(monkeypatch):
    """The latest year, when one survey publishes before the other.

    EXTERNAL ANCHOR, measured in production 2026-09-07: castanha de caju has 0,20 mi t in
    PEVS and 5,29 mi t in PAM. In a year that only PEVS has published, summing what exists
    would divide all of the exports by the extração alone: the 736% that v1.58.0 fixed, back
    in a single year.
    """
    _catalogo_coef(monkeypatch, pevs=["3404"], pam=["40143"])
    _gold_producao(
        monkeypatch,
        {
            ("3404", "289"): {"CE": {y: 0.2 for y in range(1986, 2027)}},
            ("40143", "5457"): {"CE": {y: 5.0 for y in range(1988, 2026)}},
        },
    )
    janelas = _gold_exportacao(monkeypatch, {y: 1e6 for y in range(1997, 2027)}, {"CE": 1e6})
    out = _seam().export_coefficient("x")
    # What is missing travels as the table id; the screen writes "lavoura plantada (PAM)" from it.
    assert out["incomplete_years"] == [{"y": 2026, "missing": ["5457"]}]
    # Without the refusal, 2026 would be 1.0 ÷ 0.2 = 500%. The complete years stay on the sum.
    assert out["timeseries"][-1] == {"y": 2026, "v": None}
    assert out["timeseries"][-2] == {"y": 2025, "v": pytest.approx(100 * 1.0 / 5.2)}
    assert out["window"] == {"y0": 1997, "y1": 2025}
    assert janelas == [(1997, 2025)]


def test_export_coefficient_recusa_os_anos_antes_de_uma_pesquisa_comecar(monkeypatch):
    """Açaí entered PAM in 2015 and has been in PEVS since 1986 (measured in production
    2026-12-04). COMEX only carries it since 2018, so nothing is refused today; if it carried
    it earlier, the years up to 2014 would divide the exports by the extração alone."""
    _catalogo_coef(monkeypatch, pevs=["3403"], pam=["45982"])
    _gold_producao(
        monkeypatch,
        {
            ("3403", "289"): {"PA": {y: 0.2 for y in range(1986, 2026)}},
            ("45982", "5457"): {"PA": {y: 5.0 for y in range(2015, 2026)}},
        },
    )
    janelas = _gold_exportacao(monkeypatch, {y: 1e6 for y in range(2010, 2026)}, {"PA": 1e6})
    out = _seam().export_coefficient("x")
    assert out["incomplete_years"] == [{"y": y, "missing": ["5457"]} for y in range(2010, 2015)]
    assert [d["v"] for d in out["timeseries"][:5]] == [None] * 5
    assert out["window"] == {"y0": 2015, "y1": 2025}
    assert janelas == [(2015, 2025)]


def test_export_coefficient_por_codigo_recusa_o_ano_antes_de_um_componente_entrar(monkeypatch):
    """The criterion is per CODE and per table, not per survey (v1.108.41).

    The two carvão vegetal codes are in the SAME survey, in different tables: 3433 in the
    extração (289), 3455 in the silvicultura (291). If the silvicultura only carried carvão
    from 2005 on, "PEVS has the year" would hold from 1997 to 2004, and the coefficient of
    those years would divide the whole export by the extração alone. Per code, those years
    are missing from 3455 and are refused with the table id, which the screen translates.
    """
    _catalogo_coef(monkeypatch, pevs=["3433", "3455"], pam=[], comex=["44021000"])
    _gold_producao(
        monkeypatch,
        {
            ("3433", "289"): {"PA": {y: 4.0 for y in range(1997, 2011)}},
            ("3455", "291"): {"PA": {y: 6.0 for y in range(2005, 2011)}},
        },
    )
    janelas = _gold_exportacao(monkeypatch, {y: 1e6 for y in range(1997, 2011)}, {"PA": 1e6})
    out = _seam().export_coefficient("x")
    assert out["incomplete_years"] == [{"y": y, "missing": ["291"]} for y in range(1997, 2005)]
    # Per survey, 1997–2004 would be 1.0 ÷ 4.0 = 25%; the complete years are 1.0 ÷ 10.0.
    assert [d["v"] for d in out["timeseries"]] == [None] * 8 + [pytest.approx(10.0)] * 6
    assert out["window"] == {"y0": 2005, "y1": 2010}
    assert janelas == [(2005, 2010)]


def test_export_coefficient_o_acumulado_para_no_ano_que_falta_mesmo_sem_exportacao(monkeypatch):
    """A year with no export still puts the production in the cumulative's denominator:
    without the survey in that year, the cumulative would shrink just the same. The year cuts
    the window and becomes a gap in the series, so the screen can say why the cumulative
    starts after it."""
    _catalogo_coef(monkeypatch, pevs=["3405"], pam=[])
    anos = [y for y in range(1997, 2006) if y != 2001]
    _gold_producao(monkeypatch, {("3405", "289"): {"PA": {y: 10.0 for y in anos}}})
    janelas = _gold_exportacao(monkeypatch, {y: 1e6 for y in anos}, {"PA": 1e6})
    out = _seam().export_coefficient("x")
    assert out["incomplete_years"] == [{"y": 2001, "missing": ["289"]}]
    assert {"y": 2001, "v": None} in out["timeseries"]
    assert out["window"] == {"y0": 2002, "y1": 2005}
    assert janelas == [(2002, 2005)]


def test_export_coefficient_agrupamento_sem_lado_nao_recusa_ano_nenhum(monkeypatch):
    """The other absence, which is not a refusal: the agrupamento with no code in a survey
    (carvão vegetal has no PAM) has no such side, and the survey it does have is the whole
    denominator."""
    _catalogo_coef(monkeypatch, pevs=["3433", "3455"], pam=[], comex=["44021000"])
    chamadas = _gold_producao(
        monkeypatch,
        {
            ("3433", "289"): {"PA": {y: 4.0 for y in range(1986, 2026)}},
            ("3455", "291"): {"PA": {y: 6.0 for y in range(1986, 2026)}},
        },
    )
    janelas = _gold_exportacao(monkeypatch, {y: 1e6 for y in range(1997, 2026)}, {"PA": 1e6})
    out = _seam().export_coefficient("x")
    assert out["incomplete_years"] == []
    assert [d["v"] for d in out["timeseries"]] == [pytest.approx(10.0)] * 29
    assert out["window"] == {"y0": 1997, "y1": 2025}
    assert janelas == [(1997, 2025)]
    assert not [c for c in chamadas if c[0] == "ibge_pam"]


def test_export_coefficient_linha_sem_quantidade_no_recorte_e_recusa_nao_zero(monkeypatch):
    """The survey published the year for the country, but the recorte's row has no quantity.
    Gold keeps the row that has a value and no quantity; summing it as zero would say the
    state did not produce, and its coefficient would come out larger.

    Since v1.108.41 (decided 2026-12-05) the recorte keeps the country's window, which the year
    does not cut (CE has it): the recorte's production over it is incomplete, refused in its row
    and in its total, as the map of "Brasil" refuses the UF. Until then the window was the
    recorte's own, cut at the refused year (2002–2002)."""
    _catalogo_coef(monkeypatch, pevs=["3405"], pam=[])
    _gold_producao(
        monkeypatch,
        {
            ("3405", "289"): {
                "PA": {2000: 4.0, 2001: None, 2002: 5.0},
                "CE": {2000: 6.0, 2001: 12.0, 2002: 6.0},
            }
        },
    )
    _comex(monkeypatch, {"PA": {2000: 1e6, 2001: 1e6, 2002: 1e6}})
    out = _seam().export_coefficient("x", ("PA",))
    assert out["incomplete_years"] == [{"y": 2001, "missing": ["289"]}]
    assert [d["v"] for d in out["timeseries"]] == [pytest.approx(25.0), None, pytest.approx(20.0)]
    assert out["window"] == {"y0": 2000, "y1": 2002}
    (pa,) = out["by_uf"]
    assert pa["missing"] == [{"tabela": "289", "years": [2001]}]
    assert pa["production"] is None and pa["coefPct"] is None
    assert out["national"]["production"] is None and out["national"]["coefPct"] is None


def test_export_coefficient_sem_ano_completo_nao_le_o_acumulado(monkeypatch):
    """Every year refused: there is no window, and the cumulative is not even read. The
    series and the list of refused years stay in the payload, so the screen can say why there
    is no coefficient. A code with no row in any table is missing under the survey's name,
    the only one that can be given."""
    _catalogo_coef(monkeypatch, pevs=["3404"], pam=["40143"])
    _gold_producao(monkeypatch, {("3404", "289"): {"CE": {2026: 0.2}}})
    janelas = _gold_exportacao(monkeypatch, {2026: 1e6}, {"CE": 1e6})
    out = _seam().export_coefficient("x")
    assert out["incomplete_years"] == [{"y": 2026, "missing": ["pam"]}]
    assert out["timeseries"] == [{"y": 2026, "v": None}]
    assert out["window"] is None and out["by_uf"] == [] and out["national"] == {}
    assert janelas == []


# ── export coefficient: the per-UF path (v1.108.41) ───────────────────────────


def test_export_coefficient_recusa_a_uf_sem_um_componente_e_diz_o_que_falta(monkeypatch):
    """The rule of the two halves of a ratio, over time, per UF.

    ANCHOR, measured in production 2026-12-04: SIDRA marks '...' (no data) on the extração of
    castanha-de-caju in Rio de Janeiro in 2013–2015, and the UF with no row "produced ZERO" —
    an 18,07% coefficient over a denominator that was missing three years. Now the UF comes out
    with no production and no coefficient, and says what it lacks. The country keeps summing
    what IBGE published: there the year is not missing, because other UFs have it.
    """
    _catalogo_coef(monkeypatch, pevs=["3404"], pam=["40143"])
    _gold_producao(
        monkeypatch,
        {
            ("3404", "289"): {
                "CE": {y: 1.0 for y in range(2012, 2017)},
                "RJ": {2012: 0.01, 2016: 0.01},
            },
            ("40143", "5457"): {
                "CE": {y: 9.0 for y in range(2012, 2017)},
                "RJ": {y: 0.1 for y in range(2012, 2017)},
            },
        },
    )
    _gold_exportacao(monkeypatch, {y: 1e6 for y in range(2012, 2017)}, {"CE": 4e6, "RJ": 1e5})
    out = _seam().export_coefficient("x")
    assert out["incomplete_years"] == []
    assert out["window"] == {"y0": 2012, "y1": 2016}
    ce, rj = out["by_uf"]
    assert ce["missing"] == [] and ce["production"] == pytest.approx(50.0)
    assert ce["coefPct"] == pytest.approx(8.0)  # 4 mil t / 50 mil t
    assert rj["missing"] == [{"tabela": "289", "years": [2013, 2014, 2015]}]
    assert rj["production"] is None and rj["coefPct"] is None
    assert rj["productionExtractive"] is None and rj["productionCrop"] is None
    # The refused UF keeps its exports, and the country sums what IBGE published: CE's rows
    # (50) and RJ's (0.02 of extraction + 0.5 of crop), each UF counted once.
    assert rj["exportV"] == pytest.approx(0.1)
    assert out["national"]["production"] == pytest.approx(50.52)
    assert out["national"]["exportV"] == pytest.approx(4.1)
    assert out["national"]["ufs"] == 2


def test_export_coefficient_no_recorte_a_uf_e_a_do_mapa_recusada_na_janela_do_pais(monkeypatch):
    """With the UF chosen, the year it lacks is refused in the series (a gap), and the window
    stays the country's (decided 2026-12-05): the UF lacks the extração there, so its row is the
    one the map of "Brasil" shows, refused and named, and so is the recorte's total. Until
    v1.108.41 the window was the recorte's own, cut at its first refused year (2012–2012), where
    the UF was complete and "out of the cumulative" was true; it is not true any more."""
    _catalogo_coef(monkeypatch, pevs=["3404"], pam=["40143"])
    _gold_producao(
        monkeypatch,
        {
            ("3404", "289"): {"CE": {y: 1.0 for y in range(2012, 2017)}, "RJ": {2012: 0.01}},
            ("40143", "5457"): {"RJ": {y: 0.1 for y in range(2012, 2017)}},
        },
    )
    leituras = _comex(monkeypatch, {"RJ": {y: 1e5 for y in range(2012, 2017)}})
    out = _seam().export_coefficient("x", ("RJ",))
    assert out["incomplete_years"] == [{"y": y, "missing": ["289"]} for y in range(2013, 2017)]
    assert out["timeseries"][0] == {"y": 2012, "v": pytest.approx(100 * 0.1 / 0.11)}
    assert out["window"] == {"y0": 2012, "y1": 2016}
    assert ("por_uf", (2012, 2016), ()) in leituras
    (rj,) = out["by_uf"]
    assert rj["missing"] == [{"tabela": "289", "years": [2013, 2014, 2015, 2016]}]
    assert rj["production"] is None and rj["coefPct"] is None
    brasil = {u["uf"]: u for u in _seam().export_coefficient("x")["by_uf"]}
    assert rj == brasil["RJ"]
    assert out["national"]["production"] is None and out["national"]["coefPct"] is None


def _componentes_carvao():
    """Carvão vegetal, abridged: the extração (289) and the silvicultura (291), PA complete,
    AC with no silvicultura in either year, RJ with no extração in 2001 (SIDRA '...')."""
    cross = _cross()
    nomes = {uf: _UF_NOMES[uf] for uf in ("AC", "PA", "RJ")}
    return [
        cross._Componente(
            "pevs",
            "289",
            {"AC": {2000: 1.0, 2001: 1.0}, "PA": {2000: 5.0, 2001: 5.0}, "RJ": {2000: 0.5}},
            nomes,
        ),
        cross._Componente(
            "pevs", "291", {"PA": {2000: 1.0, 2001: 1.0}, "RJ": {2000: 0.1, 2001: 0.1}}, nomes
        ),
    ]


def test_export_coef_by_uf_uf_que_nao_exportou_tem_0_exato_com_a_producao_incompleta(
    monkeypatch,
):
    """Decided 2026-12-05 ("manter 0%"): zero over any production is zero.

    ANCHOR, measured on prod 2026-12-05: in carvão vegetal, 12 of the 13 UFs with an
    incomplete production exported nothing in 1997–2025. Refusing their production refuses no
    ratio, so their coefficient is 0.0 and only the production is None, named in ``missing``.
    RJ exported 0,28 t over an incomplete production: that ratio would come out larger than it
    is, and it stays refused.
    """
    cross = _cross()
    _gold_exportacao(monkeypatch, {}, {"PA": 1.2e6, "RJ": 280.0})
    ac, pa, rj = cross._export_coef_by_uf(_componentes_carvao(), ("44029000",), 2000, 2001)
    assert ac == {
        "uf": "AC",
        "name": "Acre",
        "region": "N",
        "production": None,
        "productionExtractive": None,
        "productionCrop": None,
        "productionByTable": None,
        "exportV": 0.0,
        "coefPct": 0.0,
        "missing": [{"tabela": "291", "years": [2000, 2001]}],
    }
    # A 0.0, not a None the screen would paint as "—": the decision is a figure.
    assert ac["coefPct"] is not None
    assert pa["missing"] == [] and pa["production"] == pytest.approx(12.0)
    assert pa["coefPct"] == pytest.approx(10.0)  # 1,2 mil t / 12 mil t
    assert rj["missing"] == [{"tabela": "289", "years": [2001]}]
    assert rj["exportV"] == pytest.approx(0.00028)
    assert rj["production"] is None and rj["coefPct"] is None
    # The country still sums what IBGE published, the 0% UF's 2 mil t included, and the
    # exports of every row: nothing about the national figure changed.
    nacional = cross._export_coef_national([ac, pa, rj], _componentes_carvao(), 2000, 2001)
    assert nacional["production"] == pytest.approx(2.0 + 12.0 + 0.7)
    assert nacional["exportV"] == pytest.approx(1.2 + 0.00028)
    assert nacional["ufs"] == 3


def test_export_coef_by_uf_sem_quantidade_publicada_acima_de_zero_o_0_nao_e_exato(monkeypatch):
    """The 0% needs a production above zero, and the published part is its lower bound: when
    everything IBGE published for the UF is a zero (SIDRA '-'), the missing quantities may be
    zeros too, and nothing ÷ nothing is no 0%. Not seen on prod (the smallest published part
    of the 12 is RO's 8,069 mil t): the guard holds the rule by construction."""
    cross = _cross()
    nomes = {uf: _UF_NOMES[uf] for uf in ("AC", "PA")}
    componentes = [
        cross._Componente(
            "pevs", "289", {"AC": {2000: 0.0, 2001: 0.0}, "PA": {2000: 5.0, 2001: 5.0}}, nomes
        ),
        cross._Componente("pevs", "291", {"PA": {2000: 1.0, 2001: 1.0}}, nomes),
    ]
    _gold_exportacao(monkeypatch, {}, {"PA": 1.2e6})
    ac, _pa = cross._export_coef_by_uf(componentes, ("44029000",), 2000, 2001)
    assert ac["missing"] == [{"tabela": "291", "years": [2000, 2001]}]
    assert ac["coefPct"] is None and ac["production"] is None


def test_export_coef_by_uf_peso_nulo_nao_e_exportacao_zero(monkeypatch):
    """The 0% needs a MEASURED zero. A UF whose export weight the source left NULL is coerced
    to 0 by the allowlisted ``float(… or 0)`` line, and that 0 is an unknown: no 0% for it, with
    an incomplete production (AC) or a complete one (PA, since v1.108.41: the rule is one,
    ``_coeficiente``). Not seen on prod (no export row of the window lacks a weight); the None
    reaches the reader as BigQuery's NULL would."""
    cross = _cross()
    _gold_exportacao(monkeypatch, {}, {"AC": None, "PA": None})
    ac, pa = cross._export_coef_by_uf(
        _componentes_carvao(), ("44029000",), 2000, 2001, ("AC", "PA")
    )
    assert ac["missing"] == [{"tabela": "291", "years": [2000, 2001]}]
    assert ac["coefPct"] is None
    assert pa["missing"] == [] and pa["production"] == pytest.approx(12.0)
    assert pa["exportV"] == 0.0 and pa["coefPct"] is None


def test_export_coefficient_a_uf_com_0_exato_chega_ao_payload(monkeypatch):
    """Through ``export_coefficient``: the 0% of a UF that exported nothing reaches ``by_uf``,
    and the window, the series and the country are those of the refusal it replaces.

    The code is registered in BOTH tables of the PEVS (``tabelas``), so both are read: since
    v1.108.65 a code is read only where the catalog registers it."""
    _catalogo_coef(
        monkeypatch, pevs=["3433"], pam=[], comex=["44029000"], tabelas={"3433": ("289", "291")}
    )
    _gold_producao(
        monkeypatch,
        {
            ("3433", "289"): {"AC": {2000: 1.0, 2001: 1.0}, "PA": {2000: 5.0, 2001: 5.0}},
            ("3433", "291"): {"PA": {2000: 1.0, 2001: 1.0}},
        },
    )
    _gold_exportacao(monkeypatch, {2000: 6e5, 2001: 6e5}, {"PA": 1.2e6})
    out = _seam().export_coefficient("x")
    assert out["window"] == {"y0": 2000, "y1": 2001}
    assert out["incomplete_years"] == []
    ac, pa = out["by_uf"]
    assert ac["coefPct"] == 0.0 and ac["coefPct"] is not None
    assert ac["production"] is None
    assert ac["missing"] == [{"tabela": "291", "years": [2000, 2001]}]
    assert pa["coefPct"] == pytest.approx(10.0)
    assert out["national"]["production"] == pytest.approx(14.0)
    assert out["national"]["coefPct"] == pytest.approx(100 * 1.2 / 14.0)


def test_export_coef_by_uf_pseudo_uf_nao_tem_producao_nem_falta(monkeypatch):
    """ND (origem não declarada) exports without being a UF: the survey does not measure it.
    Its production is absent, not 0,0, and nothing is missing from it, so the screen does not
    name it. The export goes into the country's numerator, as always."""
    cross = _cross()
    componentes = [cross._Componente("pevs", "289", {"PA": {2000: 10.0}}, {"PA": ("Pará", "N")})]
    _gold_exportacao(monkeypatch, {}, {"PA": 1e6, "ND": 5e6})
    nd, pa = cross._export_coef_by_uf(componentes, ("08012100",), 2000, 2000)
    assert nd == {
        "uf": "ND",
        "name": "ND",
        "region": None,
        "production": None,
        "productionExtractive": None,
        "productionCrop": None,
        "productionByTable": None,
        "exportV": pytest.approx(5.0),
        "coefPct": None,
        "missing": [],
    }
    assert pa["production"] == pytest.approx(10.0) and pa["coefPct"] == pytest.approx(10.0)
    nacional = cross._export_coef_national([nd, pa], componentes, 2000, 2000)
    assert nacional["exportV"] == pytest.approx(6.0)
    assert nacional["coefPct"] == pytest.approx(60.0)
    assert nacional["ufs"] == 1


def test_export_coef_national_conta_as_ufs_que_a_producao_soma(monkeypatch):
    """The count beside the country's production counts whoever it sums: the UF refused with
    a published quantity is included (carvão vegetal: 27, and not the 14 with a coefficient),
    the one with only zeros is not, nor is one outside the recorte."""
    cross = _cross()
    n = {"AC": ("Acre", "N"), "PA": ("Pará", "N"), "SP": ("São Paulo", "SE")}
    componentes = [
        cross._Componente("pevs", "289", {"AC": {2000: 3.0}, "PA": {2000: 5.0, 2001: 5.0}}, n),
        cross._Componente("pevs", "291", {"PA": {2000: 1.0, 2001: 1.0}, "SP": {2001: 0.0}}, n),
    ]
    assert cross._export_coef_national([], componentes, 2000, 2001)["ufs"] == 2
    assert cross._export_coef_national([], componentes, 2000, 2001, ("AC",))["ufs"] == 1


# ── export coefficient: every UF recorte takes the country's years and window (v1.108.41) ──


def _producao_carvao(monkeypatch, ac_289):
    """Carvão vegetal, abridged: 3433 in the extração (289), 3455 in the silvicultura (291), PA
    complete in 2000–2001 and AC with ``ac_289`` in the extração and no silvicultura."""
    _catalogo_coef(monkeypatch, pevs=["3433", "3455"], pam=[], comex=["44029000"])
    _gold_producao(
        monkeypatch,
        {
            ("3433", "289"): {"AC": ac_289, "PA": {2000: 5.0, 2001: 5.0}},
            ("3455", "291"): {"PA": {2000: 1.0, 2001: 1.0}},
        },
    )


def _producao_pa_ce(monkeypatch, pa_289, ce_289=None, extra=None):
    """One code (3433, extração 289): PA with ``pa_289``, CE with 5 mil t a year in 2000–2002
    unless ``ce_289`` says otherwise, plus any ``extra`` UF."""
    _catalogo_coef(monkeypatch, pevs=["3433"], pam=[], comex=["44029000"])
    ufs = {"PA": pa_289, "CE": ce_289 or {y: 5.0 for y in range(2000, 2003)}, **(extra or {})}
    _gold_producao(monkeypatch, {("3433", "289"): ufs})


@pytest.mark.parametrize(
    ("exportado", "publicada", "completa", "esperado"),
    [
        (2.0, 10.0, True, 20.0),  # the ratio
        (0.0, 10.0, True, 0.0),  # nothing exported over a production: 0%
        (0.0, 0.0, True, None),  # 0 ÷ 0
        (2.0, 0.0, True, None),  # x ÷ 0
        (0.0, 3.0, False, 0.0),  # nothing over a published part above zero: exact 0%
        (0.0, 0.0, False, None),  # nothing over a published part of zero: maybe 0 ÷ 0
        (2.0, 3.0, False, None),  # exports over a lower bound: it would come out larger
        (None, 10.0, True, None),  # a zero not measured (NULL weight)
        (None, 3.0, False, None),
    ],
)
def test_coeficiente_uma_regra_para_o_ano_a_linha_e_o_recorte(
    exportado, publicada, completa, esperado
):
    """The one rule the series of a recorte, each UF's row and the recorte's total apply."""
    assert _cross()._coeficiente(exportado, publicada, completa) == (
        esperado if esperado is None else pytest.approx(esperado)
    )


def test_export_coefficient_recorte_sem_exportacao_usa_os_anos_do_pais(monkeypatch):
    """ANCHOR, measured on prod 2026-12-05: 62 of the 324 UF recortes of the 12 mass
    agrupamentos came out EMPTY — no series, no cumulative figure — because a scope's series
    had only the years it exported, while "Brasil" showed those UFs at 0%. Açaí in AC is one:
    the country exports açaí from 2018 on, AC never did.

    The years are the country's: those in which it exported some code of the agrupamento, read
    with the "Brasil" scope (the same SQL and cache key). AC's production of 2015–2017 is real,
    but before 2018 the country has no customs row to compare: a missing code, not a zero, out
    of the series AND of the cumulative figures. Each year AC has no export row is listed in
    ``no_operation_years``.
    """
    _catalogo_coef(monkeypatch, pevs=["3402"], pam=[], comex=["20079921"])
    _gold_producao(
        monkeypatch,
        {
            ("3402", "289"): {
                "AC": {y: 2.0 for y in range(2015, 2020)},
                "PA": {y: 50.0 for y in range(2015, 2020)},
            }
        },
    )
    leituras = _comex(monkeypatch, {"PA": {2018: 1e6, 2019: 2e6}})
    out = _seam().export_coefficient("x", ("AC",))
    # The country's series, the recorte's, its rows (the same key: a cache hit in production),
    # and the exports by UF over the window, read with the key of "Brasil".
    assert leituras == [
        ("serie", ()),
        ("serie", ("AC",)),
        ("serie", ("AC",)),
        ("por_uf", (2018, 2019), ()),
    ]
    assert out == {
        "unit": "mil t",
        "by_uf": [
            {
                "uf": "AC",
                "name": "Acre",
                "region": "N",
                "production": pytest.approx(4.0),
                "productionExtractive": pytest.approx(4.0),
                "productionCrop": 0.0,
                "productionByTable": {"289": pytest.approx(4.0)},
                "exportV": 0.0,
                "coefPct": 0.0,
                "missing": [],
            }
        ],
        "national": {
            "production": pytest.approx(4.0),  # 2018–2019 only, never 2015's
            "ufs": 1,
            "productionExtractive": pytest.approx(4.0),
            "productionCrop": 0.0,
            "productionByTable": {"289": pytest.approx(4.0)},
            "exportV": 0.0,
            "coefPct": 0.0,
        },
        "timeseries": [{"y": 2018, "v": 0.0}, {"y": 2019, "v": 0.0}],
        "states": ["AC"],
        "window": {"y0": 2018, "y1": 2019},
        "incomplete_years": [],
        "side_tables": {"pevs": ["289"], "pam": []},
        "no_operation_years": [2018, 2019],
        # The country's production over the window, the floor's base: AC 4 + PA 100.
        "country_production": pytest.approx(104.0),
        "exports_without_production_years": [],
    }


def test_export_coefficient_recorte_zero_dentro_do_intervalo_da_uf(monkeypatch):
    """A year with no export INSIDE the UF's own span (decided 2026-12-05): PA exported in 2000
    and 2002, not in 2001, while the country did. 2001 becomes a point at 0% — the source
    registers every operation, so no row is a measured zero — and enters the cumulative figure
    with zero exports. Until v1.108.41 the series skipped 2001 (a gap) while the cumulative
    window, the recorte's own 2000–2002, already held it: the number does not move here."""
    _producao_pa_ce(monkeypatch, {y: 10.0 for y in range(2000, 2003)})
    _comex(
        monkeypatch,
        {"PA": {2000: 2e6, 2002: 2e6}, "CE": {y: 1e6 for y in range(2000, 2003)}},
    )
    out = _seam().export_coefficient("x", ("PA",))
    assert out["timeseries"] == [
        {"y": 2000, "v": pytest.approx(20.0)},
        {"y": 2001, "v": 0.0},
        {"y": 2002, "v": pytest.approx(20.0)},
    ]
    assert out["no_operation_years"] == [2001]
    assert out["incomplete_years"] == []
    assert out["window"] == {"y0": 2000, "y1": 2002}
    (pa,) = out["by_uf"]
    assert pa["exportV"] == pytest.approx(4.0) and pa["production"] == pytest.approx(30.0)
    assert pa["coefPct"] == pytest.approx(100 * 4.0 / 30.0)
    assert out["national"]["coefPct"] == pytest.approx(100 * 4.0 / 30.0)


def test_export_coefficient_recorte_zero_antes_e_depois_do_intervalo(monkeypatch):
    """A year with no export BEFORE and AFTER the UF's own span (decided 2026-12-05): PA
    exported only in 2001, the country in 2000–2002. Both ends become 0% points and enter the
    cumulative figure, which is now the map's: 3 mil t over 30, 10%. Until v1.108.41 the window
    was the recorte's own, 2001–2001, and its 30% (3 over 10) disagreed with the map of "Brasil"
    — the defect, measured on prod 2026-12-05, of 159 recortes (milho in PB: 44,25% against
    1,04%)."""
    _producao_pa_ce(monkeypatch, {y: 10.0 for y in range(2000, 2003)})
    _comex(monkeypatch, {"PA": {2001: 3e6}, "CE": {y: 1e6 for y in range(2000, 2003)}})
    out = _seam().export_coefficient("x", ("PA",))
    assert out["timeseries"] == [
        {"y": 2000, "v": 0.0},
        {"y": 2001, "v": pytest.approx(30.0)},
        {"y": 2002, "v": 0.0},
    ]
    assert out["no_operation_years"] == [2000, 2002]
    assert out["window"] == {"y0": 2000, "y1": 2002}
    assert out["national"]["production"] == pytest.approx(30.0)
    assert out["national"]["coefPct"] == pytest.approx(10.0)
    brasil = {u["uf"]: u for u in _seam().export_coefficient("x")["by_uf"]}
    assert out["by_uf"] == [brasil["PA"]]
    assert brasil["PA"]["coefPct"] == pytest.approx(10.0)


def test_export_coefficient_recorte_0_dividido_por_0_num_ano_que_vira_zero(monkeypatch):
    """No export over a complete production of ZERO (SIDRA '-'): 0 ÷ 0 is no coefficient, so
    the year is a gap. It is no refusal (the production is complete, nothing is named in
    ``incomplete_years``), and it stays in ``no_operation_years``: there was no operation."""
    _producao_pa_ce(monkeypatch, {2000: 10.0, 2001: 0.0, 2002: 10.0})
    _comex(
        monkeypatch,
        {"PA": {2000: 2e6, 2002: 2e6}, "CE": {y: 1e6 for y in range(2000, 2003)}},
    )
    out = _seam().export_coefficient("x", ("PA",))
    assert out["timeseries"] == [
        {"y": 2000, "v": pytest.approx(20.0)},
        {"y": 2001, "v": None},
        {"y": 2002, "v": pytest.approx(20.0)},
    ]
    assert out["incomplete_years"] == []
    assert out["no_operation_years"] == [2001]
    assert out["national"]["production"] == pytest.approx(20.0)
    assert out["national"]["coefPct"] == pytest.approx(20.0)


def test_export_coefficient_recorte_producao_incompleta_num_ano_que_vira_zero(monkeypatch):
    """No export over a production INCOMPLETE in the recorte (PA has no silvicultura in 2001 and
    2003). Zero over a published part above zero is an exact 0% (2001); over a published part of
    zero it may be 0 ÷ 0, refused and named (2003). The production stays refused and named: in
    PA's row (``missing``, both years) and in the recorte's total, which, with exports above
    zero over an incomplete production, refuses the coefficient too — the map's PA row."""
    _catalogo_coef(monkeypatch, pevs=["3433", "3455"], pam=[], comex=["44029000"])
    anos = range(2000, 2004)
    _gold_producao(
        monkeypatch,
        {
            ("3433", "289"): {
                "PA": {2000: 4.0, 2001: 4.0, 2002: 4.0, 2003: 0.0},
                "CE": {y: 2.0 for y in anos},
            },
            ("3455", "291"): {"PA": {2000: 1.0, 2002: 1.0}, "CE": {y: 1.0 for y in anos}},
        },
    )
    _comex(monkeypatch, {"PA": {2000: 1e6, 2002: 1e6}, "CE": {y: 5e5 for y in anos}})
    out = _seam().export_coefficient("x", ("PA",))
    assert out["timeseries"] == [
        {"y": 2000, "v": pytest.approx(20.0)},
        {"y": 2001, "v": 0.0},
        {"y": 2002, "v": pytest.approx(20.0)},
        {"y": 2003, "v": None},
    ]
    assert out["incomplete_years"] == [{"y": 2003, "missing": ["291"]}]
    assert out["no_operation_years"] == [2001, 2003]
    assert out["window"] == {"y0": 2000, "y1": 2003}
    (pa,) = out["by_uf"]
    assert pa["missing"] == [{"tabela": "291", "years": [2001, 2003]}]
    assert pa["production"] is None and pa["coefPct"] is None
    assert out["national"] == {
        "production": None,
        "ufs": 1,
        "productionExtractive": None,
        "productionCrop": None,
        "productionByTable": None,
        "exportV": pytest.approx(2.0),
        "coefPct": None,
    }


def test_export_coefficient_recorte_com_peso_nulo_o_ano_e_ausencia_nao_zero(monkeypatch):
    """The 0% needs a MEASURED zero. AC has no row in 2000 (0%) and, in 2001, a row whose weight
    the source left NULL: an unknown, so a gap, out of ``no_operation_years``. Over the window
    its weight is NULL too, and neither its row nor the recorte's total is 0% — refused, the
    production complete. Not seen on prod (no COMEX row lacks a weight)."""
    _catalogo_coef(monkeypatch, pevs=["3433"], pam=[], comex=["44029000"])
    _gold_producao(
        monkeypatch,
        {("3433", "289"): {"AC": {2000: 2.0, 2001: 2.0}, "PA": {2000: 5.0, 2001: 5.0}}},
    )
    _comex(monkeypatch, {"PA": {2000: 6e5, 2001: 6e5}, "AC": {2001: None}})
    out = _seam().export_coefficient("x", ("AC",))
    assert out["timeseries"] == [{"y": 2000, "v": 0.0}, {"y": 2001, "v": None}]
    assert out["no_operation_years"] == [2000]
    assert out["incomplete_years"] == []
    (ac,) = out["by_uf"]
    assert ac["production"] == pytest.approx(4.0)
    assert ac["exportV"] == 0.0 and ac["coefPct"] is None
    assert out["national"]["production"] == pytest.approx(4.0)
    assert out["national"]["coefPct"] is None


def test_export_coefficient_recorte_de_varias_ufs_usa_a_janela_do_pais(monkeypatch):
    """A recorte of several UFs (the server accepts it; the screen picks one): the country's
    window, each UF with its row of "Brasil", and the total the sum of the exports over the sum
    of the productions of its UFs in the window — 4 mil t over 36, not the average of the rows."""
    _producao_pa_ce(
        monkeypatch,
        {y: 10.0 for y in range(2000, 2003)},
        extra={"AC": {y: 2.0 for y in range(2000, 2003)}},
    )
    _comex(
        monkeypatch,
        {"PA": {2000: 2e6, 2002: 2e6}, "CE": {y: 1e6 for y in range(2000, 2003)}},
    )
    out = _seam().export_coefficient("x", ("AC", "PA"))
    assert out["timeseries"] == [
        {"y": 2000, "v": pytest.approx(100 * 2 / 12)},
        {"y": 2001, "v": 0.0},
        {"y": 2002, "v": pytest.approx(100 * 2 / 12)},
    ]
    assert out["no_operation_years"] == [2001]
    assert out["window"] == {"y0": 2000, "y1": 2002}
    brasil = {u["uf"]: u for u in _seam().export_coefficient("x")["by_uf"]}
    assert out["by_uf"] == [brasil["AC"], brasil["PA"]]
    assert out["national"]["production"] == pytest.approx(36.0)
    assert out["national"]["exportV"] == pytest.approx(4.0)
    assert out["national"]["coefPct"] == pytest.approx(100 * 4.0 / 36.0)
    assert out["national"]["ufs"] == 2


def test_export_coefficient_cada_recorte_de_uf_e_a_linha_do_brasil(monkeypatch):
    """Every UF recorte is the UF's row of "Brasil" (decided 2026-12-05): the same window, the
    same row, and a total equal to it. Over every kind of row: complete and exporting (PA, CE),
    complete with no export (AC), incomplete with no export (RO: 0%), incomplete and exporting
    (RJ: refused), with a production of zero (DF: no coefficient)."""
    _catalogo_coef(monkeypatch, pevs=["3433", "3455"], pam=[], comex=["44029000"])
    anos = range(2000, 2003)
    _gold_producao(
        monkeypatch,
        {
            ("3433", "289"): {
                "PA": {y: 5.0 for y in anos},
                "CE": {y: 3.0 for y in anos},
                "AC": {y: 1.0 for y in anos},
                "RO": {y: 2.0 for y in anos},
                "RJ": {2000: 0.5, 2002: 0.5},
                "DF": {y: 0.0 for y in anos},
            },
            ("3455", "291"): {
                "PA": {y: 1.0 for y in anos},
                "CE": {y: 1.0 for y in anos},
                "AC": {y: 0.0 for y in anos},
                "RJ": {y: 0.1 for y in anos},
                "DF": {y: 0.0 for y in anos},
            },
        },
    )
    _comex(
        monkeypatch,
        {
            "PA": {y: 1e6 for y in anos},
            "CE": {2001: 5e5},
            "RJ": {2000: 280.0},
            "ND": {y: 2e6 for y in anos},
        },
    )
    brasil = _seam().export_coefficient("x")
    linhas = {u["uf"]: u for u in brasil["by_uf"]}
    assert set(linhas) == {"AC", "CE", "DF", "ND", "PA", "RJ", "RO"}
    assert linhas["RO"]["coefPct"] == 0.0 and linhas["RJ"]["coefPct"] is None
    assert linhas["DF"]["coefPct"] is None and linhas["AC"]["coefPct"] == 0.0
    for uf in ("AC", "CE", "DF", "PA", "RJ", "RO"):
        out = _seam().export_coefficient("x", (uf,))
        assert out["window"] == brasil["window"], uf
        assert out["by_uf"] == [linhas[uf]], uf
        nacional, linha = out["national"], linhas[uf]
        for campo in ("coefPct", "production"):
            if linha[campo] is None:
                assert nacional[campo] is None, (uf, campo)
            else:
                assert nacional[campo] == pytest.approx(linha[campo]), (uf, campo)


def test_export_coefficient_recorte_le_so_o_que_o_brasil_le_e_a_propria_serie(monkeypatch):
    """No read beyond those of "Brasil" (decided 2026-12-05): the recorte reads the country's
    series and the exports by UF with the same keys, and adds its own series, which it always
    read, whose rows it reads again with the SAME key — a cache hit in production. Its by-UF read
    of before, scoped to the UF and to its own window, is gone."""
    _producao_pa_ce(monkeypatch, {y: 10.0 for y in range(2000, 2003)})
    leituras = _comex(
        monkeypatch,
        {"PA": {2000: 2e6, 2002: 2e6}, "CE": {y: 1e6 for y in range(2000, 2003)}},
    )
    _seam().export_coefficient("x")
    do_brasil = list(leituras)
    leituras.clear()
    _seam().export_coefficient("x", ("PA",))
    assert do_brasil == [("serie", ()), ("por_uf", (2000, 2002), ())]
    assert set(leituras) - set(do_brasil) == {("serie", ("PA",))}
    # `_xyear`'s and the rows': the fake fails if the two keys differ.
    assert leituras.count(("serie", ("PA",))) == 2


def test_export_coefficient_recorte_ano_recusado_no_pais_sem_exportacao_fica_fora(monkeypatch):
    """A national point in which the country exported nothing — a refused year there, no code
    of the silvicultura in 2001 anywhere — is outside the years the country exported: refused in
    the recorte too, named with what the recorte lacks, and no 0% even with no row. Not seen on
    prod (no year of the 12 agrupamentos' series is incomplete in the country)."""
    _catalogo_coef(monkeypatch, pevs=["3433", "3455"], pam=[], comex=["44029000"])
    _gold_producao(
        monkeypatch,
        {
            ("3433", "289"): {"PA": {y: 5.0 for y in range(2000, 2003)}},
            ("3455", "291"): {"PA": {2000: 1.0, 2002: 1.0}},
        },
    )
    _comex(monkeypatch, {"PA": {2000: 1e6, 2002: 1e6}})
    brasil = _seam().export_coefficient("x")
    assert brasil["incomplete_years"] == [{"y": 2001, "missing": ["291"]}]
    out = _seam().export_coefficient("x", ("PA",))
    assert out["timeseries"][1] == {"y": 2001, "v": None}
    assert out["incomplete_years"] == [{"y": 2001, "missing": ["291"]}]
    assert out["no_operation_years"] == []
    assert out["window"] == brasil["window"] == {"y0": 2002, "y1": 2002}


def test_export_coefficient_recorte_sem_exportacao_com_producao_incompleta_fica_em_0(
    monkeypatch,
):
    """ANCHOR, measured on prod 2026-12-05: the 12 carvão vegetal UFs with an incomplete
    production that "Brasil" shows at 0% (AC: no silvicultura in 1997–2025). Their recorte
    says the same: each year and the cumulative figure at 0%, the production refused — in the
    row, named in ``missing``, and in the recorte's total, which the window's missing quantity
    would leave short."""
    _producao_carvao(monkeypatch, {2000: 1.0, 2001: 1.0})
    _comex(monkeypatch, {"PA": {2000: 6e5, 2001: 6e5}})
    out = _seam().export_coefficient("x", ("AC",))
    assert out["timeseries"] == [{"y": 2000, "v": 0.0}, {"y": 2001, "v": 0.0}]
    assert out["window"] == {"y0": 2000, "y1": 2001}
    assert out["incomplete_years"] == []
    assert out["no_operation_years"] == [2000, 2001]
    (ac,) = out["by_uf"]
    assert ac["coefPct"] == 0.0 and ac["coefPct"] is not None
    assert ac["production"] is None
    assert ac["missing"] == [{"tabela": "291", "years": [2000, 2001]}]
    assert out["national"] == {
        "production": None,
        "ufs": 1,
        "productionExtractive": None,
        "productionCrop": None,
        "productionByTable": None,
        "exportV": 0.0,
        "coefPct": 0.0,
    }


def test_export_coefficient_recorte_sem_exportacao_recusa_o_ano_em_que_o_publicado_e_zero(
    monkeypatch,
):
    """ANCHOR, measured on prod 2026-12-05: carvão vegetal in DF (1999–2007) and RO
    (2004–2007), a year with no quantity in one table and a zero in the other. Zero over a
    production that may be zero is no 0%: that year is refused and named, while the cumulative
    0% stands on the window's published part, above zero."""
    _producao_carvao(monkeypatch, {2000: 0.0, 2001: 1.0})
    _comex(monkeypatch, {"PA": {2000: 6e5, 2001: 6e5}})
    out = _seam().export_coefficient("x", ("AC",))
    assert out["timeseries"] == [{"y": 2000, "v": None}, {"y": 2001, "v": 0.0}]
    assert out["incomplete_years"] == [{"y": 2000, "missing": ["291"]}]
    assert out["no_operation_years"] == [2000, 2001]
    # The window is the country's, the refused year inside it.
    assert out["window"] == {"y0": 2000, "y1": 2001}
    assert out["national"]["coefPct"] == 0.0
    assert out["national"]["production"] is None


def test_export_coefficient_recorte_sem_exportacao_nem_producao_nao_tem_coeficiente(
    monkeypatch,
):
    """ANCHOR, measured on prod 2026-12-05: 9 recortes (açaí in GO, MG, MS, PI and SE;
    castanha-de-caju in AC; castanha-do-pará in PB, PI and RN) exported nothing and produced
    nothing (SIDRA '-', a measured zero) in the covered years. 0 ÷ 0 is no coefficient: each
    year is a gap and the cumulative figure is None, over a production of 0,0 that IS known."""
    _catalogo_coef(monkeypatch, pevs=["3433"], pam=[], comex=["44029000"])
    _gold_producao(
        monkeypatch,
        {("3433", "289"): {"AC": {2000: 0.0, 2001: 0.0}, "PA": {2000: 5.0, 2001: 5.0}}},
    )
    _comex(monkeypatch, {"PA": {2000: 6e5, 2001: 6e5}})
    out = _seam().export_coefficient("x", ("AC",))
    assert out["timeseries"] == [{"y": 2000, "v": None}, {"y": 2001, "v": None}]
    assert out["incomplete_years"] == []
    assert out["no_operation_years"] == [2000, 2001]
    assert out["national"]["production"] == 0.0
    assert out["national"]["coefPct"] is None
    (ac,) = out["by_uf"]
    assert ac["production"] == 0.0 and ac["coefPct"] is None


def test_export_coefficient_recorte_que_so_exportou_fora_dos_anos_cobertos_usa_os_do_pais(
    monkeypatch,
):
    """ANCHOR, measured on prod 2026-12-05: GO in açaí and MT in castanha-de-caju exported only
    in 2026, past the last production year, so they had no year of their own either, and came
    out empty too. In the covered years they exported nothing: the same 0%."""
    _producao_carvao(monkeypatch, {2000: 1.0, 2001: 1.0})
    _comex(monkeypatch, {"PA": {2000: 6e5, 2001: 6e5}, "AC": {2026: 5e5}})
    out = _seam().export_coefficient("x", ("AC",))
    assert out["no_operation_years"] == [2000, 2001]
    assert out["timeseries"] == [{"y": 2000, "v": 0.0}, {"y": 2001, "v": 0.0}]
    assert out["national"]["coefPct"] == 0.0


def test_export_coefficient_recorte_sem_serie_no_pais_segue_vazio(monkeypatch):
    """With no series in the country there are no years to take: the recorte stays empty, like
    "Brasil", and its own series is not even read."""
    _producao_carvao(monkeypatch, {2000: 1.0, 2001: 1.0})
    leituras = _comex(monkeypatch, {})
    out = _seam().export_coefficient("x", ("AC",))
    assert leituras == [("serie", ())]
    assert out == {
        "unit": "mil t",
        "by_uf": [],
        "national": {},
        "timeseries": [],
        "states": ["AC"],
        "side_tables": {"pevs": ["289", "291"], "pam": []},
    }


def test_export_coefficient_recorte_sem_exportacao_e_sem_ano_completo_no_pais(monkeypatch):
    """The country's window may not exist (no complete year in its series): the recorte then
    has the country's years, each refused or not, and no cumulative figure, as "Brasil" has —
    nor any read of the exports by UF."""
    _catalogo_coef(monkeypatch, pevs=["3433", "3455"], pam=[], comex=["44029000"])
    _gold_producao(
        monkeypatch,
        {("3433", "289"): {"PA": {2000: 5.0}}, ("3455", "291"): {"PA": {2001: 1.0}}},
    )
    leituras = _comex(monkeypatch, {"PA": {2000: 6e5}})
    out = _seam().export_coefficient("x", ("AC",))
    assert out["window"] is None
    assert out["by_uf"] == [] and out["national"] == {}
    assert out["timeseries"] == [{"y": 2000, "v": None}]
    assert out["incomplete_years"] == [{"y": 2000, "missing": ["289", "291"]}]
    assert out["no_operation_years"] == [2000]
    assert not [r for r in leituras if r[0] == "por_uf"]
    # No window, no country's production over it: the floor has no base (null, not 0).
    assert out["country_production"] is None


def test_export_coefficient_recorte_nomeia_a_exportacao_sem_producao(monkeypatch):
    """A year in which the recorte exported over a complete production of ZERO (decided
    2026-12-05): x ÷ 0 is no coefficient, a gap, and it was a SILENT one — 367 points in 52 UF
    recortes on prod (2026-12-05), castanha-de-caju in DF among them. The year is listed in
    ``exports_without_production_years`` for the view to name it.

    Only that gap: a year with no operation over a production of zero (0 ÷ 0, 2003) is named
    by ``no_operation_years``; one whose rows all lack a weight (2004) is an unknown, not an
    export; and one whose production is incomplete in the recorte (2005, PA has no row) is
    refused and named in ``incomplete_years``.
    """
    _producao_pa_ce(
        monkeypatch,
        {2000: 10.0, 2001: 0.0, 2002: 10.0, 2003: 0.0, 2004: 0.0},
        {y: 5.0 for y in range(2000, 2006)},
    )
    _comex(
        monkeypatch,
        {
            "PA": {2000: 2e6, 2001: 1e6, 2002: 2e6, 2004: None, 2005: 1e6},
            "CE": {y: 1e6 for y in range(2000, 2006)},
        },
    )
    out = _seam().export_coefficient("x", ("PA",))
    assert out["timeseries"] == [
        {"y": 2000, "v": pytest.approx(20.0)},
        {"y": 2001, "v": None},
        {"y": 2002, "v": pytest.approx(20.0)},
        {"y": 2003, "v": None},
        {"y": 2004, "v": None},
        {"y": 2005, "v": None},
    ]
    assert out["exports_without_production_years"] == [2001]
    assert out["no_operation_years"] == [2003]
    assert out["incomplete_years"] == [{"y": 2005, "missing": ["289"]}]


def test_export_coefficient_brasil_nomeia_a_exportacao_sem_producao(monkeypatch):
    """The same gap in "Brasil": the country exported in 2001 over a complete national
    production of zero. None on prod (2026-12-05), held by construction."""
    _producao_pa_ce(monkeypatch, {2000: 10.0, 2001: 0.0, 2002: 10.0}, {2000: 5.0, 2001: 0.0})
    _comex(monkeypatch, {"PA": {y: 1e6 for y in range(2000, 2003)}})
    out = _seam().export_coefficient("x")
    assert out["timeseries"][1] == {"y": 2001, "v": None}
    assert out["exports_without_production_years"] == [2001]
    assert out["incomplete_years"] == []


@pytest.mark.parametrize("ufs", [("PA",), ()], ids=["recorte", "brasil"])
def test_export_coefficient_nomeia_a_operacao_de_0_kg_sem_producao(monkeypatch, ufs):
    """An operation that weighs 0 kg over a complete production of zero is named too: the source
    registered an export of the agrupamento, and 0 ÷ 0 is no coefficient either. 4 of the 367
    UF-years on prod (2026-12-05: arroz in DF 2023, castanha-do-pará in AL 2025 and in SP 2004,
    soja in PE 2022); a first version that asked for a weight above zero left them silent. Not
    a year with no operation: the row is there, and that note would say none was registered."""
    _producao_pa_ce(monkeypatch, {2000: 10.0, 2001: 0.0, 2002: 10.0}, {2000: 5.0, 2001: 0.0})
    _comex(monkeypatch, {"PA": {2000: 1e6, 2001: 0.0, 2002: 1e6}})
    out = _seam().export_coefficient("x", ufs)
    assert out["timeseries"][1] == {"y": 2001, "v": None}
    assert out["exports_without_production_years"] == [2001]
    assert out.get("no_operation_years", []) == []
    assert out["incomplete_years"] == []


def test_export_coefficient_a_base_do_piso_e_a_producao_do_pais(monkeypatch):
    """Every scope carries the country's production over the window (decided 2026-12-05), the
    base the view's floor weighs each UF against, as the map does: "Brasil"'s
    ``national.production``, to the last bit, in a recorte too. A recorte weighed its UFs against
    its own production and kept them all, its coefficient with them (castanha-do-pará in MG,
    825,58% over 5 t, 0,0005% of the country's 936,1 mil t, measured on prod 2026-12-05)."""
    _producao_pa_ce(monkeypatch, {y: 0.001 for y in range(2000, 2003)})
    _comex(monkeypatch, {"PA": {y: 2e6 for y in range(2000, 2003)}, "CE": {2000: 1e6}})
    brasil = _seam().export_coefficient("x")
    out = _seam().export_coefficient("x", ("PA",))
    assert brasil["country_production"] == brasil["national"]["production"]
    assert out["country_production"] == brasil["national"]["production"]
    assert out["national"]["production"] == pytest.approx(0.003)
    assert out["country_production"] == pytest.approx(15.003)


def test_export_coefficient_brasil_nao_traz_anos_sem_operacao(monkeypatch):
    """ "Brasil" is computed as before: its years are those it exported, and its payload has no
    ``no_operation_years`` (the serializer sends [])."""
    _producao_pa_ce(monkeypatch, {y: 10.0 for y in range(2000, 2003)})
    _comex(monkeypatch, {"PA": {2000: 2e6}, "CE": {y: 1e6 for y in range(2000, 2003)}})
    out = _seam().export_coefficient("x")
    assert "no_operation_years" not in out and out["states"] == []
    assert [d["y"] for d in out["timeseries"]] == [2000, 2001, 2002]


def test_code_presence_le_um_codigo_numa_tabela_e_toda_a_historia(monkeypatch):
    """One read per (code, table), with no year window: the same one serves the country, the
    recorte and each UF, and what is summed and what is checked are the same rows. The row
    with no quantity is left out — pandas would sum it as 0,0 —, and SIDRA's '-', a MEASURED
    zero, stays."""
    cross = _cross()
    chamadas = []

    def fake(**kw):
        chamadas.append(kw)
        return pd.DataFrame(
            [
                {
                    "state_acronym": "PA",
                    "state_name": "Pará",
                    "region_abbrev": "N",
                    "reference_year": 2020,
                    "total_value": 5e3,
                },
                {
                    "state_acronym": "PA",
                    "state_name": "Pará",
                    "region_abbrev": "N",
                    "reference_year": 2021,
                    "total_value": float("nan"),
                },
                {
                    "state_acronym": "AC",
                    "state_name": "Acre",
                    "region_abbrev": "N",
                    "reference_year": 2021,
                    "total_value": 0.0,
                },
            ]
        )

    monkeypatch.setattr(cross.gateway, "fetch_production_by_uf_yearly", fake)
    presenca, nomes = cross._code_presence("ibge_pevs", "3405", "289")
    assert presenca == {"PA": {2020: 5.0}, "AC": {2021: 0.0}}  # t -> mil t
    assert nomes == {"PA": ("Pará", "N"), "AC": ("Acre", "N")}
    assert chamadas == [
        {
            "product_codes": ("3405",),
            "value_column": "qty_base",
            "source": "ibge_pevs",
            "tabela": "289",
        }
    ]


def test_componentes_um_por_codigo_e_tabela_com_linha(monkeypatch):
    """Each code is read in the tables the catalog registers it in and becomes one component
    per table where it has rows; a code with rows in no table comes in under the survey's name
    and with no presence, so that it is missing in every year; a survey with no code is not
    read.

    Until v1.108.65 every PEVS code was read in both tables: 3 codes made 6 PEVS reads."""
    cross = _cross()
    _settings_padrao(monkeypatch)
    chamadas = _gold_producao(
        monkeypatch,
        {
            ("3433", "289"): {"PA": {2000: 1.0}},
            ("3455", "291"): {"PA": {2000: 2.0}},
            ("40143", "5457"): {"CE": {2000: 3.0}},
        },
    )
    comps = cross._componentes(
        {
            "pevs": ("ibge_pevs", (("3433", "289"), ("3455", "291"), ("9999", "289"))),
            "pam": ("ibge_pam", (("40143", "5457"),)),
        }
    )
    assert [(c.lado, c.tabela) for c in comps] == [
        ("pevs", "289"),
        ("pevs", "291"),
        ("pevs", "pevs"),
        ("pam", "5457"),
    ]
    assert comps[2].presenca == {} and comps[1].presenca == {"PA": {2000: 2.0}}
    assert sorted(chamadas) == [
        ("ibge_pam", ("40143",), "5457"),
        ("ibge_pevs", ("3433",), "289"),
        ("ibge_pevs", ("3455",), "291"),
        ("ibge_pevs", ("9999",), "289"),
    ]
    assert cross._componentes({"pevs": ("ibge_pevs", ()), "pam": ("ibge_pam", ())}) == []
    assert len(chamadas) == 4


def test_side_tables_lista_as_tabelas_de_cada_lado_sem_repetir():
    """The tables in which each survey has a code, from which the screen takes the names of
    the halves. Two codes in the same table count once; the code with no row enters with the
    survey's name, as in ``missing``; the survey with no code gets an empty list."""
    cross = _cross()
    c = cross._Componente
    componentes = [
        c("pevs", "291", {}, {}),
        c("pevs", "289", {}, {}),
        c("pevs", "289", {}, {}),  # a second code in the same table
        c("pevs", "pevs", {}, {}),
        c("pam", "5457", {}, {}),
    ]
    assert cross._side_tables(componentes) == {"pevs": ["289", "291", "pevs"], "pam": ["5457"]}
    assert cross._side_tables([]) == {"pevs": [], "pam": []}


@pytest.mark.parametrize(
    ("pevs", "pam", "linhas", "esperado"),
    [
        # Carvão vegetal, measured on prod 2026-12-05: the PEVS side is both of its tables.
        (
            ["3433", "3455"],
            [],
            {("3433", "289"): {"PA": {2000: 4.0}}, ("3455", "291"): {"PA": {2000: 6.0}}},
            {"pevs": ["289", "291"], "pam": []},
        ),
        # Soja and the other seven PAM-only agrupamentos: no PEVS side at all.
        (
            [],
            ["40124"],
            {("40124", "5457"): {"SP": {2000: 20.0}}},
            {"pevs": [], "pam": ["5457"]},
        ),
        # Açaí and castanha-de-caju: the native extraction and the crop.
        (
            ["3404"],
            ["40143"],
            {("3404", "289"): {"CE": {2000: 0.2}}, ("40143", "5457"): {"CE": {2000: 5.3}}},
            {"pevs": ["289"], "pam": ["5457"]},
        ),
    ],
)
def test_export_coefficient_diz_as_tabelas_de_cada_lado(monkeypatch, pevs, pam, linhas, esperado):
    """The screen named the PEVS half "extração nativa" in every agrupamento and drew a PEVS
    half where there is none: in carvão vegetal it is the extração AND the silvicultura, and
    in the eight PAM-only agrupamentos the indicator said "extração 0,0". The server sends the
    tables of each side, taken from the same components the sums read (v1.108.41)."""
    _catalogo_coef(monkeypatch, pevs=pevs, pam=pam)
    _gold_producao(monkeypatch, linhas)
    _gold_exportacao(monkeypatch, {2000: 1e6}, {"PA": 1e6})
    assert _seam().export_coefficient("x")["side_tables"] == esperado


def test_export_coefficient_sem_ano_nenhum_ainda_diz_as_tabelas(monkeypatch):
    """The payload with no year at all (nothing exported with production) also names the
    halves: the screen writes them on the indicator and the legend even with no number."""
    _catalogo_coef(monkeypatch, pevs=["3433", "3455"], pam=[], comex=["44021000"])
    _gold_producao(
        monkeypatch,
        {("3433", "289"): {"PA": {2000: 4.0}}, ("3455", "291"): {"PA": {2000: 6.0}}},
    )
    _gold_exportacao(monkeypatch, {}, {})
    out = _seam().export_coefficient("x")
    assert out["timeseries"] == [] and out["by_uf"] == []
    assert out["side_tables"] == {"pevs": ["289", "291"], "pam": []}


# ── value added: set-based (ONE query per level), never one per code ───────────


def test_value_added_batches_codes_per_level(monkeypatch):
    seam = _seam()
    monkeypatch.setattr(
        _curation(),
        "_current_code_levels",
        lambda: {
            ("mdic_comex", "ncm", "A"): "commodity_pura",
            ("mdic_comex", "ncm", "B"): "commodity_pura",
            ("mdic_comex", "ncm", "C"): "manufaturado_industrial",
            ("ibge_pevs", "289", "Z"): "commodity_pura",  # other source — out of scope
            ("mdic_comex", "ncm", "D"): "not_a_level",  # free-text value outside the 8-level scale
        },
    )
    calls = []

    def fake_price(codes, uf_codes=()):
        calls.append(codes)
        base = _base()
        return {2020: base.PricedYear(2.0, 2e9, 2e9, 1e9, 1e9)}

    monkeypatch.setattr(_base(), "_export_price_by_year", fake_price)

    out = seam.value_added()

    # ONE read per present level — flat in the number of codes — that brings the value, the
    # weight and the two halves of the price together (v1.108.40; it was two series).
    assert calls == [("A", "B"), ("C",)]
    assert out["n_codes"] == 3
    assert out["levels"] == ["commodity_pura", "manufaturado_industrial"]  # ordinal order
    row = out["series"][0]
    assert row["y"] == 2020
    pura, ind = row["levels"]["commodity_pura"], row["levels"]["manufaturado_industrial"]
    assert pura["v"] == 2.0 and ind["v"] == 2.0
    # weight (mil t) + absolute unit price (US$/kg) surfaced per level
    assert pura["w"] == 1000.0 and ind["w"] == 1000.0  # 1e9 kg ÷1e6 → mil t
    assert pura["price"] == 2.0 and ind["price"] == 2.0  # (2 US$bi ÷ 1000 mil t)×1e3
    assert pura["pricedShare"] == 1.0  # every shipment with a value also has a weight
    assert out["premium"] == 1.0  # equal prices → most ÷ least = 1


# ── catalog caching: flask-caching TTL (refreshable), not process-lifetime ─────


def test_produto_catalog_is_ttl_cached_not_process_lifetime(monkeypatch):
    """The crosswalk/catalog reads honor the serving cache policy: memoized via
    flask-caching (CACHE_DEFAULT_TIMEOUT), so a warm instance converges to the
    nightly dbt rebuild — unlike functools.lru_cache, which never expires."""
    seam = _seam()
    # flask-caching memoize marker (lru_cache has cache_clear, not uncached)
    assert hasattr(seam.produto_catalog, "uncached")
    assert hasattr(seam._crosswalk_df, "uncached")
    assert hasattr(seam._production_family_by_agrupamento, "uncached")
    assert hasattr(seam._code_to_agrupamento, "uncached")

    calls = {"n": 0}

    def fake_run(query, params):
        calls["n"] += 1
        return pd.DataFrame(
            [
                {
                    "agrupamento_id": "x",
                    "agrupamento_nome": "X",
                    "source": "pevs",
                    "code": "1",
                    "tabela": "289",
                }
            ]
        )

    monkeypatch.setattr(seam.gateway, "run_query", fake_run)
    monkeypatch.setattr(_base(), "get_settings", lambda: Settings(gcp_project_id="p"))
    app, cache = _bind_simplecache()

    with app.app_context():
        cache.clear()
        assert seam.produto_catalog()["x"]["pevs"] == ["1"]
        seam.produto_catalog()  # served from cache
        assert calls["n"] == 1
        cache.clear()  # cache expiry/invalidation → re-queries (lru never would)
        seam.produto_catalog()
        assert calls["n"] == 2


def test_produto_catalog_skips_null_id_rows_and_stays_json_safe(monkeypatch):
    """A crosswalk row with a NULL agrupamento_id (a catalog entry saved without an
    agrupamento — prod codes pevs:3433/3434) must be SKIPPED, not turned into a
    NaN float dict key. Such a key 500s the WHOLE /api/catalog: the JSON provider's
    sort_keys can't order float(NaN) against the str ids, taking down every
    cross-source view. Regression guard for that outage."""
    seam = _seam()

    def fake_run(query, params):
        # one valid row + two poison rows (NULL id, the exact prod shape: codes 3433/3434,
        # one NaN-float and one None so both missing-value flavors are covered).
        return pd.DataFrame(
            {
                "agrupamento_id": ["acai", float("nan"), None],
                "agrupamento_nome": ["Açaí", None, None],
                "source": ["pevs", "pevs", "pevs"],
                "code": ["3403", "3433", "3434"],
                "tabela": ["289", "289", "289"],
            }
        )

    monkeypatch.setattr(seam.gateway, "run_query", fake_run)
    monkeypatch.setattr(_base(), "get_settings", lambda: Settings(gcp_project_id="p"))
    app, cache = _bind_simplecache()

    with app.app_context():
        cache.clear()
        cat = seam.produto_catalog()

    # only the valid row survives; the id-less rows are dropped, never a key
    assert set(cat) == {"acai"}
    assert cat["acai"]["pevs"] == ["3403"]
    assert not any(pd.isna(k) for k in cat)
    # the actual failure mode: sort_keys must not raise "'<' not supported
    # between instances of 'float' and 'str'"
    json.dumps(cat, sort_keys=True)


# ── app: unknown /api paths are JSON 404, never the SPA index.html ─────────────


def test_unknown_api_path_returns_json_404(monkeypatch):
    pytest.importorskip("flask_caching")
    import embrapa_dashboard.config as config_mod
    from embrapa_dashboard.webapi import app as app_mod
    from embrapa_dashboard.webapi import seam

    # create_app binds the cache via init_cache_safely → config.get_settings (a
    # lazy import), so patch the source module. _env_file=None keeps it hermetic.
    def _stub_settings():
        return Settings(_env_file=None, gcp_project_id="p")

    monkeypatch.setattr(config_mod, "get_settings", _stub_settings)
    app = app_mod.create_app()
    app.config.update(TESTING=True)
    client = app.test_client()

    for resp in (client.get("/api/definitely-not-a-route"), client.post("/api/nope")):
        assert resp.status_code == 404
        assert resp.content_type.startswith("application/json")
        assert resp.get_json()["error"] == "rota da API não encontrada"

    # Registered routes still win over the catch-all.
    # routes.py calls seam.produto_catalog_with_family (the facade's re-exported
    # binding — the family-tagged catalog), so this route test patches the facade.
    monkeypatch.setattr(
        seam, "produto_catalog_with_family", lambda: {"x": {"name": "X", "family": "massa"}}
    )
    resp = client.get("/api/catalog")
    assert resp.status_code == 200 and resp.get_json() == {"x": {"name": "X", "family": "massa"}}
    assert client.get("/healthz").status_code == 200


# ── effective_value_column: convention → column with fallback chain ────────────


def test_effective_value_column_pevs_picks_requested_when_mart_has_it():
    seam = _seam()
    from embrapa_dashboard.webapi.registries import banco_by_id

    pevs = banco_by_id("ibge_pevs")
    col, label = seam.effective_value_column(pevs, {"currency": "BRL", "correction": "IGP-M"})
    assert col == "val_real_igpm_brl"
    # No base handed in → the honest fallback, still true and still last (v1.105.0).
    assert label == "Valor real (IGP-M) — R$ · a preços do mês mais recente do índice"


def test_effective_value_column_names_the_month_its_values_are_at():
    """The base read off the summed frame becomes the label's last clause — and only on a
    deflated column: a nominal value is at the prices of its own year."""
    import datetime as dt

    from embrapa_dashboard.webapi import price_base
    from embrapa_dashboard.webapi.registries import banco_by_id

    seam = _seam()
    pevs = banco_by_id("ibge_pevs")
    base = price_base.PriceBase(dt.date(2026, 10, 1))
    _, label = seam.effective_value_column(pevs, {"currency": "BRL", "correction": "IPCA"}, base)
    assert label == "Valor real (IPCA) — R$ · a preços de outubro de 2026"

    _, nominal = seam.effective_value_column(
        pevs, {"currency": "BRL", "correction": "Nominal"}, base
    )
    assert "a preços" not in nominal

    # A cross column names the PTAX day too — inside the parenthesis, where the exchange
    # rate is described — and the FOB/CIF note of a trade banco stays before the month.
    cross = price_base.PriceBase(dt.date(2026, 10, 1), dt.date(2026, 11, 14))
    _, via_brasil = seam.effective_value_column(
        pevs, {"currency": "USD", "correction": "IPCA"}, cross
    )
    assert "ao câmbio de 14/11/2026" in via_brasil
    assert via_brasil.endswith(" · a preços de outubro de 2026")
    _, comex = seam.effective_value_column(
        banco_by_id("mdic_comex"), {"currency": "USD", "correction": "CPI"}, base
    )
    assert comex.index("FOB") < comex.index("a preços de outubro de 2026")


def test_effective_value_column_pevs_falls_back_to_brl_when_combo_absent():
    """USD + IGP-M is not in the mart (ALLOWED_VALUE_COLUMNS), so the seam swaps it
    for the same correction in BRL and flags the substitution in the label."""
    seam = _seam()
    from embrapa_dashboard.webapi.registries import banco_by_id

    pevs = banco_by_id("ibge_pevs")
    col, label = seam.effective_value_column(pevs, {"currency": "USD", "correction": "IGP-M"})
    assert col == "val_real_igpm_brl"
    assert "R$" in label and "moeda indisponível" in label


def test_effective_value_column_serves_the_own_currency_deflator():
    """US$ × CPI is a DIFFERENT column from US$ × IPCA, not a relabelling of it.

    Both are 'real dollars'; they differ in which economy's prices corrected them and
    at which moment the exchange rate was applied. If these two ever resolved to one
    column, the strip would offer a choice the data does not make."""
    seam = _seam()
    from embrapa_dashboard.webapi.registries import banco_by_id

    pevs = banco_by_id("ibge_pevs")
    col, label = seam.effective_value_column(pevs, {"currency": "USD", "correction": "CPI"})
    assert col == "val_real_cpi_usd"
    assert label == (
        "Valor real (CPI · inflação dos EUA) — US$ · a preços do mês mais recente do índice"
    )

    via_brasil, _ = seam.effective_value_column(pevs, {"currency": "USD", "correction": "IPCA"})
    assert via_brasil == "val_real_ipca_usd" != col

    col, label = seam.effective_value_column(pevs, {"currency": "EUR", "correction": "HICP"})
    assert col == "val_real_hicp_eur"
    assert "zona do euro" in label


def test_effective_value_column_own_currency_deflator_on_a_trade_banco():
    """The customs value IS US$, so CPI deflates it with no exchange rate at all — and
    the FOB/CIF basis note still has to travel with the label."""
    seam = _seam()
    from embrapa_dashboard.webapi.registries import banco_by_id

    col, label = seam.effective_value_column(
        banco_by_id("un_comtrade"), {"currency": "USD", "correction": "CPI"}
    )
    assert col == "val_real_cpi_usd"
    assert "EUA" in label and "FOB" in label and "CIF" in label


def test_a_foreign_index_asked_for_another_currency_drops_to_nominal_not_to_brl():
    """R$ × CPI is not a missing column — it is a question with no meaning.

    The IGP-M × US$ fallback swaps the CURRENCY because the measurement (Brazilian
    prices) survives the swap. Here it would not: answering with a Brazilian index
    would give back exactly what the researcher declined by choosing CPI. Nominal in
    the requested currency keeps the symbol honest and corrects nothing, and the label
    says which."""
    seam = _seam()
    from embrapa_dashboard.webapi.registries import banco_by_id

    pevs = banco_by_id("ibge_pevs")
    col, label = seam.effective_value_column(pevs, {"currency": "BRL", "correction": "CPI"})
    assert col == "val_yearfx_brl"
    assert "nominal" in label.lower() and "CPI não corrige BRL" in label
    # …and it must NOT have quietly become a Brazilian correction.
    assert "IPCA" not in label

    col, _ = seam.effective_value_column(pevs, {"currency": "USD", "correction": "HICP"})
    assert col == "val_yearfx_usd"


def test_value_gap_alternatives_can_offer_the_own_currency_deflator(monkeypatch):
    """The gap note offers alternatives IN THE SAME CURRENCY. For a US$ convention that
    set now includes CPI — and must still exclude the Brazilian indices with no US$
    column, which the allowlist filter (not a second hardcoded list) takes care of."""
    import pandas as pd

    seam = _seam()
    gap_rows = pd.DataFrame({"reference_year": [1990], "rows_without_value": [5]})
    asked: list[str] = []

    def fake_gap(source, *, value_column):
        asked.append(value_column)
        return pd.DataFrame()

    monkeypatch.setattr(seam.gateway, "fetch_annual_value_gap", fake_gap)
    out = seam._value_gap_alternatives("ibge_pevs", "val_real_ipca_usd", gap_rows)
    assert set(out) == {"CPI"}
    assert asked == ["val_real_cpi_usd"]


def test_value_gap_alternatives_never_suggest_a_pairing_the_screen_does_not_offer(monkeypatch):
    """val_real_ipca_usd still exists in the marts, but since v1.88.0 the strip no longer
    offers a Brazilian index under US$. A US$ · CPI gap note that said "IPCA reaches these
    years" would send the researcher after a button that is not there — so under US$ there
    is no alternative to ask about, and under R$ only the other Brazilian indices."""
    import pandas as pd

    seam = _seam()
    gap_rows = pd.DataFrame({"reference_year": [1990], "rows_without_value": [5]})
    asked: list[str] = []

    def fake_gap(source, *, value_column):
        asked.append(value_column)
        return pd.DataFrame()

    monkeypatch.setattr(seam.gateway, "fetch_annual_value_gap", fake_gap)

    assert seam._value_gap_alternatives("ibge_pam", "val_real_cpi_usd", gap_rows) == {}
    assert asked == []

    out = seam._value_gap_alternatives("ibge_pam", "val_real_ipca_brl", gap_rows)
    assert set(out) == {"IGP-M", "IGP-DI"}
    assert sorted(asked) == ["val_real_igpdi_brl", "val_real_igpm_brl"]


def test_effective_value_column_final_fallback_to_real_ipca_brl(monkeypatch):
    """When neither the requested combo NOR its BRL sibling is in the mart, the
    fallback chain bottoms out at val_real_ipca_brl."""
    seam = _seam()
    from embrapa_dashboard.webapi.registries import banco_by_id

    pevs = banco_by_id("ibge_pevs")
    # Shrink the allowlist to exclude both the requested column and its BRL sibling.
    monkeypatch.setattr(seam.sqlbuild, "ALLOWED_VALUE_COLUMNS", frozenset({"val_real_ipca_brl"}))
    col, label = seam.effective_value_column(pevs, {"currency": "USD", "correction": "IGP-M"})
    assert col == "val_real_ipca_brl"
    assert label == "Valor real (IPCA) — R$ · a preços do mês mais recente do índice"


# ── snapshot: PEVS-shaped (production marts) + the dead/None banco path ────────


def test_snapshot_returns_empty_shape_for_non_live_banco():
    seam = _seam()
    out = seam.snapshot("sefaz_nfe", {"currency": "BRL", "correction": "IPCA"})
    assert out["products"] is None and out["uf_data"] is None and out["uf_yearly"] is None
    assert out["value_column"] is None and out["value_label"] == ""


def test_snapshot_pevs_threads_the_tabela_axis_to_every_production_reader(monkeypatch):
    """A chosen half of the survey must reach EVERY reader, not just the first.

    gold_pevs_production carries extraction and silviculture together. If one reader
    gets the filter and another does not, the same panel shows a scoped headline over an
    unscoped map — the two disagreeing about which half they describe, with nothing on
    screen saying so. 'all' must resolve to None (every table), the survey's own total.
    """
    seam = _seam()
    seen: dict[str, object] = {}

    def _rec(key):
        def fake(**kw):
            seen[key] = kw.get("tabela")
            return pd.DataFrame()

        return fake

    monkeypatch.setattr(seam.gateway, "fetch_products", lambda b: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_quality_by_source", lambda source=None: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_product_timeseries", lambda *a, **k: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_quality_timeseries", lambda b: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_quality_by_product", lambda b: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_production_overview", _rec("ov"))
    monkeypatch.setattr(seam.gateway, "fetch_production_by_uf", _rec("uf"))
    monkeypatch.setattr(seam.gateway, "fetch_production_by_uf_yearly", _rec("ufy"))

    seam.snapshot("ibge_pevs", {"currency": "BRL", "correction": "IPCA"}, {"tabela": "291"})
    assert seen == {"ov": "291", "uf": "291", "ufy": "291"}

    seen.clear()
    seam.snapshot("ibge_pevs", {"currency": "BRL", "correction": "IPCA"}, {"tabela": "all"})
    assert seen == {"ov": None, "uf": None, "ufy": None}


def test_snapshot_pevs_threads_basket_window_and_value_column(monkeypatch):
    """PEVS snapshot: every production reader gets the resolved value column +
    parsed year window + basket; overview gains q_mass/q_vol from product_ts."""
    seam = _seam()
    recorded = {}

    def fake_products(banco_id):
        return pd.DataFrame([{"code": "1", "name": "Açaí"}])

    def fake_pts(
        source,
        year_start=None,
        year_end=None,
        codes=(),
        value_column=None,
        uf_codes=(),
        with_rows=False,
    ):
        recorded["pts"] = dict(
            source=source,
            y0=year_start,
            y1=year_end,
            codes=codes,
            value_column=value_column,
            with_rows=with_rows,
        )
        return pd.DataFrame(
            [
                {
                    "code": "1",
                    "reference_year": 2020,
                    "total_qty_native": 2e3,
                    "q_mass": 2e3,
                    "q_vol": float("nan"),
                    "family": "massa",
                }
            ]
        )

    def fake_overview(
        year_start=None,
        year_end=None,
        product_codes=(),
        value_column=None,
        source=None,
        tabela=None,
        with_price_base=False,
    ):
        recorded["ov"] = dict(
            value_column=value_column,
            source=source,
            tabela=tabela,
            with_price_base=with_price_base,
        )
        return pd.DataFrame(
            [
                {
                    "reference_year": 2020,
                    "total_value": 9.0,
                    "price_base_month": pd.Timestamp("2026-10-01"),
                    "price_base_fx_date": pd.NaT,
                }
            ]
        )

    monkeypatch.setattr(seam.gateway, "fetch_products", fake_products)
    monkeypatch.setattr(seam.gateway, "fetch_quality_by_source", lambda source=None: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_product_timeseries", fake_pts)
    monkeypatch.setattr(seam.gateway, "fetch_production_overview", fake_overview)
    monkeypatch.setattr(seam.gateway, "fetch_production_by_uf", lambda **k: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_production_by_uf_yearly", lambda **k: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_quality_timeseries", lambda b: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_quality_by_product", lambda b: pd.DataFrame())

    out = seam.snapshot(
        "ibge_pevs",
        {"currency": "BRL", "correction": "IPCA"},
        {"basket": ["1"], "startDate": "2018-01-01", "endDate": "2021"},
    )
    assert recorded["pts"]["codes"] == ("1",)
    assert recorded["pts"]["y0"] == 2018 and recorded["pts"]["y1"] == 2021
    assert recorded["pts"]["value_column"] == "val_real_ipca_brl"
    # The series carries the Gold rows behind each point: the hero's "Linhas" counter.
    assert recorded["pts"]["with_rows"] is True
    assert recorded["ov"]["source"] == "ibge_pevs"
    # No `tabela` in the summary → None = every table, which is what the
    # reader emitted before the axis existed. The axis must be opt-IN, never a default
    # that silently narrows an unfiltered panel to one half.
    assert recorded["ov"]["tabela"] is None
    # overview carries the q_mass summed from product_ts' per-family q_mass column.
    assert float(out["overview_ts"].loc[0, "q_mass"]) == 2e3
    assert out["value_column"] == "val_real_ipca_brl"
    # The base is read off the overview in the SAME select that summed it, then dropped
    # from the frame: the payload names it, the frame leaves as it was before v1.105.0.
    assert recorded["ov"]["with_price_base"] is True
    assert out["price_base"] == {"column": "val_real_ipca_brl", "month": "2026-10", "fxDate": None}
    assert out["value_label"].endswith(" · a preços de outubro de 2026")
    assert not {"price_base_month", "price_base_fx_date"} & set(out["overview_ts"].columns)


def test_snapshot_comtrade_uses_comtrade_overview_and_no_geo(monkeypatch):
    """COMTRADE snapshot: routes to fetch_comtrade_overview (cmd_codes), renames
    total_value_usd→total_value, and carries no per-UF geography (uf_data None)."""
    seam = _seam()
    recorded = {}

    def fake_overview(
        year_start=None,
        year_end=None,
        cmd_codes=(),
        flow=None,
        customs=None,
        market=None,
        value_column=None,
        with_price_base=False,
    ):
        recorded["cmd_codes"] = cmd_codes
        recorded["value_column"] = value_column
        recorded["customs"] = customs  # the regime filter reaches the comtrade overview
        recorded["market"] = market  # the market-nature filter reaches it too
        return pd.DataFrame([{"reference_year": 2022, "total_value_usd": 4.0}])

    monkeypatch.setattr(seam.gateway, "fetch_products", lambda b: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_quality_by_source", lambda source=None: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_product_timeseries", lambda *a, **k: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_comtrade_overview", fake_overview)
    monkeypatch.setattr(seam.gateway, "fetch_quality_timeseries", lambda b: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_quality_by_product", lambda b: pd.DataFrame())

    out = seam.snapshot(
        "un_comtrade", {"currency": "USD", "correction": "Nominal"}, {"basket": ["080121"]}
    )
    assert recorded["cmd_codes"] == ("080121",)
    # The requested currency×correction now drives the overview measure (the trade
    # mart carries the full matrix) instead of being hard-locked to USD.
    assert recorded["value_column"] == "val_yearfx_usd"
    assert out["uf_data"] is None and out["uf_yearly"] is None
    assert "total_value" in out["overview_ts"].columns
    assert float(out["overview_ts"].loc[0, "total_value"]) == 4.0


def test_snapshot_comtrade_threads_customs_and_market_to_productts(monkeypatch):
    """The regime (customs) + tipo-de-mercado (market) filters must reach the COMTRADE
    productTS reader — NOT only the overview — because the views recompute every
    displayed value from productTS, so a filter that skipped it would leave the charts
    showing all-regime totals (audit HIGH finding). COMEX (which has neither dimension)
    must NOT receive them."""
    seam = _seam()
    recorded = {}

    def fake_pts(*a, **k):
        recorded["customs"] = k.get("customs", "MISSING")
        recorded["market"] = k.get("market", "MISSING")
        return pd.DataFrame()

    monkeypatch.setattr(seam.gateway, "fetch_products", lambda b: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_quality_by_source", lambda source=None: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_product_timeseries", fake_pts)
    monkeypatch.setattr(
        seam.gateway,
        "fetch_comtrade_overview",
        lambda **k: pd.DataFrame([{"reference_year": 2022, "total_value_usd": 4.0}]),
    )
    monkeypatch.setattr(
        seam.gateway,
        "fetch_comex_overview",
        lambda **k: pd.DataFrame([{"reference_year": 2022, "total_value_usd": 4.0}]),
    )
    monkeypatch.setattr(seam.gateway, "fetch_comex_by_uf", lambda **k: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_comex_by_uf_yearly", lambda **k: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_quality_timeseries", lambda b: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_quality_by_product", lambda b: pd.DataFrame())

    conv = {"currency": "USD", "correction": "Nominal"}
    seam.snapshot("un_comtrade", conv, {"customs": "C01", "market": "consumo"})
    assert recorded["customs"] == "C01"
    assert recorded["market"] == "consumo"

    # COMEX has neither dimension → the productTS reader must not receive them.
    seam.snapshot("mdic_comex", conv, {"customs": "C01", "market": "consumo"})
    assert recorded["customs"] == "MISSING"
    assert recorded["market"] == "MISSING"


def test_snapshot_comtrade_customs_all_and_absent_resolve_to_none(monkeypatch):
    """'all'/absent customs+market both → None on productTS (sum every regime/purpose),
    so an unfiltered COMTRADE request is byte-identical to before those dims existed."""
    seam = _seam()
    recorded = {}

    def fake_pts(*a, **k):
        recorded["customs"] = k.get("customs", "MISSING")
        recorded["market"] = k.get("market", "MISSING")
        return pd.DataFrame()

    monkeypatch.setattr(seam.gateway, "fetch_products", lambda b: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_quality_by_source", lambda source=None: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_product_timeseries", fake_pts)
    monkeypatch.setattr(
        seam.gateway,
        "fetch_comtrade_overview",
        lambda **k: pd.DataFrame([{"reference_year": 2022, "total_value_usd": 4.0}]),
    )
    monkeypatch.setattr(seam.gateway, "fetch_quality_timeseries", lambda b: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_quality_by_product", lambda b: pd.DataFrame())

    conv = {"currency": "USD", "correction": "Nominal"}
    seam.snapshot("un_comtrade", conv, {"customs": "all", "market": "all"})
    assert recorded["customs"] is None and recorded["market"] is None

    seam.snapshot("un_comtrade", conv, None)
    assert recorded["customs"] is None and recorded["market"] is None


def test_snapshot_comex_brl_request_serves_real_brl_column_not_usd(monkeypatch):
    """The mock-FX regression fix: a BRL display on COMEX must thread the REAL
    year-FX BRL column into EVERY value reader (overview, productTS, by-UF, year×UF)
    — never the USD column the frontend would then cross-convert via a mock rate."""
    seam = _seam()
    recorded = {}

    def fake_overview(
        year_start=None,
        year_end=None,
        ncm_codes=(),
        flow=None,
        value_column=None,
        with_price_base=False,
    ):
        recorded["overview"] = value_column
        return pd.DataFrame([{"reference_year": 2022, "total_value_usd": 7.0}])

    def fake_by_uf(year_start=None, year_end=None, ncm_codes=(), flow=None, value_column=None):
        recorded["uf"] = value_column
        return pd.DataFrame([{"state_acronym": "SP", "total_value_usd": 3.0}])

    def fake_by_uf_yearly(
        year_start=None,
        year_end=None,
        ncm_codes=(),
        flow=None,
        value_column=None,
        with_rows=False,
    ):
        recorded["uf_yearly"] = value_column
        recorded["uf_yearly_rows"] = with_rows
        return pd.DataFrame(
            [{"state_acronym": "SP", "reference_year": 2022, "total_value_usd": 3.0}]
        )

    def fake_pts(
        source,
        year_start=None,
        year_end=None,
        codes=(),
        value_column=None,
        uf_codes=(),
        flow=None,
        with_rows=False,
    ):
        recorded["pts"] = value_column
        recorded["pts_rows"] = with_rows
        return pd.DataFrame()

    monkeypatch.setattr(seam.gateway, "fetch_products", lambda b: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_quality_by_source", lambda source=None: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_product_timeseries", fake_pts)
    monkeypatch.setattr(seam.gateway, "fetch_comex_overview", fake_overview)
    monkeypatch.setattr(seam.gateway, "fetch_comex_by_uf", fake_by_uf)
    monkeypatch.setattr(seam.gateway, "fetch_comex_by_uf_yearly", fake_by_uf_yearly)
    monkeypatch.setattr(seam.gateway, "fetch_quality_timeseries", lambda b: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_quality_by_product", lambda b: pd.DataFrame())

    out = seam.snapshot("mdic_comex", {"currency": "BRL", "correction": "Nominal"})
    assert recorded["overview"] == "val_yearfx_brl"
    assert recorded["uf"] == "val_yearfx_brl"
    assert recorded["uf_yearly"] == "val_yearfx_brl"
    assert recorded["pts"] == "val_yearfx_brl"
    # Both grids the hero's "Linhas" counter sums carry the Gold rows behind them.
    assert recorded["uf_yearly_rows"] is True and recorded["pts_rows"] is True
    # The value_column the snapshot reports is the real BRL column (no USD-derived
    # mock conversion), and the label states R$ + the FOB customs basis.
    assert out["value_column"] == "val_yearfx_brl"
    assert "R$" in out["value_label"] and "FOB" in out["value_label"]


def test_with_overview_quantities_none_when_product_ts_has_no_quantity_columns():
    """When product_ts lacks the q_mass/q_vol columns (or is empty), q_mass/q_vol
    fall back to None rather than crashing the groupby."""
    seam = _seam()
    overview = pd.DataFrame([{"reference_year": 2022, "total_value": 1.0}])
    out = seam._with_overview_quantities(overview, pd.DataFrame([{"reference_year": 2022}]))
    assert out.loc[0, "q_mass"] is None and out.loc[0, "q_vol"] is None


def test_with_overview_quantities_passthrough_on_empty_overview():
    seam = _seam()
    empty = pd.DataFrame()
    assert seam._with_overview_quantities(empty, pd.DataFrame()).empty
    assert seam._with_overview_quantities(None, None) is None


# ── source_meta / product_uf_ranking ──────────────────────────────────────────


def test_source_meta_returns_first_row_dict(monkeypatch):
    seam = _seam()
    monkeypatch.setattr(
        seam.gateway,
        "fetch_source_metadata",
        lambda source=None: pd.DataFrame([{"source": "ibge_pevs", "rows": 100}]),
    )
    monkeypatch.setattr(seam.gateway, "fetch_banco_metadata", lambda banco_id: pd.DataFrame())
    meta = seam.source_meta("ibge_pevs")
    # The provenance row is preserved verbatim...
    assert meta["source"] == "ibge_pevs" and meta["rows"] == 100
    # ...and augmented with the latest-year completeness signal (annual banco, no
    # year_end in this fixture → trivially complete, no months query).
    assert meta["latest_year_complete"] is True
    assert meta["months_in_latest_year"] is None
    # ...and the lifecycle maturity, sourced SOLELY from the BQ override table:
    # an empty override row means no maturity (the registry carries none anymore).
    assert meta["maturity"] is None


def test_source_meta_no_gold_provenance_for_absent_or_non_live(monkeypatch):
    """A non-live banco or an empty metadata row carries NO Gold provenance (no
    rows/year span). Maturity still comes solely from BigQuery — with no override
    row mocked here, that is None (the registry no longer provides a fallback)."""
    seam = _seam()
    monkeypatch.setattr(seam.gateway, "fetch_banco_metadata", lambda banco_id: pd.DataFrame())
    out = seam.source_meta("sefaz_nf")  # non-live: no Gold table
    assert "rows" not in out and out.get("maturity") is None
    monkeypatch.setattr(seam.gateway, "fetch_source_metadata", lambda source=None: pd.DataFrame())
    out2 = seam.source_meta("ibge_pevs")  # empty provenance row
    assert "rows" not in out2 and out2.get("maturity") is None


def test_source_meta_annual_banco_latest_year_always_complete(monkeypatch):
    """An annual banco (PEVS) has no month grain: its latest year is complete by
    construction (no months query is issued) — FINDING #3."""
    seam = _seam()
    monkeypatch.setattr(
        seam.gateway,
        "fetch_source_metadata",
        lambda source=None: pd.DataFrame([{"source": "ibge_pevs", "year_end": 2024}]),
    )
    monkeypatch.setattr(seam.gateway, "fetch_banco_metadata", lambda banco_id: pd.DataFrame())
    monkeypatch.setattr(
        seam.gateway,
        "fetch_comex_months_per_year",
        lambda: pytest.fail("annual banco must not query the monthly mart"),
    )
    meta = seam.source_meta("ibge_pevs")
    assert meta["latest_year_complete"] is True
    assert meta["months_in_latest_year"] is None
    assert meta["latest_complete_year"] == 2024


def test_source_meta_comex_partial_latest_year_flags_incomplete(monkeypatch):
    """COMEX 2026 has < 12 months → the latest year is PARTIAL; latest_complete_year
    falls back to 2025 so the frontend anchors YoY on the last full year."""
    seam = _seam()
    monkeypatch.setattr(
        seam.gateway,
        "fetch_source_metadata",
        lambda source=None: pd.DataFrame([{"source": "mdic_comex", "year_end": 2026}]),
    )
    monkeypatch.setattr(seam.gateway, "fetch_banco_metadata", lambda banco_id: pd.DataFrame())
    monkeypatch.setattr(
        seam.gateway,
        "fetch_comex_months_per_year",
        lambda: pd.DataFrame(
            [{"reference_year": 2025, "n_months": 12}, {"reference_year": 2026, "n_months": 5}]
        ),
    )
    meta = seam.source_meta("mdic_comex")
    assert meta["months_in_latest_year"] == 5
    assert meta["latest_year_complete"] is False
    assert meta["latest_complete_year"] == 2025


def test_source_meta_comex_full_latest_year_is_complete(monkeypatch):
    """A COMEX year with all 12 months is complete; latest_complete_year == year_end."""
    seam = _seam()
    monkeypatch.setattr(
        seam.gateway,
        "fetch_source_metadata",
        lambda source=None: pd.DataFrame([{"source": "mdic_comex", "year_end": 2024}]),
    )
    monkeypatch.setattr(seam.gateway, "fetch_banco_metadata", lambda banco_id: pd.DataFrame())
    monkeypatch.setattr(
        seam.gateway,
        "fetch_comex_months_per_year",
        lambda: pd.DataFrame([{"reference_year": 2024, "n_months": 12}]),
    )
    meta = seam.source_meta("mdic_comex")
    assert meta["months_in_latest_year"] == 12
    assert meta["latest_year_complete"] is True
    assert meta["latest_complete_year"] == 2024


def test_source_meta_unknown_banco_does_not_leak_pevs_cobertura(monkeypatch):
    """An UNKNOWN banco id must NOT inherit PEVS's static cobertura. banco_by_id silently
    falls back to PEVS, which previously stamped PEVS's coverage onto a nonexistent banco;
    the fix resolves WITHOUT that fallback so cobertura stays None (audit finding)."""
    seam = _seam()
    monkeypatch.setattr(seam.gateway, "fetch_banco_metadata", lambda banco_id: pd.DataFrame())
    meta = seam.source_meta("qualquer-coisa-inexistente")
    assert meta.get("cobertura") is None
    assert meta.get("maturity") is None


def test_source_meta_comex_unobserved_month_count_is_treated_complete(monkeypatch):
    """When the monthly mart has NO row for year_end (n_months unobserved — e.g. it lags
    gold_source_metadata after a partial rebuild), we have no evidence the year is partial,
    so it is treated as trivially complete: latest_complete_year stays year_end and the YoY
    anchor is NOT shifted back (matches the documented guard, audit finding)."""
    seam = _seam()
    monkeypatch.setattr(
        seam.gateway,
        "fetch_source_metadata",
        lambda source=None: pd.DataFrame([{"source": "mdic_comex", "year_end": 2026}]),
    )
    monkeypatch.setattr(seam.gateway, "fetch_banco_metadata", lambda banco_id: pd.DataFrame())
    # Mart only knows 2025 — 2026 (the metadata year_end) has no month-count row.
    monkeypatch.setattr(
        seam.gateway,
        "fetch_comex_months_per_year",
        lambda: pd.DataFrame([{"reference_year": 2025, "n_months": 12}]),
    )
    meta = seam.source_meta("mdic_comex")
    assert meta["months_in_latest_year"] is None
    assert meta["latest_year_complete"] is True
    assert meta["latest_complete_year"] == 2026


def test_source_meta_override_flips_maturity_and_coverage(monkeypatch):
    """The banco's row in research_inputs.banco_metadata gives its maturity and note —
    the no-redeploy Console flip (beta→estavel) — and overrides a coverage label. A NULL
    coverage column keeps the registry's label; the maturity has no registry copy to
    keep (``test_source_meta_override_table_absent_yields_no_maturity``)."""
    seam = _seam()
    monkeypatch.setattr(
        seam.gateway,
        "fetch_source_metadata",
        lambda source=None: pd.DataFrame([{"source": "un_comtrade", "year_end": 2024}]),
    )
    monkeypatch.setattr(
        seam.gateway,
        "fetch_banco_metadata",
        lambda banco_id: pd.DataFrame(
            [
                {
                    "maturity": "manutencao",  # the only maturity there is: the table's
                    "maturity_note": "Em correção.",
                    "maturity_date": None,  # NULL → stripped → no date
                    "cobertura_years": "1997 → presente",
                    "cobertura_atualizacao": None,
                    "cobertura_granularidade": None,
                }
            ]
        ),
    )
    meta = seam.source_meta("un_comtrade")
    assert meta["maturity"] == "manutencao"  # straight from the table
    assert meta["maturity_date"] is None
    assert meta["maturity_note"] == "Em correção."
    assert meta["cobertura"]["years"] == "1997 → presente"  # overridden field
    assert meta["cobertura"]["granularidade"]  # NULL override → registry default kept


def test_source_meta_override_table_absent_yields_no_maturity(monkeypatch):
    """A missing override table (NotFound) is 'no overrides'. Maturity lives ONLY in
    BigQuery now (the registry carries none), so an absent table → maturity None."""
    from google.api_core.exceptions import NotFound

    seam = _seam()
    monkeypatch.setattr(
        seam.gateway,
        "fetch_source_metadata",
        lambda source=None: pd.DataFrame([{"source": "un_comtrade", "year_end": 2023}]),
    )

    def _raise(banco_id):
        raise NotFound("table not found")

    monkeypatch.setattr(seam.gateway, "fetch_banco_metadata", _raise)
    meta = seam.source_meta("un_comtrade")
    assert meta["maturity"] is None  # BQ is the single source; no registry fallback


def test_product_uf_ranking_pevs_and_comex(monkeypatch):
    seam = _seam()
    recorded = {}

    def fake_prod(**k):
        recorded["pevs"] = k
        return pd.DataFrame([{"state_acronym": "PA", "total_value": 5.0}])

    def fake_comex(**k):
        recorded["comex"] = k
        return pd.DataFrame([{"state_acronym": "SP", "total_value_usd": 7.0}])

    monkeypatch.setattr(seam.gateway, "fetch_production_by_uf", fake_prod)
    monkeypatch.setattr(seam.gateway, "fetch_comex_by_uf", fake_comex)
    pevs = seam.product_uf_ranking("ibge_pevs", "1", {"currency": "BRL", "correction": "IPCA"})
    assert recorded["pevs"]["product_codes"] == ("1",)
    assert list(pevs["state_acronym"]) == ["PA"]
    comex = seam.product_uf_ranking("mdic_comex", "0801", {})
    assert recorded["comex"]["ncm_codes"] == ("0801",)
    assert list(comex["state_acronym"]) == ["SP"]


def test_product_uf_ranking_none_without_geo(monkeypatch):
    seam = _seam()
    # COMTRADE has no 'geo' capability → ranking is unavailable.
    assert seam.product_uf_ranking("un_comtrade", "080121", {}) is None
    assert seam.product_uf_ranking("sefaz_nfe", "1", {}) is None


# ── productivity: crops list, default-crop fallback, None without yield ────────


def test_productivity_defaults_to_first_crop_when_requested_absent(monkeypatch):
    seam = _seam()
    monkeypatch.setattr(
        seam.gateway,
        "fetch_products",
        lambda b: pd.DataFrame([{"code": "2713", "name": "Café"}, {"code": "9", "name": "Soja"}]),
    )
    monkeypatch.setattr(
        seam.gateway,
        "fetch_productivity",
        lambda *a, **k: pd.DataFrame(columns=["reference_year", "state_acronym"]),
    )
    out = seam.productivity("ibge_pam", "nonexistent")
    assert out["active"] == "2713" and out["active_name"] == "Café"
    assert {c["code"] for c in out["crops"]} == {"2713", "9"}


def test_productivity_none_when_banco_lacks_yield():
    seam = _seam()
    # PEVS has no 'yield' capability.
    assert seam.productivity("ibge_pevs", "1") is None


def test_ppm_is_live_production_shaped_without_yield():
    """PPM is a live, PEVS-shaped production source: in _LIVE_SOURCES, NOT a trade
    source, and (livestock → no planted area) has no productivity/'yield'."""
    from embrapa_dashboard.webapi import seam, seam_base

    assert "ibge_ppm" in seam_base._LIVE_SOURCES
    assert "ibge_ppm" not in seam._TRADE  # BRL-native production, not origin→dest flow
    assert "ibge_ppm" not in seam._MONTHLY_SOURCES  # annual, like PEVS/PAM
    assert _seam().productivity("ibge_ppm", None) is None


def test_source_registries_have_no_live_drift():
    """Drift guard across the parallel source registries. A banco with a Gold product table
    (``gateway._PRODUCT_SOURCES``) or inspectable tables (``gateway._INSPECT_TABLES``) that is
    NOT in ``seam_base._LIVE_SOURCES`` would be SILENTLY dead end-to-end: every seam reader
    early-returns ``None``/``[]`` for a non-live banco, so its dashboard surface — including the
    'Dados' view — vanishes even though the gateway supports it. This invariant (every data
    source / inspectable banco is live) fails LOUDLY the moment a future banco is added to one
    registry but forgotten in ``_LIVE_SOURCES`` — the exact class of regression that the
    'PPM is gated off' report mistook for a live bug (it had already been wired in #147)."""
    from embrapa_dashboard.serving import gateway
    from embrapa_dashboard.webapi import seam_base

    live = set(seam_base._LIVE_SOURCES)
    product = set(gateway._PRODUCT_SOURCES)
    inspectable = set(gateway._INSPECT_TABLES)

    # every banco with a Gold product table must be live (else overview/geo/… early-return None)
    assert product <= live, f"product sources missing from _LIVE_SOURCES: {product - live}"
    # every inspectable banco must be live (else seam.inspectable_tables returns [] despite the
    # gateway allowlist — the 'Dados' view would silently disappear for that banco)
    assert inspectable <= live, (
        f"inspectable bancos missing from _LIVE_SOURCES: {inspectable - live}"
    )
    # ibge_ppm (live since v1.3.0 / #147) must be present in all three
    assert {"ibge_ppm"} <= product & inspectable & live


def test_productivity_none_when_no_crops(monkeypatch):
    seam = _seam()
    monkeypatch.setattr(seam.gateway, "fetch_products", lambda b: pd.DataFrame())
    assert seam.productivity("ibge_pam", None) is None


# ── partner_data / monthly_data: capability gating + dispatch ──────────────────


def test_partner_data_dispatches_by_banco(monkeypatch):
    seam = _seam()
    recorded = {}
    # `update` returns None, so the fake hands back the FRAME. (It used `setdefault`, which
    # returns the kwargs dict: the seam passed it along unread until v1.105.0, when it
    # started reading the price base off what the reader returned.)
    monkeypatch.setattr(
        seam.gateway,
        "fetch_comex_partners",
        lambda **k: recorded.update(comex=k) or pd.DataFrame([{"country_code": "156"}]),
    )
    monkeypatch.setattr(
        seam.gateway,
        "fetch_comtrade_partners",
        lambda **k: recorded.update(comtrade=k) or pd.DataFrame([{"partner_code": "156"}]),
    )
    seam.partner_data("mdic_comex", {"basket": ["0801"], "startDate": "2019", "endDate": "2021"})
    assert recorded["comex"]["ncm_codes"] == ("0801",)
    assert recorded["comex"]["year_start"] == 2019 and recorded["comex"]["year_end"] == 2021
    seam.partner_data("un_comtrade", {"basket": ["080121"]})
    assert recorded["comtrade"]["cmd_codes"] == ("080121",)


def test_partner_data_none_without_partner_capability():
    seam = _seam()
    assert seam.partner_data("ibge_pevs") is None


def _reader_parameters(fn) -> set[str]:
    """The parameters of a memoized gateway reader, the ones a fake standing in for it would
    accept in silence. A seam call passing anything else is a TypeError in production."""
    import inspect

    return set(inspect.signature(getattr(fn, "uncached", fn)).parameters)


def test_products_by_uf_gates_on_uf_and_dispatches_by_banco(monkeypatch):
    """products_by_uf returns None without a UF selection, and dispatches to the
    right mart/columns/flow per banco when a UF is selected."""
    seam = _seam()
    accepted = _reader_parameters(seam.gateway.fetch_products_by_uf)
    recorded = {}
    monkeypatch.setattr(
        seam.gateway,
        "fetch_products_by_uf",
        lambda **k: recorded.update(k) or pd.DataFrame([{"product_code": "4407"}]),
    )
    # No UF → None (Visão geral already covers the nationwide product ranking)
    assert seam.products_by_uf("mdic_comex", {}) is None
    assert seam.products_by_uf("mdic_comex", {"states": []}) is None
    # COMEX export form: USD/Nominal → val_yearfx_usd, flow=export, UF pushed down
    out = seam.products_by_uf(
        "mdic_comex",
        {"states": ["AC"], "basket": ["4407"]},
        {"currency": "USD", "correction": "Nominal"},
    )
    assert out is not None
    assert recorded["table_key"] == "serving_comex_annual"
    assert recorded["code_column"] == "ncm_code" and recorded["name_column"] == "ncm_description"
    assert recorded["flow"] == "export"
    assert recorded["uf_codes"] == ("AC",) and recorded["codes"] == ("4407",)
    assert recorded["value_column"] == "val_yearfx_usd"
    assert set(recorded) <= accepted, set(recorded) - accepted
    # PEVS production form: product columns, NO flow predicate
    recorded.clear()
    seam.products_by_uf("ibge_pevs", {"states": ["PA"]})
    assert recorded["table_key"] == "serving_pevs_annual"
    assert recorded["code_column"] == "product_code"
    assert recorded.get("flow") is None
    # The table travels with each row without being asked for: the reader groups by the
    # produto, (code, tabela), in every banco (v1.108.69, tests/test_code_in_both_tables.py).
    assert set(recorded) <= accepted, set(recorded) - accepted


def test_products_by_uf_none_without_geo_capability():
    seam = _seam()
    # un_comtrade has no `geo` (origin is a reporter country, not a UF)
    assert seam.products_by_uf("un_comtrade", {"states": ["AC"]}) is None


@pytest.mark.parametrize(
    "banco, mart", [("ibge_pam", "serving_pam_annual"), ("ibge_ppm", "serving_ppm_annual")]
)
def test_products_by_uf_answers_pam_and_ppm_from_their_own_marts(monkeypatch, banco, mart):
    """Until v1.107.0 PAM and PPM fell through to ``return None``: the território profile
    said "sem produtos" for every UF of both, while the município level (Gold) named them.

    Each reads the pre-aggregated table its snapshot reads — so the composition and the
    map beside it agree — with the PEVS column shape the three share, the SIDRA table
    travelling with each row (PPM has two: herd and animal production) and the table axis
    threaded, never a trade ``flow``."""
    seam = _seam()
    accepted = _reader_parameters(seam.gateway.fetch_products_by_uf)
    recorded = {}
    monkeypatch.setattr(
        seam.gateway,
        "fetch_products_by_uf",
        lambda **k: recorded.update(k) or pd.DataFrame([{"product_code": "1"}]),
    )
    out = seam.products_by_uf(
        banco,
        {"states": ["MT", "GO"], "basket": ["2670"], "startDate": "2010", "endDate": "2020"},
        {"currency": "BRL", "correction": "IPCA"},
    )
    assert out is not None
    assert recorded["table_key"] == mart
    assert recorded["code_column"] == "product_code"
    assert recorded["name_column"] == "product_description"
    assert recorded["uf_codes"] == ("MT", "GO") and recorded["codes"] == ("2670",)
    assert (recorded["year_start"], recorded["year_end"]) == (2010, 2020)
    assert recorded["value_column"] == "val_real_ipca_brl"
    assert set(recorded) <= accepted, set(recorded) - accepted
    assert recorded.get("flow") is None
    assert "tabela" in recorded  # the axis is threaded (None = every table)
    assert seam.products_by_uf_available(banco) is True


def test_every_live_geo_banco_has_a_composition_reader_by_uf():
    """The território profile asks every geo banco "o que esta UF produz". A banco left
    without a reader is how PAM and PPM answered "sem produtos" for every UF until
    v1.107.0 — so the registry must cover every live geo banco, and adding one without a
    reader fails HERE instead of on the researcher's screen. (The screen still degrades
    honestly — ``available: false`` — but that is the fallback, not the plan.)"""
    seam = _seam()
    from embrapa_dashboard.webapi.registries import BANCOS

    geo_vivos = {b.id for b in BANCOS if b.id in seam._LIVE_SOURCES and "geo" in b.provides}
    assert geo_vivos, "o varredor não achou banco geográfico — o teste ficou obsoleto"
    sem_leitor = sorted(b for b in geo_vivos if not seam.products_by_uf_available(b))
    assert not sem_leitor, f"banco geográfico sem leitor de composição por UF: {sem_leitor}"
    # And the converse: no reader is claimed for a banco that cannot answer by UF.
    assert seam.products_by_uf_available("un_comtrade") is False
    assert seam.products_by_uf_available("sefaz_nf") is False  # geo, but not live
    assert seam.products_by_uf_available("nao_existe") is False


@pytest.mark.parametrize(
    "banco, esperado",
    [
        ("ibge_pevs", True),
        ("ibge_pam", True),
        ("ibge_ppm", True),
        ("mdic_comex", False),  # origin is a UF, not a município
        ("un_comtrade", False),  # no national geography
        ("sefaz_nf", False),  # município grain declared, but not live
        ("nao_existe", False),  # banco_by_id would silently map it to PEVS
    ],
)
def test_products_by_municipio_available_follows_the_municipio_grain(banco, esperado):
    seam = _seam()
    assert seam.products_by_municipio_available(banco) is esperado


# The monthly mart's monetary columns once dbt has rebuilt it with the v1.77.0 matrix.
_SEAS_COLS = frozenset(
    {"val_yearfx_usd", "val_yearfx_brl", "val_real_ipca_brl", "val_real_ipca_usd"}
)


def test_monthly_data_comex_only(monkeypatch):
    seam = _seam()
    recorded = {}
    monkeypatch.setattr(seam.gateway, "fetch_comex_seasonality_columns", lambda: _SEAS_COLS)
    monkeypatch.setattr(
        seam.gateway,
        "fetch_comex_seasonality",
        lambda **k: recorded.update(k) or pd.DataFrame([{"month": 1, "total_value": 5.0}]),
    )
    out = seam.monthly_data("mdic_comex", {"basket": ["0801"]})
    assert recorded["ncm_codes"] == ("0801",)
    assert not out["rows"].empty
    # COMTRADE has no monthly grain capability.
    assert seam.monthly_data("un_comtrade") is None
    assert seam.monthly_data("ibge_pevs") is None


def test_monthly_data_sums_the_column_the_conventions_resolve(monkeypatch):
    """Sazonalidade follows the strip like the Sankey and the ranking (v1.77.0)."""
    seam = _seam()
    recorded = {}
    monkeypatch.setattr(seam.gateway, "fetch_comex_seasonality_columns", lambda: _SEAS_COLS)
    monkeypatch.setattr(
        seam.gateway, "fetch_comex_seasonality", lambda **k: recorded.update(k) or pd.DataFrame()
    )
    out = seam.monthly_data("mdic_comex", {}, conv={"currency": "BRL", "correction": "IPCA"})
    assert recorded["value_column"] == out["value_column"] == "val_real_ipca_brl"
    assert "IPCA" in out["value_label"] and "R$" in out["value_label"]
    # No convention → the customs-native reading, for direct callers.
    assert seam.monthly_data("mdic_comex", {})["value_column"] == "val_yearfx_usd"


def test_monthly_data_degrades_to_nominal_while_the_mart_lacks_the_column(monkeypatch):
    """A merge deploys the app and rebuilds the marts IN PARALLEL — on 2026-09-09 the app
    was live 3m32s before the mart. Asking the old mart for `val_real_ipca_brl` would fail
    for everyone on the default convention; the seam serves the nominal US$ it always had
    and the label says so, instead of claiming a correction that did not happen."""
    seam = _seam()
    recorded = {}
    monkeypatch.setattr(
        seam.gateway, "fetch_comex_seasonality_columns", lambda: frozenset({"val_yearfx_usd"})
    )
    monkeypatch.setattr(
        seam.gateway, "fetch_comex_seasonality", lambda **k: recorded.update(k) or pd.DataFrame()
    )
    out = seam.monthly_data("mdic_comex", {}, conv={"currency": "BRL", "correction": "IPCA"})
    assert recorded["value_column"] == out["value_column"] == "val_yearfx_usd"
    assert out["value_label"].startswith("Valor nominal — US$")
    assert "ainda não tem a correção" in out["value_label"]


# ── cross_metric_refs / cross_series ───────────────────────────────────────────


def test_cross_metric_refs_lists_only_known_display_unit_metrics():
    seam = _seam()
    refs = seam.cross_metric_refs()
    keys = {f"{r['banco']}:{r['metric']}" for r in refs}
    assert keys <= set(seam.CROSS_DISPLAY_UNIT)
    assert "ibge_pevs:prod_value" in keys
    # The planted half is offered on its own (v1.106.0): the prod_* series are extraction.
    assert {"ibge_pevs:silv_value", "ibge_pevs:silv_mass", "ibge_pevs:silv_volume"} <= keys
    assert "mdic_comex:exp_price" in keys  # derived metric is offered
    assert "un_comtrade:world_exp" in keys


def test_cross_series_none_for_unknown_metric():
    seam = _seam()
    assert seam.cross_series("ibge_pevs", "not_a_metric") is None
    assert seam.cross_series("sefaz_nfe", "exp_value") is None


# The window of a cross series is its banco's SERVED span, gold_source_metadata (v1.108.42).
# These are the spans prod served on 2026-11-29; the literals they replace said COMEX 1997–2024,
# COMTRADE 1989–2024 and the world total 2022–2023.
_SERVED = {"ibge_pevs": (1986, 2025), "mdic_comex": (1997, 2026), "un_comtrade": (2000, 2025)}


def _served_coverage(monkeypatch, seam, spans=_SERVED) -> list:
    """Serve ``spans`` from gold_source_metadata; returns the sources asked for."""
    asked: list = []

    def fetch(source=None):
        asked.append(source)
        if source not in spans:
            return pd.DataFrame()
        y0, y1 = spans[source]
        return pd.DataFrame([{"source": source, "year_start": y0, "year_end": y1}])

    monkeypatch.setattr(seam.gateway, "fetch_source_metadata", fetch)
    return asked


@pytest.mark.parametrize(
    ("banco", "metric", "span"),
    [
        ("mdic_comex", "exp_value", [1997, 2026]),  # the literal stopped at 2024
        ("un_comtrade", "exp_value", [2000, 2025]),  # the literal said 1989–2024
        ("un_comtrade", "world_exp", [2000, 2025]),  # the literal said 2022–2023
    ],
)
def test_cross_series_window_is_the_banco_served_span(monkeypatch, banco, metric, span):
    """No window asked (the picker's own read): the series reads, and reports, exactly what
    the banco serves — the partial current year of COMEX included, which the screen marks."""
    seam = _seam()
    asked = _served_coverage(monkeypatch, seam)
    seen = {}
    monkeypatch.setattr(
        seam.gateway,
        "fetch_cross_series",
        lambda m, **k: seen.update(k) or pd.DataFrame([{"reference_year": span[1], "value": 1e9}]),
    )
    out = seam.cross_series(banco, metric)
    assert out["coverage"] == span
    assert (seen["year_start"], seen["year_end"]) == tuple(span)
    assert asked == [banco]
    # An explicit window still wins inside the span.
    out = seam.cross_series(banco, metric, 2010, 2020)
    assert (seen["year_start"], seen["year_end"]) == (2010, 2020)
    assert out["coverage"] == span


def test_cross_series_refuses_a_banco_that_serves_no_span(monkeypatch):
    """No metadata row (an empty source emits none): no series, and no data read made with a
    guessed window."""
    seam = _seam()
    _served_coverage(monkeypatch, seam, spans={})
    lidos = []
    vazio = pd.DataFrame(columns=["reference_year", "value"])
    monkeypatch.setattr(
        seam.gateway, "fetch_cross_series", lambda *a, **k: lidos.append(k) or vazio
    )
    assert seam.cross_series("mdic_comex", "exp_value") is None
    assert lidos == []


def test_banco_coverage_reads_only_live_bancos_and_refuses_null_years(monkeypatch):
    base = _base()
    asked = _served_coverage(monkeypatch, base, spans={"mdic_comex": (1997, 2026)})
    assert base.banco_coverage("sefaz_nf") is None
    assert asked == []  # a banco with no Gold table is not even asked
    assert base.banco_coverage("mdic_comex") == [1997, 2026]
    monkeypatch.setattr(
        base.gateway,
        "fetch_source_metadata",
        lambda source=None: pd.DataFrame([{"year_start": None, "year_end": None}]),
    )
    assert base.banco_coverage("mdic_comex") is None


def test_cross_series_pevs_prod_value_scales_to_bi(monkeypatch):
    seam = _seam()
    _served_coverage(monkeypatch, seam)
    seen = {}
    monkeypatch.setattr(
        seam.gateway,
        "fetch_production_overview",
        lambda **k: seen.update(k) or pd.DataFrame([{"reference_year": 2020, "total_value": 5e9}]),
    )
    out = seam.cross_series("ibge_pevs", "prod_value", 2020, 2020)
    assert out["unit"] == "R$ bi"
    assert out["points"] == [{"y": 2020, "v": 5.0}]
    # "da extração vegetal" is what the series says, so the read is pinned to t289 —
    # without it the overview summed silviculture too (7.3× in 2024).
    assert seen["tabela"] == "289"


def test_cross_series_pevs_silv_value_reads_the_planted_half(monkeypatch):
    seam = _seam()
    _served_coverage(monkeypatch, seam)
    seen = {}
    monkeypatch.setattr(
        seam.gateway,
        "fetch_production_overview",
        lambda **k: (
            seen.update(k) or pd.DataFrame([{"reference_year": 2024, "total_value": 41.2e9}])
        ),
    )
    out = seam.cross_series("ibge_pevs", "silv_value", 2024, 2024)
    assert out["label"] == "Valor da silvicultura"
    assert out["points"] == [{"y": 2024, "v": 41.2}]
    assert seen["tabela"] == "291"


def test_cross_series_pevs_prod_mass_filters_family_and_scales(monkeypatch):
    seam = _seam()
    _served_coverage(monkeypatch, seam)
    seen = {}
    monkeypatch.setattr(
        seam.gateway,
        "fetch_product_timeseries",
        lambda *a, **k: (
            seen.update(k)
            or pd.DataFrame(
                [
                    {"reference_year": 2020, "total_qty_native": 4e3, "family": "massa"},
                    {"reference_year": 2020, "total_qty_native": 9e6, "family": "volume"},
                ]
            )
        ),
    )
    out = seam.cross_series("ibge_pevs", "prod_mass", 2020, 2020)
    assert out["unit"] == "mil t"
    assert out["points"] == [{"y": 2020, "v": 4.0}]  # 4e3 t / 1e3 — volume excluded
    assert seen["tabela"] == "289"  # the mass of the extraction, not of both halves


def test_cross_series_comex_exp_value_scales_to_bi(monkeypatch):
    seam = _seam()
    _served_coverage(monkeypatch, seam)
    monkeypatch.setattr(
        seam.gateway,
        "fetch_cross_series",
        lambda metric, year_start=None, year_end=None, codes=(), uf_codes=(), **_k: pd.DataFrame(
            [{"reference_year": 2022, "value": 3e9}]
        ),
    )
    out = seam.cross_series("mdic_comex", "exp_value", 2022, 2022)
    assert out["unit"] == "US$ bi" and out["points"] == [{"y": 2022, "v": 3.0}]


# ── valueColumn: what a cross series' value IS (v1.108.42) ─────────────────────────────────
# The Cruzamento does not follow the strip's convention: each series is read in a convention the
# BFF fixes (the PEVS value corrected by the IPCA, the trade in declared dollars). `priceBase`
# alone cannot tell the screen which: it is null for a nominal series AND for a corrected one
# whose tables lack the base columns. `valueColumn` names the column read, and the screen's
# "corrigido pelo IPCA" / "valores nominais" come from it, so it must BE the column read — not a
# second copy of it that can drift. This drives every series the picker offers through its real
# reader path down to the SQL builder, and compares.


def test_cross_series_value_column_is_the_column_its_reader_sums(monkeypatch):
    seam, base, cross = _seam(), _base(), _cross()
    _served_coverage(monkeypatch, seam)
    lido: dict = {}

    # PEVS value: the overview reader is told the column to sum, and dates it (the base columns
    # a mart built since v1.105.0 carries), so the payload's `priceBase` names a column too.
    def overview(**k):
        lido["coluna"] = k["value_column"]
        return pd.DataFrame(
            [
                {
                    "reference_year": 2020,
                    "total_value": 1e9,
                    "price_base_month": "2026-10-01",
                    "price_base_fx_date": None,
                }
            ]
        )

    # PEVS quantity: what is drawn is `total_qty_native`, whatever value column rides along.
    def timeseries(*a, **k):
        lido["coluna"] = None
        return pd.DataFrame(
            [
                {"reference_year": 2020, "total_qty_native": 1e3, "family": f}
                for f in ("massa", "volume")
            ]
        )

    # Trade: the gateway's own SQL builder, through the uncached reader, says what it sums.
    def cross_annual(table, *, measure_column, **k):
        lido["coluna"] = measure_column if measure_column.startswith("val_") else None
        return "select 1", {}

    # The export price: the value half of the price, through its uncached reader.
    def cross_price_annual(table, *, value_column, **k):
        lido["coluna"] = value_column
        return "select 1", {}

    # One row as the marts answer once they carry the base columns (v1.105.0) — the trade
    # reads only ask for them then, so the schema below says they are there.
    linha = pd.DataFrame(
        [
            {
                "reference_year": 2020,
                "value": 1e9,
                "total_value": 1e9,
                "total_qty": 1e9,
                "priced_value": 1e9,
                "priced_qty": 1e9,
                "total_usd": 1e9,
                "unvalued_usd": None,
                "price_base_month": "2026-10-01",
                "price_base_fx_date": None,
            }
        ]
    )
    settings = Settings(gcp_project_id="p")
    monkeypatch.setattr(seam.gateway, "fetch_production_overview", overview)
    monkeypatch.setattr(seam.gateway, "fetch_product_timeseries", timeseries)
    monkeypatch.setattr(
        seam.gateway, "_fetch_cross_series_cached", seam.gateway._fetch_cross_series_cached.uncached
    )
    monkeypatch.setattr(seam.gateway.sqlbuild, "cross_annual", cross_annual)
    monkeypatch.setattr(seam.gateway.sqlbuild, "cross_price_annual", cross_price_annual)
    monkeypatch.setattr(seam.gateway, "run_query", lambda sql, params: linha.copy())
    monkeypatch.setattr(seam.gateway, "get_settings", lambda: settings)
    monkeypatch.setattr(
        seam.gateway, "fetch_table_columns", lambda *a: seam.gateway.sqlbuild.PRICE_BASE_COLUMNS
    )
    monkeypatch.setattr(base, "_export_price_halves", base._export_price_halves.uncached)
    monkeypatch.setattr(base, "_export_price_halves_cpi", base._export_price_halves_cpi.uncached)
    monkeypatch.setattr(base, "get_settings", lambda: settings)

    vistos, datadas = {}, []
    for key in cross.CROSS_DISPLAY_UNIT:
        banco, metric = key.split(":")
        lido.clear()
        out = seam.cross_series(banco, metric, 2020, 2020)
        assert "coluna" in lido, f"{key}: no reader was reached"
        assert out["valueColumn"] == lido["coluna"], key
        vistos[key] = out["valueColumn"]
        # A base dates the column the value was read from: the PEVS and the export price write
        # the column by hand twice (the read and the payload) and `_cross_value_column` names
        # it once more, copies of one fact that this keeps in step.
        if out["priceBase"] is not None:
            assert out["priceBase"]["column"] == out["valueColumn"], key
            datadas.append(key)

    # The invariant is not vacuous: every corrected series carried a base, and no quantity did.
    assert datadas == [
        "ibge_pevs:prod_value",
        "ibge_pevs:silv_value",
        "mdic_comex:exp_value",
        "mdic_comex:imp_value",
        "mdic_comex:exp_price",
        "un_comtrade:exp_value",
        "un_comtrade:imp_value",
        "un_comtrade:world_exp",
    ]

    # And what that is since v1.108.44 ("corrigir sempre", 2026-12-05): the PEVS value
    # corrected by the IPCA, every trade value and the export price by the US CPI-U, the
    # quantities none. Until then the trade read `val_yearfx_usd`, the dollars of each year.
    assert vistos == {
        "ibge_pevs:prod_value": "val_real_ipca_brl",
        "ibge_pevs:prod_mass": None,
        "ibge_pevs:prod_volume": None,
        "ibge_pevs:silv_value": "val_real_ipca_brl",
        "ibge_pevs:silv_mass": None,
        "ibge_pevs:silv_volume": None,
        "mdic_comex:exp_value": "val_real_cpi_usd",
        "mdic_comex:imp_value": "val_real_cpi_usd",
        "mdic_comex:exp_weight": None,
        "mdic_comex:exp_price": "val_real_cpi_usd",
        "un_comtrade:exp_value": "val_real_cpi_usd",
        "un_comtrade:imp_value": "val_real_cpi_usd",
        "un_comtrade:world_exp": "val_real_cpi_usd",
    }


def test_gateway_cross_value_column_names_the_summed_money_column():
    gateway = _seam().gateway
    for metric, spec in gateway._CROSS_METRICS.items():
        esperado = spec[1] if spec[1].startswith("val_") else None
        assert gateway.cross_value_column(metric) == esperado, metric
    assert gateway.cross_value_column("mdic_comex:exp_weight") is None  # a weight is no money
    assert gateway.cross_value_column("mdic_comex:exp_price") is None  # not served here
    assert gateway.cross_value_column("not:a_metric") is None


# ── _is_mass_basis ────────────────────────────────────────────────────────


def test_is_mass_basis_true_only_for_pure_massa(monkeypatch):
    seam = _seam()
    monkeypatch.setattr(
        _cross(),
        "_production_family_by_agrupamento",
        lambda: {"castanha": {"massa"}, "madeira": {"volume"}, "*": {"massa", "volume"}},
    )
    assert seam._is_mass_basis("castanha") is True
    assert seam._is_mass_basis("madeira") is False
    assert seam._is_mass_basis(None) is False  # the "*" all-products basket is mixed


def test_a_counted_crop_is_not_a_mass_basis_so_it_leaves_the_weight_ratios(monkeypatch):
    """Coco-da-baía is counted in mil frutos (IBGE Anuário 2023), so its PAM side is the family
    'contagem'. The export coefficient and the gate price divide a trade WEIGHT by a production
    MASS: the family gate must refuse a count — before the reclassification the coconut passed it
    as 'massa' and the ratio divided kilos by thousands of fruits."""
    seam = _seam()
    monkeypatch.setattr(
        _cross(),
        "_production_family_by_agrupamento",
        lambda: {"soja": {"massa"}, "coco": {"contagem"}, "abacaxi": {"contagem"}},
    )
    assert seam._is_mass_basis("soja") is True
    assert seam._is_mass_basis("coco") is False
    assert seam._is_mass_basis("abacaxi") is False


# ── market_share / price_spread / trade_mirror: happy paths ───────────────────


def test_market_share_happy_path_with_by_product(monkeypatch):
    seam = _seam()
    monkeypatch.setattr(
        _base(),
        "produto_catalog",
        lambda: {
            "castanha": {
                "name": "Castanha",
                "comex": ["0801"],
                "comtrade": ["080121"],
                "pevs": ["1"],
            }
        },
    )

    def fake_xyear(metric, codes, uf_codes=()):
        return {2022: 2e9} if metric.startswith("mdic_comex") else {2022: 8e9}

    monkeypatch.setattr(_base(), "_xyear", fake_xyear)
    # No world reporter-count query in this unit test → no completeness clamp.
    monkeypatch.setattr(_cross(), "_world_latest_complete_year", lambda: None)
    out = seam.market_share("castanha")
    assert out["unit"] == "US$ bi"
    row = out["series"][0]
    assert row["y"] == 2022 and row["br"] == 2.0 and row["world"] == 8.0
    assert row["share"] == pytest.approx(25.0)  # 2 / 8 * 100
    assert out["by_product"][0]["code"] == "castanha"
    assert out["by_product"][0]["share"] == pytest.approx(25.0)


def test_price_spread_happy_path_markup(monkeypatch):
    seam = _seam()
    monkeypatch.setattr(_cross(), "_is_mass_basis", lambda cid: True)
    monkeypatch.setattr(
        _base(),
        "produto_catalog",
        lambda: {
            "castanha": {
                "name": "Castanha",
                "comex": ["0801"],
                "comtrade": ["080121"],
                "pevs": ["1"],
                _base()._TABELAS: _tabelas_do_catalogo(
                    pevs=["1"], comex=["0801"], comtrade=["080121"]
                ),
            }
        },
    )
    # FOB = 6e9 US$ / 2e9 kg = 3 US$/kg, over shipments holding 6 of the year's 8 US$ bi.
    monkeypatch.setattr(
        _base(), "_export_price_halves", _export_price_halves([(2022, 8e9, 6e9, 2e9)])
    )
    # gate = value(US$) / (q(t) * 1000) = 2e6 / (1e3 * 1000) = 2 US$/kg
    monkeypatch.setattr(
        seam.gateway,
        "fetch_product_timeseries",
        lambda *a, **k: pd.DataFrame(
            [
                {
                    "reference_year": 2022,
                    "total_value": 2e6,
                    "total_qty_native": 1e3,
                    "priced_value_mass": 2e6,
                    "priced_qty_mass": 1e3,
                }
            ]
        ),
    )
    out = seam.price_spread("castanha")
    assert out["unit"] == "US$/kg"
    row = out["series"][0]
    assert row["y"] == 2022
    assert row["fob"] == pytest.approx(3.0) and row["gate"] == pytest.approx(2.0)
    assert row["spread"] == pytest.approx(1.0)
    assert row["markup"] == pytest.approx(1.5)
    assert row["fobPricedShare"] == pytest.approx(0.75)
    assert row["gatePricedShare"] == pytest.approx(1.0)


def test_price_spread_incompatible_for_volume_basis(monkeypatch):
    seam = _seam()
    monkeypatch.setattr(_cross(), "_is_mass_basis", lambda cid: False)
    out = seam.price_spread("madeira")
    assert out == {"unit": "US$/kg", "incompatible": True, "series": []}


def test_export_coefficient_incompatible_for_volume_basis(monkeypatch):
    seam = _seam()
    monkeypatch.setattr(_cross(), "_is_mass_basis", lambda cid: False)
    out = seam.export_coefficient("madeira")
    assert out["incompatible"] is True and out["by_uf"] == []


def test_export_coefficient_empty_timeseries_when_no_year_overlap(monkeypatch):
    """Mass basis + codes present, but PEVS and COMEX share no year → empty."""
    seam = _seam()
    _catalogo_coef(monkeypatch, pevs=["1"], pam=[], comex=["0801"])
    _gold_producao(monkeypatch, {("1", "289"): {"PA": {1986: 5.0}}})
    _gold_exportacao(monkeypatch, {2022: 1e6})
    out = seam.export_coefficient("x")
    assert out == {
        "unit": "mil t",
        "by_uf": [],
        "national": {},
        "timeseries": [],
        "states": [],
        # The halves are named even with no year (v1.108.41).
        "side_tables": {"pevs": ["289"], "pam": []},
    }


# ── The three readers that used to IGNORE the UF filter ───────────────────────
# Their maps showed all 27 states while the rest of the session was narrowed to the
# researcher's selection — the "displayed value computed over a different dataset
# than the filter" the geography audit removed everywhere else.


def test_product_uf_ranking_threads_states_to_the_production_gateway(monkeypatch):
    seam = _seam()
    recorded = {}

    def fake(**kw):
        recorded.update(kw)
        return pd.DataFrame()

    monkeypatch.setattr(seam.gateway, "fetch_production_by_uf", fake)
    seam.product_uf_ranking(
        "ibge_pevs", "3405", {"currency": "BRL", "correction": "IPCA"}, {"states": ["PA", "AM"]}
    )
    assert tuple(recorded["uf_codes"]) == ("PA", "AM")
    assert recorded["product_codes"] == ("3405",)


def test_product_uf_ranking_threads_states_on_the_comex_path(monkeypatch):
    """The COMEX branch keeps its export-only pin AND gains the UF scope."""
    seam = _seam()
    recorded = {}

    def fake(**kw):
        recorded.update(kw)
        return pd.DataFrame()

    monkeypatch.setattr(seam.gateway, "fetch_comex_by_uf", fake)
    seam.product_uf_ranking(
        "mdic_comex", "08012100", {"currency": "USD", "correction": "Nominal"}, {"states": ["MT"]}
    )
    assert tuple(recorded["uf_codes"]) == ("MT",)
    assert recorded["flow"] == "export"


def test_product_uf_ranking_sends_no_uf_scope_without_a_state_filter(monkeypatch):
    seam = _seam()
    recorded = {}

    def fake(**kw):
        recorded.update(kw)
        return pd.DataFrame()

    monkeypatch.setattr(seam.gateway, "fetch_production_by_uf", fake)
    seam.product_uf_ranking("ibge_pevs", "3405", {"currency": "BRL", "correction": "IPCA"}, None)
    assert tuple(recorded["uf_codes"]) == ()


def test_productivity_threads_states_and_echoes_them_back(monkeypatch):
    """Yield is a RATIO, so narrowing the rows changes the aggregate the serializer
    recomputes — the 'national' trajectory becomes the selected states'. The seam
    echoes `states` so the view can relabel instead of calling a subset national."""
    seam = _seam()
    recorded = {}

    monkeypatch.setattr(
        seam.gateway,
        "fetch_products",
        lambda banco_id: pd.DataFrame([{"code": "2713", "name": "Café"}]),
    )

    def fake_productivity(
        product_code, source="ibge_pam", year_start=None, year_end=None, uf_codes=()
    ):
        recorded.update(uf_codes=uf_codes)
        return pd.DataFrame(columns=["reference_year", "state_acronym"])

    monkeypatch.setattr(seam.gateway, "fetch_productivity", fake_productivity)
    out = seam.productivity("ibge_pam", "2713", {"states": ["MG", "SP"]})
    assert tuple(recorded["uf_codes"]) == ("MG", "SP")
    assert out["states"] == ["MG", "SP"]


def test_export_coefficient_narrows_BOTH_sides_of_the_ratio(monkeypatch):
    """The decisive one: production AND exports must be scoped together. Narrowing
    only the production half would divide the selected states' output by the WHOLE
    country's exports and silently deflate the coefficient — a wrong ratio, not a
    smaller one.

    Since v1.108.41 the production is read ONCE per (code, table), every UF and every year,
    and the scope is applied to those rows: the same read serves the country's
    completeness check, the recorte and each UF. The exports by UF are read with the key of
    "Brasil" too, and the recorte keeps its UFs' rows (decided 2026-12-05). So the scope is
    asserted on what is SUMMED: CE's exports and production, both in the reads, never reach
    PA's figures.
    """
    seam = _seam()
    _catalogo_coef(monkeypatch, pevs=["3405"], pam=[], comex=["08012100"])
    chamadas = _gold_producao(
        monkeypatch, {("3405", "289"): {"PA": {2000: 10.0}, "CE": {2000: 990.0}}}
    )
    leituras = _comex(monkeypatch, {"PA": {2000: 4e6}, "CE": {2000: 1e6}})
    out = seam.export_coefficient("x", ("PA",))
    assert ("serie", ("PA",)) in leituras
    assert ("por_uf", (2000, 2000), ()) in leituras
    # The production read carries no scope (and reads 3405 only in the extração, the table the
    # catalog registers it in, since v1.108.65)...
    assert chamadas == [("ibge_pevs", ("3405",), "289")]
    # ...and only PA's quantity is summed: 4 ÷ 10 = 40%, never 5 ÷ 1,000 = 0.5%.
    assert out["timeseries"] == [{"y": 2000, "v": pytest.approx(40.0)}]
    assert [u["uf"] for u in out["by_uf"]] == ["PA"]
    assert out["national"]["production"] == pytest.approx(10.0)
    assert out["national"]["exportV"] == pytest.approx(4.0)
    assert out["national"]["coefPct"] == pytest.approx(40.0)
    # And the scope is echoed so the view can relabel its "nacional" figures.
    assert out["states"] == ["PA"]


def test_trade_mirror_happy_path_discrepancy(monkeypatch):
    seam = _seam()
    # The coverage cap queries the Gold (and therefore get_settings): without this patch
    # the test passes on the dev's machine, which has a .env, and fails in CI, which does not.
    monkeypatch.setattr(_cross(), "_world_latest_complete_year", lambda: None)
    monkeypatch.setattr(
        _base(),
        "produto_catalog",
        lambda: {
            "castanha": {
                "name": "Castanha",
                "comex": ["0801"],
                "comtrade": ["080121"],
                "pevs": ["1"],
            }
        },
    )

    def fake_xyear(metric, codes, uf_codes=()):
        if metric.startswith("mdic_comex"):
            return {2022: 4e9}
        if metric == "un_comtrade:partner_exp":
            return {2022: 7e9}
        return {2022: 6e9}

    monkeypatch.setattr(_base(), "_xyear", fake_xyear)
    out = seam.trade_mirror("castanha")
    # The third "Reportado pelos parceiros" line (partner=Brazil on imports) must
    # be present so ViewMirror's third series gets data, per the contract.
    assert out["series"][0] == {"y": 2022, "mdic": 4.0, "comtrade": 6.0, "partners": 7.0}
    # |4-6| / ((4+6)/2) * 100 = 2 / 5 * 100 = 40
    assert out["discrepancy"][0]["v"] == pytest.approx(40.0)


def test_trade_mirror_partners_none_when_no_partner_data(monkeypatch):
    """A year present in mdic & comtrade but missing partner-reported data carries
    partners=None (the front end renders a gap, not a fabricated zero)."""
    seam = _seam()
    # The coverage cap queries the Gold (and therefore get_settings): without this patch
    # the test passes on the dev's machine, which has a .env, and fails in CI, which does not.
    monkeypatch.setattr(_cross(), "_world_latest_complete_year", lambda: None)
    monkeypatch.setattr(
        _base(),
        "produto_catalog",
        lambda: {
            "castanha": {
                "name": "Castanha",
                "comex": ["0801"],
                "comtrade": ["080121"],
                "pevs": ["1"],
            }
        },
    )

    def fake_xyear(metric, codes, uf_codes=()):
        if metric.startswith("mdic_comex"):
            return {2022: 4e9}
        if metric == "un_comtrade:partner_exp":
            return {}
        return {2022: 6e9}

    monkeypatch.setattr(_base(), "_xyear", fake_xyear)
    out = seam.trade_mirror("castanha")
    assert out["series"][0] == {"y": 2022, "mdic": 4.0, "comtrade": 6.0, "partners": None}


# ── Curadoria reads: attribute_editor_emails, worklist, current code levels ────────────


def test_attribute_editor_emails_lowercases_and_strips(monkeypatch):
    seam = _seam()
    # The gateway query filters `where email is not null`, so emails arrive as
    # non-null strings; the seam lowercases + strips them.
    monkeypatch.setattr(
        seam.gateway,
        "fetch_attribute_editors",
        lambda: pd.DataFrame([{"email": " Alice@EMBRAPA.br "}, {"email": "bob@x.org"}]),
    )
    assert seam.attribute_editor_emails() == {"alice@embrapa.br", "bob@x.org"}


def test_attribute_editor_emails_empty_on_notfound(monkeypatch):
    seam = _seam()
    from google.api_core.exceptions import NotFound

    def boom():
        raise NotFound("no allowlist table")

    monkeypatch.setattr(seam.gateway, "fetch_attribute_editors", boom)
    assert seam.attribute_editor_emails() == set()


def test_attribute_editor_emails_propagates_other_errors(monkeypatch):
    """A transient/permission fault must NOT be swallowed into 'open gate'."""
    seam = _seam()

    def boom():
        raise RuntimeError("transient BQ")

    monkeypatch.setattr(seam.gateway, "fetch_attribute_editors", boom)
    with pytest.raises(RuntimeError):
        seam.attribute_editor_emails()


def test_current_code_levels_empty_on_notfound(monkeypatch):
    seam = _seam()
    from google.api_core.exceptions import NotFound

    def boom():
        raise NotFound("scd2 view absent")

    monkeypatch.setattr(seam.gateway, "fetch_current_code_industrialization", boom)
    assert seam._current_code_levels() == {}


def test_curation_worklist_joins_catalog_entries_to_levels(monkeypatch):
    """The worklist reads the SAME live catalog the Curadoria editor uses
    (seam_curation.catalog_worklist) ⟕ the current levels, so the two features share
    banco+código+descrição+agrupamento and PAM/PPM are grouped by commodity."""
    from embrapa_dashboard.webapi import seam_curation

    seam = _seam()
    monkeypatch.setattr(
        _curation(),
        "_current_code_levels",
        lambda: {("mdic_comex", "ncm", "0801"): "commodity_acondicionada"},
    )
    # The catalog carries banco (short token), codigo_produto, agrupamento, agrupamento_id,
    # both descriptions and the table (a single-table banco's default, filled by the reader)
    # — a PAM row is included to prove PAM/PPM group by commodity.
    monkeypatch.setattr(
        seam_curation,
        "catalog_worklist",
        lambda: {
            "entries": [
                {
                    "banco": "comex",
                    "codigo_produto": "0801",
                    "agrupamento": "Castanha",
                    "agrupamento_id": "castanha",
                    "descricao_produto": "Castanhas",
                    "descricao_fonte": "Castanhas do Pará",
                    "tabela": "ncm",
                },
                {
                    "banco": "comex",
                    "codigo_produto": "0802",
                    "agrupamento": "Castanha",
                    "agrupamento_id": "castanha",
                    "descricao_produto": "Nozes",
                    "descricao_fonte": None,
                    "tabela": "ncm",
                },
                {
                    "banco": "pam",
                    "codigo_produto": "40102",
                    "agrupamento": "Arroz",
                    "agrupamento_id": "arroz",
                    "descricao_produto": "Arroz (em casca)",
                    "descricao_fonte": "Arroz",
                    "tabela": "5457",
                },
            ]
        },
    )
    out = seam.curation_worklist()
    assert out["total"] == 3 and out["classified"] == 1 and out["pending"] == 2
    assert out["by_level"]["commodity_acondicionada"] == 1
    classified_row = next(r for r in out["rows"] if r["code"] == "0801")
    assert classified_row["level"] == "commodity_acondicionada"
    assert classified_row["source"] == "mdic_comex"
    assert classified_row["commodity"] == "castanha"
    assert classified_row["agrupamento_nome"] == "Castanha"
    assert classified_row["name"] == "Castanhas do Pará"  # descricao_fonte preferred
    unclassified = next(r for r in out["rows"] if r["code"] == "0802")
    assert unclassified["level"] is None
    assert unclassified["name"] == "Nozes"  # falls back to descricao_produto
    # a PAM entry is present and grouped by its agrupamento (crosswalk lacks PAM/PPM)
    pam_row = next(r for r in out["rows"] if r["source"] == "ibge_pam")
    assert pam_row["commodity"] == "arroz" and pam_row["agrupamento_nome"] == "Arroz"


# ── value_added: empty until codes are classified ──────────────────────────────


def test_value_added_empty_when_nothing_classified(monkeypatch):
    seam = _seam()
    monkeypatch.setattr(_curation(), "_current_code_levels", lambda: {})
    out = seam.value_added()
    assert out == {
        "series": [],
        "levels": [],
        "premium": None,  # with no two levels with a price, the premium does NOT EXIST (v1.54.0)
        "predominant": None,
        "n_codes": 0,
    }


# ── crosswalk-derived indices: _xyear, _code_to_agrupamento, family-by-commodity ─


def test_xyear_maps_year_to_value(monkeypatch):
    """``_xyear`` feeds the in-year comparisons (market share, trade mirror, export
    coefficient): it names the metric's OWN column, so the Cruzamento's correction by the
    CPI-U (v1.108.44) never reaches them — a share of corrected over declared would mix the
    two."""
    seam = _seam()
    lido: dict = {}

    def ler(metric, codes=(), uf_codes=(), *, value_column=None):
        lido[metric] = value_column
        return pd.DataFrame(
            [{"reference_year": 2021, "value": 3.0}, {"reference_year": 2022, "value": 5.0}]
        )

    monkeypatch.setattr(seam.gateway, "fetch_cross_series", ler)
    assert seam._xyear("mdic_comex:exp_value", ("0801",)) == {2021: 3.0, 2022: 5.0}
    seam._xyear("mdic_comex:exp_weight", ("0801",))
    assert lido == {"mdic_comex:exp_value": "val_yearfx_usd", "mdic_comex:exp_weight": None}


def test_code_to_agrupamento_reverse_indexes_every_source(monkeypatch):
    seam = _seam()
    monkeypatch.setattr(
        _base(),
        "produto_catalog",
        lambda: {
            "castanha": {
                "name": "Castanha",
                "pevs": ["1"],
                "comex": ["0801"],
                "comtrade": ["080121"],
                _base()._TABELAS: _tabelas_do_catalogo(
                    pevs=["1"], comex=["0801"], comtrade=["080121"]
                ),
            }
        },
    )
    idx = seam._code_to_agrupamento()
    # Keyed by the produto, (source, tabela, code), since v1.108.65.
    assert idx[("ibge_pevs", "289", "1")] == "castanha"
    assert idx[("mdic_comex", "ncm", "0801")] == "castanha"
    assert idx[("un_comtrade", "hs", "080121")] == "castanha"


def test_production_family_by_agrupamento_indexes_run_query(monkeypatch):
    seam = _seam()
    monkeypatch.setattr(_cross(), "get_settings", lambda: Settings(gcp_project_id="p"))
    monkeypatch.setattr(
        seam.gateway,
        "run_query",
        lambda q, p: pd.DataFrame(
            [
                {"cid": "castanha", "family": "massa"},
                {"cid": "madeira", "family": "volume"},
                {"cid": "*", "family": "massa"},
                {"cid": "*", "family": "volume"},
            ]
        ),
    )
    app, cache = _bind_simplecache()
    with app.app_context():
        cache.clear()
        idx = seam._production_family_by_agrupamento()
    assert idx["castanha"] == {"massa"}
    assert idx["madeira"] == {"volume"}
    assert idx["*"] == {"massa", "volume"}


def test_produto_catalog_with_family_tags_each_commodity(monkeypatch):
    """The catalog is tagged with each commodity's single PEVS family; a commodity
    with no PEVS side (or a mixed family set) collapses to None, so the family-gated
    export-coefficient / price-spread pickers drop it."""
    seam = _seam()
    monkeypatch.setattr(
        _base(),
        "produto_catalog",
        lambda: {
            "castanha": {
                "id": "castanha",
                "name": "Castanha",
                "pevs": ["1"],
                "comex": ["0801"],
                "comtrade": [],
            },
            "madeira": {
                "id": "madeira",
                "name": "Madeira",
                "pevs": ["2"],
                "comex": [],
                "comtrade": [],
            },
            "soja": {
                "id": "soja",
                "name": "Soja",
                "pevs": [],
                "comex": ["1201"],
                "comtrade": [],
            },
        },
    )
    monkeypatch.setattr(
        _cross(),
        "_production_family_by_agrupamento",
        lambda: {"castanha": {"massa"}, "madeira": {"volume"}},
    )
    cat = seam.produto_catalog_with_family()
    assert cat["castanha"]["family"] == "massa"  # single mass family
    assert cat["madeira"]["family"] == "volume"  # single volume family
    assert cat["soja"]["family"] is None  # no PEVS side → no family
    assert cat["castanha"]["name"] == "Castanha"  # the rest of the entry survives


# ── curation writers: header capture from the request context ──────────────────


def test_record_code_level_forwards_headers_to_writer(monkeypatch):
    seam = _seam()
    from embrapa_dashboard.serving import attribute_engineering as curation

    captured = {}

    def fake_writer(source, code, level, headers, change_id=None, tabela=None):
        captured.update(source=source, code=code, level=level, headers=headers, change_id=change_id)
        return {"ok": True}

    monkeypatch.setattr(curation, "record_code_industrialization", fake_writer)
    # No request context → headers default to {}.
    out = seam.record_code_level("mdic_comex", "0801", "processada", change_id="abc")
    assert out == {"ok": True}
    assert captured["source"] == "mdic_comex" and captured["level"] == "processada"
    assert captured["headers"] == {} and captured["change_id"] == "abc"


# ── P6: per-UF scoping threads through the cross-source / curated / seasonality seam ──


def test_cross_series_threads_uf_to_uf_capable_readers(monkeypatch):
    """cross_series passes uf_codes to the PEVS production + COMEX cross readers."""
    seam = _seam()
    _served_coverage(monkeypatch, seam)
    rec = {}
    monkeypatch.setattr(
        seam.gateway,
        "fetch_production_overview",
        lambda **k: (
            rec.update(pevs=k.get("uf_codes"), tabela=k.get("tabela"))
            or pd.DataFrame([{"reference_year": 2020, "total_value": 1e9}])
        ),
    )
    monkeypatch.setattr(
        seam.gateway,
        "fetch_cross_series",
        lambda metric, **k: (
            rec.update(comex=k.get("uf_codes"))
            or pd.DataFrame([{"reference_year": 2020, "value": 2e9}])
        ),
    )
    seam.cross_series("ibge_pevs", "prod_value", 2019, 2021, ("AC",))
    assert rec["pevs"] == ("AC",)
    assert rec["tabela"] == "289"  # the UF scope narrows the half, it does not replace it
    seam.cross_series("mdic_comex", "exp_value", 2019, 2021, ("AC",))
    assert rec["comex"] == ("AC",)


def test_value_added_threads_uf_to_export_side(monkeypatch):
    """value_added narrows the per-level export split to the UF via _export_price_by_year."""
    seam = _seam()
    monkeypatch.setattr(
        _curation(), "_current_code_levels", lambda: {("mdic_comex", "ncm", "A"): "commodity_pura"}
    )
    seen = []
    ano = _base().PricedYear(2.0, 2e9, 2e9, 1e9, 1e9)
    monkeypatch.setattr(
        _base(),
        "_export_price_by_year",
        lambda codes, uf_codes=(): seen.append(uf_codes) or {2020: ano},
    )
    seam.value_added(None, ("AC",))
    assert seen == [("AC",)]


def test_monthly_data_threads_uf_to_seasonality_reader(monkeypatch):
    """monthly_data now passes the active UF selection to the seasonality reader
    (the mart keeps state_acronym in its grain — P6)."""
    seam = _seam()
    rec = {}
    monkeypatch.setattr(seam.gateway, "fetch_comex_seasonality_columns", lambda: _SEAS_COLS)
    monkeypatch.setattr(
        seam.gateway,
        "fetch_comex_seasonality",
        lambda **k: rec.update(uf_codes=k.get("uf_codes")) or pd.DataFrame(),
    )
    seam.monthly_data("mdic_comex", {"states": ["AC"]})
    assert rec["uf_codes"] == ("AC",)
    rec.clear()
    seam.monthly_data("mdic_comex", {})  # no UF → national
    assert rec["uf_codes"] == ()


def test_trade_adapters_thread_flow_filter(monkeypatch):
    """The active flow filter reaches the seasonality, Sankey and partner-ranking readers —
    not just /snapshot. Otherwise an 'Importação' selection would render export-dominated
    numbers (COMEX exports ~40x imports) while the filter chips claim the view is scoped."""
    seam = _seam()
    rec = {}
    monkeypatch.setattr(seam.gateway, "fetch_comex_seasonality_columns", lambda: _SEAS_COLS)
    monkeypatch.setattr(
        seam.gateway,
        "fetch_comex_seasonality",
        lambda **k: rec.update(m=k.get("flow")) or pd.DataFrame(),
    )
    monkeypatch.setattr(
        seam.gateway,
        "fetch_comtrade_flows",
        lambda **k: (
            rec.update(f=k.get("flow"), c=k.get("customs"), mk=k.get("market"))
            or pd.DataFrame(
                columns=["origin_code", "origin_name", "dest_code", "dest_name", "value_usd"]
            )
        ),
    )
    monkeypatch.setattr(
        seam.gateway,
        "fetch_comtrade_partners",
        lambda **k: (
            rec.update(pf=k.get("flow"))
            or pd.DataFrame(columns=["partner_code", "partner_name", "value_usd"])
        ),
    )
    seam.monthly_data("mdic_comex", {"flow": "import"})
    assert rec["m"] == "import"  # seasonality honours flow
    seam.flow_data("un_comtrade", {"flow": "import", "customs": "C01", "market": "consumo"})
    assert (rec["f"], rec["c"], rec["mk"]) == (
        "import",
        "C01",
        "consumo",
    )  # Sankey honours all three
    seam.partner_data("un_comtrade", {"flow": "import"})
    assert rec["pf"] == "import"  # partner ranking honours flow


def test_country_reader_kwargs_encodes_world_list_and_partners():
    seam = _seam()
    assert seam._country_reader_kwargs(None) == {}
    assert seam._country_reader_kwargs({}) == {}
    # world sentinel → pin_reporter None (sum over ALL reporters, no Brazil pin)
    world = {"reporters": seam._REPORTER_WORLD}
    assert seam._country_reader_kwargs(world) == {"pin_reporter": None}
    # explicit reporter list → IN-list
    assert seam._country_reader_kwargs({"reporters": ["BRA", "USA"]}) == {
        "reporters": ("BRA", "USA")
    }
    # partner list
    assert seam._country_reader_kwargs({"partners": ["CHN"]}) == {"partners": ("CHN",)}


def test_comtrade_countries_degrades_and_splits(monkeypatch):
    from google.cloud.exceptions import NotFound

    seam = _seam()

    def _nf():
        raise NotFound("mart not built")

    # NotFound (mart absent) and empty df both degrade to the empty payload, not a 500.
    monkeypatch.setattr(seam.gateway, "fetch_comtrade_countries", _nf)
    assert seam.comtrade_countries() == {"reporters": None, "partners": None}
    monkeypatch.setattr(seam.gateway, "fetch_comtrade_countries", lambda: pd.DataFrame())
    assert seam.comtrade_countries() == {"reporters": None, "partners": None}
    # happy path splits by the ``role`` column.
    df = pd.DataFrame({"role": ["reporter", "partner"], "iso": ["BRA", "CHN"]})
    monkeypatch.setattr(seam.gateway, "fetch_comtrade_countries", lambda: df)
    out = seam.comtrade_countries()
    assert list(out["reporters"]["iso"]) == ["BRA"]
    assert list(out["partners"]["iso"]) == ["CHN"]


def test_catalog_driven_bancos_lists_only_what_a_registration_steers(monkeypatch):
    """The editor promises "será buscado na próxima ingestão" off this list, so it must
    contain ONLY bancos a catalog edit actually steers.

    COMEX/COMTRADE resolve their scope from config, never from the catalog — registering a
    code there leaves it pendente forever, so promising a fetch is a lie the researcher
    cannot check. Found by registering bamboo end-to-end through the real UI."""
    from embrapa_dashboard.webapi import seam_curation

    class _S:
        catalog_authoritative_ingestion = True

    monkeypatch.setattr("embrapa_dashboard.config.get_settings", lambda: _S())
    driven = seam_curation.catalog_driven_bancos()
    assert driven == ["pevs", "pam", "ppm"]
    assert "comex" not in driven and "comtrade" not in driven


def test_catalog_driven_bancos_is_empty_when_the_flag_is_off(monkeypatch):
    """With catalog_authoritative_ingestion off, even the IBGE pipelines fall back to the
    env codes — so NO banco is steered and the UI must promise nothing at all."""
    from embrapa_dashboard.webapi import seam_curation

    class _S:
        catalog_authoritative_ingestion = False

    monkeypatch.setattr("embrapa_dashboard.config.get_settings", lambda: _S())
    assert seam_curation.catalog_driven_bancos() == []


def test_catalog_driven_bancos_promises_nothing_when_settings_cannot_be_built(monkeypatch):
    """No .env / missing GCP_PROJECT_ID (CI, a fresh worktree) must not raise.

    The value is a cosmetic affordance riding on the READ endpoint that renders the whole
    editor — letting it propagate turned /api/catalog/entries into a 400 and blanked the
    page (caught by CI, which has no .env). Failing CLOSED is also the honest direction:
    unable to tell whether the catalog steers ingestion, we must not claim it does."""
    from embrapa_dashboard.webapi import seam_curation

    def _boom():
        raise ValueError("1 validation error for Settings")

    monkeypatch.setattr("embrapa_dashboard.config.get_settings", _boom)
    assert seam_curation.catalog_driven_bancos() == []


# ── crosswalk buckets: adding a banco to the bridge must not break anything ────


def _crosswalk_rows():
    import pandas as pd

    return pd.DataFrame(
        [
            {
                "agrupamento_id": "castanha_de_caju",
                "agrupamento_nome": "Castanha-de-caju",
                "source": "pevs",
                "code": "3404",
                "tabela": "289",
            },
            {
                "agrupamento_id": "castanha_de_caju",
                "agrupamento_nome": "Castanha-de-caju",
                "source": "pam",
                "code": "40143",
                "tabela": "5457",
            },
            {
                "agrupamento_id": "castanha_de_caju",
                "agrupamento_nome": "Castanha-de-caju",
                "source": "comex",
                "code": "08013200",
                "tabela": "ncm",
            },
        ]
    )


def test_produto_catalog_carries_every_source_without_keyerror(monkeypatch):
    """PAM/PPM joined the bridge in 2026-08. The bucket dict used to be a hand-written
    pevs/comex/comtrade literal indexed as c[r.source], so the first row of a new source
    raised KeyError and took down EVERY cross-source view. Buckets now derive from
    sqlbuild.GOLD_CODE_SOURCES, so adding a banco cannot break this again."""
    from embrapa_dashboard.serving import sql as sqlbuild
    from embrapa_dashboard.webapi import seam_base
    from tests.test_serving import _bind_simplecache

    app, _ = _bind_simplecache()
    monkeypatch.setattr(seam_base, "_crosswalk_df", lambda: _crosswalk_rows())
    with app.app_context():
        cat = seam_base.produto_catalog()

    grupo = cat["castanha_de_caju"]
    assert grupo["pam"] == ["40143"]  # the new source landed
    assert grupo["pevs"] == ["3404"]
    # Every known source has a bucket, so callers can index without guarding.
    assert set(sqlbuild.GOLD_CODE_SOURCES) <= set(grupo)
    assert grupo["comtrade"] == []  # present and empty, not missing


def test_codes_stays_source_scoped_so_nothing_sums_across_sources(monkeypatch):
    """The reason adding PAM changed no existing computation: each view asks for its
    source BY NAME. The export coefficient reads 'pevs' and must keep seeing ONLY the
    PEVS code even though the same agrupamento now also carries a PAM one — otherwise
    extractive and cultivated output would silently merge into one denominator."""
    from embrapa_dashboard.webapi import seam_base
    from tests.test_serving import _bind_simplecache

    app, _ = _bind_simplecache()
    monkeypatch.setattr(seam_base, "_crosswalk_df", lambda: _crosswalk_rows())

    with app.app_context():
        assert seam_base._codes("castanha_de_caju", "pevs") == ("3404",)
        assert seam_base._codes("castanha_de_caju", "pam") == ("40143",)
        # An unknown source degrades to "no codes" instead of 500-ing the view.
        assert seam_base._codes("castanha_de_caju", "sefaz") == ()


# ─── nível de industrialização ────────────────────────────────────────────────
def _levels_df(linhas):
    """The current classifications, as ``gateway.fetch_current_code_industrialization``
    returns them. A ``(source, code, level)`` row takes the table the code has in the catalog
    (a silvicultura code the 291, any other PEVS code the 289, COMEX ``ncm``); a
    ``(source, code, tabela, level)`` row names it."""
    s = Settings(_env_file=None, gcp_project_id="p")
    silvicultura = set(s.silvicultura_product_codes_list)

    def _tabela(source, code):
        if source == "ibge_pevs":
            return s.silvicultura_table_id if code in silvicultura else s.ibge_table_id
        return {"mdic_comex": s.comex_table_id, "un_comtrade": s.comtrade_table_id}[source]

    registros = []
    for linha in linhas:
        if len(linha) == 3:
            source, code, nivel = linha
            linha = (source, code, _tabela(source, code), nivel)
        source, code, tabela, nivel = linha
        registros.append(
            {"source": source, "code": code, "tabela": tabela, "industrialization_level": nivel}
        )
    return pd.DataFrame(registros)


def test_codes_for_levels_selects_only_the_chosen_levels_of_that_banco(monkeypatch):
    """The dim is keyed by (source, code, tabela): another banco's code with the same digits
    must not be pulled in."""
    seam = _seam()
    monkeypatch.setattr(
        seam.gateway,
        "fetch_current_code_industrialization",
        lambda: _levels_df(
            [
                ("ibge_pevs", "3435", "commodity_acondicionada"),
                ("ibge_pevs", "3405", "commodity_pura"),
                ("mdic_comex", "3435", "manufaturado_industrial"),
            ]
        ),
    )
    universo = {"3435", "3405", "9999"}
    assert seam._codes_for_levels("ibge_pevs", ("commodity_pura",), universo) == {"3405"}
    # The case that exposes the contamination: `manufaturado_industrial` exists only in COMEX.
    # If the resolver ignored the source, PEVS code 3435 would inherit the level of the
    # same-named COMEX code and would show up here. Asking for that level in PEVS must give
    # EMPTY.
    assert seam._codes_for_levels("ibge_pevs", ("manufaturado_industrial",), universo) == set()


def test_codes_for_levels_resolves_the_unclassified_sentinel_by_absence(monkeypatch):
    """`sem_classificacao` cannot be read off the dim — it is defined by ABSENCE from it,
    which is why the universe has to be passed in. Offering it at all is the point: the
    axis is curated by hand and never complete, so what has no level must stay visible."""
    seam = _seam()
    monkeypatch.setattr(
        seam.gateway,
        "fetch_current_code_industrialization",
        lambda: _levels_df([("ibge_pevs", "3435", "commodity_acondicionada")]),
    )
    universo = {"3435", "3403", "3404"}
    assert seam._codes_for_levels("ibge_pevs", ("sem_classificacao",), universo) == {
        "3403",
        "3404",
    }
    # Combined with a real level, the two sets are added together.
    assert (
        seam._codes_for_levels(
            "ibge_pevs", ("commodity_acondicionada", "sem_classificacao"), universo
        )
        == universo
    )


def test_no_levels_selected_means_no_filter(monkeypatch):
    seam = _seam()
    universo = {"a", "b"}
    assert seam._codes_for_levels("ibge_pevs", (), universo) == universo


def _snapshot_codes(monkeypatch, summary, niveis_df, produtos):
    """Drive snapshot() and return the product_codes that reached the readers."""
    seam = _seam()
    visto: dict[str, object] = {}

    def _rec(**kw):
        visto["codes"] = kw.get("product_codes")
        return pd.DataFrame()

    monkeypatch.setattr(seam.gateway, "fetch_products", lambda b: pd.DataFrame({"code": produtos}))
    monkeypatch.setattr(seam.gateway, "fetch_quality_by_source", lambda source=None: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_product_timeseries", lambda *a, **k: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_quality_timeseries", lambda b: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_quality_by_product", lambda b: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_production_by_uf", lambda **k: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_production_by_uf_yearly", lambda **k: pd.DataFrame())
    monkeypatch.setattr(seam.gateway, "fetch_production_overview", _rec)
    monkeypatch.setattr(seam.gateway, "fetch_current_code_industrialization", lambda: niveis_df)
    seam.snapshot("ibge_pevs", {"currency": "BRL", "correction": "IPCA"}, summary)
    return visto["codes"]


def test_snapshot_resolves_levels_to_codes_and_intersects_with_the_basket(monkeypatch):
    """The WIRE, not the resolver: a level chosen in the menu has to reach the readers as
    codes. And it must COMPOSE with the basket — "só o açaí, e só o que é bruto" is one
    question, not two competing ones, so the answer is the intersection."""
    niveis = _levels_df(
        [
            ("ibge_pevs", "3403", "commodity_pura"),
            ("ibge_pevs", "3405", "commodity_pura"),
            ("ibge_pevs", "3435", "commodity_acondicionada"),
        ]
    )
    produtos = ["3403", "3405", "3435"]

    # The level alone: all the codes of that level.
    assert _snapshot_codes(monkeypatch, {"niveis": ["commodity_pura"]}, niveis, produtos) == (
        "3403",
        "3405",
    )

    # Level + basket: the intersection, not one overwriting the other.
    assert _snapshot_codes(
        monkeypatch, {"niveis": ["commodity_pura"], "basket": ["3403", "3435"]}, niveis, produtos
    ) == ("3403",)


def test_snapshot_never_lets_an_empty_level_result_become_no_filter(monkeypatch):
    """A basket that resolves to NOTHING must not collapse into "sem filtro de produto",
    which downstream would serve the whole banco — the exact opposite of what was asked.
    The sentinel matches no row, so the panel comes back honestly empty."""
    niveis = _levels_df([("ibge_pevs", "3403", "commodity_pura")])
    codes = _snapshot_codes(
        monkeypatch,
        {"niveis": ["commodity_pura"], "basket": ["3435"]},  # empty intersection
        niveis,
        ["3403", "3435"],
    )
    assert codes and all(c not in ("3403", "3435") for c in codes)
