# Architecture

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../architecture-dark.svg">
  <img src="../architecture.svg" alt="The three ways to run OpenFolk: relay and backend on your PC, a relay of your own on a server with the backend on your PC, or both on a server." width="940">
</picture>

Everything that matters happens on the user's machines. A backend (`local/`) owns the agent sessions, the history,
the knowledge, the uploads, git and the approvals of the bots on that machine. The relay (`relay/`) connects
browsers and apps with the backends and is deliberately dumb: it stores no messages, keeps no model credentials
and, with end-to-end encryption (always on), sees only routing. Clients (web app, desktop apps, mobile apps) show what the
backends send and never substitute their own state for a backend's.

## Trust boundaries

Three parties, three secrets:

| Party | Holds | Must never see |
| --- | --- | --- |
| Backend | model credentials, `E2E_KEY`, `AGENT_TOKEN`, `USER_PASSWORD`, all data | nothing it does not own anyway |
| Relay | hashes of `USER_PASSWORD`, `AGENT_TOKEN`, the device keys and the other accounts' passwords | chat contents (with E2E), model credentials |
| Client | its device key, the end-to-end key | `AGENT_TOKEN`, other devices' keys |

The relay authenticates browsers (device key, pairing token or password) and backends (`AGENT_TOKEN` plus
machine name). Authentication of a socket and the account it belongs to (see Accounts) is all the relay decides;
what a frame may do is the backend's call, and the backend checks every frame before acting (`local/src/frames.ts`).

**Every secret is born on the backend** (`E2E_KEY`, `AGENT_TOKEN`, `USER_PASSWORD`, in `data/` on the first start,
`local/src/tokens.ts`) and travels in one direction only: the key to devices behind `#` of a pairing link, the two
tokens to the relay, the `.env` to further machines. Values set in the environment win, so people who manage their
own keep doing so. The tokens reach the relay one of three ways, all ending in the same hashes (`relay/src/owner.ts`):

- the relay runs inside the backend (no `RELAY_URL`, `relay/src/relay.ts` started on 127.0.0.1): handed over
  in memory;
- a relay started without tokens is unclaimed: it prints a setup code to its log only, never on a page, and the
  first backend that sends that code with its two tokens owns it (`npm run claim`, or `RELAY_SETUP_CODE` for a
  container started next to it). Claiming hands the relay nothing it would not hold anyway, so a lost race costs
  a restart of the relay, not a secret. The code is 50 bits and falls under the login throttle;
- the operator sets `USER_PASSWORD` and `AGENT_TOKEN` on the relay; these win over a claim.

The pairing link carries the end-to-end key and therefore goes to an interactive terminal or an encrypted frame,
never into a log file: a backend started as a service or container prints how to get one instead.

**End-to-end encryption** (`E2E_KEY` on all machines) wraps every frame between a client and a backend and the
sync between backends in AES-256-GCM, with the direction as authenticated data so a frame cannot be replayed the
other way. It is on by default: a backend without `E2E_KEY` generates a key on its first start
(`data/e2e-key`), because an opt-in left every first setup readable on the relay. The price is a second machine
started before it got the first one's key: it generates its own, and the two ignore each other's sync until the
user copies the key. The key reaches a device only through a pairing link, in the part behind `#` that browsers
never send to a server. Whoever controls the relay could still serve manipulated JavaScript to browsers; the mobile
apps are immune to that because they bring the web app along.

One case goes without: the demo accounts of the app stores' reviewers on a backend with `DEMO_BOT`. They sign in with a
name and password the relay's owner made up, have no key and cannot be asked for one. Handing them the key through the
relay would give away the whole backend's, the main account's included, so their frames are plain instead. The switch is
this machine's own `.env`, not the relay's `demo` flag alone: otherwise a relay could call any account a demo and read it.

A recording relay could also deliver a captured frame again (a `send`, a `git_commit`, a peer job). Every encrypted
frame therefore carries a `ReplayGuard` (`shared/protocol.ts`): sender id, counter, sending time. Receivers drop a
counter they have seen from that sender and anything more than ten minutes off, which also bounds how long they
must remember senders across a restart. Backends insist on the guard; the web app accepts frames without one so it
can still show an old backend's version notice. With a key, the web app also drops unencrypted backend frames, so
the relay cannot inject bots, history or approvals in plain text. Frames the relay makes itself are the exception
and are listed in `PLAIN_TYPES` (`webapp/js/connection.js`); a new `RelayFrame` that is missing there is dropped
silently as soon as a device has the key, and tests without a key do not notice.

