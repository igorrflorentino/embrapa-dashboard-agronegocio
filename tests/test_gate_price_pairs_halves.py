"""The gate price sums two surveys — and each enters with BOTH halves or none.

``_gate_price_by_year`` sums PEVS (native extraction) and PAM (crop) because the other side
of the comparison is the customs FOB price, which does not tell productive origin apart. The
sum was right; the pairing was not. ``(ve or 0) + (vc or 0)`` over ``(qe or 0) + (qc or 0)``
accumulates the two halves INDEPENDENTLY: a survey with a quantity and no value enters
with 0 in the numerator and with the whole quantity in the denominator, and what comes out
is not a price — it is a price diluted by production that nobody priced.

Measured in production 2026-09-07: IBGE has no ``val_yearfx_usd`` before 1994 (PEVS from
1986 to 1993, PAM from 1974 to 1993) and the quantity exists in all those years — always
all-or-nothing within the year (1993: 232 of 232 rows in PEVS, 260 of 260 in PAM). Today
those years do not reach the screen because the series is crossed with COMEX, which starts
in 1997: immunity by DATA, not by construction. It is the same shape as COMEX's immunity to
missing weight — and it is what let the sibling defect live in production (v1.70.0).

There is also a second point where absence used to die: pandas' ``sum()`` returns
``0.0`` for an all-NaN group, and a 0.0 is indistinguishable from a measured zero.
Hence the ``min_count=1``.

Since v1.108.13 the pairing goes down to the ROW: the reader returns, per produto and year,
the halves of the mass track (``priced_value_mass`` / ``priced_qty_mass``, the rows with a
value AND a mass) and the value of all rows (``total_value``). The simulations below mimic
the SQL: the halves exist together or are missing together. The proof over the real SQL,
with a row of value and no quantity, is in ``tests/test_cross_prices_same_rows.py``.

Since v1.108.65 PEVS enters as (code, tabela) pairs, read table by table: the code is only
read in the table where the catalog registers it.
"""

from __future__ import annotations

import pandas as pd
import pytest

from embrapa_dashboard.webapi import seam_cross

# The agrupamento's PEVS side: each code with the table the catalog registers it in.
_PEVS = (("3901", "289"),)


def _linha(ano, valor, qtd, valor_total=None):
    """A produto-year row as the reader returns it: the price halves exist only together
    (the same condition in the SQL), and ``total_value`` sums the value of ALL rows — including
    those without a quantity, when ``valor_total`` says so."""
    par = valor is not None and qtd is not None
    return {
        "reference_year": ano,
        "total_value": valor if valor_total is None else valor_total,
        "total_qty_native": qtd,
        "priced_value_mass": valor if par else None,
        "priced_qty_mass": qtd if par else None,
    }


@pytest.fixture
def sem_rede(monkeypatch):
    """Replaces the gateway reader with a hand-made cube, with the value gap in place."""

    def fake(banco, codes, value_column, uf_codes=(), tabela=None):
        assert codes, "o leitor não pode ser chamado com lista de códigos vazia"
        # 1993: quantity yes, value NO (the gap of IBGE's nominal USD).
        # 1994: both halves present.
        linhas = [_linha(1993, None, 100.0), _linha(1994, 500.0, 100.0)]
        if banco == "ibge_pam":  # the crop is bigger, and it is what dilutes if it enters alone
            linhas = [_linha(1993, None, 900.0), _linha(1994, 4500.0, 900.0)]
        return pd.DataFrame(linhas)

    monkeypatch.setattr(seam_cross.gateway, "fetch_product_timeseries", fake)


def test_ano_sem_valor_recusa_em_vez_de_valer_zero(sem_rede):
    preco = seam_cross._gate_price_by_year(_PEVS, ("40124",))
    assert preco[1993].price is None, (
        "um ano em que nenhuma pesquisa tem valor não vale US$ 0,00/kg — não há preço"
    )


