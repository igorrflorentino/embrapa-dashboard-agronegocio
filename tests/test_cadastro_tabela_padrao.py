"""The Cadastro screen sends back the table the reader filled in, and the writer accepts it.

Since v1.47.1 the catalog reader (``gateway.fetch_produto_catalog``) fills in the DEFAULT
table of a single-table banco (``sqlbuild.tabela_com_padrao``: COMEX ``ncm``, COMTRADE ``hs``,
PAM ``5457``), and the screen (``ViewCadastroProdutos.jsx``) sends the whole row back on every
save. Until v1.108.54 the writer refused any table on those bancos, so every screen edit of a
COMEX, COMTRADE or PAM produto failed with a 400. Found on 2026-12-12, unhiding COMEX 44029000
in production: "tabela só se aplica aos bancos ['pevs', 'ppm'] (recebido para 'comex')."

Pinned here:

- the reader and the writer read the default from ONE map
  (``sqlbuild.tabela_padrao_por_banco``), and that map covers exactly the single-table bancos;
- the round trip through the real routes: the row as ``GET /api/catalog/entries`` delivers
  it, posted back the way the screen posts it, is saved, and the table is stored as NULL.
  NULL, not the default: the log's key is ``ifnull(tabela, '-')``, so storing ``'ncm'`` would
  open a second identity for the produto and leave the stored row current under ``'-'`` (an
  unhide that answers 200 and changes nothing).
"""

from __future__ import annotations

from unittest import mock

import pytest

from embrapa_dashboard.serving import iap
from tests.test_serving import _isolated_settings
from tests.test_webapi_routes import _client

_HEADERS = {iap.IAP_EMAIL_HEADER: "accounts.google.com:alice@embrapa.br"}

# A real code of each single-table banco (COMEX 44029000 is the one that surfaced the defect).
_CODIGO = {"comex": "44029000", "comtrade": "440290", "pam": "40124"}


def _settings():
    return _isolated_settings(gcp_project_id="test-project")


def _default_of(cfg, banco: str) -> str:
    """The default table of a single-table banco, written out from ``Settings`` on purpose.

    Not read from the shared map: the round trip must reach the writer even on a tree where
    the map does not exist, so that the counter-proof fails on the 400 itself."""
    return {
        "pam": cfg.pam_table_id,
        "comex": cfg.comex_table_id,
        "comtrade": cfg.comtrade_table_id,
    }[banco]


def _insert_params(bq: mock.Mock) -> dict:
    """The parameters of the ONE insert the writer sent (reads and DDL are skipped)."""
    inserts = [
        c for c in bq.query.call_args_list if str(c.args[0]).lstrip().lower().startswith("insert")
    ]
    assert len(inserts) == 1, f"expected one insert, got {len(inserts)}"
    job_config = inserts[0].kwargs["job_config"]
    return {p.name: p.value for p in job_config.query_parameters}


# ── one map for the reader and the writer ────────────────────────────────────


def test_the_reader_sql_is_built_from_the_shared_map():
    """The reader's SQL is the map, pair by pair, and it did not change with the extraction.

    The literal comes FIRST on purpose: it is the SQL v1.108.54 sent to BigQuery, and on a
    tree without the shared map this assertion still runs (and passes) before the next one
    fails, which is what proves the output did not change."""
    from embrapa_dashboard.serving import sql as sqlbuild

    cfg = _settings()
    sql = sqlbuild.tabela_com_padrao(cfg)
    assert sql == (
        "coalesce(tabela, case banco when 'pam' then '5457' when 'ibge_pam' then '5457' "
        "when 'comex' then 'ncm' when 'mdic_comex' then 'ncm' "
        "when 'comtrade' then 'hs' when 'un_comtrade' then 'hs' end)"
    )
    pares = " ".join(
        f"when '{b}' then '{t}'" for b, t in sqlbuild.tabela_padrao_por_banco(cfg).items()
    )
    assert sql == f"coalesce(tabela, case banco {pares} end)"


def test_the_map_covers_exactly_the_single_table_bancos():
    """Every banco is either multi-table (no default: guessing a half would invent data) or
    single-table (a default under both spellings). A sixth banco registered without its
    default fails here, before the screen could send back a table the writer refuses."""
    from embrapa_dashboard.serving import curation
    from embrapa_dashboard.serving import sql as sqlbuild

    mapa = sqlbuild.tabela_padrao_por_banco(_settings())
    for curto, longo in sqlbuild.BANCO_TO_SOURCE.items():
        if curto in curation._BANCOS_MULTI_TABELA:
            assert curto not in mapa and longo not in mapa, curto
        else:
            assert mapa.get(curto) and mapa.get(curto) == mapa.get(longo), curto
    assert set(mapa) == {
        b
        for curto, longo in sqlbuild.BANCO_TO_SOURCE.items()
        if curto not in curation._BANCOS_MULTI_TABELA
        for b in (curto, longo)
    }


