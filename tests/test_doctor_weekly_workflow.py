"""`.github/workflows/doctor-weekly.yml`: `embrapa doctor` against production, weekly.

Until it existed the doctor only ran by hand, and the cost is in the CHANGELOG of
v1.108.74: billing off for a day with nothing watching, a Gold backup 33 days old against
a 14-day limit. Each property pinned here fails silently when wrong:

* it runs on a SCHEDULE (weekly, after the Monday ingestion) and on demand;
* it is INERT until the read-only identity exists. With GCP_DOCTOR_SERVICE_ACCOUNT unset,
  the gate job says so in a ::notice:: and exits 0, and the doctor job does not start;
* the doctor reads `us-central1`, where the datasets live. config.py defaults to "US",
  where a query cannot find them, and the doctor reads that NotFound as a green
  `skipped:`, so every check that queries would go quiet. No secret, and least-privilege
  permissions;
* the command is `embrapa doctor`, with the `webapi` extra its curation check imports.

The gate, the doctor step and the report step are also RUN under bash, with `gh`, `uv`
and `python3` replaced by stubs, so what is checked is the script the workflow executes,
not a reading of its text (the pattern of tests/test_dbt_build_skip_workflow.py). The
report step runs the real scripts/doctor_weekly_report.py.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest
import yaml

REPO = Path(__file__).resolve().parents[1]
WORKFLOW = REPO / ".github" / "workflows" / "doctor-weekly.yml"
IAM_DOC = REPO / "docs" / "iam_setup.md"

CHECK = "Check GCP_DOCTOR_SERVICE_ACCOUNT"
CHECKOUT = "Check out"
INSTALL = "Install dependencies"
AUTH = "Authenticate to Google Cloud (keyless, read-only identity)"
DOCTOR = "Run embrapa doctor against production"
REPORT = "Summarize, and open, update or close the issue"
FAIL = "Fail the run unless the doctor passed"

IDENTITY_VAR = "GCP_DOCTOR_SERVICE_ACCOUNT"


def _workflow() -> dict:
    return yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))


def _triggers() -> dict:
    # YAML 1.1 reads a bare `on:` key as the boolean True.
    workflow = _workflow()
    return workflow.get("on", workflow.get(True))


def _job(name: str) -> dict:
    return _workflow()["jobs"][name]


def _step(job: str, name: str) -> dict:
    for step in _job(job)["steps"]:
        if step.get("name") == name:
            return step
    raise AssertionError(f"no step named {name!r} in job {job!r} of {WORKFLOW.name}")


# ── When it runs ─────────────────────────────────────────────────────────────


def test_it_runs_weekly_after_the_monday_ingestion_and_on_demand():
    """One cron, on Mondays, off the hour, after 08:00 UTC: the weekly ingestion's
    trigger (`embrapa-ingest-all-weekly`, 05:00 America/Sao_Paulo) finished at 08:05 UTC
    on 2026-12-21. GitHub may start a scheduled run late, never early."""
    triggers = _triggers()
    assert "workflow_dispatch" in triggers
    crons = [entry["cron"] for entry in triggers["schedule"]]
    assert len(crons) == 1, crons
    minute, hour, day_of_month, month, day_of_week = crons[0].split()
    assert (day_of_month, month, day_of_week) == ("*", "*", "1"), "weekly, on Mondays"
    assert int(hour) * 60 + int(minute) >= 9 * 60, "at least an hour after 08:00 UTC"
    assert int(minute) != 0, "the top of the hour is when GitHub queues scheduled runs"


# ── Inert until the identity exists ──────────────────────────────────────────


def test_the_doctor_job_waits_for_the_gate():
    gate = _job("gate")
    assert gate["outputs"]["ready"] == "${{ steps.check.outputs.ready }}"
    check = _step("gate", CHECK)
    assert check["id"] == "check"
    assert check["env"] == {"DOCTOR_SA": f"${{{{ vars.{IDENTITY_VAR} }}}}"}
    assert "::notice" in check["run"]
    doctor = _job("doctor")
    assert doctor["needs"] == "gate"
    assert doctor["if"].replace(" ", "") == "needs.gate.outputs.ready=='true'"


def test_the_identity_the_gate_checks_is_the_one_that_authenticates():
    auth = _step("doctor", AUTH)
    assert auth["uses"].startswith("google-github-actions/auth@")
    assert auth["with"] == {
        "workload_identity_provider": "${{ vars.GCP_WIF_PROVIDER }}",
        "service_account": f"${{{{ vars.{IDENTITY_VAR} }}}}",
    }


# ── What the doctor sees ─────────────────────────────────────────────────────


def test_the_doctor_reads_us_central1():
    env = _step("doctor", DOCTOR)["env"]
    assert env["BQ_LOCATION"] == "us-central1"
    assert env["GCP_PROJECT_ID"] == "${{ vars.GCP_PROJECT_ID }}"


def test_the_doctor_command_is_the_one_run():
    """`embrapa doctor` itself, with the `webapi` extra: without flask-caching the
    curation-integrity check cannot import and reports CHECK QUEBRADO, red."""
    assert _step("doctor", INSTALL)["run"].strip() == "uv sync --frozen --extra webapi"
    run = _step("doctor", DOCTOR)["run"]
    assert 'uv run --frozen --extra webapi embrapa doctor 2>&1 | tee "$RUNNER_TEMP/doctor.txt"' in (
        run
    )
    assert "code=${PIPESTATUS[0]}" in run
    report_run = _step("doctor", REPORT)["run"]
    assert "python3 scripts/doctor_weekly_report.py" in report_run
    assert '--output "$RUNNER_TEMP/doctor.txt"' in report_run


def test_no_secret_and_no_impersonation_reach_the_doctor():
    """The identity is the read-only service account and nothing else. A BLS or COMTRADE
    key is not worth a repository secret: those checks probe keyless or warn."""
    assert "secrets." not in WORKFLOW.read_text(encoding="utf-8")
    env = _step("doctor", DOCTOR)["env"]
    for key in ("BLS_API_KEY", "COMTRADE_API_KEY", "GCP_IMPERSONATION_SA"):
        assert key not in env


def test_permissions_are_least_privilege():
    workflow = _workflow()
    assert workflow["permissions"] == {}, "nothing by default"
    assert "permissions" not in _job("gate"), "the gate reads a variable, nothing else"
    assert _job("doctor")["permissions"] == {
        "contents": "read",
        "id-token": "write",
        "issues": "write",
    }
    assert _step("doctor", CHECKOUT)["with"]["persist-credentials"] is False


def test_the_steps_run_in_the_order_the_report_needs():
    names = [step.get("name") for step in _job("doctor")["steps"]]
    order = [names.index(n) for n in (CHECKOUT, INSTALL, AUTH, DOCTOR, REPORT, FAIL)]
    assert order == sorted(order)


def test_a_failure_still_reaches_the_issue_and_turns_the_run_red():
    """The report runs after a failed step (that is when the issue matters most) but not
    after a cancellation; the last step makes the run red whenever the doctor did not
    exit 0, including when it never ran."""
    assert _step("doctor", REPORT)["if"] == "${{ !cancelled() }}"
    assert _step("doctor", REPORT)["env"]["DOCTOR_EXIT"] == "${{ steps.doctor.outputs.exit_code }}"
    fail_if = _step("doctor", FAIL)["if"].replace(" ", "")
    assert fail_if == "${{!cancelled()&&steps.doctor.outputs.exit_code!='0'}}"


def test_the_iam_doc_creates_the_identity_the_workflow_reads():
    """The commands live in docs/iam_setup.md, applied on 2026-12-22; the variable they set
    must be the one the gate and the auth step read, and the doc must not go back to
    calling the identity pending."""
    doc = IAM_DOC.read_text(encoding="utf-8")
    assert f"gh variable set {IDENTITY_VAR}" in doc
    assert "sa-doctor-ci@" in doc
    assert "NOT YET APPLIED" not in doc
    assert "**Status: applied on 2026-12-22,**" in doc
    assert f"gh variable set {IDENTITY_VAR}" in WORKFLOW.read_text(encoding="utf-8")


# ── The scripts, executed ────────────────────────────────────────────────────

_bash = pytest.mark.skipif(
    sys.platform == "win32" or shutil.which("bash") is None,
    reason="runs the workflow step's own script under bash (CI is Linux)",
)

FAILING_TABLE = "\n".join(
    [
        "                     embrapa doctor",
        "┏━━━━━┳━━━━━━━━━━━━━━━━━┳━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓",
        "┃     ┃ Check           ┃ Detail                                        ┃",
        "┡━━━━━╇━━━━━━━━━━━━━━━━━╇━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┩",
        "│ ✓   │ .env parsed     │ products=3405,3435                            │",
        "│ ✗   │ Billing enabled │ BILLING DISABLED on                           │",
        "│     │                 │ embrapa-dashboard-commodities: Cloud          │",
        "│     │                 │ Scheduler refused                             │",
        "│ ✓   │ Gold backup     │ ⚠ stale: latest=2026-11-18 (33d ago > 14d)    │",
        "└─────┴─────────────────┴───────────────────────────────────────────────┘",
        "1 check(s) failed",
    ]
)
WARNING_TABLE = "\n".join(
    [
        "│ ✓   │ .env parsed     │ products=3405,3435                            │",
        "│ ✓   │ Gold backup     │ ⚠ stale: latest=2026-11-18 (33d ago > 14d)    │",
        "All checks passed",
    ]
)


def _bash_env(tmp_path: Path, **extra: str) -> dict[str, str]:
    return {
        **os.environ,
        "GITHUB_OUTPUT": str(tmp_path / "github_output"),
        "GITHUB_STEP_SUMMARY": str(tmp_path / "summary.md"),
        "RUNNER_TEMP": str(tmp_path / "runner"),
        **extra,
    }


def _outputs(tmp_path: Path) -> dict[str, str]:
    path = tmp_path / "github_output"
    lines = path.read_text(encoding="utf-8").splitlines() if path.exists() else []
    return dict(line.split("=", 1) for line in lines)


def _run(script: str, env: dict[str, str]) -> subprocess.CompletedProcess[str]:
    # Steps run as `bash --noprofile --norc -eo pipefail`, GitHub's default shell.
    return subprocess.run(
        ["bash", "--noprofile", "--norc", "-eo", "pipefail", "-c", script],
        cwd=REPO,
        env=env,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )


@_bash
@pytest.mark.parametrize(
    ("identity", "ready", "notice"),
    [("", "false", True), ("sa-doctor-ci@p.iam.gserviceaccount.com", "true", False)],
    ids=["unset-skips-with-a-notice", "set-runs"],
)
def test_the_gate_skips_with_a_notice_only_when_the_identity_is_unset(
    tmp_path, identity, ready, notice
):
    done = _run(_step("gate", CHECK)["run"], _bash_env(tmp_path, DOCTOR_SA=identity))
    assert done.returncode == 0, done.stderr
    assert _outputs(tmp_path) == {"ready": ready}
    assert ("::notice" in done.stdout) is notice


@_bash
@pytest.mark.parametrize("code", [0, 1, 2])
def test_the_doctor_step_records_the_doctors_own_exit_code(tmp_path, code):
    """`tee` exits 0 whatever the doctor did, so the code must come from PIPESTATUS, and
    the step itself must succeed so the report runs with the code in hand."""
    (tmp_path / "runner").mkdir()
    stub = f"uv() {{ echo 'the table'; return {code}; }}\n"
    done = _run(stub + _step("doctor", DOCTOR)["run"], _bash_env(tmp_path))
    assert done.returncode == 0, done.stderr
    assert _outputs(tmp_path) == {"exit_code": str(code)}
    assert (tmp_path / "runner" / "doctor.txt").read_text(encoding="utf-8") == "the table\n"


ALL_RAN = "checkout=success python=success uv=success install=success auth=success doctor=success"


def _report(
    tmp_path: Path,
    *,
    output: str | None,
    exit_code: str,
    open_issue: str = "",
    steps: str = ALL_RAN,
) -> tuple[list[str], dict[str, str], str]:
    """Run the report step. Returns (gh calls, body files by subcommand, summary)."""
    runner = tmp_path / "runner"
    runner.mkdir()
    if output is not None:
        (runner / "doctor.txt").write_text(output, encoding="utf-8")
    calls, bodies = tmp_path / "gh-calls.log", tmp_path / "bodies"
    bodies.mkdir()
    # Bash FUNCTIONS, not executables on PATH: a function always wins over a real `gh`.
    # The fake `gh` logs every call and keeps every --body-file it is handed.
    stubs = f"""
