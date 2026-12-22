#!/usr/bin/env -S python3 -I
"""Git executable for the Aider coding step (set as GIT_PYTHON_GIT_EXECUTABLE).

The coding step makes .git read-only before Aider starts. When the model writes a
file that is not in the chat, Aider creates the file (0 bytes) and then runs
"git add <file>". That command cannot write .git/index, so GitPython raises an
error. Aider catches the error and stops before it writes any edit of the reply.
The result is a 0-byte file and no other change (deepseek-gate: "File is empty").

This program runs every git command unchanged, except "git add": it does not run
it and exits with 0. The .git directory stays read-only and the new file stays
untracked. The gate after Aider reads "git status" and checks each new file
against Hedef Dosyalar, so the scope check does not change.
"""
import os
import shutil
import sys

# Global git options that take the next argument as their value.
OPTIONS_WITH_VALUE = {
    "-c", "-C", "--git-dir", "--work-tree", "--namespace", "--super-prefix",
    "--config-env", "--exec-path",
}
SKIPPED = {"add"}


def subcommand(args):
    """Return the git subcommand in args, or None if there is no subcommand."""
    i = 0
    while i < len(args):
        arg = args[i]
        if arg in OPTIONS_WITH_VALUE:
            i += 2
            continue
        if arg.startswith("-"):
            i += 1
            continue
        return arg
    return None


def real_git():
    """Return the path of the real git program. Never return this program."""
    me = os.path.realpath(__file__)
    candidate = os.environ.get("KAPTAN_REAL_GIT") or shutil.which("git")
    if not candidate or os.path.realpath(candidate) == me:
        return None
    return candidate


def main(argv, execv=os.execv):
    args = argv[1:]
    if subcommand(args) in SKIPPED:
        print("aider-git: git add not run (.git is read-only); the file stays untracked.",
              file=sys.stderr)
        return 0
    git = real_git()
    if git is None:
        print("aider-git: real git not found.", file=sys.stderr)
        return 127
    execv(git, [git] + args)
    return 127  # execv does not return


if __name__ == "__main__":
    sys.exit(main(sys.argv))
