"""The publication chain depends only on pinned and verified inputs (ADR 040).

The checks read the workflow files as text, like the other workflow tests:
PyYAML is not in the standard library.
"""

from __future__ import annotations

import ast
import json
import os
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

from kpop_scraping.workflow_commands import escape_data
from tests.test_artifacts_gate import gate_arguments
from tests.test_rebuild_database import job_steps

ROOT = Path(__file__).resolve().parents[1]
WORKFLOWS = ROOT / ".github" / "workflows"
CRON = WORKFLOWS / "daily-puzzles-cron.yml"

USES = re.compile(r"^\s*(?:-\s+)?uses:\s*(\S+)(.*)$")
PINNED = re.compile(r"^[\w.-]+/[\w./-]+@[0-9a-f]{40}$")
VERSION_COMMENT = re.compile(r"^\s+# v\d+\.\d+\.\d+$")


def workflows() -> list[Path]:
    return sorted(WORKFLOWS.glob("*.yml"))


def uses_lines(path: Path) -> list[tuple[int, str, str]]:
    """``(line number, action reference, rest of the line)`` of every ``uses:``."""
    found = []
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        match = USES.match(line)
        if match:
            found.append((number, match.group(1), match.group(2)))
    return found


def job_text(path: Path, job: str) -> str:
    body = path.read_text(encoding="utf-8").split(f"\n  {job}:\n", 1)[1]
    following = re.search(r"^  \S", body, flags=re.MULTILINE)
    return body[: following.start()] if following else body


class PinnedActionTests(unittest.TestCase):
    def test_every_action_is_pinned_to_a_full_commit_sha_with_its_version(self):
        offenders = []
        for path in workflows():
            for number, action, rest in uses_lines(path):
                if action.startswith("./"):
                    continue
                if not PINNED.match(action) or not VERSION_COMMENT.match(rest):
                    offenders.append(f"{path.name}:{number}: {action}{rest}")
        self.assertEqual(offenders, [])

    def test_each_action_uses_one_commit_across_workflows(self):
        commits: dict[str, set[str]] = {}
        for path in workflows():
            for _number, action, rest in uses_lines(path):
                name, _, sha = action.partition("@")
                commits.setdefault(name, set()).add(f"{sha}{rest}")
        self.assertEqual({name: shas for name, shas in commits.items() if len(shas) > 1}, {})

    def test_cache_matches_the_cron(self):
        cron = {action.partition("@")[2] for _n, action, _r in uses_lines(CRON) if action.startswith("actions/cache@")}
        self.assertEqual(len(cron), 1)
        for path in workflows():
            for number, action, _rest in uses_lines(path):
                if action.startswith(("actions/cache@", "actions/cache/restore@")):
                    self.assertIn(action.partition("@")[2], cron, f"{path.name}:{number}")


class AnalyticsIdTests(unittest.TestCase):
    def test_public_ids_read_the_variable_first_and_the_secret_only_as_fallback(self):
        offenders = []
        for path in workflows():
            text = path.read_text(encoding="utf-8")
            for match in re.finditer(r"secrets\.(PUBLIC_\w+)", text):
                name = match.group(1)
                if not text[: match.start()].endswith(f"vars.{name} || "):
                    line = text.count("\n", 0, match.start()) + 1
                    offenders.append(f"{path.name}:{line}: secrets.{name}")
        self.assertEqual(offenders, [])

    def test_production_build_reads_both_ids(self):
        text = (WORKFLOWS / "pages.yml").read_text(encoding="utf-8")
        for name in ("PUBLIC_CF_BEACON_TOKEN", "PUBLIC_GA4_ID"):
            self.assertIn(f"{name}: ${{{{ vars.{name} || secrets.{name} }}}}", text)


class PublishVerificationTests(unittest.TestCase):
    """The publish jobs check the downloaded files before ``git add``."""

    CASES = (
        (
            "daily-puzzles-cron.yml",
            "Apply generated data",
            "Verify downloaded data",
            [
                "python3 -m kpop_scraping.publish_file_set web/public/data --suffix .json",
                f"python3 -m kpop_scraping.web_publish {shlex.join(gate_arguments())} --require-daily-archives",
            ],
        ),
        (
            "map-pilot-refresh.yml",
            "Apply refreshed dataset",
            "Verify downloaded dataset",
            [
                "python3 -m kpop_scraping.publish_file_set data/map-pilot --only deadline-events.json",
                "python3 -m kpop_scraping.map_pilot_refresh --verify --output data/map-pilot/deadline-events.json",
            ],
        ),
    )

    def test_verification_runs_between_the_download_and_the_commit(self):
        for workflow, apply, verify, commands in self.CASES:
            with self.subTest(workflow):
                steps = job_steps((WORKFLOWS / workflow).read_text(encoding="utf-8"), "publish")
                names = [name for name, _text in steps]
                self.assertEqual(names[names.index(apply) + 1], verify, names)
                self.assertEqual(names[names.index(verify) + 1], "Publish via pull request", names)
                text = dict(steps)[verify]
                # Both commands, in this order and nothing else: the runner's
                # bash -e stops at the first one that fails.
                self.assertIn("run: |\n" + "".join(f"          {command}\n" for command in commands), text)
                self.assertEqual(text.count("python3 "), len(commands), text)
                # A failed check must fail the job: no condition, no tolerance.
                self.assertNotRegex(text, r"\n\s+(if|continue-on-error):")
                # The commit happens in the step right after the check.
                self.assertIn("\n          git add ", dict(steps)["Publish via pull request"])

    def test_jobs_that_build_the_published_site_install_without_scripts(self):
        cron = dict(job_steps(CRON.read_text(encoding="utf-8"), "daily-puzzles"))
        self.assertIn("run: npm ci --ignore-scripts\n", cron["Install web dependencies"])
        build = job_text(WORKFLOWS / "pages.yml", "build")
        self.assertIn("- run: npm ci --ignore-scripts\n", build)
        self.assertNotRegex(build, r"npm ci(?! --ignore-scripts)")
        # ignore-scripts in an .npmrc would also skip the pretest:e2e build.
        self.assertFalse((ROOT / "web" / ".npmrc").exists())
        self.assertFalse((ROOT / ".npmrc").exists())

    def test_cron_gate_is_the_one_the_generating_job_runs(self):
        script = json.loads((ROOT / "web" / "package.json").read_text(encoding="utf-8"))["scripts"]
        self.assertIn("kpop_scraping.web_publish --output-dir web/public/data --verify", script["artifacts:verify"])
        steps = dict(job_steps(CRON.read_text(encoding="utf-8"), "daily-puzzles"))
        self.assertIn("run: npm run artifacts:verify\n", steps["Verify published artifacts"])


class DeployToolingTests(unittest.TestCase):
    def setUp(self):
        self.deploy = job_text(WORKFLOWS / "pages.yml", "deploy")
        self.package = json.loads((ROOT / "web" / "package.json").read_text(encoding="utf-8"))
        self.lock = json.loads((ROOT / "web" / "package-lock.json").read_text(encoding="utf-8"))

    def test_wrangler_is_an_exact_dev_dependency_in_the_lockfile(self):
        version = self.package["devDependencies"]["wrangler"]
        self.assertRegex(version, r"^\d+\.\d+\.\d+$")
        self.assertEqual(self.lock["packages"][""]["devDependencies"]["wrangler"], version)
        self.assertEqual(self.lock["packages"]["node_modules/wrangler"]["version"], version)

    def test_deploy_runs_the_locked_wrangler_without_install_scripts(self):
        self.assertNotIn("uses: cloudflare/wrangler-action", self.deploy)
        self.assertNotIn("wranglerVersion", self.deploy)
        self.assertNotRegex(self.deploy, r"npm (i|install)\b")
        self.assertIn("run: npm ci --ignore-scripts --no-audit --no-fund\n", self.deploy)
        self.assertIn(
            "run: npx --no-install wrangler pages deploy dist --project-name=kpopquiz --branch=master\n",
            self.deploy,
        )
        self.assertLess(self.deploy.index("npm ci --ignore-scripts"), self.deploy.index("wrangler pages deploy"))

    def test_deploy_job_restores_no_cache(self):
        self.assertNotIn("actions/cache@", self.deploy)
        self.assertNotRegex(self.deploy, r"\n\s+cache:")

    def test_deploy_checkout_keeps_no_credentials(self):
        self.assertIn("actions/checkout@", self.deploy)
        self.assertIn("persist-credentials: false", self.deploy)

    def test_deploy_downloads_the_site_after_the_checkout(self):
        # The checkout cleans the workspace; a download before it would be
        # wiped and the deploy would upload an empty or missing web/dist.
        checkout = self.deploy.index("uses: actions/checkout@")
        download = self.deploy.index("uses: actions/download-artifact@")
        self.assertLess(checkout, download)
        self.assertIn("name: web-dist\n          path: web/dist\n", self.deploy[download:])

    def test_deploy_step_receives_both_cloudflare_credentials(self):
        step = self.deploy.split("- name: Deploy to Cloudflare Pages\n", 1)[1].split("\n      - ", 1)[0]
        env = step.split("\n        env:\n", 1)[1].split("\n        run:", 1)[0]
        self.assertEqual(
            sorted(line.strip() for line in env.splitlines()),
            [
                "CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}",
                "CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}",
            ],
        )
        self.assertIn("\n        working-directory: web\n", step)

    def test_dependabot_updates_web_npm_dependencies(self):
        config = (ROOT / ".github" / "dependabot.yml").read_text(encoding="utf-8")
        self.assertRegex(config, r"package-ecosystem: npm\n\s+directory: /web\n")



def job_names(path: Path) -> list[str]:
    jobs = path.read_text(encoding="utf-8").split("\njobs:\n", 1)[1]
    return re.findall(r"^  ([\w-]+):\n", jobs, flags=re.MULTILINE)


def job_needs(job: str) -> list[str]:
    match = re.search(r"^    needs: (.+)$", job, flags=re.MULTILINE)
    if not match:
        return []
    return [name.strip() for name in match.group(1).strip("[]").split(",")]


def job_condition(job: str) -> str:
    """The job's ``if:``, folded into one line as ``>-`` folds it."""
    match = re.search(r"^    if: (>-\n(?:      .*\n)+|.*\n)", job, flags=re.MULTILINE)
    if not match:
        return ""
    return " ".join(line.strip() for line in match.group(1).removeprefix(">-").splitlines() if line.strip())


def step_env(job: str, step: str) -> list[str]:
    text = "\n" + job.split(f"- name: {step}\n", 1)[1].split("\n      - ", 1)[0]
    env = text.split("\n        env:\n", 1)[1].split("\n        run:", 1)[0]
    return sorted(line.strip() for line in env.splitlines())


