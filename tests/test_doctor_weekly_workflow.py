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
* the command is `embrapa doctor`, with the `webapi` extra its curation check imports;
* a doctor that does not exit 0 gets ONE second try, minutes later, and only the second
  try decides. The first run on a runner (2026-12-22) failed on a transient ECB outage
  and opened the issue, which the next Monday's run would have been the first to close.
  The first try reaches the report through files written before the pause, so a second
  try cut by the step's timeout does not erase it.

The gate, the doctor step and the report step are also RUN under bash, with `gh`, `uv`,
`sleep` and `python3` replaced by stubs, so what is checked is the script the workflow
executes, not a reading of its text (the pattern of tests/test_dbt_build_skip_workflow.py).
The report step runs the real scripts/doctor_weekly_report.py.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest
import yaml

from embrapa_dashboard import doctor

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
SECOND_TRY = "SECOND_TRY_AFTER_S"
# The doctor's worst case per try in its source probes, on a network that answers nothing:
# at most 11 requests (billing, IBGE, silvicultura, PAM, the two PPM tables, BCB, BLS, ECB,
# COMEX, COMTRADE), each timing out, pausing and timing out again (`doctor._probe`). The
# BigQuery reads come on top; a whole try took 38 and 65 s on the runner (2026-12-22).
PROBE_REQUESTS = 11
WORST_TRY_S = PROBE_REQUESTS * (2 * doctor.PROBE_TIMEOUT_S + doctor.PROBE_RETRY_DELAY_S)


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
    assert '--first-output "$RUNNER_TEMP/doctor-first.txt"' in report_run
    assert 'first="$(cat "$RUNNER_TEMP/doctor-first-exit-code.txt" 2>/dev/null || true)"' in (
        report_run
    )
    assert '--first-exit-code "$first"' in report_run


def test_the_second_try_waits_minutes_and_both_tries_fit_the_step():
    """The pause is what lets a source come back: on 2026-12-22 the ECB's data endpoint
    failed both of the doctor's own attempts, 2 s apart, and answered a re-run 3 minutes
    later. Seconds would not have been enough. Two worst-case tries plus the pause must
    still fit the step's timeout, or the second try would be killed before it decides.
    The worst case comes from the doctor's own timeout and pause, so a change to either
    that no longer fits fails here."""
    step = _step("doctor", DOCTOR)
    pause = int(step["env"][SECOND_TRY])
    assert pause >= 120, "a pause of seconds is the doctor's own retry, which already failed"
    assert 2 * WORST_TRY_S + pause <= step["timeout-minutes"] * 60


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


FIRST_FILES = ("doctor-first-exit-code.txt", "doctor-first.txt")


def _doctor_tries(
    tmp_path: Path, codes: list[int]
) -> tuple[int, list[str], dict[str, str], str | None]:
    """Run the doctor step with a fake `uv` that exits with each of ``codes`` in turn and a
    fake `sleep` that only records what it was asked to wait.

    Returns (how many times the doctor ran, the waits, the step's outputs, what the first
    try's files held DURING the pause). The last is what the report finds when the step's
    timeout cuts the second try: everything the step writes after the pause is lost then.
    The counter is a FILE because each element of a pipeline runs in a subshell, where a
    variable set by the function would be lost.
    """
    runner = tmp_path / "runner"
    runner.mkdir()
    count, slept, at_pause = tmp_path / "uv-count", tmp_path / "slept", tmp_path / "at-pause"
    first_files = " ".join(f'"{(runner / name).as_posix()}"' for name in FIRST_FILES)
    step = _step("doctor", DOCTOR)
    stubs = f"""
uv() {{
  local n=$(( $(cat "{count.as_posix()}" 2>/dev/null || echo 0) + 1 ))
  echo "$n" > "{count.as_posix()}"
  local codes=({" ".join(str(code) for code in codes)})
  echo "try $n"
  return "${{codes[$((n - 1))]}}"
}}
sleep() {{
  printf '%s\\n' "$*" >> "{slept.as_posix()}"
  cat {first_files} > "{at_pause.as_posix()}" 2>/dev/null || true
}}
"""
    env = _bash_env(tmp_path, **{SECOND_TRY: step["env"][SECOND_TRY]})
    done = _run(stubs + step["run"], env)
    assert done.returncode == 0, done.stderr
    tries = int(count.read_text(encoding="utf-8")) if count.exists() else 0
    waits = slept.read_text(encoding="utf-8").split() if slept.exists() else []
    held = at_pause.read_text(encoding="utf-8") if at_pause.exists() else None
    return tries, waits, _outputs(tmp_path), held


