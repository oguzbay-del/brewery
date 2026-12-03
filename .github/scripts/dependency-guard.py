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


def check(repo, base_ref):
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
    args = parser.parse_args(argv)

    run_fixtures()
    return check(args.repo, args.base_ref)


if __name__ == "__main__":
    sys.exit(main())
