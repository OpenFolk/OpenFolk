# OpenFolk

[![CI](https://github.com/OpenFolk/OpenFolk/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/OpenFolk/OpenFolk/actions/workflows/ci.yml)
[![License: AGPL v3](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSING.md)

A messenger-style web app (phone first) for running several AI coding agents on your own computers.
Every **bot** is a colleague with its own picture, name, role, tone and model, and works in a fixed folder,
for example one bot per repository. Bots keep working when the app is closed and notify you by push when they
are done or need an approval.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/desktop-dark.png">
  <img src="docs/screenshots/desktop.png" alt="OpenFolk on the desktop: the list of bots on the left, a chat with an approval card on the right." width="940">
</picture>

<img src="docs/screenshots/phone-list.png" alt="The list of bots on a phone, with the ones working right now at the top" width="230"> <img src="docs/screenshots/phone-chat.png" alt="A chat on a phone with an answer, a code block and an approval card" width="230"> <img src="docs/screenshots/phone-changes.png" alt="Open changes of all bots on a phone" width="230"> <img src="docs/screenshots/demo.gif" alt="A bot asks for approval before it pushes; one tap allows it, and its answer follows" width="230">

OpenFolk is not an IDE and is not built on one: at your desk you keep working in VS Code, Cursor or the terminal.
OpenFolk is a web app of its own that carries the same agents on when you are away from the machine, and hands a chat
back to the IDE when you ask.

Bots run on the **Claude Agent SDK** (Claude Code) by default. A bot or a single chat can also use
**OpenAI Codex** or, through the Agent Client Protocol (ACP), **Cursor**, **GitHub Copilot**,
**Google Antigravity**, **OpenCode**, **Hermes Agent**, **Qwen Code** or **Goose**, or the models of a **Langdock** workspace through its API.
The UI is available in **English and German**.

Besides the browser (installable as PWA) there are desktop apps for Windows, Linux and macOS (Electron,
`desktop/`), apps for iOS and Android (Capacitor, `mobile/`) and a browser extension for Chrome and Edge that shows
the app in the side panel and lets a bot work in your own Chrome (`extension/`), all around the same web app.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/architecture-dark.svg">
  <img src="docs/architecture.svg" alt="The three ways to run OpenFolk: relay and backend on your PC, a relay of your own on a server with the backend on your PC, or both on a server. Devices connect through the relay to the backend, which starts the AI engines with their own logins." width="940">
</picture>

The relay never sees model credentials and stores no messages. The backend connects outbound, so nothing has to
be opened on your router. End-to-end encryption is on from the first start, so the relay only sees routing
information. Optionally,
Tailscale restricts the backend connection further (`docs/tailscale.md`).

> **Status:** early open-source release. The backend is developed and tested on **Windows 11** and runs as a
> Linux container (`docs/running.md`). Machine control is configurable (same page, "Machine settings"): waking
> via Wake-on-LAN, a wake service or your own command, shutting down on Windows, macOS and Linux. A woken machine
> runs its bots without anyone signing in on Windows and Linux; a Mac needs a sign-in, and the automatic sign-in
> of the desktop session is Windows-only. The relay runs anywhere Node 22 or Docker runs.

**Try it in two minutes:** install the desktop app, connect a coding engine on its start page (your Claude subscription, for example), choose "Set up OpenFolk anew" and "Set up this computer":

| System | Download | Note |
| --- | --- | --- |
| Windows 10 and 11 | [Installer (.exe)](https://openfolk.app/download.php?os=windows) | Signed ("Flowdesk GmbH") |
| macOS 13 or later, Apple chip (M1 or newer) | [Disk image (.dmg)](https://openfolk.app/download.php?os=mac) | Signed and notarized by Apple |
| macOS 13 or later, Intel | [Disk image (.dmg)](https://openfolk.app/download.php?os=mac-intel) | Signed and notarized by Apple |
| Linux | [AppImage](https://openfolk.app/download.php?os=linux) · [.deb](https://openfolk.app/download.php?os=linux-deb) | AppImage: `chmod +x` |

Which Mac it is, the Apple menu › "About This Mac" says; with the wrong image macOS crosses out the app's icon and does not open it.

The links always lead to the latest [release](https://github.com/OpenFolk/OpenFolk/releases), whose `SHA256SUMS`
lists the checksum of every package (`sha256sum -c SHA256SUMS --ignore-missing`). Installed apps update themselves.
Or from source with Node 22:

```sh
git clone https://github.com/OpenFolk/OpenFolk.git openfolk && cd openfolk && npm install && npm start
```

The app opens in the browser, walks you through signing in to Claude Code and creating the first bot, and pairs your
phone with a QR code. Everything else is in [Getting started](#getting-started).

## What it does for you

A few days with OpenFolk, as people use it:

- **A job from the phone, done on the computer at home.** On the train you write to your developer bot: "The contact
  form sends no mail, find out why and fix it." The bot works on your Mac or PC in the project's folder, asks before
  it pushes, and you allow it with one tap. The answer, the changes and the approval are in the same chat.
- **A question and its result in one place.** A bot that needs a decision asks in its chat and you get a push. You
  answer when you have a minute; the bot goes on and reports back in the same chat, not in a terminal you have to
  find again.
- **A routine in the morning.** At 7:00 a bot wakes your computer, reads the night's mail or error reports and leaves
  a short summary in its chat. Nothing to remember, nothing to start.
- **A team instead of one assistant.** One bot per project or field (website, accounting, social media), each with its
  own folder, picture and instructions. They hand each other jobs and you see who is working on what in the list.

**How technical do you need to be?** Installing the desktop app and signing in with your AI subscription is enough
for the first bot; the setup page walks you through it, and a bot explains itself in its first chat. Running it on a
server, a relay of your own or several computers is optional and described further down.

**What sets it apart from other bot apps:**

- **Your subscription, your computers.** The bots run on your own machines with the AI subscription you already have
  (Claude, Codex, Copilot …). No extra cloud computer, no second subscription, and your files stay where they are.
- **Bots are kept apart.** Each bot works in its own folder, optionally restricted to it, with its own approval level.
- **The engine is your choice,** per bot and even per chat: Claude Code, Codex, Cursor, Copilot, Antigravity,
  OpenCode, Hermes, Qwen Code, Goose or Langdock.
- **You see what it costs.** Setup › Usage › "Largest chats" shows which chats use the most, and "New session with handover"
  in a chat's menu starts afresh with a short note when a topic is done (one chat, one topic).

## Features

- **Bots and templates.** "New bot, group chat or chat" at the end of the chat list opens a short page: role, name, folder and repository, nothing more. The templates
  (Chief of Staff, Developer, Infrastructure, Social Media, Landing Pages, Product Scout, Mail) stand under the role as
  chips; a tap takes the role and, unseen, the template's working instructions and approval level. Under the name three
  first names appear that alliterate with the role ("Others" for three more); the machine shows only when there is a
  choice. After "Create" the bot's chat opens: the bot looks at its folder, asks a few questions with options and fills
  in field of work, role and working instructions itself (`set_profile`), skipping what is already set, and offers a
  profile picture last. Everything else is in its settings (the pencil on its page): picture, field of work, model
  (default, Opus, Sonnet, Haiku, Codex, Cursor, Copilot, Antigravity, OpenCode, Hermes, Qwen Code, Goose, Langdock or a custom id), approval level, tone,
  section of the list, whom it may message, and the voice that reads its answers aloud (guessed from the name unless
  chosen): male or female, and a voice of its own of the provider reading right now (Gemini's 30, ElevenLabs' 19,
  Inworld's and Piper's per language) with "Listen" for a sample; while the voice conversation runs over OpenAI, one of
  OpenAI's 10 for it as well. The picture comes three ways: "Upload picture",
  "Choose avatar" (the logo's person in every outfit and bot color, "Automatic" first, which follows color and role) and
  "Create with AI", a photo by the image model, which needs a Gemini or OpenAI key under Setup › AI services (without
  one the button points there). "Suggest" proposes names (a first name with a field of work, kept in a field of its
  own) or a role from the folder's README/CLAUDE.md. "Duplicate bot" on its page makes a copy under a new name on the same machine: profile, model,
  approval level, folder and picture, and its routines paused; history, knowledge and further chats stay with the
  original. The field "Folder" is a text field: the folder has to exist on the bot's machine and lie under that machine's
  allowed folders (`docs/running.md`, "Allowed folders"), otherwise the backend refuses it with the reason. A git
  repository's address instead of a folder makes the backend clone it into the machine's folder for bots on save;
  "Browse" lists the folders of the bot's machine and creates a new one there. A bot without a project of its own
  (research, brainstorming) leaves both empty and gets a folder named after it in the folder for bots.
- **Approvals in the chat.** Per bot: *risky* (default) asks before deleting, pushing, deploying, SSH, service
  restarts, writing outside the folder or into secrets, reading secrets through the shell, installing packages,
  running code from the internet (`curl … | sh`), elevated rights and every call of an external MCP service, reading
  ones included; it checks every part of a shell command (`a && b | c`) on its own. It is a careful filter, not a
  fence: a script the bot writes and then runs is not looked into. Whoever wants to confirm every command that may change something uses
  *write*; *never* never asks. Reading tools never get `.env` files or keys,
  whatever the level. A command that only looks (`git log`, `ls`, `docker ps`, also through `wsl`) asks at no level;
  a word like "deploy" counts where something runs, not in a commit message or a path. Deleting inside WSL or a container
  asks unless it is the bot's folder or `/tmp`. The card offers allow, always allow (for the session), always for this bot (external MCP tools;
  the settings on the bot's page list them and take them off again) and deny with a reason. Unanswered requests are denied after 30 minutes; the card stays in
  the chat, marked as expired. A new message in the chat instead of an answer closes the bot's open cards: nothing it
  asked about happens, and the message is its next instruction (not in group chats). A bot's question with answers to pick
  is different: it stays open until you answer or cancel it, through a new message, a stop and a restart. A routine that
  asks one goes on in a chat of its own, where the question waits. Rules: `local/src/policy.ts`.
- **Connectors.** The services connected in the claude.ai account Claude Code is signed in with (Gmail, Drive and
  so on) stay out of the bots' sessions unless the machine settings let them in ("Connectors") and the bot has them
  switched on, one by one, on its page. MCP servers you
  configure yourself (`.mcp.json`, `claude mcp add`) are not affected. Remote ones can be added, signed in to and removed
  in the app too: Setup › AI › Claude › Change › MCP servers (admins only). For a further
  account the machine's owner does it in that account's dialog.
- **Questions.** Whatever a bot wants from you comes on one card, in the chat, on "Tasks" and on the board alike, and is
  answered in any of them: a choice with buttons and free text (AskUserQuestion, or `ask_user` with `wait`), a wording to
  release, something only you can do. The microphone next to the field speaks the own answer (the machine's transcript goes
  into the field). "More" unfolds the background, "Ask back" lets the bot explain in the chat while the card stays open,
  "Later" puts it off with one tap, without a reminder (it then waits on "Tasks" under "Put off", and the bot goes on with the rest), "Pass on" asks the lead of your bots or a person for advice, which
  comes back on the card; only you decide. "Take the recommendations" fills in the bot's advice without sending it or
  releasing a wording, "Always decide like this" keeps the answer as a fact of the bot, and "Go through" on "Tasks" shows one
  open question after the other. In browsers a question with one choice can be answered from its notification.
- **Push notifications.** Off, quiet or on, for all devices: messages from people; a bot needs you (approval, question, hand-over), is done, a
  routine is done; machine awake and usage limit. Single chats, with people too, are muted in their menu; the settings list the muted ones.
  While you use a computer (the desktop app or a browser on a wide screen, visible, with input in the last two
  minutes), your phone stays quiet: no answers, routine results or messages, and approvals, questions and hand-overs
  only after three minutes, if nobody opened the chat or answered by then. Machine awake and usage limits arrive as
  always. "Always notify on this device" in the phone's notification settings turns this off for that phone. A
  waiting notification lives in the backend's memory; a restart in those three minutes drops it. What waits for your
  decision stands on top of the tab "Tasks", counted in its badge: the open questions as cards, and in the block "Approvals" the approvals of missions
  and of bots waiting in their chats, the same cards as there, and the repos a machine could not simply pull. There is no
  separate list of alerts; a machine awake and a usage limit come only as a push.
  What a bot needs from you (ask_user) is a task marked `@you` (`@du` in German) in the `tasks.md` of its folder,
  made by the backend with a hidden `<!-- todo:… -->` comment; ticking it or answering it on its card wakes the bot
  with the answer (dropped without a comment it wakes the bot only if a job waits for it, else the bot learns of it with
  your next message), the old list `todos.json` moves into the files once. The list icon in a chat header shows the
  `tasks.md` of that chat's bot in the file's blocks; a new task, a due date or a move goes to the bot as a job in its
  chat "Tasks", which writes it in the file's format; the button behind a task hands it to the bot to implement
  in a new chat, and the task is ticked off when that chat ends with nothing open for you (Settings → "Tick a task
  off …"). The tab "Tasks" shows the `tasks.md` of every bot as a board (Open, In progress, Review, Done) or as a
  list, with each task's number, priority and due date (`📅 2026-12-20`), sorted by priority, due date or as in the
  file; what waits for you stands in Review. A task begun and not finished is written `- [/]` (also read: `- [~]`)
  and stands in In progress without a chat of its own; dragging a card there marks it so. Goals stand above the board
  once a bot's folder has a `goals.md`: a section per goal, `## Name` with `- Key: SaaS` (one word), `- Unit: €`,
  `- Target: 100,000` and `- Target Q1: 20,000` to Q4, `- Actual Q1: 5,000`, `- As of: 2027-01-31`, and where needed
  `- Counting: latest` (a level: the year is the latest quarter, not the sum), `- Direction: at most` and `- Note: …`;
  the year comes from the title (`# Goals 2027`). A task pays into a goal with `🎯 SaaS` after its title (several with
  commas), set in the task's window or in the file; a tap on a goal filters the board, "Without a goal" shows the rest. The view "Matrix" shows
  the open cards by the Eisenhower quadrant written after the title: `🧭 A` important and urgent, `🧭 B` important, `🧭 C`
  urgent, `🧭 D` neither; set it by dragging, in the task's window or in the file. Cards without one stand under "Not
  sorted in". A quadrant outranks the priority, which then only orders the cards within it. Opening a chat reads its notifications; a kind set
  to off makes none. Sent directly from your machine:
  Web Push/VAPID to browsers (on iPhone only from the installed PWA), APNs and FCM to the mobile apps
  (`mobile/README.md`).
- **Messages while a bot works.** On Claude a message (typed or spoken) goes into the running job, as in the
  terminal: the bot reads it at its next step and takes it into its plan; the chat says so. "Afterwards" next to the
  input field queues it behind the job instead. Jobs of other bots, routines, group chats and the other engines queue as before.
- **Activity.** Tool calls as expandable rows with result and duration; the list shows what a bot is working on.
- **Usage.** Five-hour and weekly window of the subscription; Codex limits are shown separately.
- **Routines.** Scheduled prompts (daily, weekdays, weekly, hourly or cron) on the bot's page: a row each with when
  it runs in words ("weekdays 8:00", "every 2 hours"), the next run and a switch to pause it. Opened, a routine shows
  its instruction, "Run now", "Edit" and the last 20 runs with start, duration, status and the reason of a failure;
  "Show in chat" jumps to the answer. The runs travel with the routine to your other machines. "Edit in chat" starts
  a request to the bot in the composer; the bot changes or creates its own routines itself (`set_routine`, with a
  line in the chat), never another bot's. A routine can wake its machine (`docs/running.md`, "Machine settings") and
  shut it down afterwards; that stays the user's choice. If the machine was off at the due time, the runs show "missed";
  a routine can make up for such a run the same day and try a failed one once more (both off by default).
- **Settings by a bot.** A bot that sets something up for you (a relay on a server, a key, pushing from a container)
  enters it in the settings itself: `get_settings` shows them, `set_settings` changes the account's, those of the
  machine it runs on and the relay (claim with the setup code, leave, book). Harmless values are saved at once with a
  line in the chat; approval levels, push preview, git pulls, sign-ins, engines, shutdown, folders, keys and the relay
  show a card with "Apply" and "Not now" first. A key never passes the model: the bot names a value of its vault or a
  `.env` or key file in its folder. On a card too: adding or removing an allowed folder of its machine
  (`allowed_folders`, written to `ALLOWED_ROOTS` and in force at once) and a new account (`create_account`, made by your
  device when you apply it, never an admin), and the name and picture of the account the bot works in (`set_account`; the
  card shows both, your device changes them). The user name, people, devices and other accounts stay with you.
- **Webhooks.** A routine can also start from outside: switched on in its editor, it gets an address
  `<relay>/hook/<token>` to copy, and a POST there (GitHub, Forgejo, n8n, a script) starts it, with a schedule or
  without one. By default the bot only learns that the hook was called and fetches details itself; with "pass the
  content on" it gets the call (event, body), which the relay then sees as it passes through. Calls can be required to
  be signed (GitHub, Forgejo, Gitea, GitLab) with the routine's key; calls during a run, or within a minute of the
  last, start one run together. The relay answers 202 when the run starts or its machine is being woken, 503 when the
  machine is off. The address only works from outside with a relay on a server (`docs/internals/webhooks.md`).
- **OpenFolk as an MCP server, for voice assistants.** Claude and ChatGPT can talk to the lead of your bots from their
  own voice mode: Setup › App › "OpenFolk as an MCP server" gives you an address to add there as a custom connector; the
  sign-in asks in OpenFolk whether the assistant may in. It can give the lead jobs, fetch what is new, say who is
  working, stop a bot and pass on your answers to approvals, questions and points for you to do. By voice an approval
  counts only for that one step, and "Approvals by voice" switches them off per assistant; changes to settings and
  accounts stay in the app. The conversation, with every decision made this way, is kept in a chat of the lead's own.
  Off by default, needs a relay on a server; the calls pass through it unencrypted (`docs/internals/remote-mcp.md`).
- **Slash commands.** In a bot's chat on Claude, "/" at the start of a message lists Claude Code's commands for the
  bot's folder: your own (`~/.claude/commands`, skills), the project's (`.claude/commands`), plugins' and a few
  built-in ones such as `/compact` and `/context`. Claude Code runs them as in the terminal. A message that starts
  with `/name` goes to the bot exactly as typed, without the quote or group chat note OpenFolk otherwise puts in front, so
  this also works in group chats and in routines. Codex and the other engines get no list.
- **Group chats.** "New bot, group chat or chat" → "New group chat": several bots in one chat, the participants ticked by section, with a name and a picture (uploaded or "Create with AI"); `@id` addresses one bot, `@all` everyone. Bots can
  hand over to each other with @ (up to four hops per message).
- **Sections.** "New bot, group chat or chat" → "New section" adds a section to the chat list, a heading that sorts bots and group chats (not a
  folder on the disk; that is the bot's working folder); a bot or group chat goes into one from its menu ("Section") or
  its settings. A tap on the heading folds the section, a long press renames, moves (up, down) or deletes it. With a
  mouse a bot or group chat is dragged onto a section's heading (onto "No section" to take it out), and a section onto
  another to take its place; the order syncs like the sections. Running bots and unread answers sit at the top of the
  list meanwhile, whatever section they are in, unless the section keeps its bots ("Keep its bots in the section" in
  its menu); sections sync like bots. The switch in the row below the search ("Sections" / "Chats") lists every
  chat on its own by its last action instead, without any heading: a bot's further chats as rows with its picture, the
  section after the role; "Unread" next to it shows only the chats with something unread, in either order. Each device
  keeps both. Asked to, a bot sorts the list itself with `set_folder` (bots and group chats by
  id or name, a new section is created, inside another one if you like) and shows it with `list_folders`; its chat says what it moved.
- **Bot to bot.** With `message_bot`, `list_bots` and `list_conversations` a bot gives another bot a job, or a
  specific chat (also another one of its own, say from brainstorming to coding), also on another machine.
  The call returns at once, and the result comes back into the chat that gave the job by itself, however
  long it takes: the bot there carries on with it and you get a notification. The reply names the bot and the
  chat that answered and quotes the job; "Open chat" below it leads there. A bar above the input says whom the
  chat waits for since when; a tap opens that chat, and "Stop waiting" or "Cancel job" end it. Open jobs survive a
  restart, a job to a sleeping machine goes out once it wakes, and a result for a sleeping machine waits on the
  target's machine. Loops are refused. Which bots a bot can reach is set in its settings under "Can give jobs to"
  (all, selected or none, each with all its chats); group chats are not limited by it.
- **Missions.** Mission Control (Settings › Missions) gives a team of bots a long-term goal it pursues on its own. The
  builder turns a goal in plain words into a proposal (success and abort criteria, a team with portraits and one
  supervisor, milestones, risks, autonomy, approval rules, budget, guardrails, a schedule) that you edit before anything
  is made; new bots get the mission's folder and a section of the list of their own. The supervisor runs the mission in cycles,
  each one turn in its mission chat: it plans tasks, delegates them as jobs to the team, checks results and records its
  decisions with reason and data. A result, your decision, a report of the team or the schedule starts the next cycle;
  nothing waits inside a turn. Four autonomy levels decide what asks you first (from every delegation at level 1 to
  only changes of limits at level 4); from level 3 on the team's bots work on mission tasks without the approval cards
  of their own level (secrets and the guardrail file stay refused); budget, autonomy, rules and guardrails change only in the app, never through a
  bot. One cycle per mission at a time, two minutes between cycles, the budget checked before each, three failed cycles
  block the mission, and the kill switch stops cycles and delegated jobs until you resume. The mission page shows goal,
  progress, the team at work, the tasks with who gave them to whom, your open decisions, the log, the resources and
  the figures of the project. OpenFolk knows no field of work: what a mission does lives in its folder. The project
  reads its limits from `.openfolk/mission.json` (written by the backend, refused to bots, put back if changed) and
  reports figures in `.openfolk/metrics.json` (`kpis`, `series`, `tables`), which the page shows as tiles, charts and
  tables. Vault entries attached to a mission reach every team member as environment variables; what the team
  obtains itself (accounts, mailboxes, API keys) it puts into the vault with `vault_store`, never into a chat. On the
  website of such an account the team made itself, every team member works in its OpenFolk browser without approval
  cards (signing in, settings, keys, limits), also outside a task and while the mission is paused, noted in the
  mission's log; ordering and paying there still ask, and accounts you attached keep asking. When it
  registers somewhere it gives only the mission's registration profile (the business identity you set in Setup › Bots › Missions, or a bot sets for you with
  `set_settings`); private data,
  ID documents and payment stay your step. The frame itself the team cannot change, only propose: a finding that a
  criterion is unreachable or a limit too tight comes to you as a card, and "allow" applies the proposed change. Within
  its frame the team grows and equips itself: the supervisor adds bots (`mission_add_member`), any member adds MCP tool
  servers to the project (`mission_add_tool`), both asking you up to autonomy 2.
- **Putting things online.** Settings › "Hosting" keeps the places bots may deploy to: Hetzner Cloud, a Coolify, GitHub
  or Forgejo, Hetzner DNS or Cloudflare, All-Inkl, with limits per target: orders that cost never, ask each time or free
  up to a monthly budget, and whether deleting asks. The token stays with OpenFolk; a bot reaches the provider only
  through the gate on its own machine (`OPENFOLK_HOSTING_<NAME>_URL` as the API address, no token), which puts the
  token in, works out the price, asks you on a card in the chat before anything costs or is deleted and keeps a log of
  what it ordered: the budget counts only orders through OpenFolk. One bot is the account's **cloud agent** (choose one
  of yours or let OpenFolk make one); it gets the hosting skills (Hetzner server with Coolify, app from a git
  repository, DNS record or `sslip.io`, health check) in its folder, and the other bots give it jobs like "put <repo>
  online". The first run takes 15 to 25 minutes; it ends with a result card and a link that answers 200.
- **Chats with people.** "New bot, group chat or chat" → "Person" opens a chat with someone on the same relay, a team member or a customer
  (see Accounts). Text, files and voice messages go both ways, with notifications, unread, favorite, mute and search
  like any chat. "Like" in the ⋯ menu of a message the other person wrote puts a heart on it that both of you see;
  "Unlike" takes it back. A bot with "Hand over to" set in its settings gets the tool `hand_over`: it sends that person its
  summary, they get a notification, and the user gets a "Continue with …" button in the bot's chat. Bots do not read
  the chats between people. "Block" in the chat's menu stops their messages and yours until "Unblock".
  A bot can send such a person a card with options (`ask_person`), which you approve in full first. An option can carry
  an instruction for one of their bots; it runs there only after they chose the option and the bot. The choice comes back
  to you and your bot, the bot's result only once they release it on the card.
- **Likes.** "Like" in the ⋯ menu of a bot's answer puts a heart on it. The bot does not answer the like; it hears of
  it with your next message in that chat, together with a reminder of the answer, and may keep what you value in how it
  works as knowledge ("workstyle"). Not in group chats, where the next message may go to another bot.
- **Reporting.** "Report" in the ⋯ menu of a bot's answer or a person's message sends it with a reason to the admins
  of the relay, into your chat with them. On a relay without another admin, it goes to the app's publisher, the
  OpenFolk team, through the push service of openfolk.app; the mail to support@openfolk.app (also under Settings ›
  About) is the second way.
- **Files.** Attach, paste or drop files; images and PDFs go straight to the model. Bots send files with
  `send_file` and make pictures with `make_image` (the image model of the shared settings, your own key). Pictures show in the chat (also those a bot sends, fetched from its machine) and open large with a tap;
  videos (MP4, WebM, MOV) and audio files such as MP3 play in the app. Files go through the relay end-to-end encrypted, up to 20 MB each.
  Secrets (`.env`, keys) and the backend's data are never handed out. The folder icon in a bot's header shows its
  working folder as a tree (a page on the phone, a panel on a tablet, a column next to the chat on a wide screen); a
  file opens in the main area, text and Markdown are edited there and save by themselves, and the row menu creates,
  renames, deletes and uploads. A file the bot changed meanwhile asks before it is overwritten. Asked to, a bot sets its own
  profile picture from an image in its folder with `set_avatar` (PNG, JPEG, WebP or GIF up to 300 KB) or makes one with
  `make_avatar` like the editor's "Create with AI" (a photo, only with the image model's key); its chat says
  so, and the editor puts another one back.
- **Knowledge.** Bots build a memory of single facts with `remember_fact` and related tools, scoped to the bot,
  its folder, a group chat or everyone. Only an index goes into the system prompt; the bot reads the full text on demand.
  A folder's facts lie in the folder itself, one Markdown file each under `knowledge/` with an `INDEX.md` that the folder's `AGENTS.md` points to,
  so any engine or tool can read them and git carries them between machines; whether they are committed is up to you.
  The knowledge of everyone can live the same way: with a "Folder for the knowledge of all bots" in the machine's
  settings (main account), it lies in that folder's `knowledge/`, shared with the bots working right there, and the
  machines still sync it, so bots elsewhere keep it. Facts link to each other with `[[name]]`; the block "Knowledge" of the bot's page searches them, shows the links both
  ways and how often and when each fact was read. "Import memory" there brings over what ChatGPT, Claude or another
  assistant knows about you: copy its prompt into a chat there, paste the answer (a JSON list of facts) back, and the
  bot's machine reads the facts into the bot's own knowledge, without a model and without running anything in it;
  facts that look like a key and names already taken are left out.
  With `search_history` and `read_history` bots also search the earlier messages of all chats on their machine
  (never the tools' output), so "what did we decide about the deploy?" gets answered from the chat where
  it was decided. Other knowledge (wiki, Notion, Confluence) comes in through the MCP servers you connect.
- **Documents.** A machine can have a documents folder (Setup › Machines): a local folder your cloud service keeps in sync, so
  every service works and OpenFolk needs no credentials. A bot reaches it only with a right of its own in its settings, "read" or
  "read and write"; deleting there always asks. Its commands find it as `$OPENFOLK_DOCUMENTS`. What a bot reads goes to its AI
  provider. Best effort, not a sandbox: a program the bot writes itself runs with your rights.
- **Voice messages.** Recorded in the browser, transcribed locally with faster-whisper on the machine that runs
  the bot (`local/tools/transcribe.py`; model and language in the settings). Set per device, the microphone dictates
  instead: the text field stays usable while recording, the checkmark writes the text where the cursor was, and the
  message goes out as text with the send button. Which microphone records is set per device under Setup › Voice, and in the desktop app on Windows whether music on the computer pauses meanwhile. For a dictation Whisper gets the bot's name, folder and repository as hints. This is the only part in Python and optional:
  "Set up voice messages" in the machine's settings installs it, on Windows and macOS with Python where that is missing
  (`local/tools/requirements-voice.txt`, also by hand), with the CUDA libraries where there is an NVIDIA card, and
  loads the model: about 1.6 GB for the default `large-v3-turbo` (without a graphics card `small`, about 0.5 GB). A
  Python that has faster-whisper already is used as it is. The same environment reads answers aloud with Piper
  (`local/tools/speak.py`): free and offline, a male and a female voice per language (German: Thorsten and Kerstin),
  loaded by the setup or with the first use; a little flatter than the cloud voices.
- **Microphone test.** On a phone, holding the microphone shows two buttons: the voice conversation and the microphone test
  (with a mouse: Setup › Voice). The test shows the level live with the mark from which you count as speaking, says whether
  you are too quiet or too loud, and shows what the speech recognition of the bot's machine understood, with the recording
  to listen to. Nothing goes to a bot or into a chat.
- **Voice conversation.** The button next to the microphone opens a page where you talk with a bot hands-free: the
  recording goes out by itself after a pause, the transcript and what the bot is doing are shown, the answer is read
  aloud sentence by sentence while the bot still writes it (a code block once it is closed) and the microphone opens again. A tap on the picture sends
  at once or stops the voice; the bot is asked to answer briefly, in spoken language. In the app the dialog runs in
  the bot's conversation "Voice conversation" on a fast model (Sonnet) with fresh context: the first message gets the
  last messages of the main chat, heavy work (code, longer research, earlier decisions, "think it through") goes to
  the main chat on the bot's own model with all its context, and when the dialog ends, what was said goes along with
  the main chat's next message. "Voice conversation on a fast model" in the settings on the bot's page switches this off for a bot;
  bots on another engine than Claude talk in their chat as before. The page keeps the screen on
  where the browser allows it; in the background it pauses and reads a waiting answer when you come back. Bot chats
  only, and it needs voice messages set up on the bot's machine.
  With "OpenAI Realtime" in the settings (and an OpenAI key) the conversation runs like ChatGPT's instead: OpenAI's
  `gpt-realtime-2.1` (or the cheaper mini) listens, notices the end of a sentence and lets you interrupt; it passes
  every request on to the bot and speaks the bot's answer. Your voice then goes to OpenAI and costs a few cents a
  minute; the key stays on the machine, which opens the connection.
- **Forwarding.** "Forward" in a message's ⋯ menu hands it to another bot, chat, group chat or person: the chosen
  chat opens with the message above the input, you add a few words or none and send it. The bot gets the whole message
  and where it came from. In the chat the forward shows a few lines; a tap opens the whole text in place, the line
  "from …" below it leads to the chat it came from.
- **Read state, favorites, pinned messages** are synced across all devices and machines.
- **A column next to the chat on wide screens.** From about 1320 px the bot's page, its folder tree, its tasks
  and its open changes open as a panel over the chat; a click beside it closes it. The pin on its top pins it as a column
  next to the chat that stays, follows the chat you open and is switched by its tabs or the icons in the chat's head;
  a second tap on that icon folds it away. Narrower, the three open as a panel over the chat (tablet) or as a page (phone).
  Its tab "Tools" (admins only) holds the terminal and the browser, and for a bot with a dashboard on the net
  (an https address in its settings) that page in a frame, signed in by a one-time link from the bot's machine
  (`docs/internals/dashboard.md`). "Terminal" runs shell commands in the bot's folder on its machine: PowerShell on Windows, the
  shell elsewhere, one command at a time without input to it, the output streamed and vault values blacked out; a `cd`
  carries over to the next command. Saved commands stand as chips above the field on every device of the account.
  "Browser" shows the bot's own browser live from its machine, to click and type in: a sign-in
  the bot cannot do (a password, a code from an app, a captcha), also from the phone, with a field below the picture
  for the phone's keyboard. The bots of a machine share one browser there (Chrome, Edge or Chromium), each in its own
  tabs, and its sign-ins stay; a bot can keep a browser of its own; a Claude bot's Playwright tool works in the same browser. A switch in the machine's
  settings turns it off; `docs/running.md`, "The bots' browser". A Claude bot that needs you there writes the link
  "Open the browser", and an approval card of its browser tool has "Show the browser": both open the tab on its browser.
  An empty browser shows the website of the bot's folder (a dev server running from it, a built site, or the address
  under "Website in the browser"); the button "Website" brings it back.
- **Command palette and shortcuts.** Ctrl+K (Cmd+K on a Mac) opens a palette over everything: bots, group chats, people,
  chats, routines, the settings' sections and actions (new bot, new group chat, settings, status, waking a machine
  that is off), plus the messages of the last four weeks ("Search older messages" goes further back) and attached
  files by name; a hit opens the chat at the message. Further keys: Ctrl+N new bot, Ctrl+Shift+N new group chat, Ctrl+F
  search in the chat, Ctrl+1 to 9 the n-th chat of the list, Alt+Up/Down the previous or next one, Ctrl+[ and Ctrl+]
  back and forward through the chats opened, Ctrl+I the input field, Ctrl+Enter send from anywhere, Ctrl+B hide the
  list, Ctrl+, the settings, Ctrl+/ the overview of all keys; while a voice message records Enter sends and Esc discards it; Settings › Keyboard shortcuts gives any command a key of your own, also the microphone, reading aloud, stopping the bot and the tabs of the chat menu. A browser tab keeps Ctrl+N, Ctrl+Shift+N and Ctrl+1 to 9
  for itself; the desktop app has them all and lists them in its menu "Go". The search above the list does the
  same on every screen: one field finds agents, messages, files and routines at once, grouped by kind with the agents
  first; messages there too from the last four weeks first, newest first.
- **Tabs.** Floating at the bottom of the list: Bots, Repos (open changes of all bots, with a badge), Missions (with
  the number of decisions waiting for you), Status
  (the machines with their bots, engines and backend, waking and shutting down, the plans' quota with the 5-hour and weekly windows, a separate one for Fable, and when
  each resets) and Settings.
- **Open changes.** Uncommitted files and unpushed or unpulled commits of the git repos in a bot's folder, with
  commit-and-push or pull per repo. "Will be pushed" lists the commits a push sends; a tap shows a commit's files, a tap
  on a file what changed in it. The backend also reports when it runs outdated code and offers a gentle restart,
  which waits until no bot is working; while it waits, the hint names what holds it up and "Restart now" restarts at
  once, aborting the running jobs after a question; only a running commit and push finish first. What you asked a bot for
  yourself goes on by itself after a restart or a crash, once: the bot first checks which of its last steps took effect.
  Pushing needs credentials the backend reaches without a terminal (`docs/running.md`, "Git access").
- **Repos stay current.** On start, after waking, every quarter hour, when another machine pushes from the app and
  before a bot's job (at most every three minutes), the backend fetches the repos of its bots and fast-forwards them.
  Open changes are no obstacle as long as the new commits touch other files; commits of its own or changes to the same
  files are. It never merges, rebases or resets, and leaves a repo alone while a bot works in it; what it cannot take
  over shows in "Open changes" with the reason, and once as an alert in the status tab with "Have the bot bring it up
  to date", which puts that job into the bot's chat for you to send. With "Webhook for pushes" in the settings, GitHub,
  Forgejo or GitLab tell the machines about a push at once. A switch in the settings turns all of it off.
- **VS Code and terminal.** Lists sessions you ran in VS Code or with `claude` in the terminal in the bot's
  folder (the last section of the panel "Chats" in the chat menu), follows them
  live and branches them into a chat. "Machine sessions" in the "+" menu lists them
  for every folder of each awake machine, newest first; "Continue here" there takes the bot whose folder holds the
  session. Codex threads from its VS Code extension and CLI are listed too; continuing one runs the chat on
  Codex and needs the ChatGPT sign-in (with an API key the bots keep their threads apart). Cursor, Copilot,
  Antigravity, OpenCode, Hermes, Qwen Code and Goose have no list of their sessions to read. The other way round, "Open this chat in the IDE",
  "… in a terminal" and "… in Claude Desktop" above that list hand a chat's session to its machine: an IDE with Claude Code's extension (VS
  Code by default; Cursor, Windsurf, VS Code Insiders or VSCodium chosen in the settings of the machine, the button then
  names it), a terminal with `claude --resume`, or the Code tab of the Claude Desktop app where it is installed
  (`claude --desktop --resume`, needs the Claude subscription; the same session, not a copy); `HANDOVER_IDE` and `HANDOVER_TERMINAL` in the `.env` set other
  commands and win over the choice, the settings of the machine turn either off. A backend
  without a desktop (a Windows task in session 0, a Linux service) cannot open windows; the desktop app, running in the
  signed-in session of that machine, opens them for it.
- **Several machines.** The same backend runs on every machine; bots exist once. Every bot lives on one machine
  and works in a folder there; while that machine sleeps, the bot sleeps and the app offers to wake it. Every machine
  has a folder for bots (its settings, "Default folder for new bots", chosen with the folder picker; the first allowed folder unless chosen), and a bot's machine
  writes down where the bot lives below it, with its repository. Moving a bot is a tap on the other machine on the
  bot's page, nothing else: the bot goes to the same place below that machine's folder for bots, the repository is
  cloned there if it is missing, a folder without one is created, a sleeping machine is woken for it, and the sessions
  come along with full context. Only when that place is taken by something else, or the folder lies outside the
  allowed folders, the app asks for folder and repository. Work that is not on the git server yet (uncommitted changes,
  new files, unpushed commits) comes along by itself, end-to-end encrypted through the relay, without a push; the new machine applies
  what fits cleanly and parks the rest in the repo's `.git/openfolk-work/`.
  A further chat can also move alone ("Only this chat" at the machine chip of the composer): the bot then works on two
  machines at once, the main chat, routines and tasks stay where they are. It needs a repository with an origin, and
  uncommitted changes stay behind.
- **Deleting a message.** "Delete message" in the menu of a message of your own removes its text and attachments for good, on all your
  devices and machines and, in a chat with a person, on their side. What a bot has read stays in its session, so change a
  password or token that was in it.
- **Presentation mode.** For screen recordings: Setup → App → "Presentation" hides chosen sections, single bots and group chats, and the
  people, everywhere in the app on this device; the menu behind the logo switches it. Other bots may still name them in their chats, and notifications still arrive.
- **Settings.** Language, theme, notifications, devices and security; per device whether the microphone sends voice
  messages (the default) or dictates into the input field, and whether the answer to a voice message is read aloud
  by itself once it is done (on by default). Shared by all machines: the AI services (the API
  keys of OpenAI, Google Gemini, ElevenLabs and Inworld as a list; the last two only read aloud), the vault (credentials for the bots' work, see "Security"), the image model for profile pictures, how the voice conversation runs (in the app or over OpenAI Realtime), the voice for reading answers aloud (with a key of Gemini, ElevenLabs or
  Inworld its voice, in that order, else the bot's machine where voice messages are set up, otherwise the device's own; with a cloud voice the text goes to that provider), the language of voice messages, what app
  notifications show, keeping the repos current, and the explain mode (off by default: switched on, every bot says
  before a change in two or three plain sentences what it is about to do and why, afterwards what is different and how
  to check it, and explains technical terms the first time; it still works on its own; the notes stand apart from the chat, behind a
  button in its head), and OpenFolk's recommended rules (ways of working every bot gets in its system prompt, each
  with a switch, all on by default: tick off what is done in other tasks of the tasks.md too, check whether something
  exists before building it, mind other chats working in the same folder, estimate effort for work with AI; the user's
  own RULES.md and instructions come first). Per machine (main account only): the AI providers that run there, each on its subscription or a key (first in "AI services", the top block),
  shutting down with its countdown and
  what happens after wake routines, automatic sign-in, "Open in the IDE / in a terminal", the speech model. A browser
  only learns whether a key is stored; keys travel to the other machines only end-to-end encrypted. What runs
  commands or draws a security line (scripts, commands, allowed folders) stays in the `.env`. "About" at the end lists
  the desktop app's version, the web app's protocol version, the relay's version and address and, per connected
  backend, its version, protocol version and start. When the relay is older than the app or a backend, the status page
  says so above the machines.

## Cost control

OpenFolk sells no tokens: every engine runs on your own subscription or your own key, on your own machine. What it
adds is a view of what the bots use and a few limits that hold without anyone watching.

- **Your subscription first.** The status tab shows how much of the 5-hour and the weekly window of Claude and Codex
  is used and when each resets; a notification tells you when a limit is reached.
- **A cap on the API key.** With subscription and key together, bots use the subscription until it reports its limit
  and continue on the key until the limit resets, at most up to a daily and a monthly amount you set (e.g. a Team
  plan's monthly API credit). The job the limit stopped runs again; without a key, the chat carries on by itself after
  the reset.
- **A budget per mission.** A mission has a token budget, checked before every cycle, and a separate budget for real
  money. Only you change them in the app, never a bot, and the kill switch stops everything until you resume.
- **Usage per bot.** Tokens and cost per bot and month, split by what caused them (chat, routines, jobs from other
  bots, missions), with the most expensive jobs of the month. Only numbers the engines report, never estimates.
- **Where a bot gets lighter.** The base load every job carries before the bot does anything, split into the parts
  of its system prompt and its MCP servers.
- **A smaller model where it is enough.** A routine can run on a smaller model than its bot. When a routine or a bot
  works lightly on a large model for a while, OpenFolk suggests the next smaller one; it never switches by itself.
- **A saver mode per chat** and a weekly report by a bot of your choice, which costs nothing in a quiet week.

A budget per bot and per area of the list is not there yet.

### Several Claude sign-ins

Every OpenFolk account signs in to Claude with its own plan, on every machine apart: a second person with an account
of their own runs their bots on their own seat, never on yours. Their limits, the status tab's bars and the log of
the 5-hour windows (`get_usage`) are counted per account, and per sign-in.

If you have more than one plan of your own, say a personal plan and a Team seat, add the further sign-in in Setup ›
AI services › Claude sign-ins: run `claude setup-token` in a terminal signed in to that plan and paste what it prints.
The token stays in a private file of your account on that machine and never goes back to a browser. Every sign-in
there must be your own: a Team seat may only be used by the person it is booked for, so another person's sign-in
belongs in their own account; OpenFolk never moves to a sign-in of another account.

When Claude reaches a limit, the ways on come in this order:

1. **Your next free sign-in**, only with "At a limit, move to my next free sign-in" switched on (off by default). The
   job the limit stopped runs again there in the same session, and the chat says which sign-in runs now and why; once
   the first one's limit is reset, the bots go back to it and the chat says that too. A sign-in that would go on on
   paid usage credits counts as at its limit while another of yours is free, so the credits come after your sign-ins.
2. **The usage credits** of the sign-in (a Team seat's "extra usage"), once no sign-in of yours is free: Claude goes
   on on them by itself where your organisation allows it. The status tab shows when that happens and this month's
   sum at API prices, or why it did not (used up, not allowed for the seat); the cap is set at Anthropic.
3. **The API key**, with its daily and monthly cap: the machine's key for its owner (Setup › machine › Claude
   "Subscription and API key, by rules"), for any other account a key of its own in Setup › AI services › Claude
   sign-ins. Another account never uses the machine's key.

Without any of them the chat waits for the reset and goes on by itself.

### Several ChatGPT sign-ins (Codex)

Codex works the same way with ChatGPT plans. In Setup › AI services › ChatGPT sign-ins (Codex), "Further ChatGPT
sign-in of your own" asks for a name and starts Codex's own device-code sign-in on the machine: open the link it shows
on any device, sign in there with your other ChatGPT account and enter the code. Nothing is pasted into OpenFolk; the
sign-in lives in a folder of its own on that machine, which shares the threads, skills, rules, default model and
`AGENTS.md` of your own Codex folder. The list names the ChatGPT account and plan of every sign-in and refuses the same
account twice. The same rule holds: every sign-in must be your own.

With "At a limit, move to my next free sign-in" on (off by default), a Codex job that hits the limit runs again on
your next free sign-in in the same thread, the chat says so, and the bots go back once the first limit is reset. On
the OpenAI API key (Setup › machine › Codex) the sign-ins wait; there is no rule-based mix of plan and key for Codex.

## For agencies: one closed space per customer

Whoever runs bots for several customers keeps them apart in one of three ways, from light to strict:

- **An account per customer** on your relay: its own bots, chats, knowledge, devices and its own sign-ins to Claude
  and Codex, so subscriptions and usage stay apart. You tick which machines the account runs on, and "Customer:
  chats with the admins only" lets a customer reach their team and no other customer.
- **A relay per customer:** each relay keeps its own machines, accounts, devices and its own end-to-end key. The
  apps are signed in to several relays at once and show the bots of all of them in one list, with the relay's name as
  a badge.
- **The customer's own computer:** you prepare the account and its bots and send a link; the bots run on the
  customer's machine with the customer's subscription. Your bots, chats and machines never reach that computer, and
  its chats never reach yours.

In every case the relay only forwards what it cannot read and stores no messages, and the sign-ins to the AI
providers never leave the machines. Details are under [Accounts](#accounts) and [Security](#security); what accounts
on one machine share is named there too.

## Layout

```
openfolk/
├── shared/protocol.ts   frames web app ↔ relay ↔ backend, PROTOCOL_VERSION
├── local/               backend on your machine (Node 22 runs the TypeScript itself)
│   ├── src/agent.ts     bot management: frames, groups, approvals, routines, push
│   ├── src/bot-tools.ts the bots' own tools: other bots, files, knowledge, history
│   ├── src/frames.ts    checks every frame of a web app or app before the backend acts on it
│   ├── src/push*.ts     Web Push, APNs (iOS) and FCM (Android)
│   ├── src/session.ts   one session per bot: queue, approval hook, tool results
│   ├── src/codex.ts     OpenAI Codex engine; src/acp.ts ACP engines (Cursor, Copilot, Antigravity, OpenCode, Hermes, Qwen Code, Goose)
│   ├── src/i18n.ts      backend texts in English and German
│   ├── src/migrate.ts   upgrades stored data on start
│   ├── tools/           commands for users: pairing, claim, engine sign-in, voice, the Windows task
│   └── data/            not versioned: bots, groups, routines, history, knowledge, uploads, keys
├── relay/               relay server and Dockerfile (compiled with tsc for the image)
├── webapp/              UI without build step (ES modules in js/, i18n/*.js, chat.css, PWA)
├── desktop/             desktop app (Electron) for Windows, Linux and macOS around the web app
├── mobile/              iOS and Android apps (Capacitor) with the web app inside
├── extension/           browser extension (Chrome, Edge): the web app in the side panel, "Send to OpenFolk"
├── deploy/unraid/       Unraid template for the relay
├── tests/browser/       Playwright tests of the web app against a scripted relay and backend
├── scripts/             test runner, desktop bundle and smoke test, screenshots, a WebSocket test client
├── wake-agent/          one file for a Raspberry Pi at home that wakes the machines for a relay on a server
├── docs/                running.md, features.md, tailscale.md, README.de.md, architecture.svg, internals/ (architecture decisions)
└── AGENTS.md            read first when changing OpenFolk
```

The web app consists of ES modules in `webapp/js/` without a build step. `js/main.js` loads them all; `start.js`
(wiring events, start) runs last because no other module may import it, and code that runs at load time belongs
there only (`docs/internals/web-app.md`). Everything that
differs between browser, desktop and mobile apps (relay address, push, key storage, saving files, icon badge)
goes through `js/platform.js`. The modules are plain JavaScript with JSDoc types, checked by `npm run typecheck`
(`webapp/tsconfig.json`). UI texts live in `webapp/i18n/en.js` and `webapp/i18n/de.js` (same keys).

App, web app and backends update at different times, the mobile apps through the stores. `PROTOCOL_VERSION`
in `shared/protocol.ts` (with a copy in `webapp/js/core.js`) is raised with every change the other side cannot
ignore; the web app compares it with what the backends report and says which side needs an update. Backends
check incoming frames with Zod (`local/src/frames.ts`) and answer malformed ones with an error.

## Requirements

- Node 22.18 or newer and npm (not for the desktop apps, which bring their own).
- Claude Code CLI signed in with your subscription (run `claude` once), or an Anthropic API key in the settings of
  the machine (created at platform.claude.com/settings/keys; the machine asks Anthropic whether it is valid before
  storing it, which costs nothing, and use is billed against the Console account's credit). Please respect Anthropic's terms for subscription use; for automated or shared use the
  API key mode is the safe choice.
- Every provider signs in either with its subscription or with a key stored in the machine's settings under "AI
  providers": an OpenAI API key for Codex, a Cursor API key, a GitHub token with Copilot access, a Gemini API key for
  Antigravity. Keys from the environment (`OPENAI_API_KEY`, `GH_TOKEN`, `GEMINI_API_KEY`, …) are never passed to
  an engine. With its key Codex keeps a folder of its own in the data folder, so the ChatGPT login stays for
  switching back; Codex chats started before a switch begin a new thread. Providers switched off there are not
  started on that machine; a new installation starts with all of them off until you pick yours in the sign-in of the start view,
  except Claude when Claude Code is signed in on that computer already.
- Claude can also run on both: "Subscription and API key, by rules" uses the subscription until it reports its limit
  (or already Anthropic's warning before it), then the API key until the limit resets, at most up to a daily cap in
  US dollars. The turn the limit stopped runs again on the key. The other engines do not report their limit before a
  turn fails (Codex would also lose the thread on every switch), so they choose one of the two.
- Optional: Codex (`npx codex login`, ChatGPT subscription), Cursor CLI (`agent login`), Copilot
  (`npx copilot login`), Antigravity (`node local/tools/acp-install.mjs antigravity-acp`), OpenCode (free models
  without login, the providers may train on the data; other providers via `npx opencode auth login`; API keys in the
  environment are never passed to it), Hermes Agent (a Python program: `uv tool install "hermes-agent[acp,mcp]"`, then
  `hermes setup` for provider, model and key; `HERMES_BIN` if it is not on the PATH; OpenFolk never hands it keys,
  forces its approvals to "manual" and leaves its memory and the skills it writes in `~/.hermes`), Qwen Code (`npm install -g @qwen-code/qwen-code`, then
  `qwen` and `/auth`; `QWEN_BIN`) and Goose (its CLI from goose-docs.ai, then `goose configure`; `GOOSE_BIN`), both with
  provider, model and key from their own setup and made to ask before they act whatever it says, except for what you
  allowed for good in the program itself, Langdock (a personal
  API key or Model Gateway key from Langdock in the settings of the machine; the machine asks Langdock for the
  workspace's models before storing it; EU region; Claude models run on Claude Code with Langdock's address and the key,
  the others on OpenCode with Langdock as its only provider; without the Model Gateway only Anthropic's and OpenAI's
  models). An engine appears in the model list once its login is present; restart the
  backend afterwards. The Codex, Copilot and OpenCode CLIs come as optional npm dependencies (about 750 MB); `npm install --omit=optional` leaves them out for Claude-only use. The desktop app leaves all three out of its installer; where one is missing, the app downloads it first (Codex 170 MB, Copilot 100 MB, OpenCode 80 MB; the pinned version from the npm registry, checked against the lockfile's hash): Codex and Copilot when you sign in to them, OpenCode when it is switched on.
- Optional: an **OpenAI-compatible endpoint of your own** (Ollama, LM Studio, vLLM, LiteLLM, DeepSeek, Qwen, OpenRouter …)
  in the settings of the machine, "Own endpoint": the address, a key where the server wants one, and the models if its
  own list is missing or too long. Its models run on OpenCode with that endpoint as the only provider. Plain http only
  reaches a server on the machine or in your own network; a stored key is removed when the address moves to another server.
- Optional: the same with **Ollama** by OpenCode's own config, for several providers side by side: the model is then the bot itself, with OpenCode's tools
  and OpenFolk's approvals, and nothing leaves the machine. Add Ollama as a provider to OpenCode's own config on the
  machine that runs the backend, `~/.config/opencode/opencode.json` (in the backend container
  `/home/node/.config/opencode/opencode.json`, kept in its home volume, with `http://host.docker.internal:11434/v1`
  for an Ollama on the host; on Linux that name needs `extra_hosts: ["host.docker.internal:host-gateway"]` in the
  service and an Ollama listening beyond localhost, `OLLAMA_HOST=0.0.0.0`), and restart the backend; the models appear as "Ollama (local)/… (OpenCode)":

  ```json
  { "provider": { "ollama": { "npm": "@ai-sdk/openai-compatible", "name": "Ollama (local)",
      "options": { "baseURL": "http://127.0.0.1:11434/v1" }, "models": { "qwen3:14b": { "name": "Qwen3 14B" } } } } }
  ```

  Take a model that handles tool calls (Qwen3, gpt-oss, Llama 3.1 or newer); small models often fail at them. Ollama's
  default context of a few thousand tokens is too small for an agent's prompt: raise it with `OLLAMA_CONTEXT_LENGTH`
  (e.g. 32768) on the Ollama side. OpenFolk's own approval rules come on top of this config; it is not replaced.
- Optional: a host for the relay with HTTPS (any Docker host, e.g. Coolify, Fly, a VPS behind a reverse proxy),
  for your phone from anywhere and for several machines. Without one the relay runs inside the backend. The relay
  alone fits on the smallest VPS; with a backend in a container next to it take at least 2 GB of memory and 10 GB
  of disk (`docs/running.md`, "Server size").
- Optional: Node.js with npm for the bots and their browser automation, Python 3.9 or newer for transcribing voice
  messages. On a new installation the first steps ask for both, and the machine's settings install them with winget
  (Windows) or Homebrew (macOS); on Linux install them with your package manager.
- Optional for the mobile apps: Android Studio and/or Xcode, see `mobile/README.md`.

## Getting started

The desktop apps for Windows, Linux (AppImage, .deb) and macOS bring the backend along: choose "This computer only" and "Set up this computer" on
their first start, sign in to Claude Code when the app asks, and that is all (`desktop/README.md`). They come from
the [releases](https://github.com/OpenFolk/OpenFolk/releases) (direct links [above](#openfolk)) and update themselves
from there. Their first update check
of a day is counted anonymously on openfolk.app (daily totals per system, version and week of the first count, no IP, no identifier, public at
[openfolk.app/update/stats.json](https://openfolk.app/update/stats.json)); "Privacy" in the settings switches that off. From source:

```sh
git clone https://github.com/OpenFolk/OpenFolk.git openfolk
cd openfolk
npm install
npm start
```

That is the whole setup on one computer. Without a `.env` the backend runs the relay inside its own process on
`http://127.0.0.1:8787`, generates every key on its first start (`local/data/`) and opens the web app in the browser
with a pairing link, which signs the browser in and hands it the end-to-end key. Until an AI provider is ready, the
start view next to the list (on a phone the top of the list) asks which AI providers it runs (a new installation starts with none, you
tick your own; with Claude Code signed in on that computer already, Claude is on and the question skipped) and
whether it is signed in to one (Claude Code with your subscription in the browser the app opens on that computer, a
terminal there when the backend runs without a desktop, or with an Anthropic API key typed into the step; Codex and
Copilot with a device code that you enter on any device), the first bot and the
pairing of your phone. Each step ticks itself off. Without a subscription or key at hand, "Try it without signing
in" switches on OpenCode's free models, which need no sign-in (their providers may train on the data); the first bot
then starts on OpenCode, and Claude can be added later.
`?chat=<id>` opens a chat directly. The UI follows the device's language: German on German devices, English
everywhere else; change it in the settings.

```sh
npm run pair                               # pairing link and QR code for one more browser or phone (15 minutes, once)
node local/tools/e2e.mjs password          # the web app's password, only needed without a pairing link
npm run cli -- --new /path/to/project "Helper"   # create a bot in the terminal
npm run cli -- helper                            # chat in the terminal; /new, /stop, /exit
```

The pairing link carries the end-to-end key, so the backend shows it only in an interactive terminal, never in a
log file; started as a service or container it prints how to get one instead.

### Which setup fits

| You want | Setup | Section |
| --- | --- | --- |
| to try it, or work at this computer only | the desktop app ("This computer only") or `npm start` | above |
| your phone from anywhere, push, waking sleeping machines | a relay of your own on a server, the backend on your PC | `docs/running.md` |
| the same without a server of your own | "Book a relay" in the desktop app: a relay of your own at openfolk.app, €9 a month | below |
| bots that run while your PCs are off | relay and backend together on a server (`docker-compose.server.yml`) | `docs/running.md` |

Every setup keeps the same rule: the relay only passes encrypted frames through. Sessions, history and the logins
of the AI providers stay on the machines that run the backend.

**Booking a relay** is the one paid part, an offer of Flowdesk GmbH to businesses only, worldwide (€9 plus VAT): in the desktop
app, Settings › Devices and security › "Book a relay". The payment page opens in the browser; once paid, the backend
takes over a relay of its own at `<name>.relay.openfolk.app` and moves there by itself, and the app shows the QR code
for the phone. The relay runs the same open-source image as any other and sees only routing. "Manage subscription"
and "Cancel" sit at the same place; "Back to the built-in relay" returns at any time. Anyone who builds or ships
OpenFolk can switch the offer off (`RELAY_SHOP_URL=off`) or point it at a shop of their own.

## Running it permanently

For your phone from anywhere, push and machines that wake for their routines, run a relay of your own on a server
(`ghcr.io/openfolk/openfolk`, Docker Compose, Coolify, Unraid) and claim it with the setup code from its log: in the
app (settings → "Devices and security" → "Move to a relay on a server"), where the backend moves over
and the page follows it, signed in there; or in the terminal with `npm run claim`. The desktop app joins a computer to
that relay with the link from "Add machine" (the field "Invitation link" on its setup page), or by a QR code on its
setup page that a signed-in phone scans, and, on Windows and Linux, runs its backend
without signing in ("Run without signing in" in the tray menu). Backends from a checkout start with their machine (a
scheduled task on Windows, a systemd user service on Linux) or run as a container that never sleeps (`ghcr.io/openfolk/openfolk-local`);
`docker-compose.server.yml` puts relay and backend on one server (`docker-compose.coolify.yml` in Coolify), and its
first device signs in with the code the backend prints to its log, or with one set beforehand (`FIRST_DEVICE_CODE`)
for someone who starts with nothing but a phone. Waking (Wake-on-LAN, your own command, a wake service) is set on the relay, shutting down
and restarting on each backend.

All of it, step by step: [docs/running.md](docs/running.md), in German with a five-step guide for a relay of your
own in [docs/README.de.md](docs/README.de.md) ("Dauerbetrieb"). The `npm run …` commands there belong to a checkout
of the source; the desktop app does each of those steps in its own interface (the relay from the settings, devices
and machines from the settings, restart and "Run without signing in" from the tray) and keeps its `.env` in the app's
profile folder. Which folders bots may use (`ALLOWED_ROOTS`) and how git pushes without anyone to answer a prompt
(tokens, SSH keys) are explained there too.

## Accounts

One relay and its machines can serve several people or roles: you at work and at home, a colleague, one account
per customer. Each account has its own bots, chats, knowledge, devices and its own sign-ins to Claude and Codex, so
subscriptions, limits and usage stay apart, and of the others it sees only the names and the chats with them. Whoever set up the relay owns the
main account; nothing changes until a second one exists.

- **One list, one "Add":** settings → Accounts is one list grouped by relay: every account this device is signed in to
  (the active one marked, the others with switch and remove) and, for an admin, everyone else on this relay with
  "Create invitation link", admin and delete. One button "Add" takes whatever you were given: an invitation into an
  account, a pairing link of another relay, or just a relay's address (then it asks for account and password); an
  admin also creates a new person there ("Create account and invitation link"). The invitation is a pairing link with
  a QR code, valid for 7 days and once (a new one replaces it); whoever opens it is signed in to the new account and may set a password of their own
  afterwards. The main account always is an admin.
- **Profile pictures:** "Edit" on one's own account sets its picture (cropped square, made small on the device); an
  admin sets one for every account under "Edit" in its row. The relay keeps it with the account's name, and the
  person chats and the accounts list show it instead of the initials.
- **Machines per account:** in the form for a new account and under "Edit" in its row an admin ticks which of the
  relay's machines the account runs on: "All my machines, new ones too" (the default) or one by one, for example only
  the cloud server for a colleague and none for a customer. A machine not ticked does not serve the account, and its
  devices do not see it; unticked later, the machine keeps the account's data and has it back when ticked again. On every
  machine ticked the account signs in to Claude or Codex with a login of its own (see "AI sign-ins per account"), never
  with yours. The main account runs on every machine; a computer joined by a setup link counts on top of the ticks.
- **Order when inviting:** the invitation signs the person's device in to the new account at once, and there the
  setup checklist waits with the Claude sign-in for that account (a command for a terminal on the machine, see below),
  which cannot be done on a phone. So create the account first and open the invitation on your own PC (a signed-in
  device joins the new account that way), do the sign-in there for every machine whose bots the person should use,
  and only then create a new invitation for the person in the list of accounts. They open the link or scan the code
  on their device and find a finished account. Link and QR code are the same invitation and work once: open the link
  or scan the code, not both.
- **Switching:** the name next to the title in the sidebar names the active account and switches between the
  accounts and relays of this device; an invitation link opened on a signed-in device adds its account too.
- **Signing out:** "Sign out" in that menu (or at the very bottom of the settings) leads to a choice of the accounts on this device;
  a tap signs in again without a password, "Sign in with another account" opens the form. An account not used as the
  active one for 30 days loses its key on this device and asks for its password again. The "⋮" menu of a row forgets
  the account on this device. An admin creates a new account from the same menu or the choice ("New account"), and
  this device is signed in to it at once. Signing a device out for good stays under "Devices and security".
- **One list:** the chat list shows the bots of every account the device is signed in to, those of the other
  accounts with the account's name as a badge (the active account's without), with what they do, their last message and what is new. A tap opens
  the chat in its account; notifications of every account arrive. "Show all accounts in one list" under Accounts
  turns it off for this device, then the list shows the active account only.
- **Several relays (the apps):** "Add" with a pairing link from another relay signs the app in there, for example
  one relay per customer. Each relay keeps its own machines, accounts, devices and key. The chat list shows the bots
  of all of them with the relay's name as a badge. In the browser the page belongs to one relay; further relays are
  kept as links there.
- **AI sign-ins per account:** the main account uses the machine's own `~/.claude` and `~/.codex`. Any other account
  signs in once per machine into its own folder: Codex with a code from the setup checklist, Claude with the command
  the checklist shows (`CLAUDE_CONFIG_DIR=… claude`). Copilot, Cursor, Antigravity, OpenCode, Hermes, Qwen Code, Goose and Langdock serve the main account only, as
  they cannot keep a second sign-in apart, and a machine's API key is the main account's key only.
- **What stays with the owner:** the settings of a machine, shutting machines down or restarting them, automatic sign-in and the VS Code
  sessions belong to the main account. Bots of every account work in the folders under `ALLOWED_ROOTS` of the
  machine they live on, or only in some of them: the account's dialog limits it per machine ("Folders"). Its bots then
  run only there, their files, searches and commands outside are refused, and there is no terminal. Best effort, not
  isolation: a program a bot starts runs as the user of the machine. For people you do not trust use a machine of its own.
- **Deleting:** an admin deletes an account in the same list. Its devices are signed out at once; on every machine
  its data goes to `local/data/deleted-accounts/`, so a mistake can be undone there within 30 days; after that the
  backend removes it for good.
- **Chats between accounts:** every account can write to the other accounts on its relay ("+" → "Person"), and to people on
  other relays (next point). A customer
  should reach their team and no other customer: tick "Customer: chats with the admins only" when creating the account,
  or choose "Admins only" or "Reaches everyone" in the list later. Admins reach everyone. An account that only chats needs
  no Claude sign-in; while it has no bots, the app shows it the people it can write to instead of an empty list. The people come from the machines: while none of them is awake, such an account sees a note saying so. Each
  side keeps its own copy: deleting the chat deletes one's own. A customer's support bot hands over to you when your
  account is set under "Hand over to" in its settings.
- **Chats with people on other relays:** every account that reaches everyone has an address, `name@relay`, from its user name
  (Setup → App → Accounts → "Edit") and the relay's public name. Under "+" → "Person" (or "Add person" in the menu behind the logo) you enter someone's address or paste
  their contact link; yours is under Setup → App → "Chats with other relays". A stranger's first message is a contact
  request, one short text, which the other person accepts, declines or blocks. The messages are encrypted between your
  machines, neither relay can read or keeps them; while no computer of the other person is on, yours waits for up to a week
  and the message shows a small clock. Added by contact link, a contact's key is checked; otherwise compare the
  safety number in the chat's panel once, in a call. What others can look up on your relay: user name, name and
  picture of admins and of accounts that reach everyone, not of customers.
  Settings: who may write to you (everyone with a request, only contacts, nobody); for admins the switch for the whole
  relay, blocked relays and a domain of your own for the addresses, which needs a file `{"relay":"<your relay>"}` at
  `https://<domain>/.well-known/openfolk`. The relay learns its public name when an admin signs in over https;
  `RELAY_PUBLIC_HOST` sets it, `FEDERATION=off` switches everything off. The relay inside the desktop app has no public
  address: there "Person" offers a free user name at `chat.openfolk.app`, such as `@lisa`, which others can write to like
  any address. It cannot be changed later; keep the recovery code from Setup, it brings the name back on a new computer.
  `chat.openfolk.app` sees who writes to whom and when, but cannot read messages and stores none; files may have 6 MB per
  message. Nothing connects there before you choose a name, and `MAILBOX_HOST=off` takes the offer away.

### Setting a person up on their own computer

An employee or customer can run their bots on their own computer, with their own Claude subscription, while you set
those bots up from your OpenFolk. They install the desktop app (Windows or macOS) and sign in to Claude there; you
prepare everything and send them one link.

1. **Prepare:** create an account for the person (settings → Accounts → "Add"), then "Edit" in its row. Choose the
   bots: a support bot that only reads (level "only reads", it answers questions about the project from the code
   and changes nothing) and a development bot that changes the project and pushes, each with the https address of
   the repository and a token of its own for it (read-only for the support bot). Tick whom the person can write to
   (you and further team members) and whom the bots hand a conversation over to. Save.
2. **Link:** "Create invitation link" in the account's row gives, for an account with a stored setup, the setup
   link, valid for 7 days, once; a new one replaces it, "Revoke link" ends it. It carries the key of your chats, so send
   it only to that person. Their phone they pair afterwards from their desktop app ("Pair another device").
3. **The person opens it:** the relay's page has "Open in OpenFolk"; the desktop app asks once and then joins your
   relay as a machine bound to that account. It clones each repository into a folder of its own with its token and
   makes the bots. The person sees their bots and the people they may write to, nothing else.

Without a setup, too, a person's desktop app brings their own computer in: after signing in with the plain invitation
link, its step "Set up this computer" joins the computer to your relay, bound to their account (every account may do
that for itself; it gets no bots from you then, and your machines stay ticked for it as they were).

What the binding means: a machine joined by a setup link serves only its account, and the first setup link unticks
your machines for that account (you can tick some again under "Edit"). Your bots, chats and machines never reach it, and its chats do not reach your machines: person chats and
the setup travel between the machines through the relay, which stores nothing (a message waits on the sending
machine until the other one is online, for up to a week). The person cannot change or delete the bots of the setup;
you change them in the same dialog, and the change reaches their computer the next time it is online. A bot of the setup
can show the picture of one of your own bots ("Profile picture": "Like my bot …"); a new picture there reaches their
computer by itself. The tokens lie
in the account's data on their computer, outside the bots' folders, in files the bots' tools refuse; still, a write
token is on their computer, so give each person a token of their own for that one repository. A support bot's clone
follows the repository: it fetches and fast-forwards before answering, at most every five minutes.

The way back: deleting the account logs its computer out, and its data there goes to `deleted-accounts/` like on every machine; the person can use "Disconnect
from …" in the app's File menu, after which the app runs on their computer alone again. A setup link only goes into an
OpenFolk that is new: one with bots of its own, or joined to a relay, refuses it with the reason.

## Security

What the host of the relay can and cannot do, with end-to-end encryption on (the default):

| The relay host can | The relay host cannot |
| --- | --- |
| see which devices and machines are connected, when, from which IP address | read chats, files, history or knowledge |
| see the size and timing of encrypted frames | send a frame of its own to a backend, or deliver a recorded one again |
| refuse to pass frames on, or serve manipulated JavaScript to browsers (not to the mobile apps) | use your model subscriptions or API keys, which never leave your machines |
| see the preview of app notifications it delivers for backends without Apple or Google credentials | sign in a new device without the password, a pairing link or, if set, the TOTP code |

- **Transport and relay:** HTTPS/WSS. The relay stores no messages and serves the UI with a strict Content
  Security Policy, `X-Frame-Options`, `nosniff`, `no-referrer` and HSTS.
- **Sign-in per device:** the password (`USER_PASSWORD`) is entered once per device; afterwards the device uses its
  own key, the relay keeps only a hash. Devices can be logged out individually; every new sign-in triggers a push.
  Optional TOTP. Failed attempts are rate limited.
- **Pairing links:** a signed-in device creates a link for the next one (settings, "Devices and security", "Pair another device";
  or `npm run pair` in the terminal). It signs the device in once without the password, works for
  15 minutes and carries the end-to-end key behind `#`, which browsers never send to a server. Open it on the new
  device or scan the QR code: "Scan QR code" on the sign-in page reads it with the camera (the mobile app's native
  scanner, the browser and the desktop app through the camera of the device); the mobile app also takes it pasted
  into the address field.
- **QR sign-in the other way round:** the sign-in page of a device that is not signed in shows a QR code of its own.
  A signed-in device scans it (camera app, or settings → "Devices and security" → "Scan QR code"), shows the new
  device's name and address for confirmation and then hands it a pairing link sealed for a key that only travels in
  the QR code. Handy for laptops and desktops without a usable camera.
- **Backends:** `AGENT_TOKEN` plus machine name; a second connection under a name that is connected and responding
  is rejected, and reported when it comes from another address (from the same one it is a restart overlapping its
  predecessor, such as a container being redeployed).
- **End-to-end encryption:** all frames between browser and backend and the sync between backends are encrypted
  with AES-256-GCM. Without `E2E_KEY` the backend generates the key on its first start (`local/data/e2e-key`);
  every further machine needs the same value as `E2E_KEY` ("Add machine" in the settings hands it over with the
  invitation), and each device gets it through a pairing link
  (`npm run pair`, link and QR code). Every frame carries a counter and its sending time, so a
  relay that records frames cannot deliver them a second time; with the key on a device, the app ignores unencrypted
  frames apart from the relay's own. The encryption cannot be switched off; an `E2E_KEY=off` from before is ignored.
  Limitation: whoever controls the relay could serve manipulated JavaScript; the mobile apps bring the web app
  along and are not affected by that. They keep the key in the iOS Keychain or the Android Keystore.
- **The vault:** credentials the bots need for their work (an API token of your hosting provider, the password of a
  mail account) go into the vault under Settings › "Vault", admins only, instead of into a `.env` or the chat. It works
  like a password manager: each entry is a login with a title, a website (the backend fetches the site's logo,
  `local/src/favicon.ts`), a note, fields (a label, a value and a name shaped like an environment variable each; a
  field is secret or, like a user name, readable) and the bots that may use it (all or ticked ones). A bot gets every
  field of its entries as environment variables of its engine process and of every command it runs, and its
  system prompt names them; so it writes `curl -H "Authorization: Bearer $HETZNER_API_TOKEN"` without ever seeing the
  value. A bot that lacks a credential prepares the entry itself, without a value (`vault_add`): the vault shows it
  with "Value missing", you type only the value in, and the bot has the variable from then on. A secret value is write-only in the app (replace or delete, never shown) and is blacked out as `[vault:NAME]` from
  everything a bot says, its tool calls and results, approval cards and the history. On disk the vault is encrypted
  with a key of the machine (`local/data/vault-key`). Setup › Vault › "Key" shows the recovery key and can hand the key
  to the operating system (Windows DPAPI bound to the machine, the Mac's keychain; Linux and containers keep the file):
  a copy of the data folder then opens on no other computer. That does not protect from a program running on this
  machine as your user. After Windows was installed anew or the folder moved, the vault is locked: nothing is written
  over, and the recovery key or another machine brings it back. "History" keeps values overwritten or deleted, by you, a
  bot or the sync, for 30 days (`vault-history.json`, encrypted, per machine) and brings them back without showing them;
  they stay blacked out that long. The vault travels to the other machines only in the encrypted sync,
  like the API keys. Names the engines sign in with (`ANTHROPIC_*`, `OPENAI_API_KEY`, `GH_TOKEN`, …) are refused, so an
  entry can never change whose subscription a bot runs on. In the approval level "risky" a command that prints the
  whole environment (`printenv`, `env`, `Get-ChildItem Env:`) asks first. Limits: the engines' own transcript files
  under their config folders keep raw tool output, and a value split over two streamed chunks shows in the live text
  until the finished answer replaces it.
- **The vault of a folder:** each bot folder has a vault of its own, the `.env` in the folder. There is no copy of it
  anywhere: the tab "Vault" in the column next to the chat, Settings › "Vault" › "Folders" or a tap on the `.env` in
  the folder tree shows the file as the folder's
  machine reads it now, and what you change there is written into the file at once, line by line, the other lines
  untouched. The first variable creates the file; in a git repository `.env` goes into the `.gitignore` first. The bots
  in the folder get its variables as environment variables (they win over a vault entry of the same name; names the
  engines sign in with stay in the file only), the secret ones are blacked out like the vault's. A variable counts as
  secret by its name (`…TOKEN`, `…PASSWORD`, `…KEY` …) unless you switch it; a host or a port stays readable. A bot
  writes there with `vault_add` and `place: "folder"`. A `.env` made from a password manager (a `.env.tpl` beside it)
  is marked: a change in the app does not reach the password manager, and its next pull overwrites the file. The
  file is not encrypted; each machine has its own.
- **The `.env` files on several machines:** "Sync between machines" (Setup › "Vault", `local/src/env-sync.ts`) keeps those
  of the same projects alike, matched by the path below an allowed folder of the same name (`C:\www\shop` and `D:\www\shop`).
  Off by default; every machine names the machines it exchanges with, and both sides have to. Fingerprints and, on request,
  single values go through the relay inside the encrypted channel only. Changed on both sides means a conflict you decide.
  Never exchanged: `…_DIR`, `…_PATH`, `LOCAL_IP`, `MACHINE_NAME`, the backend's own secrets and settings, a `.env` that git
  tracks. A removed variable is not removed elsewhere. What was written over stays 30 days, encrypted with the machine's key.
  This is no backup: with all machines gone the values are gone.
- **Files:** the app downloads files only from the bots' folders and the uploads, never secrets (`.env`, keys), the
  backend's data or the dot folders under your home folder (the CLIs' logins). A bot's folder is checked against
  `ALLOWED_ROOTS` of the machine that runs it, before every job; links and junctions are resolved first.
- **Bot text** is rendered as Markdown and sanitized: no scripts, no styles, no classes, no `data-` attributes, so
  a bot cannot draw its text as one of your messages or as a button of the app.
- **Push to the mobile apps** is not end-to-end encrypted: Apple and Google see what a notification contains.
  The setting "App notifications show" limits it to the title (default; it names the bot, the group chat or the machine) or
  nothing but "OpenFolk". A relay with Apple and Google
  credentials delivers for backends that have none; it then sees that preview too and nothing else. For a backend on
  any other relay the push service of openfolk.app delivers (`PUSH_SERVICE_URL`, `off` switches it off): it sees the
  device token and the same preview, stores nothing and limits each device. Those are the only cases in which a relay
  sees any content (`docs/internals/push.md`), apart from a report you send yourself (on a relay without another
  admin, "Report" sends the message to the OpenFolk team through the same service), the calls of a routine's
  webhook you set to pass the content on (`docs/internals/webhooks.md`) and, if you switch it on, what voice assistants
  such as Claude and ChatGPT ask your bots and get back (`docs/internals/remote-mcp.md`).
- Report vulnerabilities privately, not in public issues.

## Development

```powershell
npm run typecheck     # tsc for local, relay and the web app (JSDoc, checkJs)
npm run lint          # oxlint over backend, relay, web app and tests
npm test              # backend, relay and browser tests (Playwright, no model calls)
npm run check         # all three in a row, what CI runs
npm run test:browser  # browser tests only; single file: node tests/browser/run.mjs <name>
npm test -w local -- push   # backend tests whose file name contains "push" (scripts/test.mjs)
npm run mobile        # copy the web app into the mobile apps (mobile/README.md)
npm run screenshots   # redraw docs/screenshots/ with demo data (the GIF needs ffmpeg)
```

No build step in development: Node 22.18 or newer runs the TypeScript itself (the code keeps to erasable syntax,
`erasableSyntaxOnly`), the web app is plain ES modules; the relay serves
`marked` and `DOMPurify` from `node_modules` under `/vendor/`. The browser tests also run every frame the web app
sends through the backend's check (`local/src/frames.ts`), so web app and backend cannot drift apart unnoticed.
Code, comments and commit messages are English; user-facing texts go into the i18n dictionaries in both languages.

`AGENTS.md` is the entry point for anyone (or any agent) changing OpenFolk: glossary, the rules that do not bend,
the surfaces every change has to cover. `docs/internals/` explains the decisions behind the architecture, the web
app and push.

## License

Copyright (C) 2026 Flowdesk GmbH.

From version 1.0.0 on, OpenFolk is released under the [GNU Affero General Public License, version 3](LICENSE)
(AGPL-3.0-only). You may run, study, change and pass it on, for yourself, your company and your customers, also for
money. If you pass it on, or let others use a version you changed over a network, you give them the source of your
version under the same license. It comes without any warranty.

Hosting OpenFolk for others stays allowed, also a changed version: you then offer the users of that service its
source. [LICENSING.md](LICENSING.md) has the details: separate works that only use OpenFolk's interfaces (agent
packages, skills, MCP servers, programs talking to it from outside) are not regarded as covered by the AGPL; an
additional permission allows combining it with the Claude Agent SDK and the GitHub Copilot CLI; versions up to 0.8.x
stay under the MIT License; the package format is Apache-2.0 in its own repository; the name "OpenFolk" and its logo
belong to Flowdesk GmbH and are not licensed with the code; and other license terms are available on request.

### In short

A summary of [LICENSING.md](LICENSING.md), which is what counts; it is no legal advice.

- **May I use OpenFolk in my company or for my customers, also for money?** Yes.
- **May I host it for customers?** Yes. Unchanged, you only keep the license and copyright notices in place. If you
  changed it, you offer the users of that service the source of your version.
- **Does the AGPL reach what my bots build, or the projects in their folders?** No. Code, texts and files the bots
  produce are yours, and a repository a bot works in does not come under the AGPL by that.
- **And my own agent packages, skills and MCP servers?** They are separate works under the license you choose, free
  or paid, as long as they contain no code of this repository. The package format itself is Apache-2.0.
- **I want to build OpenFolk's code into a closed product, or offer a changed version without publishing the
  changes.** That does not fit the AGPL; other license terms are available on request (<support@openfolk.app>).
- **May I call my changed version "OpenFolk"?** No, give it another name and logo; "based on OpenFolk" is fine.

**Contributions** come in under a short [contributor agreement](CLA.md): you keep your copyright and allow Flowdesk
to license your contribution under other terms as well. See [CONTRIBUTING.md](CONTRIBUTING.md).