gh() {{
  printf '%s\\n' "$*" >> "{calls.as_posix()}"
  if [ "$1 $2" = "issue list" ]; then printf '%s\\n' "{open_issue}"; return 0; fi
  local previous=""
  for arg in "$@"; do
    if [ "$previous" = "--body-file" ]; then cp "$arg" "{bodies.as_posix()}/$2.md"; fi
    previous="$arg"
  done
  return 0
}}
python3() {{ "{Path(sys.executable).as_posix()}" "$@"; }}
"""
    step = _step("doctor", REPORT)
    env = _bash_env(
        tmp_path,
        GH_TOKEN="t",
        REPO="o/r",
        OWNER="owner",
        ISSUE_TITLE=step["env"]["ISSUE_TITLE"],
        DOCTOR_EXIT=exit_code,
        STEPS=steps,
        RUN_URL="https://github.com/o/r/actions/runs/9",
    )
    done = _run(stubs + step["run"], env)
    assert done.returncode == 0, done.stdout + done.stderr
    logged = calls.read_text(encoding="utf-8").splitlines()
    assert logged and logged[0].startswith("issue list"), "the fake gh was never called"
    kept = {p.stem: p.read_text(encoding="utf-8") for p in bodies.iterdir()}
    summary = (tmp_path / "summary.md").read_text(encoding="utf-8")
    return logged[1:], kept, summary


def _verbs(calls: list[str]) -> list[str]:
    return [" ".join(call.split()[:2]) for call in calls]


@_bash
def test_a_failing_run_with_no_open_issue_opens_one(tmp_path):
    calls, bodies, summary = _report(tmp_path, output=FAILING_TABLE, exit_code="1")
    assert _verbs(calls) == ["issue create"]
    title = _step("doctor", REPORT)["env"]["ISSUE_TITLE"]
    assert f"--title {title} --assignee owner --body-file" in calls[0]
    assert "✗ Billing enabled" in bodies["create"]
    assert "embrapa-dashboard-commodities: Cloud Scheduler refused" in bodies["create"]
    assert "## 🩺 Weekly doctor: failed" in summary


@_bash
def test_a_failing_run_updates_the_open_issue_instead_of_opening_another(tmp_path):
    calls, bodies, _ = _report(tmp_path, output=FAILING_TABLE, exit_code="1", open_issue="7")
    assert _verbs(calls) == ["issue edit", "issue comment"]
    assert all(call.split()[2] == "7" for call in calls)
    assert "✗ Billing enabled" in bodies["edit"]
    assert bodies["comment"].startswith("Still failing in https://github.com/o/r/actions/runs/9")


@_bash
def test_a_passing_run_closes_the_open_issue(tmp_path):
    calls, _, summary = _report(tmp_path, output=WARNING_TABLE, exit_code="0", open_issue="7")
    assert _verbs(calls) == ["issue close"]
    assert calls[0].startswith("issue close 7 --repo o/r --comment Every check passed in ")
    assert "## 🩺 Weekly doctor: passed" in summary


@_bash
def test_a_warning_only_run_opens_nothing(tmp_path):
    """The doctor's ⚠ is a prompt to look, not a failure; it never opens the issue."""
    calls, _, summary = _report(tmp_path, output=WARNING_TABLE, exit_code="0")
    assert calls == []
    assert "**Warnings (they never fail the run):** Gold backup" in summary


@_bash
def test_a_doctor_that_never_ran_still_opens_the_issue(tmp_path):
    """Authentication failed, so there is no output and no exit code. A monitor that
    breaks must not go quiet."""
    steps = "checkout=success python=success uv=success install=success auth=failure doctor="
    calls, bodies, summary = _report(tmp_path, output=None, exit_code="", steps=steps)
    assert _verbs(calls) == ["issue create"]
    assert "The doctor did not finish" in bodies["create"]
    assert "First step that did not succeed: auth." in bodies["create"]
    assert "## 🩺 Weekly doctor: did not finish" in summary
