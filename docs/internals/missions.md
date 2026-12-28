# Missions

A mission is a long-term goal a team of bots pursues on its own, led by one of them, the supervisor
(`local/src/missions.ts`, `mission-control.ts`, `mission-tools.ts`, `mission-builder.ts`, `webapp/js/missions.js`).

## No field of work in OpenFolk

OpenFolk runs missions of any kind and knows none of them. There is no code per mission type: `type` is a label, and
team, criteria, milestones, rules and guardrails are data that the builder proposes and the user edits. What a mission
does in its field lives in its folder, a project like any other, which its bots build and change under their approval
levels. The contract with that project is two files under `<folder>/.openfolk/`: `mission.json`, written by the backend
and read by the project (status, autonomy, guardrails, which rules ask now, the kill switch), and `metrics.json`,
written by the project and shown by the mission page (`kpis`, `series`, `tables`). Figures therefore come from the
project's code and never from a model. A deterministic check of an action (a risk limit, an order) belongs into the
project, which reads `mission.json` before it acts; a prompt is never the only guard.

One folder holds one mission that is not over, because there is one `mission.json` per folder.

## A cycle is a turn

The supervisor works in cycles, each one turn in a conversation of its own (`Mission.chatId`) with the mission's state
as fenced data (`cyclePrompt`). A turn never waits for the team: a delegated task is a job between bots (`jobs.ts`)
into the assignee's main chat, where the user follows that bot's work anyway (a main chat that is busy queues it; the
queue does not survive a restart, which reports the job as interrupted and fails the task for the next cycle), and its
result comes back through `deliverFeedback`, which hands it to the
mission (`MissionControl.jobResult`) instead of starting a turn of the giving bot. That result, the user's decision on
an approval, a team member's `mission_event`, a resume or the mission's cron each add a reason to `loop.pending`; a
cycle collects all reasons that arrived meanwhile. Waiting inside a turn would tie up the session for hours and lose
the state on a restart, which is exactly what the jobs between bots were changed to avoid.

The delegation is recorded on the task before the job goes out (`delegate` returns `send`): on the same machine a job
that fails at once (missing folder) answers before `dispatchJob` returns, and its result must find its task.

What keeps the loop from running away is code, not instructions: one cycle per mission at a time (`loop.running`),
at least two minutes between two, the token budget checked before each (the model usage Claude Code reports at API
prices, turns in total and per day), three failed cycles in a row block the mission, a cycle that has not ended after 30 minutes is given up, and a
scheduled cycle is skipped while delegated work runs and nothing happened, except at autonomy 4. The scheduler checks
every 20 seconds like the routines'; a daily limit holds the pending reasons until the next day.

## Limits only change through the user

Budget, autonomy, approval rules, guardrails, team and the kill switch change only through the user's frames
(`mission_save`, `mission_control`, `mission_approval_reply`), with one exception: the team grows by a new bot of its
own under the rule `team` (below), which by default asks the user up to level 2. No tool takes an existing bot in or puts one
out. The bots' tools have no parameter for any of the others, so
nothing a bot reads, a web page or a task's result, can talk a bot into raising one; every change the user makes is
logged with old and new value, those of limits as critical. The backend enforces the rules it carries out itself
('delegate' asks before `mission_delegate` at the levels named, 'status' before completing or failing); the other
kinds are for the bots, which ask with `mission_request_approval`, and for the project. Approval requests are stored in
the mission, not in memory like a tool's approval, so they survive restarts; nobody answering for seven days denies.
In the mission's chat they stand as ordinary approval cards of the supervisor, whoever of the team asked. The web app
derives those cards from the list of missions (`missionApprovals` in `e2e.js`); the backend sends no `approval` frame
for them, and they are answered with `mission_approval_reply`.

`mission.json` is refused to bots in `policy.ts` at every approval level, "never" included, and in a PreToolUse hook,
because an allow rule in the user's settings skips `canUseTool`. A program a bot runs can still write it; the backend
compares the file before every cycle and writes it back with a critical event.

