"""The idempotency read-back: the query that makes a RETRIED write echo instead of duplicate.

Every writer in `serving/` accepts an optional ``change_id``. When the same one arrives
twice — a client retry, a flaky network — the writer must return the row it ALREADY stored,
not insert a second one. The function that fetches that row is the whole mechanism.

The 2026-08-30 audit found those functions executing in **zero** tests: every test that
reaches them replaces them with a `monkeypatch` stub, which is the right call for the tests
*about the dedup flow* but leaves the bodies — the SQL — unexercised. A wrong column name
in one of them would pass the entire suite and fail in production, on the retry path, which
is exactly where nobody is watching.

These tests drive the real bodies against a fake BigQuery client. The anchor is external to
the code under test: what the function RETURNS, and the query it actually emitted — never
its source text.
"""

from __future__ import annotations

from unittest import mock

import pytest


class _LinhaEspia:
    """A result row that RECORDS which columns the code read from it.

    Without this the test cannot see the defect it exists to catch: a fake row with the right
    keys answers fine even if the SELECT asks for another column name, and a
    `select industrializacao_level` (typo) passes green. By recording the reads, they can be
    checked against the SELECT's column list that the function itself emitted — the real
    coupling between the query and the mapping right below it."""

    def __init__(self, valores: dict):
        self._valores = valores
        self.lidas: set[str] = set()

    def __getitem__(self, chave):
        self.lidas.add(chave)
        return self._valores[chave]


def _bq(rows):
    """A fake BigQuery client whose `.query(...).result()` yields ``rows``."""
    client = mock.MagicMock()
    client.query.return_value.result.return_value = rows
    return client


def _colunas_do_select(sql: str) -> set[str]:
    """The column names between `select` and `from`."""
    corpo = sql.lower().split("select", 1)[1].split("from", 1)[0]
    return {c.strip() for c in corpo.split(",") if c.strip()}


def _sql_emitido(client) -> str:
    return client.query.call_args.args[0]


def _params_emitidos(client):
    cfg = client.query.call_args.kwargs["job_config"]
    return {p.name: p.value for p in cfg.query_parameters}


# (module, function, guarded row, what the function must return from it)
def _casos():
    from embrapa_dashboard.serving import agrupamentos, attribute_engineering, curation

    return [
        pytest.param(
            curation._row_for_change_id,
            {
                "codigo_produto": "4403",
                "banco": "comex",
                "agrupamento": "Madeira",
                "descricao_produto": None,
                "ciclo_de_vida": None,
                "agrupamento_id": "madeira",
                "active": True,
                "edited_by": "a@b.c",
                "tabela": None,
                "ingestao": "ativa",
                "visibilidade": "visivel",
            },
            {"codigo_produto": "4403", "banco": "comex"},
            id="curation",
        ),
        pytest.param(
            agrupamentos._group_row_for_change_id,
            {"group_id": "madeira", "group_name": "Madeira", "active": True, "edited_by": "a@b.c"},
            {"group_id": "madeira", "group_name": "Madeira"},
            id="agrupamentos",
        ),
        # A half of a two-table banco: the replay guard compares the TABLE, so the echo must
        # carry the stored one (v1.108.78; without it every PEVS/PPM retry was a 409).
        pytest.param(
            attribute_engineering._code_row_for_change_id,
            {
                "source": "ibge_pevs",
                "code": "4403",
                "tabela": "291",
                "industrialization_level": "bruto",
                "note": None,
                "edited_by": "a@b.c",
            },
            {
                "source": "ibge_pevs",
                "code": "4403",
                "tabela": "291",
                "industrialization_level": "bruto",
            },
            id="attr_code",
        ),
        pytest.param(
            attribute_engineering._flow_market_row_for_change_id,
            {"customs_code": "C00", "flow_code": "X", "market": "externo", "edited_by": "a@b.c"},
            {"customs_code": "C00", "flow_code": "X", "market": "externo"},
            id="attr_flow_market",
        ),
    ]


@pytest.mark.parametrize("fn, guardada, esperado", _casos())
def test_echoes_the_stored_row_marked_deduped(fn, guardada, esperado) -> None:
    """Found the row → returns the STORED values, flagged as dedup.

    "Flagged" matters: without `deduped=True` the caller cannot tell a new write from a
    replay, and the HTTP response would lie about having written."""
    linha = _LinhaEspia(guardada)
    client = _bq([linha])
    row = fn(client, "proj.ds.tbl", "chg-1")
    assert row is not None
    for chave, valor in esperado.items():
        assert row[chave] == valor, f"{chave} não veio da linha guardada"
    assert row["change_id"] == "chg-1"
    assert row["deduped"] is True

    # And the coupling that gives sense to the rest: every column the code READ from the row must
    # be in the SELECT it emitted itself. This is what catches a wrong column name — the
    # defect that would only show up in production, on the retry path, where nobody is looking.
    selecionadas = _colunas_do_select(_sql_emitido(client))
    faltando = linha.lidas - selecionadas
    assert not faltando, (
        f"lê {sorted(faltando)} da linha, mas o SELECT não pede: {sorted(selecionadas)}"
    )


@pytest.mark.parametrize("fn, guardada, esperado", _casos())
def test_returns_none_when_the_stored_row_is_gone(fn, guardada, esperado) -> None:
    """No row → None, and not a KeyError on a `rows[0]` that does not exist.

    This is the branch that no test covered in the four functions. It is not hypothetical: the
    callers handle the None (`if stored is not None: return stored`, with a fallback right
    below), which only makes sense because it can happen."""
    assert fn(_bq([]), "proj.ds.tbl", "chg-1") is None


@pytest.mark.parametrize("fn, guardada, esperado", _casos())
def test_reads_the_latest_row_for_that_change_id_by_parameter(fn, guardada, esperado) -> None:
    """The shape of the query, which is what makes the echo right:

    * the ``change_id`` travels as a PARAMETER, not interpolated — it is client input;
    * the table queried is the one the caller passed, not one fixed in the module;
    * ``order by edited_at desc limit 1`` — the log is append-only, so "the row of that
      change_id" is the LAST one; without the ordering the echo could return an earlier
      version of the same row.
    """
    client = _bq([guardada])
    fn(client, "proj.ds.minha_tabela", "chg-xyz")
    sql = " ".join(_sql_emitido(client).lower().split())
    assert "@change_id" in sql, "o change_id foi interpolado no SQL em vez de parametrizado"
    assert "chg-xyz" not in sql
    assert _params_emitidos(client) == {"change_id": "chg-xyz"}
    assert "proj.ds.minha_tabela" in sql, "consultou uma tabela diferente da pedida"
    assert "order by edited_at desc" in sql, "sem ordenação, o eco pode devolver uma versão velha"
    assert "limit 1" in sql
