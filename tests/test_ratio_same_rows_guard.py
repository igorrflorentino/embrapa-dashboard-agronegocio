"""The SWEEP of the fourth rule: the two halves of a ratio must cover the SAME rows.

The defect needs TWO aggregates. A row-level division refuses on its own: in SQL the NULL
propagates, and ``a / b`` with ``b`` absent is absent. ``sum(a) / sum(b)`` does not: each sum
skips its own nulls silently, and the two halves end up over different populations. The
result is arithmetically correct and answers a different question.

Measured in production 2026-09-07, before v1.70.0: the *Preço médio* ranking by partner
divided ALL the traded value by the weight of PART of the rows (UN Comtrade publishes
79.528 transactions — 3,87% — with a value and no weight). In the madeira agrupamento, **five
of the top ten** were artefacts: Guam ranked 6th at US$ 1,251/kg and belongs 41st at
US$ 0,567. The ranking asks "who pays most per kilo" and answered "who reports weight
for the smallest slice of what they trade".

Two shapes are coherent BY CONSTRUCTION and the sweep recognises them instead of listing
them as exceptions — an allowlist guards what someone remembered to justify, a structural
rule guards what has not been written yet:

* **Share** — the denominator is the sum of the numerator itself over a partition
  (``sum(x) / sum(sum(x)) over (…)``). The same rows on both sides, always.
* **Conditioned numerator** — the numerator nulls out what the denominator does not reach
  (``sum(if(peso is null, null, valor)) / sum(peso)``). It is the v1.70.0 fix.

A third shape divides OUTSIDE the SQL: the reader returns the two halves and Python divides
them (the per-product price of v1.108.10; the prices of the Análise cruzada of v1.108.13).
There is no ``safe_divide`` to read, and the rule becomes another: the ``priced_value<S>``
and ``priced_qty<S>`` halves come under ONE condition that requires both measures, and no
quantity half exists without the value one. The second half of this file checks that on the
SQL the builders GENERATE, not on the f-string template: only in the generated SQL does the
condition have a column name.

The Python side of this rule is not textual and lives in
``tests/test_gate_price_pairs_halves.py``: there two independent LENIENT sums
(``sumPresent`` sums the present ones on purpose, and is right for a total) became the
halves of a ratio.

The third part of this file (v1.108.40) reads the server: no function reads the two halves
of a price as two cross series (``<banco>:<fluxo>_value`` and ``<banco>:<fluxo>_weight``),
each summing its own rows. That is how Valor agregado divided the exported value of each
industrialization level by the weight until v1.108.40.
"""

from __future__ import annotations

import ast
import re
from pathlib import Path

import pytest

from embrapa_dashboard.serving import sql

_RAIZ = Path(__file__).resolve().parents[1]

# Where the project's SQL lives: the BFF builder (literal text in f-strings) and dbt.
_FONTES = [
    _RAIZ / "src" / "embrapa_dashboard" / "serving" / "sql.py",
    *sorted((_RAIZ / "dbt" / "models").rglob("*.sql")),
    *sorted((_RAIZ / "dbt" / "macros").rglob("*.sql")),
]

_AGREGADO = re.compile(r"\b(?:sum|count|avg)\s*\(", re.I)
_IDENT = re.compile(r"\b([a-z_][a-z0-9_]{2,})\b", re.I)
# Words of the language, not columns. A short, closed list: anything outside it
# counts as a column, so forgetting a word produces NOISE (a false positive), never a
# silence — the safe way for a sweep to err.
_PALAVRAS = frozenset(
    {
        # aggregates and functions
        "sum",
        "count",
        "avg",
        "min",
        "max",
        "safe_divide",
        "nullif",
        "coalesce",
        "percentile_cont",
        "safe",
        "ln",
        "cast",
        "if",
        # estrutura da linguagem
        "case",
        "when",
        "then",
        "else",
        "end",
        "is",
        "null",
        "not",
        "over",
        "partition",
        "by",
        "distinct",
        "and",
        "or",
        "as",
        "true",
        "false",
        "select",
        "from",
        "where",
        "group",
        "having",
        "order",
        "desc",
        "asc",
        # jinja do dbt
        "var",
    }
)


