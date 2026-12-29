#!/usr/bin/env bash
# Starts Docker on each agent boot. Safe to run twice.
set -euo pipefail

if ! command -v docker >/dev/null; then
  echo "docker is not installed" >&2
  exit 1
fi

if ! sudo docker info >/dev/null 2>&1; then
  sudo service docker start
fi

for _ in $(seq 1 30); do
  if sudo docker info >/dev/null 2>&1; then
    exit 0
  fi
  sleep 1
done

echo "Docker did not become ready" >&2
sudo docker info >&2 || true
exit 1
