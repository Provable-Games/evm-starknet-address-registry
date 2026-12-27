import contextlib
import hashlib
import io
import json
from pathlib import Path
import subprocess
import sys
import tarfile
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import check_bootstrap
import setup


class ReviewRoutingTests(unittest.TestCase):
    def test_routing_that_would_skip_reviews_fails(self):
        config = json.loads((check_bootstrap.ROOT / ".github/review-agents.json").read_text())
        check_bootstrap.check_review_agents(config)
        agent = config["agents"][0]
        unscoped = {key: value for key, value in agent.items() if key != "diff_paths"}
        for agents in [[], [unscoped], [{**agent, "diff_paths": ["contracts/"]}],
                       [{**agent, "exclude_paths": ["packages/"]}]]:
            with self.subTest(agents=agents), self.assertRaises(ValueError):
                check_bootstrap.check_review_agents({"agents": agents})


class SetupTests(unittest.TestCase):
    def test_failed_version_probe_preserves_both_diagnostic_streams(self):
        result = subprocess.CompletedProcess(["scarb", "--version"], 1, "probe output\n", "missing loader\n")
        stdout, stderr = io.StringIO(), io.StringIO()
        with mock.patch.object(setup.subprocess, "run", return_value=result):
            with contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
                with self.assertRaises(subprocess.CalledProcessError):
                    setup.probe_version(result.args, {})
        self.assertEqual(stdout.getvalue(), "probe output\n")
        self.assertEqual(stderr.getvalue(), "missing loader\n")

    def test_corrupt_archive_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "archive"
            path.write_bytes(b"tampered")
            with self.assertRaises(ValueError):
                setup.verify_archive(path, hashlib.sha256(b"expected").hexdigest())

    def test_archive_cannot_escape_destination(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            archive = root / "bad.tar"
            with tarfile.open(archive, "w") as output:
                entry = tarfile.TarInfo("../escaped")
                entry.size = 1
                output.addfile(entry, io.BytesIO(b"x"))
            destination = root / "unpacked"
            destination.mkdir()
            with self.assertRaises(tarfile.FilterError):
                setup.extract(archive, destination)
            self.assertFalse((root / "escaped").exists())

    def test_unmanaged_executable_is_preserved(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "node"
            path.write_text("user file")
            with self.assertRaises(ValueError):
                setup.expose(Path("/not-used"), path)
            self.assertEqual(path.read_text(), "user file")


if __name__ == "__main__":
    unittest.main()