def workflow_concurrency(path: Path) -> dict[str, str]:
    """Top-level ``concurrency:`` keys of a workflow, comments stripped."""
    text = path.read_text(encoding="utf-8")
    block = text.split("\nconcurrency:\n", 1)[1].split("\njobs:\n", 1)[0]
    values: dict[str, str] = {}
    for line in block.splitlines():
        stripped = line.split("#", 1)[0].rstrip()
        if not stripped.strip():
            continue
        key, _, value = stripped.strip().partition(":")
        values[key.strip()] = value.strip()
    return values


def expression_value(expression: str, *, event_name: str, ref: str, pr_number: str | None) -> str | bool:
    """Evaluate a workflow expression used by the pages concurrency block.

    Only the operators that block uses are understood; anything else raises.
    """
    body = expression.strip()
    if body.startswith("${{") and body.endswith("}}"):
        body = body[3:-2].strip()
    if body == "github.event_name == 'pull_request'":
        return event_name == "pull_request"
    if body == "github.event.pull_request.number || github.ref":
        return pr_number if pr_number is not None else ref
    raise ValueError(f"cannot evaluate {expression!r}")


def concurrency_group(group_expression: str, *, event_name: str, ref: str, pr_number: str | None) -> str:
    """Resolve ``cloudflare-pages-${{ ... }}`` for one event context."""
    match = re.fullmatch(r"cloudflare-pages-\$\{\{(.+)\}\}", group_expression.strip())
    if not match:
        raise ValueError(f"unexpected concurrency group {group_expression!r}")
    suffix = expression_value(
        "${{ " + match.group(1).strip() + " }}",
        event_name=event_name,
        ref=ref,
        pr_number=pr_number,
    )
    return f"cloudflare-pages-{suffix}"


def cancels_in_progress(cancel_expression: str, *, event_name: str) -> bool:
    value = expression_value(
        cancel_expression,
        event_name=event_name,
        ref="refs/heads/master",
        pr_number=None,
    )
    if not isinstance(value, bool):
        raise ValueError(f"cancel-in-progress must be boolean, got {value!r}")
    return value


class PagesConcurrencyTests(unittest.TestCase):
    """Production deploys share one group and never cancel an in-progress run."""

    PAGES = WORKFLOWS / "pages.yml"
    MASTER = "refs/heads/master"
    PRODUCTION_EVENTS = ("push", "workflow_run", "workflow_dispatch")

    def setUp(self):
        self.concurrency = workflow_concurrency(self.PAGES)

    def test_pages_has_one_top_level_concurrency_block(self):
        text = self.PAGES.read_text(encoding="utf-8")
        self.assertEqual(text.count("\nconcurrency:\n"), 1)
        self.assertEqual(
            set(self.concurrency),
            {"group", "cancel-in-progress"},
        )
        self.assertNotIn("queue", self.concurrency)

    def test_cancel_in_progress_only_for_pull_request(self):
        cancel = self.concurrency["cancel-in-progress"]
        self.assertTrue(cancels_in_progress(cancel, event_name="pull_request"))
        for event in self.PRODUCTION_EVENTS:
            with self.subTest(event=event):
                self.assertFalse(cancels_in_progress(cancel, event_name=event))

    def test_production_events_share_one_group_on_master(self):
        group = self.concurrency["group"]
        production = {
            concurrency_group(group, event_name=event, ref=self.MASTER, pr_number=None)
            for event in self.PRODUCTION_EVENTS
        }
        self.assertEqual(production, {f"cloudflare-pages-{self.MASTER}"})

    def test_pull_requests_use_a_group_per_number(self):
        group = self.concurrency["group"]
        first = concurrency_group(group, event_name="pull_request", ref=self.MASTER, pr_number="340")
        second = concurrency_group(group, event_name="pull_request", ref=self.MASTER, pr_number="398")
        self.assertEqual(first, "cloudflare-pages-340")
        self.assertEqual(second, "cloudflare-pages-398")
        self.assertNotEqual(first, second)
        self.assertNotEqual(first, f"cloudflare-pages-{self.MASTER}")

    def test_a_master_push_does_not_cancel_an_in_progress_cron_deploy(self):
        # Models the 2026-11-08 failure: workflow_run (cron) was in progress
        # when a push from a merged PR joined the same group.
        group = self.concurrency["group"]
        cancel = self.concurrency["cancel-in-progress"]
        cron = concurrency_group(
            group, event_name="workflow_run", ref=self.MASTER, pr_number=None
        )
        push = concurrency_group(group, event_name="push", ref=self.MASTER, pr_number=None)
        self.assertEqual(cron, push)
        self.assertFalse(cancels_in_progress(cancel, event_name="push"))
        self.assertFalse(cancels_in_progress(cancel, event_name="workflow_run"))

    def test_two_production_runs_are_mutually_exclusive(self):
        # Same group means GitHub serializes them: at most one in progress.
        # With cancel-in-progress false, the in-progress run finishes; a newer
        # pending may still replace an older pending (GitHub's default queue).
        group = self.concurrency["group"]
        keys = [
            concurrency_group(group, event_name=event, ref=self.MASTER, pr_number=None)
            for event in self.PRODUCTION_EVENTS
        ]
        self.assertEqual(len(set(keys)), 1)
        for event in self.PRODUCTION_EVENTS:
            self.assertFalse(cancels_in_progress(self.concurrency["cancel-in-progress"], event_name=event))

    def test_expression_helpers_reject_unknown_forms(self):
        with self.assertRaises(ValueError):
            expression_value("${{ contains(github.ref, 'x') }}", event_name="push", ref=self.MASTER, pr_number=None)
        with self.assertRaises(ValueError):
            concurrency_group("other-${{ github.ref }}", event_name="push", ref=self.MASTER, pr_number=None)


class ParallelJobsTests(unittest.TestCase):
    """The checks run as parallel jobs and deploy waits for all of them."""

    PAGES = WORKFLOWS / "pages.yml"
    CHECKS = ["artifacts", "python", "vitest", "build", "e2e"]
    E2E_FOLLOW_UPS = ["e2e-report", "e2e-verdict"]
    WEB_CHECKS = ["vitest", "build", "e2e", *E2E_FOLLOW_UPS]
    PUBLISHERS = ["deploy", "smoke-prod"]
    DEPLOY_CONDITION = "github.event_name != 'pull_request' && github.ref == 'refs/heads/master'"
    WEB_CHANGED = "(needs.changes.result != 'success' || needs.changes.outputs.web == 'true')"
    WORKFLOW_RUN_GUARD = (
        "github.event_name != 'workflow_run' || "
        "(github.event.workflow_run.conclusion == 'success' && "
        "github.event.workflow_run.head_repository.full_name == github.repository && "
        """contains(fromJSON('["push","schedule","workflow_dispatch"]'), github.event.workflow_run.event))"""
    )

    def job(self, name: str) -> str:
        return job_text(self.PAGES, name)

    def test_deploy_needs_every_check_job(self):
        self.assertEqual(job_names(self.PAGES), ["changes"] + self.CHECKS + self.E2E_FOLLOW_UPS + self.PUBLISHERS)
        self.assertEqual(sorted(job_needs(self.job("deploy"))), sorted([*self.CHECKS, "e2e-verdict"]))
        for name in self.CHECKS:
            self.assertEqual(job_needs(self.job(name)), ["changes"] if name in self.WEB_CHECKS else [], name)
        self.assertEqual(job_needs(self.job("e2e-report")), ["changes", "e2e"])
        self.assertEqual(job_needs(self.job("e2e-verdict")), ["changes", "e2e", "e2e-report"])

    def test_deploy_never_runs_past_a_failed_or_skipped_need(self):
        # Without a status function, deploy runs only when every need
        # succeeded: a red, cancelled or skipped E2E verdict skips it.
        condition = job_condition(self.job("deploy"))
        for function in ("always()", "cancelled()", "failure()", "success()"):
            self.assertNotIn(function, condition)

    def test_checks_skip_the_same_workflow_runs(self):
        for name in self.WEB_CHECKS:
            self.assertEqual(
                job_condition(self.job(name)),
                f"!cancelled() && {self.WEB_CHANGED} && ({self.WORKFLOW_RUN_GUARD})",
                name,
            )
        self.assertEqual(job_condition(self.job("artifacts")), self.WORKFLOW_RUN_GUARD)
        self.assertEqual(
            job_condition(self.job("python")),
            f"github.event_name != 'pull_request' && ({self.WORKFLOW_RUN_GUARD})",
        )

    def test_deploy_publishes_the_artifact_of_the_build_job(self):
        build = self.job("build")
        upload = build.split("uses: actions/upload-artifact@", 1)[1]
        self.assertIn(
            "with:\n          name: web-dist\n          path: web/dist\n          include-hidden-files: true\n",
            upload,
        )
        for name in ("python", "vitest", "e2e", "smoke-prod"):
            self.assertNotIn("name: web-dist", self.job(name), name)
        deploy = self.job("deploy")
        self.assertEqual(deploy.count("uses: actions/download-artifact@"), 1)
        self.assertIn("name: web-dist\n          path: web/dist\n", deploy)

    def test_deploy_builds_nothing(self):
        deploy = self.job("deploy")
        self.assertNotRegex(deploy, r"npm (run|test|run-script)\b|astro (build|check)")
        self.assertNotRegex(deploy, r"\n\s+(cache|cache-dependency-path):")

    def test_artifact_is_uploaded_only_when_deploy_runs(self):
        self.assertEqual(job_condition(self.job("deploy")), self.DEPLOY_CONDITION)
        upload = self.job("build").split("uses: actions/upload-artifact@", 1)[1]
        self.assertIn(f"\n        if: {self.DEPLOY_CONDITION}\n", upload.split("\n      - ", 1)[0])

    def test_end_to_end_suite_builds_like_the_published_build(self):
        build, e2e = self.job("build"), self.job("e2e")
        self.assertEqual(step_env(e2e, "Build production site"), step_env(build, "Build production site"))
        self.assertEqual(e2e.count("run: npm run build\n"), 1)
        self.assertIn('npm run test:e2e:ci -- --reporter=list,blob "$SELECTION"\n', e2e)
        self.assertNotIn("test:e2e:ci", build)
        for name in ("e2e", "e2e-report"):
            self.assertIn("- run: npm ci --ignore-scripts\n", self.job(name), name)
            self.assertNotRegex(self.job(name), r"npm ci(?! --ignore-scripts)", name)

    def test_smoke_runs_after_a_deploy(self):
        smoke = self.job("smoke-prod")
        self.assertEqual(job_needs(smoke), ["deploy"])
        self.assertIn("needs.deploy.outputs.deployed == 'true'", job_condition(smoke))

    def test_cloudflare_secrets_stay_in_the_deploy_job(self):
        text = self.PAGES.read_text(encoding="utf-8")
        deploy = self.job("deploy")
        self.assertEqual(text.count("secrets.CLOUDFLARE_"), deploy.count("secrets.CLOUDFLARE_"))
        for workflow in workflows():
            if workflow != self.PAGES:
                self.assertNotIn("secrets.CLOUDFLARE_", workflow.read_text(encoding="utf-8"), workflow.name)

    def test_ci_runs_python_and_web_in_separate_jobs(self):
        ci = WORKFLOWS / "ci.yml"
        self.assertEqual(
            job_names(ci), ["changes", "python", "workflow-integrity", "web", "code-feedback"]
        )
        python, web = job_text(ci, "python"), job_text(ci, "web")
        self.assertIn("python -m compileall -q .\n", python)
        self.assertIn("python -m pytest tests -n logical", python)
        self.assertNotIn("npm ", python)
        for command in ("run: npm ci\n", "run: npm test\n", "run: npm run build\n"):
            self.assertIn(command, web)
        self.assertNotIn("python", web)
        # Web waits for nothing: only the Python jobs wait for the detection.
        self.assertEqual(job_needs(web), [])
        self.assertEqual(job_needs(python), ["changes"])


