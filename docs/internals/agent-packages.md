# Agent packages

A bot as a git repository (`openfolk-agent.json`, `AGENTS.md`, `.claude/skills/`, `knowledge/`), installed with
`package_preview` / `package_install`, written with `package_export`, updated with `package_update`. The format is
specified and validated in its own repository (`agent-package`, Apache-2.0); `local/src/agent-package.ts` is the same
file as its `src/manifest.ts`, so a schema change goes there first.

## Nothing of a package runs while it is installed

A bot runs with the user's rights, and the approval levels are questions, not a sandbox. So the installer treats
every package as code from elsewhere until the user has seen it:

- **Fetching** (`package-source.ts`) clones into a staging folder of the account with `--template=` and
  `GIT_TEMPLATE_DIR` empty (the user's own git templates may carry hooks that run on checkout), `core.hooksPath` on an
  empty folder, no submodules, `GIT_LFS_SKIP_SMUDGE`. The frame takes https addresses only: a local path, `file://` or
  `ext::` would let a link run a command.
- **Files that would act on their own** (`ACTIVE_CONFIG`: Claude's settings with hooks and permissions, `.mcp.json`, the
  other engines' configuration, editor tasks) are renamed to `*.package-disabled` and marked `skip-worktree`, so git
  shows the folder clean. `.git/info/exclude` leaves out the disabled files and the `.mcp.json` and
  `.claude/settings.json` that OpenFolk writes itself for the confirmed MCP servers; otherwise every later update would
  stop at "the folder has changes of its own".
- **No install scripts.** npm hooks are listed in the preview, never run; the setup chat installs what is needed with
  the bot's normal approvals.

## A package bot is not pulled automatically

`pullBotRepos` fast-forwards every bot's folder to its upstream. For a package bot that would skip the update review
and could check out a changed `.claude/settings.json` again. Package bots are left out; they move to a new version only
through `package-update.ts`, which refuses a version that changes a file of `ACTIVE_CONFIG` (install it anew to see
it), a folder with changes of its own and one with commits the tag does not contain.

## Engines

Claude Code reads `.claude/skills/` itself but not `AGENTS.md`; Codex reads `AGENTS.md` but skills only from
`.agents/skills/` (checked in the Codex 0.172 binary). Instead of a second copy of the skills, `persona` gives every
engine but Claude the package's skills with the path of their `SKILL.md`, and Claude a pointer to `AGENTS.md` when the
package has no `CLAUDE.md`. MCP servers of a package reach Claude only (`.mcp.json`); the Codex and ACP adapters pass
just OpenFolk's own server so far.

## The measurement

`package-telemetry.ts` keeps events only with the user's consent (off by default, per machine) and sends nothing
(`SEND` false) until the catalog service exists. A random id per installation, never the bot, account or machine;
people only in classes. Withdrawing deletes ids and events. It is the one exception to "no telemetry but the update
count" and stays opt-in.
