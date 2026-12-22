"""Unit tests for webapi serializers — seam output → contracts.js shapes.

Pure functions, no BigQuery: synthetic DataFrames/dicts in, asserted shapes out.
Locks the magnitude contract (productTS.v in millions, overviewTS.v in billions,
mass quantity ÷1e3, volume ÷1e6) and the pt-BR→en family rename the views need.
"""

from __future__ import annotations

from datetime import date

import pandas as pd
import pytest

from embrapa_dashboard.webapi import serializers as s


def test_serialize_snapshot_shapes_and_scales():
    snap = {
        "products": pd.DataFrame(
            [
                {
                    "code": "001",
                    "name": "Castanha",
                    "unit": "t",
                    "unit_native": "kg",
                    "family": "massa",
                },
                {
                    "code": "777",
                    "name": "Madeira",
                    "unit": "m3",
                    "unit_native": "m3",
                    "family": "volume",
                },
            ]
        ),
        "product_ts": pd.DataFrame(
            [
                # mass: 2_000_000_000 R$ → 2000 mi; 5_000_000 t (q_mass) → 5000 mil t
                {
                    "code": "001",
                    "reference_year": 2020,
                    "total_value": 2_000_000_000,
                    "total_qty_native": 5_000_000,
                    "q_mass": 5_000_000,  # massa CASE column (PEVS: native == base, t)
                    "q_vol": float("nan"),
                    # the price's halves, over the rows with both measures (v1.108.10)
                    "priced_value_mass": 2_000_000_000,
                    "priced_qty_mass": 5_000_000,
                    "family": "massa",
                },
                # volume: 6_000_000 m³ (q_vol) → 6 mi m³
                {
                    "code": "777",
                    "reference_year": 2020,
                    "total_value": 1_000_000,
                    "total_qty_native": 6_000_000,
                    "q_mass": float("nan"),
                    "q_vol": 6_000_000,  # volume CASE column (PEVS: native == base, m³)
                    "family": "volume",
                },
                {
                    "code": "2670",
                    "reference_year": 2020,
                    "total_value": float("nan"),
                    "q_mass": float("nan"),
                    "q_vol": float("nan"),
                    "q_count": 238_000_000,  # contagem CASE column (un) — PPM herd
                    "family": "contagem",
                },
            ]
        ),
        "overview_ts": pd.DataFrame(
            [
                {
                    "reference_year": 2020,
                    "total_value": 3_000_000_000,
                    "q_mass": 5_000_000,
                    "q_vol": 6_000_000,
                }
            ]
        ),
        "uf_data": pd.DataFrame(
            [
                {
                    "state_acronym": "PA",
                    "state_name": "Pará",
                    "region": "Norte",
                    "region_abbrev": "N",
                    "total_value": 1_500_000,
                }
            ]
        ),
        "quality": pd.DataFrame(
            [{"source": "ibge_pevs", "data_quality_flag": "OK", "n_rows": 42, "share": 0.8}]
        ),
        "value_label": "Valor real (IPCA) — R$",
    }
    out = s.serialize_snapshot(snap)

    assert {p["code"] for p in out["products"]} == {"001", "777"}
    assert out["products"][0]["family"] == "mass"  # massa→mass for the views

    # productTS: grouped by code, v in millions, q per-family scaled
    mass = out["productTS"]["001"][0]
    assert mass == {
        "y": 2020,
        "v": 2000.0,
        "q": 5000.0,
        "vPriced": 2000.0,  # same scale as v (mi)
        "qPriced": 5000.0,  # same scale as q (mil t)
        "family": "mass",
    }
    vol = out["productTS"]["777"][0]
    assert vol["family"] == "volume" and vol["q"] == 6.0  # m³ ÷1e6

    # overviewTS: v in billions; q_mass mil t, q_vol mi m³
    # contagem (PPM herd headcount) — KEYSTONE: q now populated (mi un), not None;
    # family normalizes massa/volume-style to 'count' so the herd renders a quantity.
    herd = out["productTS"]["2670"][0]
    assert herd["family"] == "count" and herd["q"] == 238.0  # 238M head -> 238 mi un

    ov = out["overviewTS"][0]
    assert ov["v"] == 3.0 and ov["q_mass"] == 5000.0 and ov["q_vol"] == 6.0

    uf = out["ufData"][0]
    assert uf["uf"] == "PA" and uf["region"] == "N" and uf["value"] == 1.5
    # no q_mass/q_vol columns in this fixture → absent (None), never a measured 0.0
    # (real values are asserted in test_uf_data_emits_per_family_quantities).
    assert uf["q_mass"] is None and uf["q_vol"] is None
    # _quality emits a pt-BR label so the donut stays Portuguese even for flags the frontend
    # taxonomy lacks (INCOMPLETE/MISSING_WEIGHT). The healthy row is labeled "Sem ressalva" (not the
    # English "OK" token), the words the Qualidade KPI uses. valueShare None because the fixture
    # does not carry the column: the old mart did not have it, and the serializer degrades to
    # absence instead of inventing 0% — which would assert that no money went through the detector.
    assert out["quality"][0] == {
        "id": "OK",
        "label": "Sem ressalva",
        "count": 42,
        "share": 0.8,
        "valueShare": None,
    }
    assert out["preview"] is False and out["_synthetic"] is False


def test_product_ts_scales_qty_base_not_native_for_kg_native_trade_codes():
    """Regression: COMEX/COMTRADE quantities are mostly kg-NATIVE. The serializer
    must scale the per-family base (q_mass, already t / m³ in the marts) — scaling
    the native kg as if tonnes displayed trade quantities 1000× too large."""
    snap = {
        "products": None,
        "product_ts": pd.DataFrame(
            [
                # kg-native NCM: 5_000_000_000 kg native = 5_000_000 t base → 5000 mil t
                {
                    "code": "08012100",
                    "reference_year": 2022,
                    "total_value": 1_000_000_000,
                    "total_qty_native": 5_000_000_000,
                    "q_mass": 5_000_000,
                    "q_vol": float("nan"),
                    "family": "massa",
                },
                # t-native NCM in the same family: base == native
                {
                    "code": "44012200",
                    "reference_year": 2022,
                    "total_value": 2_000_000,
                    "total_qty_native": 3_000,
                    "q_mass": 3_000,
                    "q_vol": float("nan"),
                    "family": "massa",
                },
            ]
        ),
        "overview_ts": pd.DataFrame(
            [
                {
                    "reference_year": 2022,
                    "total_value": 1_002_000_000,
                    # the seam already aggregated qty_base per family (t)
                    "q_mass": 5_003_000,
                    "q_vol": 0.0,
                }
            ]
        ),
        "uf_data": None,
        "quality": None,
        "value_label": "Valor (US$ FOB)",
    }
    out = s.serialize_snapshot(snap)
    assert out["productTS"]["08012100"][0]["q"] == 5000.0  # mil t, from q_mass
    assert out["productTS"]["44012200"][0]["q"] == 3.0
    assert out["overviewTS"][0]["q_mass"] == 5003.0  # mil t — never kg/1e3


def test_product_ts_q_for_contagem_none_for_energy_area_families():
    """contagem (livestock head / eggs — PPM) now has its OWN ``q_count`` track, so q is
    the headcount scaled to mi un — it was None before, making the herd (the defining
    content of PPM) invisible in every quantity chart. The M1 anti-mis-scale rule still
    holds for energia/area: they have no display convention → q stays None (absent, not
    a raw count divided by 1e6)."""
    snap = {
        "products": None,
        "product_ts": pd.DataFrame(
            [
                # contagem (un): the dedicated q_count carries the headcount → q = mi un.
                {
                    "code": "2670",
                    "reference_year": 2022,
                    "total_value": float("nan"),  # a herd stock has no value
                    "q_mass": float("nan"),
                    "q_vol": float("nan"),
                    "q_count": 238_000_000,
                    "family": "contagem",
                },
                # energia: no q_* track matches → q stays None (no display convention).
                {
                    "code": "9001",
                    "reference_year": 2022,
                    "total_value": 4_000_000,
                    "q_mass": float("nan"),
                    "q_vol": float("nan"),
                    "q_count": float("nan"),
                    "family": "energia",
                },
            ]
        ),
        "overview_ts": None,
        "uf_data": None,
        "quality": None,
        "value_label": "Valor (US$ FOB)",
    }
    out = s.serialize_snapshot(snap)
    herd = out["productTS"]["2670"][0]
    assert herd["q"] == 238.0 and herd["family"] == "count"  # 238M head -> 238 mi un
    energia = out["productTS"]["9001"][0]
    assert energia["q"] is None  # NOT a raw count / 1e6 — energia has no display scale
    assert energia["family"] == "energia"  # raw family passes through for honest labelling
    assert energia["v"] == 4.0  # value still emitted (mi)


# ── productTS: each point carries its PRODUCT's family (v1.108.8) ──────────────────────
# Measured on prod 2026-11-23, UN COMTRADE, reporter = United States, 440311 in 2018: 26 rows in
# "Número de itens" (36.141 items), 24 with no unit, 14 in m³ (215.400 m³). The product list
# names 440311 in m³ (7.038 of its 7.282 rows), but the year ranks as a count.

_LISTA_440311 = pd.DataFrame(
    [
        {
            "code": "440311",
            "name": "Madeira em bruto, de coníferas, tratada",
            "unit": "m³",
            "unit_native": "Volume em metros cúbicos",
            "family": "volume",
            "tabela": "hs",
        }
    ]
)


def _ano_440311_eua(**override) -> pd.DataFrame:
    linha = {
        "code": "440311",
        "reference_year": 2018,
        "total_value": 9_000_000,
        "total_qty_native": 251_541,  # items + m³: meaningless, and no reader takes it here
        "q_mass": float("nan"),
        "q_vol": 215_400,
        "q_count": 36_141,
        "family": "contagem",  # the YEAR's family: more rows in items than in m³
    }
    linha.update(override)
    return pd.DataFrame([linha])


def _serie(product_ts: pd.DataFrame, products: pd.DataFrame | None, code: str) -> list[dict]:
    """The snapshot's ``productTS`` of one code — the path the screens read."""
    return s.serialize_snapshot(
        {
            "products": products,
            "product_ts": product_ts,
            "overview_ts": None,
            "uf_data": None,
            "quality": None,
            "value_label": "Valor (US$)",
        }
    )["productTS"][code]


def test_product_ts_point_carries_the_products_family_not_the_years():
    """A year whose rows are mostly in another unit is still a point of a m³ series: the
    family is the product's and ``q`` is its m³ — the items add nothing to it. Before
    v1.108.8 the point said 'count' and ``q`` was the items, which Perfil do produto drew on
    the m³ axis it reads from the product list."""
    (ponto,) = _serie(_ano_440311_eua(), _LISTA_440311, "440311")
    assert ponto["family"] == "volume"
    assert ponto["q"] == pytest.approx(0.2154)  # 215.400 m³ → mi m³
    assert ponto["v"] == pytest.approx(9.0)  # the value is the year's whole value


def test_product_ts_without_the_list_keeps_the_years_family():
    """No product list (or a code it does not name): the point keeps the family the SQL
    ranked for the year — the fallback, and what the readers that sum the series directly
    (seam_cross, PEVS and PAM) get."""
    (ponto,) = _serie(_ano_440311_eua(), None, "440311")
    assert ponto["family"] == "count"
    assert ponto["q"] == pytest.approx(0.036141)
    (ponto,) = _serie(_ano_440311_eua(), _LISTA_440311.assign(code="440399"), "440311")
    assert ponto["family"] == "count"


@pytest.mark.parametrize(
    "ano",
    [
        # No row in m³ that year (Brazil has three such code-years, all with no unit at all).
        {"family": "desconhecida", "q_vol": float("nan"), "q_count": float("nan")},
        # Rows in m³, none with a quantity.
        {"family": "volume", "q_vol": None, "q_count": float("nan")},
    ],
    ids=["sem_linha_na_unidade", "linhas_sem_quantidade"],
)
def test_product_ts_year_without_quantity_in_the_products_unit_is_absent(ano):
    """A year with no quantity in the product's unit has ``q`` None: absent, not a zero the
    data never published (see _measure). The value of the year stays."""
    (ponto,) = _serie(_ano_440311_eua(**ano), _LISTA_440311, "440311")
    assert ponto["q"] is None
    assert ponto["family"] == "volume"
    assert ponto["v"] == pytest.approx(9.0)


def _pares(**override) -> dict:
    """The priced pair of each family track of the 440311/USA year (v1.108.10): the value and
    the quantity of the rows with BOTH measures, in US$ and in the track's base unit."""
    pares = {
        "priced_value_mass": float("nan"),
        "priced_qty_mass": float("nan"),
        "priced_value_vol": 4_000_000,  # the rows in m³ with a value: 4 of the year's 9 mi
        "priced_qty_vol": 215_400,
        "priced_value_count": 5_000_000,  # the rows in items: not this product's unit
        "priced_qty_count": 36_141,
    }
    pares.update(override)
    return pares


def test_product_ts_point_carries_the_priced_pair_of_the_products_track():
    """The price's two halves come from the PRODUCT's track, like ``q``: the m³ rows with a
    value, never the items. ``v`` stays the year's whole value — the price is vPriced ÷
    qPriced (US$ 18,57/m³ here), not v ÷ q (US$ 41,78/m³)."""
    (ponto,) = _serie(_ano_440311_eua(**_pares()), _LISTA_440311, "440311")
    assert ponto["vPriced"] == pytest.approx(4.0)  # US$ mi
    assert ponto["qPriced"] == pytest.approx(0.2154)  # mi m³, the scale of q
    assert ponto["v"] == pytest.approx(9.0)
    assert ponto["q"] == pytest.approx(0.2154)


@pytest.mark.parametrize(
    ("ano", "lista"),
    [
        # No row of the year carries both measures in m³.
        (_pares(priced_value_vol=float("nan"), priced_qty_vol=float("nan")), _LISTA_440311),
        # A reader that does not select the pair (or a frame from before it): absent, no error.
        ({}, _LISTA_440311),
        # A product whose family has no display scale has no track, so no pair either.
        (_pares(), _LISTA_440311.assign(family="desconhecida")),
    ],
    ids=["nenhuma_linha_com_as_duas", "sem_as_colunas", "familia_sem_escala"],
)
def test_product_ts_priced_pair_is_absent_never_zero(ano, lista):
    """No pair is ``None`` on both halves — absent, not a zero price nor a zero share."""
    (ponto,) = _serie(_ano_440311_eua(**ano), lista, "440311")
    assert ponto["vPriced"] is None
    assert ponto["qPriced"] is None


