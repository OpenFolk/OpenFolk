#!/bin/sh
set -e
# A virtual display for the bots' browser and the sign-in to Claude (Dockerfile, BROWSER=1): a real browser window
# passes claude.ai's check where a headless one does not. hasDesktop() knows nobody sees it.
# /tmp survives a restart of the container: the lock and socket of the Xvfb before would make the new one quit at once
# (#118). DISPLAY only once Xvfb is up; without it the backend starts the browser headless.
if [ -z "$DISPLAY" ] && command -v Xvfb >/dev/null 2>&1; then
    rm -f /tmp/.X99-lock /tmp/.X11-unix/X99
    Xvfb :99 -screen 0 1280x900x24 -nolisten tcp >/dev/null &
    xvfb=$!
    tries=0
    while [ ! -S /tmp/.X11-unix/X99 ] && kill -0 "$xvfb" 2>/dev/null && [ "$tries" -lt 50 ]; do
        sleep 0.1
        tries=$((tries + 1))
    done
    if [ -S /tmp/.X11-unix/X99 ] && kill -0 "$xvfb" 2>/dev/null; then
        export DISPLAY=:99 OPENFOLK_VIRTUAL_DISPLAY=1
    else
        echo "Xvfb did not start; the bots' browser runs headless" >&2
    fi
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
