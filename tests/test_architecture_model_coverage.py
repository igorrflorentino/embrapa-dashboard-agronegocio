"""Every dbt model must appear in ARCHITECTURE.md.

`tests/test_doc_file_references.py` pins the FORWARD direction: a path cited in a doc must
exist. What escapes is the INVERSE — a file that exists and that no doc mentions. That is
how `silver_ibge_silvicultura.sql` was left out: it came in on 2026-08-29 with a Silver
model, a Bronze table and a discriminating column in Gold, and ARCHITECTURE's folder tree
kept listing three IBGE models where there were four. A reader of the doc would conclude
that PEVS has only one half.

Renaming or removing a test fails loudly (the import breaks); ADDING a model fails nowhere
— the doc just becomes incomplete, silently. This test is the alarm that was missing.

It does not demand a good description, only the MENTION: judging prose cannot be automated,
but the absence of the name is unambiguous and is what actually happens.
"""

from __future__ import annotations

from pathlib import Path

import pytest

_RAIZ = Path(__file__).resolve().parents[1]
_ARCH = (_RAIZ / "ARCHITECTURE.md").read_text(encoding="utf-8")
_CAMADAS = ("silver", "gold", "serving", "core")


def _modelos(camada: str) -> list[str]:
    return sorted(p.stem for p in (_RAIZ / f"dbt/models/{camada}").glob("*.sql"))


@pytest.mark.parametrize("camada", _CAMADAS)
def test_todo_modelo_dbt_aparece_no_architecture(camada: str) -> None:
    ausentes = [m for m in _modelos(camada) if m not in _ARCH]
    assert not ausentes, (
        f"modelo(s) de {camada}/ fora do ARCHITECTURE.md: {ausentes} — "
        "acrescente na árvore de pastas (a menção basta)"
    )


@pytest.mark.parametrize("camada", _CAMADAS)
def test_o_varredor_enxerga_os_modelos(camada: str) -> None:
    """Guards the test above: a wrong path would return zero models and make it pass
    forever — five sweeps of mine were wrong before the repository was."""
    assert len(_modelos(camada)) >= 5, f"nenhum modelo encontrado em dbt/models/{camada}/"
