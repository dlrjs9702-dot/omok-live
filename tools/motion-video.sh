#!/usr/bin/env bash
# 501 A: motion videos for review (tests/e2e/motion-video.spec.js) -- run from the repo: bash tools/motion-video.sh [MOTIONS] [QUERY]
#   MOTIONS: clips to hold, comma-separated (default the ten + stand); QUERY: added to the page address, e.g. body=211
#   SCALE (0.25), GAME_S (4), OUT (../work/motion-video) from the environment; one webm a motion, PC (chromium) only
set -e
MOTION_VIDEO=1 MOTIONS="${1:-$MOTIONS}" QUERY="${2:-$QUERY}" npx playwright test tests/e2e/motion-video.spec.js --project=chromium --retries=0 --workers=1 --reporter=list
