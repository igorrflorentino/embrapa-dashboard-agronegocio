"""Turn one `embrapa doctor` run into the weekly workflow's verdict, summary and issue text.

Called by `.github/workflows/doctor-weekly.yml` after its doctor step; nothing else calls
it. Standard library only, and run with the runner's own `python3`, because it must still
report when the install or the Google Cloud authentication failed and the doctor never ran.

    python3 scripts/doctor_weekly_report.py --output doctor.txt --exit-code 1 \
        --steps "install=success auth=success doctor=success" \
        --run-url https://github.com/OWNER/REPO/actions/runs/1 --out-dir report

Prints the verdict, ``pass`` or ``fail``, and writes four Markdown files into --out-dir:
``summary.md`` (the run's summary page), ``issue.md`` (the issue body), ``comment.md``
(what a failing run adds to an issue that is already open) and ``close.md`` (the comment
that closes it).

The verdict is the doctor's EXIT CODE, never the parsed table. 0 passes; anything else
fails, including an empty code, which means the doctor never finished. That keeps the
doctor's own rule for warnings: a ✓ row whose detail carries ⚠ (a stale backup, a lagging
source) does not fail the doctor, so it does not fail this run and never opens the issue.
The table is parsed only to QUOTE rows. When a non-zero exit left no ✗ row to quote (the
doctor crashed before printing its table), the issue quotes the last lines it printed.

A doctor that does not exit 0 runs a second time, a pause later (the workflow's doctor
step says why), and --output/--exit-code are then the SECOND try's: it alone decides.
--first-output/--first-exit-code are only REPORTED. The summary names the rows that failed
in the first try and keeps its whole output; the issue and its comments say there were two
tries. A first exit code that is empty or 0 means there was no second try. A second try
that did not finish (the step's timeout cut it) leaves the first as the only report, and
the texts say that the second did not finish, not that both failed.
"""

from __future__ import annotations

import argparse
import re
import sys
import textwrap
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

# The marks `embrapa doctor` prints (cli.doctor_cmd) and the prefix of a check that had
# nothing to judge (doctor._skip_ou_quebra). tests/test_doctor_weekly_report.py renders
# the real command and parses it, so a change to the table breaks a test, not the issue.
FAIL_MARK = "✗"
PASS_MARK = "✓"
WARN_MARK = "⚠"
SKIPPED = "skipped:"
CELL = "│"

_ANSI = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")
# How the doctor's own output is quoted when there is no table row to quote.
TAIL_LINES = 60
# The whole report goes into the issue too, cut from the top past this size: GitHub
# refuses an issue body over 65,536 characters, and the failing rows come first anyway.
MAX_REPORT_CHARS = 30_000
WRAP_WIDTH = 96


@dataclass
class Row:
    """One check as the table printed it, wrapped lines joined back."""

    mark: str
    name: str
    detail: str


def parse_rows(text: str) -> list[Row]:
    """The check rows of a doctor table, each wrapped row joined back into one.

    Rich wraps a long detail onto continuation lines whose mark cell is blank, so a line
    with a mark starts a row and a line without one continues the row above. Anything
    that is not a body row (the title, the borders, the header, the verdict line, a log
    line or a traceback) is ignored. A detail that contains the cell separator stays
    whole: only the first two separators split a line.
    """
    rows: list[Row] = []
    for raw in text.splitlines():
        line = _ANSI.sub("", raw).strip()
        if len(line) < 2 or not (line.startswith(CELL) and line.endswith(CELL)):
            continue
        cells = [cell.strip() for cell in line[1:-1].split(CELL, 2)]
        if len(cells) != 3:
            continue
        mark, name, detail = cells
        if mark:
            rows.append(Row(mark, name, detail))
        elif rows:
            last = rows[-1]
            last.name = " ".join(part for part in (last.name, name) if part)
            last.detail = " ".join(part for part in (last.detail, detail) if part)
    return rows


@dataclass
class Report:
    verdict: str
    summary: str
    issue: str
    comment: str
    close: str


def _fence(text: str) -> str:
    # Four backticks: the doctor's details quote commands in single backticks.
    return f"````text\n{text.rstrip()}\n````"


def _wrapped(row: Row) -> str:
    detail = textwrap.fill(
        row.detail or "(no detail)",
        width=WRAP_WIDTH,
        initial_indent="    ",
        subsequent_indent="    ",
        break_long_words=False,
        break_on_hyphens=False,
    )
    return f"{row.mark} {row.name}\n{detail}"


