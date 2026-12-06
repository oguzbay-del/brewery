#!/usr/bin/env python3
"""Reject a pull request that adds a package dependency.

The guard compares the pull request head with the merge base of the current base
branch and the head. It does not use the base SHA of the event payload and it does
not compare with the synthetic merge commit of actions/checkout. Thus a fresh
change on the base branch never looks like a new dependency of the pull request.

Usage: python3 -I .github/scripts/dependency-guard.py check --base-ref main
"""
import argparse
import json
import re
import subprocess
import sys
import tomllib
from pathlib import Path

DEPENDENCY_SECTIONS = (
    "dependencies",
    "dev-dependencies",
    "build-dependencies",
)
PACKAGE_SECTIONS = (
    "dependencies",
    "devDependencies",
    "peerDependencies",
    "optionalDependencies",
)
# Read from the merge base, never from the pull request head. A pull request
# cannot approve its own dependency by editing this file.
ALLOWLIST = ".github/dependency-allowlist.json"

# Approval comment (owner decision 2026-12-04, issue #744; same model as /c-onay in
# ADR-0017). First line: "/dep-onay <40-character head SHA>". Next lines: one
# "- <manifest>: <name>" entry for each new dependency. Example:
#   /dep-onay 0123456789abcdef0123456789abcdef01234567
#   - web/package.json: react-aria-components
APPROVAL_HEAD = re.compile(r"^/dep-onay[ \t]+([0-9a-f]{40})[ \t]*$")
APPROVAL_ENTRY = re.compile(r"^-[ \t]+(\S+):[ \t]+(\S+)[ \t]*$")
TRUSTED_ASSOCIATIONS = ("OWNER", "MEMBER", "COLLABORATOR")


def package_specs(source):
    """Map each package dependency name to its version spec as written."""
    data = json.loads(source) if source.strip() else {}
    specs = {}
    for section in PACKAGE_SECTIONS:
        table = data.get(section, {})
        if isinstance(table, dict):
            specs.update(table)
    return specs


def cargo_specs(source):
    """Map each crate dependency name to its spec as written (string or table)."""
    data = tomllib.loads(source) if source.strip() else {}
    specs = {}

    def add_sections(table):
        if not isinstance(table, dict):
            return
        for section in DEPENDENCY_SECTIONS:
            values = table.get(section, {})
            if isinstance(values, dict):
                specs.update(values)

    add_sections(data)
    add_sections(data.get("workspace", {}))
    targets = data.get("target", {})
    if isinstance(targets, dict):
        for target in targets.values():
            add_sections(target)
    return specs


def package_dependencies(source):
    return set(package_specs(source))


def cargo_dependencies(source):
    return set(cargo_specs(source))


def allowed_by(entries, path, name, spec):
    """True only for an exact match: same manifest, same name, same spec."""
    return any(
        isinstance(entry, dict)
        and entry.get("manifest") == path
        and entry.get("name") == name
        and entry.get("spec") == spec
        for entry in entries
    )


def parse_approval(body):
    """Return (head_sha, set of (manifest, name)) or None for a malformed comment."""
    lines = (body or "").replace("\r\n", "\n").strip().split("\n")
    match = APPROVAL_HEAD.match(lines[0]) if lines else None
    if not match:
        return None
    entries = set()
    for line in lines[1:]:
        if not line.strip():
            continue
        entry = APPROVAL_ENTRY.match(line)
        if not entry:
            return None  # fail closed on any unknown line
        entries.add((entry.group(1), entry.group(2)))
    return match.group(1), entries


def approved_by_comment(comments, head_sha, needed):
    """True only when a trusted, unedited comment names this exact head and exact list.

    Rejects: bots, authors without write access, edited comments, another head SHA
    (stale approval), and a list that is larger or smaller than the new dependencies.
    """
    for comment in comments:
        user = comment.get("user") or {}
        login = user.get("login") or ""
        if user.get("type") == "Bot" or login.endswith("[bot]"):
            continue
        if comment.get("author_association") not in TRUSTED_ASSOCIATIONS:
            continue
        if comment.get("created_at") != comment.get("updated_at"):
            continue
        parsed = parse_approval(comment.get("body"))
        if parsed and parsed[0] == head_sha and parsed[1] == needed:
            return True
    return False


def assert_added(parser, base, head, expected):
    actual = parser(head) - parser(base)
    if actual != expected:
        raise AssertionError(
            f"dependency fixture mismatch: expected {sorted(expected)}, got {sorted(actual)}"
        )


