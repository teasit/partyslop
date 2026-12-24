#!/bin/sh
# Screenshots of TV screens (scripts/shoot.ts) without Node or Chrome on the host – runs in the
# Playwright image (scripts/browser.sh). Arguments go to shoot.ts, e.g.
#   scripts/shoot.sh poker --players 3,8 --size 16:9,4:3
exec "$(dirname "$0")/browser.sh" scripts/shoot.ts "$@"