def test_snapshot_series_and_list_name_the_same_family():
    """The snapshot serializes ``products`` and ``productTS`` from the same product list, so
    every point of a listed code says the family the list says — the invariant the screens
    assume when they label the axis from the list and route the point by its own."""
    out = s.serialize_snapshot(
        {
            "products": _LISTA_440311,
            "product_ts": pd.concat(
                [_ano_440311_eua(), _ano_440311_eua(reference_year=2019, family="volume")]
            ),
            "overview_ts": None,
            "uf_data": None,
            "quality": None,
            "value_label": "Valor (US$)",
        }
    )
    (produto,) = out["products"]
    familias = {p["family"] for p in out["productTS"]["440311"]}
    assert familias == {produto["family"]} == {"volume"}
    assert [p["q"] for p in out["productTS"]["440311"]] == [pytest.approx(0.2154)] * 2


def test_serialize_snapshot_empty_is_safe():
    out = s.serialize_snapshot(
        {
            "products": None,
            "product_ts": None,
            "overview_ts": None,
            "uf_data": None,
            "quality": None,
            "value_label": "",
        }
    )
    assert out["products"] == [] and out["productTS"] == {} and out["overviewTS"] == []
    assert out["ufData"] == [] and out["quality"] == []


def test_products_emit_the_sidra_table_only_when_present():
    """The SIDRA table travels in the product list, one entry per produto.

    It is what tells apart two produtos that share a NAME: madeira, lenha and carvão exist in
    both tables of PEVS. Every mart carries the table since v1.47.0 (a constant in the
    single-table bancos: 5457, ncm, hs), so the key is in every banco's list; a row with no
    value (NaN, as a frame without the column gives) leaves the key out rather than sending
    an empty one."""
    snap = {
        "products": pd.DataFrame(
            [
                {
                    "code": "3457",
                    "name": "Madeira em tora",
                    "unit": "m³",
                    "unit_native": "Metros cúbicos",
                    "family": "volume",
                    "tabela": "291",
                },
                {
                    "code": "3435",
                    "name": "Madeira em tora",
                    "unit": "m³",
                    "unit_native": "Metros cúbicos",
                    "family": "volume",
                    "tabela": "289",
                },
                # a row with no table value → the key is absent, never an empty string
                {
                    "code": "4403",
                    "name": "Madeira em toras (NCM)",
                    "unit": "t",
                    "unit_native": "kg",
                    "family": "massa",
                    "tabela": float("nan"),
                },
            ]
        ),
        "product_ts": None,
        "overview_ts": None,
        "uf_data": None,
        "quality": None,
        "value_label": "",
    }
    prods = {p["code"]: p for p in s.serialize_snapshot(snap)["products"]}
    # Two codes, the SAME name, different tables: this is what the screen needs to receive.
    assert prods["3457"]["name"] == prods["3435"]["name"] == "Madeira em tora"
    assert prods["3457"]["tabela"] == "291"
    assert prods["3435"]["tabela"] == "289"
    assert "tabela" not in prods["4403"]


def test_products_emit_measure_kind_only_when_present():
    """measure_kind (stock|flow) rides along ONLY for livestock (PPM selects it in the
    gateway). A herd code carries 'stock'; a code from a mart without the column omits
    the key entirely (so PEVS/COMEX products stay byte-identical to before)."""
    snap = {
        "products": pd.DataFrame(
            [
                {
                    "code": "2670",
                    "name": "Bovinos",
                    "unit": "un",
                    "unit_native": "Cabeças",
                    "family": "contagem",
                    "measure_kind": "stock",
                },
                # a code WITHOUT measure_kind (e.g. a PEVS row) → key absent
                {
                    "code": "001",
                    "name": "Castanha",
                    "unit": "t",
                    "unit_native": "kg",
                    "family": "massa",
                    "measure_kind": float("nan"),
                },
            ]
        ),
        "product_ts": None,
        "overview_ts": None,
        "uf_data": None,
        "quality": None,
        "value_label": "",
    }
    products = {p["code"]: p for p in s.serialize_snapshot(snap)["products"]}
    assert products["2670"]["measure_kind"] == "stock"
    assert products["2670"]["family"] == "count"  # contagem→count for the views
    assert "measure_kind" not in products["001"]  # NaN/absent → omitted, not null


def test_serialize_cross_camelcase_and_preview():
    assert s.serialize_market_share(
        {
            "unit": "US$ bi",
            "series": [{"y": 2020, "br": 1, "world": 10, "share": 10}],
            "by_product": [{"code": "x", "name": "X", "share": 5}],
        }
    ) == {
        "preview": False,
        "unit": "US$ bi",
        "series": [{"y": 2020, "br": 1, "world": 10, "share": 10}],
        "byProduct": [{"code": "x", "name": "X", "share": 5}],
    }

    ec = s.serialize_export_coef(
        {"unit": "mil t", "incompatible": True, "by_uf": [], "national": {}, "timeseries": []}
    )
    assert ec["byUf"] == [] and ec["incompatible"] is True and ec["preview"] is False


def test_serialize_export_coef_leva_a_janela_e_os_anos_recusados():
    """The cumulative and the series stop covering the same years when a year is refused
    (v1.108.41), so the window travels explicitly, and so do the refused years with the
    table that is missing."""
    ec = s.serialize_export_coef(
        {
            "unit": "mil t",
            "by_uf": [],
            "national": {},
            "timeseries": [{"y": 2025, "v": 19.2}, {"y": 2026, "v": None}],
            "states": [],
            "window": {"y0": 1997, "y1": 2025},
            "incomplete_years": [{"y": 2026, "missing": ["5457"]}],
            "side_tables": {"pevs": ["289", "291"], "pam": []},
        }
    )
    assert ec["window"] == {"y0": 1997, "y1": 2025}
    assert ec["incompleteYears"] == [{"y": 2026, "missing": ["5457"]}]
    # The tables of each side, from which the view names the halves (v1.108.41).
    assert ec["sideTables"] == {"pevs": ["289", "291"], "pam": []}
    # An empty payload and a refusal by unit family have nothing to name.
    vazio = s.serialize_export_coef({"unit": "mil t", "by_uf": [], "timeseries": []})
    assert vazio["window"] is None and vazio["incompleteYears"] == []
    assert vazio["sideTables"] is None
    # Only a UF recorte has years with no export row (v1.108.41): [] in "Brasil" and empty.
    assert ec["noOperationYears"] == [] and vazio["noOperationYears"] == []
    assert "noExports" not in ec


def test_serialize_export_coef_leva_a_producao_por_tabela_como_vem():
    """``productionByTable`` (v1.108.53) rides in ``national`` and in each ``byUf`` row, which
    the serializer passes as they come: the keys are SIDRA table ids, and a None stays None
    (a UF refused, a pseudo-code)."""
    ec = s.serialize_export_coef(
        {
            "unit": "mil t",
            "by_uf": [
                {"uf": "PA", "productionByTable": {"289": 1.0, "291": 2.0}},
                {"uf": "AC", "productionByTable": None},
            ],
            "national": {"production": 3.0, "productionByTable": {"289": 1.0, "291": 2.0}},
            "timeseries": [],
        }
    )
    assert ec["national"]["productionByTable"] == {"289": 1.0, "291": 2.0}
    assert [u["productionByTable"] for u in ec["byUf"]] == [{"289": 1.0, "291": 2.0}, None]


def test_serialize_export_coef_leva_os_anos_sem_operacao_do_recorte():
    """A UF recorte takes the country's years (v1.108.41, decided 2026-12-05): the years in
    which it has no export row travel, so the view can say why each is 0% (or a gap)."""
    ec = s.serialize_export_coef(
        {
            "unit": "mil t",
            "by_uf": [],
            "national": {"production": 4.0, "exportV": 0.0, "coefPct": 0.0},
            "timeseries": [{"y": 2018, "v": 0.0}, {"y": 2019, "v": 12.5}],
            "states": ["AC"],
            "window": {"y0": 2018, "y1": 2019},
            "incomplete_years": [],
            "side_tables": {"pevs": ["289"], "pam": []},
            "no_operation_years": [2018],
        }
    )
    assert ec["noOperationYears"] == [2018]
    assert ec["timeseries"] == [{"y": 2018, "v": 0.0}, {"y": 2019, "v": 12.5}]


def test_serialize_export_coef_leva_a_base_do_piso_e_a_exportacao_sem_producao():
    """The country's production over the window, the floor's base in every scope, and the years
    exported over a production of zero travel to the view (v1.108.41, decided 2026-12-05).
    Absent (a payload with nothing to weigh or name), null and [] — never 0."""
    ec = s.serialize_export_coef(
        {
            "unit": "mil t",
            "by_uf": [],
            "national": {"production": 0.005, "exportV": 0.04, "coefPct": 825.58},
            "timeseries": [{"y": 2022, "v": None}],
            "states": ["MG"],
            "window": {"y0": 1997, "y1": 2025},
            "country_production": 936.1,
            "exports_without_production_years": [2022, 2023],
        }
    )
    assert ec["countryProduction"] == 936.1
    assert ec["exportsWithoutProductionYears"] == [2022, 2023]
    vazio = s.serialize_export_coef({"unit": "mil t", "by_uf": [], "timeseries": []})
    assert vazio["countryProduction"] is None and vazio["exportsWithoutProductionYears"] == []


def test_serialize_value_added_pivots_per_level():
    out = s.serialize_value_added(
        {
            "series": [
                {
                    "y": 2020,
                    "levels": {
                        "commodity_pura": {"v": 2.0, "w": 8.0, "price": 0.25, "pricedShare": 1.0},
                        "manufaturado_industrial": {
                            "v": 3.0,
                            "w": 2.0,
                            "price": 1.5,
                            "pricedShare": 0.8,
                        },
                    },
                    "totalV": 5.0,
                    "totalW": 10.0,
                }
            ],
            "levels": ["commodity_pura", "manufaturado_industrial"],
            "premium": 6.0,
            "predominant": {"level": "manufaturado_industrial", "shareV": 60.0},
            "n_codes": 4,
        }
    )
    assert out["years"] == [2020] and out["nCodes"] == 4
    assert out["levels"] == ["commodity_pura", "manufaturado_industrial"]
    # value composition (US$ bi) pivoted into a continuous array per level
    assert out["byLevel"]["commodity_pura"] == [{"y": 2020, "v": 2.0}]
    assert out["byLevel"]["manufaturado_industrial"] == [{"y": 2020, "v": 3.0}]
    # volume (mil t) + unit price (US$/kg) pivoted alongside, the price with the share of the
    # level's value behind it (v1.108.40): the screen names it below 90%
    assert out["byLevelWeight"]["commodity_pura"] == [{"y": 2020, "v": 8.0}]
    assert out["byLevelPrice"]["manufaturado_industrial"] == [
        {"y": 2020, "v": 1.5, "pricedShare": 0.8}
    ]
    # scalar rollups pass through
    assert out["premium"] == 6.0 and out["predominant"]["level"] == "manufaturado_industrial"


def test_serialize_value_added_zero_fills_absent_level_year():
    """A level present overall but absent in a given year → value and weight 0 in that
    year's slot, so the stacked-area series stays continuous: COMEX records every export, so
    no row is a measured zero. The PRICE is absent, not 0 (v1.108.40): nothing was sold, and
    US$ 0/kg drew a fall of the price line to the floor that never happened."""
    out = s.serialize_value_added(
        {
            "series": [
                {
                    "y": 2019,
                    "levels": {
                        "commodity_pura": {"v": 1.0, "w": 4.0, "price": 0.25, "pricedShare": 1.0}
                    },
                    "totalV": 1.0,
                    "totalW": 4.0,
                },
                {
                    "y": 2020,
                    "levels": {
                        "manufaturado_industrial": {
                            "v": 2.0,
                            "w": 1.0,
                            "price": 2.0,
                            "pricedShare": 1.0,
                        }
                    },
                    "totalV": 2.0,
                    "totalW": 1.0,
                },
            ],
            "levels": ["commodity_pura", "manufaturado_industrial"],
            "premium": 0.0,
            "predominant": {"level": "manufaturado_industrial", "shareV": 100.0},
            "n_codes": 2,
        }
    )
    # commodity_pura has no export in 2020 → filled with v:0 to keep the series continuous
    assert out["byLevel"]["commodity_pura"] == [{"y": 2019, "v": 1.0}, {"y": 2020, "v": 0}]
    assert out["byLevelWeight"]["manufaturado_industrial"] == [
        {"y": 2019, "v": 0},
        {"y": 2020, "v": 1.0},
    ]
    assert out["byLevelPrice"]["commodity_pura"] == [
        {"y": 2019, "v": 0.25, "pricedShare": 1.0},
        {"y": 2020, "v": None, "pricedShare": None},
    ]
    assert out["byLevelPrice"]["manufaturado_industrial"][0] == {
        "y": 2019,
        "v": None,
        "pricedShare": None,
    }


def test_cross_series_none_passthrough():
    assert s.serialize_cross_series(None) is None
    assert s.serialize_cross_series({"banco": "ibge_pevs", "points": []})["preview"] is False


def test_quality_ts_pivots_to_per_year_shares():
    # Real Gold flags only: 2020 OK/MISSING_VALUE; 2021 OK/INCOMPLETE (PEVS) +
    # MISSING_WEIGHT (COMEX) — the synthetic ESTIMATED/OUTLIER/BOUNDARY are gone.
    df = pd.DataFrame(
        [
            {"reference_year": 2020, "data_quality_flag": "OK", "n": 90},
            {"reference_year": 2020, "data_quality_flag": "MISSING_VALUE", "n": 10},
            {"reference_year": 2021, "data_quality_flag": "OK", "n": 50},
            {"reference_year": 2021, "data_quality_flag": "INCOMPLETE", "n": 30},
            {"reference_year": 2021, "data_quality_flag": "MISSING_WEIGHT", "n": 20},
        ]
    )
    out = s.serialize_snapshot(
        {
            "products": None,
            "product_ts": None,
            "overview_ts": None,
            "uf_data": None,
            "quality": None,
            "quality_ts": df,
            "value_label": "",
        }
    )["qualityTs"]
    assert [r["y"] for r in out] == [2020, 2021]  # sorted by year
    assert out[0]["ok"] == 0.9 and out[0]["missing_value"] == 0.1
    # every real contract key present (absent ones read 0). The outlier/problemático
    # tiers are part of the taxonomy (emitted by Gold when enable_quality_outliers is on),
    # so they appear here too — as 0 when absent. The inferred_* keys are RESERVED for a
    # future auto-fill pipeline (accepted-but-absent, 0 today). The old SYNTHETIC ids
    # (ESTIMATED/BOUNDARY_HISTORIC) are gone.
    assert set(out[0]) == {
        "y",
        "ok",
        "missing_value",
        "missing_quantity",
        "missing_weight",
        "incomplete",
        "outlier_quantity",
        "problematic_quantity",
        "outlier_value",
        "problematic_value",
        "inferred_quantity",
        "inferred_value",
        "area_inconsistent",  # PAM-only (planted < harvested area)
        "isolated_spike",  # IBGE: a one-year value that makes the state's series jump
        # "não avaliada": the detector could not run on the row — distinct from "ok", which
        # now means examined AND approved.
        "unscored",
    }
    assert out[1]["ok"] == 0.5 and out[1]["incomplete"] == 0.3 and out[1]["missing_weight"] == 0.2


