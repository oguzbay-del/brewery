"""Unit tests for the GCP management scripts in altyapi/scripts.

The tests put fake `gcloud` and `kubectl` programs first on PATH. The fakes write each call to a
log file. The tests check that a script without --yes does not call a command that changes
anything, and that --yes calls the expected commands.

Run: python3 -I altyapi/scripts/test_betikler.py
"""

from __future__ import annotations

import json
import os
import re
import stat
import subprocess
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
SCRIPTS = [
    "gcp-durum.sh",
    "gcp-stop-start.sh",
    "gcp-yedek.sh",
    "gcp-geri-al.sh",
    "gcp-dagit.sh",
    "gcp-sirlar.sh",
]

FAKE_GCLOUD = """#!/usr/bin/env bash
printf 'gcloud %s\\n' "$*" >> "$FAKE_LOG"
case "$*" in
  *"sql instances list"*"value(name)"*) echo "demleme-dev-us-pg"; echo "demleme-dev-us-pg-replica-1" ;;
  *"artifacts docker images describe"*) [ -z "${FAKE_NO_IMAGE:-}" ] || exit 1 ;;
  *"secrets versions describe"*|*"secrets versions access"*)
    ad=""; out=""; prev=""
    for a in "$@"; do
      [ "$prev" = "--secret" ] && ad="$a"
      [ "$prev" = "--out-file" ] && out="$a"
      prev="$a"
    done
    id="${ad#demleme-*-us-}"
    case " ${FAKE_NO_SECRET:-} " in *" $id "*) exit 1 ;; esac
    if [ -n "$out" ]; then
      if [ "$id" = app-api-password ]; then printf 'p@ss:w/rd' > "$out"; else printf 'deger-%s' "$id" > "$out"; fi
    fi ;;
  *"sql instances describe"*) echo "10.20.0.3" ;;
  *"redis instances describe"*"value(host)"*) echo "10.30.0.4" ;;
  *"redis instances describe"*"value(port)"*) echo "6379" ;;
  *"redis instances describe"*"transitEncryptionMode"*) echo "${FAKE_REDIS_TLS-DISABLED}" ;;
  *"redis instances describe"*"serverCaCerts"*) echo "${FAKE_REDIS_CA:-null}" ;;
  *"redis instances get-auth-string"*) echo "a/b+c" ;;
  *"sql users list"*) echo "postgres" ;;
esac
exit 0
"""

# `kubectl kustomize DIR` prints the overlay file, so the placeholder check sees what sed left.
FAKE_KUBECTL = """#!/usr/bin/env bash
printf 'kubectl %s\\n' "$*" >> "$FAKE_LOG"
args=" $* "
case "$args" in
  *" kustomize "*)
    for a in "$@"; do
      if [ -d "$a" ]; then
        cat "$a/kustomization.yaml"
        if [ -f "$a/dagitim.env" ]; then cat "$a/dagitim.env"; cat "$a/dagitim.env" >> "$FAKE_LOG.env"; fi
      fi
    done
    exit 0 ;;
  *" create secret generic "*)
    name=""; prev=""
    for a in "$@"; do
      [ "$prev" = "generic" ] && name="$a"
      case "$a" in --from-file=*) kv="${a#--from-file=}"; cp "${kv#*=}" "$FAKE_OUT/$name.${kv%%=*}" ;; esac
      prev="$a"
    done
    exit 0 ;;
  *" get crd "*|*" get secret "*) [ -z "${FAKE_MISSING:-}" ] || exit 1; exit 0 ;;
  *" get configmap "*) exit 1 ;;
  *"{.spec.replicas}"*) printf 'api=1\\nweb=2\\n' ;;
  *" get deploy "*"jsonpath"*) printf 'api\\nweb\\n' ;;
esac
exit 0
"""

# A runner can have a real `kustomize`; the fake shadows it so the placeholder check reads the
# same files on every machine.
FAKE_KUSTOMIZE = """#!/usr/bin/env bash
printf 'kustomize %s\\n' "$*" >> "$FAKE_LOG"
for a in "$@"; do
  if [ -d "$a" ]; then
    cat "$a/kustomization.yaml"
    if [ -f "$a/dagitim.env" ]; then cat "$a/dagitim.env"; cat "$a/dagitim.env" >> "$FAKE_LOG.env"; fi
  fi
done
"""