def step_script(path: Path, job: str, step: str) -> str:
    """The ``run: |`` text of a step, as the runner writes it to a file."""
    text = dict(job_steps(path.read_text(encoding="utf-8"), job))[step]
    lines = text.split("\n        run: |\n", 1)[1].split("\n")
    block = []
    for line in lines:
        if line.strip() and not line.startswith(" " * 10):
            break
        block.append(line[10:])
    return "\n".join(block).strip("\n") + "\n"


def web_inputs_outside_web() -> set[str]:
    """Repository paths that the web sources read from outside ``web/``."""
    found = set()
    reach_root = re.compile(r"""["']((?:\.\./)+)(\.github/[^"']+)["']""")
    from_root = re.compile(r"""join\(\s*REPO\s*,\s*["']([^"']+)["']""")
    for folder in ("src", "e2e", "scripts"):
        for path in (ROOT / "web" / folder).rglob("*"):
            if path.suffix not in {".ts", ".tsx", ".mjs"} or "node_modules" in path.parts:
                continue
            source = path.read_text(encoding="utf-8")
            found.update(match.group(2) for match in reach_root.finditer(source))
            found.update(match.group(1) for match in from_root.finditer(source))
    return found


class WebChangesTests(unittest.TestCase):
    """Detection of the pull requests that leave the site alone (ticket 10).

    The step runs here with a stand-in for ``gh``, so each rule is checked
    without the API.
    """

    PAGES = WORKFLOWS / "pages.yml"
    CHANGES = WORKFLOWS / "changes.yml"
    STEP = "Detect web and Python changes"
    ZEROS = "0" * 40

    def setUp(self):
        self._dir = tempfile.TemporaryDirectory()
        self.dir = Path(self._dir.name)
        self.addCleanup(self._dir.cleanup)
        (self.dir / "bin").mkdir()
        (self.dir / "script.sh").write_text(
            step_script(self.CHANGES, "detect", self.STEP), encoding="utf-8"
        )
        sleep = self.dir / "bin" / "sleep"
        sleep.write_text("#!/bin/bash\n", encoding="utf-8")
        sleep.chmod(0o755)

    def fake_gh(self, files: list[str] | None, failures: int = 0):
        """``gh`` that fails ``failures`` times, then prints ``files`` (``None``: always fails)."""
        listing = "".join(f"{name}\n" for name in files or [])
        script = f"""#!/bin/bash
echo "$@" >> "{self.dir}/gh-args"
calls=$(wc -l < "{self.dir}/gh-args")
if [ "{'fail' if files is None else 'ok'}" = fail ] || [ "$calls" -le {failures} ]; then
  echo "gh: HTTP 502" >&2
  exit 1
fi
cat <<'LIST'
{listing}LIST
"""
        gh = self.dir / "bin" / "gh"
        gh.write_text(script, encoding="utf-8")
        gh.chmod(0o755)

    def run_step(self, event: str = "pull_request", files: list[str] | None = (), failures: int = 0):
        self.fake_gh(None if files is None else list(files), failures)
        for name in ("output", "gh-args"):
            (self.dir / name).write_text("", encoding="utf-8")
        completed = subprocess.run(
            ["bash", "--noprofile", "--norc", "-eo", "pipefail", str(self.dir / "script.sh")],
            env={
                "PATH": f"{self.dir / 'bin'}:{os.environ['PATH']}",
                "GITHUB_OUTPUT": str(self.dir / "output"),
                "REPOSITORY": "o/r",
                "EVENT_NAME": event,
                "PR_BASE_SHA": "a" * 40,
                "PR_HEAD_SHA": "b" * 40,
            },
            capture_output=True,
            text=True,
        )
        outputs = (self.dir / "output").read_text(encoding="utf-8").split()
        calls = (self.dir / "gh-args").read_text(encoding="utf-8").splitlines()
        return completed, outputs, calls

    def outputs(self, files: list[str], event: str = "pull_request") -> list[str]:
        completed, outputs, _calls = self.run_step(event, files)
        self.assertEqual(completed.returncode, 0, completed.stderr)
        return outputs

    def web_output(self, files: list[str], event: str = "pull_request") -> list[str]:
        """The ``web`` line the step wrote (the ``python`` line comes second)."""
        outputs = self.outputs(files, event)
        self.assertEqual([line.split("=")[0] for line in outputs], ["web", "python"], outputs)
        return outputs[:1]

    def python_output(self, files: list[str], event: str = "pull_request") -> list[str]:
        outputs = self.outputs(files, event)
        self.assertEqual([line.split("=")[0] for line in outputs], ["web", "python"], outputs)
        return outputs[1:]

    def test_pull_request_trigger_has_no_paths_filter(self):
        text = self.PAGES.read_text(encoding="utf-8")
        trigger = text.split("\n  pull_request:\n", 1)[1].split("\n  push:\n", 1)[0]
        self.assertNotRegex(trigger, r"(?m)^    paths:")

    def test_push_trigger_covers_the_detection_it_calls(self):
        # The detection lives in changes.yml now; a merge that only touches it
        # must still run this workflow on master (the python job is the only
        # Python gate outside pull requests).
        text = self.PAGES.read_text(encoding="utf-8")
        trigger = text.split("\n  push:\n", 1)[1].split("\n  workflow_dispatch:", 1)[0]
        for path in (".github/workflows/pages.yml", ".github/workflows/changes.yml"):
            self.assertIn(f'      - "{path}"', trigger)

    def test_both_workflows_call_the_one_detection(self):
        for path in (self.PAGES, WORKFLOWS / "ci.yml"):
            with self.subTest(path.name):
                job = job_text(path, "changes")
                self.assertRegex(job, r"(?m)^    uses: \./\.github/workflows/changes\.yml$")
                self.assertEqual(job_needs(job), [])
                self.assertNotRegex(job, r"(?m)^    (if|with|secrets|continue-on-error):")
        text = self.CHANGES.read_text(encoding="utf-8")
        self.assertRegex(text, r"(?m)^on:\n  workflow_call:\n")
        self.assertNotRegex(text, r"(?m)^  (pull_request|push|workflow_dispatch|schedule|workflow_run):")
        self.assertIn("value: ${{ jobs.detect.outputs.web }}", text)
        self.assertIn("value: ${{ jobs.detect.outputs.python }}", text)

    def test_changes_job_needs_no_checkout_and_no_condition(self):
        job = job_text(self.CHANGES, "detect")
        self.assertNotIn("actions/checkout@", job)
        self.assertEqual(job_needs(job), [])
        self.assertNotRegex(job, r"(?m)^    if:")
        self.assertNotIn("continue-on-error", job)
        self.assertIn("web: ${{ steps.detect.outputs.web }}", job)
        self.assertIn("python: ${{ steps.detect.outputs.python }}", job)
        self.assertEqual(
            step_env(job, self.STEP),
            [
                "EVENT_NAME: ${{ github.event_name }}",
                "GH_TOKEN: ${{ github.token }}",
                "PR_BASE_SHA: ${{ github.event.pull_request.base.sha }}",
                "PR_HEAD_SHA: ${{ github.event.pull_request.head.sha }}",
                "REPOSITORY: ${{ github.repository }}",
            ],
        )

    def test_only_the_web_jobs_wait_for_the_detection(self):
        for name in job_names(self.PAGES):
            with self.subTest(name):
                needs = job_needs(job_text(self.PAGES, name))
                self.assertEqual("changes" in needs, name in ParallelJobsTests.WEB_CHECKS, needs)

    def test_artifact_check_runs_whatever_the_detection_says(self):
        artifacts = job_text(self.PAGES, "artifacts")
        self.assertNotIn("changes", artifacts)
        self.assertIn("python -m kpop_scraping.web_publish --output-dir web/public/data --verify", artifacts)
        self.assertNotIn("npm ", artifacts)

    def test_site_files_run_the_web_jobs(self):
        for path in (
            "web/src/pages/pt-br/index.astro",
            "web/package-lock.json",
            "web/public/data/manifest-v2.json",
            "web/e2e/smoke.spec.ts",
            "data/map-pilot/deadline-events.json",
            ".github/workflows/pages.yml",
            "schemas/crossword-daily-v1.json",
            "tests/fixtures/crossword_invalid_cases.json",
            ".github/workflows/staging.yml",
            ".github/workflows/changes.yml",
        ):
            with self.subTest(path):
                self.assertEqual(self.web_output([path]), ["web=true"])
                self.assertEqual(self.web_output(["README.md", "kpop_scraping/a.py", path]), ["web=true"])

    def test_other_files_leave_the_web_jobs_out(self):
        for files in (
            ["kpop_scraping/web_publish.py"],
            ["tests/test_workflow_integrity.py"],
            ["tests/fixtures/other.json"],
            ["requirements.txt", "requirements-ci.txt", "main.py"],
            [".github/workflows/ci.yml", ".github/dependabot.yml"],
            ["data/other/file.json", "docs/decisions/044.md", "README.md"],
            ["webcam/readme.txt", "web.md", "data/map-pilot-old/x.json", "xweb/a.ts"],
        ):
            with self.subTest(files):
                self.assertEqual(self.web_output(files), ["web=false"])

    def test_a_rename_out_of_web_counts_through_the_old_path(self):
        # The stand-in prints what the jq filter would: the filter must list
        # the new filename and previous_filename.
        self.assertEqual(self.web_output(["kpop_scraping/moved.py", "web/src/old.ts"]), ["web=true"])
        self.assertIn(".filename, (.previous_filename // empty)", self.dir.joinpath("script.sh").read_text())

    def test_empty_diff_and_possibly_truncated_list_run_everything(self):
        self.assertEqual(self.outputs([]), ["web=true", "python=true"])
        docs = lambda count: [f"docs/{n}.md" for n in range(count)]  # noqa: E731
        self.assertEqual(self.outputs(docs(299)), ["web=false", "python=false"])
        self.assertEqual(self.outputs(docs(300)), ["web=true", "python=true"])

    def test_other_events_run_everything_without_asking_the_api(self):
        for event in ("push", "workflow_dispatch", "workflow_run", "schedule"):
            with self.subTest(event):
                completed, outputs, calls = self.run_step(event, ["kpop_scraping/a.py"])
                self.assertEqual(completed.returncode, 0, completed.stderr)
                self.assertEqual(outputs, ["web=true", "python=true"])
                self.assertEqual(calls, [])

    def test_compares_the_merge_base_with_the_head(self):
        _completed, _outputs, calls = self.run_step(files=["kpop_scraping/a.py"])
        self.assertEqual(len(calls), 1)
        self.assertIn(f"repos/o/r/compare/{'a' * 40}...{'b' * 40}", calls[0])

    def test_a_failed_listing_fails_the_step_and_sets_no_output(self):
        completed, outputs, calls = self.run_step(files=None)
        self.assertNotEqual(completed.returncode, 0)
        self.assertEqual(outputs, [])
        self.assertEqual(len(calls), 3)

    def test_a_transient_error_is_retried(self):
        completed, outputs, calls = self.run_step(files=["kpop_scraping/a.py"], failures=2)
        self.assertEqual(completed.returncode, 0, completed.stderr)
        self.assertEqual(outputs, ["web=false", "python=true"])
        self.assertEqual(len(calls), 3)

    def test_every_web_source_read_from_outside_web_runs_the_web_jobs(self):
        found = web_inputs_outside_web()
        # The scan sees the files known today; if it stops seeing them it checks nothing.
        self.assertIn(".github/workflows/staging.yml", found)
        self.assertIn("schemas/crossword-pilot-v1.json", found)
        self.assertIn("tests/fixtures/crossword_invalid_cases.json", found)
        for path in sorted(found):
            with self.subTest(path):
                self.assertEqual(self.web_output([path]), ["web=true"])

    PYTHON_INPUTS = (
        "kpop_scraping/web_publish.py",
        "kpop_scraping/notes.md",
        "tests/test_cli.py",
        "tests/fixtures/other.json",
        "main.py",
        "scripts/rebuild_database.py",
        "data/map-pilot/deadline-events.json",
        "data/other/file.json",
        "schemas/crossword-daily-v1.json",
        "requirements.txt",
        "requirements-ci.txt",
        ".github/workflows/ci.yml",
        ".github/workflows/pages.yml",
        ".github/workflows/changes.yml",
        ".github/workflows/actionlint.yml",
        ".github/dependabot.yml",
        "web/package.json",
        "web/package-lock.json",
        "web/.npmrc",
        "web/public/data/manifest-v2.json",
        "web/src/tests/fixtures/catalog/index.json",
        "web/src/data/map-pilot/world-map.json",
        # Not listed anywhere: unknown paths run the suite.
        "pyproject.toml",
        "Makefile",
        "xweb/a.ts",
        "webcam/readme.txt",
        "src/new.md",
    )
    PYTHON_LEAVES_ALONE = (
        "web/src/pages/pt-br/index.astro",
        "web/src/components/Quiz/Quiz.tsx",
        "web/src/components/Quiz/Quiz.test.tsx",
        "web/e2e/smoke.spec.ts",
        "web/scripts/seo-verify.mjs",
        "web/public/favicon.svg",
        "web/astro.config.mjs",
        "web/src/data/other.ts",
        "web/src/tests/fixtures/other/x.json",
        "docs/decisions/044.md",
        "docs/diagram.png",
        "README.md",
        "AGENTS.md",
        "LICENSE",
        ".scratch/ci/STATUS.md",
    )

    def test_files_the_python_suite_reads_run_it(self):
        for path in self.PYTHON_INPUTS:
            with self.subTest(path):
                self.assertEqual(self.python_output([path]), ["python=true"])
                self.assertEqual(self.python_output(["README.md", "web/src/a.ts", path]), ["python=true"])

    def test_web_sources_and_documentation_leave_the_python_suite_out(self):
        for path in self.PYTHON_LEAVES_ALONE:
            with self.subTest(path):
                self.assertEqual(self.python_output([path]), ["python=false"])
        self.assertEqual(self.python_output(list(self.PYTHON_LEAVES_ALONE)), ["python=false"])

    def test_python_follows_a_rename_through_the_old_path(self):
        self.assertEqual(self.python_output(["web/src/new.ts", "tests/test_old.py"]), ["python=true"])

    def test_web_and_python_are_decided_apart(self):
        for files, expected in (
            (["web/src/pages/pt-br/index.astro"], ["web=true", "python=false"]),
            (["kpop_scraping/a.py"], ["web=false", "python=true"]),
            (["docs/a.md"], ["web=false", "python=false"]),
            (["web/package-lock.json"], ["web=true", "python=true"]),
            (["data/map-pilot/deadline-events.json"], ["web=true", "python=true"]),
            ([".github/workflows/ci.yml"], ["web=false", "python=true"]),
            ([".github/workflows/pages.yml"], ["web=true", "python=true"]),
            ([".github/workflows/changes.yml"], ["web=true", "python=true"]),
            (["web/src/pages/pt-br/index.astro", "kpop_scraping/a.py"], ["web=true", "python=true"]),
        ):
            with self.subTest(files):
                self.assertEqual(self.outputs(files), expected)

    def test_every_web_path_a_python_test_reads_runs_the_python_suite(self):
        # A Python test that starts reading another web file must not slip
        # past the detection. The scan finds the paths the tests name under
        # web/, as "web/a/b" or as "web" / "a" / "b".
        chain = re.compile(r"""["']web["']((?:\s*/\s*["'][^"']+["'])+)""")
        inline = re.compile(r"""["'](web/[^"'\s{}*]+)["']""")
        found = set()
        for path in sorted((ROOT / "tests").glob("test_*.py")):
            if path.name == Path(__file__).name:
                continue
            source = path.read_text(encoding="utf-8")
            for match in chain.finditer(source):
                parts = re.findall(r"""["']([^"']+)["']""", match.group(1))
                found.add("web/" + "/".join(parts))
            found.update(inline.findall(source))
        # The scan sees the files known today; if it stops seeing them it checks nothing.
        self.assertIn("web/package.json", found)
        self.assertIn("web/public/data", found)
        self.assertIn("web/src/data/map-pilot/world-map.json", found)
        self.assertIn("web/src/tests/fixtures/catalog", found)
        for name in sorted(found):
            with self.subTest(name):
                # A folder is named by what is inside it.
                runs = [self.python_output([candidate]) == ["python=true"] for candidate in (name, f"{name}/x.json")]
                self.assertTrue(any(runs), name)