def _argumentos(texto: str, abre: int) -> list[str]:
    """The TOP-level arguments of the call whose '(' is at `abre`.

    Counting parentheses, not splitting on commas: `safe_divide(f(a, b), c)` has two
    arguments, and a `split(',')` would see three.
    """
    prof, atual, args = 0, [], []
    for ch in texto[abre:]:
        if ch == "(":
            prof += 1
            if prof == 1:
                continue
        elif ch == ")":
            prof -= 1
            if prof == 0:
                args.append("".join(atual))
                break
        if ch == "," and prof == 1:
            args.append("".join(atual))
            atual = []
            continue
        atual.append(ch)
    return [a.strip() for a in args]


def _colunas(expr: str) -> set[str]:
    return {c.lower() for c in _IDENT.findall(expr)} - _PALAVRAS


def razoes_de(texto: str) -> list[tuple[str, str]]:
    """Every AGGREGATE-over-AGGREGATE ratio in the text, as (numerator, denominator)."""
    plano = " ".join(texto.split())
    achadas = []
    for m in re.finditer(r"safe_divide\s*\(", plano):
        args = _argumentos(plano, m.end() - 1)
        if len(args) != 2:
            continue
        num, den = args
        if _AGREGADO.search(num) and _AGREGADO.search(den):
            achadas.append((num, den))
    return achadas


def coerente(num: str, den: str) -> bool:
    """Does the ratio cover the same rows?"""
    if _colunas(num) == _colunas(den):
        return True  # mesmas colunas dos dois lados
    if num in den:
        return True  # share fraction: the denominator SUMS the numerator
    # Numerator conditioned on the presence of each column that only the denominator reaches.
    return all(f"{col} is null" in num for col in _colunas(den) - _colunas(num))


def _todas() -> list[tuple[Path, str, str]]:
    return [(f, num, den) for f in _FONTES for num, den in razoes_de(f.read_text(encoding="utf-8"))]


@pytest.mark.parametrize("caminho", _FONTES, ids=lambda p: p.name)
def test_toda_razao_de_agregados_cobre_as_mesmas_linhas(caminho):
    culpadas = [
        (num, den)
        for num, den in razoes_de(caminho.read_text(encoding="utf-8"))
        if not coerente(num, den)
    ]
    assert not culpadas, (
        f"razão cujas metades somam populações diferentes em {caminho.name} — o numerador "
        "tem de anular o que o denominador não alcança "
        "(sum(if(<den> is null, null, <num>))): " + "; ".join(f"{n!r} ÷ {d!r}" for n, d in culpadas)
    )


def test_a_varredura_acha_alguma_coisa():
    """Guard of the instrument: if the parser breaks, the test above goes green over nothing.

    The anchor is a hand-made list of what EXISTS today, not a count derived from the
    parser itself — the project's three aggregate ratios, each of a different shape.
    """
    achadas = _todas()
    assert len(achadas) >= 3, f"o analisador achou pouca coisa: {achadas}"
    arquivos = {f.name for f, _, _ in achadas}
    assert "sql.py" in arquivos, "a razão do preço por parceiro sumiu da varredura"
    assert "serving_quality_by_source.sql" in arquivos, "as frações do donut sumiram"


def test_a_varredura_REPROVA_a_forma_defeituosa():
    """A sweep that cannot fail guards nothing.

    This is the EXACT text that was in production until v1.70.0.
    """
    defeituoso = "safe_divide(sum(val_yearfx_usd), sum(net_weight_kg))"
    achadas = razoes_de(defeituoso)
    assert len(achadas) == 1, "o analisador não reconheceu a forma defeituosa"
    assert not coerente(*achadas[0]), "a varredura aprovaria o defeito da v1.70.0"


def test_a_varredura_APROVA_as_duas_formas_coerentes():
    """And one that fails everything guards nothing either — a list of exceptions silences it."""
    corrigido = (
        "safe_divide(sum(if(net_weight_kg is null, null, val_yearfx_usd)), sum(net_weight_kg))"
    )
    assert coerente(*razoes_de(corrigido)[0])
    fracao = "safe_divide(sum(value), sum(sum(value)) over (partition by source))"
    assert coerente(*razoes_de(fracao)[0])


def test_a_divisao_POR_LINHA_fica_de_fora():
    """The rule's scope: a row-level division refuses on its own (the NULL propagates).

    Including it would fill the sweep with noise — the dozens of `safe_divide(valor, indice)`
    of the deflation — and noise is how a sweep stops being taken seriously.
    """
    assert razoes_de("safe_divide(val_real_ipca_brl, brl_per_usd_current)") == []
    assert razoes_de("safe_divide(safe.ln(value), qty)") == []