**What a bot can reach** is decided on the backend, per tool call, by the bot's approval level (`local/src/policy.ts`).
Two things in Claude Code go around `canUseTool`: tools it counts as reading (including `ListMcpResourcesTool` and
`ReadMcpResourceTool`), and allow rules in the user's own settings, which the sessions load. Secrets are therefore
refused in a PreToolUse hook, and foreign MCP tools get a hook that answers `ask`, which sends them to
`canUseTool` after all (`session.ts`). The name of an MCP tool proves nothing about what it returns: `get_env_values`
reads secrets, `search_threads` reads mail. So in *risky* every foreign MCP tool asks until the user allows it for the
bot for good (`Bot.allowedTools`, by exact name, never for ACP calls, which are named after their title). The
connectors of the claude.ai account come with Claude Code's login even without any settings source; the machine
setting `claudeAiConnectors` keeps them out unless the user lets them in, because a bot that reads a prepared page
should not find the user's mail among its tools. With it on a bot still has only those of `Bot.connectors`, none by
default: the other known ones go to Claude Code as `deniedMcpServers`, and the hook refuses every call to one not on the
list, so a connector added to the account later stays out too (`claude-connectors.ts`; `allowedMcpServers` matches
connectors by address only and would drop the bot's other servers). This covers the bot's own session: a `claude` a bot
starts in its shell reads the login's connectors by itself.

**Push** is one place where contents leave this model, see [push.md](./push.md); the others are a routine's webhook
that passes its call on, see [webhooks.md](./webhooks.md), and the connector for voice assistants, see [remote-mcp.md](./remote-mcp.md).

## Pairing

A device signs in once and then uses a key of its own; the relay keeps only a hash. Three ways in:

- The password (`USER_PASSWORD`), optionally with TOTP.
- A pairing link `https://<relay>/#pair=<token>&e2e=<key>`: a one-time token the relay mints for a backend
  (`POST /pair` with `AGENT_TOKEN`, valid 15 minutes, redeemed once) plus the end-to-end key. The backend builds
  the link, not the relay, because only the backend has the key and the link must reach the asking browser
  encrypted. A signed-in device asks for the link in the devices block of the settings; the terminal tool `local/tools/e2e.mjs
  link` does the same. The mobile app accepts the whole link in its address field or scans its QR code. The browser
  and the desktop app scan it too: `scanQrCode` in `platform.js` reads the camera with getUserMedia and decodes with
  jsQR, which the relay serves under `/vendor/` and the page loads only on the first scan. This needs
  `camera=(self)` in the relay's Permissions-Policy and a secure context.
- A QR code on the new device's sign-in page (`webapp/js/qr-login.js`), for devices without a camera worth
  using. The page opens an unsigned connection with `pair_wait`, gets a request id and shows
  `<relay>/#approve=<id>&pk=<P-256 key>`. A signed-in device that opens it asks the relay who is waiting (name and
  address, so the user can tell a code someone else put in front of them), gets a pairing link from its backend and
  sends the part behind `#` sealed for `pk` (ECDH, HKDF, AES-GCM bound to the id). The relay forwards the box and
  cannot open it; the key is in the QR code only, so a relay cannot swap it for its own. The QR code is drawn in the
  browser for the same reason. Requests live 10 minutes in memory, like pairing tokens.

- The main account's first device with a code from the backend's log (`local/src/first-device.ts`), for a backend
  in a container where nobody has a terminal at hand. While the main account has no device, the relay adds `first` to
  `pair_wait`; the page sends its P-256 key with `pair_first`, the relay passes it to a backend (`first_device`), and
  the backend seals the pairing link with ECDH and the code, stretched with PBKDF2 (210,000 rounds), through HKDF bound
  to the request id. The code is typed on the device and never sent. It is not the relay's setup code, because the
  relay knows that one and could then open the box it asked for with a key of its own; with the backend's code, a
  relay that swaps the key gets a box it would have to brute-force against 80 bits of code and PBKDF2. Only backends
  in a container make a code (`OPENFOLK_CONTAINER=1`), a new one on every start, and one request runs at a time on the
  relay and on the backend, so nobody mints a flood of pairing tokens.

Pairing tokens live only in the relay's memory. A relay restart invalidates open links, which is acceptable for
something valid for 15 minutes and avoids another file to migrate. The invitation of a person into an account is the
exception: it lasts 7 days, because the person may have to install an app first, so the relay keeps its hash in
`invitations.json`, one per account, and a new one replaces the last.

**Moving from the embedded relay to one on a server** (`local/src/relay-switch.ts`) happens inside the running
backend: claim, a pairing link at the new relay for the asking device, `RELAY_URL` into the `.env`, then
`config.relay` switches, the relay client reconnects and the embedded relay closes. A restart would not do, because
`npm start` has nothing that starts the backend again. The answer goes out over the embedded relay before it closes,
so the page learns where to go. Accounts live in the relay, so a backend whose embedded relay has further accounts
refuses to move from the app.

## Several machines

The same backend runs on every machine; bots exist once. Configuration (bots, groups, routines, knowledge,
settings, push subscriptions) is synced between backends through the relay as peer data, newest wins per record
(`local/src/sync.ts`). Not the knowledge of the scope "folder": it lies in the working folder
(`knowledge/`, pointed to from its `AGENTS.md`), where git carries it like the rest of the repository; two backends syncing it as well would
fight with every pull. A machine that comes gets the whole configuration, later snapshots only the bots that changed
(`local/src/bot-lists.ts`); the merge adds, so a missing bot is never a deleted one (that is a tombstone). History is per chat and travels when a bot switches machines. Sessions are per machine;
switching moves them with their context (`session-transfer.ts`), from the bot's old folder into its folder on the
new machine.

The backend goes before its bots (`local/src/priority.ts`): a machine that answers no ping for a minute counts as
offline, and a scheduled task on Windows starts below normal, with everything it starts. A new kind of agent process
needs `runBelow`, or it competes with the backend for the processor.

A machine that drops off the relay without a restart in its log: look for `stall:` in `local/data/local.log`
(`local/src/stall.ts`). The backend notices a lost connection only once it runs again, so its own `disconnected` line can
come minutes after the relay's.

A bot lives on exactly one machine (`responsibleMachine`), and its folder is a folder on that machine; a further chat of
it may run on another one (below). Until 0.1 a
bot fell back to any machine awake when its own slept; that needed the same folder on every machine, which nobody
could keep true, and turned a sleeping PC into bots failing on the server. Now a bot sleeps with its machine, and
machines share work through git like people do. Only the bot's machine can check its folder, so the web app asks
that machine (`folder_check`, `folder_clone`) before it saves; a backend accepts a bot for another machine only
with its folder unchanged, and checks the folder again before every run. To move a bot without asking for a folder,
its machine writes down its place (`Bot.place`): the folder relative to that machine's folder for bots, the repository's
origin and root. Only the bot's machine can read its repository, so the place is stored with the synced bot rather than
asked at move time, when that machine may sleep. The new machine resolves the place below its own folder for bots
(`bot_move`, `planMove` in `folders.ts`), refuses anything that leads out of it because the place came over the sync,
and saves the bot itself; a place that is taken or missing falls back to the editor's folder and repository fields.
Bots saved before 0.2 have no machine;
the machine that runs them by the old rule claims them once the relay reports who is awake (`claimUnplacedBots`).

A further chat can move alone (`chat_move`, `chat-homes.ts`), so a bot works on two machines at once. Which machine a chat
runs on is a synced record of its own (`ChatHome`, newest wins), not part of the bot's `conversations`, which are merged
as a whole; its folder there is known only to that machine (`chat-folders.json`). Whatever is about a chat asks
`machineOfChat`, in the backend and the web app (`shared-rules.test.mjs` holds the two together), whatever is about the bot
`responsibleMachine`. In the web app `botAt(chatId)` is the bot with the chat's machine and folder, `botPlace(chatId)` the
key for what is shown per bot and machine. A `BotSession` puts its chat's folder into the bot it is given, and the
frames about a bot's folder (files, terminal, git) resolve it with `botHere`, so they carry no chat id: all moved chats of
a bot on one machine share a folder. The main chat and the chats of tasks, routines, jobs, talks and missions stay with the bot.
If the machine sleeps, the chat can be fetched without its session (`leave`), and `ChatHome.left` keeps that
machine from sending it later over the newer one.

`machineOnly` stays in the frames, always true, so apps from the stores before 0.2 do not move bots around. The relay only knows which machines are awake
and when it last saw each one; waking goes through the relay (`WAKE_METHOD`) because a sleeping machine cannot
wake itself.

Which chat changed which open file (`file-marks.ts`) is exact only for Claude's edit tools. A shell command and every tool
of the other engines leave just the span of time they ran in, and a file modified in it counts as theirs, the shortest
span first and never one over two minutes; so "not assigned" is an honest answer and an assignment a strong hint, not a
proof. The marks are this machine's and never synced. The hint before an edit is a refused call that goes through when
repeated: a PreToolUse refusal is what reliably reaches the model, the context a PostToolUse hook adds does not.

The overview of open repos (`RepoOverview` in `git.ts`) asks in parts, because each git start costs a process and, on
Windows, the virus scanner: after a tool only the repos worked in (the edited file's, a command's folder and the paths it
names, `takeTouched()`), at the end of a turn also the open ones below the bot's folder. A repo changed in a way that
names none of these shows with the next full round: every two minutes while someone looks, on the next look, after a
commit or pull. Only a full round finds new repos and decides which bot a shared one is listed under.

Code goes through the git server, never through the sync: files would overwrite each other where git merges lines,
and `.env`, `node_modules` and builds would travel along. Backends only fetch and fast-forward on their own
(`fastForward()` in `git.ts`), also over open changes on other files: which files the incoming commits touch is
checked before the merge, because git's refusal comes in the language of the machine's git. The account's webhook
for pushes is a relay hook like a routine's under the id `git-pull`, for any awake machine, which pulls and tells the
others; it carries no content, so the relay's third exception does not apply. They never commit or push by themselves, because a push can trigger a deploy webhook
and the user decides what reaches the server. A work-in-progress branch with automatic pushes was rejected for the
same reason. The one gap, work not on the server when a bot moves, is closed like the sessions: on request the
previous machine packs it (patch, new files without credentials, a bundle of the unpushed commits) once the move has
reached it, so a save the new machine refused sends nothing, and sends it end-to-end encrypted as peer data
(`work-transfer.ts`). The new machine applies only what fits without a decision and parks the rest in the repo's
`.git`, where git ignores it and the bot can still reach it. The previous machine then sets its uncommitted changes
aside with `git stash`, except in a repo that a bot staying there works in: a stash takes every change of the repo,
not only the moving bot's, so there the work is copied rather than moved.

Jobs between bots (`message_bot`, `local/src/jobs.ts`) do not block the giving bot: a tool call that waits ties up its
turn, and the old 20-minute limit lost every longer answer. The turn carries its origin (`TurnSpec.job`), so whichever
machine runs it hands the result back in `done`, without the giving machine keeping a callback that a restart would
lose. The source keeps the open job (`open`) and delivers the result once, as a new turn of the source bot in the chat
that gave it; the target keeps a result for a sleeping source (`outbox`) and sends it again each time that machine
wakes, until it confirms with `job_ack`. The relay stores none of it (see Trust boundaries). A job is not resumed after
a restart of its target, whose session is gone; the source hears that it was cut off. Loops are told by the chats
waiting along the chain (`TurnSpec.chats`), not by bots, because a bot may give a job to another conversation of its
own.

## Accounts

An account is a person or role sharing the relay and the machines: its own devices, bots, chats and data. `main` is
the relay's owner (its password is `USER_PASSWORD` or the claim, its second factor kept by the relay and set up in the app) and always an
admin; admins create further accounts (`relay/src/accounts.ts`), whose first device comes through a pairing link and
who may set a password of their own later. The relay routes by account and stays dumb otherwise: every browser
belongs to the account of its device key, the frames between relay and backends carry `account` (missing = `main`),
and a frame from a backend reaches only browsers of that account. Machines belong to nobody and serve every account,
one `BotManager` each (`local/src/accounts.ts`); what concerns the machine itself and the VS Code sessions under its
home folder stays with `main` (`MAIN_ONLY` in `agent.ts`), and shutting down after wake routines waits for every account.

Each account signs in to the engines itself, so subscriptions, limits and usage stay apart (`local/src/engine-home.ts`).
`main` keeps the machine's `~/.claude` and `~/.codex`; another account gets `CLAUDE_CONFIG_DIR` and `CODEX_HOME` in its
data folder (`accounts/<id>/engines/`), which every setup keeps and which goes with the account when it is deleted.
Its Claude transcripts, global `CLAUDE.md` and skills live there too, so nothing of the owner's setup carries over.
Copilot, Cursor, Antigravity, OpenCode, Hermes, Qwen Code and Goose are not known to keep their login in a folder one can move (a keychain, a fixed
path); an account running on someone else's login without noticing is the failure this design exists to prevent, so
they serve `main` only. For the same reason the keys in a machine's settings are the owner's: other accounts always run on a
subscription login of their own. The one exception is a demo account of the app stores' reviewers (`DEMO_ACCOUNTS` on
the relay, `demo: true`): it cannot sign in to anything itself, so it runs Claude on the owner's API key as soon as the
owner switched Claude to the key (or to subscription and key) and stored one, still in a Claude folder of its own
(`local/src/engine-home.ts`). Give such a relay a capped key; no other key of the owner reaches the demo account. A demo
account also runs on Haiku only and has a number of turns a day (`DEMO_DAILY_MESSAGES`, `local/src/demo-limits.ts`).

