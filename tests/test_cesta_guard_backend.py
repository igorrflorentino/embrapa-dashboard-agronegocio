"""The server never says "cesta": the Python half of `frontend/src/ui/cestaGuard.test.js`.

The basket (cesta) is the set of products the researcher chose, and the screen may name it only
where one narrows the banco's products: `applyFilters.basketNarrows`, a flag only the client
has. A text the server sends is the same with a basket or without, so a "cesta" from here names
a basket nobody chose whenever there is none. Until 2026-12-12 the view registry's mirror
(`webapi/registries.py`) said "cesta de produtos", "valor e quantidade da cesta" and
"participação na cesta". A text that depends on the basket belongs in the client, under that
flag; one that does not names what it is about (the products, the recorte).

Same extraction as the editorial sweep (`tests/test_editorial_guard.py`): every string constant
with a Portuguese marker, outside docstrings and SQL, in `webapi/` and `serving/`. And the same
permission rule: an entry exempts only the words inside its excerpt, and another "cesta" in the
same text still fails (until v1.108.83 the entry exempted the whole text).
"""

from __future__ import annotations

import re

import pytest

from tests.test_editorial_guard import Violacao, _cobre, _texto_do_backend, extrair_texto

# The word, not "cestaria" (a product's name, another word); the SPA sweep's rule.
CESTA = re.compile(r"(?<!\w)cestas?(?!\w)", re.IGNORECASE)

# (file relative to the repo, literal excerpt, reason). Empty: no server text needs the word.
PERMITIDOS: list[tuple[str, str, str]] = []


def _findings(lines: list[tuple[str, int, str]]) -> list[Violacao]:
    """One finding per word, with its span: an entry for one leaves the others standing."""
    return [
        Violacao(arquivo, n, texto, m.start(), m.group(0), 'the word "cesta"')
        for arquivo, n, texto in lines
        for m in CESTA.finditer(texto)
    ]


def _allowed(v: Violacao, permitidos: list[tuple[str, str, str]] = PERMITIDOS) -> bool:
    """Whether an entry covers the word: same file, and the word inside one occurrence of the
    excerpt (the editorial sweep's ``_cobre``)."""
    return any(_cobre(p, v) for p in permitidos)


def _live(permissao: tuple[str, str, str], found: list[Violacao]) -> bool:
    """An entry is live while it covers a word, not while its excerpt merely occurs."""
    return any(_cobre(permissao, v) for v in found)


def test_no_server_text_says_cesta() -> None:
    bad = [f for f in _findings(_texto_do_backend()) if not _allowed(f)]
    assert not bad, (
        "the server cannot tell whether a basket narrows the banco (the client's basketNarrows):\n"
        + "\n".join(f"  {v.arquivo}:{v.n} [{v.achado}]: {v.texto}" for v in bad)
    )


def test_permitidos_have_a_reason_and_are_not_stale() -> None:
    found = _findings(_texto_do_backend())
    for permissao in PERMITIDOS:
        arquivo, trecho, razao = permissao
        assert len(razao) >= 60, f"{arquivo}: '{trecho}' needs a reason"
        assert _live(permissao, found), f"stale (no word inside the excerpt): {arquivo} '{trecho}'"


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


# ── The permissions, on texts built here (the list above is empty) ──────────────


def test_an_entry_exempts_only_the_words_inside_its_excerpt() -> None:
    texto = "Cesta: o que soma essa cesta, e não outra cesta"
    vs = _findings([("x.py", 1, texto)])
    assert [(v.achado, v.inicio) for v in vs] == [
        ("Cesta", 0),
        ("cesta", texto.index("cesta")),
        ("cesta", texto.rindex("cesta")),
    ]
    entrada = ("x.py", "soma essa cesta", "")
    assert [v.inicio for v in vs if not _allowed(v, [entrada])] == [0, texto.rindex("cesta")]


def test_an_entry_cesta_covers_that_word_and_never_a_lowercase_one_beside_it() -> None:
    texto = "Cesta mista: a cesta não soma quantidades"
    vs = _findings([("x.py", 1, texto)])
    assert [v.achado for v in vs if not _allowed(v, [("x.py", "Cesta", "")])] == ["cesta"]


def test_an_entry_for_another_file_or_an_excerpt_that_cuts_the_word_covers_nothing() -> None:
    (v,) = _findings([("x.py", 1, "o valor da cesta")])
    assert not _allowed(v, [("y.py", "o valor da cesta", "")])
    assert not _allowed(v, [("x.py", "o valor da ces", "")])
    assert _allowed(v, [("x.py", "da cesta", "")])


def test_an_entry_whose_excerpt_holds_no_word_is_stale() -> None:
    vs = _findings([("x.py", 1, "Todos os produtos da cesta")])
    assert not _live(("x.py", "Todos os produtos", ""), vs)
    assert _live(("x.py", "da cesta", ""), vs)
