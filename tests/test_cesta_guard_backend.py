"""The server never says "cesta": the Python half of `frontend/src/ui/cestaGuard.test.js`.

The basket (cesta) is the set of products the researcher chose, and the screen may name it only
where one narrows the banco's products: `applyFilters.basketNarrows`, a flag only the client
has. A text the server sends is the same with a basket or without, so a "cesta" from here names
a basket nobody chose whenever there is none. Until 2026-12-12 the view registry's mirror
(`webapi/registries.py`) said "cesta de produtos", "valor e quantidade da cesta" and
"participação na cesta". A text that depends on the basket belongs in the client, under that
flag; one that does not names what it is about (the products, the recorte).

Same extraction as the editorial sweep (`tests/test_editorial_guard.py`): every string constant
with a Portuguese marker, outside docstrings and SQL, in `webapi/` and `serving/`.
"""

from __future__ import annotations

import re

import pytest

from tests.test_editorial_guard import _texto_do_backend, extrair_texto

# The word, not "cestaria" (a product's name, another word); the SPA sweep's rule.
CESTA = re.compile(r"(?<!\w)cestas?(?!\w)", re.IGNORECASE)

# (file relative to the repo, literal excerpt, reason). Empty: no server text needs the word.
PERMITIDOS: list[tuple[str, str, str]] = []


def _findings(lines: list[tuple[str, int, str]]) -> list[tuple[str, int, str]]:
    return [line for line in lines if CESTA.search(line[2])]


def _allowed(finding: tuple[str, int, str]) -> bool:
    return any(finding[0] == arquivo and trecho in finding[2] for arquivo, trecho, _ in PERMITIDOS)


def test_no_server_text_says_cesta() -> None:
    bad = [f for f in _findings(_texto_do_backend()) if not _allowed(f)]
    assert not bad, (
        "the server cannot tell whether a basket narrows the banco (the client's basketNarrows):\n"
        + "\n".join(f"  {a}:{n}: {t}" for a, n, t in bad)
    )


def test_permitidos_have_a_reason_and_are_not_stale() -> None:
    found = _findings(_texto_do_backend())
    for arquivo, trecho, razao in PERMITIDOS:
        assert len(razao) >= 60, f"{arquivo}: '{trecho}' needs a reason"
        stale = not any(f[0] == arquivo and trecho in f[2] for f in found)
        assert not stale, f"stale: {arquivo} '{trecho}'"


@pytest.mark.parametrize(
    "code",
    [
        'HINT = "cesta de produtos"',
        'DESC = ("Séries históricas de valor e quantidade da cesta, segregadas por "\n'
        '        "família de unidades.")',
        'x = f"Nenhum produto da cesta tem valor em {ano}."',
        'NOTA = "As cestas mistas não somam quantidades."',
    ],
)
def test_flags(code: str) -> None:
    assert _findings(extrair_texto(code, "x.py"))


@pytest.mark.parametrize(
    "code",
    [
        'NOME = "Obras de cestaria e outros artefatos de matérias para entrançar"',
        'def f():\n    """A cesta de produtos do pesquisador."""\n',
        'log.info("cesta param ignored for the whole banco")',
        'HINT = "conjunto de produtos"',
    ],
)
def test_passes(code: str) -> None:
    assert not _findings(extrair_texto(code, "x.py"))