def test_quality_flag_taxonomy_complete_and_ptbr():
    """The 12-value taxonomy (10 emitted + 2 reserved inferred tiers) is fully wired: the
    qualityTs-key map and the pt-BR label map cover the SAME ids, and every label is
    Portuguese — never the raw English id (the pt-BR rule; the documented past failure was
    a flag with no server label falling back to the English token)."""
    from embrapa_dashboard.webapi import serializers as s

    assert set(s._FLAG_KEY) == set(s._FLAG_LABEL_PT)
    assert {
        "OUTLIER_QUANTITY",
        "PROBLEMATIC_QUANTITY",
        "OUTLIER_VALUE",
        "PROBLEMATIC_VALUE",
        # Reserved for a future auto-fill pipeline (accepted-but-absent, 0 today).
        "INFERRED_QUANTITY",
        "INFERRED_VALUE",
    } <= set(s._FLAG_KEY)
    assert all(label != flag_id for flag_id, label in s._FLAG_LABEL_PT.items())
    assert s._FLAG_LABEL_PT["OUTLIER_QUANTITY"] == "Quantidade muito alta"
    assert s._FLAG_LABEL_PT["PROBLEMATIC_VALUE"] == "Valor provavelmente errado"
    # The reserved inferred tier carries its pt-BR labels + the qualityTs keys.
    assert s._FLAG_KEY["INFERRED_QUANTITY"] == "inferred_quantity"
    assert s._FLAG_KEY["INFERRED_VALUE"] == "inferred_value"
    assert s._FLAG_LABEL_PT["INFERRED_QUANTITY"] == "Quantidade estimada"
    assert s._FLAG_LABEL_PT["INFERRED_VALUE"] == "Valor estimado"
    # UNSCORED: the row the detector could not examine has its OWN mark — without it,
    # "examined and approved" and "never examined" came out with the same word.
    assert s._FLAG_KEY["UNSCORED"] == "unscored"
    assert s._FLAG_LABEL_PT["UNSCORED"] == "Sem base para avaliar"


def test_quality_ts_unmapped_flag_lowers_known_shares_not_dropped():
    # An unexpected flag still counts toward the denominator (so the stack never
    # silently sums to >1 by ignoring it) — it just maps to no output key.
    df = pd.DataFrame(
        [
            {"reference_year": 2020, "data_quality_flag": "OK", "n": 80},
            {"reference_year": 2020, "data_quality_flag": "SOMETHING_NEW", "n": 20},
        ]
    )
    out = s._quality_ts(df)
    assert out[0]["ok"] == 0.8  # 80/100 — the 20 unknown rows are in `total`


def test_quality_by_product_per_product_shares_top_n():
    df = pd.DataFrame(
        [
            # product A: 800 rows (top by volume) — 600 OK + 200 MISSING_VALUE
            {"code": "A", "name": "Prod A", "data_quality_flag": "OK", "n": 600},
            {"code": "A", "name": "Prod A", "data_quality_flag": "MISSING_VALUE", "n": 200},
            # product B: 100 rows — all OK
            {"code": "B", "name": "Prod B", "data_quality_flag": "OK", "n": 100},
        ]
    )
    out = s.serialize_snapshot(
        {
            "products": None,
            "product_ts": None,
            "overview_ts": None,
            "uf_data": None,
            "quality": None,
            "quality_by_product": df,
            "value_label": "",
        }
    )["qualityByProduct"]
    assert [r["code"] for r in out] == ["A", "B"]  # ranked by row volume
    assert out[0]["OK"] == 0.75 and out[0]["MISSING_VALUE"] == 0.25  # flag-id keys, shares
    # absent REAL flags read 0 (MISSING_WEIGHT/INCOMPLETE), and the synthetic
    # OUTLIER/ESTIMATED/BOUNDARY_HISTORIC keys no longer exist at all.
    assert out[1]["OK"] == 1.0 and out[1]["MISSING_WEIGHT"] == 0.0
    assert "OUTLIER" not in out[1] and "BOUNDARY_HISTORIC" not in out[1]
    # No `tabela` column in the frame → the key is absent, not an empty string.
    assert "tabela" not in out[0]
    # Each produto's row count travels beside its shares (v1.108.5): the hero's "Linhas"
    # counter sums it over the selection instead of scaling by the product COUNT.
    assert [r["rows"] for r in out] == [800, 100]


def test_quality_by_product_keys_on_the_produto_identity_not_the_name():
    """A produto is (banco, tabela, código), and three PEVS produtos carry the SAME
    product_description in both halves (madeira em tora 3435/3457, lenha, carvão). Two
    such rows must stay TWO rows and each must carry its `tabela`, so the client can
    tell them apart — joining or labelling by name merges two legitimate produtos."""
    df = pd.DataFrame(
        [
            {
                "code": "3435",
                "tabela": "289",
                "name": "Madeira em tora",
                "data_quality_flag": "OK",
                "n": 300,
            },
            {
                "code": "3435",
                "tabela": "289",
                "name": "Madeira em tora",
                "data_quality_flag": "UNSCORED",
                "n": 700,
            },
            {
                "code": "3457",
                "tabela": "291",
                "name": "Madeira em tora",
                "data_quality_flag": "OK",
                "n": 500,
            },
        ]
    )
    out = s._quality_by_product(df)
    assert [(r["code"], r["tabela"]) for r in out] == [("3435", "289"), ("3457", "291")]
    assert out[0]["OK"] == 0.3 and out[0]["UNSCORED"] == 0.7
    assert out[1]["OK"] == 1.0
    # The row count is per produto too: the two halves' Madeira em tora stay apart.
    assert [r["rows"] for r in out] == [1000, 500]


def test_serialize_market_nature_passthrough():
    out = s.serialize_market_nature(
        {
            "years": [2022, 2023],
            "series": [
                {"y": 2022, "consumo": 1.0, "processamento": 2.0},
                {"y": 2023, "consumo": 1.5, "processamento": 2.5},
            ],
            "latest": {"y": 2023, "consumo": 1.5, "processamento": 2.5},
            "n_classified": 3,
        }
    )
    assert out["preview"] is False  # real data, never a synthetic demo banner
    assert out["years"] == [2022, 2023]
    assert out["latest"]["processamento"] == 2.5
    assert len(out["series"]) == 2


def test_serialize_market_nature_empty_is_safe():
    # Pre-classification (no pair curated) → empty shells; the view guards series[0].
    assert s.serialize_market_nature({}) == {
        "preview": False,
        "years": [],
        "series": [],
        "latest": {},
    }


def _par_do_rendimento(rows: pd.DataFrame) -> pd.DataFrame:
    """The two halves of the yield, as ``sql.productivity`` returns them since v1.108.40: the
    production and the harvested area of the rows that carry BOTH (``sql._priced_pair``). Each
    fixture row stands for one mart row, so the condition applies to it as the SQL applies it
    to a mart row; ``production_t`` and ``area_harvested_ha`` stay the totals."""
    par = rows["production_t"].notna() & rows["area_harvested_ha"].notna()
    return rows.assign(
        priced_value_yield=rows["production_t"].where(par),
        priced_qty_yield=rows["area_harvested_ha"].where(par),
    )


def _productivity_payload():
    # Soja, 2 UFs × 2 years. Yield (kg/ha) = production_t × 1000 / area_harvested_ha,
    # recomputed from the SUMMED totals at each grain — never averaged across UFs.
    rows = pd.DataFrame(
        [
            {
                "reference_year": 2023,
                "state_acronym": "PR",
                "state_name": "Paraná",
                "region": "Sul",
                "region_abbrev": "S",
                "production_t": 1000.0,
                "area_planted_ha": 520.0,
                "area_harvested_ha": 500.0,
            },
            {
                "reference_year": 2023,
                "state_acronym": "MT",
                "state_name": "Mato Grosso",
                "region": "Centro-Oeste",
                "region_abbrev": "CO",
                "production_t": 2000.0,
                "area_planted_ha": 410.0,
                "area_harvested_ha": 400.0,
            },
            {
                "reference_year": 2024,
                "state_acronym": "PR",
                "state_name": "Paraná",
                "region": "Sul",
                "region_abbrev": "S",
                "production_t": 1200.0,
                "area_planted_ha": 520.0,
                "area_harvested_ha": 500.0,
            },
            {
                "reference_year": 2024,
                "state_acronym": "MT",
                "state_name": "Mato Grosso",
                "region": "Centro-Oeste",
                "region_abbrev": "CO",
                "production_t": 2400.0,
                "area_planted_ha": 410.0,
                "area_harvested_ha": 400.0,
            },
        ]
    )
    return {
        "crops": [{"code": "40124", "name": "Soja"}, {"code": "40122", "name": "Milho"}],
        "active": "40124",
        "active_name": "Soja",
        "rows": _par_do_rendimento(rows),
    }


def test_serialize_productivity_recomputes_yield_and_aggregates():
    out = s.serialize_productivity(_productivity_payload())
    assert out["preview"] is False  # the contract requires the preview key
    assert out["crop"] == {"code": "40124", "name": "Soja"}
    assert [c["code"] for c in out["crops"]] == ["40124", "40122"]
    assert out["yieldUnit"] == "kg/ha" and out["areaUnit"] == "ha"

    # National series: production + harvested area SUMMED per year; yield from totals.
    assert [d["y"] for d in out["series"]] == [2023, 2024]
    y2023, y2024 = out["series"]
    assert y2023["prodT"] == 3000.0 and y2023["areaHa"] == 900.0
    # 3333.3 kg/ha — from the totals, NOT the average of 2000 & 5000.
    assert y2023["yieldKgHa"] == pytest.approx(3000.0 * 1000 / 900)
    assert y2024["yieldKgHa"] == pytest.approx(3600.0 * 1000 / 900)  # 4000

    # national = the LATEST year's totals (matches the byUF grain) + CAGR.
    assert out["national"]["prodT"] == 3600.0 and out["national"]["areaHa"] == 900.0
    assert out["national"]["yieldKgHa"] == pytest.approx(4000.0)
    # CAGR over the 1-year span: (4000/3333.3)^(1/1) − 1 = 20%.
    assert out["national"]["yieldCagr"] == pytest.approx(20.0, abs=0.1)

    # Per-UF is the LATEST year (2024) only, with yield + summable area/production.
    by_uf = {r["uf"]: r for r in out["byUF"]}
    assert set(by_uf) == {"PR", "MT"}
    assert by_uf["MT"]["yieldKgHa"] == pytest.approx(2400.0 * 1000 / 400)  # 6000
    assert by_uf["PR"]["yieldKgHa"] == pytest.approx(1200.0 * 1000 / 500)  # 2400
    assert by_uf["MT"]["prodT"] == 2400.0 and by_uf["MT"]["areaHa"] == 400.0


def test_serialize_productivity_counted_crop_speaks_fruits_per_hectare():
    """Abacaxi and coco-da-baía are counted in mil frutos (IBGE Anuário 2023), so their ratio is
    FRUITS per hectare. The arithmetic is the one a mass uses (qty × 1000 ÷ area); what changes is
    the unit the reader is told — "kg/ha" there would be the label error the reclassification
    removed from the data, reappearing one screen later."""
    payload = _productivity_payload()
    payload["active_family"] = "contagem"
    out = s.serialize_productivity(payload)
    assert out["yieldUnit"] == "frutos/ha"
    assert out["prodUnit"] == "mil frutos"
    # Same ratio as the mass case: 3000 mil frutos over 900 ha = 3333 frutos/ha.
    assert out["series"][0]["yieldKgHa"] == pytest.approx(3000.0 * 1000 / 900)


def test_serialize_productivity_mass_crop_keeps_kg_per_hectare_and_tonnes():
    """The default (and a payload from before `active_family` existed) is unchanged."""
    for family in ("massa", None):
        payload = _productivity_payload()
        if family:
            payload["active_family"] = family
        out = s.serialize_productivity(payload)
        assert out["yieldUnit"] == "kg/ha" and out["prodUnit"] == "t"


def test_serialize_productivity_handles_zero_area_and_empty():
    assert s.serialize_productivity(None) is None  # banco lacks the yield capability
    # Empty frame → a valid contract with empty series (the view renders empty charts).
    empty = s.serialize_productivity(
        {"crops": [], "active": "", "active_name": "", "rows": pd.DataFrame()}
    )
    assert empty["preview"] is False
    assert empty["series"] == [] and empty["byUF"] == []
    # national carries every contracted field even with no data, each one ABSENT (v1.108.25):
    # an empty frame has no totals and no growth rate, and the zeros were claims.
    assert empty["national"] == {
        "yieldKgHa": None,
        "areaHa": None,
        "prodT": None,
        "yieldCagr": None,
        "yieldShare": None,
    }
    # Harvested area zero: the yield is UNDEFINED, not zero (see the dedicated test below).
    zero = s.serialize_productivity(
        {
            "crops": [{"code": "1", "name": "X"}],
            "active": "1",
            "active_name": "X",
            "rows": _par_do_rendimento(
                pd.DataFrame(
                    [
                        {
                            "reference_year": 2024,
                            "state_acronym": "PR",
                            "state_name": "Paraná",
                            "region": "Sul",
                            "region_abbrev": "S",
                            "production_t": 100.0,
                            "area_planted_ha": 0.0,
                            "area_harvested_ha": 0.0,
                        }
                    ]
                )
            ),
        }
    )
    assert zero["series"][0]["yieldKgHa"] is None and zero["byUF"][0]["yieldKgHa"] is None


