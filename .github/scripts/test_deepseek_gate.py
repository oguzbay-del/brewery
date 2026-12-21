#!/usr/bin/env python3
"""Tests for deepseek-gate.py. Run: python3 -I .github/scripts/test_deepseek_gate.py"""
import importlib.util
import os
import subprocess
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
os.environ["DS_PROTECTED_LIST"] = os.path.join(ROOT, ".github", "korumali-yollar.txt")
spec = importlib.util.spec_from_file_location("gate", os.path.join(HERE, "deepseek-gate.py"))
gate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gate)

PROTECTED = gate.load_protected()


def kind(path):
    return gate.classify(path, PROTECTED)


class Classify(unittest.TestCase):
    def test_free_paths(self):
        for path in ["web/src/App.tsx", "belgeler/x.md", "marketing-site/a.html",
                     "altyapi/compose/a.yaml", "sunucu/crates/e2e/tests/a.rs", "web/e2e/a.spec.ts",
                     "web/index.html", "ios/Demleme/A.swift", "sunucu/crates/api/src/new_module.rs"]:
            self.assertEqual(kind(path), "free", path)

    def test_class_c_paths(self):
        for path in ["sunucu/crates/db/migrations/0300.sql", "sunucu/crates/engine/src/a.rs",
                     "sozlesme/proto/a.proto", "sunucu/crates/api/src/auth/a.rs",
                     "altyapi/k8s/a.yaml", "tasarim-sistemi/tokens.json",
                     "sunucu/crates/db/tests/a.rs"]:
            self.assertEqual(kind(path), "c", path)

    def test_hard_paths(self):
        for path in [".github/workflows/deepseek-agent.yml", ".github/scripts/deepseek-gate.py",
                     ".github/korumali-yollar.txt", "CLAUDE.md", "web/CLAUDE.md", "AGENTS.md",
                     "REVIEW.md", ".claude/settings.json", ".claude/hooks/gristora_hook.py",
                     "adr/0017-x.md", "gelistirme/ISLER.md", "gelistirme/dongu/README.md",
                     "marketing-site/CHATGPT-SCOPE.md", "web/e2e/a-snapshots/x.png",
                     "ios/DemlemeUITests/Baselines/a.png", "web/.env"]:
            self.assertEqual(kind(path), "hard", path)

    def test_dependency_files(self):
        for path in ["web/package.json", "sunucu/Cargo.lock", "sunucu/crates/api/Cargo.toml"]:
            self.assertEqual(kind(path), "deps", path)


class Refusal(unittest.TestCase):
    def test_without_approval(self):
        self.assertIsNone(gate.refusal("web/src/a.ts", "free", False, False))
        self.assertIsNone(gate.refusal("sunucu/crates/db/migrations/0300.sql", "c", False, False))
        self.assertIn("bagimlilik", gate.refusal("web/package.json", "deps", False, False))

    def test_class_c_needs_no_approval(self):
        self.assertIsNone(gate.refusal("sunucu/crates/db/migrations/0300.sql", "c", True, False))
        self.assertIn("bagimlilik", gate.refusal("web/package.json", "deps", True, False))

    def test_dependency_approval(self):
        self.assertIsNone(gate.refusal("web/package.json", "deps", True, True))
        self.assertIn("bagimlilik", gate.refusal("web/package.json", "deps", False, True))

    def test_hard_never_opens(self):
        self.assertIn("closed", gate.refusal(".github/workflows/a.yml", "hard", True, True))