def _tail(text: str, lines: int = TAIL_LINES) -> str:
    kept = text.rstrip().splitlines()[-lines:]
    return "\n".join(kept) if kept else "(the doctor printed nothing)"


def _whole_report(text: str, title: str = "The whole report") -> str:
    body = text.rstrip() or "(the doctor printed nothing)"
    if len(body) > MAX_REPORT_CHARS:
        body = "[… cut from the top …]\n" + body[-MAX_REPORT_CHARS:]
    return f"<details><summary>{title}</summary>\n\n" + _fence(body) + "\n\n</details>"


def _names(rows: list[Row]) -> str:
    return ", ".join(row.name for row in rows)


def _first_failed(first_exit_code: str, first_failing: list[Row]) -> str:
    """What the first try failed on, for a line that says there were two tries."""
    if first_failing:
        return f"it exited {first_exit_code}, failing {_names(first_failing)}"
    return f"it exited {first_exit_code} without a failing row, before its report"


def build(
    output: str,
    exit_code: str,
    steps: dict[str, str],
    run_url: str,
    now: datetime,
    first_output: str = "",
    first_exit_code: str = "",
) -> Report:
    """Everything the workflow writes, from the doctor's printed output and exit code.

    ``output`` and ``exit_code`` are the try that decides: the second one when there was a
    second try, which ``first_exit_code`` (neither empty nor 0) says.
    """
    when = f"{now:%Y-%m-%d %H:%M} UTC"
    rows = parse_rows(output)
    failing = [r for r in rows if r.mark == FAIL_MARK]
    passed = [r for r in rows if r.mark == PASS_MARK]
    warnings = [r for r in passed if WARN_MARK in r.detail]
    skipped = [r for r in passed if r.detail.startswith(SKIPPED)]
    finished = exit_code != ""
    verdict = "pass" if exit_code == "0" else "fail"
    retried = first_exit_code not in ("", "0")
    first_failing = [r for r in parse_rows(first_output) if r.mark == FAIL_MARK] if retried else []

    if verdict == "pass":
        headline = "passed on the second try" if retried else "passed"
    elif finished:
        headline = "failed on both tries" if retried else "failed"
    else:
        headline = "did not finish its second try" if retried else "did not finish"

    counts = (
        f"{len(rows)} checks: {len(passed)} passed ({len(warnings)} with a warning, "
        f"{len(skipped)} skipped), {len(failing)} failed."
    )
    summary = [f"## 🩺 Weekly doctor: {headline}", ""]
    if retried:
        summary += [
            f"**First try:** {_first_failed(first_exit_code, first_failing)}. The doctor ran "
            "once more after a pause, and the rest of this summary is that second try, "
            "which decides.",
            "",
        ]
    if finished:
        summary += [counts, ""]
    else:
        summary += [_steps_line(steps), ""]
    if failing:
        summary += [f"**Failing:** {_names(failing)}", ""]
    if warnings:
        summary += [f"**Warnings (they never fail the run):** {_names(warnings)}", ""]
    if skipped:
        summary += [
            f"**Skipped (nothing to judge with this identity):** {_names(skipped)}",
            "",
        ]
    if output.strip():
        summary += [_whole_report(output), ""]
    # The summary only: the issue already holds the second try's whole report, and two
    # of them would bring the body near GitHub's 65,536-character limit.
    if retried and first_output.strip():
        summary += [_whole_report(first_output, "The first try's whole report"), ""]

    issue = ["`embrapa doctor` did not pass against production in the weekly run.", ""]
    issue += [f"- **Run:** {run_url}", f"- **When:** {when}"]
    if retried:
        issue += [
            f"- **Tries:** two, a pause apart. In the first, "
            f"{_first_failed(first_exit_code, first_failing)}; what follows is the second."
        ]
    if failing:
        issue += [f"- **Failing:** {_names(failing)}", "", "### Failing checks", ""]
        issue += [_fence("\n\n".join(_wrapped(r) for r in failing))]
    elif finished:
        issue += [
            "",
            f"The doctor exited {exit_code} without printing a failing row, so it stopped "
            "before its report. The last lines it printed:",
            "",
            _fence(_tail(output)),
        ]
    elif retried:
        # The first try ran, so the steps before the doctor did succeed: no hint about them.
        issue += ["", f"The second try did not finish. {_steps_line(steps)}"]
        if output.strip():
            issue += ["", "The last lines it printed:", "", _fence(_tail(output))]
    else:
        issue += [
            "",
            "The doctor did not finish, because a step before it, or the doctor itself, "
            f"did not succeed. {_steps_line(steps)}",
            "",
            "An authentication failure usually means the `sa-doctor-ci` service account, "
            "its `workloadIdentityUser` binding or the `GCP_DOCTOR_SERVICE_ACCOUNT` "
            "variable changed: see docs/iam_setup.md.",
        ]
        if output.strip():
            issue += ["", "The last lines the doctor printed:", "", _fence(_tail(output))]
    if warnings:
        issue += [
            "",
            f"Also warning, which alone would not have opened this: {_names(warnings)}.",
        ]
    if output.strip():
        issue += ["", _whole_report(output)]
    issue += [
        "",
        "---",
        "",
        "Kept by `.github/workflows/doctor-weekly.yml`. Each failing run rewrites this "
        "body and adds a comment, and the first run in which every check passes closes "
        "it. Warnings (⚠) never open it. What each check needs from the read-only "
        "identity, and why some say `skipped:` there: docs/operations_runbook.md, "
        "section Weekly doctor.",
    ]

    if failing:
        still = _names(failing)
    elif finished:
        still = f"the doctor exited {exit_code} before its report"
    else:
        still = "the doctor did not finish"
    if retried and not finished:
        comment = (
            f"Still failing in {run_url} ({when}). In the first try, "
            f"{_first_failed(first_exit_code, first_failing)}; the second did not finish."
        )
    else:
        tries = ", on both tries" if retried else ""
        comment = f"Still failing in {run_url} ({when}){tries}: {still}."
    if retried:
        close = (
            f"Every check passed in {run_url} ({when}) on the second try, so this closes. "
            f"In the first, {_first_failed(first_exit_code, first_failing)}. "
            "Any warnings are in that run's summary."
        )
    else:
        close = (
            f"Every check passed in {run_url} ({when}), so this closes. "
            "Any warnings are in that run's summary."
        )
    return Report(
        verdict=verdict,
        summary="\n".join(summary).rstrip() + "\n",
        issue="\n".join(issue).rstrip() + "\n",
        comment=comment + "\n",
        close=close + "\n",
    )