def _runner_file(tmp_path: Path, name: str) -> str | None:
    path = tmp_path / "runner" / name
    return path.read_text(encoding="utf-8") if path.exists() else None


@_bash
@pytest.mark.parametrize("code", [0, 1, 2])
def test_the_doctor_step_records_the_doctors_own_exit_code(tmp_path, code):
    """`tee` exits 0 whatever the doctor did, so the code must come from PIPESTATUS, and
    the step itself must succeed so the report runs with the code in hand. A code that is
    not 0 comes back on the second try here too."""
    codes = [code] if code == 0 else [code, code]
    _, _, outputs, _ = _doctor_tries(tmp_path, codes)
    assert outputs["exit_code"] == str(code)
    assert _runner_file(tmp_path, "doctor.txt") == f"try {len(codes)}\n"


@_bash
def test_a_doctor_that_passes_runs_once_and_never_waits(tmp_path):
    tries, waits, outputs, _ = _doctor_tries(tmp_path, [0])
    assert (tries, waits) == (1, [])
    assert outputs == {"exit_code": "0"}
    assert [_runner_file(tmp_path, name) for name in FIRST_FILES] == [None, None]


@_bash
@pytest.mark.parametrize(
    ("codes", "decides"),
    [([1, 0], "0"), ([1, 1], "1"), ([2, 1], "1")],
    ids=["fails-then-passes", "fails-twice", "crashes-then-fails"],
)
def test_a_doctor_that_fails_runs_once_more_after_the_pause_and_the_second_try_decides(
    tmp_path, codes, decides
):
    """Exactly one more try, after the step's pause, whatever failed. The first try's
    output and code are kept apart for the report, in files that already hold them during
    the pause, and no step output carries them: the step's timeout could cut that line."""
    tries, waits, outputs, held = _doctor_tries(tmp_path, codes)
    assert tries == 2
    assert waits == [_step("doctor", DOCTOR)["env"][SECOND_TRY]]
    assert outputs == {"exit_code": decides}
    assert held == f"{codes[0]}\ntry 1\n"
    assert _runner_file(tmp_path, "doctor.txt") == "try 2\n"
    assert _runner_file(tmp_path, "doctor-first.txt") == "try 1\n"
    assert _runner_file(tmp_path, "doctor-first-exit-code.txt") == f"{codes[0]}\n"


ALL_RAN = "checkout=success python=success uv=success install=success auth=success doctor=success"


def _report(
    tmp_path: Path,
    *,
    output: str | None,
    exit_code: str,
    open_issue: str = "",
    steps: str = ALL_RAN,
    first_output: str | None = None,
    first_exit: str = "",
) -> tuple[list[str], dict[str, str], str, str]:
    """Run the report step. Returns (gh calls, body files by subcommand, summary, stdout)."""
    runner = tmp_path / "runner"
    runner.mkdir()
    if output is not None:
        (runner / "doctor.txt").write_text(output, encoding="utf-8")
    if first_output is not None:
        (runner / "doctor-first.txt").write_text(first_output, encoding="utf-8")
    if first_exit:
        # As the doctor step writes it, with `echo`.
        (runner / "doctor-first-exit-code.txt").write_text(f"{first_exit}\n", encoding="utf-8")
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
    return logged[1:], kept, summary, done.stdout


def _verbs(calls: list[str]) -> list[str]:
    return [" ".join(call.split()[:2]) for call in calls]


@_bash
def test_a_failing_run_with_no_open_issue_opens_one(tmp_path):
    calls, bodies, summary, _ = _report(tmp_path, output=FAILING_TABLE, exit_code="1")
    assert _verbs(calls) == ["issue create"]
    title = _step("doctor", REPORT)["env"]["ISSUE_TITLE"]
    assert f"--title {title} --assignee owner --body-file" in calls[0]
    assert "✗ Billing enabled" in bodies["create"]
    assert "embrapa-dashboard-commodities: Cloud Scheduler refused" in bodies["create"]
    assert "## 🩺 Weekly doctor: failed" in summary


