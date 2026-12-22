"""The visibility gate's key, as the documentation describes it, must match the key that
dbt actually enforces.

This drift really happened: v1.46.5 added `tabela` to `dim_produto_visibility` and to the
predicate that consumes it, the spec in `PLANS/` was updated in the same PR — and
`CLAUDE.md` and `ARCHITECTURE.md` kept saying `(source, code)` for two more versions.
`CLAUDE.md` is the file loaded into the context of every future session, so a wrong line
there does not sit still: it propagates into decisions.

The anchor is the model's own `unique_combination_of_columns` test, in `_core.yml` —
maintained to enforce the view's grain, not for this test. It follows the pattern of
`test_claude_md_ingest_batch.py`, which guards another CLAUDE.md claim against the
registry that decides it.
"""

from __future__ import annotations

import pathlib

import pytest
import yaml

_RAIZ = pathlib.Path(__file__).resolve().parents[1]
_DOCS = ("CLAUDE.md", "ARCHITECTURE.md")


def _chave_imposta_pelo_dbt() -> list[str]:
    """The columns of the `unique_combination_of_columns` of `dim_produto_visibility`."""
    modelos = yaml.safe_load(
        (_RAIZ / "dbt" / "models" / "core" / "_core.yml").read_text(encoding="utf-8")
    )
    for modelo in modelos["models"]:
        if modelo["name"] != "dim_produto_visibility":
            continue
        for teste in modelo.get("tests", []):
            if "dbt_utils.unique_combination_of_columns" in teste:
                return list(
                    teste["dbt_utils.unique_combination_of_columns"]["arguments"][
                        "combination_of_columns"
                    ]
                )
    return []


def test_o_extrator_enxerga_a_chave() -> None:
    """Guards the test below. An extractor that returned an empty list would make the
    substring assertion pass forever — the failure mode this repository has already seen
    five times in sweeps of mine."""
    chave = _chave_imposta_pelo_dbt()

    assert chave, (
        "não achei o unique_combination_of_columns de dim_produto_visibility em "
        "_core.yml — conserte o extrator, NÃO relaxe o teste abaixo"
    )
    assert len(chave) >= 2, f"chave suspeita de tão curta: {chave}"


@pytest.mark.parametrize("doc", _DOCS)
def test_a_documentacao_descreve_a_chave_que_o_dbt_impoe(doc: str) -> None:
    """`CLAUDE.md` and `ARCHITECTURE.md` describe the view by a tuple of columns; it must be
    the one dbt enforces. It does not check prose — it checks that the tuple written in the
    docs holds exactly the same names, in the same order."""
    chave = _chave_imposta_pelo_dbt()
    esperado = f"({', '.join(chave)})"
    texto = (_RAIZ / doc).read_text(encoding="utf-8")

    trechos = [ln for ln in texto.splitlines() if "dim_produto_visibility" in ln]
    assert trechos, f"{doc} não menciona dim_produto_visibility — o teste ficou sem alvo"

    assert any(esperado in ln for ln in trechos), (
        f"{doc} descreve dim_produto_visibility sem a chave que o dbt impõe "
        f"({esperado}). Linhas encontradas:\n  " + "\n  ".join(t.strip()[:150] for t in trechos)
    )
