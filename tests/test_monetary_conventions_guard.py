"""The conventions band may only promise what the number delivers: the sweep.

Up to v1.77.0 three foreign-trade screens (Parceiros, Sankey, Sazonalidade) summed nominal
US$ under a band that said "Correção IPCA": the column was written in the SQL, and neither
the route nor the seam read the currency. No test failed, because each piece did what it
said; the defect was in the LINK between them. Found by checking a researcher's spreadsheet
against the panel (Acre × castanha-do-pará: "US$ 78 mi sob IPCA" was the nominal sum, at the
dollar).

This sweep derives the three links from the CODE and fails the one that is missing:

1. **SQL**: no monetary sum with the column written in the text: it comes from
   ``{value_column}``. The structural exception is recognized by the ALIAS, not listed: the
   coverage pair (``total_usd`` / ``unvalued_usd``), which measures in the declared US$ what
   the convention does not reach; it is the yardstick, not the displayed value. Apart from
   that, only the readers that are nominal BY DESIGN, each with the reason written beside it.
2. **seam → gateway**: every call to a reader that accepts ``value_column`` passes an
   EXPLICIT column, and a literal monetary column only with a written reason. The reader's
   default (``val_yearfx_usd``) is precisely the silent nominal. A literal QUANTITY column
   (``qty_base``) is legitimate: there is no currency in it for the band to contradict. It
   also holds for the seam that builds the SQL directly, ``sqlbuild.<construtor>(value_column=…)``,
   without going through the gateway (the halves of the export price, v1.108.13): the column
   reaches the SQL the same way.
3. **route → seam**: every route that calls a seam that resolves the convention
   (``effective_value_column``) reads ``currency``/``correction`` and passes them on.

Each rule has its own guard of the instrument: a sweep that cannot fail, or that finds
nothing, is green over nothing.
"""

from __future__ import annotations

import ast
import re
from pathlib import Path

import pytest

_RAIZ = Path(__file__).resolve().parents[1]
_WEBAPI = _RAIZ / "src" / "embrapa_dashboard" / "webapi"
_SQL_PY = _RAIZ / "src" / "embrapa_dashboard" / "serving" / "sql.py"
_GATEWAY_PY = _RAIZ / "src" / "embrapa_dashboard" / "serving" / "gateway.py"
_ROUTES_PY = _WEBAPI / "routes.py"
_SEAMS = sorted(_WEBAPI.glob("seam*.py"))

# The foreign deflators (CPI-U, HICP — v1.82.0) are currency too: until v1.108.44 the
# sweep did not know them, and a column corrected by them passed written with no reason.
_MONETARIA = re.compile(r"\bval_(?:yearfx|real_(?:ipca|igpm|igpdi|cpi|hicp))_(?:brl|usd|eur)\b")
_COBERTURA = frozenset({"total_usd", "unvalued_usd"})

# Readers whose SQL sums a FIXED monetary column on purpose. Each one says why.
_SQL_NOMINAL_POR_DESENHO = {
    "flow_market_values": (
        "Engenharia de atributos · tipo de mercado (congelada): o editor mostra o peso de "
        "cada célula regime × fluxo no US$ declarado, e a tela o rotula assim."
    ),
    "market_nature_series": (
        "Idem — a série da finalidade econômica, congelada e rotulada em US$ declarado."
    ),
}

