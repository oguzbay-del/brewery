"""Unit tests for the GCP management scripts in altyapi/scripts.

The tests put fake `gcloud` and `kubectl` programs first on PATH. The fakes write each call to a
log file. The tests check that a script without --yes does not call a command that changes
anything, and that --yes calls the expected commands.

Run: python3 -I altyapi/scripts/test_betikler.py
"""

from __future__ import annotations

import os
import stat
import subprocess
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCRIPTS = ["gcp-durum.sh", "gcp-stop-start.sh", "gcp-yedek.sh", "gcp-geri-al.sh", "gcp-dagit.sh"]

FAKE_GCLOUD = """#!/usr/bin/env bash
printf 'gcloud %s\\n' "$*" >> "$FAKE_LOG"
case "$*" in
  *"sql instances list"*"value(name)"*) echo "demleme-dev-us-pg"; echo "demleme-dev-us-pg-replica-1" ;;
  *"artifacts docker images describe"*) [ -z "${FAKE_NO_IMAGE:-}" ] || exit 1 ;;
esac
exit 0
"""

# `kubectl kustomize DIR` prints the overlay file, so the placeholder check sees what sed left.
FAKE_KUBECTL = """#!/usr/bin/env bash
printf 'kubectl %s\\n' "$*" >> "$FAKE_LOG"
args=" $* "
case "$args" in
  *" kustomize "*) for a in "$@"; do [ -d "$a" ] && cat "$a/kustomization.yaml"; done; exit 0 ;;
  *" get crd "*|*" get secret "*) [ -z "${FAKE_MISSING:-}" ] || exit 1; exit 0 ;;
  *" get configmap "*) exit 1 ;;
  *"{.spec.replicas}"*) printf 'api=1\\nweb=2\\n' ;;
  *" get deploy "*"jsonpath"*) printf 'api\\nweb\\n' ;;
esac
exit 0
"""

MUTATING_KUBECTL = (" scale ", " set image ", " apply", " delete ", " rollout undo", " create ")
MUTATING_GCLOUD = (" patch ", "backups create")


class ScriptTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.bin = Path(self.tmp.name) / "bin"
        self.bin.mkdir()
        for name, body in (("gcloud", FAKE_GCLOUD), ("kubectl", FAKE_KUBECTL)):
            p = self.bin / name
            p.write_text(body)
            p.chmod(p.stat().st_mode | stat.S_IEXEC)
        self.log = Path(self.tmp.name) / "calls.log"
        self.log.write_text("")

    def tearDown(self):
        self.tmp.cleanup()

    def run_script(self, script, *args, **extra_env):
        env = {
            "PATH": f"{self.bin}{os.pathsep}{os.environ.get('PATH', '')}",
            "HOME": self.tmp.name,
            "FAKE_LOG": str(self.log),
            "LANG": "C.UTF-8",
        }
        env.update(extra_env)
        return subprocess.run(
            ["bash", str(HERE / script), *args],
            env=env,
            capture_output=True,
            text=True,
            timeout=60,
        )

    def calls(self):
        return self.log.read_text().splitlines()

    def assert_no_mutation(self):
        for line in self.calls():
            if line.startswith("kubectl"):
                if " kustomize " in f" {line} ":
                    continue
                for verb in MUTATING_KUBECTL:
                    self.assertNotIn(verb, f"{line} ", line)
            else:
                for verb in MUTATING_GCLOUD:
                    self.assertNotIn(verb, f"{line} ", line)

    def test_help_exits_zero(self):
        for script in SCRIPTS:
            with self.subTest(script=script):
                r = self.run_script(script, "--help")
                self.assertEqual(r.returncode, 0, r.stderr)
                self.assertIn("Kullanım", r.stdout)

    def test_project_is_required(self):
        r = self.run_script("gcp-yedek.sh", "create")
        self.assertEqual(r.returncode, 2)
        self.assertEqual(self.calls(), [])

    def test_bad_env_and_region(self):
        self.assertEqual(self.run_script("gcp-durum.sh", "--project", "p", "--env", "prod").returncode, 2)
        self.assertEqual(self.run_script("gcp-durum.sh", "--project", "p", "--region", "x").returncode, 2)

    def test_status_reads_only(self):
        r = self.run_script("gcp-durum.sh", "--project", "p")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assert_no_mutation()
        self.assertTrue(any("--context gke_p_us-east4_demleme-dev-us" in c for c in self.calls()))

    def test_stop_dry_run_by_default(self):
        r = self.run_script("gcp-stop-start.sh", "stop", "--project", "p")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("[kuru]", r.stdout)
        self.assert_no_mutation()

    def test_stop_with_yes(self):
        r = self.run_script("gcp-stop-start.sh", "stop", "--project", "p", "--yes")
        self.assertEqual(r.returncode, 0, r.stderr)
        log = "\n".join(self.calls())
        self.assertIn("sql instances patch demleme-dev-us-pg ", log)
        self.assertIn("--activation-policy=NEVER", log)
        self.assertNotIn("patch demleme-dev-us-pg-replica-1", log)
        self.assertIn("scale deployment/api --replicas=0", log)

    def test_dry_run_env_overrides_yes(self):
        r = self.run_script("gcp-stop-start.sh", "start", "--project", "p", "--yes", DRY_RUN="1")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assert_no_mutation()

    def test_backup(self):
        r = self.run_script("gcp-yedek.sh", "create", "--project", "p")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assert_no_mutation()
        r = self.run_script("gcp-yedek.sh", "create", "--project", "p", "--yes")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertTrue(any("backups create --instance demleme-dev-us-pg" in c for c in self.calls()))

    def test_canli_needs_second_confirmation(self):
        for script, args in (
            ("gcp-yedek.sh", ["create"]),
            ("gcp-stop-start.sh", ["stop"]),
            ("gcp-geri-al.sh", ["--undo"]),
            ("gcp-dagit.sh", ["--tag", "abc123", "--bundle-id", "com.example.app"]),
        ):
            with self.subTest(script=script):
                self.log.write_text("")
                r = self.run_script(script, *args, "--project", "p", "--env", "canli", "--yes")
                self.assertEqual(r.returncode, 2, r.stdout + r.stderr)
                self.assert_no_mutation()

    def test_rollback_to_tag(self):
        r = self.run_script("gcp-geri-al.sh", "--to", "abc123", "--project", "p")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assert_no_mutation()
        r = self.run_script("gcp-geri-al.sh", "--to", "abc123", "--project", "p", "--yes")
        self.assertEqual(r.returncode, 0, r.stderr)
        sets = [c for c in self.calls() if " set image " in c]
        self.assertEqual(len(sets), 5, sets)
        self.assertIn(
            "api=us-east4-docker.pkg.dev/p/demleme-dev-us/demleme/api:abc123", "\n".join(sets)
        )

    def test_rollback_stops_when_image_missing(self):
        r = self.run_script("gcp-geri-al.sh", "--to", "yok", "--project", "p", "--yes", FAKE_NO_IMAGE="1")
        self.assertEqual(r.returncode, 1)
        self.assert_no_mutation()

    def test_rollback_needs_one_mode(self):
        self.assertEqual(self.run_script("gcp-geri-al.sh", "--project", "p").returncode, 2)
        r = self.run_script("gcp-geri-al.sh", "--project", "p", "--undo", "--to", "x")
        self.assertEqual(r.returncode, 2)

    def test_deploy_dry_run(self):
        r = self.run_script("gcp-dagit.sh", "--tag", "abc123", "--project", "p")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("tamam:", r.stdout)
        self.assert_no_mutation()

    def test_deploy_with_yes(self):
        r = self.run_script("gcp-dagit.sh", "--tag", "abc123", "--project", "p", "--yes")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        log = "\n".join(self.calls())
        self.assertIn("--context gke_p_us-east4_demleme-dev-us apply -k", log)
        self.assertIn("delete job migrate --ignore-not-found", log)

    def test_deploy_stops_on_missing_prerequisite(self):
        r = self.run_script("gcp-dagit.sh", "--tag", "abc123", "--project", "p", "--yes", FAKE_MISSING="1")
        self.assertEqual(r.returncode, 1)
        self.assert_no_mutation()

    def test_deploy_canli_needs_bundle_id(self):
        r = self.run_script("gcp-dagit.sh", "--tag", "abc123", "--project", "p", "--env", "canli")
        self.assertNotEqual(r.returncode, 0)
        self.assert_no_mutation()

    def test_deploy_rejects_bad_tag(self):
        r = self.run_script("gcp-dagit.sh", "--tag", "a/b;c", "--project", "p")
        self.assertEqual(r.returncode, 2)
        self.assertEqual(self.calls(), [])


if __name__ == "__main__":
    unittest.main()