The sign-in to Claude with a subscription always completes in Anthropic's own flow, and OpenFolk never handles its
codes or tokens: Anthropic does not let third-party apps offer the claude.ai login or collect, store or pass on its
credentials (code.claude.com/docs/en/legal-and-compliance). So the app's sign-in runs `claude auth login` on the
machine (`local/src/engine-login.ts`), which opens the browser there and waits on localhost for the redirect, and
never the device-code style of Codex and Copilot: the CLI's fallback link ends in a code to paste, and relaying that
from the phone, or a token from `claude setup-token`, is exactly what is not allowed. A machine nobody sits at signs
in with the API key or in its own terminal. The browser has to appear where someone sees it, so without a desktop the
backend opens a terminal through the desktop app instead (see "Handing a session to the machine").

Subscription or key is a choice per engine in the machine settings, never something an engine picks up from the environment:
the adapters remove the provider variables a CLI would read (`OPENAI_API_KEY`, `CURSOR_API_KEY`, `GH_TOKEN`,
`GEMINI_API_KEY`, …) and set the stored key only in key mode, so a variable left in a shell never bills an API or
replaces a login. The Codex app-server ignores keys in the environment and replaces the ChatGPT login by a key login in its
`CODEX_HOME`, so in key mode it runs in a folder of its own (`<data>/codex-apikey`) and signs in there on every start;
`~/.codex` keeps the subscription for switching back, and a thread does not survive the switch. OpenCode and Hermes take no key: Hermes gets provider and key from its own `hermes setup`, and OpenFolk
loads `local/tools/hermes/sitecustomize.py` into its Python (no inherited stdin for child processes, approvals always
"manual").