The kill switch stops the running cycle, cancels every delegated job (its task goes back to open) and keeps every
cycle and every mission tool away until the user resumes; it stays set across restarts and is in `mission.json`.

## Machines

A mission runs on the machine of its folder (`Mission.machine`), and so does its team (v1): the tools refuse to change
a mission elsewhere, and the builder refuses bots of other machines. `missions.json` travels in the sync like routines,
newest wins; only the mission's machine changes a mission, so another machine's copy follows it. The log
(`missions/<id>/events.jsonl`) stays on the mission's machine like the sessions, and the page asks that machine for it
(`mission_open`).

A restart gives up the cycle that ran (its turn died with the process) and starts a new one; delegated jobs are
reported as interrupted by `interruptedJobs`, which fails their tasks, so the next cycle sees them.

## Two budgets

A mission has two budgets that must not be mixed up. The token budget (`costUsd`, `turns`, `turnsPerDay`) is the
team's model usage: Claude Code reports each turn's cost at API prices whatever the sign-in, so on a subscription the
number is quota, not a bill, and only key mode turns it into money. The builder therefore starts a mission on a
subscription (and in 'both', which begins on it) with a generous token budget (`SUBSCRIPTION_TOKEN_BUDGET`), whose job
is to stop a runaway team rather than to save money. Real money (`budget.money`, capital or ad spend) is the project's:
OpenFolk books none of it, writes it into `mission.json` as a limit and shows what the project reports as the kpi
`money_spent`.

## Credentials of a mission

A vault entry can name missions (`VaultEntryView.missions`), chosen in the vault's form or in a mission's settings:
the assignment lives on the entry only, so both pages edit the same thing and the sync carries it with the vault.
`vaultFor` gives such entries to every team member like the entries naming the bot, so leaving the team ends the
access. Entries a mission attached before (`Mission.vault`) still count and move onto the entries with its next save. What the team
obtains itself, accounts, mailboxes and API keys, it puts into the vault with `vault_store`, which attaches the entry
to the mission; the value never reaches a chat, because the tool's summary shows the name only and, once stored, the
vault's redaction blacks it out of everything. A name in use outside the mission is refused, so a bot cannot replace
the user's entries. OpenFolk provides no mailboxes or hosting for this, and a mission is a closed area: its team reaches
only itself, and the prompts send it to its folder and its vault, not to bots outside. The bots the mission makes get
the team as their `canMessage`; a bot the user brings in keeps its own list, which the mission does not narrow (nothing
would widen it again when the mission ends), so on a turn for the mission `list_bots`, `list_conversations` and
`message_bot` reach the team only (`reaches` in `agent.ts`), and in its own chats the bot keeps the reach the user gave it. The way to new accesses is an access that creates further accesses (a hosting or mail provider's API, a git
server's token, a cloud account's key), attached to the mission once by the user; from it the team derives mailboxes,
repositories and accounts itself and stores them with `vault_store`. Missing such a way, the team asks the user once for
that kind of access (`mission_request_approval` of kind `access`), never per item. Opening a supervisor's reach to
bots outside the team is not the fix for a missing access; it was tried once and taken back. The default rules tell a free account at a provider (`signup`, asks at the
assisted level only) from an effect outside the project (`external`, asks up to supervised) and from anything that costs
or takes payment data (`money`, asks up to autonomous): a mission at level 2 obtains its API keys itself and still asks
before it sends, posts or pays.

## Scratch files

A team bot's engine runs with TEMP, TMP and TMPDIR set to `<folder>/.openfolk/tmp` (made on demand, ignored by git
through `.openfolk/.gitignore`), and the prompts say so. Bots write helper scripts and patches to the temp folder; the
system's lies outside every bot folder, so at "risky" each such write asked the user, which blocked autonomous work for
nothing.

## Autonomy and the bots' own approvals

