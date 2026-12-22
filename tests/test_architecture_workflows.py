"""ARCHITECTURE.md names every GitHub Actions workflow, in both of the places that list them.

The folder tree and the CI/CD section are written by hand, and both had drifted: until
v1.108.81 neither named geo-mesh-check.yml, ingestion-job-deploy.yml or webapi-deploy.yml, and
the last two are the deploys that put every merge to main into production. Nothing
failed, because nothing compared the lists with .github/workflows/. These tests do, in both
directions: a workflow missing from a list fails, and so does an entry whose file is gone.
"""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WORKFLOWS = sorted(p.name for p in (ROOT / ".github" / "workflows").glob("*.yml"))


def _architecture() -> str:
    return (ROOT / "ARCHITECTURE.md").read_text(encoding="utf-8")


def _differences(listed: list[str]) -> str:
    missing = sorted(set(WORKFLOWS) - set(listed))
    gone = sorted(set(listed) - set(WORKFLOWS))
    twice = sorted({name for name in listed if listed.count(name) > 1})
    return f"missing: {missing}; no such workflow: {gone}; listed twice: {twice}"


def test_the_folder_tree_lists_every_workflow():
    text = _architecture()
    block = []
    for line in text[text.index("├── .github/workflows/") :].splitlines()[1:]:
        if not line.startswith("│   "):  # the bare "│" line that closes the folder
            break
        block.append(line)
    listed = re.findall(r"[├└]── ([\w.-]+\.yml)\b", "\n".join(block))

    assert sorted(listed) == WORKFLOWS, _differences(listed)


def test_the_ci_cd_section_describes_every_workflow():
    text = _architecture()
    section = text[text.index("\n## CI/CD\n") :]
    section = section[: section.index("\n## ", 1)]
    # A workflow is described by a heading of its own ("### dbt build prod
    # (`dbt-build-prod.yml`)") or by an entry of "Other workflows" ("- `x.yml` — ...").
    # Other `.yml` names in the prose (dbt_project.yml) are neither, and are not counted.
    listed = re.findall(r"^### .*\(`([\w.-]+\.yml)`\)$", section, re.M)
    listed += re.findall(r"^- `([\w.-]+\.yml)` — ", section, re.M)

    assert sorted(listed) == WORKFLOWS, _differences(listed)