def test_serialize_productivity_area_zero_e_rendimento_AUSENTE_nao_zero():
    """Without harvested area there is no yield: the ratio is undefined, not null.

    ``0.0`` is an ASSERTION: "this state harvests zero kilos per hectare". Measured in
    production 2026-09-07: 1.946 of the 13.652 rows (crop × year × UF) have no area, and
    NONE of them has production: they are states that do not plant that crop. In 2024 there
    are 43 rows, 16 of them in castanha de caju alone, which is a Northeast crop. The
    NATIONAL grain never falls here (0 of 506 rows), so the defect lived only on the by-UF
    side.

    The screen already did not show those zeros (the v1.57.0 floor takes them out of the
    ranking and paints the map neutral), but the CONTRACT asserted them, and whoever reads
    the API directly received the zero.
    """
    linhas = pd.DataFrame(
        [
            {
                "reference_year": 2024,
                "state_acronym": uf,
                "state_name": uf,
                "region": "Nordeste",
                "region_abbrev": "NE",
                "production_t": prod,
                "area_planted_ha": area,
                "area_harvested_ha": area,
            }
            # CE plants; RS does not plant cashew and arrives with area and production zeroed.
            for uf, prod, area in (("CE", 100.0, 50.0), ("RS", 0.0, 0.0))
        ]
    )
    out = s.serialize_productivity(
        {
            "crops": [{"code": "1", "name": "Caju"}],
            "active": "1",
            "active_name": "Caju",
            "rows": _par_do_rendimento(linhas),
        }
    )
    por_uf = {u["uf"]: u["yieldKgHa"] for u in out["byUF"]}
    assert por_uf["CE"] == pytest.approx(2000.0)  # 100 t × 1000 ÷ 50 ha
    assert por_uf["RS"] is None, "sem área, o rendimento foi AFIRMADO como zero"
    # Area and production remain 0.0, and that is right: the SIDRA cube publishes "-" for the
    # combination with no production, which is a MEASURED zero. It is the RATIO that does not exist.
    rs = next(u for u in out["byUF"] if u["uf"] == "RS")
    assert rs["areaHa"] == 0.0 and rs["prodT"] == 0.0


def test_serialize_productivity_cagr_nao_estoura_com_rendimento_ausente():
    """`None > 0` estoura em Python — a guarda do CAGR tinha de acompanhar a mudança."""
    linhas = pd.DataFrame(
        [
            {
                "reference_year": y,
                "state_acronym": "RS",
                "state_name": "RS",
                "region": "Sul",
                "region_abbrev": "S",
                "production_t": 0.0,
                "area_planted_ha": 0.0,
                "area_harvested_ha": 0.0,
            }
            for y in (2020, 2024)
        ]
    )
    out = s.serialize_productivity(
        {
            "crops": [{"code": "1", "name": "X"}],
            "active": "1",
            "active_name": "X",
            "rows": _par_do_rendimento(linhas),
        }
    )
    assert out["series"][0]["yieldKgHa"] is None
    # Without both endpoints there is no rate to declare: None, not the 0.0 the default gave until
    # v1.108.24 and that the screen read as "CAGR +0,0%".
    assert out["national"]["yieldCagr"] is None


def test_serialize_productivity_one_year_has_no_growth_rate():
    """A one-year window has a yield and no growth rate.

    The default 0.0 made the Produtividade screen write "CAGR do rendimento +0,0% · 2024–2024"
    (measured in the production preview, 2026-11-28): a stability that nobody measured. The
    year's totals remain present; only the rate is absent."""
    payload = _productivity_payload()
    payload["rows"] = payload["rows"][payload["rows"]["reference_year"] == 2024]
    out = s.serialize_productivity(payload)
    assert [d["y"] for d in out["series"]] == [2024]
    assert out["national"]["yieldKgHa"] == pytest.approx(4000.0)
    assert out["national"]["yieldCagr"] is None


def _linhas_de_rendimento(*linhas):
    """(year, UF, production_t, area_harvested_ha) → the productivity reader's frame."""
    return _par_do_rendimento(
        pd.DataFrame(
            [
                {
                    "reference_year": y,
                    "state_acronym": uf,
                    "state_name": uf,
                    "region": "Sul",
                    "region_abbrev": "S",
                    "production_t": prod,
                    "area_planted_ha": area,
                    "area_harvested_ha": area,
                }
                for y, uf, prod, area in linhas
            ]
        )
    )


def _rendimento(rows):
    return s.serialize_productivity(
        {"crops": [{"code": "1", "name": "X"}], "active": "1", "active_name": "X", "rows": rows}
    )


def test_serialize_productivity_absent_production_or_area_stays_absent():
    """A production or an area the source does not record is ABSENT, not zero (v1.108.26).

    `_num` sent both as 0.0, and a zero is a measurement: "this state harvested no hectare".
    Nationally, pandas summed a year that no UF records to 0.0 before `_num` saw it, so the
    series drew a year of "0 t" over "0 ha". No PAM crop × year × UF lacks either today (0 of
    18.158, measured on prod 2026-11-29): the contract said zero for a case that does not
    occur, and would have said it the day it did."""
    out = _rendimento(
        _linhas_de_rendimento(
            (2023, "PR", None, None),
            (2023, "SC", None, None),
            (2024, "PR", 1200.0, None),
            (2024, "SC", None, 100.0),
            (2024, "RS", 0.0, 0.0),
        )
    )
    y2023, y2024 = out["series"]
    # A year no UF records: absent on both halves, and no ratio.
    assert (y2023["prodT"], y2023["areaHa"], y2023["yieldKgHa"]) == (None, None, None)
    # Each total sums what is recorded: a TOTAL is right to be lenient.
    assert (y2024["prodT"], y2024["areaHa"]) == (1200.0, 100.0)
    por_uf = {u["uf"]: u for u in out["byUF"]}
    assert (por_uf["PR"]["prodT"], por_uf["PR"]["areaHa"]) == (1200.0, None)
    assert (por_uf["SC"]["prodT"], por_uf["SC"]["areaHa"]) == (None, 100.0)
    assert por_uf["PR"]["yieldKgHa"] is None and por_uf["SC"]["yieldKgHa"] is None
    # Counter-proof: a MEASURED zero stays zero.
    assert (por_uf["RS"]["prodT"], por_uf["RS"]["areaHa"]) == (0.0, 0.0)


def test_serialize_productivity_national_yield_pairs_its_halves():
    """The national yield divides the production and the area of the SAME UFs (v1.108.26).

    `sum(prod) / sum(area)` with each sum skipping its own gaps divides PR's tonnes by
    SC's hectares: 1200 t over 100 ha read 12.000 kg/ha, a yield no state reaches. Paired,
    only the UFs that record both enter the ratio, and here none does."""
    out = _rendimento(_linhas_de_rendimento((2024, "PR", 1200.0, None), (2024, "SC", None, 100.0)))
    assert out["series"][0]["yieldKgHa"] is None
    out = _rendimento(
        _linhas_de_rendimento(
            (2024, "PR", 1200.0, None), (2024, "SC", 300.0, 100.0), (2024, "RS", None, 50.0)
        )
    )
    # Only SC records both: 300 t × 1000 ÷ 100 ha. Unpaired, 1500 t ÷ 150 ha = 10.000.
    assert out["series"][0]["yieldKgHa"] == pytest.approx(3000.0)
    assert out["national"]["yieldKgHa"] == pytest.approx(3000.0)
    # The totals beside it stay the totals.
    assert (out["national"]["prodT"], out["national"]["areaHa"]) == (1500.0, 150.0)
    # And the yield says how much of them it stands on: 300 of the 1500 t (v1.108.41).
    assert out["national"]["yieldShare"] == pytest.approx(0.2)


def test_serialize_productivity_yield_share_travels_with_each_point():
    """How much of the production stands behind the yield (v1.108.41), in each place the
    screen shows a yield: every year of the series, every UF of the latest year, and the
    national KPI (the latest year). The pair comes from the reader (the production and the
    area of the mart rows that carry both); a (year, UF) with part of its production in
    rows without area has a yield over that part only, and the screen names it below 0,9,
    like the prices' pricedShare. No production, no share."""

    def linha(y, uf, prod, area, prod_par, area_par):
        return {
            "reference_year": y,
            "state_acronym": uf,
            "state_name": uf,
            "region": "Sul",
            "region_abbrev": "S",
            "production_t": prod,
            "area_planted_ha": area,
            "area_harvested_ha": area,
            "priced_value_yield": prod_par,
            "priced_qty_yield": area_par,
        }

    out = _rendimento(
        pd.DataFrame(
            [
                linha(2023, "PR", 300.0, 100.0, 300.0, 100.0),
                # 400 of PR's 1,000 t are in rows without harvested area.
                linha(2024, "PR", 1000.0, 200.0, 600.0, 200.0),
                linha(2024, "SC", 500.0, 100.0, 500.0, 100.0),
                linha(2024, "RS", None, None, None, None),
            ]
        )
    )
    # 2024: 1,100 of the 1,500 t produced stand behind the yield.
    assert [p["yieldShare"] for p in out["series"]] == [
        pytest.approx(1.0),
        pytest.approx(1100 / 1500),
    ]
    assert out["national"]["yieldShare"] == pytest.approx(1100 / 1500)
    por_uf = {u["uf"]: u["yieldShare"] for u in out["byUF"]}
    assert por_uf == {"PR": pytest.approx(0.6), "SC": pytest.approx(1.0), "RS": None}


def test_uf_data_emits_per_family_quantities():
    """ufData q_mass/q_vol are real (from the by-UF per-family qty_base sums),
    scaled like overviewTS: massa ÷1e3 → mil t, volume ÷1e6 → mi m³."""
    snap = {
        "products": None,
        "product_ts": None,
        "overview_ts": None,
        "uf_data": pd.DataFrame(
            [
                {
                    "state_acronym": "PA",
                    "state_name": "Pará",
                    "region_abbrev": "N",
                    "total_value": 1_500_000,
                    "q_mass": 5_000_000,  # t → 5000 mil t
                    "q_vol": 6_000_000,  # m³ → 6 mi m³
                }
            ]
        ),
        "quality": None,
        "value_label": "",
    }
    uf = s.serialize_snapshot(snap)["ufData"][0]
    assert uf["value"] == 1.5 and uf["q_mass"] == 5000.0 and uf["q_vol"] == 6.0


def test_uf_data_never_adds_the_herd_to_the_eggs():
    """The count reaches the map as TWO totals, and no third one adds them.

    Mato Grosso 2025, measured in prod: 31.6 mi bovinos (efetivo) and 3.74 bi ovos de
    galinha (produção), two of its ten count products. The old ``q_count`` put 3.88 bi on
    the map under "Quantidade (cabeças)", and 98% of that figure was eggs."""
    snap = {
        "products": None,
        "product_ts": None,
        "overview_ts": None,
        "uf_data": pd.DataFrame(
            [
                {
                    "state_acronym": "MT",
                    "state_name": "Mato Grosso",
                    "region_abbrev": "CO",
                    "total_value": 9_000_000_000,
                    "q_count_stock": 31_600_000,
                    "q_count_flow": 3_740_000_000,
                }
            ]
        ),
        "quality": None,
        "value_label": "",
    }
    uf = s.serialize_snapshot(snap)["ufData"][0]
    assert uf["q_count_stock"] == pytest.approx(31.6)  # mi heads
    assert uf["q_count_flow"] == pytest.approx(3740.0)  # mi ovos
    assert "q_count" not in uf


def test_overview_ts_carries_no_count():
    """overviewTS sums every product of the banco, so a count there would add heads to
    eggs. The screens build their counts from productTS, product by product."""
    ov = s._overview_ts(
        pd.DataFrame([{"reference_year": 2025, "total_value": 1e9, "q_mass": 1e3, "q_vol": 0}])
    )
    assert ov == [{"y": 2025, "v": 1.0, "q": 1.0, "q_mass": 1.0, "q_vol": 0.0}]


def test_products_carry_the_native_unit_that_names_a_count():
    """A count product's base unit is 'un' whatever it counts, so the product list also
    carries the unit the SOURCE publishes. It is what lets the screens tell heads from
    eggs from fruits, and refuse to add them."""
    snap = {
        "products": pd.DataFrame(
            [
                {
                    "code": "2670",
                    "name": "Bovino",
                    "unit": "un",
                    "unit_native": "Cabeças",
                    "family": "contagem",
                    "measure_kind": "stock",
                },
                {
                    "code": "2685",
                    "name": "Ovos de galinha",
                    "unit": "un",
                    "unit_native": "Mil dúzias",
                    "family": "contagem",
                    "measure_kind": "flow",
                },
                {
                    "code": "9",
                    "name": "Sem unidade",
                    "unit": "un",
                    "unit_native": float("nan"),
                    "family": "contagem",
                },
            ]
        ),
        "product_ts": None,
        "overview_ts": None,
        "uf_data": None,
        "quality": None,
        "value_label": "",
    }
    prods = {p["code"]: p for p in s.serialize_snapshot(snap)["products"]}
    assert prods["2670"]["unit_native"] == "Cabeças"
    assert prods["2685"]["unit_native"] == "Mil dúzias"
    assert prods["2670"]["unit"] == prods["2685"]["unit"] == "un"  # the base cannot tell
    assert "unit_native" not in prods["9"]  # NaN → omitted, never NaN in JSON


def test_uf_yearly_emits_real_per_uf_year_rows():
    """ufYearly is REAL per-(UF, year) Gold history (backs the ano × UF heatmap),
    scaled like ufData: value ÷1e6, q_mass ÷1e3 → mil t, q_vol ÷1e6 → mi m³."""
    snap = {
        "products": None,
        "product_ts": None,
        "overview_ts": None,
        "uf_data": None,
        "uf_yearly": pd.DataFrame(
            [
                {
                    "state_acronym": "PA",
                    "state_name": "Pará",
                    "region_abbrev": "N",
                    "reference_year": 2019,
                    "total_value": 1_000_000,
                    "q_mass": 2_000_000,  # t → 2000 mil t
                    "q_vol": 3_000_000,  # m³ → 3 mi m³
                },
                {
                    "state_acronym": "PA",
                    "state_name": "Pará",
                    "region_abbrev": "N",
                    "reference_year": 2020,
                    "total_value": 1_500_000,
                    "q_mass": 2_500_000,
                    "q_vol": float("nan"),  # no volume row that year → absent
                },
            ]
        ),
        "quality": None,
        "value_label": "",
    }
    rows = s.serialize_snapshot(snap)["ufYearly"]
    assert [(r["uf"], r["year"]) for r in rows] == [("PA", 2019), ("PA", 2020)]
    assert rows[0] == {
        "year": 2019,
        "uf": "PA",
        "name": "Pará",
        "region": "N",
        "value": 1.0,
        "q_mass": 2000.0,
        "q_vol": 3.0,
        # No count column in the frame: absent, not a count of zero.
        "q_count_stock": None,
        "q_count_flow": None,
    }
    assert rows[1]["value"] == 1.5 and rows[1]["q_mass"] == 2500.0 and rows[1]["q_vol"] is None


def test_uf_yearly_empty_is_safe():
    out = s.serialize_snapshot(
        {
            "products": None,
            "product_ts": None,
            "overview_ts": None,
            "uf_data": None,
            "uf_yearly": None,
            "quality": None,
            "value_label": "",
        }
    )
    assert out["ufYearly"] == []


