#!/usr/bin/env bash
# Refreshes repository dependencies after checkout. Safe to run twice.
set -euo pipefail

[ ! -d '/agent/repos/brewery' ] || cd '/agent/repos/brewery' || exit $?

if [ ! -f sunucu/rust-toolchain.toml ] || [ ! -f web/package-lock.json ]; then
  echo "linux-install.sh must run from the brewery repository root" >&2
  exit 1
fi

(
  cd sunucu
  cargo fetch
)

(
  cd web
  npm ci
)