MUTATING_KUBECTL = (" scale ", " set image ", " apply", " delete ", " rollout undo", " create ")
MUTATING_GCLOUD = (" patch ", "backups create")


class ScriptTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.bin = Path(self.tmp.name) / "bin"
        self.bin.mkdir()
        for name, body in (("gcloud", FAKE_GCLOUD), ("kubectl", FAKE_KUBECTL), ("kustomize", FAKE_KUSTOMIZE)):
            p = self.bin / name
            p.write_text(body)
            p.chmod(p.stat().st_mode | stat.S_IEXEC)
        self.log = Path(self.tmp.name) / "calls.log"
        self.log.write_text("")
        self.out = Path(self.tmp.name) / "secrets"
        self.out.mkdir()

    def tearDown(self):
        self.tmp.cleanup()

    def run_script(self, script, *args, **extra_env):
        env = {
            "PATH": f"{self.bin}{os.pathsep}{os.environ.get('PATH', '')}",
            "HOME": self.tmp.name,
            "FAKE_LOG": str(self.log),
            "FAKE_OUT": str(self.out),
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
            ("gcp-sirlar.sh", []),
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
        self.assertIn("overlays/dev", log)
        self.assertIn("delete job migrate --ignore-not-found", log)
        self.assertIn("healthcheckpolicies.networking.gke.io", log)
        self.assertNotIn("security.istio.io", log)
        env = Path(f"{self.log}.env").read_text()
        self.assertIn("S3_BUCKET=p-us-objects", env)
        self.assertIn("S3_DIGEST_BUCKET=p-us-digest", env)
        self.assertNotIn("TF-CIKTISI", env)
        self.assertNotIn("S3_ENDPOINT", env)

    def test_deploy_reads_terraform_outputs(self):
        out = Path(self.tmp.name) / "tf.json"
        out.write_text(
            json.dumps(
                {
                    "objects_bucket": {"value": "x-us-objects"},
                    "S3_DIGEST_BUCKET": {"value": "x-us-digest"},
                    "image_prefix": {"value": "reg.example/p/repo"},
                    "kms_key_ids": {"value": {"sql": "k"}},
                }
            )
        )
        r = self.run_script(
            "gcp-dagit.sh",
            "--tag", "abc123", "--project", "p", "--tf-cikti", str(out),
            "--s3-endpoint", "https://storage.googleapis.com",
        )
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assert_no_mutation()
        self.assertIn("reg.example/p/repo/demleme/api:abc123", "\n".join(self.calls()))
        env = Path(f"{self.log}.env").read_text()
        self.assertIn("S3_BUCKET=x-us-objects", env)
        self.assertIn("S3_ENDPOINT=https://storage.googleapis.com", env)

    def test_deploy_test_env_keeps_istio_checks(self):
        r = self.run_script("gcp-dagit.sh", "--tag", "abc123", "--project", "p", "--env", "test")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("peerauthentications.security.istio.io", "\n".join(self.calls()))

    def test_deploy_wraps_overlays_without_env_file(self):
        r = self.run_script(
            "gcp-dagit.sh", "--tag", "abc123", "--project", "p", "--env", "test", "--yes",
            "--s3-endpoint", "https://storage.googleapis.com",
        )
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertRegex("\n".join(self.calls()), r"apply -k \S+/overlays/dagitim-test")
        env = Path(f"{self.log}.env").read_text()
        self.assertIn("S3_BUCKET=p-us-objects", env)
        self.assertIn("S3_ENDPOINT=https://storage.googleapis.com", env)

    def test_deploy_rejects_bad_s3_endpoint(self):
        r = self.run_script(
            "gcp-dagit.sh", "--tag", "abc123", "--project", "p", "--s3-endpoint", "http://x",
        )
        self.assertEqual(r.returncode, 2)
        self.assertEqual(self.calls(), [])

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


    def test_secrets_dry_run_reads_no_value(self):
        r = self.run_script("gcp-sirlar.sh", "--project", "p")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assert_no_mutation()
        log = "\n".join(self.calls())
        self.assertNotIn("versions access", log)
        self.assertNotIn("get-auth-string", log)
        self.assertIn("[kuru]", r.stdout)
        self.assertIn("demleme-dis-servisler", r.stdout)
        self.assertEqual(list(self.out.iterdir()), [])

    def test_secrets_with_yes(self):
        r = self.run_script("gcp-sirlar.sh", "--project", "p", "--yes")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        log = "\n".join(self.calls())
        self.assertIn("sql users create app_migrate --instance demleme-dev-us-pg", log)
        self.assertIn("apply --server-side --force-conflicts --field-manager=gcp-sirlar -f -", log)
        got = lambda name: (self.out / name).read_text()
        self.assertEqual(
            got("demleme-dis-servisler.DATABASE_URL"),
            "postgres://app_api:p%40ss%3Aw%2Frd@10.20.0.3:5432/demleme?sslmode=require",
        )
        self.assertEqual(
            got("demleme-dis-servisler.WORKER_DATABASE_URL"),
            "postgres://app_worker:deger-app-worker-password@10.20.0.3:5432/demleme?sslmode=require",
        )
        self.assertEqual(
            got("demleme-migrate.MIGRATE_DATABASE_URL"),
            "postgres://app_migrate:deger-migrate-db-password@10.20.0.3:5432/demleme?sslmode=require",
        )
        self.assertEqual(got("demleme-dis-servisler.REDIS_URL"), "redis://:a%2Fb%2Bc@10.30.0.4:6379/0")
        self.assertEqual(got("demleme-migrate.APP_API_PASSWORD"), "p@ss:w/rd")
        self.assertEqual(got("demleme-oauth2-proxy.OAUTH2_PROXY_CLIENT_ID"), "deger-oauth2-proxy-client-id")
        # Values never appear in kubectl arguments.
        for line in self.calls():
            if line.startswith("kubectl"):
                self.assertNotIn("deger-", line)
                self.assertNotIn("p@ss", line)

    def test_secrets_stop_on_missing_required(self):
        r = self.run_script("gcp-sirlar.sh", "--project", "p", "--yes", FAKE_NO_SECRET="app-api-password")
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assert_no_mutation()
        self.assertNotIn("sql users create", "\n".join(self.calls()))

    def test_secrets_skip_missing_optional(self):
        r = self.run_script("gcp-sirlar.sh", "--project", "p", "--yes", FAKE_NO_SECRET="apns-key github-app-key")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertFalse((self.out / "demleme-apns.APNS_KEY").exists())
        self.assertNotIn("generic demleme-apns", "\n".join(self.calls()))

    def test_secrets_with_redis_tls(self):
        ca = "-----BEGIN CERTIFICATE-----\n%s\n-----END CERTIFICATE-----"
        r = self.run_script(
            "gcp-sirlar.sh", "--project", "p", "--env", "test", "--yes",
            FAKE_REDIS_TLS="SERVER_AUTHENTICATION",
            FAKE_REDIS_CA=json.dumps({"serverCaCerts": [{"cert": ca % "ONE"}, {"cert": ca % "TWO"}]}),
        )
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        got = lambda name: (self.out / name).read_text()
        self.assertEqual(got("demleme-dis-servisler.REDIS_URL"), "rediss://:a%2Fb%2Bc@10.30.0.4:6379/0")
        self.assertEqual(got("demleme-dis-servisler.REDIS_CA_CERT"), f"{ca % 'ONE'}\n{ca % 'TWO'}\n")

    def test_secrets_stop_when_redis_tls_state_is_bad(self):
        for extra in (
            {"FAKE_REDIS_TLS": "SERVER_AUTHENTICATION"},  # no CA in the answer
            {"FAKE_REDIS_TLS": ""},  # the mode is not known: do not write a clear-text URL
        ):
            with self.subTest(extra=extra):
                self.log.write_text("")
                r = self.run_script("gcp-sirlar.sh", "--project", "p", "--yes", **extra)
                self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
                self.assert_no_mutation()

    def test_secrets_without_redis_tls_have_no_ca(self):
        r = self.run_script("gcp-sirlar.sh", "--project", "p", "--yes")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertFalse((self.out / "demleme-dis-servisler.REDIS_CA_CERT").exists())

    def test_edge_certificate_secret(self):
        r = self.run_script("gcp-sirlar.sh", "--project", "p", "--yes")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        call = next(c for c in self.calls() if "generic demleme-kenar-tls" in c)
        self.assertIn("--type=kubernetes.io/tls", call)
        self.assertTrue((self.out / "demleme-kenar-tls.tls.crt").exists())
        self.assertTrue((self.out / "demleme-kenar-tls.tls.key").exists())
        self.log.write_text("")
        r = self.run_script("gcp-sirlar.sh", "--project", "p", "--yes", FAKE_NO_SECRET="tls-key")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("demleme-kenar-tls atlandı", r.stdout)
        self.assertNotIn("generic demleme-kenar-tls", "\n".join(self.calls()))


class SirListesiTest(unittest.TestCase):
    """One secret list (altyapi/terraform/sirlar.json) for Terraform, the script and the pods."""

    def setUp(self):
        self.data = json.loads((ROOT / "altyapi/terraform/sirlar.json").read_text())
        self.entries = self.data["sirlar"]
        self.derived = self.data["turetilen"]

    def known_keys(self):
        keys = {(e["secret"], e["anahtar"]) for e in self.entries if e["secret"]}
        keys |= {(d["secret"], d["anahtar"]) for d in self.derived}
        return keys

    def test_ids_are_unique_and_follow_the_rule(self):
        ids = [e["id"] for e in self.entries]
        self.assertEqual(len(ids), len(set(ids)))
        for e in self.entries:
            with self.subTest(id=e["id"]):
                self.assertRegex(e["id"], r"^[a-z0-9]+(-[a-z0-9]+)*$")
                self.assertIsInstance(e["zorunlu"], bool)
                if e["anahtar"]:
                    self.assertEqual(e["id"], re.sub(r"[_.]", "-", e["anahtar"].lower()))
                    self.assertTrue(e["secret"])
        self.assertEqual(len(self.known_keys()), len(self.entries) - 1 + len(self.derived))

    def test_every_secret_the_pods_read_is_listed(self):
        keys = self.known_keys()
        names = {s for s, _ in keys}
        files = sorted((ROOT / "altyapi/k8s/base").glob("*.yaml"))
        for d in ("dev", "test", "canli"):
            files += sorted((ROOT / "altyapi/k8s/overlays" / d).glob("*.yaml"))
        files += sorted((ROOT / "altyapi/k8s/istio-gke").glob("*.yaml"))
        refs = set()
        for f in files:
            text = f.read_text()
            for m in re.finditer(r"secretKeyRef:\s*\{\s*name:\s*([\w-]+),\s*key:\s*(\w+)", text):
                refs.add((m.group(1), m.group(2)))
                self.assertIn((m.group(1), m.group(2)), keys, f"{f.name}: {m.group(0)}")
            for m in re.finditer(r"(?:secretRef:\s*\{\s*name:|secretName:)\s*([\w-]+)", text):
                self.assertIn(m.group(1), names, f"{f.name}: {m.group(0)}")
            for m in re.finditer(r"kind: Secret, name:\s*([\w-]+)", text):
                self.assertIn(m.group(1), names, f"{f.name}: {m.group(0)}")
        self.assertIn(("demleme-dis-servisler", "WORKER_DATABASE_URL"), refs)

    def test_script_builds_every_derived_key(self):
        script = (HERE / "gcp-sirlar.sh").read_text()
        self.assertIn("altyapi/terraform/sirlar.json", script)
        for d in self.derived:
            with self.subTest(key=d["anahtar"]):
                self.assertIn(f'ekle {d["secret"]} {d["anahtar"]} ', script)

    def test_terraform_reads_the_list(self):
        for env in ("dev", "test", "canli"):
            with self.subTest(env=env):
                main = (ROOT / f"altyapi/terraform/envs/{env}/main.tf").read_text()
                variables = (ROOT / f"altyapi/terraform/envs/{env}/variables.tf").read_text()
                self.assertIn('jsondecode(file("${path.module}/../../sirlar.json"))', main)
                self.assertRegex(main, r"secret_ids\s+= local\.secret_ids")
                self.assertRegex(main, r'secret_id_prefix\s+= "\$\{local\.name\}-"')
                self.assertNotIn('variable "secret_ids"', variables)

    def test_redis_tls_off_only_in_dev(self):
        for env, mode in (("dev", "DISABLED"), ("test", "SERVER_AUTHENTICATION"), ("canli", "SERVER_AUTHENTICATION")):
            with self.subTest(env=env):
                variables = (ROOT / f"altyapi/terraform/envs/{env}/variables.tf").read_text()
                block = variables.split('variable "redis_transit_encryption_mode"', 1)[1].split("\n}\n", 1)[0]
                self.assertIn(f'default     = "{mode}"', block)


if __name__ == "__main__":
    unittest.main()