def test_serialize_geo_yearly_wraps_uf_yearly_with_same_scaling():
    """serialize_geo_yearly is the /api/geo-yearly payload: { ufYearly: [...] } with
    the EXACT scaling _uf_yearly applies (value ÷1e6, q_mass ÷1e3, q_vol ÷1e6), so the
    basket cube is byte-interchangeable with the snapshot's ufYearly client-side."""
    df = pd.DataFrame(
        [
            {
                "state_acronym": "PA",
                "state_name": "Pará",
                "region_abbrev": "N",
                "reference_year": 2024,
                "total_value": 1_000_000,
                "q_mass": 2_000_000,
                "q_vol": 3_000_000,
            }
        ]
    )
    out = s.serialize_geo_yearly(df)
    assert out == {
        "ufYearly": [
            {
                "year": 2024,
                "uf": "PA",
                "name": "Pará",
                "region": "N",
                "value": 1.0,
                "q_mass": 2000.0,
                "q_vol": 3.0,
                "q_count_stock": None,
                "q_count_flow": None,
            }
        ],
        "priceBase": None,
    }


def test_serialize_geo_yearly_empty_is_safe():
    assert s.serialize_geo_yearly(None) == {"ufYearly": [], "priceBase": None}
    assert s.serialize_geo_yearly(pd.DataFrame()) == {"ufYearly": [], "priceBase": None}


def test_serialize_geo_yearly_names_the_base_and_drops_its_columns():
    """The basket cube is its own request, cached apart from the snapshot it is drawn
    beside, so across a build the two can be a month apart: it carries its own base, read
    off the same select, and the DATE columns never reach the rows (v1.105.0)."""
    df = pd.DataFrame(
        [
            {
                "state_acronym": "PA",
                "state_name": "Pará",
                "region_abbrev": "N",
                "reference_year": 2024,
                "total_value": 1_000_000,
                "price_base_month": pd.Timestamp("2026-10-01"),
                "price_base_fx_date": pd.NaT,
            }
        ]
    )
    out = s.serialize_geo_yearly(df)
    assert out["priceBase"] == {"column": None, "month": "2026-10", "fxDate": None}
    assert not {"price_base_month", "price_base_fx_date"} & set(out["ufYearly"][0])
    assert out["ufYearly"][0]["value"] == 1.0


def test_uf_data_flags_real_vs_pseudo_uf_codes():
    """ufData rows carry a `real` flag: True for a Brazilian UF, False for a COMEX
    special trade pseudo-code (EX/ND/ZN…), which has no state_name. Lets the frontend
    count real UFs (27) instead of inflating the tally (FINDING #4)."""
    df = pd.DataFrame(
        [
            {
                "state_acronym": "SP",
                "state_name": "São Paulo",
                "region_abbrev": "SE",
                "total_value": 5_000_000,
                "q_mass": 0.0,
                "q_vol": 0.0,
            },
            {
                "state_acronym": "EX",
                "state_name": None,  # pseudo trade code — no UF lookup match
                "region_abbrev": None,
                "total_value": 9_000_000,
                "q_mass": 0.0,
                "q_vol": 0.0,
            },
        ]
    )
    rows = s._uf_data(df)
    by_uf = {r["uf"]: r for r in rows}
    assert by_uf["SP"]["real"] is True
    assert by_uf["EX"]["real"] is False


def test_uf_data_null_family_quantity_is_absent():
    # A UF with only mass production: q_vol is NULL/NaN → None. The reader pivots by family
    # (sum(case when family = 'volume' …)), so NULL means the UF has no volume row, which is
    # not a volume of zero; whether it is one is the banco's to say (the client's
    # recordsEveryOperation), not the serializer's.
    df = pd.DataFrame(
        [
            {
                "state_acronym": "MT",
                "state_name": "Mato Grosso",
                "region_abbrev": "CO",
                "total_value": 2_000_000,
                "q_mass": 3_000_000,
                "q_vol": float("nan"),
            }
        ]
    )
    uf = s._uf_data(df)[0]
    assert uf["q_mass"] == 3000.0 and uf["q_vol"] is None


def test_quality_uses_real_pt_br_labels():
    df = pd.DataFrame(
        [
            {"data_quality_flag": "INCOMPLETE", "n_rows": 5, "share": 0.1},
            {"data_quality_flag": "MISSING_WEIGHT", "n_rows": 3, "share": 0.06},
        ]
    )
    out = s._quality(df)
    by_id = {r["id"]: r["label"] for r in out}
    assert by_id["INCOMPLETE"] == "Sem valor nem quantidade"  # pt-BR, not the raw English id
    assert by_id["MISSING_WEIGHT"] == "Sem peso"


def test_serialize_source_meta_carries_latest_year_completeness():
    """serialize_source_meta surfaces the FINDING #3 partial-year signal as camelCase
    JSON the frontend can read for an honest YoY (monthsInLatestYear /
    latestYearComplete / latestCompleteYear)."""
    out = s.serialize_source_meta(
        {
            "source": "mdic_comex",
            "gold_table": "gold_comex_flows",
            "cadence": "monthly",
            "year_start": 1997,
            "year_end": 2026,
            "months_in_latest_year": 5,
            "latest_year_complete": False,
            "latest_complete_year": 2025,
        }
    )
    assert out["monthsInLatestYear"] == 5
    assert out["latestYearComplete"] is False
    assert out["latestCompleteYear"] == 2025


def test_serialize_source_meta_annual_defaults_to_complete():
    """An annual banco (no completeness keys) → latestYearComplete True,
    monthsInLatestYear None (the serializer's safe default)."""
    out = s.serialize_source_meta(
        {"source": "ibge_pevs", "gold_table": "gold_pevs_production", "year_end": 2024}
    )
    assert out["latestYearComplete"] is True
    assert out["monthsInLatestYear"] is None


def test_serialize_source_meta_empty_is_empty_dict():
    assert s.serialize_source_meta(None) == {}
    assert s.serialize_source_meta({}) == {}


def test_serialize_source_meta_carries_app_version():
    """The running release version (pyproject → importlib.metadata, the SoT the tag bumps) is
    surfaced as appVersion so the SPA shows the REAL version, never the stale frontend
    package.json literal. Absent for empty meta (caught by the guard above). (Asserted against
    the serializer's captured constant, not the live ``embrapa_dashboard.__version__`` global,
    which another test mutates via importlib.reload.)"""
    out = s.serialize_source_meta({"source": "x", "gold_table": "g"})
    assert out["appVersion"] == s._APP_VERSION
    assert isinstance(out["appVersion"], str) and out["appVersion"]  # present + non-empty
    assert "appVersion" not in s.serialize_source_meta({})


def test_serialize_source_meta_carries_the_release_date_of_that_version(monkeypatch):
    """appReleaseDate is the date the RUNNING version shipped, pt-BR formatted.

    Sobre renders it right beside the version. It used to render the PEVS Gold refresh
    stamp there instead, under a lone "Versão" label — so a build released today showed
    a weeks-old date and read as stale, while also speaking for one banco out of five."""
    from embrapa_dashboard import release

    monkeypatch.setattr(s, "_APP_RELEASE_LABEL", s._UNRESOLVED)  # bypass the process cache
    monkeypatch.setattr(release, "release_date", lambda *a, **k: date(2026, 8, 16))
    out = s.serialize_source_meta({"source": "x", "gold_table": "g"})
    assert out["appReleaseDate"] == "16 ago 2026"


def test_serialize_source_meta_omits_the_release_date_when_unknown(monkeypatch):
    """No CHANGELOG section (dev build, or the file absent from the image) ⇒ None, so the
    SPA shows the version alone. Substituting today's date would present an OLD build as
    fresh — the exact dishonesty this field exists to remove."""
    from embrapa_dashboard import release

    monkeypatch.setattr(s, "_APP_RELEASE_LABEL", s._UNRESOLVED)
    monkeypatch.setattr(release, "release_date", lambda *a, **k: None)
    out = s.serialize_source_meta({"source": "x", "gold_table": "g"})
    assert out["appReleaseDate"] is None


def test_serialize_monthly_empty_emits_twelve_values():
    """serialize_monthly must always emit 12 monthlyAvg entries — an empty list
    crashed ViewSeasonality's peak/low/amplitude math. Both metrics (value +
    weight) ship the 12-value contract."""
    out = s.serialize_monthly(None)
    assert out["monthlyAvg"] == [0.0] * 12
    assert out["weightMonthlyAvg"] == [0.0] * 12  # volume metric, same contract
    assert out["weightUnit"] == "mil t"
    assert len(out["months"]) == 12 and out["years"] == [] and out["matrix"] == {}
    assert out["weightMatrix"] == {}
    out_empty_df = s.serialize_monthly(pd.DataFrame())
    assert out_empty_df["monthlyAvg"] == [0.0] * 12
    assert out_empty_df["weightMonthlyAvg"] == [0.0] * 12


def test_serialize_monthly_unit_follows_the_column_actually_summed():
    """Same rule as the ranking and the Sankey (v1.77.0): `unit` is the symbol of the
    SUMMED column, and `valueLabel` carries the convention — including the fallback label
    the seam sends while the monthly mart cannot serve the chosen correction yet."""
    assert s.serialize_monthly(None)["unit"] == "US$"
    out = s.serialize_monthly(
        None, value_column="val_real_ipca_eur", value_label="Valor real (IPCA) — € · FOB"
    )
    assert out["unit"] == "€" and out["valueLabel"] == "Valor real (IPCA) — € · FOB"


def test_serialize_monthly_populated_emits_value_and_weight():
    """A populated frame yields BOTH the Capital (US$ mi) and Volume (mil t)
    monthly matrices + 12-month averages, plus per-row v/w on the series."""
    df = pd.DataFrame(
        [
            {
                "reference_year": 2020,
                "reference_month": 1,
                "total_value": 6_000_000,
                "total_weight_kg": 2_000_000,
            },
            {
                "reference_year": 2021,
                "reference_month": 1,
                "total_value": 12_000_000,
                "total_weight_kg": 4_000_000,
            },
            {
                "reference_year": 2020,
                "reference_month": 7,
                "total_value": 3_000_000,
                "total_weight_kg": 1_000_000,
            },
        ]
    )
    out = s.serialize_monthly(df)
    assert out["years"] == [2020, 2021]
    # January value avg = (6+12)/2 = 9 (US$ mi); weight avg = (2+4)/2 = 3 (mil t)
    assert out["monthlyAvg"][0] == 9.0
    assert out["weightMonthlyAvg"][0] == 3.0
    # July only in 2020 → its own value (no averaging over an absent 2021 cell)
    assert out["monthlyAvg"][6] == 3.0 and out["weightMonthlyAvg"][6] == 1.0
    assert out["matrix"]["2020"][0] == 6.0 and out["weightMatrix"]["2020"][0] == 2.0
    assert out["series"][0]["v"] == 6.0 and out["series"][0]["w"] == 2.0


def test_serialize_flow_builds_sankey_nodes_links_and_node_value_totals():
    """serialize_flow is the Sankey builder the route test stubs out — so its
    node-id assignment, origin/dest dedup, ÷1e6 scaling, and bidirectional
    per-node value accumulation are exercised here, not at the route layer."""
    links = pd.DataFrame(
        [
            {
                "origin_code": "SP",
                "origin_name": "São Paulo",
                "dest_code": "USA",
                "dest_name": "Estados Unidos",
                "total_value": 2_000_000,
            },
            {
                "origin_code": "SP",
                "origin_name": "São Paulo",
                "dest_code": "CHN",
                "dest_name": "China",
                "total_value": 3_000_000,
            },
            {
                "origin_code": "MG",
                "origin_name": "Minas Gerais",
                "dest_code": "USA",
                "dest_name": "Estados Unidos",
                "total_value": 1_000_000,
            },
        ]
    )
    out = s.serialize_flow(
        {"links": links, "origin_label": "UF de origem", "dest_label": "País de destino"}
    )

    assert out["preview"] is False and out["unit"] == "US$"
    assert out["originLabel"] == "UF de origem" and out["destLabel"] == "País de destino"

    by_id = {n["id"]: n for n in out["nodes"]}
    # Origins/dests get separate id namespaces, assigned in first-seen order.
    assert by_id["o0"]["label"] == "São Paulo" and by_id["o0"]["side"] == "origin"
    assert by_id["o1"]["label"] == "Minas Gerais"
    assert by_id["d0"]["label"] == "Estados Unidos" and by_id["d0"]["side"] == "dest"
    assert by_id["d1"]["label"] == "China"
    # A repeated origin/dest must dedup to ONE node (4 nodes, not 6).
    assert len(out["nodes"]) == 4

    # Links carry the ÷1e6 (US$ mi) value, source/target by node id.
    assert out["links"] == [
        {"source": "o0", "target": "d0", "value": 2.0},
        {"source": "o0", "target": "d1", "value": 3.0},
        {"source": "o1", "target": "d0", "value": 1.0},
    ]
    # Each node's value accumulates EVERY incident link (both sides).
    assert by_id["o0"]["value"] == 5.0  # 2 + 3
    assert by_id["o1"]["value"] == 1.0
    assert by_id["d0"]["value"] == 3.0  # 2 + 1
    assert by_id["d1"]["value"] == 3.0


def test_serialize_flow_truncates_to_max_links():
    links = pd.DataFrame(
        [
            {
                "origin_code": "SP",
                "origin_name": "São Paulo",
                "dest_code": "USA",
                "dest_name": "EUA",
                "total_value": 9_000_000,
            },
            {
                "origin_code": "MG",
                "origin_name": "Minas",
                "dest_code": "CHN",
                "dest_name": "China",
                "total_value": 8_000_000,
            },
        ]
    )
    out = s.serialize_flow({"links": links}, max_links=1)
    assert len(out["links"]) == 1 and len(out["nodes"]) == 2  # only the first row survived
    assert out["links"][0]["value"] == 9.0


def test_serialize_flow_none_and_empty_are_safe():
    none_out = s.serialize_flow(None)
    assert none_out["nodes"] == [] and none_out["links"] == []
    assert none_out["originLabel"] == "Origem" and none_out["destLabel"] == "Destino"
    empty_out = s.serialize_flow({"links": pd.DataFrame(), "origin_label": "A", "dest_label": "B"})
    assert empty_out["nodes"] == [] and empty_out["links"] == []
    assert empty_out["originLabel"] == "A"  # provided labels survive the empty path


def test_serialize_flow_unit_follows_the_column_actually_summed():
    """Same rule as the partner ranking (v1.77.0): `unit` is the symbol of the SUMMED
    column, and `valueLabel` says which convention the diagram carries."""
    links = pd.DataFrame(
        [
            {
                "origin_code": "AC",
                "origin_name": "Acre",
                "dest_code": "589",
                "dest_name": "Peru",
                "total_value": 432_510_600,
            }
        ]
    )
    out = s.serialize_flow(
        {
            "links": links,
            "value_column": "val_real_ipca_brl",
            "value_label": "Valor real (IPCA) — R$ · FOB",
        }
    )
    assert out["unit"] == "R$" and out["valueLabel"] == "Valor real (IPCA) — R$ · FOB"
    assert out["links"][0]["value"] == pytest.approx(432.5106)
    assert s.serialize_flow(None)["unit"] == "US$"  # no convention → customs-native
    assert s.serialize_flow({"value_column": "val_yearfx_eur"})["unit"] == "€"