# ── The pairs of halves: the ratio that Python divides (v1.108.10, v1.108.13) ──────────

_ALIAS_DO_PAR = re.compile(r"\s+as\s+(priced_(?:value|qty)\w*)", re.I)


def _fecha(texto: str, abre: int) -> int:
    """The index right after the ')' that closes the '(' at `abre`."""
    prof = 0
    for i in range(abre, len(texto)):
        if texto[i] == "(":
            prof += 1
        elif texto[i] == ")":
            prof -= 1
            if prof == 0:
                return i + 1
    raise ValueError("parêntese sem par")


def _condicao_e_expressao(soma: str) -> tuple[str, str] | None:
    """``sum(case when C then X end)`` → (C, X); None in any other shape.

    The ``then`` that splits is the first one OUTSIDE parentheses: the condition wraps the value
    expression in parentheses (``(case when … then … end) is not null``), and its ``then`` sits
    one level deeper.
    """
    m = re.fullmatch(r"sum\(\s*case\s+when\s+(.*)\s+end\s*\)", soma, re.I | re.S)
    if not m:
        return None
    corpo, prof = m.group(1), 0
    for i, ch in enumerate(corpo):
        if ch == "(":
            prof += 1
        elif ch == ")":
            prof -= 1
        elif prof == 0 and re.match(r"\sthen\s", corpo[i : i + 6], re.I):
            return corpo[:i].strip(), corpo[i + 6 :].strip()
    return None


def pares_de(sql_gerado: str) -> dict[str, dict[str, str]]:
    """Suffix → {'value': sum, 'qty': sum} of every ``priced_value<S>``/``priced_qty<S>`` half
    of the SQL, without the ``--`` comments."""
    plano = " ".join(linha.split("--")[0] for linha in sql_gerado.splitlines())
    plano = " ".join(plano.split())
    pares: dict[str, dict[str, str]] = {}
    for m in re.finditer(r"\bsum\s*\(", plano, re.I):
        fim = _fecha(plano, m.end() - 1)
        alias = _ALIAS_DO_PAR.match(plano, fim)
        if not alias:
            continue
        nome = alias.group(1).lower()
        if nome.startswith("priced_value"):
            lado, sufixo = "value", nome.removeprefix("priced_value")
        else:
            lado, sufixo = "qty", nome.removeprefix("priced_qty")
        pares.setdefault(sufixo, {})[lado] = plano[m.start() : fim]
    return pares


def par_coerente(soma_valor: str, soma_qtd: str) -> bool:
    """The two halves sum the same rows: the SAME condition, and it requires both measures."""
    valor, qtd = _condicao_e_expressao(soma_valor), _condicao_e_expressao(soma_qtd)
    if valor is None or qtd is None:
        return False  # an unconditioned sum runs over all the rows its column has
    (cond_v, expr_v), (cond_q, expr_q) = valor, qtd
    if cond_v != cond_q:
        return False

    def exige(expr: str) -> bool:
        return f"({expr}) is not null" in cond_v or f"{expr} is not null" in cond_v

    return exige(expr_v) and exige(expr_q)


def _construtores_do_par() -> set[str]:
    """The PUBLIC functions of sql.py that emit the pair, directly or indirectly — read from the
    code tree, so that a new builder does not escape the sweep."""
    arvore = ast.parse(Path(sql.__file__).read_text(encoding="utf-8"))
    chama = {
        f.name: {
            no.func.id
            for no in ast.walk(f)
            if isinstance(no, ast.Call) and isinstance(no.func, ast.Name)
        }
        for f in arvore.body
        if isinstance(f, ast.FunctionDef)
    }
    emitem = {"_priced_pair"}
    while True:
        novos = {nome for nome, alvos in chama.items() if alvos & emitem} - emitem
        if not novos:
            break
        emitem |= novos
    return {nome for nome in emitem if not nome.startswith("_")}


