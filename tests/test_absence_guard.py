"""The sweep that stops the v1.49.0 defect from recurring on the PYTHON side.

The JavaScript guard (`frontend/src/ui/absenceGuard.test.js`, v1.51.0) covered only the
frontend, and the same shape lived here, feeding metrics the researcher reads: the export
coefficient came out as `0%` for a UF with no production, the divergence between sources
came out as `0%` in a year with no data in either, and prices and markup came out as `0`
instead of "sem preço" (fixed in v1.54.0, see `webapi/measures.py`).

This file is the missing half: it fails when a NEW call site answers ZERO to an undefined
ratio, and forces whoever wrote it either to use `measures` or to record here why that case
is benign, with the reason written down.

Same idiom as test_filter_axes_wiring.py: sweep the domain, do not add up cases.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[1] / "src" / "embrapa_dashboard"

# `X if den else 0` — answering zero when the denominator does not exist.
_FALLBACK_ZERO = re.compile(r"\bif\s+[A-Za-z_][\w.\[\]\"']*\s+else\s+0(?:\.0)?\b")
# `/ (algo or 1)` — masking the denominator so that the division "does not fail".
_DENOMINADOR_MASCARADO = re.compile(r"/\s*\(?[^()\n]*\bor\s+1\b")
# The SAME denominator masked, one line earlier: `total = ... or 1` and the division afterwards.
# It escaped the regex above, which requires the `or 1` inside the division itself — that is how
# `_value_added_predominant` declared a "nível predominante · 0,0% do valor" over a
# year of zeroed value, turning the fraction into a multiplication by 100. It is the twin of the
# same blindness already fixed in the frontend sweep (absenceGuard.test.js).
#
# `or 1` is LEGITIMATE when the result does not become a claim: a progress bar, or a dead
# guard whose denominator never reaches zero because the collection only exists if it has
# rows. It is illegitimate when the quotient goes to the screen as a fraction of something.
_TOTAL_MASCARADO = re.compile(r"^\s*\w+ = [^\n]*\bor\s+1(?:\.0)?\b")
# `float(x or 0)` — absence becomes zero BEFORE any division. The three regexes above look at the
# DENOMINATOR; this one looks at the value read from the row, which is where the market share of a
# year with no data became 0% (seam_base._xyear, v1.92.3). It accepts a nested call
# (`float(getattr(r, "v", None) or 0)`). `int(... or 0)` is left out: it is a count.
_ZERO_COERCION = re.compile(r"\bfloat\(\s*(?:[^()\n]|\([^()\n]*\))*?\bor\s+0(?:\.0)?\s*\)")
# `d.get(chave, 0)` — absence becomes zero when READING a map. It was the shape of the Valor
# agregado pivot up to v1.108.40 (`r["levels"].get(lvl, {}).get(metric, 0)`): a level with no export
# in a year got a price of US$ 0/kg, and the price line dropped to the floor in 4.172 level-years of
# the screen's selections. The `d.get("premium", 0.0)` beside it had the same shape without the same
# effect: the seam always sends the key, and the zero would only apply to a payload without it. Two
# forms stay out in `_le_zero_de_mapa`: the term of a sum (`acc.get(k, 0.0) + x`), where zero is the
# neutral element and not a claim, and the count inside `int(...)`, the same exception as
# `_ZERO_COERCION`.
_GET_ZERO = re.compile(r"\.get\(\s*[^()\n]*,\s*0(?:\.0)?\s*\)")
_PARCELA_ANTES = re.compile(r"[+-]\s*[\w.\[\]\"']*$")
_CONTAGEM_ANTES = re.compile(r"\bint\(\s*[\w.\[\]\"']*$")


def _le_zero_de_mapa(linha: str) -> bool:
    for m in _GET_ZERO.finditer(linha):
        antes, depois = linha[: m.start()], linha[m.end() :]
        if re.match(r"\s*[+-]", depois) or _PARCELA_ANTES.search(antes):
            continue
        if _CONTAGEM_ANTES.search(antes):
            continue
        return True
    return False


# Each permission needs the literal snippet AND a reason. A reason only holds if the zero is
# MEASURED (a real count) or if there is no division by an absent measure.
PERMITIDOS: list[tuple[str, str]] = [
    # ── The `= ... or 1` that do NOT become a claim ────────────────────────────
    (
        "chunks_total = max(state.chunks_total or 1, state.chunks_done + state.chunks_failed)",
        "monitor/render.py: denominador de uma BARRA DE PROGRESSO na CLI do operador, não "
        "um número na tela do pesquisador. Sem chunk algum a barra fica vazia, que é o "
        "desenho certo; e o `max` já garante que o total nunca fica abaixo do concluído.",
    ),
    (
        'total = sum(slot["counts"].values()) or 1.0',
        "serializers._quality_by_product: divide CONTAGENS por total de contagens, e o "
        "slot só existe porque teve linhas — o total nunca chega a zero ali. A guarda é "
        "código morto; o `or 1.0` nunca decide nada.",
    ),
    (
        "total = sum(flags.values()) or 1.0",
        "serializers._quality_ts: idem — o ano só entra em by_year porque teve linha, "
        "então a soma das flags dele é positiva por construção. Contagem, não medida: "
        "zero linhas seria zero de verdade, e nem esse caso chega aqui.",
    ),
    # ── The `float(x or 0)` that are TOTALS, not points or ratios ───────────────
    (
        "r.state_acronym: float(measures.present(r.total_weight_kg) or 0) / 1e6 for r in exp",
        "seam_cross._export_coef_by_uf: peso exportado por UF, um TOTAL que entra no "
        "numerador do coeficiente. O COMEX não tem linha com peso NULL (0 em toda a história, "
        "medido na auditoria de 2026-09-24). Se tiver, a UF entra em _ufs_sem_peso, e toda "
        "afirmação de 0% que a lê recusa (_coeficiente, v1.108.41). O measures.present faz o "
        "NaN, que é como o BigQuery devolve o NULL, virar 0 neste total em vez de NaN no "
        "exportV. A razão continua passando por pct_present.",
    ),
    (
        "agg[key] = agg.get(key, 0.0) + float(r.value_usd or 0)",
        "seam_attribute_engineering.flow_market_worklist: SOMA do valor por par regime × "
        "fluxo para ordenar a matriz de classificação. Somar só os presentes é a leitura "
        "certa de um total (regra do CLAUDE.md), e o par sem valor já é desenhado como '·' "
        "pelo próprio docstring da função. O eixo está congelado (0 valores em produção).",
    ),
    (
        "float(row.share or 0.0),",
        "doctor._check_quality_drift: `share` é CONTAGEM ÷ contagem do mesmo banco "
        "(safe_divide(count(*), sum(count(*)) over (partition by source)) no mart). A linha "
        "só existe com count ≥ 1, então o denominador é positivo e o share nunca vem NULL. "
        "O value_share, que é medida, já chega como None ao lado.",
    ),
    (
        "elapsed = (state.ended_at or now) - started if started else 0.0",
        "monitor/render.py: mede DURAÇÃO de uma etapa que ainda não começou. Zero segundos "
        "decorridos é o tempo real de algo que não iniciou, não uma razão indefinida.",
    ),
    (
        "out.append(sum(vals) / len(vals) if vals else 0.0)",
        "serializers._monthly_avg: a sazonalidade precisa dos 12 meses no eixo, e o "
        "docstring logo acima explica que o filtro é `is not None` justamente para NÃO "
        "descartar meses de zero medido. O fallback só dispara para um mês sem nenhuma "
        "observação em ano nenhum — caso em que o gráfico já não tem o que desenhar.",
    ),
    # ── The `.get(chave, 0)` whose zero is MEASURED (v1.108.40) ────────────────────
    (
        'row[flag] = slot["counts"].get(flag, 0.0) / total',
        "serializers._quality_by_product: a fração de cada etiqueta é CONTAGEM de linhas ÷ "
        "contagem de linhas do produto. Uma etiqueta sem linha no produto tem zero linhas, "
        "contadas; e o total, como diz a permissão do `or 1.0` acima, nunca chega a zero.",
    ),
    (
        '"nCodes": d.get("n_codes", 0),',
        "serializers.serialize_value_added: quantos códigos do COMEX estão classificados nos "
        "níveis presentes. É uma contagem, e zero códigos é a resposta medida de uma seleção "
        "sem código classificado; a tela diz isso com o aviso de seleção vazia.",
    ),
    (
        "e = exp_by_uf.get(uf, 0.0)",
        "seam_cross._export_coef_by_uf: uma UF com produção e sem linha de exportação "
        "exportou 0 kg. O COMEX registra toda exportação, então a falta de linha é um zero "
        "medido, e o coeficiente dela é 0%, que é a resposta certa para quem não exportou.",
    ),
    (
        'series = [{"y": y, **{m: acc[y].get(m, 0.0) for m in markets}} for y in years]',
        "seam_attribute_engineering.market_nature: eixo Tipo de mercado CONGELADO (PRs "
        "#168/#169) e sem dado, com zero valores distintos em serving_comtrade_annual."
        "market_nature, então a série sai vazia na produção. Se um mercado sem linha no ano "
        "é zero medido ou ausência depende da classificação (regime × fluxo); decidir isso "
        "faz parte de descongelar o eixo, e esta permissão cai junto.",
    ),
]


# measures.py stays OUT: it is the only file allowed to write the pattern, because it is
# the one that documents why the pattern is wrong. Same exception that produto.js has in its
# own guard — the price of keeping the explanation next to the code that replaces it.
_EXCLUIDOS = {"measures.py"}


def _fontes() -> list[Path]:
    return sorted(
        p for p in RAIZ.rglob("*.py") if "__pycache__" not in p.parts and p.name not in _EXCLUIDOS
    )


def test_a_varredura_encontra_o_que_varrer() -> None:
    """A guard on the sweep itself: if the glob breaks, the tests below pass empty."""
    assert len(_fontes()) > 30


@pytest.mark.parametrize(
    ("linha", "pega"),
    [
        ('"v": float(r.value or 0) / scale', True),  # the shape of seam_cross up to v1.92.3
        ("return {y: float(r.value or 0.0) for r in df.itertuples()}", True),
        ('x = float(getattr(r, "v", None) or 0)', True),  # a nested call
        ("n = int(job.num_dml_affected_rows or 0)", False),  # count, not measure
        ("v = measures.present(r.value)", False),
        ("x = float(a) + (b or 0)", False),  # o `or 0` fora do float(...)
    ],
)
def test_a_regex_do_or_zero_pega_as_formas_conhecidas(linha: str, pega: bool) -> None:
    """A regex that matches nothing lets the sweep pass empty, with nobody noticing."""
    assert bool(_ZERO_COERCION.search(linha)) is pega


@pytest.mark.parametrize(
    ("linha", "pega"),
    [
        # The shape of the Valor agregado pivot up to v1.108.40, and the premium beside it.
        ('lvl: [{"y": r["y"], "v": r["levels"].get(lvl, {}).get(metric, 0)} for r in s]', True),
        ('"premium": d.get("premium", 0.0),', True),
        ("series = [{m: acc[y].get(m, 0.0) for m in markets}]", True),
        ("agg[key] = agg.get(key, 0.0) + float(v)", False),  # term of a sum
        ("y: a.get(y, 0.0) + b.get(y, 0.0)", False),  # as duas parcelas
        ('self.rows_total += int(ev.get("rows", 0) or 0)', False),  # contagem
        ('"total": int(worklist.get("total", 0)),', False),
        ('"premium": d.get("premium"),', False),
        ('"v": cell["price"] if cell else None,', False),
    ],
)
def test_a_regex_do_get_zero_pega_as_formas_conhecidas(linha: str, pega: bool) -> None:
    assert _le_zero_de_mapa(linha) is pega


def test_nenhum_call_site_responde_zero_a_uma_razao_indefinida() -> None:
    achados: list[str] = []
    for caminho in _fontes():
        for n, linha in enumerate(caminho.read_text(encoding="utf-8").split("\n"), 1):
            despida = linha.strip()
            if despida.startswith("#") or not despida:
                continue
            if not (
                _FALLBACK_ZERO.search(linha)
                or _DENOMINADOR_MASCARADO.search(linha)
                or _TOTAL_MASCARADO.search(linha)
                or _ZERO_COERCION.search(linha)
                or _le_zero_de_mapa(linha)
            ):
                continue
            if any(trecho in linha for trecho, _ in PERMITIDOS):
                continue
            achados.append(f"{caminho.relative_to(RAIZ)}:{n}\n      {despida}")

    assert not achados, (
        "Um call site respondeu 0 a uma razão indefinida — o defeito da v1.49.0/v1.54.0.\n"
        "Use webapi.measures (ratio_present / pct_present / mean_present), que devolvem None\n"
        "e chegam à tela como '—'. Se o zero aqui for MEDIDO de verdade, registre o trecho\n"
        "em PERMITIDOS neste arquivo, com a razão.\n\n" + "\n".join(achados)
    )


@pytest.mark.parametrize(("trecho", "razao"), PERMITIDOS)
def test_cada_permissao_declara_uma_razao_de_verdade(trecho: str, razao: str) -> None:
    """The exception list must not become a dumping ground."""
    assert len(razao) > 60, f"sem razão: {trecho}"
    assert not re.search(r"não deu problema|por enquanto|TODO", razao, re.I), trecho


@pytest.mark.parametrize(("trecho", "razao"), PERMITIDOS)
def test_cada_permissao_ainda_corresponde_a_codigo(trecho: str, razao: str) -> None:
    """The list must not rot: an orphaned permission hides the next recurrence."""
    todo = "\n".join(p.read_text(encoding="utf-8") for p in _fontes())
    assert trecho in todo, f"permissão obsoleta, remova de PERMITIDOS: {trecho}"