def _rotas(*linhas) -> pd.DataFrame:
    """A links frame as ``trade_flows`` returns it, largest route first:
    ``(origin_code, origin_name, dest_code, dest_name, total_value[, years_with_value])``."""
    colunas = ["origin_code", "origin_name", "dest_code", "dest_name", "total_value"]
    rows = []
    for linha in linhas:
        row = dict(zip(colunas, linha[:5], strict=True))
        if len(linha) > 5:
            row["years_with_value"] = linha[5]
        rows.append(row)
    return pd.DataFrame(rows)


def test_serialize_flow_cards_count_every_route_not_only_the_drawn_ones():
    """v1.105.0. The diagram draws the ``max_links`` largest routes; the cards must not.
    "Fluxo total" summed the drawn nodes, and "Maior origem" / "Maior destino" took the
    largest drawn node: on 2026-11-17 Mato Grosso read US$ 292,7 bi from the 40 drawn COMEX
    routes against US$ 373,9 bi over all 3.063. Here MT trades in many small routes, all
    below the cut, and outweighs PA's single big one — the old card crowned Pará."""
    links = _rotas(
        ("PA", "Pará", "CHN", "China", 50e6),
        *[("MT", "Mato Grosso", f"P{i}", f"País {i}", 10e6) for i in range(8)],
    )
    out = s.serialize_flow({"links": links}, max_links=1)
    assert len(out["links"]) == 1  # the diagram: Pará → China only
    assert out["total"] == pytest.approx(130.0)  # 50 + 8 × 10, in US$ mi
    assert out["routeCount"] == 9
    assert out["topOrigin"] == {"label": "Mato Grosso", "value": pytest.approx(80.0)}
    assert out["topDest"] == {"label": "China", "value": pytest.approx(50.0)}


def test_serialize_flow_cards_keep_absence_absent():
    """A route with no value in the convention is neither counted nor a measured zero, and
    a frame with no valued route has no total and no largest place: the cards say '—'."""
    links = _rotas(("AC", "Acre", "PER", "Peru", None), ("RO", "Rondônia", "BOL", "Bolívia", 2e6))
    out = s.serialize_flow({"links": links})
    assert out["routeCount"] == 1 and out["total"] == pytest.approx(2.0)
    assert out["topOrigin"] == {"label": "Rondônia", "value": pytest.approx(2.0)}
    assert out["topDest"] == {"label": "Bolívia", "value": pytest.approx(2.0)}

    nada = s.serialize_flow({"links": _rotas(("AC", "Acre", "PER", "Peru", None))})
    assert nada["total"] is None and nada["routeCount"] == 0
    assert nada["topOrigin"] is None and nada["topDest"] is None
    vazio = s.serialize_flow(None)
    assert vazio["total"] is None and vazio["topOrigin"] is None and vazio["sumRange"] is None


def test_serialize_flow_and_partner_say_which_years_the_sum_adds():
    """v1.105.0. A multi-year sum says its period, read off the rows' VALUED years — not the
    window asked for, which can be open or reach years the convention cannot value."""
    links = _rotas(
        ("SP", "São Paulo", "USA", "EUA", 5e6, [1999, 2000, 2026]),
        ("MG", "Minas Gerais", "CHN", "China", 1e6, [1997]),
    )
    assert s.serialize_flow({"links": links})["sumRange"] == [1997, 2026]
    sem_anos = _rotas(("SP", "São Paulo", "USA", "EUA", 5e6))
    assert s.serialize_flow({"links": sem_anos})["sumRange"] is None

    parceiros = pd.DataFrame([{**_parceiro("China", 6e6, 2e6), "years_with_value": [2001, 2024]}])
    assert s.serialize_partner(parceiros)["sumRange"] == [2001, 2024]
    assert s.serialize_partner(None)["sumRange"] is None


def test_serialize_product_uf_valor_deflacionado_ausente_nao_e_zero():
    """The DEFLATED value preserves absence, and so do the quantities of another family.

    EXTERNAL ANCHOR, measured in production 2026-09-08: in PEVS with the euro in the
    1986–1998 window, before the euro existed, the **26 UFs** came back with ``value: 0``
    while ``q_mass`` carried a real quantity (0,874 mil t of açaí in Amazonas). The bar
    "Onde X é produzido" asserted zero for every UF because the currency did not exist yet.

    A value that the index does not reach is not zero, it is unknown. The quantities beside
    it came out 0 through ``_num``, on the reading that an absent count IS zero; but the null
    here is that of the column of ANOTHER family (the reader separates the families with
    ``sum(case when family = …)``), and açaí has no head to count.
    """
    df = pd.DataFrame(
        [
            {
                "state_acronym": "AM",
                "state_name": "Amazonas",
                "region_abbrev": "N",
                "total_value": None,  # the euro does not reach 1986-1998
                "q_mass": 874.0,
                "q_vol": None,
                "q_count_stock": None,
                "q_count_flow": None,
            }
        ]
    )
    (linha,) = s.serialize_product_uf(df)["uf"]
    assert linha["value"] is None, "o valor ausente foi AFIRMADO como zero"
    assert linha["q_mass"] == pytest.approx(0.874)  # the quantity exists and is real
    # The family that the produto does not have arrives absent, not as a measured zero.
    assert linha["q_count"] is None and linha["q_vol"] is None


def test_serialize_product_uf_ordena_com_valores_ausentes_sem_estourar():
    """The ordering has to survive None, and a single row does not prove that.

    This function sorts by value, and `sorted` comparing None with None raises
    TypeError. The test above passed with ONE row (nothing to compare) while the route
    returned **HTTP 500** in the window the currency does not reach: only the real API
    exercised it. Present ones first in descending order, absent ones at the end.
    """
    linhas = pd.DataFrame(
        [
            {
                "state_acronym": uf,
                "state_name": uf,
                "region_abbrev": "N",
                "total_value": v,
                "q_mass": 1.0,
                "q_vol": None,
                "q_count_stock": None,
                "q_count_flow": None,
            }
            for uf, v in (("AM", None), ("PA", 10.0), ("AP", None), ("MA", 50.0))
        ]
    )
    ufs = [r["uf"] for r in s.serialize_product_uf(linhas)["uf"]]
    assert ufs[:2] == ["MA", "PA"], "os valores presentes saíram fora de ordem"
    assert set(ufs[2:]) == {"AM", "AP"}, "os ausentes não foram para o fim"


def test_serialize_products_by_uf_valor_deflacionado_ausente_nao_e_zero():
    """Same measurement, at the other end: "O que <lugar> produz" brought the 10 products of
    Pará with ``value: 0.0`` in a window the euro does not reach."""
    df = pd.DataFrame(
        [
            {
                "product_code": "3403",
                "product_name": "Açaí (fruto)",
                "tabela": "289",
                "total_value": None,
                "q_mass": 168_530.0,
                "q_vol": None,
                "q_count": None,
            }
        ]
    )
    (prod,) = s.serialize_products_by_uf(df)["products"]
    assert prod["value"] is None, "o valor ausente foi AFIRMADO como zero"
    assert prod["q_mass"] == pytest.approx(168.53)
    # And the normal path still divides by 1e6 (value in millions of the currency).
    df2 = df.assign(total_value=[2_000_000.0])
    assert s.serialize_products_by_uf(df2)["products"][0]["value"] == pytest.approx(2.0)


def test_serialize_partner_populated_path_scales_and_truncates():
    """serialize_partner's exp/imp/value ÷1e6 (unit mi) + weight ÷1e6 (mil t) +
    price (unit/kg) scaling, and head(max_rows) truncation (otherwise only the
    empty path was covered)."""
    df = pd.DataFrame(
        [
            {
                "partner_name": "China",
                "exp_value": 5_000_000,
                "imp_value": 1_000_000,
                "total_value": 6_000_000,
                "total_weight_kg": 2_000_000,
                # Only 4,5 of the 6 million dollars have weight behind them: the price divides
                # that part, and `pricedShare` tells the reader which part it is.
                "priced_value": 4_500_000,
                "price_per_kg": 3.0,
            },
            {
                "partner_name": "EUA",
                "exp_value": 3_000_000,
                "imp_value": 2_000_000,
                "total_value": 5_000_000,
                "total_weight_kg": 1_000_000,
                "priced_value": 5_000_000,  # cobre tudo
                "price_per_kg": 5.0,
            },
        ]
    )
    out = s.serialize_partner(df, max_rows=1)
    assert out["preview"] is False and out["unit"] == "US$"
    assert len(out["partners"]) == 1  # truncated to max_rows
    assert out["partners"][0] == {
        "name": "China",
        "exp": 5.0,
        "imp": 1.0,
        "value": 6.0,
        "weight": 2.0,  # 2_000_000 kg ÷1e6 → mil t
        "price": 3.0,  # US$/kg, passthrough
        "pricedShare": 0.75,  # 4,5 mi of 6 mi — the price describes three quarters
    }


def _parceiro(nome, valor_usd, peso_kg):
    """Uma linha do ranking, no formato que ``trade_by_partner`` devolve."""
    return {
        "partner_name": nome,
        "exp_value": valor_usd,
        "imp_value": 0,
        "total_value": valor_usd,
        "total_weight_kg": peso_kg,
        "price_per_kg": (valor_usd / peso_kg) if peso_kg else None,
    }


# EXTERNAL ANCHOR: the real top of "Preço médio" in COMEX, measured on 2026-09-07, in the order
# in which the server returned it. One kilo is not a price — Lesotho moved US$ 11,00
# in the whole history of the series and headed the ranking.
_TOPO_REAL_DO_PRECO = [
    _parceiro("Lesoto", 11, 1),
    _parceiro("Mônaco", 12_512, 1_522),
    _parceiro("Nauru", 1_852, 600),
    _parceiro("Estônia", 7_929_535, 3_604_334),
    _parceiro("Índia", 13_704_387_060, 17_569_727_000),
]


def test_serialize_partner_preco_tira_do_topo_quem_nao_tem_comercio():
    out = s.serialize_partner(pd.DataFrame(_TOPO_REAL_DO_PRECO), rank_by="price")
    nomes = [p["name"] for p in out["partners"]]
    # Estonia is the REAL top: 3.604 t at US$ 2,20/kg, a small high-value market —
    # exactly the answer this ranking exists to find. It SURVIVES the floor;
    # a tighter relative cut would take it out along with the artefacts.
    assert nomes[0] == "Estônia"
    assert "Lesoto" not in nomes and "Mônaco" not in nomes and "Nauru" not in nomes
    # And nothing disappears silently: whoever went out comes back in belowFloor, from largest to
    # smallest, so that the screen's note can name them.
    assert [p["name"] for p in out["belowFloor"]] == ["Mônaco", "Nauru", "Lesoto"]


def test_serialize_partner_o_piso_vale_SO_para_o_ranking_de_preco():
    """Value and volume are ADDITIVE: a tiny partner sinks on its own, and cutting it would
    erase from the list someone the list was not asserting anything about. It is the ratio
    that rises to the top with a tiny base, not the sum."""
    for metrica in ("value", "weight"):
        out = s.serialize_partner(pd.DataFrame(_TOPO_REAL_DO_PRECO), rank_by=metrica)
        assert [p["name"] for p in out["partners"]] == [
            "Lesoto",
            "Mônaco",
            "Nauru",
            "Estônia",
            "Índia",
        ], f"o piso mordeu o ranking de {metrica}"
        assert out["belowFloor"] == []


def test_serialize_partner_o_piso_corta_ANTES_do_top_n():
    """The SQL has no LIMIT and this ``head`` IS the cut, so the order matters: filtering
    after truncating would receive a page already made up of artifacts and return empty.
    """
    out = s.serialize_partner(pd.DataFrame(_TOPO_REAL_DO_PRECO), max_rows=2, rank_by="price")
    assert [p["name"] for p in out["partners"]] == ["Estônia", "Índia"]


def test_serialize_partner_piso_que_derrubaria_todos_nao_derruba_ninguem():
    """A narrow cut where nobody reaches 100 t: better with no floor than blank.
    (The relative half exists precisely for those cases, but with just ONE partner it does
    not discriminate either: it is 100% of the cut.)"""
    out = s.serialize_partner(pd.DataFrame([_parceiro("Nauru", 1_852, 600)]), rank_by="price")
    assert [p["name"] for p in out["partners"]] == ["Nauru"]
    assert out["belowFloor"] == []


def test_serialize_partner_o_peso_em_kg_nao_vaza_para_o_contrato():
    """`weightKg` is scaffolding of the floor: the contract's unit is mil t, and leaving both
    in the payload would invite the screen to add up the same quantity twice."""
    out = s.serialize_partner(pd.DataFrame(_TOPO_REAL_DO_PRECO), rank_by="price")
    for p in out["partners"] + out["belowFloor"]:
        assert "weightKg" not in p, p


def test_serialize_partner_null_weight_yields_none_price():
    """A partner with no net weight (e.g. a COMTRADE row with missing quantity) →
    weight 0 and price None, so the view renders '—' instead of a div-by-zero."""
    df = pd.DataFrame(
        [
            {
                "partner_name": "X",
                "exp_value": 0,
                "imp_value": 0,
                "total_value": 10,
                "total_weight_kg": None,
                "price_per_kg": None,
            }
        ]
    )
    out = s.serialize_partner(df)
    assert out["partners"][0]["weight"] == 0.0
    assert out["partners"][0]["price"] is None


def test_serialize_partner_unit_follows_the_column_actually_summed():
    """`unit` is the symbol of the SUMMED column, not of the request (v1.77.0).

    US$ × IGP-M is a combo the trade marts lack, so the seam falls back to
    `val_real_igpm_brl` — and a payload saying "US$" over reais would repeat, in the unit,
    the very defect this version fixes in the sum."""
    df = pd.DataFrame([_parceiro("Peru", 84_840_000, 30_000_000)])
    assert s.serialize_partner(df)["unit"] == "US$"  # default: the customs-native column
    out = s.serialize_partner(
        df,
        value_column="val_real_igpm_brl",
        value_label="Valor real (IGP-M) — R$ (moeda indisponível nos dados → R$) · FOB",
    )
    assert out["unit"] == "R$"
    assert out["valueLabel"].startswith("Valor real (IGP-M) — R$")
    assert s.serialize_partner(df, value_column="val_real_ipca_eur")["unit"] == "€"
    # The empty payload names the unit too — the view formats its KPIs with it.
    assert s.serialize_partner(None, value_column="val_yearfx_brl")["unit"] == "R$"


