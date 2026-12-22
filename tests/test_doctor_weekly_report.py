"""scripts/doctor_weekly_report.py: what a weekly doctor run decides and writes.

`.github/workflows/doctor-weekly.yml` runs `embrapa doctor`, keeps what it printed and hands
that to this script with the exit code. Three things in it fail silently when wrong, and
each has tests here:

* The VERDICT is the exit code. A warning (a ✓ row carrying ⚠) is the doctor saying "look",
  not "broken". A run that read it as a failure would open the issue every week the Gold
  backup is 15 days old, and an issue that cries wolf gets closed unread.
* The table is parsed only to QUOTE the failing rows. It is Rich's table, made for people,
  so the parser is tested against the REAL command's output (cli.doctor_cmd through Typer),
  at the width the workflow sets and at Rich's default width. A change to the table must
  break a test here, not leave the issue with nothing to quote.
* A doctor that never ran (authentication or the install failed), or that crashed before
  its table, must still produce an issue that says so and names the cause.
* A doctor that failed gets a second try, and only the SECOND decides. The first is only
  reported: what failed in it, in the summary, the issue, its comment and the closing one.
"""

from __future__ import annotations

import importlib.util
import sys
from datetime import UTC, datetime
from pathlib import Path

import pytest
import yaml
from rich.console import Console
from typer.testing import CliRunner

from embrapa_dashboard import cli
from embrapa_dashboard.doctor import CheckResult

REPO = Path(__file__).resolve().parents[1]
_SCRIPT = REPO / "scripts" / "doctor_weekly_report.py"
_spec = importlib.util.spec_from_file_location("doctor_weekly_report", _SCRIPT)
report = importlib.util.module_from_spec(_spec)
# Registered before it runs: @dataclass looks its own module up in sys.modules.
sys.modules[_spec.name] = report
_spec.loader.exec_module(report)

WORKFLOW = REPO / ".github" / "workflows" / "doctor-weekly.yml"
DOCTOR_STEP = "Run embrapa doctor against production"


def _workflow_columns() -> int:
    """The table width the workflow gives Rich, read from the workflow itself."""
    steps = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))["jobs"]["doctor"]["steps"]
    step = next(s for s in steps if s.get("name") == DOCTOR_STEP)
    return int(step["env"]["COLUMNS"])


NOW = datetime(2026, 12, 28, 12, 41, tzinfo=UTC)
RUN = "https://github.com/o/r/actions/runs/123"
ALL_RAN = {"install": "success", "auth": "success", "doctor": "success"}

BILLING = (
    "BILLING DISABLED on embrapa-dashboard-commodities: Cloud Scheduler refused with "
    "BILLING_DISABLED. Scheduled ingestion cannot start, and BigQuery runs in sandbox mode, "
    "where reads still answer, so the BigQuery checks stay green. Re-enable billing in the "
    "console, then follow docs/operations_runbook.md § Billing disabled"
)
STALE = "⚠ stale: latest=2026-11-18 03:25 UTC (33d ago > 14d threshold)"
SPEND = "skipped: 403 Access Denied: permission bigquery.jobs.listAll denied"
SHARED = "code(s) present in BOTH tables of a banco — ibge_ppm: 2670, 2682"

FAILING_RUN = [
    CheckResult(".env parsed", True, "products=3405,3435,3436"),
    CheckResult("Billing enabled", False, BILLING),
    CheckResult("BigQuery spend (30 days)", True, SPEND),
    CheckResult("Gold backup freshness", True, STALE),
    CheckResult("Shared code across SIDRA tables", False, SHARED),
]
WARNING_RUN = [
    CheckResult(".env parsed", True, "products=3405,3435,3436"),
    CheckResult("BigQuery spend (30 days)", True, SPEND),
    CheckResult("Gold backup freshness", True, STALE),
]


