"""A identidade de um produto é BANCO + TABELA + CÓDIGO, e em um lugar só.

PEVS e PPM unem duas tabelas SIDRA sob um token de banco só, então `banco + código` não
distingue as metades: seriam um agrupamento, uma visibilidade e um nível cobrindo as duas,
e a ingestão dirigida pelo catálogo perderia a metade não marcada em silêncio.

Eram **16** `partition by` espalhados por 5 módulos Python e mais 3 modelos dbt. Uma chave
que muda em 15 lugares e fica no 16º é a forma exata do defeito que este projeto já teve
três vezes em um único dia (o eixo `origem`, o `niveis`, a regra do `tabela`), e em
todas a suíte ficou verde. Por isso a chave vive em constantes/macro e estes testes varrem
os CALL SITES — não a função.
"""

from __future__ import annotations

import inspect
import re
from pathlib import Path

import pytest

from embrapa_dashboard.serving import sql as sqlbuild

_RAIZ = Path(__file__).resolve().parents[1]
_PY = [
    "src/embrapa_dashboard/serving/curation.py",
    "src/embrapa_dashboard/serving/gateway.py",
    "src/embrapa_dashboard/serving/agrupamentos.py",
    "src/embrapa_dashboard/ibge/catalog_resolver.py",
    "src/embrapa_dashboard/doctor.py",
]
_DBT = [
    "dbt/models/core/dim_produto_catalog.sql",
    "dbt/models/core/dim_produto_visibility.sql",
    "dbt/models/core/dim_code_industrialization_scd2.sql",
]
# The OLD keys, which ignored the table. None may survive outside sql.py.
_ANTIGAS = (
    r"partition by codigo_produto, banco\b(?!,)",
    r"partition by source, code\b(?!,)",
    r"partition by element_kind, banco, code\b(?!,)",
)


@pytest.mark.parametrize("arquivo", _PY + _DBT)
def test_nenhum_call_site_usa_a_chave_antiga(arquivo: str) -> None:
    texto = (_RAIZ / arquivo).read_text(encoding="utf-8")
    for padrao in _ANTIGAS:
        assert not re.search(padrao, texto), f"{arquivo}: chave antiga (sem a tabela) sobreviveu"


@pytest.mark.parametrize("arquivo", _PY)
def test_call_sites_python_derivam_da_constante(arquivo: str) -> None:
    """Cada `partition by` sobre um log de curadoria tem de vir de `sql.CHAVE_*`."""
    texto = (_RAIZ / arquivo).read_text(encoding="utf-8")
    partitions = re.findall(r"partition by ([^\n]*)", texto)
    # Only the PRODUTO logs. The agrupamentos log partitions by `group_id`: a group is not
    # a product and has no SIDRA table — demanding the key there would demand a column that
    # does not exist. Excluding by name (not by file) keeps the sweep honest if a
    # new log shows up in the same module.
    dos_logs = [
        p for p in partitions if ("edited_at" in p or "change_id" in p) and "group_id" not in p
    ]
    assert dos_logs, f"{arquivo}: o varredor não achou nenhum partition by de log de produto"
    for p in dos_logs:
        assert "sqlbuild.CHAVE_" in p, f"{arquivo}: chave redigitada em vez de derivada — {p!r}"


@pytest.mark.parametrize("arquivo", _DBT)
def test_call_sites_dbt_derivam_do_macro(arquivo: str) -> None:
    texto = (_RAIZ / arquivo).read_text(encoding="utf-8")
    for p in re.findall(r"partition by ([^\n]*)", texto):
        assert "chave_produto(" in p, f"{arquivo}: chave redigitada em vez do macro — {p!r}"


def test_as_tres_chaves_carregam_a_tabela_e_a_sentinela() -> None:
    """A sentinela é o que torna a chave uniforme: nos bancos de uma tabela só a coluna não
    carrega informação, e sem o `ifnull` um NULL viraria uma identidade à parte."""
    for nome in ("CHAVE_CATALOGO", "CHAVE_CLASSIFICACAO", "CHAVE_CICLO_DE_VIDA"):
        frag = getattr(sqlbuild, nome)
        assert "tabela" in frag, f"{nome} não inclui a tabela"
        assert f"'{sqlbuild.SEM_TABELA}'" in frag, f"{nome} não colapsa NULL na sentinela"


