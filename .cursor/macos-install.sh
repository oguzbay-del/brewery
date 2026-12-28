#!/usr/bin/env bash
# Refreshes generated iOS project state after checkout. Safe to run twice.
set -euo pipefail

[ ! -d '/agent/repos/brewery' ] || cd '/agent/repos/brewery' || exit $?

python3 -I ios/scripts/validate.py
python3 -I ios/scripts/gen_colors.py --check
(
  cd ios
  xcodegen generate
)