def test_serialize_products_by_uf_carries_the_sidra_table_of_each_row() -> None:
    """The TABLE travels with each row: both readers group by the produto, (code, tabela), in
    every banco (v1.108.69; until then COMEX's rows came without it).

    Madeira, lenha and carvão exist in BOTH halves of PEVS under the SAME name. Without this
    column the screen cannot tell two legitimate rows apart, and the chart "O que <lugar>
    produz" drew one bar, with the two labels on top of each other."""
    import pandas as pd

    from embrapa_dashboard.webapi import serializers as s

    df = pd.DataFrame(
        [
            {
                "product_code": "3455",
                "product_name": "Carvão vegetal",
                "tabela": "291",
                "total_value": 114_000_000,
            },
            {
                "product_code": "3433",
                "product_name": "Carvão vegetal",
                "tabela": "289",
                "total_value": 13_000_000,
            },
        ]
    )
    out = s.serialize_products_by_uf(df)
    # Two rows with the SAME name and different codes/halves — this is what the screen needs.
    assert [p["name"] for p in out["products"]] == ["Carvão vegetal", "Carvão vegetal"]
    assert [p["tabela"] for p in out["products"]] == ["291", "289"]
    assert [p["code"] for p in out["products"]] == ["3455", "3433"]


def test_serialize_products_by_uf_scales_value_and_quantities():
    """serialize_products_by_uf → value ÷1e6 (mi), q_mass ÷1e3 (mil t), q_vol ÷1e6
    (mi m³) — the SAME magnitudes the snapshot's productTS/ufData use; empty → []."""
    assert s.serialize_products_by_uf(None) == {
        "products": [],
        "priceBase": None,
        "available": True,
    }
    df = pd.DataFrame(
        [
            {
                "product_code": "4407",
                "product_name": "Madeira serrada",
                "total_value": 19_000_000,
                "q_mass": 2_000,
                "q_vol": 19_000_000,
            },
            {
                "product_code": "4403",
                "product_name": "Madeira em tora",
                "total_value": 5_000_000,
                "q_mass": None,
                "q_vol": 5_000_000,
            },
        ]
    )
    out = s.serialize_products_by_uf(df)
    assert out["products"][0] == {
        "code": "4407",
        "name": "Madeira serrada",
        "value": 19.0,  # 19_000_000 ÷1e6 → mi
        "q_mass": 2.0,  # 2_000 ÷1e3 → mil t
        "q_vol": 19.0,  # 19_000_000 ÷1e6 → mi m³
        # No count column → no count (v1.108.26; it read 0.0). A herd row carries it, for the
        # 'Produtos do estado' rank by headcount.
        "q_count": None,
        # No `tabela` column in this frame → None, and the key is STILL present: a key that
        # comes and goes makes the consumer guess. (The readers select it in every banco.)
        "tabela": None,
        # Likewise the stock|flow discriminator, which only PPM has.
        "measure_kind": None,
    }
    assert out["products"][1]["q_mass"] is None  # None stays None (v1.108.26; it read 0.0)
    # A livestock row carries q_count (mi un) so a value-less herd ranks by headcount.
    herd = s.serialize_products_by_uf(
        pd.DataFrame(
            [
                {
                    "product_code": "2670",
                    "product_name": "Bovino",
                    "total_value": 0,
                    "q_count": 238_000_000,
                }
            ]
        )
    )["products"][0]
    assert herd["q_count"] == 238.0 and herd["value"] == 0.0  # 238M head → 238 mi un


def test_serialize_products_by_uf_tells_a_herd_from_a_flow_without_value():
    """A herd and a flow that the convention does not reach arrive BOTH with a null value, and
    they are different absences: stock has no value by nature; the flow has one, just not in
    this convention. The row's `measure_kind` is what lets the screen give the right reason,
    and the null stays null in both (never 0, which would read as production with no value)."""
    df = pd.DataFrame(
        [
            {
                "product_code": "2682",
                "product_name": "Leite",
                "measure_kind": "flow",
                "total_value": None,
                "q_vol": 5_000_000,
            },
            {
                "product_code": "2670",
                "product_name": "Bovino",
                "measure_kind": "stock",
                "total_value": None,
                "q_count": 30_000_000,
            },
            {
                "product_code": "4403",
                "product_name": "Madeira",
                "measure_kind": float("nan"),
                "total_value": 1_000_000,
            },
        ]
    )
    rows = s.serialize_products_by_uf(df)["products"]
    assert [r["measure_kind"] for r in rows] == ["flow", "stock", None]  # NaN → None (JSON)
    assert [r["value"] for r in rows] == [None, None, 1.0]


def test_serialize_products_by_uf_keeps_another_family_apart_from_a_measured_zero():
    """Each family is summed apart (`sum(case when family = 'massa' then qty_base end)`), so a
    product counted in another unit has NULL in this family's column, and that is not a mass
    of zero (v1.108.26). `_num` made it one: ranking by mass, the Geografia's Base de dados
    could not name the products the source records at zero without naming every product in
    m³ or in heads beside them, so it named none."""
    nan = float("nan")
    df = pd.DataFrame(
        [
            {"product_code": "3403", "product_name": "Açaí", "total_value": 5e6, "q_mass": 0.0},
            {"product_code": "3435", "product_name": "Madeira", "total_value": 9e6, "q_vol": 2e6},
            {"product_code": "2670", "product_name": "Bovino", "total_value": nan, "q_count": 3e7},
        ]
    )
    rows = {r["code"]: r for r in s.serialize_products_by_uf(df)["products"]}
    assert rows["3403"]["q_mass"] == 0.0  # measured: the source records zero tonnes
    assert (rows["3403"]["q_vol"], rows["3403"]["q_count"]) == (None, None)
    assert (rows["3435"]["q_mass"], rows["3435"]["q_vol"]) == (None, 2.0)
    assert (rows["2670"]["q_mass"], rows["2670"]["q_vol"], rows["2670"]["q_count"]) == (
        None,
        None,
        30.0,
    )


def test_serialize_products_by_uf_says_whether_the_banco_has_a_reader():
    """`available` separates an EMPTY list that was MEASURED ("nada registrado") from one that
    nobody could measure (a banco with no reader). Always present, with or without rows."""
    assert s.serialize_products_by_uf(None, available=False) == {
        "products": [],
        "priceBase": None,
        "available": False,
    }
    assert s.serialize_products_by_uf(pd.DataFrame(), available=True)["available"] is True
    df = pd.DataFrame([{"product_code": "1", "product_name": "X", "total_value": 1.0}])
    assert s.serialize_products_by_uf(df)["available"] is True


def test_serialize_product_uf_carries_per_family_quantities():
    """serialize_product_uf feeds the herd-by-UF map + ranking (ViewProductProfile +
    ViewRebanho). A value-less stock must rank by q_count, so the per-family quantities
    ride along (same ÷1e3/÷1e6 scaling as ufData). Empty df → {uf: [], year: None}.

    The reader is the cross-product one, which returns the count in TWO totals (herd /
    counted production). For ONE product only one of them can be non-empty, so the payload
    keeps its single ``q_count``: the herd's heads, or the eggs, never both."""
    assert s.serialize_product_uf(None) == {"uf": [], "year": None}
    df = pd.DataFrame(
        [
            {
                "state_acronym": "MT",
                "state_name": "Mato Grosso",
                "region_abbrev": "CO",
                "total_value": 0,
                "q_mass": float("nan"),
                "q_vol": float("nan"),
                "q_count_stock": 32_000_000,
                "q_count_flow": float("nan"),
            },
            {
                "state_acronym": "PA",
                "state_name": "Pará",
                "region_abbrev": "N",
                "total_value": 0,
                "q_mass": float("nan"),
                "q_vol": float("nan"),
                "q_count_stock": 25_000_000,
                "q_count_flow": float("nan"),
            },
        ]
    )
    rows = s.serialize_product_uf(df)["uf"]
    assert {r["uf"] for r in rows} == {"MT", "PA"}
    mt = next(r for r in rows if r["uf"] == "MT")
    assert mt["q_count"] == 32.0 and mt["value"] == 0.0  # 32M head → 32 mi un, no value
    assert mt["q_mass"] is None and mt["q_vol"] is None  # NaN → absent (a herd has no mass/vol)
    assert "q_count_stock" not in mt and "q_count_flow" not in mt
    # A counted FLOW (hen eggs, in Perfil do produto) arrives in the other total.
    (ovos,) = s.serialize_product_uf(
        pd.DataFrame(
            [
                {
                    "state_acronym": "MT",
                    "state_name": "Mato Grosso",
                    "region_abbrev": "CO",
                    "total_value": 1_000_000,
                    "q_count_stock": float("nan"),
                    "q_count_flow": 3_740_000_000,
                }
            ]
        )
    )["uf"]
    assert ovos["q_count"] == 3740.0  # 3.74 bi eggs → 3740 mi un


def test_serialize_product_uf_names_the_year_it_ranks():
    """The reader pins the LATEST year of the window, and the payload says which (v1.108.25).

    Perfil do produto labelled this ranking "Ranking de UFs criadoras · 2015–2024" while it
    ranked 2024 alone (measured on prod, PPM bovino: Mato Grosso at 32.853.368 cabeças, the
    2024 herd), and the Rebanho map the same. Without the year in the payload no screen
    could say it.
    """
    linha = {
        "state_acronym": "MT",
        "state_name": "Mato Grosso",
        "region_abbrev": "CO",
        "total_value": None,
        "q_count_stock": 32_853_368,
        "q_count_flow": float("nan"),
    }
    assert s.serialize_product_uf(pd.DataFrame([{**linha, "reference_year": 2024}]))["year"] == 2024
    # A numpy integer from BigQuery becomes a JSON int.
    payload = s.serialize_product_uf(
        pd.DataFrame([{**linha, "reference_year": 2024}]).astype({"reference_year": "Int64"})
    )
    assert payload["year"] == 2024 and type(payload["year"]) is int
    # A frame without the column (a window-cumulative read) names no year.
    assert s.serialize_product_uf(pd.DataFrame([linha]))["year"] is None


def test_serialize_table_page_shapes_columns_rows_total():
    """The raw-table page is a faithful window (the 'Dados' view): columns carry name+type,
    rows are the values aligned to schema order, NaN rides through (the app's
    SafeJSONProvider coerces it to null on the wire). None (non-live banco) → empty page."""
    import math

    assert s.serialize_table_page(None) == {
        "columns": [],
        "rows": [],
        "total": 0,
        "table": None,
        "label": None,
        "grain": None,
    }
    df = pd.DataFrame(
        [
            {"reference_year": 2024, "product_code": "2670", "val": 1.5},
            {"reference_year": 2023, "product_code": "2670", "val": float("nan")},
        ]
    )
    page = {
        "columns": [
            {"name": "reference_year", "type": "INTEGER"},
            {"name": "product_code", "type": "STRING"},
            {"name": "val", "type": "FLOAT"},
        ],
        "df": df,
        "total": 1234,
        "table": "gold_ppm_production",
        "label": "Gold · pecuária PPM",
        "grain": "linha por (ano, UF, …)",
    }
    out = s.serialize_table_page(page)
    assert [c["name"] for c in out["columns"]] == ["reference_year", "product_code", "val"]
    assert out["columns"][0]["type"] == "INTEGER"
    assert out["total"] == 1234 and out["table"] == "gold_ppm_production"
    # rows are verbatim values aligned to the schema order (numpy scalars coerce on ==)
    assert int(out["rows"][0][0]) == 2024 and out["rows"][0][1] == "2670"
    assert float(out["rows"][0][2]) == 1.5
    assert int(out["rows"][1][0]) == 2023
    assert math.isnan(out["rows"][1][2])  # NaN preserved here; → null via SafeJSONProvider


def test_serialize_table_page_bq_nullable_na_serializes_to_json_null():
    """The REAL BigQuery path the plain-dict test above MISSES. ``to_dataframe`` defaults
    ``int_dtype=Int64`` / ``bool_dtype=BooleanDtype`` (nullable), so a NULL INTEGER/BOOLEAN
    cell is pandas ``pd.NA``, and a NULL DATE/TIMESTAMP is ``pd.NaT`` — both reach
    ``serialize_table_page``'s ``df.values.tolist()`` uncoerced. Neither is JSON-serializable
    (``pd.NA`` raises ``TypeError`` in the encoder → HTTP 500; ``pd.NaT.isoformat()`` leaks the
    string ``"NaT"``), so the app's ``SafeJSONProvider`` MUST map both to ``null`` on the wire.

    The frame is deliberately MIXED-dtype: ``df.values`` then stays an *object* array that
    PRESERVES the ``pd.NA``/``pd.NaT`` scalars. A single Int64 column would upcast NA to float
    ``nan`` (handled by a different branch) and never exercise the ``pd.NA`` path at all."""
    import json

    pytest.importorskip("flask")
    pytest.importorskip("flask_caching")
    from embrapa_dashboard.webapi import app as app_mod

    cols = {
        "reference_year": pd.array([2024, None], dtype="Int64"),  # nullable INTEGER → pd.NA
        "flag": pd.array([True, None], dtype="boolean"),  # nullable BOOLEAN → pd.NA
        "name": pd.Series(["a", None], dtype="object"),  # STRING → None (JSON-native control)
        "ts": pd.to_datetime(pd.Series(["2024-01-01T00:00:00", None])),  # TIMESTAMP → pd.NaT
    }
    try:  # DATE → db_dtypes 'dbdate', NULL → pd.NaT (present via the webapi/bigquery extra)
        import db_dtypes  # noqa: F401

        cols["d"] = pd.array([pd.Timestamp("2024-06-01").date(), None], dtype="dbdate")
    except Exception:
        pass

    df = pd.DataFrame(cols)
    assert df.values.dtype == object  # mixed dtypes → object array → NA scalars survive
    page = {
        "columns": [{"name": c, "type": "STRING"} for c in df.columns],
        "df": df,
        "total": 2,
        "table": "gold_ppm_production",
        "label": "Gold",
        "grain": "g",
    }
    payload = s.serialize_table_page(page)
    # The serializer does NO per-cell coercion, so the raw missing scalars ride through …
    null_row = payload["rows"][1]
    assert any(c is pd.NA for c in null_row), "nullable INT/BOOL NULL must be pd.NA in the row"
    assert any(c is pd.NaT for c in null_row), "DATE/TIMESTAMP NULL must be pd.NaT in the row"

    # … and SafeJSONProvider must turn the WHOLE payload into valid JSON without raising
    # (a raise here is exactly the HTTP 500 in prod), with every NA cell as JSON null.
    app = app_mod.create_app()
    reparsed = json.loads(app.json.dumps(payload))  # must NOT raise on pd.NA / pd.NaT
    out_null = reparsed["rows"][1]
    assert all(v is None for v in out_null), f"every NULL cell → JSON null, got {out_null!r}"
    # the non-null row round-trips intact (no collateral damage)
    assert reparsed["rows"][0][0] == 2024 and reparsed["rows"][0][1] is True
    assert reparsed["rows"][0][2] == "a"