# Seam calls with a literal MONETARY column. (file, calling function, reader) → reason.
_LITERAL_POR_DESENHO = {
    ("seam_cross.py", "_gate_value_qty_by_year", "fetch_product_timeseries"): (
        "Preço na porteira contra o FOB do MESMO ano: a comparação é dentro do ano, onde a "
        "inflação se cancela, e o outro lado (aduana) só existe em US$ declarado."
    ),
    ("seam_cross.py", "_pevs_cross_points", "fetch_production_overview"): (
        "Cruzamento entre fontes: as métricas de valor do PEVS declaram a sua convenção na "
        "tela — 'Valor real (IPCA) da extração vegetal…' / '…da silvicultura…' (bancos.js) "
        "— e o Multi-fonte não tem faixa de convenções para contradizê-la."
    ),
    ("seam_cross.py", "_pevs_cross_points", "fetch_product_timeseries"): (
        "Ramo de QUANTIDADE (massa/volume): só `total_qty_native` é lido; o leitor exige "
        "uma coluna de valor e ela é ignorada."
    ),
    ("seam_base.py", "_export_price_halves", "cross_price_annual"): (
        "Preço FOB (Preço: porteira vs. FOB) e preço por nível (Valor agregado), em US$/kg "
        "declarado: o FOB se compara com a porteira dentro do ano, onde a inflação se "
        "cancela, e o Valor agregado rotula o seu dólar como nominal na tela. O Cruzamento "
        "entre fontes lê as mesmas metades corrigidas (`_export_price_halves_cpi`)."
    ),
    ("seam_base.py", "_export_price_halves_cpi", "cross_price_annual"): (
        "Preço de exportação do Cruzamento entre fontes, em US$/kg corrigido pelo CPI-U: a "
        "tela compara anos, e o comércio se corrige pelo índice da própria moeda (decisão "
        "de 2026-12-05). É o mesmo CPI-U das séries de valor ao lado (`_CROSS_CORRECTED_COLUMN` "
        "no seam_cross), e o Multi-fonte não tem faixa de convenções para contradizê-lo."
    ),
}

# Calls with NO column, on purpose: the reader returns value, but the caller does not read it.
_SEM_COLUNA_POR_DESENHO = {
    ("seam_cross.py", "_exportacao_por_uf", "fetch_comex_by_uf"): (
        "Só lê `total_weight_kg`: o coeficiente de exportação é peso ÷ massa, sem moeda."
    ),
}


# ── 1. SQL ─────────────────────────────────────────────────────────────────────


def _texto(no: ast.AST) -> str:
    """The text of a string in the code, with f-string placeholders as ``{expr}``."""
    if isinstance(no, ast.Constant) and isinstance(no.value, str):
        return no.value
    if isinstance(no, ast.JoinedStr):
        return "".join(
            v.value if isinstance(v, ast.Constant) else "{" + ast.unparse(v.value) + "}"
            for v in no.values
        )
    return ""


def sql_por_funcao(fonte: str) -> dict[str, str]:
    """Function → the SQL it builds: every string in the body that has ``select``, minus the
    docstring. ``--`` comments out: a comment that QUOTES the column is not a sum."""
    saida: dict[str, str] = {}
    for f in ast.walk(ast.parse(fonte)):
        if not isinstance(f, ast.FunctionDef):
            continue
        docstring = ast.get_docstring(f, clean=False)
        # The literal pieces of an f-string are Constant nodes too: counted separately,
        # the same SQL would enter twice.
        dentro_de_fstring = {
            id(v) for no in ast.walk(f) if isinstance(no, ast.JoinedStr) for v in no.values
        }
        pedacos = [
            _texto(no)
            for corpo in f.body
            for no in ast.walk(corpo)
            if isinstance(no, ast.Constant | ast.JoinedStr) and id(no) not in dentro_de_fstring
        ]
        sql = "\n".join(
            p for p in pedacos if p and p != docstring and re.search(r"\bselect\b", p, re.I)
        )
        if sql:
            saida[f.name] = "\n".join(linha.split("--")[0] for linha in sql.splitlines())
    return saida


def _itens_do_select(sql: str) -> list[str]:
    """The TOP-level items of each ``select … from`` list, counting parentheses."""
    itens: list[str] = []
    plano = " ".join(sql.split())
    for m in re.finditer(r"\bselect\b", plano, re.I):
        prof, atual = 0, []
        resto = plano[m.end() :]
        for i, ch in enumerate(resto):
            if ch == "(":
                prof += 1
            elif ch == ")":
                if prof == 0:
                    break  # fim de um subselect
                prof -= 1
            if prof == 0 and ch == " " and re.match(r"\s*from\b", resto[i:], re.I):
                break
            if ch == "," and prof == 0:
                itens.append("".join(atual).strip())
                atual = []
            else:
                atual.append(ch)
        itens.append("".join(atual).strip())
    return [i for i in itens if i]