# ── the writer ───────────────────────────────────────────────────────────────


@pytest.mark.parametrize("banco", sorted(_CODIGO))
def test_the_writer_stores_the_default_table_as_null(monkeypatch, banco):
    pytest.importorskip("flask_caching")
    from embrapa_dashboard.serving import curation

    monkeypatch.setattr(curation, "ensure_dataset", lambda *a, **k: None)
    monkeypatch.setattr(curation, "_is_active_entry", lambda *a, **k: True)  # UPDATE
    monkeypatch.setattr(curation, "_check_code_status", lambda *a, **k: None)
    bq = mock.Mock()
    bq.query.return_value.result.return_value = []
    cfg = _settings()
    row = curation.record_produto_catalog(
        _CODIGO[banco],
        banco,
        _HEADERS,
        agrupamento="Carvão vegetal",
        ingestao="ativa",
        visibilidade="visivel",
        tabela=_default_of(cfg, banco),
        settings=cfg,
        client=bq,
        invalidate_cache=False,
    )
    params = _insert_params(bq)
    assert params["tabela"] is None
    assert params["visibilidade"] == "visivel"
    assert row["tabela"] is None


@pytest.mark.parametrize(
    ("banco", "tabela"),
    [
        ("comex", "289"),  # a PEVS half
        ("comex", "hs"),  # COMTRADE's default, not COMEX's
        ("comtrade", "ncm"),
        ("pam", "3939"),  # a PPM table
    ],
)
def test_a_table_that_is_not_the_bancos_own_default_is_still_refused(banco, tabela):
    """Only the banco's OWN default becomes NULL. Anything else is a wrong value and keeps
    the 400, refused before any BigQuery call (no client or settings are resolved)."""
    from embrapa_dashboard.serving import curation

    with pytest.raises(ValueError, match="só se aplica"):
        curation.record_produto_catalog(
            _CODIGO[banco],
            banco,
            {},
            agrupamento="Carvão vegetal",
            tabela=tabela,
            settings=_settings(),
        )


def test_the_multi_table_bancos_keep_their_table(monkeypatch):
    """The normalization touches no multi-table banco: a PEVS half is stored as sent."""
    pytest.importorskip("flask_caching")
    from embrapa_dashboard.serving import curation

    monkeypatch.setattr(curation, "ensure_dataset", lambda *a, **k: None)
    monkeypatch.setattr(curation, "_is_active_entry", lambda *a, **k: True)
    monkeypatch.setattr(curation, "_check_code_status", lambda *a, **k: None)
    bq = mock.Mock()
    bq.query.return_value.result.return_value = []
    curation.record_produto_catalog(
        "6531",
        "pevs",
        _HEADERS,
        agrupamento="Carvão vegetal",
        ingestao="ativa",
        visibilidade="visivel",
        tabela="291",
        settings=_settings(),
        client=bq,
        invalidate_cache=False,
    )
    assert _insert_params(bq)["tabela"] == "291"


# ── the round trip through the real routes ───────────────────────────────────


def _wire(monkeypatch, banco: str, codigo: str, ciclo: str | None, visibilidade: str | None):
    """A test client whose catalog read returns one row exactly as the SQL reader shapes it
    (the default table filled in), with the real seam and writer behind ``/api/catalog/*``
    and a mocked BigQuery client. Returns ``(client, bq)``."""
    pd = pytest.importorskip("pandas")
    from google.api_core.exceptions import NotFound

    from embrapa_dashboard.serving import curation, gateway
    from embrapa_dashboard.webapi import routes, seam

    client = _client(monkeypatch, dev_author="researcher@embrapa.br")
    cfg = routes.get_settings()  # the Settings stub _client installed
    monkeypatch.setattr(curation, "get_settings", lambda: cfg)
    monkeypatch.setattr(seam, "catalog_editor_emails", lambda resource=None: set())  # open

    linha = {
        "codigo_produto": codigo,
        "banco": banco,
        "agrupamento": "Carvão vegetal",
        "descricao_produto": None,
        "ciclo_de_vida": ciclo,
        "ingestao": None if ciclo else "ativa",
        "visibilidade": visibilidade,
        "agrupamento_id": "carvao_vegetal",
        # `coalesce(tabela, case banco … end)` over a NULL stored table.
        "tabela": _default_of(cfg, banco),
    }
    monkeypatch.setattr(gateway, "fetch_produto_catalog", lambda banco=None: pd.DataFrame([linha]))

    def _sem_gold(src):
        raise NotFound("no Gold in tests")

    monkeypatch.setattr(gateway, "fetch_source_products_gold", _sem_gold)

    bq = mock.Mock()
    bq.query.return_value.result.return_value = []
    monkeypatch.setattr(curation, "_bq_client", lambda cfg: bq)
    monkeypatch.setattr(curation, "ensure_dataset", lambda *a, **k: None)
    monkeypatch.setattr(curation, "_is_active_entry", lambda *a, **k: True)  # UPDATE
    monkeypatch.setattr(curation, "_check_code_status", lambda *a, **k: None)
    monkeypatch.setattr(curation, "_registered_group_ids", lambda *a, **k: {"carvao_vegetal"})
    return client, bq