# ── Absence of a measure ≠ zero (v1.49.0) ────────────────────────────────────
#
# Measured in production 2026-09-06: the deflated/converted columns do not cover the whole
# window of the banco, and the serializer mapped NULL → 0.0 in both cases.
#
#   banco      janela    IPCA   IGP-DI   IGP-M   USD    EUR
#   PAM/PPM    1974–     1980   1980     1989    1994   1999
#   PEVS       1986–     1986   1986     1989    1994   1999


def test_measure_preserva_ausencia_enquanto_num_zera():
    """_measure e _num divergem DE PROPÓSITO: contagem zera, medida não."""
    import numpy as np

    from embrapa_dashboard.webapi import serializers as ser

    assert ser._num(None) == 0.0 and ser._num(np.nan) == 0.0  # count: 0 rows is 0
    assert ser._measure(None) is None  # measure: absent is absent
    assert ser._measure(np.nan) is None
    assert ser._measure(0) == 0.0  # um zero MEDIDO continua zero
    assert ser._measure_scaled(None, 1e6) is None
    assert ser._measure_scaled(2e6, 1e6) == 2.0


def test_measure_recusa_lixo_sem_estourar():
    """A non-numeric value becomes absence, not an exception: the same contract as _num.

    The mart should never serve text in a value column, but the serializer runs over what
    BigQuery returns; an unexpected type has to degrade to '—' and not bring down the whole
    snapshot.
    """
    from embrapa_dashboard.webapi import serializers as ser

    assert ser._measure("nao é número") is None
    assert ser._measure(object()) is None
    assert ser._measure_scaled("nao é número", 1e6) is None


def test_series_de_valor_emitem_null_no_ano_sem_deflator():
    """productTS/overviewTS return `null`, not 0, in the year the index does not reach.

    The years and values are those of PAM in production (abacaxi, val_real_ipca_brl):
    1974–1979 without IPCA, 1980 at R$ 0,4745 bi (measured in 2026-09 with the December
    index; the year's average, v1.103.0, gives R$ 0,6506 bi on 2026-10-21; what is proved
    here is the absence).
    """
    import numpy as np
    import pandas as pd

    from embrapa_dashboard.webapi import serializers as ser

    df = pd.DataFrame(
        [
            {
                "code": "72",
                "reference_year": 1974,
                "total_value": np.nan,
                "q_mass": 3.29e5,
                "q_vol": np.nan,
                "q_count": np.nan,
                "family": "massa",
            },
            {
                "code": "72",
                "reference_year": 1980,
                "total_value": 4.745e8,
                "q_mass": 3.77e5,
                "q_vol": np.nan,
                "q_count": np.nan,
                "family": "massa",
            },
        ]
    )
    serie = ser._product_ts(df)["72"]
    assert serie[0]["v"] is None, "1974 não tem valor em IPCA — não pode virar zero"
    assert serie[1]["v"] == 474.5  # R$ mi
    # The quantity of the SAME year exists and keeps existing: the gap is only in the value.
    assert serie[0]["q"] == 329.0

    ov = ser._overview_ts(
        pd.DataFrame(
            [
                {
                    "reference_year": 1974,
                    "total_value": np.nan,
                    "q_mass": 3.29e5,
                    "q_vol": 0,
                    "q_count": 0,
                },
                {
                    "reference_year": 1980,
                    "total_value": 4.745e8,
                    "q_mass": 3.77e5,
                    "q_vol": 0,
                    "q_count": 0,
                },
            ]
        )
    )
    assert ov[0]["v"] is None and ov[1]["v"] == pytest.approx(0.4745)


def test_value_era_breaks_so_existe_para_o_nominal_em_reais(monkeypatch):
    """Only nominal BRL has two ends in different currencies; the rest comes back empty.

    The years match the seed historical_currency_factors read from production
    (silver.historical_currency_factors): Cruzeiro Novo 1967, Cruzeiro 1970,
    Cruzado 1986, Cruzado Novo 1989, Cruzeiro 1990, Cruzeiro Real 1993, Real 1994.
    """
    import pandas as pd

    from embrapa_dashboard.serving import gateway
    from embrapa_dashboard.webapi import seam

    eras = pd.DataFrame(
        {
            "unit_of_measure": [
                "Mil Cruzeiros",
                "Mil Cruzeiros Novos",
                "Mil Cruzeiros",
                "Mil Cruzados",
                "Mil Cruzados Novos",
                "Mil Cruzeiros",
                "Mil Cruzeiros Reais",
                "Mil Reais",
            ],
            "year_from": [1942, 1967, 1970, 1986, 1989, 1990, 1993, 1994],
            "year_to": [1966, 1969, 1985, 1988, 1989, 1992, 1993, 2099],
        }
    )
    monkeypatch.setattr(gateway, "fetch_currency_eras", lambda: eras)

    assert seam.value_era_breaks("val_yearfx_brl") == [1967, 1970, 1986, 1989, 1990, 1993, 1994]
    # 1942 is NOT a cut: nothing precedes it.
    assert 1942 not in seam.value_era_breaks("val_yearfx_brl")
    for coluna in ("val_real_ipca_brl", "val_real_igpm_brl", "val_yearfx_usd", "val_yearfx_eur"):
        assert seam.value_era_breaks(coluna) == [], coluna


def test_value_era_breaks_vazio_quando_o_seed_nao_tem_linhas(monkeypatch):
    """An empty (or None) seed silently turns the check off; here that is legitimate degradation.

    Distinct from the BROKEN read just below, which logs a warning: a seed with no rows is a
    possible state of a new project, not a symptom.
    """
    import pandas as pd

    from embrapa_dashboard.serving import gateway
    from embrapa_dashboard.webapi import seam

    monkeypatch.setattr(gateway, "fetch_currency_eras", lambda: pd.DataFrame())
    assert seam.value_era_breaks("val_yearfx_brl") == []
    monkeypatch.setattr(gateway, "fetch_currency_eras", lambda: None)
    assert seam.value_era_breaks("val_yearfx_brl") == []


def test_value_era_breaks_degrada_sem_derrubar_o_snapshot(monkeypatch, caplog):
    """Leitura quebrada desliga a checagem — mas REGISTRA, nunca em silêncio."""
    from embrapa_dashboard.serving import gateway
    from embrapa_dashboard.webapi import seam

    def explode():
        raise RuntimeError("BigQuery indisponível")

    monkeypatch.setattr(gateway, "fetch_currency_eras", explode)
    with caplog.at_level("WARNING"):
        assert seam.value_era_breaks("val_yearfx_brl") == []
    assert any("comparability" in r.message for r in caplog.records)


def test_currency_eras_builder_le_o_seed_sem_parametros():
    """The SQL builder of the eras: no params (the whole table) and ordered by year_from.

    The order matters: `value_era_breaks` drops the FIRST element (the initial era is not a
    break: nothing precedes it), which is only right if the list arrives sorted.
    """
    from embrapa_dashboard.serving import sql as sqlbuild

    consulta, params = sqlbuild.currency_eras("proj.silver.historical_currency_factors")

    assert params == []
    assert "proj.silver.historical_currency_factors" in consulta
    assert "order by year_from" in consulta
    for coluna in ("unit_of_measure", "year_from", "year_to"):
        assert coluna in consulta


@pytest.mark.real_currency_eras
def test_fetch_currency_eras_consulta_o_seed_no_dataset_silver(monkeypatch):
    """O leitor aponta para o dataset SILVER (onde dbt materializa os seeds), não Gold."""
    pytest.importorskip("flask_caching")
    from embrapa_dashboard.serving import gateway

    capturado = {}

    def fake_run_query(consulta, params):
        capturado["sql"] = consulta
        capturado["params"] = params
        return pd.DataFrame([{"unit_of_measure": "Mil Reais", "year_from": 1994, "year_to": 2099}])

    # HERMETIC settings (_env_file=None): without it the test reads the developer's .env —
    # which exists here and not in CI, and it was exactly this asymmetry that made the local
    # machine and CI disagree about the same code on the first attempt.
    from embrapa_dashboard.config import Settings

    monkeypatch.setattr(
        gateway,
        "get_settings",
        lambda: Settings(_env_file=None, gcp_project_id="p", bq_silver_dataset="silver"),
    )
    monkeypatch.setattr(gateway, "run_query", fake_run_query)
    # `fetch_currency_eras` is memoized; we call the function underneath the cache so that the
    # test exercises the BODY, not an entry stored by another test.
    gateway.fetch_currency_eras.uncached()

    assert "p.silver.historical_currency_factors" in capturado["sql"]
    assert capturado["params"] == []


# ── measures: absence vs. zero in the backend (v1.54.0) ──────────────────────


def test_measures_recusam_a_razao_indefinida_em_vez_de_responder_zero():
    """O primitivo que substituiu `x if den else 0` nos seis sítios do seam_cross."""
    from embrapa_dashboard.webapi import measures as m

    assert m.ratio_present(10, 4) == 2.5
    assert m.pct_present(1, 4) == 25.0
    # Zero/absent/negative denominator: the ratio DOES NOT EXIST.
    for den in (0, None, -3, float("nan")):
        assert m.ratio_present(10, den) is None, den
        assert m.pct_present(10, den) is None, den
    # Absent numerator too.
    assert m.ratio_present(None, 4) is None
    # A ZERO numerator with a valid denominator is a MEASURED ratio of zero.
    assert m.ratio_present(0, 4) == 0.0
    assert m.pct_present(0, 4) == 0.0


def test_present_e_scale_present_preservam_a_ausencia():
    """O substituto de `float(x or 0)` (v1.92.3): a ausência chega à razão como None."""
    from embrapa_dashboard.webapi import measures as m

    assert m.present(2.5) == 2.5
    assert m.present("3") == 3.0
    for ausente in (None, float("nan"), float("inf"), "x"):
        assert m.present(ausente) is None, ausente
        assert m.scale_present(ausente, 1e9) is None, ausente
    assert m.present(0) == 0.0  # um zero MEDIDO continua zero
    assert m.scale_present(2e9, 1e9) == 2.0
    assert m.scale_present(0, 1e9) == 0.0


def test_mean_present_ignora_os_ausentes_em_vez_de_conta_los_como_zero():
    from embrapa_dashboard.webapi import measures as m

    assert m.mean_present([2, None, 4]) == 3.0  # the None does not enter the denominator
    assert m.mean_present([]) is None
    assert m.mean_present([None, None]) is None
    assert m.mean_present([0, 0]) == 0.0  # MEASURED zeros still average zero


def test_coeficiente_de_exportacao_de_uf_sem_producao_e_ausente_nao_zero():
    """The case that motivated the change, and that was semantically INVERTED.

    A UF that exports without producing (undeclared origin, bonded warehouse) entered the
    list with `production=0` and came out with `coefPct=0`, the SAME value as one that
    exports nothing. Measured in production 2026-09-07: `ND` exported US$ 116,5 mi with zero
    production.
    """
    from embrapa_dashboard.webapi import seam_cross

    # The country's production comes from the components (v1.108.41): each code of the
    # agrupamento in one table, with the quantity of each (UF, year). The two halves: native
    # extraction (PEVS) and crop (PAM).
    pa = {"PA": ("Pará", "N")}
    componentes = [
        seam_cross._Componente("pevs", "289", {"PA": {2020: 90.0}}, pa),
        seam_cross._Componente("pam", "5457", {"PA": {2020: 10.0}}, pa),
    ]
    linhas = seam_cross._export_coef_national(
        [
            {
                "uf": "PA",
                "production": 100.0,
                "productionExtractive": 90.0,
                "productionCrop": 10.0,
                "exportV": 25.0,
                "coefPct": 25.0,
                "missing": [],
            },
            # ND is not a UF: the survey does not measure it, so its production is absent.
            {
                "uf": "ND",
                "production": None,
                "productionExtractive": None,
                "productionCrop": None,
                "exportV": 116.5,
                "coefPct": None,
                "missing": [],
            },
        ],
        componentes,
        2020,
        2020,
    )
    # The national sums the two ends and only then divides — there the coefficient exists.
    assert linhas["production"] == 100.0
    assert linhas["exportV"] == 141.5
    assert linhas["coefPct"] == pytest.approx(141.5)
    # The INVARIANT of the two halves: the composition must close with the total, otherwise the
    # screen would show a stacked bar that does not add up to the number beside it.
    assert linhas["productionExtractive"] == 90.0
    assert linhas["productionCrop"] == 10.0
    assert linhas["productionExtractive"] + linhas["productionCrop"] == linhas["production"]
    # And so does the composition by table (v1.108.53): here each survey has one table.
    assert linhas["productionByTable"] == {"289": 90.0, "5457": 10.0}
    assert sum(linhas["productionByTable"].values()) == linhas["production"]
    assert linhas["ufs"] == 1

    # And with no production at all, the national refuses too.
    vazio = seam_cross._export_coef_national(
        [
            {
                "uf": "ND",
                "production": None,
                "productionExtractive": None,
                "productionCrop": None,
                "exportV": 116.5,
                "coefPct": None,
                "missing": [],
            }
        ],
        [],
        2020,
        2020,
    )
    assert vazio["coefPct"] is None


def test_quality_carrega_a_cobertura_em_VALOR_ao_lado_da_de_linhas():
    """The number that keeps the card from frightening for no reason.

    Measured in production 2026-09-07: PEVS has 81,6% of its ROWS unexamined and 0,7% of its
    VALUE. The rows the detector skips are numerous and economically irrelevant: empty cells
    of the IBGE cube (SIDRA publishes a `-` row for every município × produto × year with no
    production) and shipments below the US$ 100 mil floor in trade. Showing only the share
    of rows tells the researcher that two thirds of the data were not examined: true about
    the ROWS, false about the SUBJECT.
    """
    df = pd.DataFrame(
        [
            {"data_quality_flag": "OK", "n_rows": 246412, "share": 0.182, "value_share": 0.993},
            {
                "data_quality_flag": "UNSCORED",
                "n_rows": 1103462,
                "share": 0.816,
                "value_share": 0.007,
            },
        ]
    )
    out = s._quality(df)
    assert [r["id"] for r in out] == ["OK", "UNSCORED"]
    assert out[0]["share"] == pytest.approx(0.182) and out[0]["valueShare"] == pytest.approx(0.993)
    assert out[1]["share"] == pytest.approx(0.816) and out[1]["valueShare"] == pytest.approx(0.007)
    # The two fractions measure different things and must not be confused.
    assert out[1]["share"] > out[1]["valueShare"] * 100