def condition_runs(condition: str, result: str, python: str) -> bool:
    """Evaluate a ``needs.changes`` condition for a finished, not cancelled, run.

    Only the operators these conditions use are understood; anything else
    raises, so a new construct has to be taught here.
    """
    expression = condition.replace("!cancelled()", "True").replace("&&", " and ").replace("||", " or ")
    expression = re.sub(r"!(?!=)", " not ", expression)
    expression = expression.replace("needs.changes.result", repr(result))
    expression = expression.replace("needs.changes.outputs.python", repr(python))
    if re.search(r"[A-Za-z_]\w*\(", expression) or "." in expression.replace("'", ""):
        raise ValueError(f"cannot evaluate {condition!r}")
    return bool(eval(expression, {"__builtins__": {}}))  # noqa: S307 - input is this repository's own workflow


class PythonGateTests(unittest.TestCase):
    """The Python verification of a pull request, and `npm test` (ticket 07)."""

    CI = WORKFLOWS / "ci.yml"
    PAGES = WORKFLOWS / "pages.yml"
    PYTHON_CHANGED = "(needs.changes.result != 'success' || needs.changes.outputs.python == 'true')"

    def test_full_verification_waits_for_the_detection_and_runs_when_it_fails(self):
        python = job_text(self.CI, "python")
        self.assertEqual(job_needs(python), ["changes"])
        self.assertEqual(job_condition(python), f"!cancelled() && {self.PYTHON_CHANGED}")
        for result in ("success", "failure", "skipped"):
            for output in ("true", "false", ""):
                with self.subTest(result=result, output=output):
                    runs = condition_runs(job_condition(python), result, output)
                    # Only a successful detection that found nothing skips it.
                    self.assertEqual(runs, not (result == "success" and output != "true"))

    def test_the_workflow_tests_run_exactly_when_the_full_verification_does_not(self):
        python = job_text(self.CI, "python")
        light = job_text(self.CI, "workflow-integrity")
        self.assertEqual(job_needs(light), ["changes"])
        self.assertIn("run: python -m unittest -v tests.test_workflow_integrity\n", light)
        for result in ("success", "failure", "skipped"):
            for output in ("true", "false", ""):
                with self.subTest(result=result, output=output):
                    full = condition_runs(job_condition(python), result, output)
                    only_workflows = condition_runs(job_condition(light), result, output)
                    self.assertNotEqual(full, only_workflows)

    def test_the_condition_evaluator_rejects_what_it_does_not_know(self):
        self.assertTrue(condition_runs("needs.changes.result == 'success'", "success", ""))
        self.assertFalse(condition_runs("needs.changes.outputs.python != 'true'", "success", "true"))
        with self.assertRaises(ValueError):
            condition_runs("contains(needs.changes.result, 'x')", "success", "")

    def test_master_runs_always_run_the_full_python_suite(self):
        # ci.yml has no push trigger: the master gate is the python job of
        # pages.yml, which a pull request never runs and every other event
        # does (test_other_events_run_everything_without_asking_the_api).
        ci = self.CI.read_text(encoding="utf-8")
        self.assertNotRegex(ci, r"(?m)^  push:")
        self.assertEqual(
            job_condition(job_text(self.PAGES, "python")),
            f"github.event_name != 'pull_request' && ({ParallelJobsTests.WORKFLOW_RUN_GUARD})",
        )
        self.assertNotIn("changes", job_text(self.PAGES, "python"))
        self.assertIn("python -m pytest tests -n logical", job_text(self.PAGES, "python"))

    def test_npm_test_runs_once_per_pull_request(self):
        runners = []
        for path in workflows():
            text = path.read_text(encoding="utf-8")
            if not re.search(r"(?m)^  pull_request:", text):
                continue
            for name in job_names(path):
                job = job_text(path, name)
                for match in re.finditer(r"^( +)(?:- )?run: npm test$", job, flags=re.MULTILINE):
                    step = job[: match.end()].rsplit("\n      - ", 1)[-1]
                    if "if: github.event_name != 'pull_request'" in step:
                        continue
                    runners.append(f"{path.name}:{name}")
        self.assertEqual(runners, ["pages.yml:vitest"])

    def test_web_job_runs_npm_test_only_outside_pull_requests(self):
        web = job_text(self.CI, "web")
        step = web.split("      - name: Run Web tests\n", 1)[1].split("\n      - ", 1)[0]
        self.assertIn("        if: github.event_name != 'pull_request'\n", step)
        self.assertIn("run: npm test\n", step)

    def test_vitest_stays_a_gate_of_every_event_that_deploys(self):
        vitest = job_text(self.PAGES, "vitest")
        self.assertNotIn("pull_request", job_condition(vitest).replace(ParallelJobsTests.WORKFLOW_RUN_GUARD, ""))
        self.assertIn("vitest", job_needs(job_text(self.PAGES, "deploy")))


