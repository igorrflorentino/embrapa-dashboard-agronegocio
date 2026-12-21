"""dbt_project.yml and config.py declare the same defaults twice, and nothing derives one
from the other.

Each ``env_var('NAME', 'default')`` in dbt_project.yml reads an environment key that
``config.Settings`` also declares, with a default of its own. A key set in the environment
reaches both sides. A key left unset falls back to each FILE's default, so a default changed
in one file alone splits the pipeline: the ingestion (Python) fetches one SIDRA table or
series and the transforms (dbt) stamp or filter another. Nothing fails. A wrong variable or
series code empties a Gold column; a wrong table id stamps the wrong produto identity
(CLAUDE.md calls the inflation and foreign-deflator codes a NAME coupling, and notes that
``embrapa doctor`` reads only config.py's side).

The SIDRA variable codes that dbt pins as literals (``pam_variable_*``, ``ppm_variable_*``)
are the same coupling one step removed: a code dbt pivots that the ingestion does not fetch
comes out as an empty Gold column, with no error anywhere.

Until this file, every one of these pairs matched by hand (20 env keys, 8 variable codes).
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest
import yaml

from embrapa_dashboard import doctor
from embrapa_dashboard.config import Settings

_REPO = Path(__file__).resolve().parents[1]
_DBT_PROJECT = _REPO / "dbt" / "dbt_project.yml"

# An env_var() call inside a Jinja expression, with its optional quoted default.
_ENV_VAR = re.compile(r"env_var\(\s*'([A-Za-z0-9_]+)'\s*(?:,\s*'([^']*)'\s*)?\)")


def _strings(node) -> list[str]:
    """Every string value in the parsed YAML, depth first. Parsing (instead of reading the
    text) keeps the extractor off the comments, which quote env_var() calls as examples."""
    if isinstance(node, str):
        return [node]
    if isinstance(node, dict):
        return [s for v in node.values() for s in _strings(v)]
    if isinstance(node, list):
        return [s for v in node for s in _strings(v)]
    return []


def _dbt_project() -> dict:
    return yaml.safe_load(_DBT_PROJECT.read_text(encoding="utf-8"))


def _dbt_env_vars() -> dict[str, str | None]:
    """{ENV NAME: dbt default (None when the call has none)} over the whole project file."""
    found: dict[str, str | None] = {}
    for value in _strings(_dbt_project()):
        for m in _ENV_VAR.finditer(value):
            found.setdefault(m.group(1), m.group(2))
    return found


def _settings_field(env_name: str):
    """The Settings field that reads ``env_name``: its alias when it declares one, else its
    own name (Settings has no env prefix and is case-insensitive)."""
    for field_name, field in Settings.model_fields.items():
        alias = field.validation_alias if isinstance(field.validation_alias, str) else None
        if (alias or field_name).lower() == env_name.lower():
            return field_name, field
    return None, None


_ENV_VARS = sorted(_dbt_env_vars().items())


def _codes(raw: str) -> set[str]:
    return {c.strip() for c in raw.split(",") if c.strip()}


def _settings_default(field_name: str) -> str:
    return str(Settings.model_fields[field_name].get_default(call_default_factory=True))


def test_the_extractor_sees_the_env_vars() -> None:
    """A broken extractor would make every test below pass vacuously."""
    names = dict(_ENV_VARS)
    assert len(names) >= 20, f"only {len(names)} env_var() calls found: fix the extractor"
    assert names.get("IBGE_TABLE_ID") == "289"
    assert names.get("FOREIGN_INFLATION_HICP_CODE") == "HICP.M.U2.N.000000.4D0.INX"


@pytest.mark.parametrize(("env_name", "dbt_default"), _ENV_VARS, ids=[n for n, _ in _ENV_VARS])
def test_dbt_env_var_default_matches_settings(env_name: str, dbt_default: str | None) -> None:
    field_name, _ = _settings_field(env_name)
    assert field_name, (
        f"dbt_project.yml reads env {env_name!r}, which config.Settings does not declare: "
        "the ingestion cannot see the value the transforms use"
    )
    if dbt_default is None:
        pytest.skip(f"{env_name} has no default in dbt_project.yml (dbt fails loudly if unset)")
    python_default = _settings_default(field_name)
    assert python_default == dbt_default, (
        f"{env_name}: dbt_project.yml defaults to {dbt_default!r}, config.py to "
        f"{python_default!r}. With the key unset, ingestion and transforms disagree "
        "silently. Change both files together."
    )


def test_pam_variable_codes_match_ingestion_and_doctor() -> None:
    """The five PAM variables dbt pivots (``pam_variable_*``) are exactly the ones config.py
    ingests by default, and the ones ``embrapa doctor`` requires."""
    dbt_vars = _dbt_project()["vars"]
    pivoted = {str(v) for k, v in dbt_vars.items() if k.startswith("pam_variable_")}
    assert len(pivoted) == 5, f"expected the 5 pam_variable_* vars, found {sorted(pivoted)}"
    ingested = _codes(_settings_default("pam_variable_codes"))
    required = set(doctor._PAM_REQUIRED_VARIABLE_CODES)
    assert pivoted == ingested, (
        f"dbt pivots {sorted(pivoted)}, config.py ingests {sorted(ingested)}: a code only in "
        "dbt comes out as an empty Gold column"
    )
    assert pivoted == required, (
        f"dbt pivots {sorted(pivoted)}, doctor requires {sorted(required)}: "
        "doctor._PAM_REQUIRED_VARIABLE_CODES mirrors dbt_project.yml by hand"
    )


def test_ppm_variable_codes_match_ingestion() -> None:
    """PPM reads two SIDRA tables: the herd (t3939, a stock) and the animal products (t74),
    each ingested with its own variable list. dbt pivots one variable from the first and two
    from the second; each must be in its table's default list."""
    dbt_vars = _dbt_project()["vars"]
    herd = {str(dbt_vars["ppm_variable_herd"])}
    animal = {str(dbt_vars["ppm_variable_animal_qty"]), str(dbt_vars["ppm_variable_value"])}
    pivoted = {str(v) for k, v in dbt_vars.items() if k.startswith("ppm_variable_")}
    assert pivoted == herd | animal, f"unexpected ppm_variable_* vars: {sorted(pivoted)}"
    assert herd == _codes(_settings_default("ppm_herd_variable_codes"))
    assert animal == _codes(_settings_default("ppm_animal_variable_codes"))
