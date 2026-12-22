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
# JOIN_LINK, the link from "Add machine" (or a setup link): redeemed on the first start into a .env in the data
# volume (join.mjs --from-env notes it there, so a restart leaves it). What it wrote wins over the compose file's
# RELAY_URL and MACHINE_NAME: the backend's dotenv never overrides the environment, so it is exported here.
if [ -n "$JOIN_LINK" ]; then
    export OPENFOLK_ENV_FILE="${OPENFOLK_ENV_FILE:-${DATA_DIR:-/data}/join.env}"
fi
join_link() {
    [ -n "$JOIN_LINK" ] || return 0
    if ! $1 node /app/local/tools/join.mjs --from-env; then
        echo "JOIN_LINK could not be redeemed (above); the backend does not start without it. Create a new link in the app (Setup, Machines, \"Add machine\") or remove JOIN_LINK." >&2
        exit 1
    fi
    [ -f "$OPENFOLK_ENV_FILE" ] || return 0
    while IFS='=' read -r key value; do
        case "$key" in
            RELAY_URL|AGENT_TOKEN|MACHINE_NAME|E2E_KEY) export "$key=$value" ;;
        esac
    done < "$OPENFOLK_ENV_FILE"
}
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
    join_link "gosu node"
    exec gosu node "$@"
fi
join_link ""
exec "$@"
