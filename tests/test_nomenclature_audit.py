"""The classifier for the register of divergences in the trade nomenclatures.

COMEX and COMTRADE carry no description in the data: the MDIC file has code and numbers, and
so does the COMTRADE Bronze. The name the researcher reads is an editorial artifact of this
repository, so the policy (2026-08-29) is: use the full text of the nomenclature and
REGISTER every divergence against the MDIC display field.

What is tested here are the pure functions (the network stays in the script, run by hand):
the degraded-text detector and the classifier. Getting the detector wrong is the real risk:
it is what keeps `Outs.painéis` from taking the place of a good label.
"""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

import pytest

_CAMINHO = Path(__file__).resolve().parents[1] / "scripts/audit_nomenclature_seeds.py"
_spec = importlib.util.spec_from_file_location("audit_nomenclature_seeds", _CAMINHO)
_mod = importlib.util.module_from_spec(_spec)
sys.modules[_spec.name] = _mod
_spec.loader.exec_module(_mod)


@pytest.mark.parametrize(
    "texto",
    [
        'Painéis de particul."waferboard", etc.em bruto',  # aspas + ponto colado
        "Outs.painéis de fibras de madeira",  # classic MDIC abbreviation
        "n/trab.mecan.d>0.8g/cm3",
        "Lenha",  # too short to identify a product
    ],
)
def test_detecta_texto_degradado(texto: str) -> None:
    assert _mod._degradado(texto)


@pytest.mark.parametrize(
    "texto",
    [
        "Madeira de coníferas, em bruto",
        "Purês e pastas, cozidos, de açaí (Euterpe oleracea)",
        "Dormentes de madeira, para vias férreas ou semelhantes, não impregnados",
        "Óleo de soja, refinado",  # missing period; short but plausible
    ],
)
def test_nao_acusa_texto_bom(texto: str) -> None:
    assert not _mod._degradado(texto)


def test_ponto_seguido_de_MAIUSCULA_ou_espaco_nao_e_abreviacao() -> None:
    """The detector looks for a period glued to a LOWERCASE letter. `Espécie. Outra` and
    `Fagus spp.` are normal prose and must not be flagged: a false positive here would
    reclassify a good label as degraded and get it rewritten."""
    assert not _mod._degradado("Madeira de faia (Fagus spp.), em bruto, mesmo descascada")
    assert not _mod._degradado("Uma frase. Outra frase completa aqui")


def test_classifica_cada_caso_no_seu_balde() -> None:
    assert _mod._classe("qualquer coisa", "") == "ausente no MDIC"
    assert _mod._classe("Madeira em bruto, tratada", "Outs.madeira") == "oficial abreviado"
    assert _mod._classe("Purês e pastas, cozidos, de açaí", "Purês de açaí") == "nosso mais pleno"
    assert _mod._classe("Bananas frescas", "Bananas-da-terra, secas") == "procedência distinta"


def test_registro_committado_tem_as_quatro_classes_e_os_dois_seeds() -> None:
    """Guards the artifact, not just the generator: an empty or truncated register would go
    unnoticed, and it is the answer to 'where did this text come from?'."""
    doc = (Path(__file__).resolve().parents[1] / "docs/nomenclatura_divergencias.md").read_text(
        encoding="utf-8"
    )
    assert "comex_ncm" in doc and "comtrade_hs" in doc
    assert "oficial abreviado" in doc and "nosso mais pleno" in doc
    # The case that motivated the policy: the MDIC gives the code "outros" the description of its
    # sibling.
    assert "15079019" in doc


# ── the guarantee of the SIDRA prefix ─────────────────────────────────────────
# The dbt test assert_sidra_prefix_strip_is_lossless checks the property in the DATA, and so
# it passes with any pattern as long as every SIDRA value is a numeric ordinal —
# an injection proved it. It flags SIDRA changing shape; it does not flag the pattern
# being LOOSENED. This is the other half: it pins the pattern itself.
_SILVERS = [
    "dbt/models/silver/silver_ibge_pevs.sql",
    "dbt/models/silver/silver_ibge_silvicultura.sql",
]


@pytest.mark.parametrize("modelo", _SILVERS)
def test_o_prefixo_removido_e_ancorado_a_digitos(modelo: str) -> None:
    """`^[0-9]+(?:\\.[0-9]+)*\\s-\\s` matches only an ordinal. The previous pattern,
    `^([^-]+)\\s-\\s`, removed ANY prefix without a hyphen: "Açaí - fruto" became "fruto".
    Informative text cannot match [0-9.]+, so the loss is impossible by construction, as
    long as nobody swaps the pattern back."""
    sql = (Path(__file__).resolve().parents[1] / modelo).read_text(encoding="utf-8")
    assert r"r'^[0-9]+(?:\.[0-9]+)*\s-\s'" in sql, f"{modelo}: padrão do prefixo afrouxou"
    assert r"r'^([^-]+)\s-\s'" not in sql, f"{modelo}: voltou o padrão que comia texto"


@pytest.mark.parametrize("modelo", _SILVERS)
def test_so_o_prefixo_e_removido_da_descricao(modelo: str) -> None:
    """Any second removal on the same column would go unnoticed by the test above, which
    only checks the ordinal pattern."""
    sql = (Path(__file__).resolve().parents[1] / modelo).read_text(encoding="utf-8")
    linha = next(x for x in sql.split("\n") if "as product_description" in x)
    assert linha.count("regexp_replace") == 1, f"{modelo}: mais de uma remoção na descrição"
    assert "substr" not in linha and "left(" not in linha.lower(), f"{modelo}: corte de string"


def test_o_registro_explica_a_classe_ausente_no_mdic() -> None:
    """`ausente no MDIC` looks like a gap and is not: the MDIC table covers the HS of the
    BRAZILIAN nomenclature, and COMTRADE is world trade over a 25-year window. Without this
    note, a future maintainer would hunt for entries that do not exist; the three cases
    (retired, current-but-unused-by-Brazil, seed with no data) must be named in the document."""
    doc = (Path(__file__).resolve().parents[1] / "docs/nomenclatura_divergencias.md").read_text(
        encoding="utf-8"
    )
    assert "440331" in doc and "440714" in doc, "faltam os exemplos que ancoram a nota"
    assert "não é defeito nem lacuna a preencher" in doc.lower()
    assert "assert_trade_codes_have_a_description" in doc, "falta apontar quem guarda o converso"
