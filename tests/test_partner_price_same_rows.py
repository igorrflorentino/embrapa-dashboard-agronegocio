"""The price per partner divides value by weight, and the two halves must cover the SAME rows.

COMTRADE publishes rows with a value and NO net weight: the reporter recorded the
transaction without a quantity. Summing ALL the value against the weight of only part of
those rows does not produce a price; it produces the price inflated by the fraction left
out of the denominator.

Measured in production 2026-09-07 (``serving.serving_comtrade_annual``): 79.528 rows (3,87%)
without weight, carrying 3,83% of the value. In the *madeira* agrupamento the effect was not
a rounding error but a swapped answer: **five of the top ten** of the price ranking were
artifacts of the very gap they measured:

    Guam                  6th  US$ 1,251/kg   →  41st  US$ 0,567/kg   (+121%, 54,7% no weight)
    Oceania, nep          2nd  US$ 1,567/kg   →  13th  US$ 0,715/kg   (+119%, 54,4% no weight)
    São Tomé e Príncipe   3rd  US$ 1,461/kg   →  14th  US$ 0,682/kg   (+114%, 53,3% no weight)

The ranking exists to answer "who pays most per kilo" and was answering "who reports weight
for the smallest slice of what it trades". COMEX is immune by DATA, not by construction
(zero rows without weight), and that is precisely why the guard has to be on the SQL: the day
MDIC publishes a row without weight, the wrong formula starts lying again on its own.
"""

from __future__ import annotations

from embrapa_dashboard.serving import sql as sqlmod

# EXTERNAL ANCHOR: what the function RETURNS, not what the module thinks it returns.
_SQL, _ = sqlmod.trade_by_partner(
    "projeto.serving.serving_comtrade_annual",
    partner_code_column="partner_iso_a3",
    partner_name_column="partner_name",
    code_column="cmd_code",
)


def _projecoes() -> dict[str, str]:
    """alias → the expression that produces it, cut out of the ``select`` list.

    A regex of the ``(.+?) as <alias>`` kind looks like it solves this and does not: it
    matches from the ``select`` and returns the whole list, so EVERY assertion about "what
    is in the numerator" passes, because everyone's numerator contains everything. (That is
    what this file did in its first version: green on three assertions about the wrong
    text.) Here the list is really scanned: comments out, top-level commas separating the
    fields, parentheses counted.
    """
    corpo = _SQL.split("select", 1)[1].split("from `", 1)[0]
    limpo = " ".join(linha.split("--")[0] for linha in corpo.splitlines())
    campos, atual, prof = [], [], 0
    for ch in limpo:
        if ch == "(":
            prof += 1
        elif ch == ")":
            prof -= 1
        if ch == "," and prof == 0:
            campos.append("".join(atual))
            atual = []
        else:
            atual.append(ch)
    campos.append("".join(atual))
    saida: dict[str, str] = {}
    for campo in campos:
        expr, _, alias = " ".join(campo.split()).rpartition(" as ")
        if expr:
            saida[alias.strip()] = expr.strip()
    return saida


def _linha_do(alias: str) -> str:
    projecoes = _projecoes()
    assert alias in projecoes, (
        f"o SQL de trade_by_partner não produz {alias!r} — produz {sorted(projecoes)}"
    )
    return projecoes[alias]


def test_o_extrator_recorta_um_campo_de_cada_vez():
    """A guard on the instrument itself: without it the tests below measure the whole list."""
    assert _linha_do("total_weight_kg") == "sum(net_weight_kg)"
    assert "exp_value" not in _linha_do("total_value")


def test_o_denominador_do_preco_e_o_peso_de_quem_tem_valor():
    """The summed weight, but only where there is a VALUE (v1.78.0).

    The uncorrected euro is missing before 1999, and COMEX starts in 1997: with the weight
    of 1997–1998 in the denominator and the value only from 1999 on, the price of every old
    partner would come out cheapened. The two halves are conditioned on each other.
    """
    assert "sum(if(val_yearfx_usd is null, null, net_weight_kg))" in _linha_do("price_per_kg")


def test_o_numerador_do_preco_ignora_a_linha_sem_peso():
    """The heart of the defect: a raw `sum(val_yearfx_usd)` in the numerator.

    The assertion does not look for a memorized text; it requires the numerator expression
    to CONDITION the value on the presence of weight. Any form that does so passes; the form
    that sums the whole value does not.
    """
    numerador = _linha_do("price_per_kg")
    # Cuts out what is INSIDE safe_divide, before the comma that separates it from the weight.
    dentro = numerador.split("safe_divide(", 1)[1]
    primeiro = dentro.split(", sum(if(", 1)[0]
    assert "net_weight_kg is null" in primeiro, (
        f"o numerador do preço soma valor de linhas que não entram no denominador: {primeiro!r}"
    )


def test_a_cobertura_viaja_junto_para_a_tela():
    """Without `priced_value` the number stays right and MUTE.

    A price resting on 56% of the partner's trade is a legitimate price of a PART, and the
    project's rule forbids showing a value computed over a subset without saying which.
    """
    expr = _linha_do("priced_value")
    assert "net_weight_kg is null" in expr and "val_yearfx_usd" in expr


def test_o_valor_total_continua_inteiro():
    """The correction must not shrink the Capital ranking.

    `total_value` answers "how much was traded" and the row without weight did trade for
    real: it leaves the PRICE for lacking a denominator, not the value.
    """
    assert _linha_do("total_value") == "sum(val_yearfx_usd)"