def _render(monkeypatch: pytest.MonkeyPatch, results: list[CheckResult], width: int):
    """What `embrapa doctor` prints for these results, through the real command."""
    monkeypatch.setattr(cli.doctor, "run_all", lambda: results)
    monkeypatch.setattr(cli, "console", Console(legacy_windows=False, width=width))
    done = CliRunner().invoke(cli.app, ["doctor"])
    return done.output, done.exit_code


def _build(output: str, exit_code: str, steps: dict[str, str] | None = None, **first: str):
    return report.build(output, exit_code, steps or ALL_RAN, RUN, NOW, **first)


# ── The parser, against the real command ─────────────────────────────────────


@pytest.mark.parametrize("width", [80, None], ids=["rich-default", "workflow-COLUMNS"])
def test_every_row_of_the_real_table_is_read_back_whole(monkeypatch, width):
    """Each check comes back with its mark, its name and its WHOLE detail, however many
    lines Rich wrapped it onto. At 80 columns the billing detail spans several lines."""
    printed, code = _render(monkeypatch, FAILING_RUN, width or _workflow_columns())
    assert code == 1
    rows = report.parse_rows(printed)
    assert [(r.mark, r.name, r.detail) for r in rows] == [
        ("✓" if r.ok else "✗", r.name, r.detail) for r in FAILING_RUN
    ]


def test_the_workflow_width_keeps_a_word_that_80_columns_would_cut(monkeypatch):
    """Why the workflow sets COLUMNS. Rich CUTS a word wider than the Detail column, with
    an ellipsis, instead of wrapping it, and at its default 80 columns that column holds
    34 characters next to the doctor's longest check name (measured, v1.108.81). A
    BigQuery resource path is longer than that, and so is a URL."""
    word = "region-us-central1.INFORMATION_SCHEMA.JOBS_BY_PROJECT"
    results = [
        CheckResult("IBGE SIDRA silvicultura reachable", True, "ok"),
        CheckResult("BigQuery spend (30 days)", True, f"skipped: 403 Access Denied: {word}"),
    ]
    narrow, _ = _render(monkeypatch, results, 80)
    wide, _ = _render(monkeypatch, results, _workflow_columns())
    assert word not in report.parse_rows(narrow)[1].detail
    assert report.parse_rows(wide)[1].detail == results[1].detail


def test_the_parser_ignores_everything_that_is_not_a_check_row():
    text = "\n".join(
        [
            "Traceback (most recent call last):",
            "                embrapa doctor",
            "┏━━━━━┳━━━━━━━┳━━━━━━━━┓",
            "┃     ┃ Check ┃ Detail ┃",
            "┡━━━━━╇━━━━━━━╇━━━━━━━━┩",
            "│ \x1b[32m✓\x1b[0m   │ a     │ ok     │",
            "└─────┴───────┴────────┘",
            "All checks passed",
        ]
    )
    assert [(r.mark, r.name, r.detail) for r in report.parse_rows(text)] == [("✓", "a", "ok")]


def test_a_detail_containing_the_cell_separator_stays_whole():
    rows = report.parse_rows("│ ✗   │ a     │ left │ right │")
    assert [(r.name, r.detail) for r in rows] == [("a", "left │ right")]


# ── The verdict ──────────────────────────────────────────────────────────────


def test_the_verdict_is_the_exit_code_never_the_table():
    """The table is quoted, not judged: a run is what the doctor's exit code says."""
    failing_row = "│ ✗   │ a     │ broken │"
    passing_row = "│ ✓   │ a     │ fine   │"
    assert _build(failing_row, "0").verdict == "pass"
    assert _build(passing_row, "1").verdict == "fail"
    assert _build(passing_row, "").verdict == "fail"  # the doctor never finished