class Approval(unittest.TestCase):
    BODY = "## Hedef\nx\n\n## Hedef Dosyalar\n- `sunucu/crates/db/migrations/0300.sql`\n"

    def comment(self, login="owner", text=None, created="t1", updated="t1"):
        text = text if text is not None else f"/c-onay {gate.body_hash(self.BODY)}"
        return {"login": login, "body": text, "created_at": created, "updated_at": updated}

    def resolve(self, comments, writers=("owner",), body=None):
        return gate.resolve_approval(body or self.BODY, comments, set(writers))

    def test_class_c_without_comment(self):
        self.assertEqual(self.resolve([]), (True, False))

    def test_valid(self):
        self.assertEqual(self.resolve([self.comment()]), (True, False))

    def test_dependency_word(self):
        text = f"/c-onay {gate.body_hash(self.BODY)} bagimlilik"
        self.assertEqual(self.resolve([self.comment(text=text)]), (True, True))

    def test_dependency_word_needs_valid_comment(self):
        self.assertEqual(self.resolve([self.comment(login="stranger", text=f"/c-onay {gate.body_hash(self.BODY)} bagimlilik")]), (True, False))
        self.assertEqual(self.resolve([self.comment(updated="t2", text=f"/c-onay {gate.body_hash(self.BODY)} bagimlilik")]), (True, False))

    def test_body_changed_after_approval(self):
        self.assertEqual(self.resolve([self.comment()], body=self.BODY + "- `sunucu/crates/db/migrations/0301.sql`\n"), (True, False))

    def test_not_a_writer(self):
        self.assertEqual(self.resolve([self.comment(login="stranger")]), (True, False))

    def test_bot_is_ignored(self):
        self.assertEqual(self.resolve([self.comment(login="github-actions[bot]")],
                                      writers=("github-actions[bot]",)), (True, False))

    def test_edited_comment(self):
        self.assertEqual(self.resolve([self.comment(updated="t2")]), (True, False))

    def test_wrong_hash_and_text(self):
        self.assertEqual(self.resolve([self.comment(text="/c-onay 000000000000")]), (True, False))
        self.assertEqual(self.resolve([self.comment(text="please /c-onay x")]), (True, False))

    def test_line_endings_do_not_change_the_hash(self):
        self.assertEqual(gate.body_hash(self.BODY), gate.body_hash(self.BODY.replace("\n", "\r\n")))


class Targets(unittest.TestCase):
    def test_parse(self):
        body = "## Hedef Dosyalar\n- `a/b.ts`\n- `c.ts`\n\n## Sonraki\n- `no.ts`\n"
        self.assertEqual(gate.parse_targets(body), ["a/b.ts", "c.ts"])

    def test_validate(self):
        problems = gate.validate_targets(["sunucu/crates/db/migrations/0300.sql", "web/package.json"], PROTECTED, False, False)
        self.assertEqual(len(problems), 1)
        self.assertEqual(gate.validate_targets(["sunucu/crates/db/migrations/0300.sql"], PROTECTED, False, False), [])
        self.assertEqual(gate.validate_targets(["sunucu/crates/db/migrations/0300.sql"], PROTECTED, True, False), [])
        self.assertTrue(gate.validate_targets(["../x"], PROTECTED, True, True))
        self.assertTrue(gate.validate_targets([], PROTECTED, True, True))


class DiffClass(unittest.TestCase):
    """The PR class comes from the diff. A web-only PR is never class C (regression: all PRs got class:c)."""

    def test_web_only_diff_is_not_class_c(self):
        self.assertEqual(gate.diff_class(["web/src/a.tsx", "web/src/b.test.ts"], PROTECTED), "class-a-b")

    def test_docs_and_tests_are_not_class_c(self):
        self.assertEqual(gate.diff_class(["belgeler/x.md", "sunucu/crates/e2e/tests/a.rs"], PROTECTED),
                         "class-a-b")

    def test_one_protected_path_makes_it_class_c(self):
        self.assertEqual(gate.diff_class(["web/src/a.tsx", "sunucu/crates/engine/src/a.rs"], PROTECTED),
                         "class-c")

    def test_migration_is_class_c(self):
        self.assertEqual(gate.diff_class(["sunucu/crates/db/migrations/0300.sql"], PROTECTED), "class-c")

    def test_empty_diff_is_not_class_c(self):
        self.assertEqual(gate.diff_class([], PROTECTED), "class-a-b")

    def test_cli_reads_the_path_list(self):
        with tempfile.TemporaryDirectory() as tmp:
            paths = os.path.join(tmp, "paths.txt")
            with open(paths, "w", encoding="utf-8") as f:
                f.write("web/src/a.tsx\nbelgeler/x.md\n")
            env = dict(os.environ, DS_PROTECTED_LIST=os.environ["DS_PROTECTED_LIST"])
            out = subprocess.run([os.sys.executable, "-I", os.path.join(HERE, "deepseek-gate.py"),
                                  "diff-class", paths], capture_output=True, text=True, env=env)
            self.assertEqual((out.returncode, out.stdout.strip()), (0, "class-a-b"), out.stderr)