A mission at autonomy 3 or 4 runs its turns (cycles and delegated tasks, told by `Turn.from` and the task's job) as if
the bot were on "never ask": the user chose that level so the team installs, runs and browses without a card for each
step, and a team of five at "risky" would otherwise ask several times an hour. What `never` still refuses stays
refused (secrets, the guardrail file), a bot kept to reading stays there, and the mission's own rules (money, external,
status) are a different question that keeps asking. The user's own messages in a team bot's chat run under the bot's
level, because there the user is present and the mission is not the one acting.

One exception holds in every chat, also while the mission is paused: browser steps on the website of an account the
team made itself (`mission-accounts.ts`). "Made itself" is the entry's `by`, set by `vault_store` for a new entry with
a team member, never for the user's entry a bot replaces; entries from before `by` was kept stay out, as nothing tells
them apart from the user's. The website is the `url` given to `vault_store`, its subdomains count. A click names no
address, so the backend asks the bot's OpenFolk browser for its pages, and every tab must be on such a website: a bot on
another browser (its own Playwright) keeps the card. Words, addresses and digits that look like ordering, a
subscription, a checkout or card data keep the card too; a billing page is allowed, because spending limits live there.
Each such account is noted in the mission's log and the chat once per half hour, so a paused mission's maintenance
shows.

## Identity for registrations

A mission carries a registration profile (`Mission.profile`, key and value in the settings): the business identity the
team gives to services when it registers, written into `mission.json` and the prompts. The rule in the prompts is
hard: nothing beyond the profile, nothing invented, and never a private address, a date of birth, an ID document, a tax
id or payment data; a service that demands them (identity checks, payment) is prepared up to that step and handed to
the user. The mission keeps only the fields the user set for it; every other field comes from the account's profile
at the moment it is read, so a phone number added in the settings after the mission started reaches its team (the
first missions copied the whole profile once and never saw a later field). The profile is not a vault entry on purpose: the vault blacks its values out of every chat, and a company
name or an address in every message would turn into black bars.

## The team proposes, the user decides

The frame of a mission (goal, criteria, guardrails, budget, schedule) is the user's, and the bots' tools have no way to
change it. What the team may do is propose: `mission_propose_change` puts the change with its reason on an approval
card (kind `change`, the proposal on `MissionApproval.change`), and "allow" applies it exactly as proposed, logged as a
critical change like one made in the settings. Autonomy and the approval rules are not proposable. The cycle prompt
makes the supervisor use it in the same cycle a finding questions the frame, because a finding parked in a decision or
a chat summary is one the user never sees: the first mission ran two days toward a target two of its bots had shown
unreachable, with the supervisor waiting for a confirmation it had never asked for on a card.

The same experience put three more rules into the prompt and one into the builder: a blocked task is not given again
until its blocker changed, one independent check per result, every ready task delegated in the same cycle (each cycle
costs), and the mission folder starts as a git repository of its own with the figures of the project in `metrics.json`
from the first measurable result on.

## The team grows and equips itself

A closed area must not mean a fixed one: the supervisor adds a bot with `mission_add_member` (made like the builder makes
a team's bots: in the folder, with a portrait, in the mission's list folder, reaching the team only, at most eight), and
`create_bot` on a turn for the mission goes the same way, so a bot made there never lands outside, reaching every bot;
in the user's own chat with a team bot it makes an ordinary bot, because there the user asked. And
any member adds an MCP server to the project with `mission_add_tool`. The server goes into the folder's `.mcp.json`,
which the team's Claude sessions read as project settings, with `enableAllProjectMcpServers` set once in the folder's
`.claude/settings.json`, so no approval of Claude Code's own stands in the way; the team's sessions reload and have
the tools as `mcp__<name>__*`. A secret in the server's `env` is refused when it is a value of the vault: the file
would carry it, so the team writes `${NAME}` and the vault's variable fills it. Both are approval kinds of their own
(`team`, `tools`, default up to level 2) with the payload on the card, so "allow" makes exactly what was asked. The
other engines do not read `.mcp.json`; for them the tool says so in its answer only through the sessions that lack it.
