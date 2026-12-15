import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("pick", Path(__file__).parents[1] / "peer_review_pick.py")
pick = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pick)

REPO = "owner/repo"
SHA = "a" * 40


def pr(ref="deepseek/issue-5", draft=False, labels=(), repo=REPO):
    return {"number": 1, "state": "open", "draft": draft, "labels": [{"name": n} for n in labels],
            "head": {"ref": ref, "sha": SHA, "repo": {"full_name": repo}}}


def run(name, conclusion="success", status="completed"):
    return {"name": name, "status": status, "conclusion": conclusion}


GREEN = [run("lint, test, build"), run("Empty file gate")]


class PickTests(unittest.TestCase):
    def test_green_provider_pr_is_eligible(self):
        self.assertTrue(pick.eligible(pr(), GREEN, [], REPO))
        self.assertTrue(pick.eligible(pr("kaptan/issue-9"), GREEN, [], REPO))

    def test_other_branches_and_forks_are_not(self):
        self.assertFalse(pick.eligible(pr("codex/1-x"), GREEN, [], REPO))
        self.assertFalse(pick.eligible(pr(repo="fork/repo"), GREEN, [], REPO))
        self.assertFalse(pick.eligible(pr(draft=True), GREEN, [], REPO))

    def test_stop_labels_block(self):
        for label in ("loop:pause", "loop:needs-owner", "status:blocked"):
            self.assertFalse(pick.eligible(pr(labels=[label]), GREEN, [], REPO))

    def test_checks_must_be_finished_and_green(self):
        self.assertFalse(pick.eligible(pr(), GREEN + [run("test", None, "in_progress")], [], REPO))
        self.assertFalse(pick.eligible(pr(), GREEN + [run("test", "failure")], [], REPO))
        self.assertFalse(pick.eligible(pr(), [], [], REPO))

    def test_soft_checks_do_not_decide(self):
        runs = GREEN + [run("Cloudflare Pages", None, "in_progress"), run("iPad visual report (report mode)", None, "queued")]
        self.assertTrue(pick.eligible(pr(), runs, [], REPO))

    def test_one_review_for_each_head(self):
        marker = {"body": "<!-- provider-review head=%s provider=kaptan state=reserved -->" % SHA}
        self.assertFalse(pick.eligible(pr(), GREEN, [marker], REPO))
        other = {"body": "<!-- provider-review head=%s provider=kaptan state=reserved -->" % ("b" * 40)}
        self.assertTrue(pick.eligible(pr(), GREEN, [other], REPO))


if __name__ == "__main__":
    unittest.main()
