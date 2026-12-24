#!/bin/sh
# Runs a script that needs a browser without Node or Chrome on the host – in the Playwright image,
# after bundling the browser code:
#
#   scripts/browser.sh scripts/scene3d.ts snapshot [pose …]
#   scripts/browser.sh --test test/browser-models.test.ts     (SHOTS=… is passed on)
#   scripts/browser.sh scripts/shoot.ts …                     (= scripts/shoot.sh …)
#
# node_modules live in a docker volume named after the package-lock.json hash: every checkout and
# worktree with the same lock shares it, so only the very first run installs. Only the browser
# code is bundled (scripts/build-web.ts --dev, a few seconds) – the server runs from its .ts files.
set -eu
cd "$(dirname "$0")/.."

PW=$(sed -n 's/.*"playwright-core": *"\([0-9.]*\)".*/\1/p' package.json | head -n 1)
[ -n "$PW" ] || { echo "playwright-core missing in package.json devDependencies" >&2; exit 2; }
IMAGE="mcr.microsoft.com/playwright:v$PW-noble"
VOLUME="pp-nm-$(sha256sum package-lock.json | cut -c1-12)"
OWNER="$(id -u):$(id -g)"

# --network host: --url can point at a dev server on this machine (localhost:8080)
exec docker run --rm --init --network host \
  -v "$PWD":/app -v "$VOLUME":/app/node_modules -w /app \
  -e NODE_OPTIONS=--experimental-strip-types -e OWNER="$OWNER" -e SHOTS="${SHOTS:-}" \
  "$IMAGE" sh -c '
    set -e
    if [ ! -f node_modules/.installed ]; then
      echo "installing node_modules into a fresh volume (once per package-lock.json) …" >&2
      flock node_modules/.lock sh -c "[ -f node_modules/.installed ] || { npm ci --no-audit --no-fund --loglevel=error >&2 && touch node_modules/.installed; }"
    fi
    node scripts/build-web.ts --dev
    CHROMIUM_PATH=$(find /ms-playwright -path "*chrome-linux*/chrome" -type f | head -n 1)
    export CHROMIUM_PATH
    rc=0
    node "$@" || rc=$?
    chown -R "$OWNER" shots dist 2>/dev/null || true
    exit $rc
  ' sh "$@"