class DependabotTests(unittest.TestCase):
    CONFIG = (ROOT / ".github" / "dependabot.yml").read_text(encoding="utf-8")

    def block(self, ecosystem: str) -> str:
        return self.CONFIG.split(f"  - package-ecosystem: {ecosystem}\n", 1)[1].split("\n  - package-ecosystem:", 1)[0]

    def test_github_actions_minor_and_patch_updates_share_one_pull_request(self):
        block = self.block("github-actions")
        self.assertRegex(block, r"(?m)^    directory: /$")
        group = block.split("    groups:\n", 1)[1]
        self.assertRegex(group, r'(?m)^      [\w-]+:\n        patterns:\n          - "\*"\n')
        self.assertRegex(group, r"update-types:\n          - minor\n          - patch\n?$")
        self.assertNotIn("major", group)

    def test_web_npm_group_is_unchanged(self):
        block = self.block("npm")
        self.assertIn("directory: /web", block)
        self.assertRegex(block, r"npm-dependencies:\n        patterns:\n          - \"\*\"\n        update-types:\n          - minor\n          - patch")


class ActionlintWorkflowTests(unittest.TestCase):
    PATH = WORKFLOWS / "actionlint.yml"
    TEXT = PATH.read_text(encoding="utf-8")

    def test_runs_in_pull_requests_that_touch_the_workflows(self):
        trigger = self.TEXT.split("\non:\n", 1)[1].split("\npermissions:", 1)[0]
        self.assertRegex(trigger, r'(?m)^  pull_request:\n    paths:\n      - "\.github/workflows/\*\*"\n')
        self.assertNotRegex(trigger, r"(?m)^    branches")
        self.assertNotIn("paths-ignore", trigger)

    def test_has_no_permission_beyond_reading_the_repository(self):
        self.assertRegex(self.TEXT, r"(?m)^permissions:\n  contents: read\n")
        self.assertNotRegex(self.TEXT, r"(?m)^\s+(?:contents|pull-requests|actions|id-token): write")
        self.assertNotIn("secrets.", self.TEXT)
        self.assertIn("persist-credentials: false", self.TEXT)

    def test_binaries_are_pinned_by_version_and_checked_against_a_hash(self):
        job = job_text(self.PATH, "actionlint")
        for name in ("ACTIONLINT", "SHELLCHECK"):
            self.assertRegex(job, rf'(?m)^      {name}_VERSION: "\d+\.\d+\.\d+"$')
            self.assertRegex(job, rf"(?m)^      {name}_SHA256: [0-9a-f]{{64}}$")
            self.assertIn(f'echo "${name}_SHA256  ', job)
        self.assertEqual(job.count("sha256sum --check --strict -"), 2)
        self.assertNotRegex(job, r"(?m)^\s*(?:curl|wget)\b[^\n]*\|\s*(?:ba)?sh")
        self.assertNotIn("/latest/", job)
        # Each archive is verified before it is unpacked.
        for archive, unpack in (("actionlint.tar.gz", "tar -xzf actionlint.tar.gz"), ("shellcheck.tar.xz", "tar -xJf shellcheck.tar.xz")):
            self.assertLess(job.index(f"  {archive}\" | sha256sum"), job.index(unpack))

    def test_pinned_versions_match_the_local_command(self):
        self.assertIn('ACTIONLINT_VERSION: "1.7.12"', self.TEXT)
        self.assertIn('SHELLCHECK_VERSION: "0.11.0"', self.TEXT)
        self.assertIn("mise x shellcheck@0.11.0 actionlint@1.7.12 -- actionlint", self.TEXT)

    def test_lints_every_workflow_with_shellcheck_on_the_path(self):
        job = job_text(self.PATH, "actionlint")
        self.assertIn('echo "$bin" >> "$GITHUB_PATH"\n', job)
        self.assertRegex(job, r"(?m)^          actionlint -color$")
        self.assertNotRegex(job, r"actionlint[^\n]*\s-(?:shellcheck=|ignore)")
        self.assertNotRegex(job, r"actionlint[^\n]*\.github/workflows/\w")


class E2EShardsTests(unittest.TestCase):
    """The E2E suite runs as a shard matrix, merged and judged by two jobs (ticket 05)."""

    PAGES = WORKFLOWS / "pages.yml"
    FEEDBACK_ENV = [
        "CI: true",
        "CODE_FEEDBACK_CF_BEACON: ${{ (vars.PUBLIC_CF_BEACON_TOKEN || secrets.PUBLIC_CF_BEACON_TOKEN) != '' }}",
        "CODE_FEEDBACK_ENV: ${{ (vars.PUBLIC_GA4_ID || secrets.PUBLIC_GA4_ID) != '' && 'banner' || 'root' }}",
    ]
    ON_MASTER = "github.event_name != 'pull_request' && github.ref == 'refs/heads/master'"

    def setUp(self):
        self.e2e = job_text(self.PAGES, "e2e")
        self.report = job_text(self.PAGES, "e2e-report")
        self.verdict = job_text(self.PAGES, "e2e-verdict")
        self.steps = dict(job_steps(self.PAGES.read_text(encoding="utf-8"), "e2e"))

    def test_shards_are_one_matrix_list_and_every_step_reads_the_total_from_it(self):
        shards = re.findall(r"^        shard: \[(.*)\]$", self.e2e, flags=re.MULTILINE)
        self.assertEqual(len(shards), 1, self.e2e)
        numbers = [int(value) for value in shards[0].split(",")]
        self.assertEqual(numbers, list(range(1, len(numbers) + 1)))
        self.assertGreaterEqual(len(numbers), 2)
        self.assertIn("\n      fail-fast: false\n", self.e2e)
        self.assertIn("    name: e2e (${{ matrix.shard }}/${{ strategy.job-total }})\n", self.e2e)
        plan = step_env(self.e2e, "Plan this shard")
        self.assertIn("SHARD: ${{ matrix.shard }}", plan)
        self.assertIn("TOTAL: ${{ strategy.job-total }}", plan)
        # No other place spells the shard count.
        self.assertNotRegex(self.PAGES.read_text(encoding="utf-8"), r"--shard[ =]\d|/\d+ shards?")

    def test_only_the_shards_may_read_actions(self):
        text = self.PAGES.read_text(encoding="utf-8")
        workflow_permissions = text.split("\npermissions:\n", 1)[1].split("\n\n", 1)[0]
        self.assertEqual(workflow_permissions.strip(), "contents: read")
        self.assertEqual(len(re.findall(r"^\s+actions: read$", text, flags=re.MULTILINE)), 1)
        self.assertIn("    permissions:\n      actions: read\n      contents: read\n", self.e2e)
        self.assertNotRegex(text, r"(?m)^\s+actions: write$")

    def test_the_plan_lists_the_suite_the_shards_run_and_the_report_checks(self):
        self.assertEqual(
            [line for line in step_env(self.e2e, "Plan this shard") if line.startswith(("CI:", "CODE_FEEDBACK"))],
            self.FEEDBACK_ENV,
        )
        run = step_env(self.e2e, "Run Playwright boot and playthrough against local dist")
        self.assertEqual([line for line in run if line.startswith(("CI:", "CODE_FEEDBACK"))], self.FEEDBACK_ENV)
        self.assertIn("PLAYWRIGHT_BLOB_OUTPUT_NAME: report-${{ matrix.shard }}.zip", run)
        self.assertIn("SELECTION: ${{ steps.plan.outputs.selection }}", run)
        report = step_env(self.report, "Check that the shards ran the whole suite")
        self.assertEqual([line for line in report if line.startswith(("CI:", "CODE_FEEDBACK"))], self.FEEDBACK_ENV)
        # Only pull requests run the pairwise subset; every path that deploys runs the full matrix.
        full_matrix = "E2E_FULL_MATRIX: ${{ github.event_name != 'pull_request' && '1' || '' }}"
        for env in (step_env(self.e2e, "Plan this shard"), run, report):
            self.assertIn(full_matrix, env)
        plan = step_script(self.PAGES, "e2e", "Plan this shard")
        self.assertIn("node scripts/e2e-shards.mjs plan", plan)
        self.assertIn('--durations "$RUNNER_TEMP/e2e-durations/e2e-durations.json"', plan)
        check = step_script(self.PAGES, "e2e-report", "Check that the shards ran the whole suite")
        self.assertIn("npx playwright test --list --project=chromium --reporter=json", check)
        self.assertIn("node scripts/e2e-shards.mjs check", check)

    def test_shards_upload_their_blob_even_when_tests_fail(self):
        upload = self.e2e.split("uses: actions/upload-artifact@", 1)[1]
        self.assertIn("if: ${{ !cancelled() }}", upload)
        self.assertIn("name: e2e-blob-${{ matrix.shard }}\n          path: web/blob-report/\n", upload)
        self.assertIn("pattern: e2e-blob-*\n          merge-multiple: true\n          path: web/blob-reports\n", self.report)
        self.assertIn("npx playwright merge-reports --reporter=html,json blob-reports", self.report)
        report_upload = self.report.split("uses: actions/upload-artifact@", 1)[1]
        self.assertIn("if: ${{ !cancelled() }}", report_upload)
        self.assertIn("name: playwright-report\n", report_upload)

    def test_only_a_green_master_run_records_durations_under_the_fetched_name(self):
        condition = f"{self.ON_MASTER} && needs.e2e.result == 'success'"
        record = dict(job_steps(self.PAGES.read_text(encoding="utf-8"), "e2e-report"))["Record test durations"]
        self.assertIn(f"\n        if: {condition}\n", record.split("\n      - ", 1)[0])
        upload = self.report.split("uses: actions/upload-artifact@")[2]
        self.assertIn(f"\n        if: {condition}\n", upload)
        self.assertIn("name: e2e-durations\n", upload)
        self.assertIn("if-no-files-found: error", upload)
        self.assertIn("name=e2e-durations&", step_script(self.PAGES, "e2e", "Fetch recorded test durations"))
        # The check runs before, so a report missing tests records nothing.
        names = [name for name, _text in job_steps(self.PAGES.read_text(encoding="utf-8"), "e2e-report")]
        self.assertLess(names.index("Check that the shards ran the whole suite"), names.index("Record test durations"))

    def test_shards_install_only_the_headless_shell_under_their_own_cache_key(self):
        self.assertIn("key: playwright-shell-${{ runner.os }}-${{ hashFiles('web/package-lock.json') }}", self.e2e)
        self.assertIn("run: npx playwright install --with-deps --only-shell chromium\n", self.e2e)
        self.assertNotIn("key: playwright-chromium-", self.e2e)
        # The other Chromium installs keep the full browser and the shared key.
        others = [job_text(WORKFLOWS / "ci.yml", "code-feedback"), job_text(self.PAGES, "smoke-prod")]
        for text in others:
            self.assertIn("playwright-chromium-${{ runner.os }}-", text)
            self.assertNotIn("--only-shell", text)
        for workflow in workflows():
            if workflow != self.PAGES:
                self.assertNotIn("playwright-shell-", workflow.read_text(encoding="utf-8"), workflow.name)

    # The verdict step, run with each combination of results.
    def verdict_exit(self, shards: str, report: str) -> int:
        script = step_script(self.PAGES, "e2e-verdict", "Check the shards and the merged report")
        return subprocess.run(
            ["bash", "--noprofile", "--norc", "-eo", "pipefail", "-c", script],
            env={"PATH": os.environ["PATH"], "SHARDS": shards, "REPORT": report},
            capture_output=True,
            text=True,
        ).returncode

    def test_verdict_passes_only_when_shards_and_report_passed(self):
        self.assertEqual(self.verdict_exit("success", "success"), 0)
        for shards, report in (
            ("failure", "success"),
            ("success", "failure"),
            ("cancelled", "success"),
            ("skipped", "success"),
            ("success", "skipped"),
            ("", ""),
        ):
            with self.subTest(shards=shards, report=report):
                self.assertNotEqual(self.verdict_exit(shards, report), 0)
        self.assertEqual(
            step_env(self.verdict, "Check the shards and the merged report"),
            ["REPORT: ${{ needs.e2e-report.result }}", "SHARDS: ${{ needs.e2e.result }}"],
        )
        self.assertNotIn("continue-on-error", self.verdict)
        self.assertNotIn("continue-on-error", self.e2e)
        self.assertNotIn("continue-on-error", self.report)

    def run_shard_step(self, selection: str) -> tuple[int, str]:
        with tempfile.TemporaryDirectory() as folder:
            bin_dir = Path(folder)
            npm = bin_dir / "npm"
            npm.write_text(f'#!/bin/bash\nprintf "%s\\n" "$@" > "{folder}/args"\n', encoding="utf-8")
            npm.chmod(0o755)
            script = step_script(self.PAGES, "e2e", "Run Playwright boot and playthrough against local dist")
            completed = subprocess.run(
                ["bash", "--noprofile", "--norc", "-eo", "pipefail", "-c", script],
                env={"PATH": f"{bin_dir}:{os.environ['PATH']}", "SELECTION": selection},
                capture_output=True,
                text=True,
            )
            args = bin_dir / "args"
            return completed.returncode, args.read_text(encoding="utf-8") if args.exists() else ""

    def test_a_shard_runs_only_a_selection_from_the_plan(self):
        for selection in ("--test-list=/tmp/shard-1-of-2.txt", "--shard=2/2"):
            with self.subTest(selection):
                code, args = self.run_shard_step(selection)
                self.assertEqual(code, 0)
                self.assertEqual(args.split("\n")[:-1], ["run", "test:e2e:ci", "--", "--reporter=list,blob", selection])
        for selection in ("", "--grep=smoke", "e2e/smoke.spec.ts"):
            with self.subTest(selection):
                code, args = self.run_shard_step(selection)
                self.assertNotEqual(code, 0)
                self.assertEqual(args, "")


