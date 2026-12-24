"""Her test betiğini ayrı süreçte çalıştırır ve tek bir JUnit XML yazar.

Kullanım: python3 -I run_python_tests.py <junit.xml> <betik>...
formuller/ altındaki betikler, GitHub iş akışındaki gibi formuller/ içinden çalışır.
"""

import os
import subprocess
import sys
import time
import xml.etree.ElementTree as ET


def main(report: str, files: list[str]) -> int:
    suite = ET.Element("testsuite", name="python tests", tests=str(len(files)))
    failures = 0
    for path in files:
        cwd, target = None, path
        if path.startswith("formuller/"):
            cwd, target = "formuller", path.removeprefix("formuller/")
        start = time.monotonic()
        result = subprocess.run(
            [sys.executable, "-I", target],
            cwd=cwd,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            errors="replace",
        )
        case = ET.SubElement(
            suite,
            "testcase",
            classname=path,
            name=path,
            file=path,
            time=f"{time.monotonic() - start:.3f}",
        )
        print(f"{'ok' if result.returncode == 0 else 'FAIL'} {path}", flush=True)
        if result.returncode != 0:
            failures += 1
            print(result.stdout, flush=True)
            tail = "".join(c for c in result.stdout[-4000:] if c in "\t\n" or c >= " ")
            ET.SubElement(case, "failure", message=f"exit {result.returncode}").text = tail
    suite.set("failures", str(failures))
    os.makedirs(os.path.dirname(report) or ".", exist_ok=True)
    ET.ElementTree(suite).write(report, encoding="utf-8", xml_declaration=True)
    return 1 if failures or not files else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1], sys.argv[2:]))