def test_a_warning_only_run_passes_and_names_its_warnings(monkeypatch):
    printed, code = _render(monkeypatch, WARNING_RUN, 160)
    assert code == 0
    built = _build(printed, str(code))
    assert built.verdict == "pass"
    assert "**Warnings (they never fail the run):** Gold backup freshness" in built.summary
    assert "**Skipped (nothing to judge with this identity):** BigQuery spend" in built.summary
    assert "3 checks: 3 passed (1 with a warning, 1 skipped), 0 failed." in built.summary


# ── What a failing run writes ────────────────────────────────────────────────


def test_a_failing_run_quotes_each_failing_row_whole(monkeypatch):
    printed, code = _render(monkeypatch, FAILING_RUN, 160)
    built = _build(printed, str(code))
    assert built.verdict == "fail"
    assert "- **Failing:** Billing enabled, Shared code across SIDRA tables" in built.issue
    quoted = built.issue.split("### Failing checks", 1)[1].split("````", 2)[1]
    assert "✗ Billing enabled" in quoted
    assert "✗ Shared code across SIDRA tables" in quoted
    # The detail is re-wrapped for reading, so compare words, not lines.
    assert " ".join(BILLING.split()) in " ".join(quoted.split())
    assert all(len(line) <= report.WRAP_WIDTH for line in quoted.splitlines())
    # A row that only warns is mentioned, apart from the failures.
    assert "Also warning, which alone would not have opened this: Gold backup freshness." in (
        built.issue
    )
    assert RUN in built.issue
    assert built.comment == (
        f"Still failing in {RUN} (2026-12-28 12:41 UTC): "
        "Billing enabled, Shared code across SIDRA tables.\n"
    )


def test_a_doctor_that_crashed_before_its_table_is_quoted_by_its_last_lines():
    traceback = "\n".join(
        [
            "Traceback (most recent call last):",
            '  File "cli.py", line 1, in doctor_cmd',
            "pydantic_core._pydantic_core.ValidationError: 1 validation error for Settings",
            "gcp_project_id",
            "  Field required",
        ]
    )
    built = _build(traceback, "1")
    assert built.verdict == "fail"
    assert "The doctor exited 1 without printing a failing row" in built.issue
    assert "  Field required" in built.issue
    assert "the doctor exited 1 before its report." in built.comment


def test_a_doctor_that_did_not_run_names_the_first_step_that_failed():
    steps = {
        "checkout": "success",
        "install": "success",
        "auth": "failure",
        "doctor": "skipped",
    }
    built = _build("", "", steps)
    assert built.verdict == "fail"
    assert "## 🩺 Weekly doctor: did not finish" in built.summary
    assert "First step that did not succeed: auth." in built.issue
    assert "auth: failure, doctor: skipped" in built.issue
    assert "docs/iam_setup.md" in built.issue
    assert "the doctor did not finish." in built.comment


def test_the_issue_body_stays_under_githubs_limit():
    """GitHub refuses an issue body over 65,536 characters; a runaway log must not cost
    the issue itself."""
    flood = "\n".join(f"log line {i} " + "x" * 200 for i in range(2000))
    built = _build(flood + "\n│ ✗   │ a     │ broken │", "1")
    assert len(built.issue) < 65_536
    assert "[… cut from the top …]" in built.issue
    assert "✗ a" in built.issue


def test_a_passing_run_writes_the_closing_comment():
    built = _build("│ ✓   │ a     │ fine   │", "0")
    assert built.close == (
        f"Every check passed in {RUN} (2026-12-28 12:41 UTC), so this closes. "
        "Any warnings are in that run's summary.\n"
    )


# ── A second try ─────────────────────────────────────────────────────────────

FAILING_ROW = "│ ✗   │ a     │ broken │"
PASSING_ROW = "│ ✓   │ a     │ fine   │"


def test_the_second_try_decides_never_the_first():
    """The workflow hands over the SECOND try as --output/--exit-code; the first try's
    code is never read for the verdict, whichever way the two differ."""
    assert _build(PASSING_ROW, "0", first_output=FAILING_ROW, first_exit_code="1").verdict == (
        "pass"
    )
    assert _build(FAILING_ROW, "1", first_output=FAILING_ROW, first_exit_code="2").verdict == (
        "fail"
    )