@unittest.skipUnless(shutil.which("jq"), "the stand-in for gh filters with jq")
class DurationsFetchTests(unittest.TestCase):
    """The shards read the durations of the newest master run before theirs."""

    PAGES = WORKFLOWS / "pages.yml"
    REPOSITORY_ID = 7
    RUN_CREATED = "2026-11-18T10:00:00Z"

    def setUp(self):
        self._dir = tempfile.TemporaryDirectory()
        self.dir = Path(self._dir.name)
        self.addCleanup(self._dir.cleanup)
        (self.dir / "bin").mkdir()
        (self.dir / "temp").mkdir()
        (self.dir / "script.sh").write_text(
            step_script(self.PAGES, "e2e", "Fetch recorded test durations"), encoding="utf-8"
        )
        sleep = self.dir / "bin" / "sleep"
        sleep.write_text("#!/bin/bash\n", encoding="utf-8")
        sleep.chmod(0o755)

    def artifact(self, artifact_id: int, created: str, branch: str = "master", fork: bool = False, expired: bool = False):
        return {
            "id": artifact_id,
            "created_at": created,
            "expired": expired,
            "workflow_run": {
                "head_branch": branch,
                "repository_id": self.REPOSITORY_ID,
                "head_repository_id": self.REPOSITORY_ID + (1 if fork else 0),
            },
        }

    def run_step(self, artifacts: list[dict], fail: str = ""):
        """Runs the step with a ``gh`` that answers from ``artifacts`` and fails on paths matching ``fail``."""
        (self.dir / "run.json").write_text(json.dumps({"created_at": self.RUN_CREATED}), encoding="utf-8")
        (self.dir / "artifacts.json").write_text(json.dumps({"artifacts": artifacts}), encoding="utf-8")
        archive = self.dir / "durations.zip"
        with zipfile.ZipFile(archive, "w") as zipped:
            zipped.writestr("e2e-durations.json", '{"version": 1, "tests": []}')
        gh = self.dir / "bin" / "gh"
        gh.write_text(
            f"""#!/bin/bash
echo "$@" >> "{self.dir}/gh-args"
path="$2"
if [ -n "{fail}" ] && [[ "$path" == *{fail or "never"}* ]]; then echo "gh: HTTP 502" >&2; exit 1; fi
case "$path" in
  */actions/runs/*) jq -r "$4" "{self.dir}/run.json" ;;
  */actions/artifacts\\?*) jq -r "$4" "{self.dir}/artifacts.json" ;;
  */zip) cat "{archive}" ;;
esac
""",
            encoding="utf-8",
        )
        gh.chmod(0o755)
        (self.dir / "gh-args").write_text("", encoding="utf-8")
        completed = subprocess.run(
            ["bash", "--noprofile", "--norc", "-eo", "pipefail", str(self.dir / "script.sh")],
            env={
                "PATH": f"{self.dir / 'bin'}:{os.environ['PATH']}",
                "RUNNER_TEMP": str(self.dir / "temp"),
                "REPOSITORY": "o/r",
                "RUN_ID": "99",
            },
            capture_output=True,
            text=True,
        )
        calls = (self.dir / "gh-args").read_text(encoding="utf-8").splitlines()
        downloaded = (self.dir / "temp" / "e2e-durations" / "e2e-durations.json").exists()
        return completed, calls, downloaded

    def downloads(self, calls: list[str]) -> list[str]:
        return [call.split()[1] for call in calls if call.split()[1].endswith("/zip")]

    def test_downloads_the_newest_master_artifact_created_before_the_run(self):
        completed, calls, downloaded = self.run_step([
            self.artifact(1, "2026-11-17T09:00:00Z"),
            self.artifact(3, "2026-11-18T09:00:00Z"),
            self.artifact(2, "2026-11-18T08:00:00Z"),
            self.artifact(4, "2026-11-18T10:30:00Z"),
        ])
        self.assertEqual(completed.returncode, 0, completed.stderr)
        self.assertEqual(self.downloads(calls), ["repos/o/r/actions/artifacts/3/zip"])
        self.assertTrue(downloaded)
        self.assertIn("repos/o/r/actions/runs/99", calls[0])

    def test_skips_artifacts_of_forks_other_branches_and_expired_ones(self):
        completed, calls, downloaded = self.run_step([
            self.artifact(5, "2026-11-18T09:50:00Z", fork=True),
            self.artifact(6, "2026-11-18T09:40:00Z", branch="feature"),
            self.artifact(7, "2026-11-18T09:30:00Z", expired=True),
            self.artifact(8, "2026-11-18T09:00:00Z"),
        ])
        self.assertEqual(completed.returncode, 0, completed.stderr)
        self.assertEqual(self.downloads(calls), ["repos/o/r/actions/artifacts/8/zip"])
        self.assertTrue(downloaded)

    def test_no_artifact_leaves_no_durations_and_passes(self):
        completed, calls, downloaded = self.run_step([self.artifact(5, "2026-11-18T09:50:00Z", fork=True)])
        self.assertEqual(completed.returncode, 0, completed.stderr)
        self.assertEqual(self.downloads(calls), [])
        self.assertFalse(downloaded)

    def test_an_api_error_fails_the_step_after_three_attempts(self):
        for failing in ("actions/runs", "actions/artifacts?", "/zip"):
            with self.subTest(failing):
                completed, calls, downloaded = self.run_step([self.artifact(3, "2026-11-18T09:00:00Z")], fail=failing)
                self.assertNotEqual(completed.returncode, 0)
                self.assertFalse(downloaded)
                self.assertEqual(sum(failing in call.split()[1] for call in calls), 3, calls)


class WorkflowShellEscapeTests(unittest.TestCase):
    def test_staging_noindex_error_escapes_the_path_list(self):
        workflow = (WORKFLOWS / "staging.yml").read_text(encoding="utf-8")
        escapes = [line.strip() for line in workflow.splitlines() if line.strip().startswith("missing=${missing//")]
        self.assertEqual(len(escapes), 3, escapes)
        value = "dist/100%/a.html\ndist/b\r.html\ndist/::error::x.html"
        script = "\n".join([*escapes, 'printf "%s" "$missing"'])
        completed = subprocess.run(
            ["bash", "--noprofile", "--norc", "-eo", "pipefail", "-c", script],
            env={"missing": value, "PATH": os.environ["PATH"]},
            capture_output=True,
            text=True,
            check=True,
        )
        self.assertEqual(completed.stdout, escape_data(value))
        self.assertIn('echo "::error::Staging HTML missing noindex: $missing"', workflow)

    def test_indexnow_prints_the_remote_body_as_one_json_string(self):
        workflow = (WORKFLOWS / "pages.yml").read_text(encoding="utf-8")
        self.assertIn("jq -Rs . indexnow-response.txt", workflow)
        self.assertNotIn("cat indexnow-response.txt", workflow)