class MissingParents(unittest.TestCase):
    """A target folder must exist. A new file in an existing folder is allowed (task template rule)."""

    def test_existing_folder_and_new_file_are_allowed(self):
        self.assertEqual(gate.missing_parents(["web/src/devices/DeviceKeyDialog.test.tsx",
                                               "web/src/devices/NewThing.tsx"]), [])

    def test_invented_folder_is_refused(self):
        problems = gate.missing_parents(["web/src/screens/e99/api.ts"])
        self.assertEqual(len(problems), 1)
        self.assertIn("web/src/screens/e99/api.ts", problems[0])

    def test_root_file_has_no_parent_to_check(self):
        self.assertEqual(gate.missing_parents(["README.md"]), [])


class Check(unittest.TestCase):
    def run_check(self, setup, targets, class_c=False, deps=False):
        with tempfile.TemporaryDirectory() as repo:
            subprocess.run(["git", "init", "-q", repo], check=True)
            setup(repo)
            gate.REPO_ROOT = repo
            try:
                return gate.check(targets, PROTECTED, class_c, deps)
            finally:
                gate.REPO_ROOT = "."

    @staticmethod
    def write(repo, path, text="x"):
        full = os.path.join(repo, path)
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "w", encoding="utf-8") as handle:
            handle.write(text)

    def test_free_change(self):
        allowed, reasons = self.run_check(lambda r: self.write(r, "web/src/a.ts"), ["web/src/a.ts"])
        self.assertEqual((allowed, reasons), (["web/src/a.ts"], []))

    def test_class_c_needs_no_approval(self):
        _, reasons = self.run_check(lambda r: self.write(r, "sunucu/crates/db/migrations/0300.sql"), ["sunucu/crates/db/migrations/0300.sql"])
        self.assertEqual(reasons, [])
        allowed, reasons = self.run_check(lambda r: self.write(r, "sunucu/crates/db/migrations/0300.sql"), ["sunucu/crates/db/migrations/0300.sql"], class_c=True)
        self.assertEqual((allowed, reasons), (["sunucu/crates/db/migrations/0300.sql"], []))

    def test_file_outside_the_list(self):
        def setup(repo):
            self.write(repo, "web/src/a.ts")
            self.write(repo, "web/src/other/b.ts")
        _, reasons = self.run_check(setup, ["web/src/a.ts"])
        self.assertEqual(len(reasons), 1)

    def test_hard_path_changed_even_with_approval(self):
        _, reasons = self.run_check(lambda r: self.write(r, ".github/workflows/x.yml"),
                                    ["web/src/a.ts"], class_c=True, deps=True)
        self.assertEqual(len(reasons), 1)

    def test_aider_files_are_ignored(self):
        allowed, reasons = self.run_check(lambda r: self.write(r, ".aider.chat.history.md"), ["web/src/a.ts"])
        self.assertEqual((allowed, reasons), ([], []))

    def test_empty_target_file_is_refused(self):
        allowed, reasons = self.run_check(lambda r: self.write(r, "web/src/a.test.ts", ""), ["web/src/a.test.ts"])
        self.assertEqual(allowed, [])
        self.assertEqual(len(reasons), 1)
        self.assertIn("0 bytes", reasons[0])

    def test_empty_gitkeep_is_allowed(self):
        allowed, reasons = self.run_check(lambda r: self.write(r, "web/src/.gitkeep", ""), ["web/src/.gitkeep"])
        self.assertEqual((allowed, reasons), (["web/src/.gitkeep"], []))

    def test_deleted_file_is_not_empty(self):
        def setup(repo):
            self.write(repo, "web/src/a.ts")
            subprocess.run(["git", "-C", repo, "add", "web/src/a.ts"], check=True)
            os.remove(os.path.join(repo, "web/src/a.ts"))
        allowed, reasons = self.run_check(setup, ["web/src/a.ts"])
        self.assertEqual((allowed, reasons), (["web/src/a.ts"], []))


if __name__ == "__main__":
    unittest.main()
