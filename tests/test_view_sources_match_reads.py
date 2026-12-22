"""A perspective's declared ``sources`` must be exactly the bancos its server reads.

``sources`` (``frontend/src/ui/views.js``, mirrored in ``registries.View.sources``) is not
documentation. The SPA switches a perspective off when a declared banco has no data
(``window.crossViewApplies``), and prints the list in the sidebar, in the hero's "Fontes"
and in the citation's "(fontes: …)". A banco the server reads and the list omits is missing
from the citation; a banco the list names and the server never reads can switch a working
perspective off.

Both happened. ``export_coefficient`` has divided by PEVS + PAM since v1.58.0, and the gate
price of ``price_spread`` has summed both surveys since v1.60.0, while views.js went on
declaring PEVS alone (v1.58.0 updated registries.py for the coefficient, and nothing reads
that copy). ``value_added`` reads COMEX alone and declared COMTRADE too. Fixed in v1.108.77.

``test_view_registry_parity.py`` proves the two lists agree. It cannot prove they are TRUE:
``price_spread`` was wrong on both sides at once. This sweep is the behavioural half. It runs
each entry the way its route does, with every reader answering an empty frame, over an
agrupamento with codes in all five bancos (so no side is skipped for lack of codes), records
the SQL sent and maps each table back to its banco by the ``gold_<source>_…`` /
``serving_<source>_…`` naming the registry's Gold tables define.
"""

from __future__ import annotations

import re

import flask
import pandas as pd
import pytest

from embrapa_dashboard.config import Settings
from embrapa_dashboard.serving import gateway
from embrapa_dashboard.serving.cache import cache
from embrapa_dashboard.webapi import (
    registries,
    seam,
    seam_attribute_engineering,
    seam_base,
    seam_cross,
)

# view id → the entry its route calls (routes.py, /api/cross/…), called as the route does.
# A server-backed perspective missing here fails `test_every_server_backed_view_is_swept`.
ENTRIES = {
    "cross_export_coef": lambda ag, ufs: seam.export_coefficient(ag, ufs),
    "cross_market_share": lambda ag, ufs: seam.market_share(ag),
    "cross_price_spread": lambda ag, ufs: seam.price_spread(ag, ufs),
    "cross_mirror": lambda ag, ufs: seam.trade_mirror(ag),
    "curated_value_added": lambda ag, ufs: seam.value_added(ag, ufs),
    "curated_market_nature": lambda ag, ufs: seam.market_nature(ag),
}

# A declared list KNOWN to be wrong: {view: (the bancos its server reads, why it stays)}.
# `test_known_wrong_lists_are_still_wrong` fails once the list is fixed, so an entry cannot
# outlive its reason.
KNOWN_WRONG = {
    "curated_market_nature": (
        {"un_comtrade"},
        "FROZEN: commented out in views.js, its sidebar entry gone (PRs #168/#169). Fix the "
        "list in both registries when it is revived.",
    ),
}

# Tables an entry reads that belong to no banco: the catalog and the visibility gate.
NOT_A_BANCO = {"gold_produto_agrupamento", "dim_produto_visibility"}

# National, then a UF recorte: the declaration is per perspective, so it must hold for both.
SCOPES = ((), ("PA",))

_ALL_SOURCES = {
    "completo": {
        "name": "Completo",
        "family": "massa",
        "pevs": ["3433", "3455"],
        "pam": ["40124"],
        "ppm": ["2670"],
        "comex": ["12010010"],
        "comtrade": ["120100"],
        seam_base._TABELAS: {
            "pevs": {"3433": ["289"], "3455": ["291"]},
            "pam": {"40124": ["5457"]},
            "ppm": {"2670": ["74"]},
            "comex": {"12010010": ["ncm"]},
            "comtrade": {"120100": ["hs"]},
        },
    }
}

_TABLE = re.compile(r"`[^`.]+\.[^`.]+\.([^`]+)`")