def test_python_e_dbt_concordam_na_sentinela() -> None:
    """Os dois lados materializam a MESMA identidade: o Python escreve e lê os logs, o dbt
    materializa as dims que a UI e o Gold consomem. Divergir é criar dois produtos onde há
    um — e nada mais no sistema notaria."""
    macro = (_RAIZ / "dbt/macros/chave_produto.sql").read_text(encoding="utf-8")
    assert f"'{sqlbuild.SEM_TABELA}'" in macro, "macro do dbt usa outra sentinela"


# ── the WRITE side ────────────────────────────────────────────────────────────
# The sweep above covers only the `partition by` — the READS. Swapping the key and sweeping
# only one of the sides was the real defect: five write paths kept writing without the
# table, and each of them would fall into the sentinel — the delete would not delete, the
# classification would open a parallel SCD2 lineage, the lifecycle event would mark another
# product.
# None would raise an error. These tests sweep the other side.
_ESCRITORES = [
    "src/embrapa_dashboard/serving/curation.py",
    "src/embrapa_dashboard/serving/attribute_engineering.py",
    "src/embrapa_dashboard/serving/catalog_lifecycle.py",
]


def _e_log_de_produto(stmt: str) -> bool:
    """Só os inserts que gravam a IDENTIDADE de um produto. Ficam de fora, corretamente: a
    allowlist de editores (resource/email), o log de agrupamentos (um grupo não é produto e
    não tem tabela SIDRA) e o de (aduana × fluxo). O critério é o identificador do produto
    aparecer na lista de colunas — e não o arquivo, para que um log novo no mesmo módulo
    entre na varredura sozinho."""
    return ("codigo_produto" in stmt or re.search(r"\bcode\b", stmt)) and "group_id" not in stmt


def _inserts(texto: str) -> list[str]:
    """Cada `insert into ... (colunas)` do arquivo, achatado."""
    return [
        " ".join(m.split()) for m in re.findall(r"insert into[^)]*\([^)]*\)", texto, re.I | re.S)
    ]


@pytest.mark.parametrize("arquivo", _ESCRITORES)
def test_todo_insert_em_log_de_produto_grava_a_tabela(arquivo: str) -> None:
    texto = (_RAIZ / arquivo).read_text(encoding="utf-8")
    alvo = [s for s in _inserts(texto) if _e_log_de_produto(s)]
    assert alvo, f"{arquivo}: o varredor não achou insert de log de produto"
    for stmt in alvo:
        assert "tabela" in stmt, f"{arquivo}: insert sem a tabela — {stmt[:90]!r}"


def test_o_varredor_de_escrita_enxerga_os_inserts() -> None:
    """Guarda o teste acima: um regex que não casa nada o faria passar para sempre."""
    total = sum(len(_inserts((_RAIZ / a).read_text(encoding="utf-8"))) for a in _ESCRITORES)
    assert total >= 2, f"o varredor achou {total} insert(s) — regex quebrado?"


def test_the_tombstone_lands_on_the_stored_entry_table(monkeypatch) -> None:
    """The most treacherous case: a delete without the tag marks the SENTINEL, the real entry
    stays active, and the removal reports success. `remove_produto_catalog` must resolve the
    stored tag before writing.

    Behavioural on purpose: this test used to look for the NAME `_current_tabela` in the
    function's source, and since v1.108.70 the resolution lives in `_tabela_alvo`. What pins
    the rule is the table that reaches the INSERT, and the active-check that asked about it.
    """
    from unittest.mock import MagicMock

    from embrapa_dashboard.serving import curation, iap
    from tests.test_serving import _isolated_settings

    perguntas = []
    monkeypatch.setattr(curation, "ensure_produto_catalog_log_table", lambda *a, **k: None)
    monkeypatch.setattr(curation, "_current_tabela", lambda *a, **k: "291")

    def _ativo(bq, table_fqn, codigo, banco, *, tabela):
        perguntas.append(tabela)
        return True

    monkeypatch.setattr(curation, "_is_active_entry", _ativo)
    bq = MagicMock()
    curation.remove_produto_catalog(
        "3457",
        "pevs",
        {iap.IAP_EMAIL_HEADER: "accounts.google.com:alice@embrapa.br"},
        settings=_isolated_settings(gcp_project_id="test-project"),
        client=bq,
        invalidate_cache=False,
    )
    params = {p.name: p.value for p in bq.query.call_args.kwargs["job_config"].query_parameters}
    assert params["tabela"] == "291", "the tombstone did not keep the entry's table"
    assert params["active"] is False
    assert perguntas == ["291"], f"the active check asked about another produto: {perguntas}"