def _sem_placeholder(item: str) -> str:
    """The item without the f-string placeholders. A placeholder is not alias text: in
    ``as unvalued_usd{base}`` the alias is ``unvalued_usd``, and ``{base}`` are the DATE
    columns of the price base (``sql._price_base_select``, v1.105.0), which sum no currency."""
    return re.sub(r"\{[^}]*\}", "", item)


def somas_fixas(fonte: str) -> list[tuple[str, str]]:
    """(function, item) of every select item that sums a WRITTEN monetary column, except the
    coverage pair, recognized by the alias."""
    achadas = []
    for funcao, sql in sql_por_funcao(fonte).items():
        for item in _itens_do_select(sql):
            sem_placeholder = _sem_placeholder(item)
            if not _MONETARIA.search(sem_placeholder):
                continue
            alias = (
                sem_placeholder.rsplit(" as ", 1)[-1].strip().lower()
                if " as " in sem_placeholder
                else ""
            )
            if alias in _COBERTURA:
                continue
            achadas.append((funcao, item))
    return achadas


def test_nenhuma_soma_monetaria_tem_a_coluna_escrita():
    culpadas = [
        (f, i)
        for f, i in somas_fixas(_SQL_PY.read_text(encoding="utf-8"))
        if f not in _SQL_NOMINAL_POR_DESENHO
    ]
    assert not culpadas, (
        "soma monetária com a coluna ESCRITA no SQL — a tela vai mostrá-la sob qualquer "
        "moeda/correção da faixa. Receba `value_column` e some `{value_column}`: "
        + "; ".join(f"{f}: {i!r}" for f, i in culpadas)
    )


def test_as_excecoes_de_sql_ainda_existem():
    """An exception whose reader is gone is a forgotten license waiting for the next defect."""
    funcoes = sql_por_funcao(_SQL_PY.read_text(encoding="utf-8"))
    for nome in _SQL_NOMINAL_POR_DESENHO:
        assert nome in funcoes, f"{nome} não existe mais — tire-o da lista de exceções"


def test_a_varredura_de_sql_REPROVA_o_sankey_de_antes():
    """The text in force in ``trade_flows`` until v1.77.0."""
    antes = (
        "def trade_flows():\n"
        '    sql = f"""select x as o, sum(val_yearfx_usd) as value_usd from t"""\n'
    )
    assert somas_fixas(antes) == [("trade_flows", "sum(val_yearfx_usd) as value_usd")]


def test_a_varredura_de_sql_APROVA_a_convencao_e_o_par_de_cobertura():
    certo = (
        'def leitor():\n    sql = f"""select sum({value_column}) as total_value,\n'
        "        sum(val_yearfx_usd) as total_usd,\n"
        '        sum(if({value_column} is null, val_yearfx_usd, null)) as unvalued_usd from t"""\n'
    )
    assert somas_fixas(certo) == []


def test_a_base_de_preco_no_fim_do_item_nao_esconde_nem_inventa_culpada():
    """``{base}`` glued to the last item (v1.105.0): the coverage pair is still recognized by
    the alias, and a written nominal sum still fails."""
    cobertura = (
        'def leitor():\n    sql = f"""select sum({value_column}) as total_value,\n'
        "        sum(if({value_column} is null, val_yearfx_usd, null)) as unvalued_usd{base}"
        ' from t"""\n'
    )
    assert somas_fixas(cobertura) == []
    escrita = (
        'def leitor():\n    sql = f"""select sum(val_yearfx_usd) as value_usd{base} from t"""\n'
    )
    assert somas_fixas(escrita) == [("leitor", "sum(val_yearfx_usd) as value_usd{base}")]