Qwen Code and Goose are set up in their own programs the same way. Both run everything without asking if their settings
say so, so the adapter forces asking (`--approval-mode default`, `GOOSE_MODE=approve`); Qwen Code still runs commands it
judges read-only by itself. Their "always allow" writes a rule into their own settings for good, so the approval card
offers none. On Windows both would run commands in cmd.exe, where a single quote quotes nothing: `git log --grep='x &
…'` is one harmless command to `shell-policy.ts` and two to cmd.exe. So Goose gets PowerShell and Qwen Code Git Bash
(PowerShell without Git). A tool of another server must never pass as one of OpenFolk's by its bare name: the adapter
goes by the server the agent names (`precise` in `acp.ts`).

Only Claude has a third mode, 'both' (`local/src/key-fallback.ts`): the subscription until its rate limit event says
`rejected` (or `allowed_warning`, as set), then the key until the reset time that event named. The event arrives
before the error that ends the turn, so the session restarts that turn on the key with the same session id instead of
failing it; each CLI process keeps the sign-in it started with, and a change of sides reloads the sessions between
turns. While on the key the subscription reports nothing, so the way back is a timer, not an event. Codex is left out
on purpose: its key runs in another `CODEX_HOME`, so every switch would start a new thread; the ACP engines do not
report a limit at all.