def test_the_lifecycle_event_records_the_table_it_is_given(monkeypatch) -> None:
    """Behavioural on purpose: an earlier version of this test looked for the NAME
    `tabela_do_produto` in the module's text, and the `import` line survived — replacing the
    call with `None` passed green. What pins it is the parameter that reaches BigQuery.

    Since v1.108.70 the event takes the table from its caller (the orphan detection that
    found the produto, or the operator who named it) instead of looking it up in the catalog
    by (banco, code), which with entries in both tables answered with either. The catalog is
    not asked at all: a lookup here would be the old defect coming back.
    """
    from unittest.mock import MagicMock

    from embrapa_dashboard.serving import catalog_lifecycle, curation
    from tests.test_serving import _isolated_settings

    def _nao_perguntar(*a, **k):
        raise AssertionError("the lifecycle event looked the table up in the catalog")

    monkeypatch.setattr(curation, "tabela_do_produto", _nao_perguntar)
    monkeypatch.setattr(curation, "_current_tabela", _nao_perguntar)
    cfg = _isolated_settings(gcp_project_id="test-project")
    bq = MagicMock()
    catalog_lifecycle._insert_lifecycle_event(
        bq,
        "proj.ds.log",
        element_kind="commodity",
        banco="pevs",
        code="3457",
        tabela="291",
        status="descontinuado",
        reason=None,
        purge_note=None,
        edited_by="a@x",
        change_id="c1",
        settings=cfg,
    )
    params = {p.name: p.value for p in bq.query.call_args.kwargs["job_config"].query_parameters}
    assert params["tabela"] == "291", "the event did not carry the produto's table"

    # A single-table banco's default (the panel's form) is stored as NULL, the form its
    # lifecycle key has always had, so its events stay on the same element.
    catalog_lifecycle._insert_lifecycle_event(
        bq,
        "proj.ds.log",
        element_kind="commodity",
        banco="comtrade",
        code="140110",
        tabela="hs",
        status="purged",
        reason=None,
        purge_note=None,
        edited_by="a@x",
        change_id="c2",
        settings=cfg,
    )
    params = {p.name: p.value for p in bq.query.call_args.kwargs["job_config"].query_parameters}
    assert params["tabela"] is None


# ── the documentation of the grain ────────────────────────────────────────────
_DOCS_DE_GRAO = [
    "dbt/models/core/dim_produto_catalog.sql",
    "dbt/models/core/dim_produto_visibility.sql",
    "dbt/models/core/dim_code_industrialization_scd2.sql",
    "dbt/models/core/_core.yml",
    "PLANS/curadoria_catalogo.md",
]


@pytest.mark.parametrize("arquivo", _DOCS_DE_GRAO)
def test_nenhum_doc_descreve_a_chave_sem_a_tabela(arquivo: str) -> None:
    """Trocar a chave e deixar a prosa para trás faz o doc mentir sobre o modelo — e um
    leitor concluiria que dois produtos com o mesmo código colidem. Aconteceu: as três dims
    e a spec da Curadoria seguiram declarando `(codigo_produto, banco)` e `(source, code)`
    horas depois da mudança. Só o texto imediatamente ao redor da chave é verificável
    mecanicamente; é pouco, e é exatamente o que apodreceu."""
    texto = (_RAIZ / arquivo).read_text(encoding="utf-8")
    for padrao in (
        # No lookahead: the CORRECT form is `(codigo_produto, banco, tabela)`, which does not
        # contain `(codigo_produto, banco)` — the closing parenthesis is what separates the two.
        # The previous version put a `(?!,)` AFTER the parenthesis and did not catch the injection.
        r"per \(codigo_produto, banco\)",
        r"per \(source, code\)",
        r"key `\(codigo_produto, banco\)`",
        r"row per \(source, code, version\)",
    ):
        assert not re.search(padrao, texto), f"{arquivo}: descreve a chave sem a tabela — {padrao}"


