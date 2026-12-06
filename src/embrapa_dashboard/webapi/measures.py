"""Ausência vs. zero — a metade Python da regra da v1.49.0.

O defeito que estas funções eliminam: **responder ZERO a uma pergunta INDEFINIDA**.
A v1.49.0 o corrigiu em 15 pontos do frontend e centralizou as primitivas em
``seriesUtils.js``; a mesma forma sobrevivia aqui no backend, em ``x if den else 0``,
alimentando métricas que o pesquisador lê:

* o **coeficiente de exportação** saía ``0%`` para uma UF sem produção — o MESMO valor
  de quem não exporta nada, e semanticamente invertido, já que quem cai nesse caso é
  justamente quem exporta sem produzir (origem não declarada, entreposto);
* a **divergência entre fontes** saía ``0%`` num ano em que NENHUMA das duas tem dado,
  que se lê como "as duas fontes concordam perfeitamente";
* **preços** e **markup** saíam ``0`` em vez de "sem preço".

Zero é uma AFIRMAÇÃO. Quando o denominador não existe, a resposta honesta é ``None`` —
que vira ``null`` no JSON e ``'—'`` na tela, porque ``numBR``/``pctBR`` já sabem
renderizar ausência. Este módulo é o único lugar onde essa distinção mora do lado
Python; nenhum call site deve reimplementar a guarda.

Ver ``frontend/src/ui/seriesUtils.js`` (as mesmas primitivas em JS) e
``tests/test_absence_guard.py`` (a varredura que impede a próxima reincidência).
"""

from __future__ import annotations

import math
from collections.abc import Iterable


def _finite(value) -> float | None:
    """O número, ou ``None`` quando não há número utilizável (None/NaN/não-numérico)."""
    if value is None:
        return None
    try:
        f = float(value)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(f) or math.isinf(f) else f


def present(value) -> float | None:
    """A medida lida de uma linha, ou ``None`` quando ela falta.

    É o que ``float(x or 0)`` deveria ter sido: aquela forma converte a ausência em zero
    ANTES de qualquer divisão, e o zero chega à tela como afirmação (fatia de mercado 0%,
    preço US$ 0/kg). A varredura ``tests/test_absence_guard.py`` recusa a forma antiga.
    """
    return _finite(value)


def scale_present(value, divisor: float) -> float | None:
    """``value / divisor`` para trocar de escala (US$ → US$ bi), preservando a ausência.

    A metade Python de ``scalePresent`` (seriesUtils.js): ``None / 1e9`` quebra, e
    ``float(None or 0) / 1e9`` desenha um ponto no zero onde deveria haver lacuna.
    """
    v = _finite(value)
    return None if v is None else v / divisor


def ratio_present(numerator, denominator) -> float | None:
    """``numerator / denominator``, ou ``None`` quando a razão é indefinida.

    Indefinida = qualquer extremo ausente, ou denominador não-positivo. Um denominador
    ZERO não é "razão zero": é pergunta sem resposta.
    """
    num, den = _finite(numerator), _finite(denominator)
    if num is None or den is None or den <= 0:
        return None
    return num / den


def pct_present(numerator, denominator) -> float | None:
    """:func:`ratio_present` em PONTOS PERCENTUAIS (já multiplicado por 100)."""
    r = ratio_present(numerator, denominator)
    return None if r is None else r * 100.0


