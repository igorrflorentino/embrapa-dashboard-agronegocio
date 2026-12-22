"""The list of NULLABLE contract fields, kept in two places and checked here.

The `absenceGuard.test.js` sweep looks for raw arithmetic over the fields the serializer
may emit as `None`. It has to know WHICH ones those are, and that list is a copy: Python
decides, JS sweeps. A copy nobody checks rots in silence, and the way it rots is the worst
possible: a new serializer emits a nullable field, the sweep does not know it, and the next
`null * fator` goes unseen.

This file derives the list from Python (every dictionary key whose value comes out of a
function that returns ``None``: ``_measure``, ``_measure_scaled``, ``_yield``,
``ratio_present``, ``pct_present``, ``mean_present``, ``present``, ``scale_present``) and
requires the JS to declare exactly the same ones.

The derivation reads the code's TREE, not its text (v1.108.10). Until then it was a regex over
the form ``"chave": funcao(...)``, and the per-product series wrote ``"q": q``, with ``q``
coming from ``_measure_scaled`` two lines above. ``q`` had been nullable since v1.108.8 and the
sweep did not know: the per-product CSV wrote 0 in a year with no quantity (``(d.q || 0)``),
in the exact form the sweep exists to fail. Now a key is also nullable when its value is a
NAME assigned, in the same function, from one of those calls.
"""

from __future__ import annotations

import ast
import re
from pathlib import Path

_RAIZ = Path(__file__).resolve().parents[1]
_WEBAPI = _RAIZ / "src" / "embrapa_dashboard" / "webapi"
_JS = _RAIZ / "frontend" / "src" / "ui" / "absenceGuard.test.js"

# The functions that preserve absence by returning None. A key whose value comes out of any one of
# them may reach the JS as `null`. `present` and `scale_present` came in v1.108.40, when the
# per-level weight of Valor agregado (`w`) started coming out of `scale_present`: until then no
# contract key came out of them, and the list was not needed. `_coeficiente` came in v1.108.41: it
# is the single rule of the export coefficient (seam_cross), through which the `coefPct` of the
# per-UF row and of the total now comes out, and it returns None where there is no coefficient.
_FUNCOES = frozenset({"_measure", "_measure_scaled", "_yield", "_coeficiente"})
_METODOS = frozenset(
    {
        ("measures", "ratio_present"),
        ("measures", "pct_present"),
        ("measures", "mean_present"),
        ("measures", "present"),
        ("measures", "scale_present"),
    }
)


def _anulavel(expr: ast.expr | None) -> bool:
    """The value OF THE EXPRESSION ITSELF may be None: a nullable call, or one of the branches
    of ``a if c else b``.

    Only the top counts. A list built with a nullable call INSIDE (``[{"v": _measure(x)}
    for x in linhas]``) is not nullable: what is nullable is each item's ``"v"``, which the
    derivation already catches in the inner dictionary. Looking at the whole expression made
    ``series``, ``levels`` and ``products`` enter the list.
    """
    if isinstance(expr, ast.IfExp):
        return _anulavel(expr.body) or _anulavel(expr.orelse)
    if not isinstance(expr, ast.Call):
        return False
    f = expr.func
    if isinstance(f, ast.Name):
        return f.id in _FUNCOES
    return (
        isinstance(f, ast.Attribute)
        and isinstance(f.value, ast.Name)
        and (f.value.id, f.attr) in _METODOS
    )


def _chaves(dicionario: ast.Dict, anulavel) -> set[str]:
    return {
        k.value
        for k, v in zip(dicionario.keys, dicionario.values, strict=True)
        if isinstance(k, ast.Constant) and isinstance(k.value, str) and anulavel(v)
    }