@pytest.mark.parametrize("first_exit_code", ["", "0"], ids=["no-code", "zero"])
def test_a_first_code_that_is_empty_or_0_means_there_was_no_second_try(first_exit_code):
    """The workflow only retries a doctor that did not exit 0, so neither code is a
    first try that failed, whatever file sits beside it."""
    built = _build(PASSING_ROW, "0", first_output=FAILING_ROW, first_exit_code=first_exit_code)
    assert "## 🩺 Weekly doctor: passed\n" in built.summary
    assert "First try" not in built.summary
    assert "second try" not in built.close


def test_a_pass_on_the_second_try_names_what_failed_in_the_first(monkeypatch):
    first, first_code = _render(monkeypatch, FAILING_RUN, 160)
    second, code = _render(monkeypatch, WARNING_RUN, 160)
    built = _build(second, str(code), first_output=first, first_exit_code=str(first_code))
    assert built.verdict == "pass"
    assert "## 🩺 Weekly doctor: passed on the second try" in built.summary
    assert (
        "**First try:** it exited 1, failing Billing enabled, Shared code across SIDRA tables. "
        "The doctor ran once more after a pause, and the rest of this summary is that second "
        "try, which decides."
    ) in built.summary
    # The counts are the second try's: it is the one that decides.
    assert "3 checks: 3 passed (1 with a warning, 1 skipped), 0 failed." in built.summary
    first_report = built.summary.split("<summary>The first try's whole report</summary>", 1)
    assert len(first_report) == 2
    assert "Billing enabled" in first_report[1]
    assert built.close == (
        f"Every check passed in {RUN} (2026-12-28 12:41 UTC) on the second try, so this "
        "closes. In the first, it exited 1, failing Billing enabled, Shared code across SIDRA "
        "tables. Any warnings are in that run's summary.\n"
    )


def test_a_failure_on_both_tries_says_so_in_the_issue_and_the_comment(monkeypatch):
    printed, code = _render(monkeypatch, FAILING_RUN, 160)
    built = _build(printed, str(code), first_output=printed, first_exit_code=str(code))
    assert built.verdict == "fail"
    assert "## 🩺 Weekly doctor: failed on both tries" in built.summary
    assert (
        "- **Tries:** two, a pause apart. In the first, it exited 1, failing Billing enabled, "
        "Shared code across SIDRA tables; what follows is the second."
    ) in built.issue
    assert built.comment == (
        f"Still failing in {RUN} (2026-12-28 12:41 UTC), on both tries: "
        "Billing enabled, Shared code across SIDRA tables.\n"
    )
    # The first try's whole report goes to the summary only: the issue already holds the
    # second's, and GitHub refuses a body over 65,536 characters.
    assert "The first try's whole report" not in built.issue
    assert "<summary>The first try's whole report</summary>" in built.summary


def test_a_second_try_that_did_not_finish_names_the_first_and_blames_no_step(monkeypatch):
    """The step's timeout cut the second try: no exit code, so the run fails. What the first
    try failed is the only report there is, and the steps before the doctor did succeed
    (the first try ran), so the issue sends nobody to the identity."""
    first, first_code = _render(monkeypatch, FAILING_RUN, 160)
    steps = {**ALL_RAN, "doctor": "failure"}
    built = _build("", "", steps, first_output=first, first_exit_code=str(first_code))
    assert built.verdict == "fail"
    assert "## 🩺 Weekly doctor: did not finish its second try" in built.summary
    assert (
        "- **Tries:** two, a pause apart. In the first, it exited 1, failing Billing enabled, "
        "Shared code across SIDRA tables; what follows is the second."
    ) in built.issue
    assert "The second try did not finish. First step that did not succeed: doctor." in (
        built.issue
    )
    assert "docs/iam_setup.md" not in built.issue
    assert built.comment == (
        f"Still failing in {RUN} (2026-12-28 12:41 UTC). In the first try, it exited 1, "
        "failing Billing enabled, Shared code across SIDRA tables; the second did not finish.\n"
    )