@_bash
def test_a_failing_run_updates_the_open_issue_instead_of_opening_another(tmp_path):
    calls, bodies, _, _ = _report(tmp_path, output=FAILING_TABLE, exit_code="1", open_issue="7")
    assert _verbs(calls) == ["issue edit", "issue comment"]
    assert all(call.split()[2] == "7" for call in calls)
    assert "✗ Billing enabled" in bodies["edit"]
    assert bodies["comment"].startswith("Still failing in https://github.com/o/r/actions/runs/9")


@_bash
def test_a_passing_run_closes_the_open_issue(tmp_path):
    calls, _, summary, stdout = _report(
        tmp_path, output=WARNING_TABLE, exit_code="0", open_issue="7"
    )
    assert _verbs(calls) == ["issue close"]
    assert calls[0].startswith("issue close 7 --repo o/r --comment Every check passed in ")
    assert "## 🩺 Weekly doctor: passed\n" in summary
    assert "::warning" not in stdout, "a pass on the first try has nothing to warn about"


@_bash
def test_a_warning_only_run_opens_nothing(tmp_path):
    """The doctor's ⚠ is a prompt to look, not a failure; it never opens the issue."""
    calls, _, summary, _ = _report(tmp_path, output=WARNING_TABLE, exit_code="0")
    assert calls == []
    assert "**Warnings (they never fail the run):** Gold backup" in summary


@_bash
def test_a_doctor_that_never_ran_still_opens_the_issue(tmp_path):
    """Authentication failed, so there is no output and no exit code. A monitor that
    breaks must not go quiet."""
    steps = "checkout=success python=success uv=success install=success auth=failure doctor="
    calls, bodies, summary, _ = _report(tmp_path, output=None, exit_code="", steps=steps)
    assert _verbs(calls) == ["issue create"]
    assert "The doctor did not finish" in bodies["create"]
    assert "First step that did not succeed: auth." in bodies["create"]
    assert "## 🩺 Weekly doctor: did not finish" in summary


@_bash
def test_a_pass_on_the_second_try_closes_the_issue_and_leaves_a_warning(tmp_path):
    """Green, because the doctor that decides passed, and closing, because the issue
    would otherwise wait a week for the next run. The warning is the trace of a source
    that needed the second try: nobody opens the summary of a green run."""
    calls, _, summary, stdout = _report(
        tmp_path,
        first_output=FAILING_TABLE,
        first_exit="1",
        output=WARNING_TABLE,
        exit_code="0",
        open_issue="7",
    )
    assert _verbs(calls) == ["issue close"]
    assert (
        " on the second try, so this closes. In the first, it exited 1, failing Billing "
        in (calls[0])
    )
    assert "::warning title=Weekly doctor passed on its second try::" in stdout
    assert "## 🩺 Weekly doctor: passed on the second try" in summary
    assert "<summary>The first try's whole report</summary>" in summary


@_bash
def test_a_failure_on_both_tries_updates_the_issue_and_says_so(tmp_path):
    calls, bodies, _, stdout = _report(
        tmp_path,
        first_output=FAILING_TABLE,
        first_exit="1",
        output=FAILING_TABLE,
        exit_code="1",
        open_issue="7",
    )
    assert _verbs(calls) == ["issue edit", "issue comment"]
    assert (
        "- **Tries:** two, a pause apart. In the first, it exited 1, failing Billing"
        in (bodies["edit"])
    )
    assert ", on both tries: Billing enabled." in bodies["comment"]
    assert "::warning" not in stdout


@_bash
def test_a_second_try_cut_by_the_timeout_still_reports_the_first(tmp_path):
    """The step's timeout cut the second try: no exit code, its output cut short, and only
    what the step wrote before the pause. The issue still names what the first try failed,
    and blames no step before the doctor, which the first try got past."""
    calls, bodies, summary, _ = _report(
        tmp_path,
        first_output=FAILING_TABLE,
        first_exit="1",
        output="try 2, cut short\n",
        exit_code="",
        steps=ALL_RAN.replace("doctor=success", "doctor=failure"),
        open_issue="7",
    )
    assert _verbs(calls) == ["issue edit", "issue comment"]
    assert "## 🩺 Weekly doctor: did not finish its second try" in summary
    assert (
        "- **Tries:** two, a pause apart. In the first, it exited 1, failing Billing enabled; "
        "what follows is the second."
    ) in bodies["edit"]
    assert (
        "The second try did not finish. First step that did not succeed: doctor."
        in (bodies["edit"])
    )
    assert "An authentication failure" not in bodies["edit"]
    assert bodies["comment"].endswith(
        "In the first try, it exited 1, failing Billing enabled; the second did not finish.\n"
    )
