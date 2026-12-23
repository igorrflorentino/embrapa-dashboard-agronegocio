"""The two Cloud Run runtime images ship no pip.

The python base image installs pip, and nothing in either image runs it: the panel and
the ingestion CLI run from the venv `uv sync` builds, which has none. The last
vulnerability scan (2026-12-22, the `70da1f5` images, before scanning was turned off)
found pip 25.0.1 in BOTH places the base image keeps it: the installed copy
(`site-packages/pip-25.0.1.dist-info`) and the wheel `ensurepip` keeps to reinstall it
(`ensurepip/_bundled/pip-25.0.1-py3-none-any.whl`), with six CVEs fixed in later
releases. Dependabot never sees that pip: it is not in uv.lock. Deleting only the
installed copy, the obvious fix, would have left all six findings in place, because the
scanner reports the wheel too.

So this pins the deletion of both, in the FINAL stage of each Dockerfile, the only one
that is pushed. What the deletion leaves behind was checked by building both images
(v1.108.97); this test only keeps a later edit from dropping it.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parents[1]
DOCKERFILES = ("deploy/webapi/Dockerfile", "deploy/ingestion/Dockerfile")

# What a runtime stage must delete. `python3.<x>` accepts a glob or a pinned minor.
_PY = r"/usr/local/lib/python3\.[^/\s]+"
PIP_COPIES = {
    "the installed package": rf"{_PY}/site-packages/pip(?=\s|$)",
    "its metadata, which the scanner reads": rf"{_PY}/site-packages/pip-\*\.dist-info",
    "the wheel ensurepip keeps, which the scanner reports too": (
        rf"{_PY}/ensurepip/_bundled/pip-\*\.whl"
    ),
    "the pip script": r"/usr/local/bin/pip(?=\s|$)",
}


def _instructions(path: Path) -> list[str]:
    """Each Dockerfile instruction on one line: continuations joined, comments dropped."""
    instructions: list[str] = []
    current: list[str] = []
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        current.append(line.removesuffix("\\").strip())
        if not line.endswith("\\"):
            instructions.append(" ".join(current))
            current = []
    if current:
        instructions.append(" ".join(current))
    return instructions


def _final_stage(path: Path) -> list[str]:
    instructions = _instructions(path)
    starts = [i for i, ins in enumerate(instructions) if ins.upper().startswith("FROM ")]
    assert starts, f"{path} has no FROM"
    return instructions[starts[-1] :]


@pytest.mark.parametrize("dockerfile", DOCKERFILES)
def test_the_runtime_stage_deletes_every_copy_of_pip(dockerfile: str) -> None:
    stage = _final_stage(REPO / dockerfile)
    assert stage[0].upper().startswith("FROM PYTHON:"), (
        f"{dockerfile}: the paths below assume the python base image, and the final stage "
        f"now starts {stage[0]!r}"
    )
    deletions = " ".join(ins for ins in stage if ins.startswith("RUN ") and "rm -rf" in ins)
    missing = [what for what, pattern in PIP_COPIES.items() if not re.search(pattern, deletions)]
    assert not missing, f"{dockerfile}: the runtime stage no longer deletes {missing}"


def test_the_instruction_parser_joins_continuations_and_skips_comments(tmp_path: Path) -> None:
    dockerfile = tmp_path / "Dockerfile"
    dockerfile.write_text(
        "FROM python:3.12-slim AS build\n"
        "RUN true\n"
        "# a comment\n"
        "FROM python:3.12-slim AS runtime\n"
        "RUN rm -rf /a \\\n"
        "    # a comment inside the continuation\n"
        "    /b\n",
        encoding="utf-8",
    )
    assert _final_stage(dockerfile) == ["FROM python:3.12-slim AS runtime", "RUN rm -rf /a /b"]