class PagesCatalogBuildTests(unittest.TestCase):

    PAGES = WORKFLOWS / "pages.yml"
    PRODUCTION = "github.event_name != 'pull_request' && github.ref == 'refs/heads/master'"

    def setUp(self):
        self.build = job_text(self.PAGES, "build")
        self.steps = dict(job_steps(self.PAGES.read_text(encoding="utf-8"), "build"))
        self.cron = CRON.read_text(encoding="utf-8")

    def test_production_build_restores_the_same_database_cache_as_the_cron(self):
        restore = self.steps["Restore database cache"]
        self.assertIn(self.PRODUCTION, restore)
        self.assertIn("actions/cache/restore@", restore)
        self.assertNotIn("actions/cache@", restore)
        self.assertIn("data/kpop.db\n            data/raw\n            data/kpop.db.schema", restore)
        self.assertIn(
            "key: kpop-db-${{ steps.archive-schema.outputs.version }}-${{ github.run_id }}",
            restore,
        )
        self.assertIn(
            "restore-keys: |\n            kpop-db-${{ steps.archive-schema.outputs.version }}-\n            kpop-db-",
            restore,
        )
        schema = self.steps["Determine archive schema"]
        self.assertIn(self.PRODUCTION, schema)
        self.assertIn('version=$(python3 -m kpop_scraping.rebuild_cache)', schema)

    def test_catalog_generation_runs_only_on_production_before_the_site_build(self):
        names = [name for name, _text in job_steps(self.PAGES.read_text(encoding="utf-8"), "build")]
        self.assertLess(names.index("Generate quiz catalog"), names.index("Build production site"))
        generate = self.steps["Generate quiz catalog"]
        self.assertIn(f"if: {self.PRODUCTION}\n", generate)
        self.assertIn("--catalog-only", generate)
        self.assertIn("--require-catalog", generate)
        self.assertIn("RELATED_CLUES: ${{ vars.QUIZ_RELATED_CLUES }}", generate)
        self.assertIn("--related-clues", generate)
        self.assertIn("data/kpop.db is missing after cache restore", generate)
        self.assertIn("schema marker does not match", generate)
        self.assertIn("it does not download Wikipedia or Wikidata", generate)
        self.assertIn("This deploy ships without the quiz catalog", generate)
        self.assertIn("GITHUB_STEP_SUMMARY", generate)
        self.assertNotIn("::error::", generate)
        self.assertNotIn("main.py", generate)
        self.assertNotIn("rebuild_database", generate)
        self.assertNotIn("scripts/rebuild", generate)

    def test_pull_requests_skip_catalog_generation(self):
        for name in ("Determine archive schema", "Restore database cache", "Generate quiz catalog"):
            self.assertIn(f"if: {self.PRODUCTION}\n", self.steps[name], name)
        e2e = job_text(self.PAGES, "e2e")
        self.assertNotIn("--catalog-only", e2e)
        self.assertNotIn("Generate quiz catalog", e2e)

    def test_catalog_shards_are_gitignored_and_not_committed_by_the_cron(self):
        ignore = (ROOT / ".gitignore").read_text(encoding="utf-8")
        self.assertIn("/web/public/data/catalog-manifest-v1.json", ignore)
        self.assertIn("/web/public/data/catalog.*.json", ignore)
        self.assertIn("Leave QUIZ_CATALOG unset", self.cron)
        self.assertIn("CATALOG: ${{ vars.QUIZ_CATALOG }}", self.cron)
        publish = job_text(CRON, "publish")
        self.assertIn("git add web/public/data", publish)
        self.assertNotIn("--catalog-only", publish)


def schedules(path: Path) -> list[str]:
    return re.findall(r"^    - cron: '([^']+)'$", path.read_text(encoding="utf-8"), flags=re.MULTILINE)


def with_block(step: str) -> str:
    lines = step.split("\n        with:\n", 1)[1].split("\n")
    return "\n".join(line for line in lines if line.startswith(" " * 10)) + "\n"


class RefreshScheduleTests(unittest.TestCase):
    RETRY = WORKFLOWS / "refresh-retry.yml"
    LAG = WORKFLOWS / "wikidata-lag.yml"
    REBUILD = "Rebuild database from Wikipedia and Wikidata"
    SKIP = " --skip-when-refreshed-within 12"

    def setUp(self):
        self.cron_steps = dict(job_steps(CRON.read_text(encoding="utf-8"), "daily-puzzles"))
        self.retry_steps = dict(job_steps(self.RETRY.read_text(encoding="utf-8"), "refresh"))

    def test_each_workflow_has_one_schedule_at_a_distinct_time(self):
        cron, retry = schedules(CRON), schedules(self.RETRY)
        self.assertEqual(len(cron), 1)
        self.assertEqual(len(retry), 1)
        self.assertNotEqual(cron, retry)
        hour = lambda expression: int(expression.split()[1])
        self.assertGreaterEqual((hour(retry[0]) - hour(cron[0])) % 24, 4)

    def test_both_check_the_lag_and_only_the_retry_skips_a_recent_refresh(self):
        cron = step_script(CRON, "daily-puzzles", self.REBUILD)
        retry = step_script(self.RETRY, "refresh", self.REBUILD)
        self.assertIn(" --lag-limit 10 ", cron)
        self.assertNotIn("--skip-when-refreshed-within", cron)
        self.assertEqual(retry.count(self.SKIP), 1)
        self.assertEqual(retry.replace(self.SKIP, ""), cron)
        for name in ("id: rebuild", "continue-on-error: true", "timeout-minutes: 60"):
            self.assertIn(f"\n        {name}\n", self.retry_steps[self.REBUILD], name)

    def test_retry_runs_the_skip_condition_on_the_cached_marker(self):
        self.assertEqual(
            with_block(self.retry_steps["Restore database cache"]),
            with_block(self.cron_steps["Restore database cache"]),
        )
        self.assertIn("actions/cache/restore@", self.retry_steps["Restore database cache"])
        self.assertIn("--schema-cache", step_script(self.RETRY, "refresh", self.REBUILD))

    def test_retry_saves_the_cache_only_after_a_completed_refresh(self):
        save = self.retry_steps["Save the refreshed database"]
        self.assertIn("if: steps.rebuild.outputs.refreshed == 'true'\n", save)
        self.assertIn("actions/cache/save@", save)
        restore = with_block(self.retry_steps["Restore database cache"])
        self.assertEqual(with_block(save), restore.split("          restore-keys:", 1)[0])
        report = self.retry_steps["Report a refresh that did not complete"]
        self.assertIn("if: steps.rebuild.outcome == 'failure'\n", report)

    def test_retry_never_generates_or_publishes_and_deploys_only_by_dispatching_pages(self):
        text = self.RETRY.read_text(encoding="utf-8")
        self.assertEqual(job_names(self.RETRY), ["refresh", "redeploy"])
        for forbidden in ("daily_puzzles_cli", "web/public/data", "contents: write", "git push", "npm ", "wrangler"):
            self.assertNotIn(forbidden, text)
        name = re.search(r"^name: (.+)$", text, flags=re.MULTILINE).group(1)
        pages = (WORKFLOWS / "pages.yml").read_text(encoding="utf-8")
        self.assertNotIn(name, pages)
        self.assertRegex(pages, r"\n  workflow_dispatch:\n")
        self.assertNotIn("permissions:", job_text(self.RETRY, "refresh"))

    def test_retry_shares_the_cron_concurrency_group(self):
        self.assertEqual(workflow_concurrency(self.RETRY), workflow_concurrency(CRON))
        self.assertEqual(workflow_concurrency(CRON)["cancel-in-progress"], "false")

    def test_lag_measurement_is_hourly_light_and_writes_nothing_to_the_repository(self):
        text = self.LAG.read_text(encoding="utf-8")
        cron = schedules(self.LAG)
        self.assertEqual(len(cron), 1)
        self.assertRegex(cron[0], r"^\d{1,2} \* \* \* \*$")
        self.assertIn("permissions:\n  contents: read\n", text)
        self.assertNotIn("contents: write", text)
        self.assertNotIn("git push", text)
        self.assertNotEqual(workflow_concurrency(self.LAG)["group"], workflow_concurrency(CRON)["group"])
        script = step_script(self.LAG, "measure", "Read the lag once")
        self.assertEqual(script.count("python3 -m kpop_scraping.wikidata_lag"), 1)
        self.assertIn('>>"$GITHUB_STEP_SUMMARY"', script)
        upload = dict(job_steps(text, "measure"))["Upload the reading"]
        self.assertIn("actions/upload-artifact@", upload)
        self.assertIn("path: ${{ runner.temp }}/wikidata-lag.txt", upload)
        self.assertRegex(text, r"\n    timeout-minutes: \d\n")


def trigger_block(path: Path, event: str) -> str:
    on = path.read_text(encoding="utf-8").split("\non:\n", 1)[1].split("\npermissions:\n", 1)[0]
    match = re.search(rf"^  {event}:\n((?:    .*\n|\s*#.*\n)*)", on, flags=re.MULTILINE)
    if not match:
        raise AssertionError(f"{path.name} has no {event} trigger")
    return "".join(line + "\n" for line in match.group(1).splitlines() if not line.strip().startswith("#"))


def step_condition(step: str) -> str:
    match = re.search(r"^        if: (.+)$", step, flags=re.MULTILINE)
    return match.group(1).strip() if match else ""


def evaluate(condition: str, context: dict[str, str]) -> bool:
    def value(match: re.Match[str]) -> str:
        if match.group(0) not in context:
            raise ValueError(f"no value for {match.group(0)} in {condition!r}")
        return repr(context[match.group(0)])

    expression = re.sub(r"\b(?:github|steps|needs)(?:\.[\w-]+)+", value, condition)
    expression = expression.replace("&&", " and ").replace("||", " or ")
    if re.search(r"[A-Za-z_]\w*\(", expression) or "!" in expression.replace("!=", ""):
        raise ValueError(f"cannot evaluate {condition!r}")
    return bool(eval(expression, {"__builtins__": {}}))  # noqa: S307 - input is this repository's own workflow


COMPATIBLE_CHECK = re.compile(r"python3 -c '[^']*compatible[^']*'")


def fake_command(path: Path, log: Path) -> None:
    path.write_text(
        f"""#!/bin/bash
echo "$*" >> "{log}"
case " $* " in
  *" --verify "*) exit "${{FAKE_VERIFY_EXIT:-0}}" ;;
  *" --catalog-only "*) exit "${{FAKE_CATALOG_EXIT:-0}}" ;;
esac
exit "${{FAKE_GH_EXIT:-0}}"
""",
        encoding="utf-8",
    )
    path.chmod(0o755)


class StepSandbox:
    def __init__(self, test: unittest.TestCase):
        holder = tempfile.TemporaryDirectory()
        test.addCleanup(holder.cleanup)
        self.dir = Path(holder.name)
        self.bin = self.dir / "bin"
        self.work = self.dir / "work"
        self.bin.mkdir()
        (self.work / "data").mkdir(parents=True)
        self.log = self.dir / "calls"
        self.summary = self.dir / "summary"
        self.output = self.dir / "output"
        for name in ("python", "gh"):
            fake_command(self.bin / name, self.log)
        python3 = self.bin / "python3"
        python3.write_text(f'#!/bin/bash\nexec "{sys.executable}" "$@"\n', encoding="utf-8")
        python3.chmod(0o755)

    def database(self, marker: str | None) -> None:
        (self.work / "data" / "kpop.db").write_bytes(b"")
        if marker is not None:
            (self.work / "data" / "kpop.db.schema").write_text(f"{marker}\nrefreshed_at=2026-11-29T22:08:00Z\n", encoding="utf-8")

    def run(self, script: str, **env: str) -> tuple[subprocess.CompletedProcess[str], list[str]]:
        for path in (self.log, self.summary, self.output):
            path.write_text("", encoding="utf-8")
        (self.dir / "script.sh").write_text(script, encoding="utf-8")
        completed = subprocess.run(
            ["bash", "--noprofile", "--norc", "-eo", "pipefail", str(self.dir / "script.sh")],
            cwd=self.work,
            env={
                "PATH": f"{self.bin}:{os.environ['PATH']}",
                "PYTHONPATH": str(ROOT),
                "GITHUB_STEP_SUMMARY": str(self.summary),
                "GITHUB_OUTPUT": str(self.output),
                **env,
            },
            capture_output=True,
            text=True,
        )
        return completed, self.log.read_text(encoding="utf-8").splitlines()


