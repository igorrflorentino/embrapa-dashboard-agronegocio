"""A seed description has to make sense ALONE.

The NCM/SH tables are hierarchical: the row of an SH6 inherits its meaning from the parent
heading, and alone it reads as `"- Outras, de coníferas"`, which is exactly what 36 rows of
chapter 44 showed on the Cadastro de produtos screen (2026-08-29). The text was not
truncated: it was complete and still unintelligible, because it came from a hierarchical
source without the parent. The COMEX seed never had the problem (0 of 263); the COMTRADE one
had 36 of 235, all from chapter 44, the most recent to enter, of a different provenance from
the other 199.

The second test guards against the cure being worse than the disease: the MDIC table
abbreviates some rows to fit the field (`Outs.painéis`, `n/trab.mecan.`, `recob.placas`), and
copying them blindly would have degraded 9 labels. Where the official text came that way, it
was COMPOSED with the parent heading instead of replaced.
"""

from __future__ import annotations

import csv
import re
from pathlib import Path

import pytest

_SEEDS = Path(__file__).resolve().parents[1] / "dbt/seeds"
_ARQUIVOS = [("comtrade_hs.csv", "description"), ("comex_ncm.csv", "ncm_description")]


def _linhas(arquivo: str) -> list[dict]:
    with (_SEEDS / arquivo).open(encoding="utf-8") as f:
        return list(csv.DictReader(f))


@pytest.mark.parametrize("arquivo,coluna", _ARQUIVOS)
def test_nenhuma_descricao_e_fragmento_hierarquico(arquivo: str, coluna: str) -> None:
    """A leading `-` / `--` is the nomenclature's level marker, not part of the name."""
    frag = [r for r in _linhas(arquivo) if r[coluna].lstrip().startswith("-")]
    assert not frag, f"{arquivo}: {len(frag)} fragmento(s) — ex.: {frag[:3]}"


@pytest.mark.parametrize("arquivo,coluna", _ARQUIVOS)
def test_nenhuma_descricao_vem_abreviada_da_tabela_oficial(arquivo: str, coluna: str) -> None:
    """A period glued to a lowercase letter (`Outs.painéis`, `n/trab.mecan.`) is the mark of
    a text forcibly shortened by the MDIC: machine-readable, not researcher-readable."""
    maus = [r for r in _linhas(arquivo) if re.search(r"\.[a-zà-ú]", r[coluna])]
    assert not maus, f"{arquivo}: {len(maus)} descrição(ões) abreviada(s) — ex.: {maus[:3]}"


@pytest.mark.parametrize("arquivo,coluna", _ARQUIVOS)
def test_o_varredor_enxerga_as_descricoes(arquivo: str, coluna: str) -> None:
    """Guards the tests above: a CSV read wrong (renamed column, swapped separator) would
    return zero rows and make both pass forever."""
    linhas = _linhas(arquivo)
    assert len(linhas) > 200
    assert all(r[coluna].strip() for r in linhas), "há descrição vazia no seed"