# The SQL of each constructor of the pair, in the variations that change the value expression.
_GERADO = {
    "product_timeseries": [
        sql.product_timeseries(
            "p.d.t", code_column="product_code", value_column=coluna, has_measure_kind=estoque
        )[0]
        for coluna in ("val_yearfx_usd", "val_real_ipca_brl")
        for estoque in (False, True)
    ],
    "cross_price_annual": [
        sql.cross_price_annual(
            "p.d.t",
            value_column="val_yearfx_usd",
            qty_column="net_weight_kg",
            flow="export",
            code_column="ncm_code",
            codes=("08012200",),
            uf_codes=("PA",),
            year_start=1997,
            year_end=2026,
        )[0],
        # The Cruzamento's export price, on the CPI-corrected value since v1.108.44, with its
        # base month and its declared coverage in the same select: the pair must still hold.
        sql.cross_price_annual(
            "p.d.t",
            value_column="val_real_cpi_usd",
            qty_column="net_weight_kg",
            flow="export",
            code_column="ncm_code",
            uf_codes=("PA",),
            year_start=1997,
            year_end=2026,
            price_base=True,
            coverage=True,
        )[0],
    ],
    # The yield (kg/ha) is a price of something else: production ÷ harvested area, since
    # v1.108.40 under the same condition on the pre-aggregated table row.
    "productivity": [
        sql.productivity("p.d.t", product_code="40124")[0],
        sql.productivity(
            "p.d.t", product_code="40124", year_start=1974, year_end=2025, uf_codes=("PR",)
        )[0],
    ],
}


@pytest.mark.parametrize("construtor", sorted(_GERADO))
def test_todo_par_de_metades_soma_as_mesmas_linhas(construtor):
    for sql_gerado in _GERADO[construtor]:
        pares = pares_de(sql_gerado)
        orfas = sorted(s for s, lados in pares.items() if "value" not in lados)
        assert not orfas, (
            f"{construtor}: metade de quantidade sem a de valor ({orfas}) — o preço dividiria "
            "um valor que soma outras linhas"
        )
        culpados = [
            s
            for s, lados in pares.items()
            if "qty" in lados and not par_coerente(lados["value"], lados["qty"])
        ]
        assert not culpados, (
            f"{construtor}: as metades do preço {culpados} não estão sob a mesma condição, "
            "ou ela não exige as duas medidas"
        )


def test_a_varredura_de_pares_cobre_todo_construtor():
    """Guard of the instrument: the list of builders comes from the sql.py tree, and each one has
    its generated SQL here — with at least one whole pair inside."""
    assert _construtores_do_par() == set(_GERADO), (
        "construtor que emite o par sem SQL gerado nesta varredura, ou o contrário"
    )
    for construtor, gerados in _GERADO.items():
        for sql_gerado in gerados:
            inteiros = [s for s, lados in pares_de(sql_gerado).items() if len(lados) == 2]
            assert inteiros, f"{construtor}: o analisador não achou par nenhum"
    # Hand-made anchor: the three tracks of the per-product series and the export-price pair.
    assert set(pares_de(_GERADO["product_timeseries"][0])) == {"_mass", "_vol", "_count"}
    assert set(pares_de(_GERADO["cross_price_annual"][0])) == {""}
    assert set(pares_de(_GERADO["productivity"][0])) == {"_yield"}


def test_a_varredura_de_pares_REPROVA_as_formas_defeituosas():
    """The loose halves (the shape that divided ``exp_value`` by ``exp_weight`` until
    v1.108.11, each series summing its own rows), the condition that requires only one measure,
    the condition that differs between the halves, and the orphan quantity half."""
    soltas = "sum(val_yearfx_usd) as priced_value, sum(net_weight_kg) as priced_qty"
    lados = pares_de(soltas)[""]
    assert not par_coerente(lados["value"], lados["qty"])
    meia = (
        "sum(case when net_weight_kg is not null then val_yearfx_usd end) as priced_value, "
        "sum(case when net_weight_kg is not null then net_weight_kg end) as priced_qty"
    )
    lados = pares_de(meia)[""]
    assert not par_coerente(lados["value"], lados["qty"]), (
        "uma linha com peso e sem valor entraria só no denominador"
    )
    desiguais = (
        "sum(case when a is not null and b is not null then a end) as priced_value_x, "
        "sum(case when b is not null then b end) as priced_qty_x"
    )
    lados = pares_de(desiguais)["_x"]
    assert not par_coerente(lados["value"], lados["qty"])
    orfa = pares_de("sum(case when b is not null then b end) as priced_qty_y")
    assert "value" not in orfa["_y"]


def test_a_varredura_de_pares_APROVA_o_par_escrito_a_mao():
    """And it passes the right shape written without the builder: the rule is the shape."""
    certo = (
        "sum(case when peso is not null and (valor) is not null then valor end) as priced_value, "
        "sum(case when peso is not null and (valor) is not null then peso end) as priced_qty"
    )
    lados = pares_de(certo)[""]
    assert par_coerente(lados["value"], lados["qty"])