def test_a_varredura_de_sql_acha_as_somas_da_convencao():
    """A guard on the instrument: the analyzer must see the real SQL."""
    funcoes = sql_por_funcao(_SQL_PY.read_text(encoding="utf-8"))
    for nome in ("trade_by_partner", "trade_flows", "comex_seasonality"):
        assert nome in funcoes, f"o analisador não achou o SQL de {nome}"
        itens = _itens_do_select(funcoes[nome])
        assert any(
            "{value_column}" in i and _sem_placeholder(i).endswith("total_value") for i in itens
        ), f"{nome}: não achei a soma da convenção entre {itens}"
        assert any(_sem_placeholder(i).endswith("unvalued_usd") for i in itens), (
            f"{nome} perdeu a cobertura"
        )


# ── 2. seam → gateway ──────────────────────────────────────────────────────────


def _leitores_com_coluna() -> set[str]:
    arvore = ast.parse(_GATEWAY_PY.read_text(encoding="utf-8"))
    return {
        f.name
        for f in arvore.body
        if isinstance(f, ast.FunctionDef)
        and any(a.arg == "value_column" for a in f.args.args + f.args.kwonlyargs)
    }


def _construtores_com_coluna() -> set[str]:
    """The builders in sql.py that receive ``value_column``: the path of the seam that builds
    the SQL without going through a gateway reader."""
    arvore = ast.parse(_SQL_PY.read_text(encoding="utf-8"))
    return {
        f.name
        for f in arvore.body
        if isinstance(f, ast.FunctionDef)
        and any(a.arg == "value_column" for a in f.args.args + f.args.kwonlyargs)
    }


def chamadas_sem_coluna(
    fonte: str, arquivo: str, leitores: set[str], modulo: str = "gateway"
) -> list[str]:
    """Calls ``<modulo>.<leitor>(…)`` that do not pass ``value_column``, or pass a literal
    MONETARY column, outside the written exceptions. ``modulo`` is ``gateway`` (the readers)
    or ``sqlbuild`` (the SQL builders, when the seam builds the query)."""
    achadas = []
    for f in ast.walk(ast.parse(fonte)):
        if not isinstance(f, ast.FunctionDef):
            continue
        for no in ast.walk(f):
            if not (
                isinstance(no, ast.Call)
                and isinstance(no.func, ast.Attribute)
                and isinstance(no.func.value, ast.Name)
                and no.func.value.id == modulo
                and no.func.attr in leitores
            ):
                continue
            chave = (arquivo, f.name, no.func.attr)
            coluna = {k.arg: k.value for k in no.keywords}.get("value_column")
            if coluna is None:
                if chave not in _SEM_COLUNA_POR_DESENHO:
                    achadas.append(f"{arquivo}:{f.name} → {modulo}.{no.func.attr} sem value_column")
            elif (
                isinstance(coluna, ast.Constant)
                and _MONETARIA.fullmatch(str(coluna.value))  # `qty_base` is a quantity
                and chave not in _LITERAL_POR_DESENHO
            ):
                achadas.append(
                    f"{arquivo}:{f.name} → {modulo}.{no.func.attr}"
                    f"(value_column={coluna.value!r}) literal"
                )
    return achadas


def test_todo_leitor_monetario_recebe_a_coluna_explicita():
    caminhos = {"gateway": _leitores_com_coluna(), "sqlbuild": _construtores_com_coluna()}
    culpadas = [
        c
        for arquivo in _SEAMS
        for modulo, alvos in caminhos.items()
        for c in chamadas_sem_coluna(
            arquivo.read_text(encoding="utf-8"), arquivo.name, alvos, modulo
        )
    ]
    assert not culpadas, (
        "o padrão do leitor é o US$ nominal silencioso — passe a coluna que "
        "effective_value_column resolveu: " + "; ".join(culpadas)
    )


def test_a_varredura_do_seam_REPROVA_o_leitor_sem_coluna():
    """The form before v1.77.0 in ``flow_data``: the reader called without the column."""
    antes = "def flow_data(b, s):\n    return gateway.fetch_comex_flows(flow='export')\n"
    assert chamadas_sem_coluna(antes, "seam.py", {"fetch_comex_flows"})


