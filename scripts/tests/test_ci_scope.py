import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ci_scope
from ci_scope import changed_paths

CONFIG = json.loads((ci_scope.ROOT / ".github/ci/scopes.json").read_text())


def run_gate(workflow, env):
    """Run the required job's script as GitHub does; it is each workflow's last step."""
    script = re.search(r"(?s).*\n        run: (.*)", workflow).group(1).removeprefix("|\n")
    return subprocess.run(["bash", "-ec", script], env=env, check=False).returncode


class ScopeTests(unittest.TestCase):
    def test_shared_inputs_trigger_both_stacks(self):
        for path in ["protocol/abi.json", "protocol/vectors/link.json", "examples/consumer.cairo",
                     "scripts/setup.py", "scripts/integration/run.py", "scripts/integration/starknet-runtime.mjs",
                     "examples/consumer/Scarb.lock", "examples/client/association-preview.ts", ".github/workflows/sdk.yml", "toolchain.json",
                     ".tool-versions", "package.json", "package-lock.json", ".npmrc"]:
            for scope in ["cairo", "sdk"]:
                with self.subTest(path=path, scope=scope):
                    self.assertTrue(ci_scope.selected([path], scope, CONFIG))

    def test_stack_inputs_and_docs_only_changes(self):
        self.assertTrue(ci_scope.selected(["contracts/Scarb.lock"], "cairo", CONFIG))
        self.assertTrue(ci_scope.selected(["packages/sdk/src/client.ts"], "cairo", CONFIG))
        self.assertTrue(ci_scope.selected(["contracts/src/registry.cairo"], "sdk", CONFIG))
        for path in ["packages/sdk/src/index.ts", "tsconfig.json", "eslint.config.mjs", "vitest.config.ts", ".prettierrc.json"]:
            self.assertTrue(ci_scope.selected([path], "sdk", CONFIG))
        for scope in ["cairo", "sdk"]:
            self.assertFalse(ci_scope.selected(["README.md", "AGENTS.md"], scope, CONFIG))
            self.assertFalse(ci_scope.selected([], scope, CONFIG))

    def test_cairo_test_and_evidence_follow_all_relevant_inputs(self):
        for path in ["contracts/Scarb.toml", "protocol/coverage-policy.json", "protocol/vectors/link.json",
                     "toolchain.json", ".tool-versions", ".github/workflows/cairo.yml",
                     ".github/ci/scopes.json", "scripts/ci_scope.py", "scripts/run_cairo_tests.py",
                     "scripts/setup.py", "scripts/check_protocol.py", "scripts/check_selectors.py",
                     "scripts/setup_reference.py", "scripts/reference/generate.py",
                     "scripts/reference/test_oracle.py", "scripts/reference/wheels.lock.json"]:
            with self.subTest(path=path):
                self.assertTrue(ci_scope.needs_cairo_validation([path]))
        for path in ["packages/sdk/src/client.ts", "scripts/check-sdk-package.ts", "README.md",
                     "AGENTS.md"]:
            with self.subTest(path=path):
                self.assertFalse(ci_scope.needs_cairo_validation([path]))

    def test_cairo_runner_and_required_gate_skip_unrelated_changes(self):
        workflow = (ci_scope.ROOT / ".github/workflows/cairo.yml").read_text()
        self.assertIn("if: needs.scope.outputs.cairo_validation_changed == 'true'", workflow)
        jobs = ["LINT_RESULT", "INTEGRATION_RESULT", "TEST_RESULT", "EVIDENCE_RESULT"]
        for changed, validated, expected in [
            ("false", "false", ["skipped", "skipped", "skipped", "skipped"]),
            ("true", "false", ["success", "success", "skipped", "skipped"]),
            ("true", "true", ["success", "success", "success", "success"]),
        ]:
            env = {"SCOPE_RESULT": "success", "CHANGED": changed, "CAIRO_VALIDATION_CHANGED": validated,
                   **dict(zip(jobs, expected, strict=True))}
            self.assertEqual(run_gate(workflow, env), 0)
            for job in ["SCOPE_RESULT", *jobs]:
                with self.subTest(changed=changed, validated=validated, failed=job):
                    self.assertNotEqual(run_gate(workflow, {**env, job: "failure"}), 0)

    def test_forks_run_nothing_and_fail_the_required_checks(self):
        guard = ("    if: >-\n      github.event_name != 'pull_request' ||\n"
                 "      github.event.pull_request.head.repo.full_name == github.repository\n")
        for path in (ci_scope.ROOT / ".github/workflows").iterdir():
            if path.name == "pr-review.yml":  # Its own guard is tested below.
                continue
            name, workflow = path.name, path.read_text()
            parts = re.split(r"(?m)^  ([\w-]+):\n", workflow.split("\njobs:\n", 1)[1])
            jobs = dict(zip(parts[1::2], parts[2::2], strict=True))
            for job, body in jobs.items():
                with self.subTest(workflow=name, job=job):
                    if job == "required":
                        self.assertRegex(body, r"(?m)^    if: always\(\)$")
                        # No other condition may skip the gate step or excuse its failure.
                        self.assertEqual(len(re.findall(r"\bif:|\bcontinue-on-error:", body)), 1)
                    elif re.search(r"(?m)^    needs: scope$", body):
                        # A status function such as always() would run the job after a skipped scope.
                        self.assertNotRegex(body, r"(?m)^    if:.*(\(|>|\|$)")
                    else:
                        self.assertIn(guard, body)
            # GitHub counts a skipped required check as passing, so the gate must fail instead.
            bindings = re.findall(r"(?m)^          (\w+)_RESULT: \$\{\{ needs\.(.+)\.result \}\}$", jobs["required"])
            self.assertEqual({job: job.upper() for job in jobs if job != "required"},
                             {job: variable for variable, job in bindings})
            results = {f"{variable}_RESULT": "skipped" for variable, _ in bindings}
            self.assertNotEqual(run_gate(workflow, {**results, "CHANGED": "", "CAIRO_VALIDATION_CHANGED": ""}), 0)

    def test_renaming_out_of_stack_still_runs_checks_and_bad_history_fails(self):
        with tempfile.TemporaryDirectory() as directory:
            repo = Path(directory)
            def git(*args):
                return subprocess.run(["git", "-C", str(repo), "-c", "commit.gpgsign=false",
                    "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", *args],
                    check=True, capture_output=True, text=True).stdout.strip()
            git("init")
            (repo / "contracts").mkdir()
            (repo / "contracts/old file.cairo").write_text("fixture")
            git("add", ".")
            git("commit", "-m", "base")
            base = git("rev-parse", "HEAD")
            git("mv", "contracts/old file.cairo", "archived.txt")
            git("commit", "-m", "rename")
            head = git("rev-parse", "HEAD")
            paths = changed_paths(repo, base, head)
            self.assertEqual(set(paths), {"contracts/old file.cairo", "archived.txt"})
            self.assertTrue(ci_scope.selected(paths, "cairo", CONFIG))
            with self.assertRaises(subprocess.CalledProcessError):
                changed_paths(repo, "f" * 40, head)
            with self.assertRaises(ValueError):
                changed_paths(repo, "main", head)

    def test_reviews_and_secrets_stay_out_of_reach_of_forks(self):
        # Comments are dropped, then words match in any YAML form of a trigger or secret.
        workflows = {path.name: re.sub(r"(?m)(^|\s)#.*$", "", path.read_text())
                     for path in (ci_scope.ROOT / ".github/workflows").iterdir()}
        for name, workflow in workflows.items():
            with self.subTest(workflow=name):
                self.assertNotRegex(workflow, r"\b(pull_request_target|issue_comment|workflow_run)\b")
                if name != "pr-review.yml":
                    self.assertNotRegex(workflow, r"\bsecrets\b")
        self.assertRegex(workflows["pr-review.yml"],
                         r"(?m)^  review:\n\s*if: >-\n"
                         r"      github\.event\.pull_request\.head\.repo\.full_name == github\.repository &&\n"
                         r"      github\.event\.pull_request\.user\.login != 'dependabot\[bot\]' &&\n"
                         r"      !github\.event\.pull_request\.draft\n"
                         r"    uses: Provable-Games/")
        # Every mention of secrets, so inheriting them or passing a third one fails.
        self.assertEqual(re.findall(r"(?m)^.*\bsecrets\b.*$", workflows["pr-review.yml"]), [
            "    secrets:",
            "      CLAUDE_CODE_OAUTH_TOKEN: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}",
            "      CODEX_AUTH_DOT_JSON: ${{ secrets.CODEX_AUTH_DOT_JSON }}",
        ])

    def test_policy_edits_select_both_stacks_and_reject_invalid_roots(self):
        for scope in ["cairo", "sdk"]:
            self.assertTrue(ci_scope.selected([".github/ci/scopes.json"], scope, CONFIG))
        with self.assertRaises(ValueError):
            ci_scope.selected(["contracts/src/lib.cairo"], "cairo", {**CONFIG, "cairo": ["elsewhere/**"]})

    def test_removing_shared_inputs_cannot_skip_later_changes(self):
        for removed in CONFIG["shared"]:
            config = {**CONFIG, "shared": [path for path in CONFIG["shared"] if path != removed]}
            for scope in ["cairo", "sdk"]:
                with self.subTest(removed=removed, scope=scope), self.assertRaisesRegex(ValueError, "required shared"):
                    ci_scope.selected([removed.replace("**", "fixture")], scope, config)

    def test_invalid_configuration_fails(self):
        with self.assertRaises(ValueError):
            ci_scope.selected([], "unknown", CONFIG)
        with self.assertRaises(ValueError):
            ci_scope.selected([], "cairo", {**CONFIG, "shared": []})


if __name__ == "__main__":
    unittest.main()