# ── idempotency: the change_id is only a replay of the SAME produto ───────────
# A `change_id` reused between the TWO halves of a shared code would pass as a
# replay and the second edit would vanish — no error, no log, nothing. The guards compare the
# WHOLE key, and the frontend keys compose it whole.
_GUARDAS = [
    "src/embrapa_dashboard/serving/curation.py",
    "src/embrapa_dashboard/serving/attribute_engineering.py",
]


@pytest.mark.parametrize("arquivo", _GUARDAS)
def test_as_guardas_de_idempotencia_comparam_a_chave_inteira(arquivo: str) -> None:
    texto = (_RAIZ / arquivo).read_text(encoding="utf-8")
    tuplas = re.findall(r"ensure_no_change_id_conflict\(.*?\n\s*\(([^)]*)\)", texto, re.S)
    # Only those that identify a PRODUTO. Correctly left out is the one of the axis
    # (customs × flow): it does not speak of a product and has no SIDRA table. The scope is by
    # the tuple's CONTENT, not by file, so that a new guard enters on its own.
    de_produto = [t for t in tuplas if "codigo_produto" in t or '"code"' in t]
    assert de_produto, f"{arquivo}: o varredor não achou guarda de produto"
    for t in de_produto:
        assert "tabela" in t, f"{arquivo}: guarda sem a tabela — ({t.strip()})"


def test_as_chaves_de_idempotencia_do_frontend_incluem_a_tabela() -> None:
    """`_saveKey` e a chave `rm:` viram change_ids. Sem a tabela, editar as duas metades com
    os mesmos atributos gera a MESMA chave."""
    jsx = (_RAIZ / "frontend/src/ui/ViewCadastroProdutos.jsx").read_text(encoding="utf-8")
    for rotulo in ("save:", "rm:"):
        linha = next(x for x in jsx.split("\n") if f"`{rotulo}" in x)
        assert "tabela" in linha, f"chave {rotulo} sem a tabela — {linha.strip()[:80]}"


def test_o_delete_envia_a_tabela_da_entrada() -> None:
    """O backend resolve a tag quando omitida, mas resolver é escolher a ÚLTIMA escrita —
    ambíguo se houver duas metades. A linha da tela já tem a tag (ela desenha o selo)."""
    jsx = (_RAIZ / "frontend/src/ui/ViewCadastroProdutos.jsx").read_text(encoding="utf-8")
    linha = next(x for x in jsx.split("\n") if "catalog/entry/remove" in x)
    assert "tabela" in linha, "o delete não envia a tabela"


# ── the tag rule holds for EVERY multi-table banco ────────────────────────────
def test_a_regra_da_tag_nao_nomeia_um_banco() -> None:
    """`if banco == "ppm":` fechava as DUAS metades da regra no ppm, e o pevs escapava:
    entrada nova sem tag era aceita (uma sonda HTTP registrou `9999999` na sentinela para
    provar) e um update parcial DERRUBAVA a tag, movendo o produto para a sentinela.

    É o padrão "condicional que nomeia UM banco" — ela codifica um censo do mundo, e o
    mundo cresceu quando a silvicultura entrou. A âncora é a constante, não o literal.

    Varre o MÓDULO INTEIRO, não uma função. A primeira versão deste teste lia o fonte de
    `record_produto_catalog`, e reprovou quando a preservação foi extraída para
    `_preserve_omitted_fields` na v1.45.0 — comportamento idêntico, teste vermelho. Um teste
    que só sabe onde a regra mora hoje não guarda a regra, guarda o layout do arquivo."""
    from embrapa_dashboard.serving import curation

    assert 'banco == "ppm"' not in _so_o_codigo(inspect.getsource(curation)), (
        "a regra voltou a nomear um banco"
    )
    assert set(curation._BANCOS_MULTI_TABELA) == set(
        curation._tabelas_validas_por_banco(_cfg_falsa())
    ), "a constante e o vocabulário de tabelas divergiram"


