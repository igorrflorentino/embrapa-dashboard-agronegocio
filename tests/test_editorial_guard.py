"""A varredura editorial do lado Python: o texto em português que o backend manda à tela.

Contraparte de `frontend/src/ui/editorialGuard.test.js`, com o MESMO vocabulário
(`frontend/src/ui/editorialVocabulary.json`) e as regras do CLAUDE.md (§ Code Style →
Language, "Editorial control"). O SPA exibe erros, notas e rótulos que nascem aqui: o 404
da API chegava à tela como "endpoint de API não encontrado", e o status "Pipeline
construído" do registro de maturidade repetia o do SPA palavra por palavra.

O que conta como texto de tela: constante de string (inclusive pedaço de f-string) com
marca de português — acento ou palavra funcional — e ao menos um espaço, fora de
docstring e de SQL. Mensagens de log e de operador são em inglês por regra do projeto e
ficam de fora pelo mesmo filtro de idioma.

O itálico NÃO é cobrado aqui: ele só existe onde o SPA renderiza a marca `*termo*`
(`window.comItalico`), e nenhum texto do backend passa por lá. Um termo de
`italic.terms` num texto longo do backend precisa, antes, de um ponto de renderização.
"""

from __future__ import annotations

import ast
import json
import re
from pathlib import Path
from typing import NamedTuple

import pytest

REPO = Path(__file__).resolve().parents[1]
VOCAB = json.loads(
    (REPO / "frontend" / "src" / "ui" / "editorialVocabulary.json").read_text(encoding="utf-8")
)
PACOTES = [
    REPO / "src" / "embrapa_dashboard" / "webapi",
    REPO / "src" / "embrapa_dashboard" / "serving",
]

# ── What is accepted, and WHY ──────────────────────────────────────────────────
# (repo-relative file, literal snippet, reason). "It has always been this way" is not a reason.
# An entry exempts a finding only when the finding's own match lies inside an occurrence of the
# trecho in the line's text (`_cobre`); every other finding in that line still fails.
PERMITIDOS: list[tuple[str, str, str]] = []


def _palavra(padrao: str) -> re.Pattern[str]:
    # `\w` in re is Unicode: "top" does not match in "Topázio", "gold" does not match in
    # "gold_pevs".
    return re.compile(rf"(?<!\w)(?:{padrao})(?!\w)", re.IGNORECASE)


PROIBIDOS = [(_palavra(f["pattern"]), f["term"], f["use"]) for f in VOCAB["forbidden"]] + [
    (_palavra(v["pattern"]), "verbo inventado", v["use"]) for v in VOCAB["inventedVerbs"]
]
CAMADAS = _palavra(VOCAB["layerNames"]["pattern"])

# "no" and "as" are English words too: an operator message such as "no Gold snapshot — run a
# backup first." read as Portuguese when they counted as a marker.
_PT = re.compile(
    r"[à-úÀ-Ú]|\b(de|do|da|dos|das|não|com|para|por|em|na|um|uma|os|ao|é|sem|ou)\b", re.I
)
_EN = re.compile(
    r"\b(the|and|of|to|is|when|with|from|this|that|for|not|are|be|it|by|an|on|at|as)\b", re.I
)
_PT_FUNCAO = re.compile(
    r"\b(de|do|da|dos|das|não|com|para|por|em|no|na|um|uma|os|as|ao|é|sem|ou|que|se|mais)\b", re.I
)
_SQL = re.compile(r"^\s*(select|with|insert|update|delete|merge|create)\b|\bfrom\s+`", re.I)


def _eh_texto_de_tela(t: str) -> bool:
    if len(t) <= 3 or " " not in t or _SQL.search(t) or not _PT.search(t):
        return False
    return len(_EN.findall(t)) <= len(_PT_FUNCAO.findall(t))


