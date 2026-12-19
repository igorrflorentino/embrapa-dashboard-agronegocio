"""The pre-commit ruff hook must run the same ruff that CI runs: the one uv.lock resolves.

`.pre-commit-config.yaml` asks for this in a comment ("keep `rev` in step with the `ruff` pin
resolved in uv.lock"), because a drifted hook formats and lints differently than CI. Nothing
enforced it, and nothing moves the hook on its own: `.github/dependabot.yml` updates the uv,
npm, docker and github-actions ecosystems, not pre-commit. So the hook stayed at v0.15.13,
set on 2026-06-22 when uv.lock also resolved ruff 0.15.13, while the locked ruff moved on to
0.17.6 by v1.108.57.
"""

from __future__ import annotations

import pathlib
import tomllib

import yaml

_ROOT = pathlib.Path(__file__).resolve().parents[1]
_HOOK_REPO = "astral-sh/ruff-pre-commit"


def _locked_ruff() -> str:
    """The ruff version uv.lock resolves (exactly one)."""
    lock = tomllib.loads((_ROOT / "uv.lock").read_text(encoding="utf-8"))
    versions = {p["version"] for p in lock["package"] if p["name"] == "ruff"}
    assert len(versions) == 1, f"uv.lock should resolve exactly one ruff, found {sorted(versions)}"
    return versions.pop()


def _hook_rev() -> str:
    """The `rev` of the ruff-pre-commit repo in .pre-commit-config.yaml (exactly one)."""
    cfg = yaml.safe_load((_ROOT / ".pre-commit-config.yaml").read_text(encoding="utf-8"))
    revs = [
        r["rev"] for r in cfg["repos"] if str(r.get("repo", "")).rstrip("/").endswith(_HOOK_REPO)
    ]
    assert len(revs) == 1, f"expected one {_HOOK_REPO} entry, found {len(revs)}"
    return revs[0]


def test_precommit_ruff_hook_runs_the_locked_ruff():
    locked, rev = _locked_ruff(), _hook_rev()
    assert rev == f"v{locked}", (
        f".pre-commit-config.yaml pins {_HOOK_REPO} at {rev}, but uv.lock resolves ruff "
        f"{locked}: set `rev: v{locked}` so the local hook lints and formats like CI."
    )
