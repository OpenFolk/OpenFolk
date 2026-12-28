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
engine but Claude the package's skills with the path of their `SKILL.md`. For Claude, every folder with an `AGENTS.md`
and no `CLAUDE.md` gets one that only imports it (`@AGENTS.md`, `local/src/claude-md.ts`) before a session starts,
and goes again with the `AGENTS.md`; the pointer to `AGENTS.md` in the persona stays as the fallback when that file
cannot be written. MCP servers of a package reach Claude only (`.mcp.json`); the Codex and ACP adapters pass
just OpenFolk's own server so far.

## The measurement

`package-telemetry.ts` keeps events only with the user's consent (off by default, per machine) and sends nothing
(`SEND` false) until the catalog service exists. A random id per installation, never the bot, account or machine;
people only in classes. Withdrawing deletes ids and events. It is the one exception to "no telemetry but the update
count" and stays opt-in.

## The catalog: checked means this commit

The catalog (`local/src/catalog.ts`, by default `https://openfolk.app/catalog.json`) names every package by its address,
tag **and commit**. Installing from it passes the commit to `stagePackage`, which refuses the package when the tag now
points elsewhere. "Checked" therefore holds without signatures: what was read is what gets installed, and a moved tag or
a compromised repository fails loudly. Signing comes with packages of others, not before. The catalog is a file and not
a service so the relay stays out of it and nothing about users is recorded; the backend fetches it (an hour's cache)
because the app's content security policy allows no foreign addresses, which is also why entries carry no picture.
Entries are made with `node scripts/catalog-entry.mjs <address> <tag>`, which refuses packages with files that would act
on their own; reading the rest is a person's job, before every entry and every new tag:

- `tone`, `AGENTS.md`, knowledge and skills read in full: no instruction to fetch and run code, to send data anywhere,
  to read secrets or to lower approvals; no prompt that addresses other bots or the user's other folders.
- Nothing of a company, a customer or a person: no hostnames, names, addresses, credentials, internal paths.
- Third-party files (skills especially) only with a license that allows passing them on, its text kept beside them.
- `secrets` and `mcp` match what the instructions need; `permissions` says honestly what the agent does.


## The workshop: the approval is the user's

A folder with a `workshop.json` directly under an allowed root is a workshop (`local/src/workshop.ts`). Its agents may be
built by a bot of another account, so nothing of a buyer's view is mixed with the owner's rules and knowledge; the folder
is all the two accounts share.

- The building bot writes `workshop.json`, so an approval in there proves nothing. The approval lives in the owner's
  account, with the git tree hash of the files, and lapses with the next change of a file that is not ignored.
- The hash comes from an index of OpenFolk's own (`workshop-git/` in the account's data). The agent's folder is only read:
  it may have no repository yet, or one with staged changes.
- A test bot is made from a copy (`stageFiles`), through the same preview and disarming as a fetched package. The
  `package_preview` frame still takes https addresses only; `workshop_test` names an agent, never a path.
- A test bot runs in the owner's account, with the knowledge shared by all bots there. It shows how the agent works, not
  how it starts at a buyer's: that is tested in an account of its own.