def extrair_texto(codigo: str, arquivo: str) -> list[tuple[str, int, str]]:
    arvore = ast.parse(codigo)
    docstrings = set()
    for no in ast.walk(arvore):
        if isinstance(no, (ast.Module, ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            corpo = no.body
            if (
                corpo
                and isinstance(corpo[0], ast.Expr)
                and isinstance(corpo[0].value, ast.Constant)
            ):
                docstrings.add(id(corpo[0].value))
    saida = []
    for no in ast.walk(arvore):
        if isinstance(no, ast.Constant) and isinstance(no.value, str) and id(no) not in docstrings:
            texto = re.sub(r"\s+", " ", no.value).strip()
            if _eh_texto_de_tela(texto):
                saida.append((arquivo, no.lineno, texto))
    return saida


def _texto_do_backend() -> list[tuple[str, int, str]]:
    linhas = []
    for pacote in PACOTES:
        for f in sorted(pacote.glob("*.py")):
            rel = f.relative_to(REPO).as_posix()
            linhas += extrair_texto(f.read_text(encoding="utf-8"), rel)
    return linhas


class Violacao(NamedTuple):
    """One finding: its line, the span of its own match in the line's text, and the rule.

    The span (``inicio`` and ``achado``) is what a PERMITIDOS entry is matched against. ``str()``
    is only the report, which repeats the rule and cuts the text at 110 characters.
    """

    arquivo: str
    n: int
    texto: str
    inicio: int
    achado: str
    regra: str

    def __str__(self) -> str:
        return f"{self.arquivo}:{self.n} — {self.regra} [{self.achado}]: “{self.texto[:110]}”"


def violacoes_de_vocabulario(linha: tuple[str, int, str]) -> list[Violacao]:
    arquivo, n, texto = linha
    return [
        Violacao(arquivo, n, texto, m.start(), m.group(0), f"{termo} → use “{use}”")
        for padrao, termo, use in PROIBIDOS
        for m in padrao.finditer(texto)
    ]


def violacoes_de_camada(linha: tuple[str, int, str]) -> list[Violacao]:
    """One finding per layer name, so that a permission for one leaves the others standing.

    ``allowedIn`` is another thing: it names a string that IS an architecture explanation,
    which holds for every layer name in it.
    """
    arquivo, n, texto = linha
    for a in VOCAB["layerNames"]["allowedIn"]:
        if a["file"] == arquivo and a["contains"] in texto:
            return []
    regra = "nome de camada fora de explicação de arquitetura"
    return [
        Violacao(arquivo, n, texto, m.start(), m.group(0), regra) for m in CAMADAS.finditer(texto)
    ]


def _ocorrencias(texto: str, trecho: str) -> list[int]:
    """Every offset at which ``trecho`` starts in ``texto``, overlapping occurrences included."""
    saida = []
    i = texto.find(trecho) if trecho else -1
    while i != -1:
        saida.append(i)
        i = texto.find(trecho, i + 1)
    return saida


def _cobre(permissao: tuple[str, str, str], v: Violacao) -> bool:
    """Whether a PERMITIDOS entry exempts ``v``: same file, and the finding's span inside one
    occurrence of the trecho in the line's text. A trecho that merely occurs in the line, or cuts
    the match, covers nothing."""
    arquivo, trecho, _ = permissao
    fim = v.inicio + len(v.achado)
    return arquivo == v.arquivo and any(
        i <= v.inicio and fim <= i + len(trecho) for i in _ocorrencias(v.texto, trecho)
    )


def _permitido(v: Violacao) -> bool:
    return any(_cobre(p, v) for p in PERMITIDOS)


TEXTO = _texto_do_backend()


def test_a_extracao_enxerga_o_texto_de_tela() -> None:
    # Without this anchor, a broken extraction would make every sweep pass empty.
    assert len(TEXTO) > 100
    assert any(t == "rota da API não encontrada" for _, _, t in TEXTO)


def test_nenhum_estrangeirismo_com_equivalente_nativo() -> None:
    vs = [str(v) for linha in TEXTO for v in violacoes_de_vocabulario(linha) if not _permitido(v)]
    assert vs == []


def test_nomes_de_camada_so_nas_explicacoes_de_arquitetura() -> None:
    vs = [str(v) for linha in TEXTO for v in violacoes_de_camada(linha) if not _permitido(v)]
    assert vs == []


def test_permitidos_tem_razao_e_nao_estao_obsoletos() -> None:
    todas = [v for linha in TEXTO for v in violacoes_de_vocabulario(linha)]
    todas += [v for linha in TEXTO for v in violacoes_de_camada(linha)]
    for permissao in PERMITIDOS:
        arquivo, trecho, razao = permissao
        assert len(razao) >= 60, f"razão curta demais para {trecho!r}"
        # Obsolete when no finding lies inside the trecho, even if the line still has others.
        assert any(_cobre(permissao, v) for v in todas), (
            f"PERMITIDO obsoleto (nenhum achado dentro do trecho): {arquivo} — {trecho}"
        )


# ── Contraprova: as regras reprovam o texto que a v1.96.0 trocou ───────────────


@pytest.mark.parametrize(
    ("texto", "termo"),
    [
        ("endpoint de API não encontrado", "endpoint"),
        ("Pipeline construído, mas os dados ainda estão sendo baixados das fontes", "pipeline"),
        ("Veja o dashboard com os filtros aplicados", "dashboard"),
        ("da fonte oficial ao recorte que o painel consome", "recorte (tabela)"),
        ("Precisamos taguear os produtos antes de startar a carga", "verbo inventado"),
        # The label of `convention_value_label` up to v1.104, frozen: a "hoje" with no date
        # for a PTAX day that moves with every update of the base (v1.105.0).
        ("Valor real (IPCA · inflação do Brasil, ao câmbio de hoje) — US$", "câmbio de hoje"),
        ("Valor real (IPCA), em reais de hoje", "de hoje (moeda)"),
        ("Valores trazidos a valor presente pela inflação", "valor presente"),
        # The "Estrutura de dados" descriptions up to v1.108.51, frozen: the jargon of the raw copy
        # and the "grão" of the data model, which in this panel is a product word.
        (
            "Cópia fiel do IBGE/SIDRA (PAM), append-only, todas as colunas como texto.",
            "append-only",
        ),
        ("Derivada — grão mensal (ano × mês × NCM × UF × fluxo) da perspectiva", "grão (dados)"),
        # And the UN COMTRADE country, which until v1.108.51 had two names on screen.
        ("Dimensão de área M49 da ONU → ISO-3 + nome (reporter e parceiro).", "reporter"),
        ("Total mundial do produto (todos reporters)", "reporter"),
        # The description of Comparativo entre produtos up to v1.108.75, frozen, and the produto
        # that Curadoria takes out of the reads, under the name that Cadastro de produtos does not
        # use.
        (
            "Selecione 2 a 4 produtos e compare: séries base 100, variação acumulada, CAGR e "
            "correlação cruzada.",
            "CAGR",
        ),
        (
            "os códigos vêm de outro banco ou de produtos que a Curadoria marcou como "
            "indisponíveis.",
            "indisponível (produto oculto)",
        ),
        ("Exportação só em código indisponível em 2008–2017", "indisponível (produto oculto)"),
    ],
)
def test_reprova(texto: str, termo: str) -> None:
    assert any(f"— {termo} →" in str(v) for v in violacoes_de_vocabulario(("x.py", 1, texto)))


@pytest.mark.parametrize(
    "texto",
    [
        "Topázio e topografia não são gíria",
        "a tabela gold_pevs_production tem uma linha por município",
        "Aguarde alguns segundos antes de enviar outro feedback.",
        "O cachê do artista não é memória temporária",
        "Aplique o recorte geográfico e compare as séries",
        "Anual, de 1989 ao presente.",
        "Valor real (IPCA · inflação do Brasil, ao câmbio de 14/11/2026) — US$",
        "Valor real (IPCA) — R$ · a preços de outubro de 2026",
        # "Grão" of a product passes, and so does the text that replaced the two above.
        "Soja (em grão) e Milho (em grão), de 1974 a 2024",
        "Cada extração só acrescenta linhas, com a data de coleta; um valor que a fonte revisa "
        "entra ao lado do anterior.",
        "Derivada — agregado mensal (ano × mês × NCM × UF × fluxo) da perspectiva",
        "Dimensão de área M49 da ONU → ISO-3 + nome (país declarante e parceiro).",
        # The column name is data: the word boundary leaves reporter_iso out.
        "As colunas reporter_iso e partner_iso da base analítica dizem o país de cada lado",
        # The text that replaced the ones above (v1.108.76), and "indisponível" in the senses that
        # the backend still writes: the list that did not load, the currency the data does not carry
        # and the value of the retired lifecycle of the registry, which the code still needs to
        # read.
        "Selecione 2 a 4 produtos e compare: séries base 100, variação acumulada, crescimento "
        "médio ao ano e correlação cruzada.",
        "Lista de editores indisponível no momento. Tente novamente.",
        "Valor real (IGP-M) — R$ (moeda indisponível nos dados → R$) · FOB",
        "Fazer Ingestão mas deixar indisponível",
    ],
)
def test_aprova(texto: str) -> None:
    assert violacoes_de_vocabulario(("x.py", 1, texto)) == []


def test_camada_fora_de_explicacao_reprova() -> None:
    vs = violacoes_de_camada(("x.py", 1, "a consulta ao Gold falhou para este banco"))
    assert [v.achado for v in vs] == ["Gold"]


def test_a_extracao_ignora_docstring_log_em_ingles_e_sql() -> None:
    codigo = '''
def f():
    """Docstring com dashboard, que o pesquisador nunca lê."""
    log.info("pipeline finished for the dashboard")
    raise RuntimeError("no Gold snapshot — run a backup first.")
    q = "SELECT * FROM `p.gold.t` WHERE a = 'de'"
    return "Mensagem de tela sem problema"
'''
    assert [t for _, _, t in extrair_texto(codigo, "x.py")] == ["Mensagem de tela sem problema"]


# ── PERMITIDOS: an entry covers its own finding, never the whole line ──────────────


def _nao_cobertos(permissao: tuple[str, str, str], vs: list[Violacao]) -> list[str]:
    return [v.achado for v in vs if not _cobre(permissao, v)]


def test_a_permission_exempts_its_own_finding_and_not_another_in_the_same_line() -> None:
    # The defect measured on the SPA side: a "(CAGR)" written into the glossary text that the
    # "valor presente" entry covers passed that sweep.
    texto = (
        "Por isso o resultado não é o valor presente das finanças; compare o crescimento médio "
        "ao ano (CAGR) da série corrigida."
    )
    vs = violacoes_de_vocabulario(("x.py", 1, texto))
    assert [v.achado for v in vs] == ["valor presente", "CAGR"]
    assert _nao_cobertos(("x.py", "não é o valor presente das finanças", ""), vs) == ["CAGR"]


def test_a_permission_exempts_only_the_occurrence_inside_its_trecho() -> None:
    texto = "O CAGR da série: taxa de crescimento média anual composta (em inglês, CAGR)."
    vs = violacoes_de_vocabulario(("x.py", 1, texto))
    assert [(v.achado, v.inicio) for v in vs] == [("CAGR", 2), ("CAGR", texto.rindex("CAGR"))]
    permissao = ("x.py", "(em inglês, CAGR)", "")
    assert [v.inicio for v in vs if not _cobre(permissao, v)] == [2]


def test_a_permitted_layer_name_leaves_another_in_the_same_line() -> None:
    vs = violacoes_de_camada(("x.py", 1, "a tabela na camada Gold, lida a partir da camada Silver"))
    assert [v.achado for v in vs] == ["Gold", "Silver"]
    assert _nao_cobertos(("x.py", "na camada Gold", ""), vs) == ["Silver"]


def test_an_entry_for_another_file_or_a_trecho_that_cuts_the_match_covers_nothing() -> None:
    vs = violacoes_de_vocabulario(("x.py", 1, "o resultado não é o valor presente das finanças"))
    assert [v.achado for v in vs] == ["valor presente"]
    outro_arquivo = ("y.py", "não é o valor presente das finanças", "")
    assert _nao_cobertos(outro_arquivo, vs) == ["valor presente"]
    # Ends inside "valor presente": an overlap is not containment.
    assert _nao_cobertos(("x.py", "não é o valor", ""), vs) == ["valor presente"]


def test_an_entry_whose_trecho_holds_no_finding_covers_nothing() -> None:
    # The trecho is in a flagged line, but the finding is elsewhere in it. The obsolescence check
    # above asks exactly this: whether any finding is covered.
    vs = violacoes_de_vocabulario(("x.py", 1, "Veja o dashboard: a nota de rodapé explica"))
    assert [v.achado for v in vs] == ["dashboard"]
    assert not any(_cobre(("x.py", "a nota de rodapé", ""), v) for v in vs)


def test_the_trecho_is_read_in_the_line_text_not_in_the_report() -> None:
    # Matching the formatted message, as this sweep did, read the rule's own suggestion as text:
    # an entry for "painel", from 'use “painel”', would exempt every "dashboard" in the file.
    vs = violacoes_de_vocabulario(("x.py", 1, "Veja o dashboard com os filtros aplicados"))
    assert "painel" in str(vs[0])
    assert "painel" not in vs[0].texto
    assert _nao_cobertos(("x.py", "painel", ""), vs) == ["dashboard"]


def test_a_permission_reaches_past_the_reports_110_characters() -> None:
    # The report cuts the text at 110 characters, so a trecho beyond them could never match it.
    texto = (
        "Um texto longo de explicação, " * 4 + "e o resultado não é o valor presente das finanças."
    )
    vs = violacoes_de_vocabulario(("x.py", 1, texto))
    assert [v.achado for v in vs] == ["valor presente"]
    assert vs[0].inicio > 110
    assert _nao_cobertos(("x.py", "não é o valor presente das finanças", ""), vs) == []
