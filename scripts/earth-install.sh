#!/usr/bin/env bash
# Project Earth (Vercel) install step -- see EARTH.md. Venus/Lovable never runs this.
#
# bun.lock records every package's download URL on Lovable's private npm mirror,
# which builds outside Lovable can't rely on. The mirror serves the same tarballs
# as the public registry, so point the URLs there (on the build machine only; the
# committed lockfile is untouched) and install frozen: exact same versions, and
# every package is still checked against the lockfile's sha512.
set -euo pipefail

sed -i -E 's#https://europe-west[0-9]+-npm\.pkg\.dev/lovable-core-prod/sandbox-npm-cache/#https://registry.npmjs.org/#g' bun.lock
bun install --frozen-lockfile