Several sign-ins of one's own (Claude: `claude-signins.ts`, Codex: `codex-signins.ts`, the list and the switch in
`signin-rotation.ts`) differ per engine in how a further one signs in. Claude takes a token of `claude setup-token` as
`CLAUDE_CODE_OAUTH_TOKEN`, in the same config folder, so the session simply resumes. Codex has no token a client may
hand it (the app-server's `chatgptAuthTokens` login is marked OpenAI-internal), so a further sign-in is a `CODEX_HOME`
of its own, signed in by Codex's device code. A thread survives the switch only because that folder links `sessions`
(and `skills`, `rules`) into the own `CODEX_HOME` as junctions: `thread/resume` finds a thread by id there, tried with
Codex 0.179. `config.toml` and `AGENTS.md` are copied before every start instead, since a file link needs rights on
Windows; the settings keep writing the own `config.toml`. Removing a sign-in goes through `removeTree`, which drops
the junctions without following them.

No version bump was needed, but old backends are the danger: one without accounts takes every frame and sync for
its own data, so it would merge a stranger's bots into `main` and greet a stranger's browser with `main`'s chats.
A backend that knows accounts signs in with `X-Accounts: 1`; the relay sends any other one the traffic of `main`
only, answers a browser of another account with `machine_outdated`, and treats whatever it sends as `main`. The
backend in turn serves accounts other than `main` only after a hello that lists them, so an older relay never sees
them.

Deleting an account is an order from the relay, which must not be able to destroy what it cannot read: the backend
moves the folder to `deleted-accounts/` and removes it from there only after 30 days (the deletion page of the store
apps promises that), accepts only ids of `a-z0-9-` (they become folder names), and never deletes `main`. The relay keeps a tombstone, so a machine asleep at the time gets the order on its
next connect, and never gives out a deleted id again, which a backend would take for the old account. All accounts
share the end-to-end key: it keeps chats from whoever hosts the relay, while separating accounts is the relay's
routing and, on the machine, the account folders; the owner of a machine can read every account on it anyway.

**Person chats** are the one place where accounts see each other: a contact's name and the chat with them. There are two
kinds: with another account of this relay, described here, and with a contact on another relay (`p:<handle>@<domain>`),
which has only the own half here, keys per account and rules for strangers of its own: [federation.md](./federation.md).
On one relay the chat is `p:<the other account>` from each side, and the backend that gets a message writes it into both accounts' folders
with the same entry id (`local/src/people.ts`, `messageToPerson` in `agent.ts`). Two halves instead of one shared chat
keep everything else as it was: history, read state, search, sync and deleting an account work per account, and each
side deletes only its own copy. A deleted half is a time (`cleared`), not a tombstone, so another machine's older copy
stays away while new messages still arrive. Who may write to whom is the relay's list of accounts with their reach,
sent to backends in the hello and after every change (`people`); the relay routes person chats like every other frame
and sees nothing new. Bots never read person chats (`search_history` skips them), because the people did not write
them for a bot. `hand_over` writes a bot's summary into the person chat between the bot's account and its contact,
with a push of its own kind that ignores mute; it does not wait for the person, as a session must not hang for hours.
A **report** (the stores' rules for AI answers and content of other people) is a person message too: the backend
quotes the stored entry, not what the client claims, into the chat with each admin the account reaches, so it gets
the push, the sync and a way to answer without a store of its own. A **block** is a flag on the person chat
(`PersonChat.blocked`), synced like mute; the receiving backend drops the blocked person's messages, so it holds on
every machine without the relay or the other side knowing. A **like** is a field on the liked entry
(`HistoryEntry.like`) in both halves, found by the entry id the halves share, and the one part of an entry that
changes after other machines have it: `mergeHistory` therefore takes over a newer like of an entry it knows, and a
like taken back stays as `on: false` with its time instead of being removed, or an older copy would bring it back.
A like on a bot's answer starts no turn: a turn costs money and time, and a bot answering praise is noise. It waits in
`like-notes.json` on the bot's machine and goes in front of the user's next message in that chat, as the voice
conversation's recap does; groups have none, because that message may go to another member than the one liked.

**Machines bound to an account** turn "machines belong to nobody" around for one case: an employee's or customer's
own computer, joined with a setup link (`/setup-invite`, `/setup` in `relay/src/relay.ts`, `MachineTokens` in
`owner.ts`). Its token is bound to the account, and the bridge (`serves` in `relay/src/bridge.ts`) lets it serve that
account only. That is a boundary in both directions, because the machine is someone else's: nothing of other
accounts may reach it (frames, sync, account ids, machine names, the contacts of other people), whatever it sends for
another account is dropped, it pairs devices of its account only and invites no machines; and the account's chats
must not land on the admin's machines unless the admin wants them there, as the sync of an account puts its chats on
every machine that serves it. Which of the relay's own machines serve an account is the admin's choice (`machines`,
`Accounts.runsOn` in `relay/src/accounts.ts`; missing means all, also those to come); the first setup link sets it to
none, and an account set up before the choice existed counts as none. The relay applies a change with `account_added`
and `account_released`, which leave the account's data on the machine, so unticking is undone by ticking again. The account is the machine's owner (`ownerAccount` in
`local/src/store.ts`, kept in `binding.json` so it holds before the relay answers): it runs on the machine's own
Claude sign-in and changes its settings. A bound backend that does not know accounts is turned away, as it would take
the account for `main`.

Person chats and setups then cross between machines: the **person route** (`person` in the protocol,
`local/src/person-route.ts`) hands one message to one awake machine of the other account, if the relay's accounts
allow it (`mayRoute`: the accounts reach each other, or one set the other up). The relay keeps nothing, so the sender
keeps what did not arrive in an outbox and sends it again when the machines awake change (not while the relay's answer
to the last try may still be on its way). A message can still arrive twice, so it keeps the sender's id and the
receiver drops one it took before (`person-seen.json`). Attachments travel along,
as the receiving machine cannot fetch files from the sender's. The admin's backend keeps the setup and the tokens per
bot (`local/src/setups.ts`); the bound machine asks for it on every connect and applies it only from the admin named
in its binding. Each bot gets a clone of its own with its token behind a credential helper that reads a file in the
account's data, so two tokens for one repository stay apart and no token lies in a bot's folder or `.git/config`.
Managed bots (`Bot.managed`) are refused to the account's own `bot_save` and `bot_delete`; only a newer setup changes
them. A setup link carries the end-to-end key like every invitation; all accounts share it, so the link goes to that
person only.

In the web app a device keeps its accounts with one device key each (`openfolk-accounts`, `webapp/js/accounts.js`).
Switching sets the stored key and loads the page again rather than swapping state in place: everything the page
holds and what it keeps per chat (seen, panes, collapsed groups, keyed per account in `core.js`) then belongs to one
account without anything to forget. An invitation is built by a backend, because the page cannot export the
end-to-end key; the admin gets the token from the relay and the backend only wraps it, never minting one for another
account. A backend from before accounts ignores the token and answers with a link into `main`, so the page shows an
invitation only if the link carries its token.

Signing out keeps the keys: a mark per relay (`openfolk-signed-out`) makes `credentials()` skip them and the start page
show the choice; a sign-in clears it. The 30 days after which a key is dropped on the device count from its last
sign-in as the active account (`used`, `expireAccounts` in `core.js`), not from the relay's `lastSeen`, because the
connections of the shared list keep every key in use there; the relay's own 90 days still end a key nobody uses. A
dropped key stays valid on the relay until then, as revoking it would need a connection with it. "New account" is the
admin's `account_create` whose invitation the page redeems itself instead of showing it.

The shared chat list shows the other accounts of the device, also those on its other relays (`webapp/js/relays.js`),
through one lightweight connection each (`webapp/js/others.js`), signed in with that account's key, so it sees nothing a switch would not show. It asks only
for the list (bots, state, the last entry of each chat) and never sends `presence`, so that account's push stays on.
The trap is the replay guard: a backend numbers all its encrypted frames in one sequence across its clients, and the
frames of two sockets arrive interleaved, so every connection keeps its own sender id, counter and highest counter
seen (`newChannel` in `e2e.js`). With one shared guard either side would drop valid frames as repeated.

The data folder holds the machine's own files at its root (tokens, `e2e-key`, `vapid.json`, the embedded relay) and
everything of an account under `accounts/<id>/`; data from before accounts lives in `main`. The store does not take
the account as a parameter; it reads it from the async context (`inAccount` in `local/src/store.ts`). A
`BotManager` is created and started in its account, so its timers, sessions and child processes stay in it, and the
relay client calls it through `accountHandler`. The trap is a resource shared across accounts: a server or emitter
created once runs its callbacks in the context of whoever created it, so a callback registered there for one
account must be wrapped with `bindAccount` (the ACP tool server in `mcp-http.ts` does). A cache in a module is keyed
by path or account, never by chat or bot id alone, since the same id can exist in two accounts. Without a context the
store uses the only account there is; with several it throws instead of guessing, so a missed path fails loudly
rather than writing into a stranger's account.

## Handing a session to the machine

"Open this chat in the IDE / in a terminal / in Claude Desktop" ends the bot's process for the chat (two processes must never write one
transcript) and runs a command line on the machine (`local/src/handover.ts`). Many backends run where nobody sees a
window: a Windows task or service in session 0, a Linux service. A window opened there is not refused; it opens
invisibly, and the command reports success. So the backend first asks whether it has a
desktop (on Windows the session of its own process) and otherwise leaves the command in `~/.openfolk/handover`, where
the desktop app in the user's session runs it. The folder is fixed because the app cannot read the backend's
settings, and the job carries the finished command line rather than a target, so the app needs no knowledge of IDEs
and the templates stay in one place. Which IDE opens is a machine setting, but only a choice among the IDEs the
backend knows (`HANDOVER_IDES`), each with a command line in `handover.ts`: a paired device must never be able to put
a command of its own on the machine, so free commands stay in the `.env` (`HANDOVER_IDE`), which wins over the
choice. Claude Desktop keeps a list of its own, which `claude --desktop --resume` adds the session to; that command refuses
to run without a terminal, so one opens for a moment. The IDE default relies on VS Code routing a `vscode://` URI to its last active
window, which is why it opens the folder with `code` first.

Claude Code's IDE extension opens a session only if it is in its own list, and that list leaves out sessions a
program started: those whose first `entrypoint` in the first 64 KB of the transcript (without one there, the last in
the final 64 KB) is `sdk-ts`, `sdk-cli` or `sdk-py`, which is every session of a bot. Asked for such a session, the
extension starts an empty one without a word. Before the IDE opens, the backend therefore turns that one entry into
`ide-…` (`showSessionToIde` in `vscode.ts`): three bytes in place, so the session stays the same one for the chat.
The terminal resumes by id and needs none of this. The entry point of the bots' own processes stays the SDK's.

## Versions move at different speeds

The web app is served by the relay to browsers and is therefore as new as the relay there. The desktop and mobile
apps bring their own copy and update with the app (installer, stores). Backends update when the user pulls and
restarts. Nothing can assume a coordinated release:

- `PROTOCOL_VERSION` in `shared/protocol.ts` (copy in `webapp/js/core.js`, kept equal by a test) is raised only for
  a change the other side cannot ignore. Backends report theirs; the web app says which side needs an update.
- A new optional field or a new frame type is not such a change. Older backends answer an unknown frame type with
  an error naming the request; the web app shows it.
- Backends check incoming frames with Zod and keep unknown extra fields, so a newer client may add optional
  fields. The browser tests run every frame the web app sends through the same check, so the two cannot drift
  apart unnoticed.
- The relay speaks to old backends too: it tolerates the German field names from before the English protocol
  (`relay/src/migrate.ts`, `wake-schedule.ts`) and a backend ignores relay messages it does not know.

See [web-app.md](./web-app.md) for the web app's structure, [push.md](./push.md) for notifications,
[webhooks.md](./webhooks.md) for routines started from outside, [remote-mcp.md](./remote-mcp.md) for voice assistants and [missions.md](./missions.md) for Mission Control.

## The bots' numbers (activity.json)

Each machine counts only its own bots' work, in its own entry; the entries of all machines are exchanged. Merging takes
the higher number per entry, not the newer file: with "newest wins", two backends awake at once would lose counts. A
number therefore must never go down, and unticking a task takes nothing back. Ticked tasks are found by comparing the
folder's done tasks with those known, because bots tick by writing the file themselves; in a folder of several bots a
tick nobody can be named for stays uncounted. Titles never go into the file.