def run_fixtures():
    package_base = '{"dependencies":{"react":"^19"},"devDependencies":{"vitest":"^5"}}'
    package_version_bump = '{"dependencies":{"react":"^20"},"devDependencies":{"vitest":"^6"}}'
    package_added = '{"dependencies":{"react":"^19","new-ui-lib":"^1"},"devDependencies":{"vitest":"^5"}}'
    assert_added(package_dependencies, package_base, package_version_bump, set())
    assert_added(package_dependencies, package_base, package_added, {"new-ui-lib"})

    cargo_base = """
    [workspace.dependencies]
    serde = "1"
    [dependencies]
    axum = "0.8"
    [target.'cfg(unix)'.dependencies]
    nix = "0.29"
    """
    cargo_version_bump = """
    [workspace.dependencies]
    serde = "2"
    [dependencies]
    axum = "0.9"
    [target.'cfg(unix)'.dependencies]
    nix = "0.30"
    """
    cargo_added = cargo_base + '\n[build-dependencies]\nnew-build-tool = "0.1"\n'
    assert_added(cargo_dependencies, cargo_base, cargo_version_bump, set())
    assert_added(cargo_dependencies, cargo_base, cargo_added, {"new-build-tool"})
    print("Dependency guard fixtures passed.")


class Git:
    def __init__(self, repo):
        self.repo = repo

    def run(self, *args):
        return subprocess.run(
            ["git", *args],
            cwd=self.repo,
            check=True,
            capture_output=True,
            text=True,
        )

    def try_show(self, revision):
        result = subprocess.run(
            ["git", "show", revision],
            cwd=self.repo,
            check=False,
            capture_output=True,
            text=True,
        )
        return result.stdout if result.returncode == 0 else None


def check(repo, base_ref, comments_file=None):
    git = Git(repo)

    remote_base = f"refs/remotes/origin/{base_ref}"
    git.run("fetch", "--no-tags", "--quiet", "origin",
            f"+refs/heads/{base_ref}:{remote_base}")

    try:
        merge_base = git.run("merge-base", f"origin/{base_ref}", "HEAD").stdout.strip()
    except subprocess.CalledProcessError:
        merge_base = ""
    if not merge_base:
        print(f"::error title=Claude review required::No merge base with origin/{base_ref}. Claude review is required.")
        return 1
    print(f"Base ref: origin/{base_ref}. Merge base: {merge_base}. Head: {git.run('rev-parse', 'HEAD').stdout.strip()}.")

    changed = git.run(
        "diff", "--name-only", "--no-renames", f"{merge_base}...HEAD"
    ).stdout.splitlines()

    manifests = sorted(
        path
        for path in changed
        if path == "web/package.json" or Path(path).name == "Cargo.toml"
    )
    violations = []
    allowed = []
    allow_source = git.try_show(f"{merge_base}:{ALLOWLIST}")
    if allow_source is not None:
        try:
            allowed = json.loads(allow_source).get("allowed")
        except (json.JSONDecodeError, AttributeError) as error:
            print(f"::error title=Claude review required::{ALLOWLIST} could not be parsed: {error}")
            return 1
        if not isinstance(allowed, list):
            print(f"::error title=Claude review required::{ALLOWLIST} must hold an 'allowed' list.")
            return 1

    for path in manifests:
        head_source = git.try_show(f"HEAD:{path}")
        if head_source is None:
            continue
        base_source = git.try_show(f"{merge_base}:{path}") or ""
        specs = package_specs if path == "web/package.json" else cargo_specs
        try:
            head_specs = specs(head_source)
            added = sorted(set(head_specs) - set(specs(base_source)))
        except (json.JSONDecodeError, tomllib.TOMLDecodeError) as error:
            print(f"::error title=Claude review required::{path} could not be parsed: {error}")
            return 1
        unlisted = [
            name for name in added
            if not allowed_by(allowed, path, name, head_specs[name])
        ]
        for name in added:
            if name not in unlisted:
                print(f"Allowed dependency: {path}: {name} {head_specs[name]!r} (allow-list).")
        if unlisted:
            violations.append((path, unlisted))

    if violations and comments_file:
        head_sha = git.run("rev-parse", "HEAD").stdout.strip()
        try:
            with open(comments_file, encoding="utf-8") as handle:
                comments = json.load(handle)
            if not isinstance(comments, list):
                raise ValueError("comments file must hold a JSON list")
        except (OSError, ValueError) as error:
            print(f"::error title=Claude review required::Approval comments could not be read: {error}")
            return 1
        needed = {(path, name) for path, names in violations for name in names}
        if approved_by_comment(comments, head_sha, needed):
            print(f"Approved by review comment for head {head_sha}: "
                  + ", ".join(f"{p}: {n}" for p, n in sorted(needed)))
            violations = []

    if violations:
        details = "; ".join(f"{path}: {', '.join(names)}" for path, names in violations)
        print(f"::error title=Claude review required::Claude review required. New dependencies: {details}")
        return 1

    if manifests:
        print("No new dependencies added.")
    else:
        print("No dependency manifests changed.")
    return 0


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("check",))
    parser.add_argument("--base-ref", default="main")
    parser.add_argument("--repo", default=".")
    parser.add_argument("--comments-file", default=None,
                        help="JSON list of pull request comments (GitHub REST format)")
    args = parser.parse_args(argv)

    run_fixtures()
    return check(args.repo, args.base_ref, args.comments_file)


if __name__ == "__main__":
    sys.exit(main())