@pytest.mark.parametrize(
    ("banco", "codigo", "ciclo", "visibilidade"),
    [
        ("comex", "44029000", None, "oculto"),
        # 10061091 in production: hidden by the retired prose, never by the coded column.
        ("comex", "10061091", "Fazer Ingestão mas deixar indisponível", None),
        ("comtrade", "440290", None, "oculto"),
        ("pam", "40124", None, "oculto"),
    ],
)
def test_unhiding_from_the_screen_saves(monkeypatch, banco, codigo, ciclo, visibilidade):
    """The row as the screen reads it, posted back as ``saveEntry`` posts it
    (``{...e, visibilidade, change_id}``), is saved with the table stored as NULL."""
    client, bq = _wire(monkeypatch, banco, codigo, ciclo, visibilidade)

    resp = client.get("/api/catalog/entries")
    assert resp.status_code == 200
    (e,) = resp.get_json()["entries"]
    assert e["tabela"] == _default_of(_settings(), banco)  # what the screen holds
    assert e["visibilidade"] == "oculto"

    resp = client.post(
        "/api/catalog/entry",
        json={**e, "visibilidade": "visivel", "change_id": f"rt-{banco}-{codigo}"},
    )
    assert resp.status_code == 200, resp.get_json()
    params = _insert_params(bq)
    assert params["codigo_produto"] == codigo and params["banco"] == banco
    assert params["tabela"] is None
    assert params["visibilidade"] == "visivel"


@pytest.mark.parametrize("banco", sorted(_CODIGO))
def test_every_row_action_of_the_screen_saves(monkeypatch, banco):
    """Exibição is one of five row actions on the same ``saveEntry``. The other four (the
    ingestion axis, the agrupamento, the note, and the bulk action of an agrupamento, which
    posts ``{...w, change_id}`` per row) send the same table back."""
    client, bq = _wire(monkeypatch, banco, _CODIGO[banco], None, "visivel")
    (e,) = client.get("/api/catalog/entries").get_json()["entries"]
    for i, mudanca in enumerate(
        (
            {"ingestao": "pausada"},
            {"agrupamento": "Carvão vegetal", "agrupamento_id": "carvao_vegetal"},
            {"descricao_produto": "anotação de teste"},
            {"visibilidade": "oculto"},
        )
    ):
        bq.query.reset_mock()
        resp = client.post(
            "/api/catalog/entry", json={**e, **mudanca, "change_id": f"acao-{banco}-{i}"}
        )
        assert resp.status_code == 200, (mudanca, resp.get_json())
        assert _insert_params(bq)["tabela"] is None


@pytest.mark.parametrize("banco", sorted(_CODIGO))
def test_removing_from_the_screen_was_never_affected(monkeypatch, banco):
    """The remove route takes no table (the writer reads the stored one), so the table the
    screen sends along was always ignored there. Pinned so it stays that way."""
    client, bq = _wire(monkeypatch, banco, _CODIGO[banco], None, "visivel")
    (e,) = client.get("/api/catalog/entries").get_json()["entries"]
    resp = client.post(
        "/api/catalog/entry/remove",
        json={
            "codigo_produto": e["codigo_produto"],
            "banco": e["banco"],
            "tabela": e["tabela"],
            "change_id": f"rm-{banco}",
        },
    )
    assert resp.status_code == 200, resp.get_json()
    params = _insert_params(bq)
    assert params["tabela"] is None and params["active"] is False