def materiality_floor(
    rows: list[dict],
    key: str,
    *,
    min_share: float = 0.0,
    min_abs: float = 0.0,
) -> tuple[list[dict], list[dict]]:
    """Piso de materialidade sobre uma razão. A metade Python de ``materialityFloor``
    em ``seriesUtils.js``, com a MESMA forma: duas provas e passar em UMA basta.

    Uma razão mede INTENSIDADE (preço = valor ÷ peso, rendimento = t ÷ ha), e
    intensidade sobre uma base minúscula não é uma medida. Medido em produção
    2026-09-07 no ranking de parceiros do COMEX: o topo de "Preço médio" era o
    **Lesoto com 1 kg** — US$ 11,00 de comércio em toda a história — seguido de Mônaco
    (1.522 kg) e Nauru (600 kg).

    * ``min_abs`` — a base se sustenta sozinha. Um preço é um preço independentemente
      do tamanho do comércio total, então esta prova é ABSOLUTA por natureza.
    * ``min_share`` — a fração é material ao recorte. Resgata quem é pequeno em termos
      absolutos mas relevante num recorte estreito (um NCM, um ano, uma UF), onde o
      absoluto sozinho esvaziaria o ranking.

    Devolve ``(kept, dropped)`` — nunca só ``kept``: quem chama é OBRIGADO a receber os
    descartados para poder nomeá-los na tela (regra do projeto: filtragem invisível é
    proibida). Um piso não configurado é uma prova INEXISTENTE, não uma que todo mundo
    passa; base total ausente ou não-positiva ⇒ não discrimina; e se derrubasse todo
    mundo também não discrimina, e devolver tudo é melhor que uma lista vazia.
    """
    total = sum(f for f in (_finite(r.get(key)) for r in rows) if f is not None)
    provas = []
    if min_share > 0 and total > 0:
        provas.append(lambda r: (ratio_present(r.get(key), total) or 0.0) >= min_share)
    if min_abs > 0:
        provas.append(lambda r: (_finite(r.get(key)) or 0.0) >= min_abs)
    if not provas:
        return list(rows), []
    kept = [r for r in rows if any(p(r) for p in provas)]
    if not kept:
        return list(rows), []
    keptset = {id(r) for r in kept}
    return kept, [r for r in rows if id(r) not in keptset]


def materiality_floor_against_whole(
    rows: list[dict],
    key: str,
    whole_key: str,
    *,
    min_share: float = 0.0,
    min_abs: float = 0.0,
) -> tuple[list[dict], list[dict]]:
    """:func:`materiality_floor` for rows that are not competitors in a ranking but the
    years of ONE scope, each measured against the whole it is part of.

    The same two tests, and passing ONE is enough; an unconfigured test is NON-EXISTENT. The
    first use is the FOB price of a UF in Preço: porteira vs. FOB (v1.108.40): a row is a
    year, ``key`` the weight behind the UF's price and ``whole_key`` what Brazil exported of
    the same agrupamento that year. Two differences from the ranking floor, both deliberate:

    * the relative test divides by each row's OWN whole, never by the sum of the rows. The
      sum of a UF's years is the UF's own history, and a UF that only ever exports a trickle
      would pass against itself;
    * nothing is put back when every row fails. A ranking with nobody left is better shown
      whole; a scope whose every year is a trickle has no price to show, and showing them all
      would be the floor switching itself off in silence. The caller names the dropped rows.

    A row whose whole is absent or not positive cannot prove its share, only its size.
    Returns ``(kept, dropped)``, in the order of ``rows``.
    """
    provas = []
    if min_share > 0:
        provas.append(lambda r: (ratio_present(r.get(key), r.get(whole_key)) or 0.0) >= min_share)
    if min_abs > 0:
        provas.append(lambda r: (_finite(r.get(key)) or 0.0) >= min_abs)
    if not provas:
        return list(rows), []
    kept: list[dict] = []
    dropped: list[dict] = []
    for r in rows:
        (kept if any(p(r) for p in provas) else dropped).append(r)
    return kept, dropped


def mean_present(values: Iterable) -> float | None:
    """Média dos valores PRESENTES, ou ``None`` quando não há nenhum.

    Um ausente não entra nem no numerador nem no denominador — contá-lo como zero
    puxaria a média para baixo com observações que ninguém fez. Média de nada é
    "sem média", não "média zero".
    """
    presentes = [f for f in (_finite(v) for v in values) if f is not None]
    if not presentes:
        return None
    return sum(presentes) / len(presentes)
