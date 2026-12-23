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
(v1.108.97). Reading the Dockerfile proves only that it asks for the deletion, so since
v1.108.99 the stage also checks at build time that no copy is left, and the tests below
pin that check and prove it can fail.
"""

from __future__ import annotations

import importlib.metadata
import importlib.util
import os
import re
import subprocess
import sys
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

# The RUN that fails the build when a copy is left: `python -B -c "<code>"`, whose exit
# message starts with _LEFT. `-B` is required: without it the check changes the image it
# checks. The python base has no .pyc for the modules the check imports, so Python
# writes 85 of them, a 2.1 MB layer (measured 2026-12-23 on python:3.12-slim).
_CHECK = re.compile(r'^RUN python -B -c "(?P<code>.+)"$')
_LEFT = "pip is still in this image"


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


def _pip_check(dockerfile: str) -> tuple[int, int, str]:
    """Index of the deletion, index of the check and the check's code, in the final stage."""
    stage = _final_stage(REPO / dockerfile)
    deletions = [i for i, ins in enumerate(stage) if ins.startswith("RUN ") and "rm -rf" in ins]
    checks = [
        (i, match["code"])
        for i, ins in enumerate(stage)
        if (match := _CHECK.match(ins)) and _LEFT in match["code"]
    ]
    assert len(deletions) == 1, f"{dockerfile}: expected one RUN that deletes pip"
    assert len(checks) == 1, f"{dockerfile}: expected one RUN that checks pip is gone"
    return deletions[0], checks[0][0], checks[0][1]


@pytest.mark.parametrize("dockerfile", DOCKERFILES)
def test_the_build_fails_if_any_copy_of_pip_is_left(dockerfile: str) -> None:
    """`rm -rf` exits 0 when a glob matches nothing. A base image that kept pip somewhere
    else would pass the deletion, the test above would stay green, and no scanner has
    read these images since 2026-12-22. So the next instruction checks what is left."""
    deletion, check, _ = _pip_check(dockerfile)
    assert check == deletion + 1, f"{dockerfile}: the check must come right after the deletion"
    # It must run on the base interpreter, whose site-packages is where pip was. Once PATH
    # puts the venv first, `python` is the venv's, and it sees only the venv's packages.
    stage = _final_stage(REPO / dockerfile)
    path_set = [i for i, ins in enumerate(stage) if ins.startswith("ENV ") and "PATH" in ins]
    assert all(i > check for i in path_set), (
        f"{dockerfile}: ENV PATH comes before the check, which would then miss the base "
        "interpreter's pip"
    )


def test_both_images_run_the_same_check() -> None:
    codes = {dockerfile: _pip_check(dockerfile)[2] for dockerfile in DOCKERFILES}
    assert len(set(codes.values())) == 1, codes


def _run_check(path: Path) -> subprocess.CompletedProcess[str]:
    """The check's code, run by this interpreter with `path` first on its import path."""
    code = _pip_check(DOCKERFILES[0])[2]
    env = {**os.environ, "PYTHONPATH": str(path)}
    return subprocess.run(
        [sys.executable, "-c", code], env=env, capture_output=True, text=True, check=False
    )


def test_the_check_fails_when_pip_can_be_imported(tmp_path: Path) -> None:
    """Counter-proof that the check is not vacuous: an importable `pip` fails it."""
    (tmp_path / "pip").mkdir()
    (tmp_path / "pip" / "__init__.py").write_text("", encoding="utf-8")
    done = _run_check(tmp_path)
    assert done.returncode == 1, done.stderr
    assert f"{_LEFT}:" in done.stderr and "import pip" in done.stderr, done.stderr


def test_the_check_fails_when_the_ensurepip_wheel_is_left(tmp_path: Path) -> None:
    """The scanner reported the wheel ensurepip keeps, not only the installed copy. A
    stand-in `ensurepip`, which shadows the interpreter's own, holds one in `_bundled/`."""
    bundled = tmp_path / "ensurepip" / "_bundled"
    bundled.mkdir(parents=True)
    (tmp_path / "ensurepip" / "__init__.py").write_text("", encoding="utf-8")
    (bundled / "pip-25.0.1-py3-none-any.whl").write_bytes(b"")
    done = _run_check(tmp_path)
    assert done.returncode == 1, done.stderr
    assert "pip-25.0.1-py3-none-any.whl" in done.stderr, done.stderr


def test_the_check_passes_when_no_copy_is_left(tmp_path: Path) -> None:
    """And it passes where nothing is left: the stand-in `ensurepip` has no wheel, and a
    venv uv builds has no pip. Skipped where pip is installed, since there the check is
    right to fail."""
    installed = importlib.util.find_spec("pip") is not None or any(
        (dist.metadata["Name"] or "").lower() == "pip"
        for dist in importlib.metadata.distributions()
    )
    if installed:
        pytest.skip("pip is installed in this environment")
    (tmp_path / "ensurepip").mkdir()
    (tmp_path / "ensurepip" / "__init__.py").write_text("", encoding="utf-8")
    done = _run_check(tmp_path)
    assert done.returncode == 0, done.stderr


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
