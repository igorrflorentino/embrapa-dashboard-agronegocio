"""Every dbt model is a table, except the ones listed here with their reason (v1.108.80).

The five Silver models that were incremental (insert_overwrite by reference_year) read
their whole Bronze on every build anyway: the year filter was a JOIN against the affected
years, which BigQuery cannot prune on, so each build billed the full scan plus a merge —
8.30 GiB per build for the five against 7.64 GiB for the full rebuild (measured on the prod
builds of 2026-12-21/22; header of dbt/models/silver/silver_ibge_pevs.sql). Being
incremental also cost correctness: a seed edit needed --full-refresh to reach the years
already built.

A model may become incremental again only with a filter BigQuery prunes on (a constant on
the partition column or the leading cluster column) and the billed bytes that show it —
add it to INCREMENTAL_ALLOWED with that measurement as the reason.
"""

import re
from pathlib import Path

DBT = Path(__file__).resolve().parents[1] / "dbt"

INCREMENTAL_ALLOWED = {
    "serving_quality_history": (
        "append-only build history (full_refresh=false): no build can recompute it, so it "
        "cannot be a table; it scans nothing old"
    ),
}

_MATERIALIZED_INCREMENTAL = re.compile(r"materialized\s*=\s*['\"]incremental['\"]")


def _incremental_models(models_dir: Path) -> set[str]:
    return {
        p.stem
        for p in models_dir.rglob("*.sql")
        if _MATERIALIZED_INCREMENTAL.search(p.read_text(encoding="utf-8"))
    }


def test_only_the_listed_models_are_incremental():
    found = _incremental_models(DBT / "models")
    assert found - set(INCREMENTAL_ALLOWED) == set(), (
        "a model became incremental without a measurement that its filter prunes — "
        "see this module's docstring"
    )
    assert set(INCREMENTAL_ALLOWED) - found == set(), "stale INCREMENTAL_ALLOWED entry"


def test_no_folder_defaults_models_to_incremental():
    project = (DBT / "dbt_project.yml").read_text(encoding="utf-8")
    assert not re.search(r"\+?materialized:\s*['\"]?incremental", project)
