---
name: coolify-app-from-git
description: Put an app from a GitHub or Forgejo repository online on a Coolify through OpenFolk's hosting gate: project, application, domain, deploy, wait for it. Use when the user says "put <repo> online" and a Coolify target exists (else hetzner-server-coolify first).
---

# App from a git repository on Coolify

The Coolify target comes from `hosting_targets` (variable `OPENFOLK_HOSTING_<LABEL>_URL`); the script finds it by
itself. A private repository needs a deploy key: ask the user with `ask_user` to add the key the script prints to the
repository (Settings > Deploy keys), or make the repository public.

## Steps

1. Decide the address: a domain of the user (A record with the skill `dns-record`) or, without one,
   `<app>.<ip with dashes>.sslip.io`, which `dns-record` prints as the fallback. Let's Encrypt works for both.
2. `node .claude/skills/coolify-app-from-git/app.mjs --repo https://github.com/x/y --name y --domain y.example.com [--branch main] [--port 3000] [--health /]`
   creates the project "openfolk" (once), the application (nixpacks, the port the app listens on), sets the domain and
   the health path, deploys and waits until the deployment is finished (2 to 10 minutes). Prints JSON with `url` and
   the application's `uuid`.
3. `node .claude/skills/health-check/check.mjs <url>` until it answers 200; then `send_result` with the link and the
   checks you ran (the commands above with their output).

## Notes

- The port is what the app listens on inside the container (Node apps mostly 3000, PHP images 80, static sites 80).
  Read the repository's README or Dockerfile before you guess.
- Never deploy the same application twice at once; wait for the deployment first.
- Deleting an application or its storage asks the user on a card; do not try to get around it.