def _campos_de(texto: str) -> set[str]:
    """The contract keys a module may emit as null.

    Two forms: ``"chave": funcao(...)`` in any dictionary, and ``"chave": nome`` when
    ``nome`` receives, in the same function, the value of a nullable call. A local variable
    alone never enters (that is how ``m``, the temporary of ``_measure_scaled``, got into the
    list when the regex accepted ``nome = funcao(...)``): only one that reaches a key.
    """
    arvore = ast.parse(texto)
    campos: set[str] = set()
    for no in ast.walk(arvore):
        if isinstance(no, ast.Dict):
            campos |= _chaves(no, _anulavel)
    for funcao in ast.walk(arvore):
        if not isinstance(funcao, (ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        locais = {
            alvo.id
            for no in ast.walk(funcao)
            if isinstance(no, (ast.Assign, ast.AnnAssign)) and _anulavel(no.value)
            for alvo in (no.targets if isinstance(no, ast.Assign) else [no.target])
            if isinstance(alvo, ast.Name)
        }
        if not locais:
            continue
        for no in ast.walk(funcao):
            if isinstance(no, ast.Dict):
                campos |= _chaves(
                    no, lambda v, nomes=locais: isinstance(v, ast.Name) and v.id in nomes
                )
    return campos


def _campos_do_python() -> set[str]:
    campos: set[str] = set()
    for arquivo in _WEBAPI.glob("*.py"):
        campos |= _campos_de(arquivo.read_text(encoding="utf-8"))
    return campos


def _campos_do_js() -> set[str]:
    texto = _JS.read_text(encoding="utf-8")
    m = re.search(r"const CAMPOS_ANULAVEIS = \[([^\]]*)\]", texto, re.S)
    assert m, "CAMPOS_ANULAVEIS sumiu de absenceGuard.test.js"
    return set(re.findall(r"'([A-Za-z_][A-Za-z0-9_]*)'", m.group(1)))


def test_a_lista_do_js_cobre_todo_campo_anulavel_do_python():
    py, js = _campos_do_python(), _campos_do_js()
    faltando = py - js
    assert not faltando, (
        "campos que o serializer pode emitir NULOS e a varredura do frontend não conhece "
        f"— acrescente-os a CAMPOS_ANULAVEIS em absenceGuard.test.js: {sorted(faltando)}"
    )


def test_a_lista_do_js_nao_inventa_campos():
    """The opposite matters too: one field too many makes the sweep flag legitimate
    arithmetic, and the allowlist grows to silence noise, which is how a sweep stops being
    taken seriously."""
    py, js = _campos_do_python(), _campos_do_js()
    sobrando = js - py
    assert not sobrando, (
        "campos em CAMPOS_ANULAVEIS que nenhum serializer emite por função anulável "
        f"— remova-os ou aponte de onde vêm: {sorted(sobrando)}"
    )


def test_a_derivacao_encontra_algo():
    """Guard of the deriver itself: if the analysis breaks, the two tests above pass
    comparing two empty sets, green over nothing."""
    py = _campos_do_python()
    assert len(py) >= 6, f"a derivação do Python achou pouca coisa: {sorted(py)}"
    # Concrete anchors: the fields that produced a measured defect.
    for esperado in ("v", "value", "yieldKgHa", "coefPct"):
        assert esperado in py, f"{esperado!r} deveria ser derivado do Python"
    # The per-product series: `q` reaches the dictionary through a local variable, and that is what
    # the regex did not see (v1.108.8); the two halves of the price arrive the same way (v1.108.10).
    for esperado in ("q", "vPriced", "qPriced"):
        assert esperado in py, f"{esperado!r} chega por variável local e tem de ser derivado"


def test_a_derivacao_segue_a_variavel_local_ate_a_chamada():
    """The form that escaped: the call on one line, the key on the next."""
    amostra = (
        "def serie(r, trilha):\n"
        "    if trilha:\n"
        "        q = _measure_scaled(r.q_mass, 1e3)\n"
        "    else:\n"
        "        q = None\n"
        "    total = len(r)\n"
        '    return {"q": q, "n": total}\n'
    )
    assert _campos_de(amostra) == {"q"}


def test_a_derivacao_nao_toma_o_recipiente_pelo_conteudo():
    """A list built with nullable calls inside is not nullable; each item's field is.

    Without this distinction, ``series``, ``levels`` and ``products`` entered the list, and the
    frontend sweep would start failing arithmetic over containers that never arrive null.
    """
    amostra = (
        "def pontos(linhas):\n"
        '    serie = [{"v": _measure(x)} for x in linhas]\n'
        '    return {"series": serie, "talvez": measures.ratio_present(1, 2) if linhas else 0}\n'
    )
    assert _campos_de(amostra) == {"v", "talvez"}
