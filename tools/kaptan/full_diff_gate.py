"""Apply the trusted coding gate to the entire proposed branch and worktree."""
import argparse
import importlib.util
import os
from pathlib import Path
import re
import stat
import subprocess
import sys


def git(*args):
    return subprocess.run(['git', *args], check=True, stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE).stdout


def path_ok(path):
    return bool(re.fullmatch(r'[A-Za-z0-9_.@+/-]+', path)) and all(
        part not in ('', '.', '..') for part in path.split('/'))


def diff_entries(base, *flags):
    raw = git('diff', '--name-status', '-z', '--no-renames', *flags, base, '--')
    parts = raw.split(b'\0')
    if parts[-1] != b'' or (len(parts) - 1) % 2:
        raise ValueError('Invalid git diff output')
    result = []
    for i in range(0, len(parts) - 1, 2):
        status = parts[i].decode('ascii')
        path = parts[i + 1].decode('utf-8')
        if status not in {'A', 'M', 'D', 'T'} or not path_ok(path):
            raise ValueError('Unsafe or unsupported changed path')
        result.append((path, status == 'A'))
    return result


def changed_paths(base):
    # Include staged and unstaged changes separately: staged content can differ
    # from the worktree even when the latter is identical to the merge base.
    entries = diff_entries(base) + diff_entries(base, '--cached')
    raw = git('ls-files', '--others', '--exclude-standard', '-z')
    if raw and not raw.endswith(b'\0'):
        raise ValueError('Invalid untracked files output')
    for value in raw.split(b'\0'):
        if value:
            path = value.decode('utf-8')
            if not path_ok(path):
                raise ValueError('Unsafe untracked path')
            entries.append((path, True))
    # A path is new only when it did not exist in the base. In particular an
    # add in one comparison must not override a modification in the other.
    merged = {}
    for path, new in entries:
        merged[path] = merged.get(path, True) and new
    return sorted(merged.items())


def reject_special_modes(paths):
    index = git('ls-files', '--stage', '-z')
    modes = {}
    for record in index.split(b'\0'):
        if not record:
            continue
        metadata, name = record.split(b'\t', 1)
        mode, _, stage = metadata.decode('ascii').split(' ')
        path = name.decode('utf-8')
        if stage != '0':
            raise ValueError('Unmerged index entries')
        modes[path] = mode
    for path, _ in paths:
        if modes.get(path) in {'120000', '160000'}:
            raise ValueError('Symlink or submodule in changed paths')
        # Check ancestors too, preventing traversal through a worktree symlink.
        current = Path('.')
        for part in path.split('/'):
            current /= part
            try:
                mode = current.lstat().st_mode
            except FileNotFoundError:
                break
            if stat.S_ISLNK(mode):
                raise ValueError('Symlink in changed path')


def run(body_file, trusted, default_branch, class_c=False, deps=False):
    trusted = Path(trusted).resolve(strict=True)
    gate_path = trusted / 'deepseek-gate.py'
    protected = trusted / 'korumali-yollar.txt'
    if not gate_path.is_file() or not protected.is_file():
        raise ValueError('Trusted gate or protected list is missing')
    if not re.fullmatch(r'[A-Za-z0-9._/-]+', default_branch) or '..' in default_branch or default_branch.startswith('-'):
        raise ValueError('Invalid default branch')
    body = Path(body_file).read_text(encoding='utf-8')
    os.environ['DS_PROTECTED_LIST'] = str(protected)
    spec = importlib.util.spec_from_file_location('trusted_deepseek_gate', gate_path)
    if spec is None or spec.loader is None:
        raise ValueError('Trusted gate cannot be loaded')
    gate = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(gate)
    gate.REPO_ROOT = os.getcwd()
    gate.PROTECTED_LIST = str(protected)
    patterns = gate.load_protected()
    targets = gate.parse_targets(body)
    for target in targets:
        cursor = Path.cwd()
        for part in Path(target).parts:
            cursor = cursor / part
            if cursor.is_symlink():
                return 1, [], ['A target or its parent is a symlink.']
    problems = gate.validate_targets(targets, patterns, class_c, deps)
    problems += gate.missing_parents(targets)
    if problems:
        return 1, [], problems
    base = git('merge-base', 'refs/remotes/origin/' + default_branch, 'HEAD').decode('ascii').strip()
    if not re.fullmatch(r'[0-9a-f]{40,64}', base):
        raise ValueError('Invalid merge base')
    paths = changed_paths(base)
    if any(path.startswith('tools/kaptan/') for path, _ in paths):
        return 1, [], ['The coding worker cannot change its own control files.']
    reject_special_modes(paths)
    gate.changed_files = lambda: paths
    allowed, reasons = gate.check(targets, patterns, class_c, deps)
    if reasons:
        return 1, [], reasons
    if not allowed:
        return 3, [], ['No changes.']
    return 0, allowed, []


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('body_file')
    parser.add_argument('--trusted', default=os.environ.get('TRUSTED'))
    parser.add_argument('--default-branch', default=os.environ.get('DEFAULT_BRANCH'))
    parser.add_argument('--class-c', action='store_true')
    parser.add_argument('--deps', action='store_true')
    args = parser.parse_args()
    try:
        if not args.trusted or not args.default_branch:
            raise ValueError('Trusted directory or default branch missing')
        status, allowed, reasons = run(args.body_file, args.trusted, args.default_branch, args.class_c, args.deps)
    except (OSError, ValueError, UnicodeError, subprocess.CalledProcessError, AttributeError, TypeError, ImportError):
        print('Full diff could not be verified.', file=sys.stderr)
        return 1
    if allowed:
        print('\n'.join(allowed))
    if reasons:
        print('\n'.join(reasons), file=sys.stderr)
    return status


if __name__ == '__main__':
    sys.exit(main())