def _so_o_codigo(fonte: str) -> str:
    """O fonte sem comentários NEM docstrings.

    Comentários e docstrings citam `banco == "ppm"` de propósito, para explicar o que
    quebrou; uma varredura cega a eles reprovaria a própria explicação. Filtrar por
    `startswith("#")` cobria só metade — a primeira versão deste teste passava despercebida
    por um docstring que continha o literal. `tokenize` separa código de texto de verdade,
    em vez de adivinhar pela indentação da linha."""
    import io as _io
    import tokenize as _tok

    pedacos = []
    for t in _tok.generate_tokens(_io.StringIO(fonte).readline):
        if t.type not in (_tok.COMMENT, _tok.STRING):
            pedacos.append(t.string)
    return " ".join(pedacos)


def _cfg_falsa():
    from embrapa_dashboard.config import Settings

    return Settings.model_construct(
        ppm_herd_table_id="3939",
        ppm_animal_table_id="74",
        ibge_table_id="289",
        silvicultura_table_id="291",
    )


@pytest.mark.parametrize("banco", ["ppm", "pevs"])
def test_entrada_nova_exige_a_tag_em_todo_banco_multi_tabela(banco: str) -> None:
    from embrapa_dashboard.serving import curation

    with pytest.raises(ValueError, match="obrigatória"):
        curation._validate_tabela(banco, None, _cfg_falsa(), require_for_ppm=True)


@pytest.mark.parametrize("banco", ["ppm", "pevs"])
def test_update_sem_a_tag_e_legitimo_porque_o_chamador_preserva(
    banco: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A ausência num UPDATE é legítima só porque o chamador resolve a tag guardada antes de
    validar. As duas coisas andam juntas — se a preservação sumir, esta permissão vira o
    buraco: a escrita append-only grava a tag vazia e o produto vai para a sentinela
    `sql.SEM_TABELA`, sumindo das duas metades do banco.

    Verifica o COMPORTAMENTO, não o texto-fonte. A versão anterior procurava a chamada a
    `_current_tabela` dentro de `record_produto_catalog` e reprovou quando ela foi
    extraída na v1.45.0 — a preservação continuava lá, só tinha mudado de casa."""
    from embrapa_dashboard.serving import curation

    # The permission: with no tag, on an update, the validator does not refuse.
    curation._validate_tabela(banco, None, _cfg_falsa(), require_for_ppm=False)

    # And the counterpart that makes it safe: the stored tag is recovered when omitted.
    guardada = "3939" if banco == "ppm" else "291"
    monkeypatch.setattr(curation, "_current_tabela", lambda *a, **k: guardada)
    monkeypatch.setattr(curation, "_current_descricao", lambda *a, **k: None)
    monkeypatch.setattr(curation, "_current_lifecycle", lambda *a, **k: (None, None))
    tag, _desc, _ing, _vis = curation._preserve_omitted_fields(
        object(),
        "t",
        "4403",
        banco,
        is_active=True,  # UPDATE of an existing entry
        tabela=None,  # that does NOT resend the tag
        descricao_produto=None,
        ingestao=None,
        visibilidade=None,
    )
    assert tag == guardada, "o update deixou de preservar a tag guardada"

    # And on a NEW entry there is nothing to preserve — the tag stays absent, and it is the gate
    # (require_for_ppm=True) that refuses. Without this half, "preserved" and "invented" are
    # indistinguishable.
    tag_nova, _d, _i, _v = curation._preserve_omitted_fields(
        object(),
        "t",
        "4403",
        banco,
        is_active=False,
        tabela=None,
        descricao_produto=None,
        ingestao=None,
        visibilidade=None,
    )
    assert tag_nova is None
