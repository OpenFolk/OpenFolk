#!/bin/sh
# Claude's sign-in from a terminal of the container (Coolify's terminal, docker compose exec), see
# local/src/claude-login-cli.ts. Such a terminal starts as root; the sign-ins live in the home of "node".
set -e
if [ "$(id -u)" = "0" ]; then
    exec gosu node env HOME=/home/node "$0" "$@"
fi
cd /app
exec node local/src/claude-login-cli.ts "$@"