# ── The halves read as TWO series: the shape of Valor agregado up to v1.108.40 ───────────

_WEBAPI = _RAIZ / "src" / "embrapa_dashboard" / "webapi"
# A cross series is named "<banco>:<métrica>" (``gateway._CROSS_METRICS``). The value and the
# weight of the same flow of the same banco are the two halves of a price.
_SERIE = re.compile(r"^(?P<banco>[a-z_]+):(?P<fluxo>[a-z]+)_(?P<medida>value|weight)$")


def metades_lidas_como_series(fonte: str) -> dict[str, list[str]]:
    """Function → the prices (``<banco>:<fluxo>``) whose TWO halves it reads as series.

    Each cross series sums its own rows (``gateway.fetch_cross_series``), so the value and the
    weight read this way cover different populations, and their quotient is this rule's defect:
    a shipment with a value and no weight enters only the numerator. The right shape is ONE
    read that returns the two halves under one condition (``seam_base._export_price_by_year``,
    over ``sql.cross_price_annual``). The division may live in another function, as it did in
    Valor agregado: what the sweep looks for is the reading of the two series in one place.
    """
    achados: dict[str, list[str]] = {}
    for no in ast.walk(ast.parse(fonte)):
        if not isinstance(no, ast.FunctionDef | ast.AsyncFunctionDef):
            continue
        medidas: dict[str, set[str]] = {}
        for c in ast.walk(no):
            if isinstance(c, ast.Constant) and isinstance(c.value, str):
                m = _SERIE.match(c.value)
                if m:
                    medidas.setdefault(f"{m['banco']}:{m['fluxo']}", set()).add(m["medida"])
        precos = sorted(p for p, ms in medidas.items() if ms == {"value", "weight"})
        if precos:
            achados[no.name] = precos
    return achados


@pytest.mark.parametrize("modulo", sorted(_WEBAPI.glob("*.py")), ids=lambda p: p.name)
def test_nenhuma_funcao_le_as_duas_metades_de_um_preco_como_series(modulo):
    achados = metades_lidas_como_series(modulo.read_text(encoding="utf-8"))
    assert not achados, (
        f"{modulo.name}: {achados} lê(em) o valor e o peso como duas séries — leia as duas "
        "metades numa consulta só, sob a mesma condição (seam_base._export_price_by_year)"
    )


def test_a_varredura_de_series_enxerga_as_leituras_do_servidor():
    """Guard of the instrument: the sweep finds the series the server really reads — the exported
    value of COMEX and, alone, the exported weight of the export coefficient."""
    vistas = {
        c.value
        for modulo in _WEBAPI.glob("*.py")
        for c in ast.walk(ast.parse(modulo.read_text(encoding="utf-8")))
        if isinstance(c, ast.Constant) and isinstance(c.value, str) and _SERIE.match(c.value)
    }
    assert {"mdic_comex:exp_value", "mdic_comex:exp_weight"} <= vistas


def test_a_varredura_de_series_REPROVA_a_forma_do_valor_agregado():
    """The shape of ``_value_added_accumulate`` until v1.108.40, as it was on main."""
    antes = """
def _value_added_accumulate(by_level, uf_codes=()):
    for lvl in CUR_LEVELS:
        val = seam_base._xyear("mdic_comex:exp_value", codes, uf_codes)
        wt = seam_base._xyear("mdic_comex:exp_weight", codes, uf_codes)
"""
    assert metades_lidas_como_series(antes) == {"_value_added_accumulate": ["mdic_comex:exp"]}


def test_a_varredura_de_series_APROVA_razao_entre_bancos_e_metade_sozinha():
    """The share divides series of DIFFERENT bancos on purpose (COMEX's Brasil over COMTRADE's
    world), and a series alone is no half of any price."""
    fonte = """
def _market_share(comex_codes, comtrade_codes):
    br = seam_base._xyear("mdic_comex:exp_value", comex_codes)
    world = seam_base._xyear("un_comtrade:world_exp", comtrade_codes)

def _coefficient(ncms):
    return seam_base._xyear("mdic_comex:exp_weight", ncms)

def _flows(codes):
    return seam_base._xyear("mdic_comex:exp_value", codes), seam_base._xyear(
        "mdic_comex:imp_value", codes
    )
"""
    assert metades_lidas_como_series(fonte) == {}