def test_a_varredura_do_seam_APROVA_quantidade_literal_e_REPROVA_moeda_literal():
    qtd = "def f():\n    return gateway.leitor(value_column='qty_base')\n"
    moeda = "def f():\n    return gateway.leitor(value_column='val_real_ipca_brl')\n"
    assert chamadas_sem_coluna(qtd, "x.py", {"leitor"}) == []
    assert chamadas_sem_coluna(moeda, "x.py", {"leitor"})


def test_a_varredura_do_seam_acha_os_leitores():
    """A guard on the instrument: the readers of the fixed screens must be counted."""
    leitores = _leitores_com_coluna()
    for nome in ("fetch_comex_partners", "fetch_comex_flows", "fetch_comex_seasonality"):
        assert nome in leitores, f"{nome} deixou de aceitar value_column"


@pytest.mark.parametrize(
    ("funcao", "coluna"),
    [
        ("_export_price_halves", "val_yearfx_usd"),
        # The corrected path of the Cruzamento (v1.108.44): without `cpi` in the regex, the sweep
        # did not see it — this line failed before the regex knew the CPI-U.
        ("_export_price_halves_cpi", "val_real_cpi_usd"),
    ],
)
def test_a_varredura_do_seam_acha_os_construtores(monkeypatch, funcao, coluna):
    """Guard of the direct-path instrument: without the written exception, the sweep POINTS AT
    the real call of the seam that builds the SQL of the export-price halves, the declared
    one and the corrected one, each by its own column."""
    construtores = _construtores_com_coluna()
    assert {"cross_price_annual", "product_timeseries"} <= construtores
    chave = ("seam_base.py", funcao, "cross_price_annual")
    monkeypatch.delitem(_LITERAL_POR_DESENHO, chave)
    fonte = (_WEBAPI / "seam_base.py").read_text(encoding="utf-8")
    achadas = chamadas_sem_coluna(fonte, "seam_base.py", construtores, "sqlbuild")
    assert achadas == [
        f"seam_base.py:{funcao} → sqlbuild.cross_price_annual(value_column={coluna!r}) literal"
    ]


@pytest.mark.parametrize("coluna", ["val_real_cpi_usd", "val_real_hicp_eur"])
def test_a_varredura_conhece_os_deflatores_estrangeiros(coluna):
    """CPI-U and HICP are currency just like IPCA: written in the code without a reason, they
    fail both rules, the sum in the SQL and the literal column passed by the seam."""
    escrita = 'def leitor():\n    sql = """select sum(' + coluna + ') as value_usd from t"""\n'
    assert somas_fixas(escrita) == [("leitor", f"sum({coluna}) as value_usd")]
    literal = f"def f():\n    return gateway.leitor(value_column={coluna!r})\n"
    assert chamadas_sem_coluna(literal, "x.py", {"leitor"})


def test_a_varredura_do_seam_REPROVA_o_construtor_com_moeda_literal():
    """The direct path with no written reason: the same failure as the gateway reader."""
    direto = (
        "def preco():\n"
        "    return sqlbuild.cross_price_annual('t', value_column='val_yearfx_usd', "
        "qty_column='net_weight_kg')\n"
    )
    assert chamadas_sem_coluna(direto, "x.py", {"cross_price_annual"}, "sqlbuild")
    qtd = "def f():\n    return sqlbuild.cross_price_annual('t', value_column='qty_base')\n"
    assert chamadas_sem_coluna(qtd, "x.py", {"cross_price_annual"}, "sqlbuild") == []


