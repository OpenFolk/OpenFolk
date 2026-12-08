#!/bin/sh
set -e
# A virtual display for the bots' browser and the sign-in to Claude (Dockerfile, BROWSER=1): a real browser window
# passes claude.ai's check where a headless one does not. hasDesktop() knows nobody sees it.
if [ -z "$DISPLAY" ] && command -v Xvfb >/dev/null 2>&1; then
    Xvfb :99 -screen 0 1280x900x24 -nolisten tcp >/dev/null 2>&1 &
    export DISPLAY=:99 OPENFOLK_VIRTUAL_DISPLAY=1
fi
# Bind mounts and volumes created as root belong to root; hand them to "node" first, then drop root. Not
# recursive: everything inside is written by node itself, and the home folder grows large with the engines.
if [ "$(id -u)" = "0" ]; then
    IFS=';'
    for dir in "${DATA_DIR:-/data}" ${ALLOWED_ROOTS:-/work} /home/node; do
        [ -n "$dir" ] || continue
        mkdir -p "$dir"
        chown node:node "$dir"
    done
    unset IFS
    exec gosu node "$@"
fi
exec "$@"