def _banco_of(table: str) -> str | None:
    """The banco whose source token names ``table`` (``gold_pevs_production`` → PEVS)."""
    for banco in registries.BANCOS:
        token = banco.table.split("_")[1]
        if re.match(rf"(gold|serving)_{token}_", table):
            return banco.id
    return None


@pytest.fixture
def reads(monkeypatch):
    """Run an entry against faked readers; return the bancos named by the SQL it sent."""
    cfg = Settings(_env_file=None, gcp_project_id="p")
    for mod in (gateway, seam_base, seam_cross):
        monkeypatch.setattr(mod, "get_settings", lambda: cfg)
    monkeypatch.setattr(seam_base, "produto_catalog", lambda: _ALL_SOURCES)

    # The family gate is part of what the two IBGE × COMEX entries read (the Gold tables of
    # both surveys), so its read runs for real and only its verdict is forced to "mass":
    # without it they refuse before reading the marts. The other sweeps stub
    # `_is_mass_basis` whole, and with it the gate's reads.
    def mass_basis(_cid):
        seam_cross._production_family_by_agrupamento()  # sends the gate's SQL
        return True

    monkeypatch.setattr(seam_cross, "_is_mass_basis", mass_basis)
    # Valor agregado reads only CLASSIFIED codes: classify the agrupamento's COMEX code.
    level = seam_attribute_engineering.CUR_LEVELS[0]
    monkeypatch.setattr(
        gateway,
        "fetch_current_code_industrialization",
        lambda: pd.DataFrame(
            [
                {
                    "source": "mdic_comex",
                    "tabela": "ncm",
                    "code": "12010010",
                    "industrialization_level": level,
                }
            ]
        ),
    )
    sql: list[str] = []

    def run_query(query, _params, **_k):
        sql.append(query)
        return pd.DataFrame()

    monkeypatch.setattr(gateway, "run_query", run_query)
    app = flask.Flask(__name__)
    # NullCache: every call reads again, so one test's reads never hide behind another's.
    cache.init_app(app, config={"CACHE_TYPE": "NullCache", "CACHE_NO_NULL_WARNING": True})

    def _run(view_id: str, ufs: tuple) -> set[str]:
        sql.clear()
        with app.app_context():
            ENTRIES[view_id]("completo", ufs)
        tables = {t for q in sql for t in _TABLE.findall(q)}
        assert tables, f"{view_id}: the entry sent no SQL, so this sweep proves nothing"
        unknown = {t for t in tables if _banco_of(t) is None} - NOT_A_BANCO
        assert not unknown, f"{view_id}: classify {sorted(unknown)} (a banco's, or NOT_A_BANCO)"
        return {b for t in tables if (b := _banco_of(t))}

    return _run


def test_every_server_backed_view_is_swept():
    """Every perspective with a server entry and a declared list is here, and nothing else."""
    backed = {
        v.id
        for v in registries.VIEW_BY_ID.values()
        if v.cross_banco and v.sources and not v.data_blocked
    }
    assert backed == set(ENTRIES)


@pytest.mark.parametrize("view_id", sorted(set(ENTRIES) - set(KNOWN_WRONG)))
def test_declared_sources_are_what_the_server_reads(view_id, reads):
    declared = registries.VIEW_BY_ID[view_id].sources
    for ufs in SCOPES:
        assert reads(view_id, ufs) == set(declared), (
            f"{view_id} (UF {ufs or 'Brasil'}): the server reads other bancos than it declares "
            f"({declared}); the citation and crossViewApplies follow the declaration"
        )


@pytest.mark.parametrize("view_id", sorted(KNOWN_WRONG))
def test_known_wrong_lists_are_still_wrong(view_id, reads):
    read, why = KNOWN_WRONG[view_id]
    declared = set(registries.VIEW_BY_ID[view_id].sources)
    assert reads(view_id, ()) == read, f"{view_id}: the reads changed; re-check {why!r}"
    assert declared != read, f"{view_id}: its list is right now; drop it from KNOWN_WRONG"