def test_ano_completo_continua_sendo_calculado(sem_rede):
    """The refusal must not become a general refusal: the year with both halves has a price."""
    preco = seam_cross._gate_price_by_year(_PEVS, ("40124",))
    # (500 + 4500) US$ ÷ ((100 + 900) t × 1000 kg/t) = 5000 ÷ 1e6 = 0,005 US$/kg
    assert preco[1994].price == pytest.approx(0.005)


def test_uma_pesquisa_sem_valor_nao_dilui_a_outra(monkeypatch):
    """The ASYMMETRIC case — what the pairing exists to prevent.

    PEVS brings both halves; PAM brings only quantity. Without the pairing, PAM's quantity
    thickens the denominator without its value thickening the numerator, and the price
    drops to a tenth of the true one. The anchor here is EXTERNAL to the code: the correct
    price comes from arithmetic done by hand over the fixture.
    """

    def fake(banco, codes, value_column, uf_codes=(), tabela=None):
        if banco == "ibge_pam":
            return pd.DataFrame([_linha(2000, None, 900.0)])
        return pd.DataFrame([_linha(2000, 500.0, 100.0)])

    monkeypatch.setattr(seam_cross.gateway, "fetch_product_timeseries", fake)
    preco = seam_cross._gate_price_by_year(_PEVS, ("40124",))
    # Only the PEVS has both halves: 500 ÷ (100 × 1000) = 0,005 US$/kg.
    assert preco[2000].price == pytest.approx(0.005)
    # If the PAM quantity came in alone: 500 ÷ (1000 × 1000) = 0,0005 — ten times
    # smaller, and indistinguishable from a low market price.
    assert preco[2000].price != pytest.approx(0.0005)


def test_a_soma_do_grupo_todo_ausente_nao_vira_zero(monkeypatch):
    """Guard of the EARLIER point: pandas' `sum()` returns 0.0 for an all-NaN group.

    Without `min_count=1` the absence dies here, and no downstream guard can see it —
    the 0.0 that arrives is no longer distinguishable from a measured zero.
    """

    def fake(banco, codes, value_column, uf_codes=(), tabela=None):
        return pd.DataFrame([_linha(1993, None, 50.0), _linha(1993, None, 50.0)])

    monkeypatch.setattr(seam_cross.gateway, "fetch_product_timeseries", fake)
    por_ano = seam_cross._gate_value_qty_by_year("ibge_pevs", ("3901",))
    for campo in ("priced_value", "priced_qty", "total_value"):
        valor = getattr(por_ano[1993], campo)
        assert pd.isna(valor), f"{campo}: a soma de um grupo inteiramente ausente virou {valor!r}"


def test_o_preco_le_as_metades_pareadas_e_a_cobertura_le_o_total(monkeypatch):
    """The reader's contract since v1.108.13: the price divides the HALVES (the rows with a value
    and a mass), and the value of all rows enters only the coverage.

    The produto-year below summed, in the SQL, 500 of value with 100 t (the rows with both
    measures) and another 125 of value in rows with no quantity (``total_value`` = 625). The
    price is 500 ÷ 100.000 kg = 0,005 US$/kg; what the old code published, ``total_value`` ÷
    quantity, was 625 ÷ 100.000 = 0,00625 — 25% higher. The coverage is 500 ÷ 625 = 80%.
    """

    def fake(banco, codes, value_column, uf_codes=(), tabela=None):
        if banco == "ibge_pam":
            return pd.DataFrame()
        return pd.DataFrame([_linha(2001, 500.0, 100.0, valor_total=625.0)])

    monkeypatch.setattr(seam_cross.gateway, "fetch_product_timeseries", fake)
    ano = seam_cross._gate_price_by_year(_PEVS, ("40124",))[2001]
    assert ano.price == pytest.approx(0.005)
    assert ano.price != pytest.approx(0.00625)
    assert ano.priced_value / ano.total_value == pytest.approx(0.8)