def test_a_first_try_that_stopped_before_its_table_is_named_so():
    built = _build(
        PASSING_ROW, "0", first_output="Traceback (most recent call last):", first_exit_code="1"
    )
    assert "**First try:** it exited 1 without a failing row, before its report." in (built.summary)


def test_the_issue_body_stays_under_githubs_limit_with_two_tries():
    flood = "\n".join(f"log line {i} " + "x" * 200 for i in range(2000))
    noisy = flood + "\n" + FAILING_ROW
    built = _build(noisy, "1", first_output=noisy, first_exit_code="1")
    assert len(built.issue) < 65_536
    assert "✗ a" in built.issue


# ── The command line the workflow calls ──────────────────────────────────────


def test_main_prints_the_verdict_and_writes_the_four_files(tmp_path, capsys):
    output = tmp_path / "doctor.txt"
    output.write_text("│ ✗   │ a     │ broken │\n", encoding="utf-8")
    out_dir = tmp_path / "report"
    assert (
        report.main(
            [
                "--output",
                str(output),
                "--exit-code",
                "1",
                "--steps",
                "install=success auth=success doctor=success",
                "--run-url",
                RUN,
                "--out-dir",
                str(out_dir),
            ]
        )
        == 0
    )
    assert capsys.readouterr().out == "fail\n"
    assert sorted(p.name for p in out_dir.iterdir()) == [
        "close.md",
        "comment.md",
        "issue.md",
        "summary.md",
    ]
    assert "✗ a" in (out_dir / "issue.md").read_text(encoding="utf-8")


def test_main_reports_a_missing_output_file_as_a_doctor_that_did_not_run(tmp_path, capsys):
    out_dir = tmp_path / "report"
    report.main(
        [
            "--output",
            str(tmp_path / "never-written.txt"),
            "--steps",
            "install=failure auth= doctor=",
            "--run-url",
            RUN,
            "--out-dir",
            str(out_dir),
        ]
    )
    assert capsys.readouterr().out == "fail\n"
    issue = (out_dir / "issue.md").read_text(encoding="utf-8")
    assert "First step that did not succeed: install." in issue
    assert "auth: not reached" in issue


def test_main_reads_the_first_try_only_when_there_was_one(tmp_path, capsys):
    """The workflow always passes --first-output; the file exists only after a second
    try, and --first-exit-code is empty otherwise."""
    second = tmp_path / "doctor.txt"
    second.write_text(PASSING_ROW + "\n", encoding="utf-8")
    first = tmp_path / "doctor-first.txt"
    first.write_text(FAILING_ROW + "\n", encoding="utf-8")
    common = ["--output", str(second), "--exit-code", "0", "--run-url", RUN]
    retried = ["--first-output", str(first), "--first-exit-code", "1"]
    not_retried = ["--first-output", str(tmp_path / "never-written.txt"), "--first-exit-code", ""]
    report.main([*common, *retried, "--out-dir", str(tmp_path / "two")])
    report.main([*common, *not_retried, "--out-dir", str(tmp_path / "one")])
    assert capsys.readouterr().out == "pass\npass\n"
    two = (tmp_path / "two" / "summary.md").read_text(encoding="utf-8")
    one = (tmp_path / "one" / "summary.md").read_text(encoding="utf-8")
    assert "**First try:** it exited 1, failing a. " in two
    assert "First try" not in one


def test_steps_keep_their_order_and_their_empty_outcomes():
    assert report.parse_steps("install=success auth=failure doctor=") == {
        "install": "success",
        "auth": "failure",
        "doctor": "",
    }