@pytest.mark.parametrize(
    "chave", [*_LITERAL_POR_DESENHO, *_SEM_COLUNA_POR_DESENHO], ids=lambda c: f"{c[1]}→{c[2]}"
)
def test_as_excecoes_do_seam_ainda_existem(chave):
    """An exception whose caller is gone is a forgotten license waiting for the next defect."""
    arquivo, funcao, leitor = chave
    fonte = (_WEBAPI / arquivo).read_text(encoding="utf-8")
    corpos = {
        f.name: ast.unparse(f) for f in ast.walk(ast.parse(fonte)) if isinstance(f, ast.FunctionDef)
    }
    assert funcao in corpos and f".{leitor}(" in corpos[funcao], (
        f"{arquivo}:{funcao} → {leitor} não existe mais — tire-o das exceções"
    )


# ── 3. rota → seam ─────────────────────────────────────────────────────────────


def _seams_que_resolvem_a_convencao() -> set[str]:
    nomes = set()
    for arquivo in _SEAMS:
        for f in ast.parse(arquivo.read_text(encoding="utf-8")).body:
            if isinstance(f, ast.FunctionDef) and any(
                isinstance(no, ast.Call)
                and isinstance(no.func, ast.Name)
                and no.func.id == "effective_value_column"
                for no in ast.walk(f)
            ):
                nomes.add(f.name)
    return nomes


def rotas_sem_convencao(fonte: str, resolvem: set[str]) -> tuple[list[str], set[str]]:
    """(guilty routes, seams reached). Guilty is a route that calls ``seam.<x>`` with x in
    ``resolvem`` and does not read the convention, or reads it and does not pass it on."""
    culpadas, alcancados = [], set()
    for f in ast.parse(fonte).body:
        if not isinstance(f, ast.FunctionDef):
            continue
        le = any(
            isinstance(no, ast.Call)
            and isinstance(no.func, ast.Name)
            and no.func.id == "_conversion_or_400"
            for no in ast.walk(f)
        )
        for no in ast.walk(f):
            if not (
                isinstance(no, ast.Call)
                and isinstance(no.func, ast.Attribute)
                and isinstance(no.func.value, ast.Name)
                and no.func.value.id == "seam"
                and no.func.attr in resolvem
            ):
                continue
            alcancados.add(no.func.attr)
            repassa = any(k.arg == "conv" for k in no.keywords) or any(
                isinstance(a, ast.Name) and a.id == "conv" for a in no.args
            )
            if not (le and repassa):
                culpadas.append(f"{f.name} → seam.{no.func.attr}")
    return culpadas, alcancados


def test_toda_rota_que_serve_dinheiro_le_a_convencao():
    culpadas, _ = rotas_sem_convencao(
        _ROUTES_PY.read_text(encoding="utf-8"), _seams_que_resolvem_a_convencao()
    )
    assert not culpadas, (
        "rota que chama um seam monetário sem ler/repassar currency+correction — a faixa "
        "diria uma convenção e o número seria outro: " + "; ".join(culpadas)
    )


def test_a_varredura_de_rotas_REPROVA_a_rota_de_antes():
    """``/api/partners`` until v1.77.0: it called the seam without reading the currency."""
    antes = (
        "def partners():\n"
        "    summary = _filter_summary()\n"
        "    return jsonify(serializers.serialize_partner(seam.partner_data(b, summary)))\n"
    )
    culpadas, _ = rotas_sem_convencao(antes, {"partner_data"})
    assert culpadas == ["partners → seam.partner_data"]


def test_a_varredura_de_rotas_acha_as_telas():
    """A guard on the instrument — a hand-made anchor: the routes that serve a banco's value."""
    _, alcancados = rotas_sem_convencao(
        _ROUTES_PY.read_text(encoding="utf-8"), _seams_que_resolvem_a_convencao()
    )
    esperados = {"snapshot", "flow_data", "partner_data", "monthly_data", "products_by_uf"}
    assert esperados <= alcancados, f"a varredura perdeu rotas: {esperados - alcancados}"


@pytest.mark.parametrize("nome", ["flow_data", "partner_data", "monthly_data"])
def test_as_telas_da_v1_77_resolvem_a_convencao(nome):
    assert nome in _seams_que_resolvem_a_convencao()