class RefreshAfterMigrationTests(unittest.TestCase):
    RETRY = WORKFLOWS / "refresh-retry.yml"
    PAGES = WORKFLOWS / "pages.yml"
    CHECK = "Check the cached schema"
    REBUILD = "Rebuild database from Wikipedia and Wikidata"

    def setUp(self):
        self.steps = dict(job_steps(self.RETRY.read_text(encoding="utf-8"), "refresh"))
        self.redeploy = job_text(self.RETRY, "redeploy")

    def test_push_on_master_runs_for_the_files_that_decide_the_schema_hash(self):
        self.assertEqual(
            trigger_block(self.RETRY, "push"),
            '    branches: [master]\n    paths:\n'
            '      - "kpop_scraping/storage.py"\n      - "kpop_scraping/rebuild_cache.py"\n',
        )
        self.assertEqual(schedules(self.RETRY), ["30 21 * * *"])
        self.assertIn("\n  workflow_dispatch:\n", self.RETRY.read_text(encoding="utf-8").split("\npermissions:", 1)[0])

    def test_the_schema_hash_reads_only_the_migrations_of_storage(self):
        rebuild_cache = ast.parse((ROOT / "kpop_scraping" / "rebuild_cache.py").read_text(encoding="utf-8"))
        local = [
            (node.module, [alias.name for alias in node.names])
            for node in ast.walk(rebuild_cache)
            if isinstance(node, ast.ImportFrom) and node.level
        ]
        self.assertEqual(local, [("storage", ["MIGRATIONS"])])
        storage = ast.parse((ROOT / "kpop_scraping" / "storage.py").read_text(encoding="utf-8"))
        assigned = [
            node.value for node in storage.body
            if isinstance(node, ast.AnnAssign) and getattr(node.target, "id", None) == "MIGRATIONS"
        ]
        self.assertEqual(len(assigned), 1)
        self.assertTrue(ast.literal_eval(assigned[0]))

    def test_push_keeps_the_concurrency_group_lag_check_and_command_of_the_schedule(self):
        self.assertEqual(workflow_concurrency(self.RETRY), workflow_concurrency(CRON))
        self.assertEqual(workflow_concurrency(CRON)["queue"], "max")
        rebuild = self.steps[self.REBUILD]
        self.assertIn(" --lag-limit 10 ", rebuild)
        self.assertIn(" --skip-when-refreshed-within 12 ", rebuild)
        self.assertNotIn("github.event_name", step_script(self.RETRY, "refresh", self.REBUILD))

    def test_rebuild_runs_on_every_schedule_and_on_a_push_only_for_a_stale_cache(self):
        check, rebuild = step_condition(self.steps[self.CHECK]), step_condition(self.steps[self.REBUILD])
        for event, stale, checks, rebuilds in (
            ("schedule", "", False, True),
            ("workflow_dispatch", "", False, True),
            ("push", "true", True, True),
            ("push", "", True, False),
        ):
            with self.subTest(event=event, stale=stale):
                context = {"github.event_name": event, "steps.cached-schema.outputs.stale": stale}
                self.assertEqual(evaluate(check, context), checks)
                self.assertEqual(evaluate(rebuild, context), rebuilds)
        names = list(self.steps)
        self.assertLess(names.index("Restore database cache"), names.index(self.CHECK))
        self.assertLess(names.index(self.CHECK), names.index(self.REBUILD))

    def test_only_a_completed_push_refresh_deploys_pages_again(self):
        self.assertIn("    outputs:\n      refreshed: ${{ steps.rebuild.outputs.refreshed }}\n", job_text(self.RETRY, "refresh"))
        self.assertEqual(job_needs(self.redeploy), ["refresh"])
        condition = job_condition(self.redeploy)
        for event, refreshed, deploys in (
            ("push", "true", True),
            ("push", "", False),
            ("schedule", "true", False),
            ("workflow_dispatch", "true", False),
        ):
            with self.subTest(event=event, refreshed=refreshed):
                context = {"github.event_name": event, "needs.refresh.outputs.refreshed": refreshed}
                self.assertEqual(evaluate(condition, context), deploys)

    def test_redeploy_only_dispatches_pages_with_the_one_permission_it_needs(self):
        self.assertIn("    permissions:\n      actions: write\n    steps:\n", self.redeploy)
        self.assertNotIn("uses:", self.redeploy)
        self.assertIn("REF: ${{ github.ref_name }}", self.redeploy)
        self.assertIn("GH_TOKEN: ${{ github.token }}", self.redeploy)
        sandbox = StepSandbox(self)
        script = step_script(self.RETRY, "redeploy", "Run the Pages deploy again")
        completed, calls = sandbox.run(script, GH_TOKEN="t", REPOSITORY="o/r", REF="master")
        self.assertEqual(completed.returncode, 0, completed.stderr)
        self.assertEqual(calls, ["workflow run pages.yml --repo o/r --ref master"])
        self.assertIn("runs again on master", sandbox.summary.read_text(encoding="utf-8"))
        completed, _calls = sandbox.run(script, GH_TOKEN="t", REPOSITORY="o/r", REF="master", FAKE_GH_EXIT="1")
        self.assertNotEqual(completed.returncode, 0)

    def test_dispatched_pages_run_passes_every_job_condition(self):
        for job in ("artifacts", "python", "vitest", "build", "e2e", "e2e-report", "e2e-verdict"):
            with self.subTest(job=job):
                self.assertIn("github.event_name != 'workflow_run' ||", job_condition(job_text(self.PAGES, job)))
        self.assertIn(
            "if: github.event_name != 'pull_request' && github.ref == 'refs/heads/master'",
            job_text(self.PAGES, "deploy"),
        )

    def test_check_uses_the_compatibility_test_of_the_pages_catalog(self):
        check = step_script(self.RETRY, "refresh", self.CHECK)
        pages = step_script(self.PAGES, "build", "Generate quiz catalog")
        self.assertEqual(COMPATIBLE_CHECK.findall(check), COMPATIBLE_CHECK.findall(pages))
        self.assertEqual(len(COMPATIBLE_CHECK.findall(check)), 1)

    def test_check_marks_a_missing_or_other_schema_cache_as_stale(self):
        from kpop_scraping.rebuild_cache import schema_version

        script = step_script(self.RETRY, "refresh", self.CHECK)
        for marker, stale in ((None, True), ("0" * 64, True), (schema_version(), False)):
            with self.subTest(marker=marker):
                sandbox = StepSandbox(self)
                if marker is not None:
                    sandbox.database(marker)
                completed, _calls = sandbox.run(script)
                self.assertEqual(completed.returncode, 0, completed.stderr)
                self.assertEqual(sandbox.output.read_text(encoding="utf-8"), "stale=true\n" if stale else "")
                summary = sandbox.summary.read_text(encoding="utf-8")
                self.assertIn("rebuilding it" if stale else "nothing to rebuild", summary)


class PagesCatalogStepTests(unittest.TestCase):
    VERIFY = (
        "-m kpop_scraping.web_publish --output-dir web/public/data --verify --require-grid --require-connections "
        "--require-name-guess --require-word-search --require-timeline"
    )
    CATALOG = "-m kpop_scraping.web_publish --database data/kpop.db --output-dir web/public/data --catalog-only"

    def setUp(self):
        self.script = step_script(WORKFLOWS / "pages.yml", "build", "Generate quiz catalog")
        self.sandbox = StepSandbox(self)

    def run_step(self, related: str = "", **env: str):
        return self.sandbox.run(self.script, RELATED_CLUES=related, **env)

    def assert_skipped(self, completed, calls, reason: str):
        self.assertEqual(completed.returncode, 0, completed.stderr)
        self.assertEqual(calls, [self.VERIFY])
        self.assertIn("::warning::", completed.stdout)
        self.assertIn("This deploy ships without the quiz catalog", completed.stdout)
        summary = self.sandbox.summary.read_text(encoding="utf-8")
        self.assertTrue(summary.startswith("### Quiz catalog skipped\n"), summary)
        self.assertIn(reason, summary)

    def test_missing_base_ships_without_the_catalog_after_verifying_the_daily_games(self):
        completed, calls = self.run_step()
        self.assert_skipped(completed, calls, "data/kpop.db is missing after cache restore")

    def test_base_of_another_schema_ships_without_the_catalog(self):
        for marker in (None, "0" * 64):
            with self.subTest(marker=marker):
                self.sandbox.database(marker)
                completed, calls = self.run_step()
                self.assert_skipped(completed, calls, "schema marker does not match this commit")

    def test_compatible_base_generates_and_verifies_the_catalog(self):
        from kpop_scraping.rebuild_cache import schema_version

        self.sandbox.database(schema_version())
        for related, extra in (("", ""), ("true", " --related-clues")):
            with self.subTest(related=related):
                completed, calls = self.run_step(related)
                self.assertEqual(completed.returncode, 0, completed.stderr)
                self.assertEqual(calls, [self.CATALOG + extra, self.VERIFY + " --require-catalog"])
                self.assertNotIn("::warning::", completed.stdout)
                self.assertEqual(self.sandbox.summary.read_text(encoding="utf-8"), "")

    def test_a_failed_verification_of_the_daily_games_fails_the_step_on_every_path(self):
        from kpop_scraping.rebuild_cache import schema_version

        for marker in ("absent", "0" * 64, schema_version()):
            with self.subTest(marker=marker):
                if marker != "absent":
                    self.sandbox.database(marker)
                completed, calls = self.run_step(FAKE_VERIFY_EXIT="1")
                self.assertNotEqual(completed.returncode, 0)
                self.assertTrue(calls[-1].startswith(self.VERIFY), calls)

    def test_a_failed_catalog_generation_fails_before_the_verification(self):
        from kpop_scraping.rebuild_cache import schema_version

        self.sandbox.database(schema_version())
        completed, calls = self.run_step(FAKE_CATALOG_EXIT="1")
        self.assertNotEqual(completed.returncode, 0)
        self.assertEqual(calls, [self.CATALOG])


if __name__ == "__main__":
    unittest.main()