def _steps_line(steps: dict[str, str]) -> str:
    cause = next((name for name, outcome in steps.items() if outcome != "success"), None)
    listed = ", ".join(f"{name}: {outcome or 'not reached'}" for name, outcome in steps.items())
    if cause is None:
        return f"Steps: {listed}."
    return f"First step that did not succeed: {cause}. Steps: {listed}."


def parse_steps(text: str) -> dict[str, str]:
    """``"install=success auth=failure doctor="`` → an ordered {step: outcome} mapping."""
    steps: dict[str, str] = {}
    for pair in text.split():
        name, _, outcome = pair.partition("=")
        steps[name] = outcome
    return steps


def _read(path: Path | None) -> str:
    """A file the doctor step may not have written: the step never ran, or no second try."""
    if path is None or not path.exists():
        return ""
    return path.read_text(encoding="utf-8", errors="replace")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--output", type=Path, required=True, help="the doctor's printed output")
    parser.add_argument("--exit-code", default="", help="the doctor's exit code; empty if none")
    parser.add_argument(
        "--first-output", type=Path, help="the first try's output, when there was a second try"
    )
    parser.add_argument(
        "--first-exit-code", default="", help="the first try's exit code; empty if no second try"
    )
    parser.add_argument("--steps", default="", help='"name=outcome ..." for the job\'s steps')
    parser.add_argument("--run-url", required=True)
    parser.add_argument("--out-dir", type=Path, required=True)
    args = parser.parse_args(argv)

    report = build(
        _read(args.output),
        args.exit_code.strip(),
        parse_steps(args.steps),
        args.run_url,
        datetime.now(UTC),
        first_output=_read(args.first_output),
        first_exit_code=args.first_exit_code.strip(),
    )
    args.out_dir.mkdir(parents=True, exist_ok=True)
    for name in ("summary", "issue", "comment", "close"):
        (args.out_dir / f"{name}.md").write_text(
            getattr(report, name), encoding="utf-8", newline="\n"
        )
    print(report.verdict)
    return 0


if __name__ == "__main__":
    sys.exit(main())
