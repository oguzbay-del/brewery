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


def package_dependencies(source):
    data = json.loads(source) if source.strip() else {}
    names = set()
    for section in PACKAGE_SECTIONS:
        table = data.get(section, {})
        if isinstance(table, dict):
            names.update(table)
    return names


def cargo_dependencies(source):
    data = tomllib.loads(source) if source.strip() else {}
    names = set()

    def add_sections(table):
        if not isinstance(table, dict):
            return
        for section in DEPENDENCY_SECTIONS:
            values = table.get(section, {})
            if isinstance(values, dict):
                names.update(values)

    add_sections(data)
    add_sections(data.get("workspace", {}))
    targets = data.get("target", {})
    if isinstance(targets, dict):
        for target in targets.values():
            add_sections(target)
    return names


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


def check(repo, base_ref, head_ref="HEAD", approved_head=None):
    git = Git(repo)

    remote_base = f"refs/remotes/origin/{base_ref}"
    git.run("fetch", "--no-tags", "--quiet", "origin",
            f"+refs/heads/{base_ref}:{remote_base}")

    head_sha = git.run("rev-parse", "--verify", "--end-of-options", f"{head_ref}^{{commit}}").stdout.strip()
    if not re.fullmatch(r"[0-9a-f]{40}", head_sha):
        return 1
    try:
        merge_base = git.run("merge-base", f"origin/{base_ref}", head_sha).stdout.strip()
    except subprocess.CalledProcessError:
        merge_base = ""
    if not merge_base:
        print(f"::error title=Claude review required::No merge base with origin/{base_ref}. Claude review is required.")
        return 1
    print(f"Base ref: origin/{base_ref}. Merge base: {merge_base}. Head: {head_sha}.")

    changed = git.run(
        "diff", "--name-only", "-z", "--no-renames", f"{merge_base}...{head_sha}"
    ).stdout.split("\0")

    manifests = sorted(
        path
        for path in changed
        if path == "web/package.json" or Path(path).name == "Cargo.toml"
    )
    violations = []

    for path in manifests:
        head_source = git.try_show(f"{head_sha}:{path}")
        if head_source is None:
            continue
        base_source = git.try_show(f"{merge_base}:{path}") or ""
        parser = package_dependencies if path == "web/package.json" else cargo_dependencies
        try:
            added = sorted(parser(head_source) - parser(base_source))
        except (json.JSONDecodeError, tomllib.TOMLDecodeError) as error:
            print(f"::error title=Claude review required::{path} could not be parsed: {error}")
            return 1
        if added:
            violations.append((path, added))

    if violations and approved_head == head_sha:
        print("New dependencies have an independent exact-head owner review.")
        return 0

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
    parser.add_argument("--head-sha", default="HEAD")
    parser.add_argument("--approved-head", default=None, help="Exact head verified by trusted owner-review workflow.")
    args = parser.parse_args(argv)

    run_fixtures()
    return check(args.repo, args.base_ref, args.head_sha, args.approved_head)


if __name__ == "__main__":
    sys.exit(main())
