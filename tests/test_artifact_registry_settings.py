"""Artifact Registry is set up the way the operations runbook describes.

The settings live in Google Cloud and were set by hand with gcloud, so a repository
created anew would get Google's defaults: vulnerability scanning on (US$ 0.26 for every
pushed image) and no cleanup rule (no image ever deleted). That pair was almost all of a
bill of about R$ 200 a month until 2026-12-22 (docs/operations_runbook.md § Artifact
Registry spend). So the rule is a file, both deploy.sh scripts give a repository they
create that rule and scanning off, the runbook shows the same file, and every text that
names the ceiling names the file's number.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[1]
POLICY = REPO / "deploy" / "artifact_registry_cleanup_policy.json"
DEPLOY_SCRIPTS = ("deploy/webapi/deploy.sh", "deploy/ingestion/deploy.sh")
RUNBOOK = REPO / "docs" / "operations_runbook.md"
# Every text that names the ceiling as "the N newest images".
NAME_THE_CEILING = (
    ".github/workflows/ingestion-job-deploy.yml",
    ".github/workflows/release.yml",
    "ARCHITECTURE.md",
    "deploy/webapi/README.md",
    "docs/cost_safety.md",
    "docs/operations_runbook.md",
)


def _policy() -> list[dict]:
    return json.loads(POLICY.read_text(encoding="utf-8"))


def _keep_count() -> int:
    (keep,) = [rule for rule in _policy() if rule["action"]["type"] == "Keep"]
    return keep["mostRecentVersions"]["keepCount"]


def test_the_policy_keeps_the_newest_versions_and_deletes_the_rest() -> None:
    """A keep rule beats a delete rule, and Google allows no condition beside
    `mostRecentVersions` in a keep rule. So a ceiling can only be written as: delete
    every version, keep the N newest."""
    policy = _policy()
    deletes = [rule for rule in policy if rule["action"]["type"] == "Delete"]
    keeps = [rule for rule in policy if rule["action"]["type"] == "Keep"]
    assert len(policy) == 2 and len(deletes) == 1 and len(keeps) == 1, policy
    assert deletes[0]["condition"] == {"tagState": "any"}, deletes
    assert set(keeps[0]) == {"name", "action", "mostRecentVersions"}, keeps
    assert _keep_count() > 0


def _commands(script: str) -> list[str]:
    """Each shell command of the script on one line: continuations joined, comments dropped."""
    commands: list[str] = []
    current: list[str] = []
    for raw in (REPO / script).read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not current and (not line or line.startswith("#")):
            continue
        current.append(line.removesuffix("\\").strip())
        if not line.endswith("\\"):
            commands.append(" ".join(current))
            current = []
    return commands


@pytest.mark.parametrize("script", DEPLOY_SCRIPTS)
def test_a_repository_the_deploy_script_creates_gets_the_live_settings(script: str) -> None:
    commands = _commands(script)
    creates = [i for i, cmd in enumerate(commands) if "artifacts repositories create" in cmd]
    rules = [
        i for i, cmd in enumerate(commands) if "artifacts repositories set-cleanup-policies" in cmd
    ]
    assert len(creates) == 1 and len(rules) == 1, (
        f"{script}: {len(creates)} create, {len(rules)} rule"
    )
    create, rule = creates[0], rules[0]
    assert "--disable-vulnerability-scanning" in commands[create], commands[create]
    assert '--policy "$REPO_ROOT/deploy/artifact_registry_cleanup_policy.json"' in commands[rule]
    assert "--no-dry-run" in commands[rule], commands[rule]
    # Inside the same `if … fi`, so only a repository the script creates is touched.
    block_end = next(i for i in range(create, len(commands)) if commands[i] == "fi")
    assert create < rule < block_end, f"{script}: the rule must follow the create, inside its if"


def test_the_runbook_shows_the_policy_file() -> None:
    section = RUNBOOK.read_text(encoding="utf-8").split("## Artifact Registry spend", 1)[1]
    section = section.split("\n## ", 1)[0]
    blocks = re.findall(r"```json\n(.*?)```", section, flags=re.S)
    assert len(blocks) == 1, f"expected one JSON block in the section, found {len(blocks)}"
    assert json.loads(blocks[0]) == _policy()
    assert "--policy=deploy/artifact_registry_cleanup_policy.json" in section


def test_every_text_names_the_ceiling_the_policy_sets() -> None:
    keep = _keep_count()
    named: dict[str, set[int]] = {}
    for relative in NAME_THE_CEILING:
        text = (REPO / relative).read_text(encoding="utf-8")
        named[relative] = {int(n) for n in re.findall(r"\b(\d+) newest images?\b", text)}
    silent = [relative for relative, counts in named.items() if not counts]
    assert not silent, f"no longer name the ceiling as 'the N newest images': {silent}"
    wrong = {relative: counts for relative, counts in named.items() if counts != {keep}}
    assert not wrong, f"the policy keeps {keep}, but {wrong}"
