#!/usr/bin/env python3
"""Check the README port table against the published ports in compose.yaml.

Run: python3 -I altyapi/compose/check_readme_ports.py
Exit code 0: the "Portlar" table in README.md lists every published host port.
Exit code 1: one or more published host ports are missing, or a file is missing.

PyYAML is not a dependency. The parser reads the YAML subset that compose.yaml uses:
a `ports:` block (or a flow-style list) with quoted short-syntax entries and
`${NAME:-default}` variables.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

COMPOSE_FILE = Path(__file__).resolve().with_name("compose.yaml")
README_FILE = Path(__file__).resolve().with_name("README.md")

VARIABLE = re.compile(r"\$\{[^}]*\}")
DIGITS = re.compile(r"\d+")


def split_entry(value: str) -> list[str]:
    """Split a port entry at colons. Ignore the colons of `${...}` variables."""
    parts: list[str] = []
    buffer: list[str] = []
    depth = 0
    for char in value:
        if char == "{":
            depth += 1
        elif char == "}":
            depth = max(depth - 1, 0)
        if char == ":" and depth == 0:
            parts.append("".join(buffer))
            buffer = []
            continue
        buffer.append(char)
    parts.append("".join(buffer))
    return parts


def resolve(value: str) -> str:
    """Replace each `${NAME:-default}` variable with its default value."""

    def replacement(match) -> str:
        body = match.group(0)[2:-1]
        for separator in (":-", "-"):
            if separator in body:
                return body.split(separator, 1)[1]
        return ""

    return VARIABLE.sub(replacement, value)


def published_port(entry: str) -> str:
    """Return the fixed host port of a short-syntax entry, or "" if there is none."""
    value = entry.strip().strip("\"'").strip()
    parts = split_entry(value)
    if len(parts) == 2:
        host = parts[0]
    elif len(parts) >= 3:
        host = parts[-2]
    else:
        return ""
    host = resolve(host).strip()
    if not host.isdigit():
        return ""
    return host


def read_flow_ports(value: str) -> list[str]:
    """Read a flow-style `ports: [...]` value."""
    text = value.strip()
    if not (text.startswith("[") and text.endswith("]")):
        return []
    ports: list[str] = []
    for item in text[1:-1].split(","):
        host = published_port(item)
        if host:
            ports.append(host)
    return ports


def published_ports(text: str) -> dict[str, list[str]]:
    """Return the published host ports of each service."""
    services: dict[str, list[str]] = {}
    section = ""
    service = ""
    in_ports = False

    for raw in text.splitlines():
        line = raw.rstrip()
        content = line.strip()
        if not content or content.startswith("#"):
            continue
        indent = len(line) - len(line.lstrip(" "))

        if indent == 0:
            section = content.rstrip(":").strip()
            service = ""
            in_ports = False
            continue

        if section != "services":
            continue

        if indent == 2 and content.endswith(":"):
            service = content[:-1].strip()
            services.setdefault(service, [])
            in_ports = False
            continue

        if indent == 4:
            in_ports = False
            if content == "ports:":
                in_ports = True
            elif content.startswith("ports:") and service:
                services[service].extend(read_flow_ports(content[len("ports:") :]))
            continue

        if in_ports and service and content.startswith("-"):
            host = published_port(content[1:])
            if host:
                services[service].append(host)

    return services


def readme_ports(text: str) -> dict[str, list[str]]:
    """Return the port numbers of each row in the README "Portlar" table."""
    rows: dict[str, list[str]] = {}
    in_table = False
    port_column = None

    for line in text.splitlines():
        content = line.strip()

        if content.startswith("## "):
            in_table = content.lower().startswith("## portlar")
            port_column = None
            continue

        if not in_table or not content.startswith("|"):
            continue

        cells = [cell.strip() for cell in content.strip("|").split("|")]
        if port_column is None:
            lowered = [cell.lower() for cell in cells]
            if "port" in lowered:
                port_column = lowered.index("port")
            continue

        if all(set(cell) <= set("-: ") for cell in cells):
            continue

        service = cells[0]
        cell = cells[port_column] if port_column < len(cells) else ""
        rows[service] = DIGITS.findall(cell)

    return rows


def main() -> int:
    try:
        compose = COMPOSE_FILE.read_text(encoding="utf-8")
        readme = README_FILE.read_text(encoding="utf-8")
    except OSError as error:
        print(f"Cannot read a file: {error}", file=sys.stderr)
        return 1

    published = published_ports(compose)
    documented_rows = readme_ports(readme)
    documented = {port for ports in documented_rows.values() for port in ports}

    missing = [
        f"{service}: {port}"
        for service, ports in sorted(published.items())
        for port in ports
        if port not in documented
    ]

    total = sum(len(ports) for ports in published.values())

    if not published:
        print(f"No published host port found in {COMPOSE_FILE}.", file=sys.stderr)
        return 1

    if missing:
        print(
            f"{len(missing)} published host port(s) are absent from {README_FILE}:",
            file=sys.stderr,
        )
        for item in missing:
            print(f"  {item}", file=sys.stderr)
        print("Add each port to the \"Portlar\" table.", file=sys.stderr)
        return 1

    print(f"OK: the README port table lists all {total} published host ports.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
