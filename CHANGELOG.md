# Changelog

All notable changes to OpenFolk are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and the project uses [Semantic Versioning](https://semver.org/) once it leaves 0.x.

## [Unreleased]

## [1.8.0] - 2027-01-02

### Added
- Delete a message of your own for good, also one the bot has read: in the message's menu, "Delete message". Text, attachments, its
  quote in replies and its pin go on all your devices and machines, in a chat with a person on their side too (GitHub #137). What a
  bot has read stays in its session. Needs a backend of this version, on the other person's side as well.
- Presentation mode for screen recordings (GitHub #121), per device: Setup › App › "Presentation" hides chosen sections, single bots and
  group chats, and the people, everywhere in the app. Once something is chosen, the menu behind the logo switches it on and off.
- A bot can change the name and the profile picture of the account it works in (`set_account`), also as the instruction of a card
  from another person (`ask_person`). A card shows both first and your device makes the change; never another account's, nor the
  user name. Needs an app and a backend of this version.
- "@" in the composer offers people as well as bots, in chats with people and with bots; a bot learns that a person is meant
  and can write to them with `message_person`, after your approval as before.
- History of the vault (Setup › Vault › "History"): values overwritten or deleted, by you, a bot or another machine, stay for 30
  days, encrypted, and come back with a tap; no value is shown. One or all can be deleted for good.
- The vault's key in the key store of the operating system (Setup › Vault › "Key"; Windows and macOS, off until you switch it on): a
  copy of the data folder no longer opens on another computer. The recovery key shown there opens the vault after a reinstall.
- A vault that does not open is locked and says so; until now it counted as empty and the next change wrote over it.
- "Pause music while I speak" (Setup › Voice, off by default, per device; desktop app on Windows): what plays on the computer
  pauses during a voice message, a dictation or the voice conversation and goes on afterwards.
- "Show approvals and questions from its jobs here" in a bot's settings (off by default): the cards of the bots working on its
  jobs appear in its chat as well and are answered there, also further down a chain of jobs; the notification leads there.
  Needs a backend of this version (`Bot.gatherAsks`).
- Microphone test: holding the microphone on a phone offers it beside the voice conversation, with a mouse it is in Setup › Voice.
  It shows the level live, says whether you are too quiet or too loud, and what the speech recognition understood; nothing goes
  to a bot.
- Skills in the catalog: "Add skill" on the bot's page (block "Skills & commands") and the section "Skills" under "Install from
  a package" put in a checked skill for every bot of the machine on Claude or Codex; the first is for PDFs
  (github.com/anthropics/skills, Apache 2.0, adapted). It comes at a fixed commit with checksums, with a Python environment
  of its own in the data folder; updates only to checked versions; a skill of the same name or one you changed stays as it is.
- A documents folder per machine (Setup › Machines): a local folder your own cloud service keeps in sync; OpenFolk knows no service
  and no password. Each bot gets a right of its own in its settings: none (default), read, or read and write.
  - Without the right every call into the folder is refused, searches from above too. With "write" it counts like the bot's own
    folder; deleting there or moving something out asks at every approval level, "never" too.
  - A bot with the right finds the folder in its prompt and as `$OPENFOLK_DOCUMENTS` in its commands. A folder that cannot be
    reached is said in Setup, in the bot's settings and to the bot.
- The bot's page lists the skills of `~/.agents/skills` for Codex bots, which Codex reads too.
- A bot's dashboard in the app: a bot with a dashboard on the net (an https address in its settings, or set by the bot with
  `set_profile`) gets a third part "Dashboard" in the tab "Tools". The page loads in a frame straight from its server, not as
  a picture and not through the relay.
  - Signed in without a password: with `AUTH_SSO_SECRET` in the vault of the bot's folder, the bot's machine signs a link
    that works once and for a minute (`docs/internals/dashboard.md`; the route is part of `dashboard/core` 2.4).
  - "Open in the browser" opens it in the device's own browser, signed in the same way. Admins only.
  - The app may frame pages over https for this (`frame-src`); the frame cannot navigate the app away.
- One card for everything a bot wants from you: its questions, its points for you ("For you to do" is gone as a name) and the
  cards of people look and are answered the same in the chat, on "Tasks" and on the board; on a phone one question at a time.
  - One main button per card; everything else is behind "More" beside it, in the same order everywhere and each with a sentence on
    what it does. "Cancel" and "Drop" are one entry now, "Send" on a card with items reads "Answer".
  - "More info" unfolds background and previews, "Ask back" has the bot explain while the card stays open.
  - "Later" puts a question off with one tap, without a reminder: a line in the chat, "Put off" on "Tasks"; the bot goes on with the rest.
  - "Pass on" asks the lead of your bots or a person for advice, shown on the card; only you decide.
  - An answer given on "Tasks" closes the card's window and leads straight to the chat that goes on with it, also a new one;
    "Go through" brings up the next question instead.
  - On "Tasks" every card and row says the day and the time it was asked.
  - "To its place in the chat" on a card on "Tasks" opens its chat right at the card; "In a new chat" takes the card to a new
    chat with nothing else in it, where the bot starts once you answer. Needs a backend of this version.
  - On "Tasks" the bot's picture on a card, also in its opened window, leads to the bot's chat.
  - "Take the recommendations", "Always decide like this" (a fact of the bot) and "Go through" on "Tasks".
  - Browsers: the notification of a single question has its options as buttons; a tap opens the app and answers.
  - `ask_user` can wait for the answer (`wait`), in group chats too, and gives background (`info`) and several choices
    (`multi`); `ask_person` has `info`. Needs a backend of this version; an older one shows the cards without these tools.
- Approvals are built like the question cards: the answers are a list, each with what it leads to, the note can be spoken in
  the chat, and "Tasks" shows the whole card with the full command instead of a shortened row, a mission's page the same one. The step and its warning stay
  in sight, and an approval cannot be put off or passed on (`webapp/js/approval-card.js`).
- The panel over the chat (the chat menu, not pinned) can be dragged wider or narrower at its left edge like the pinned
  column. It keeps a width of its own on the device; a double click restores it.
- 1Password in the bots' browsers: `vault_login` and "Sign in with the vault" also type the current one-time code (2FA) when
  the page asks for one and the entry points into an item of 1Password or KeePassXC that has it. The view of a bot's
  browser offers "Sign in with the vault" above a sign-in page of a vault entry. Setup › Vault › Tools › 1Password,
  "Take over logins", makes vault entries of 1Password's logins: website, user name and a reference to the password; no bot
  may use them until you choose one. References of entries no bot may use are not fetched ahead any more (1Password
  limits the calls per day).
- The vault keeps one-time passwords (2FA) itself: "Add one-time password (2FA)" in an entry takes the setup secret or the
  `otpauth://` address, the backend works out the codes for `vault_login` and "Sign in with the vault"
  (`local/src/otp.ts`); the bots do not get the secret. "Take over logins" copies password and one-time password out of
  1Password into the vault, or refers to them as before, turns references into copies and has "Select all".
- Goals above the board on "Tasks": a `goals.md` in a bot's folder gives target and actual values per year and quarter; tasks
  pay into a goal with `🎯 key`, a tap filters the board, "Without a goal" shows the rest. Needs a backend of this version.
- The Eisenhower matrix as a view beside board and list on "Tasks": `🧭 A` to `🧭 D` in a task, by dragging or in its window;
  cards without one stand under "Not sorted in". A quadrant outranks the priority. Needs a backend of this version.
- Groundwork for the marketplace.
- After the sign-in to an AI provider a new installation asks for what the bots need besides: Node.js with npm, voice
  messages and the browser automation (Playwright), each with what it is good for, "Set up" and "Later". Node.js and
  Python, where they are missing, come with winget on Windows and Homebrew on the Mac (`local/src/system-packages.ts`).
  The machine's settings have a row for Node.js too, and the browser automation brings it along.
- Whoever answers "new" to the lead's first question, how much experience with AI they have, gets the explain mode switched
  on: every bot says in plain words what it changes and why. Setup › Bots switches it off.
- Talk to your bots from the voice mode of Claude or ChatGPT: Setup › App › "OpenFolk as an MCP server" makes an address
  to add there as a custom connector. The assistant gives the lead of your bots jobs, fetches what is new and says who
  is working; it also stops a bot and passes on your answers to approvals (only for that one step), questions and points
  for you to do. "Approvals by voice" switches approvals off per assistant. The conversation stands in a chat of the
  lead's own. Off by default; the calls pass through your relay unencrypted, so it needs a relay on a server, updated to
  this version (`docs/internals/remote-mcp.md`). The server names itself with OpenFolk's title and logo, and each tool
  with a title, for assistants that show them. It also says which AI provider and model each bot is set to and, per chat, which
  one really answered last, a fallback included; what no session has reported is "unknown". A bot sees the same with `get_settings`.
- Quiet chats can close by themselves: Setup › Bots › More, "Close quiet chats by themselves", after 7, 14 or 30 days
  without a message; off by default. The main chat stays, and so do chats that are flagged, unread, working or waiting for
  you. Closed ones stay under "Closed chats" (`SharedSettings.closeQuietDays`, `local/src/quiet-chats.ts`).
- The menu behind the logo starts everything "+ New" starts: chat, bot, group chat, section, the sessions on the machine,
  and "Add person" with the field for an address or a contact link and your own contact link to copy.
- While a voice message records, Enter sends it and Escape discards it; with a dictation Enter puts the text into the field.
- On Anthropic's Pro plan, which does not include Fable, Fable is grey wherever a model is chosen and says why. Bots and
  Claude settings set to it run on Opus there; Claude's own settings stay as they are. After an upgrade it opens by itself
  (`ModelInfo.locked`).
- Chats with other people without a relay of your own: "+" → "Person" offers a free user name (`@lisa`) where OpenFolk runs
  only on this computer. The new mailbox `chat.openfolk.app` passes the encrypted messages on and stores none; Setup › App ›
  "Chats with other relays" has the switch and the recovery code for a new computer. Relays from the subscription get the
  short address too. "Person" is always in the menu now and says what is missing (`relay/src/mailbox.ts`, `MAILBOX_HOST`).
- Sign in to an MCP server from the `.mcp.json` of a bot's folder without a terminal: the bot's page, "Connectors", tap the
  server. It shows whether you are signed in and signs in and out, from the phone too (`mcp_servers` with `botId`).
- The headings "Running now", "Done, unread", "Flagged" and "All" of the chat list fold like the sections, and the button in
  the list's head folds and unfolds every heading, not only the further chats of the bots.
- A routine can report in an existing chat of its bot: "Reports in" in the routine editor offers the main chat, a chat of its
  own and the bot's other chats, and a link opens the chosen one; the routine's page names it too. The chat keeps its memory,
  and your next message there brings the last report along. Also in `routines.md` ("Own chat: <chat id>") and `set_routine`
  (`chat`). Needs a backend of this version.
- "Put into the vault" beside a routine's webhook: the computer copies the address and the signing key into a vault entry
  itself, past the chat and the clipboard. Fields a bot prepared there are filled, you see and tick the bots that may use it,
  and the page says whether it was saved (`routine_hook_vault`). Needs a backend of this version.
- A bot can ask for the same with a card (`webhook_to_vault`, for its own routines): it shows the entry, the variables and the bots that
  may use them, and one tap saves. It asks whatever the bot's approval level, and the bot never sees the values.

### Changed
- A routine on a smaller model hands its chat back to the bot's model: when a run asked you something, the chat it went on in
  stayed on the routine's model for good. Now only the run itself uses it. "Back to the bot's model after the run" in the routine
  editor (on by default) switches that off; also in `routines.md` ("Keep model") and `set_routine` (`keep_model`).
- Setup › App › "Notifications" is shorter and sorted by who reports: people, bots, machines and plan. Three levels (off, quiet, on)
  instead of four, one row for everything a bot needs you for, and a list of the muted chats, with people too, to notify again.
- A chat with a person no longer carries the hourglass until you answer, nor counts in the chip "chats wait for you": an unread
  message has its dot, the hourglass is for approvals and questions of the bots.
- Chats with people stand under "People" in the chat list as long as you put them in no other section: in your own section
  of that name, or under a built-in heading while you have other sections.
- Approvals ask less where nothing is at stake. A command that only looks (`git log`, `ls`, `docker ps`, also through `wsl`)
  no longer asks at "every change", and "deploy" and the like count at "risky" only where something runs, not in a commit
  message, a path or behind `bash -n`. An arrow in a commit message (`-> /path`) and writing inside WSL or a container no
  longer count as writing outside the folder.
- The chat of a second opinion closes by itself once its result is back in your chat, unless you wrote in it; it stays readable
  under "Closed chats".
- The relay compresses the web app itself (brotli or gzip, once per file): about 4 MB of text shrink to roughly a quarter where no
  proxy in front did it, with the relay inside the backend and a plainly hosted one.
- The relay writes its list of devices less often: a reconnect no longer rewrites the file each time, only when the address
  changed or the stored "last seen" is five minutes behind. A frame for several devices or machines is serialized once.
- Desktop app: the web app's scripts are kept compiled between starts (V8 code cache for `openfolk://`).
- The chat list keeps a row with a profile picture when it is drawn again; until now every such row was replaced on every
  drawing. The previews of all chats after connecting are drawn as one list, not once per chat.
- The app starts with about 580 KB less: the notes of all releases are loaded when someone opens them, not with every start.
- A chat opens with its last 60 messages instead of 200 and loads the older ones when you scroll to the top of them, in steps
  up to 5000: opening a long chat is markedly quicker on a phone, and messages older than the last 200 are now reached by
  scrolling at all. The place on screen stays while they load.
- A running answer is rendered in pieces: only the part after the last finished block is rendered anew with each chunk, not
  the whole answer. Long answers keep up with their stream, and a selection in what is finished stays.
- Typing in a long chat no longer lays the chat out with every key: the input grows by CSS (`field-sizing`), and messages out of view are
  skipped until they come near.
- A draft is written to the device after a short pause in the typing (at once when the page is hidden), not twice per key.
- Backend: a mark on a recent message (read, liked, deleted) and a tool's output of a recent answer no longer read and rewrite
  the whole history file of the chat, only its end. With two machines awake, an entry the other one records is appended
  instead of sorting and rewriting the chat, and no longer runs the whole merge of the account.
- Backend: while no app is connected, frames for all apps (every piece of an answer, the bot list with its pictures) are not
  built, encrypted and sent to the relay at all.

### Fixed
- Web addresses in your own messages to a bot are links, in voice messages too; until now they stood there as plain text.
- "Tasks" scrolls again on tablet and computer when question cards, approvals or goals above the board take up the screen; until now
  the board below was out of reach.
- An answer between bots with a wide table no longer runs out of its bubble and off the screen; the table scrolls within itself.
- Setup no longer scrolls by itself: with more than four machines the page moved down a bit each time a machine reported, mostly
  on iPhone and iPad.
- Without an open chat, the hint beside the chat list stands in the middle again; it was shifted to the left.
- A contact on another relay who changes their name or picture shows it once you open the app or they write; before, only after a
  message of yours, at most once an hour.
- The machine switch of the bot opened before no longer stays in the composer of a chat with a person.
- The section of a chat with a person reaches your other machines; the sync left it out.
- At "risky" these ran without a card and now ask: deleting inside WSL or a container (`wsl rm -rf …`, `docker exec … rm`;
  free in the bot's folder and `/tmp`), `docker compose down -v`, `docker volume prune`, `dropdb`, `wsl --unregister`,
  `sed -i` on a file outside the bot's folder, and anything risky inside `bash -c "…"`. Reading a secret file through
  `wsl`, `docker exec` or `bash -c` is refused at every level.
- iPhone and iPad: "Scan QR code" opens the camera; the button did nothing before. If the camera is not allowed or the
  scanner fails, the app now says so.
- An MP3 or another audio file a bot sends plays in the app with a tap, as a video does; it was only offered as a download, which
  on an iPhone or iPad led to no player. On a result card such a file was missing altogether.
- Speaking the own answer to a bot's question shows the recording across the whole composer, as large as a voice message, and it
  can be paused.
- The voice conversation hears quiet microphones: what counts as speech follows the room's noise instead of a fixed level, below
  which it went on listening forever. When nothing comes in, the page says so, and a tap on the picture sends anyway.
- "Commit & push" no longer fails when another machine pushed to the same repository meanwhile, as "Commit & push all"
  did with one repository on two machines: it merges the new commits and pushes again. When both changed the same place,
  nothing is merged and the message names the files.
- The model button names the model that really runs when Claude's settings set it as `ANTHROPIC_MODEL` under `env`: it
  showed Opus while Fable ran. A running session's own report now wins over what the settings let expect, and a default
  model chosen in Setup takes effect in that case too.
- The screen stays on while you record a voice message or dictate; before, a phone switched it off after its usual time and
  the recording stopped. The mobile apps now do it natively, for the voice conversation too, and the desktop app allows it; in the browser it takes
  the Screen Wake Lock API (on an iPhone as a home screen app from iOS 18.4). It may go off while the recording is paused.
- A chat made for a job of another bot closes once the last job in it is done. With a follow-up job sent before the first
  was finished it stayed open for good. One you opened again stays open.
- The row of a chat's tabs shows the open tab however you got there: from the list, a notification or back from another
  chat it could stand at its left end with the open tab out of sight. Where you scroll it yourself it stays.
- The desktop and mobile builds use `tar` 8.2.3 (#144, #145).
- The build tools of the desktop and mobile apps no longer pull in packages with known vulnerabilities (`minimatch`,
  `domutils`, `css-what`, `uuid`).
- Relay and backend use `ws` 8.23.4, which closes several ways to overload or crash a WebSocket server from outside (#148).
- The desktop app uses `js-yaml` 4.3.3 (#149), the mobile build `glob` 15 and `rimraf` 6.1.7 (#147).

## [1.7.0] - 2026-12-29

### Added
- A routine's check gets only the credentials you choose: "Credentials for the check" in the routine editor, or the line
  `Check vault:` in `routines.md`. Without a choice it gets all of the bot's, as before; more of them from the file wait
  for your approval (`Routine.checkVault`).
- Every field that saves by itself shows it right there, everywhere in the app: a green frame and a check once the machine
  has confirmed it, in the editors of bots, routines and group chats as in Setup, the vault, missions, tasks and every
  single switch. Refused or without a connection, the same in red with "Not saved" (`webapp/js/field-saved.js`).
- Cards for people: a bot sends someone you chat with, on your relay or another one, a card with up to six options
  (tool `ask_person`), after you approved all of it. They choose or decline. An option can carry an instruction for one
  of their bots: they read it in full, pick the bot and approve; the bot works under their rules. You and your bot get
  the choice at once, the result only if they send it. Both sides need this version; an older app shows the card as text.
  `message_person` reaches contacts on other relays too.
- "Try what is new" in the release notes: one large button at the bottom hands the notes of the version shown to the lead
  of all bots, who goes through the news in its chat, one at a time, explains them and sets them up after an okay. At the
  end it offers to pass the experience on: a draft for social media (from a bot for social media if there is one), a post
  for the community or an outline for a short video. A relay on a server of your own that is older than the news comes
  first: the lead asks whether to update it and hands that to the cloud agent or a bot with access. There with a lead chosen (Setup › Bots) and for admins; the lead's
  backend needs this version (`release_tour`).
- One browser for all bots of a machine instead of a window each (machine settings, "One browser for all bots, each in
  its own tabs"; on by default): a single window where every bot works in tabs of its own and sees and drives only
  those. The tab in front changes only when you open a bot's browser, not when a bot opens a page. The bots share the
  sign-ins of that browser; a bot with "Keeps a browser of its own" stays apart with its own. Sign-ins of the browsers
  the bots had so far are not carried over: after the update sign in once more, or switch it off to have them back
  (`local/src/browser-tabs.ts`).
- A single further chat of a bot can run on another machine, so one bot works on two machines at once: the machine chip in
  the composer asks "Only this chat" or "Whole bot". The chat's session, files, terminal, changes and browser are then those
  of that machine; the main chat, routines and tasks stay with the bot. The bot's folder must be a git repository with an
  origin; changes not committed stay behind, with a question before. Every machine taking part needs this version
  (`chat_move`, `local/src/chat-homes.ts`).
- One card for many decisions: a bot can put up to 40 items on a point "for you to do" (`ask_user`, new `items`), each a
  wording to release, change or drop, or a choice between options. The card opens as a page on the phone, every decision is
  kept at once, and "Send" gives the bot each item with its decision and the exact text. What is undecided is never released,
  also when the whole card is ticked off. A bot can take settled items back (`ask_user_withdraw`) or replace the card
  (`replaces`); decisions on unchanged items stay. Backend and app need this version (`local/src/todo-items.ts`).
- The `.env` files of the same projects kept alike on several machines (Setup › Vault › "Sync between machines"), encrypted
  from machine to machine, off at first and with a preview: a change goes over by itself, a value changed on two machines
  waits for a choice, what was written over can be put back for 30 days. A secret replaced in one folder can be replaced
  wherever its old value stands. Every machine taking part needs this version (`local/src/env-sync.ts`).
- A routine can shut the machine down once the last bot is done (`local/src/request-shutdown.ts`, `docs/running.md`).
- Claude bots get the connectors of the claude.ai account (Gmail, Drive, Spotify …) one by one: a switch each on the bot's
  page under "Connectors", all off at first, or `set_bot_settings` (`connectors`, a further one on a card). The switch in
  the machine's settings stays above them. **If it was on, switch on the ones each bot needs: until then it has none.**
- A right per account, "May create and manage bots" (Setup › App › Accounts › "Edit", on by default). Off, the backend
  refuses to create, duplicate, change, move or delete a bot, also through the bots' tools (`create_bot`,
  `set_bot_settings`, `set_profile`), packages and missions, and the app no longer offers it. Relay and backend need this version.
- "Open changes" shows what a push would send: under each repo "Will be pushed" lists the commits, a tap shows a commit's
  files, a tap on a file what changed in it. The question before a push names the commits.
- Chats with people on other relays: every account has an address (`name@relay`) and a contact link; "+" → "Person" takes
  either. A stranger's first message is a contact request to accept, decline or block. The chats are encrypted between the
  machines, the relays keep nothing, and a message waits on the sender's machine until one of the receiver's is on. The
  chat's panel has a safety number to compare; Setup › App › "Chats with other relays" says who may write, and for
  admins has the switch, blocked relays and a domain of your own. On as soon as an admin signed in over https
  (`RELAY_PUBLIC_HOST`, `FEDERATION=off`). Both relays need this version.
- A user name for every account, unique on its relay, to sign in with and as the front part of the address; the name shown
  stays as it was. Change it under Setup › App › Accounts › "Edit".
- Sections inside sections, as many levels as you need: "Part of …" and "New section inside" in a section's menu, in the
  chat list and in the team map. The map draws the levels, the list indents and folds them together, and every bot is told
  the next lead above it and who stands below it. Bots do it with `set_folder` (new `parent`) when you ask (#139).
- "Open changes" says which chat changed which file: the files stand under their chats, shared ones and those nobody is known
  for at the end; a chat's name opens it. "Commit & push all" leaves out repositories a bot is still working in and names
  them. A Claude bot about to change a file another chat left uncommitted is told once whose it is and what else is open
  (part of the way of working "parallel work", which Setup can switch off).
- A workshop for agents under Agents › Marketplace: an allowed folder with a `workshop.json` shows each agent being built
  there with its stage and steps. You test one as a bot made from a copy, approve it for exactly the files you saw, or
  send it back with a note. Only the machine's owner sees it.
- A routine's run without news ends quietly: the bot calls `nothing_new`, the chat gets one line instead of a message and
  an answer, and no push goes out.
- A routine that needs a decision asks it as a card instead of leaving it as text in its report: every run is told so. The
  card stays open in a chat of its own until you answer.
- "Report in a chat of its own" for a routine: its runs appear in a chat named after it, and a reply there goes on from the
  last run. Also in `routines.md` ("Own chat") and `set_routine` (`own_chat`).
- "Report the night's routines together" under Setup › Notifications: routines that finish between two times send no push
  of their own; at the end one push and a panel at the top of the app say what ran, failed or was missed. Off by default.
- MCP servers in the app: Setup › AI › Claude › Change lists the servers of Claude Code on the machine with their state,
  adds one by name and https address, signs in to it, signs out and removes it. The sign-in opens the service's page; on
  another device you paste the address of its last page. The machine's owner manages those of further accounts in the
  account's dialog. Admins only; servers that need a key stay in `.mcp.json` (#122).
- Folders per account: in an account's dialog you choose for each machine all allowed folders or only some. Its bots then
  run only there, and files, searches and commands outside are refused (best effort: a program a bot starts runs as the
  user of the machine). The machine keeps the choice itself, in `account-folders.json` (#132).
- A bot's checklist in the chat: when Claude or Codex plans a longer job in steps, the list stands below the running
  answer and ticks itself off; the finished answer keeps it, folded.
- "Own endpoint" under Setup › AI: an OpenAI-compatible API of your choice (Ollama, LM Studio, vLLM, LiteLLM, DeepSeek,
  Qwen, OpenRouter …) with its address, an optional key and its models, run by OpenCode. The key never goes to another
  server than the one it was stored for.
- Qwen Code and Goose as engines, with provider, model and key from their own setup on the machine. Both ask before they
  act, whatever their own settings say.
- "Open this chat in Claude Desktop", next to the IDE and the terminal: the app continues the same session in its Code
  tab, and the next message in OpenFolk goes on from there. Offered where the app is installed; a switch in the
  settings of the machine turns it off.
- A bot makes pictures in the chat (`make_image`), square, landscape or portrait, with the image model of the shared
  settings (Gemini or OpenAI, your own key, about 6 cents each); at most four per answer.
- Closing a chat that still works or waits for your answer asks first, since closing breaks it off.
- Two arrows in an open chat's head lead to the next and the previous chat of the list as it is set: by section or by last
  action, and with the filter "Unread" or "Flagged" only through those chats.
- Chats that have been quiet for two weeks say so on the bot's page, "Longest inactive" puts them first, and one button
  closes them all after asking. Flagged, unread and working chats stay.
- "Reload" in the head of an open text file: the file as it is on the machine now.
- The routines of all bots in one plan: a new tab "Routines" under "Agents", next to the team map. On a wide screen a
  timetable of the week with the bot's picture on every run and the colour of its last result, on a phone an agenda of
  the next seven days; routines that run many times a day stand once under "Throughout the day", webhooks and triggers
  under "On demand". A tap opens the routine. On the team map a small clock at a bot counts its routines and opens them
  in the plan. The times assume your device is in the time zone of the bot's machine.
- A bot can create an account (`create_account`) and add or remove an allowed folder of its machine (`set_settings`,
  `allowed_folders`), each only after "Apply" on a card. The account is made by your own device with its admin right,
  never as an admin; the folder goes into `ALLOWED_ROOTS` in the `.env` and is in force without a restart.
- Moments of success: a task that gets done lights up on the board, "Review" says so when it was emptied, and a mission
  that ends shows its result in a panel at the top. Each effect runs once and respects "reduce motion"; "Show when
  something gets done" under Setup › App switches them off for all your devices.
- The backend counts what each bot gets done (tasks, routine runs, missions, facts, jobs for other bots, working time)
  in `activity.json`: numbers and days only, no titles, exchanged between your machines.
- A bot's CV as the first block of its page: its level (New to the team, Settled in, Experienced, Senior, Veteran), what it got done and
  its milestones. From its second level on a bot's picture wears a frame everywhere: bronze, silver, gold, at the last
  level wider and with a sheen. A calendar shows the last nine weeks, the darker a day the more got done; a tap says
  what. The team map shows the level as five dots; a milestone or a new level shows a card. Only finished
  work counts, chatting does not.
- "Recap" in the team map: what the team got done in a week, a month or a year, as a picture to share. It holds only
  numbers and the bots' names and pictures. New frames `careers_get`/`careers`, `recap_get`/`recap`, `career_news`.
- Setup says when the Claude sign-in of a machine ends, in its last week, with "Sign in again" next to it, and a push
  comes 7, 3 and 1 day before (new field `setup_status.claudeExpires`). Until now the first sign was a failed message (#131).
- "Microphone" under Setup › Voice: which microphone records on this device, for voice messages, dictation and the voice
  conversation. If it is not plugged in, the system's default records (#129).
- A bot can keep a conversation it opens for you (`message_bot` with `keep`); others made for a job still close by
  themselves, and the bot now knows that. `list_conversations` names the last closed ones (#128).
- Routines and a machine that was off: "Make up for a missed run" in the routine editor runs a missed routine once when
  the machine is back, the same day and only when its next run is further away. Off by default, so a routine that shuts
  the machine down does not do it right after the start. Without it, the last runs show "missed", with how many in a row.
- "Try again after an error" gives a failed run of a routine a second try after 5 minutes; the bot is told what went
  wrong. Not after "Stop". Both also in `routines.md` ("Catch up", "Retry") and `set_routine` (`catch_up`, `retry`).
- Jump marks at the left edge of a chat, on a computer: one short line per message of yours, dark for what is on
  screen. Pointing at one shows the message and how its answer begins, a click goes there.

### Changed
- Bots without a picture of their own look like the logo: its plain, flat person in the bot's color with a paler head, hat
  and clothes of the role in a darker tone, on a pale circle in the light and the dark mode. No more glasses, skin tones
  and hair colors, so "Choose avatar" no longer asks for a skin tone. Pictures already chosen or uploaded stay.
- Setup is shorter: the choice of the image model is gone (the stored key decides, Google before OpenAI) and so are the two
  times after waking in a machine's settings; values set earlier keep working, a bot can still change them. The
  recommended rules, ticking off tasks and, per machine, the graphics card and preloading of speech recognition are folded
  under "More". The registration profile is in the card of the missions, privacy under "About".
- Machine, session, messages and the month's usage of a bot close its CV, a row each instead of one line that broke apart
  on a phone. Token sums from a million on are short ("3.6B" instead of "3604101.7k").
- A job of yours cut off by a restart or a crash of the backend goes on by itself after the start: a line in the chat says
  so, and the bot first checks which of its last steps took effect. Once per job; cut off again, after more than a day or
  for a slash command the chat only says that it was cut off (`local/src/interrupted.ts`).
- Dropping a point "for you to do" no longer asks for a reason; a short answer stays possible. Without one
  it no longer starts a turn of the bot, unless a job waits for it: a line in the chat, and the bot learns of it with your
  next message.
- "Chats" is a tab of the column next to the chat again, right beside "Bot", instead of a block of the bot's page. The
  terminal and the browser share one tab, "Tools", with a row to switch; it opens on the one used last.
- A backend running from a checkout restarts by itself after a pull brought new backend code, once no bot is working and
  never by force. Not for code edited or committed on the machine itself, not when the new code needs other packages
  (`npm install` first), and only where the Windows task or systemd starts it again (`local/src/pull-restart.ts`).
- An answer from another bot leads to its chat only by the button "Open chat". A tap on its head folds the message, a tap
  on the quote does nothing; both used to open the other chat by accident.
- A chat with several bots is called "group chat" everywhere, no longer "group".
- Pictures over OpenAI come from `gpt-image-2.6-flare`: OpenAI shuts `gpt-image-2` down on 2027-02-10, and versions before
  this one make no pictures over OpenAI from then on. The setting stays as it is; the default is still Gemini.
- Reading aloud no longer runs over OpenAI, which shuts its models for it down on 2027-01-06. A choice of "OpenAI" counts
  as "Automatic". With only an OpenAI key the bot's machine reads where voice messages are set up, else the device; a key
  of Gemini, ElevenLabs or Inworld brings a cloud voice back. An older app may say once per message that the cloud voice
  does not read and goes on with the device's. The voice conversation over OpenAI stays, and each bot's voice for it has
  a field of its own.
- The backend's log says when the backend itself stood still: how long, how much of it computing, and where in the code.
  The relay's log names why it dropped a machine and the close code.
- When a bot moves to another machine, its chat says so at once ("Moved from OFFICE to LAPTOP."), in the main chat and in
  the conversation you moved it from; before, only if its context came along, which waits for the previous machine.
- Jobs between bots and their results take one line each in the chat: who, how it begins, when. A tap shows the message;
  the line "answered the job after …" went into it (#124). In the chat of the bot that worked on the job its answer is
  such a line too, "Reply to …"; answers from before stay as they are. The instruction of a routine is one line as well.
- The tooltip of "Like" says what it does: the bot does not answer, hears of it with your next message and can remember
  what you liked; a person sees the thumb without a notification.
- What a mission needs your decision on, such as a change of its goal or budget, now also stands as an approval card from
  its supervisor in the mission's chat, with allow, deny and a note, and the chat counts as waiting for you.
- A routine that asks you something goes on in a chat of its own, named after the routine and the day, and the question
  waits there with everything the run knew. The main chat keeps a line that leads to it.
- A bot's question stays open until you answer or cancel it: a new message, "Stop", a restart or 30 days no longer close
  it. A chat with an open question does not close by itself, and its task is not ticked off.
- The panels next to the chat show their search only after a click on the magnifier, now at the top right of their head;
  a second click or Escape folds it away again.
- "Close all chats" is only in the menu of the main chat's tab, no longer in that of every further chat.
- A new account starts with no machine ticked, so access is given on purpose (#133). An account that no machine serves is
  invited with a setup link for the person's own computer.
- An account's dialog saves whom the person can write to and the hand-over at once. "Save bots" belongs to the bots alone
  and shows only when there is one (#134).
- The list filter "Unread" leaves out a chat that waits for another bot until the answer is in. An open question or
  approval still counts as unread. The list, the number on the tab "Bots" and the
  favorites at the top do not show such a chat as unread either.
- A bot at the top of the list (running, unread, flagged) names its section after its name (#125).
- A chat waiting for several jobs of other bots shows them as one line that unfolds, so they no longer cover the chat on
  a phone.
- Approval level "risky": commands that only look (`git log --format`, `ls deploy`, `rg ssh`) no longer ask because of a
  word in a path or a pattern.
- A routine runs straight from its page on the bot's page, like a skill: "Run now" (or "Approve" while it waits)
  and a skill's "Run in a new chat" sit in the bar of buttons at the bottom. That bar stays at the bottom edge while a
  dialog scrolls, the same in every dialog, on the phone at the bottom of the screen.

### Fixed
- Demo accounts for the app stores' reviewers work with name and password alone again: a backend with `DEMO_BOT` talks to
  them, and only to them, without the end-to-end key they cannot have (`local/src/demo-limits.ts`).
- A device of an account other than the main one learns that its end-to-end key is missing or wrong when it sends
  something; the answer got lost on the relay.
- `/compact` and other slash commands reach Claude as commands also when OpenFolk has a note for the bot, such as changed
  instructions or the explain mode; the note in front turned them into plain text (#143).
- A bot's working instructions may be 12,000 characters long instead of 4,000 when a bot, a package, a setup or a mission
  sets them; the app's own field has no limit and now shows the length (#142).
- A new installation of the desktop app no longer opens the release notes on its first start; after an update they still do.
- A new installation starts in the computer's language, the first bot included. Saving that bot as the lead had fixed
  English before the app could give its language. On a server without a language of its own the first device decides.
- PowerShell's `Format-Table`, `Format-List` and their like no longer count as formatting a drive in approvals.
- Windows: a command in Git Bash that writes to `/tmp` no longer asks as "writes outside the bot folder"; `/tmp` is the
  temp folder there. Deleting the whole temp folder now asks on every system.
- Codex: the weekly limit shows on every ChatGPT plan. A plan that reports only a week had it shown as "5 h", an update
  that left the week out removed it, and a model's own limit could take the place of the plan's.
- A job for a bot no longer lands in one of its conversations about something else: `message_bot` takes a conversation only
  after an earlier job between the two chats or with `same_topic`, otherwise the main chat or a new one.
- iPhone and iPad: Setup no longer moves by itself while a machine comes or goes; what you look at stays in place.
- A routine waiting for approval (new in the `routines.md`, or with a new check) now asks with a card in its bot's chat and
  a push instead of only a button on its page: schedule, command and instruction in full, "Allow" and "Deny". The card
  stays until answered, also over a restart; a change of the routine makes it void and brings a new one. Declined, the
  routine stays without running (`local/src/routine-cards.ts`).
- "Commit & push all" no longer stops halfway when the backend or the relay restarts in between: the repository whose
  answer got lost goes again, the rest follows. "Restart now" waits for a commit and its push before it restarts.
- An answer to a bot's question no longer hangs at "Sending …" while the backend looks for repositories: it does so whenever
  an app connects, and on a busy disk everything else waited up to half a minute behind it.
- With many bots, open changes no longer keep the machine busy: after a tool only the repositories the bot worked in are
  asked, no longer every repository of every bot. All of them follow every two minutes and when you open the app.
- "Open the browser" in the desktop app no longer opens an empty window that closes again: the window the desktop app
  starts for a backend without a desktop is recognized as one, and at once instead of after ten seconds.
- A page a bot left open for you stays 15 minutes after its answer, before it could be gone sooner. If the browser was ended
  meanwhile, also by a restart, opening it within a day shows the last pages again.
- Messages no longer hang at "Sending …" behind the bots' profile pictures: these went out in full with every small change,
  now once per connection and when one changes, and other machines get only the bots that changed. When an app connects,
  the backend reads only the end of each chat instead of all of it, and a sync opens only the knowledge files that changed.
- A machine no longer drops off the relay while its bots keep every core busy: the backend runs at normal priority, the
  agents and what they start below it. The test runners of this repository share a limit per computer.
- A voice message no longer gets lost when its chat closes, a call takes the microphone or the app reloads: it is kept
  on the device while you speak and waits in its chat to be listened to, sent or discarded, for a week at most. Swiping
  no longer closes a chat while you record in it, and a recording the system silences shows as paused. A dictation
  whose text did not come can be tried again.
- A note typed on an approval card reaches the bot also when you allow the step, not only when you deny it (#140).
  Claude reads it right after the step, other agents as their next message; the line in the chat names it, and the card
  says that the step itself runs as shown.
- A section can be renamed and deleted in the team map too, also an empty one: long press or right click on its box opens
  the same menu as its heading in the chat list. Until now only the list had it (#138).
- A machine on a slow line no longer keeps showing as asleep: after connecting, two machines compare their chats and only
  what is missing goes over, one part at a time. Before, the whole history went on every connection, piled up in the relay
  and could make it run out of memory, which cut off every machine for some seconds. The relay no longer drops a machine
  that is still taking data and limits what may wait for one (#141).
- An answer to a bot's question or approval no longer hangs in a greyed-out card when the connection was dead without the
  app noticing: the card says "Sending …", the app connects anew and sends the answer again, and if it does not get
  through, the card says so with "Send again".
- With two computers awake, a chat a bot had just opened for a job could close its window by itself: a list from the
  computer that had not synced yet counted as the newest. An older list no longer replaces a newer one.
- The sign-in card for an AI provider no longer flashes up at the start when a machine without a sign-in reports before
  the others. With bots in the list the first steps never show; a lost sign-in is on the status page as before.
- The view of a bot's browser no longer pauses the moment you leave the app, for example to fetch a code: it stays for a
  minute, and after a longer absence or a lost connection it comes back by itself, on the same tab. After ten quiet
  minutes a tap on the picture goes on.
- Your own profile picture shows on top of the team map (and in tasks and missions) right after the start. Until now
  the app fetched it only once the settings were opened, and lost it with every reconnect.
- Answers marked open or done, and a chat's flag, survive opening the chat on another device. A device that had just
  started reported the chat as read without knowing the marks yet, and that deleted them everywhere (#136).
- "New account" in the account menu: the button says "Create account". It promised an invitation link that this way does
  not show, because the device is signed in to the new account at once (#130).
- Back in a chat you left scrolled up, you are at the same message again; left at the end, it opens at the end (#123).
- No loading bar when a chat is shown from memory already; it is refreshed quietly (#127).
- A bot limited to "Selected bots" reaches the bot it creates and can give it jobs (#126).
- Linux and macOS: after a right click in the chat list the list no longer stands still for up to five seconds.
- macOS: the desktop app no longer stands still for about 35 seconds after the start. The machine looked up the host name
  of every open connection meanwhile, for a report it does not need there.
- `hono`, which comes with the Claude Agent SDK, is 4.13.28 (security fixes, #135).

## [1.6.0] - 2026-12-22

### Security
- The large view of a picture takes only a picture's own data or an object URL as its source (code scanning). The
  desktop app's `semver` is 7.8.6 throughout, by an override for the packages that pin 7.7 (ReDoS in range parsing).

### Added
- Claude's sign-in on a server without opening a terminal: the first steps and the settings have a small terminal of
  their own (new frame `claude_terminal`, `setup_status.claudeTerminalLogin`). It runs Anthropic's
  `claude auth login` in the container, shows its output with the link tappable and types the code pasted into the
  CLI; the code travels end-to-end encrypted like every frame and is neither logged nor kept. The steps for the
  container's terminal (`openfolk-login`) stay, folded below.
- An HTML page shows as a page in the app: an attachment (also one a bot sent with `send_file`, in place of Claude's
  artifacts, which bot sessions do not have), a file link in an answer and a click in the file tree open it in the
  view over the chat, wide on a computer, a page with "Back" on the phone. It runs in `webapp/html-frame.html`,
  sandboxed without `allow-same-origin`, under a policy of its own that lets its inline scripts and styles run (a
  `blob:` frame would inherit the app's); the relay, the desktop app and the extension's manifest serve that page so,
  and the app may frame its own files; the page names the policy itself too, for the mobile apps, which serve the web
  app without headers. A page of a bot's folder goes on into the bot's browser (admins; new frame
  `browser_open_file`, answer `browser_file_opened`), served from the folder's static server so its own files load;
  the tree's row menu also has "Open source". A restart of the bot's browser as a window keeps its open pages.
- A PDF attachment opens in the app like a Markdown file, in the browser's PDF viewer (Android's WebView has none:
  there the view offers sharing). Above every file shown large (picture, video, Markdown, PDF) "Open in files" opens it
  on its bot's file page, when it lies in a bot's folder; that page now also shows PDFs, videos and recordings. The
  web app's Content Security Policy allows frames of `blob:` for it, the desktop app turns on Chromium's PDF viewer.
- A container joins without a terminal: `JOIN_LINK=<link from "Add machine">` in the `.env` of
  `docker-compose.local.yml`, and its first start redeems the link into `join.env` in the data volume; later starts
  keep it. A link that cannot be redeemed stops the container with the reason (`docs/running.md`).
- `create_bot` without a folder: a bot made by a bot for coordination or conversation gets a folder of its own with
  its name in the folder for bots, as the editor makes one when its folder field stays empty.
- Single answers marked open or done (#117): the flag in an answer's time line marks it open, then done, then takes
  the mark away; the message menu does the same. Open answers flag their chat, with their number next to the flag in
  the list and in the chat's head, where a tap lists them and jumps there; "Remove flag" sets them done. The marks go
  with the read state to every device and never to the bot. Per device they can be switched off, or every new answer
  can start as open (Setup › App › Appearance).
- README: "What it does for you", everyday examples, how technical one needs to be and what sets OpenFolk apart.
- A routine's result back to the caller: under "Send the result to" a routine gets an address, and every finished run
  is posted there as JSON (status, the bot's answer or the command's output), signed with the webhook's key. So n8n or
  a script can use a bot as one step of a flow. The backend posts it itself, not through the relay; a webhook call can
  name its own address of the same origin with `?callback=…` (n8n's resume URL). Also in `routines.md` ("Result to")
  and for the bots' `set_routine` (`result_url`).
- Routines without AI: "Run only the command, no bot" makes a routine's command the whole run, without a model and
  without tokens. Only when it fails does the bot take over, with the job and what the command printed; without a job
  the run fails and the chat says so. Also in `routines.md` ("Command only") and `set_routine` (`command_only`).
- Skills switch off per bot instead of only being deleted: each skill and command card of a Claude bot's page has a
  switch (admins), a plugin's skill too. Off takes it out of the list the bot's sessions get (the `skills` option of
  the Agent SDK, `Bot.skillsOff`); the file stays and the other bots keep it. Bots can set it with `set_bot_settings`
  (`skills_off`). With "Load all of Claude's skills" the switch shows greyed, since it does not hold there.
- What each skill weighs: at a bot's new Claude session OpenFolk asks Claude for the tokens of each line of its skill
  list (`getContextUsage`, no extra API call) and keeps them with the base load measurement. The skill's card names
  them, and Setup › Usage shows the skill list as a part of the base load, with the five biggest skills.
- "New bot here" in the menu of a section's heading in the chat list (#90): the new-bot page opens with that section
  chosen and a line naming it; the new bot lands in it. The "+" of a section in the team map does the same.
- Machine settings › Browser: "Run the bots’ browser without a window" (#120). The bots’ browser keeps running headless,
  also on Windows and macOS, so the bots keep Playwright and Chrome DevTools, and no window pops up on the desktop;
  the tab "Browser" shows the page in OpenFolk instead. Browsers nobody uses switch at once, one in use on its next
  start.
- The note on a long chat after a pause stands at the end of the chat like the line of a new session, scrolls with
  the messages instead of sitting fixed above the input, has a shorter text and only "Compact" and "Clear"; typing on
  makes it go. The context ring's menu says the same while its conditions hold (cache run out, large context), also
  once the note was answered or switched off under Setup › Bots, with the figures as its tooltip.
- Several ChatGPT sign-ins of one's own for Codex (Setup › AI services › ChatGPT sign-ins): besides the account's own
  login, further plans of the same person, each signed in by Codex's device code into a folder of its own that shares
  threads, skills and settings. With "At a limit, move to my next free sign-in" on, a Codex job at its limit runs
  again on the next free sign-in in the same thread and the chat says so; the status tab names the sign-in the bars
  show. The Claude sign-ins and this share one switch logic (`signin-rotation.ts`).
- README: local models with Ollama through OpenCode (OpenCode's own provider config, which OpenFolk's approval rules
  are merged into), with the container path and what a model needs for an agent (tool calls, context length).

### Changed
- A task's window: "Evaluate" stands in the row of the other buttons, its note no longer shows as a field of its own.
  The first click unfolds the note, the second (or Enter) evaluates, with or without one.
- Setup › AI services: the Claude and ChatGPT sign-ins are no longer blocks of their own below the coding agents but
  part of Claude's and Codex's "Change" dialog; the agent's row counts them once there are several.
- Split view with too few tabs: "Split right" on a bot's only chat keeps it on the left and opens the right side
  empty, with the bot's tab row ("+") and room to drop a tab there; "Close the split" on that side ends it. A file's
  tab has "Split right" / "Move to the other side" and "Close the split" in its menu too, the file then shows on the
  other side (in an empty one if there was none). A chat opened on one side leaves a file shown on the other.
- Person chats show Markdown on both sides (bold, lists, links, code), as bot answers do: texts there often come
  from a bot and showed their stars.
- The list filters "Unread" and "Flagged" are one at a time: a tap on the other switches to it, a tap on the one that
  is on switches it off. "Unread" no longer shows a flagged chat that is read.
- The menu of a chat's tab no longer offers "Delete permanently"; a closed chat is still deleted in the block "Chats"
  of the bot's page.
- The list filter "Unread" leaves out chats still at work: a chat comes in only once it is done and unread. An open
  question or approval counts as unread, even while the bot is at work.
- A section set to "Keep its bots in the section" (and "No section" with that setting) keeps its bots out of the
  list filter "Unread" too, as it keeps them out of "Done, unread".
- A picture or video shown large uses the window: as wide or as high as it fits below the row of buttons, also on
  a big monitor, instead of at most 1200 px wide (#108). Copying and downloading it came with the row of buttons in
  1.5.0.

### Fixed
- A routine's check (and a routine that only runs its command) gets the same environment as the bot's runs: the vault
  values released to it and its folder's `.env`, without the backend's own secrets. Before, a check that queries an
  API did not find its key. Its output and error pass the redactor before they reach the run's note, the chat or the
  prompt.
- Tasks board: a description written in the task's line after its title (`**Title** — text`, also with several anchors in front) shows when the card is opened; before, only indented lines below the title did, and such a card looked empty. Editing it asks the bot to replace that text too.
- The app's window kept more than a core busy while many chats worked (nine at once: about 1.4 cores for the
  renderer). The status frames of working bots draw the chat list once per 250 ms instead of on every frame, and only
  the rows that changed are replaced; an unchanged tab row is left alone instead of being rebuilt and measured; date
  formats are made once; the working line's star is a strip CSS moves instead of text written eight times a second,
  and its words and time are written only when they change. `scripts/perf-busy-chats.mjs` measures it.
- A Claude bot's base load counts its instruction files as Claude Code loaded them: the first request of a fresh
  session keeps each file with its tokens (`getContextUsage` memoryFiles, `measured.memoryFiles` in
  `base-load.json`), and Setup › Usage shows them counted, each file listed, instead of estimating characters that
  took in imports Claude Code leaves out (an @ file outside the working folder). Without a measurement MEMORY.md is
  no longer counted twice, in the instructions and as a part of its own.
- Without a connection to the relay the empty chat list no longer loads for good: after 12 seconds without the relay's
  list of machines it says "No connection to the server", names the relay, offers "Connect again" and says that it
  keeps trying by itself. Google Play had rejected the Android app as frozen after a reviewer saw only "Loading
  chats …".
- No setup cards flashing up at the start: while the desktop app starts its backend it shows a loading bar instead of
  the setup steps, and the web app keeps the sign-in card back until the bots and the engine check are in (the list
  shows its loading bar meanwhile).
- Far fewer git processes: while a bot worked and the app showed its open changes, the list and the overview of open
  repos kept asking for each other, some 300 git starts a minute on a machine with many repos (each also checked by
  the virus scanner). The list no longer starts an overview run, the overview runs at most every 10 seconds and only
  while an app is looked at, the main branch and the people on it are kept for 10 minutes, the quarter-hourly pull
  round skips a repo fetched in the last 5 minutes and fetches two repos at a time instead of six.
- Person chats across machines no longer lose a message to a machine falling asleep: the relay reported it delivered
  as soon as it handed it to the machine's connection, which a sleeping Mac had left dead before the relay noticed. The
  receiving machine now acknowledges every message it takes in (`person_ack`, which the relay passes to every awake
  machine of the sender with the new `all`), and a message stays in the outbox until that comes, going out again
  whenever machines come or go. Machines of an older version never acknowledge; for them the relay's answer counts.
- A bot's question card without text before it: bots kept writing the explanation into their thinking, which the
  chat does not show, and after the refusal asked in plain text, claiming the card would not open. A short thinking
  right before the question now goes into the chat above the card instead; without one the question is sent back
  twice (the second time saying thinking is not shown), and only the third goes through.
- A forwarded message shows rendered in its quote (bold, lists, code), above the input field and in the chat, also
  at the person it went to, instead of with its Markdown marks.
- Attachments in the input field that are not sent yet stay with their chat: another chat opens without them, and they
  are back on returning, like the typed text (#94). A conversation that holds only an attachment is no longer deleted
  as empty when it is left. A pasted picture opens whole in the large view instead of as a cropped square.
- Attachments of one chat message are limited to 20 and to 30 MB together. What does not fit is left out right
  away, with a message that says how many files and how many MB too much; the rest goes in another message. Before,
  a message with many files (e.g. 61 recordings) was refused by the relay as a frame over 64 MB, sent again and again
  and after three minutes marked "Not delivered", without ever arriving.
- Password managers on macOS and Linux: the command lines `op`, `bws` and `keepassxc-cli` are also found in
  `/opt/homebrew/bin`, `/usr/local/bin`, `~/.local/bin` and `/snap/bin`, which an app started from the Dock lacks on
  its PATH, so 1Password from Homebrew showed as not connected. When a command line is not found, Setup › Vault says
  where it was looked for.
- Opening the app, the chat list from this device's cache shows the circle with the initials for a picture that is
  still on its way, until the real picture comes, instead of the drawn figure of a bot without a picture or an empty
  spot while a picture loads.

## [1.5.0] - 2026-12-18

### Added
- Several Claude sign-ins of one's own (Setup › AI services › Claude sign-ins): besides the account's own login,
  further plans of the same person by a token of `claude setup-token`, kept in a private file of the account and never
  sent back. With "At a limit, move to my next free sign-in" (off by default) the bots go on on the next free one, the
  stopped job runs again in the same session and the chat says which sign-in runs and why, also when they go back
  after the reset; a sign-in that would go on on paid usage credits gives way to a free one first. Limits, the status
  bars and the log of the 5-hour windows are kept per sign-in. Never a sign-in of another account
  (local/src/claude-signins.ts; README, "Several Claude sign-ins").
- The key fallback for every account: an account that is not the machine's owner gets its own Anthropic key with its
  own rule and daily and monthly cap; it never uses the machine's key, and the owner keeps the machine settings'.
- Several Claude sign-ins (e.g. Team seats, one per person and account): the usage credits of a sign-in ("extra
  usage") are read from Claude's rate limit reports (`Usage.overage`). The status page says when the bots run on
  them, with this month's sum at API prices, and why they did not carry on (used up, not allowed for the seat); the
  push at the limit says so too, and `get_usage` reports it. Kept per account (local/src/overage.ts).
- A monthly cap for Claude on subscription and key (`claudeKeyBudgetMonthUsd`, e.g. a Team plan's monthly API
  credit) besides the daily one; the settings line names today's and this month's spending.
- The highest fill of every 5-hour window and each limit that stopped the bots (5-hour or weekly) are logged per
  account; `get_usage` shows how many windows reached 25, 50, 62.5, 75 and 100 %, e.g. to see how often a smaller
  plan's 5-hour limit would have struck (local/src/limit-log.ts).
- A chat with a person has a panel of its own in the column next to the chat (tab "Person", the head's menu button):
  a short profile as on a bot's page (picture, name, role), an overview (role, status, chat since, last message), the
  chat's actions (mark unread, flag, favorite, mute, section) and, apart at the end, block and delete. For an admin
  the account's settings from Setup › Accounts follow (name, picture, admin, whom it reaches, machines) with "Open the
  whole setup". Before, the button opened only the chat's menu.
- Person chats have read receipts: when the other person opens the chat, the ticks of your messages turn read, as in
  WhatsApp (`person_read` on the person route, directly between accounts of the same machine). Voice messages to a
  person are transcribed with Whisper too, each side its own copy right after it went or arrived (frame
  `transcript`); before, they stayed "(not transcribed)".
- Bot page with fewer blocks: machine, session, messages and the month's usage are a small line below the head (no
  block "Overview"), whom the bot may give jobs to sits in "Way of working", the voice in "Profile"; what is rarely changed
  in "Way of working" (website, browser tools, all of Claude's skills, own Chrome, Git branches) folds behind "More",
  which the page's search opens.
- Bot page and a person's panel: the block "Actions" stands last and holds deleting (and blocking a person) in its
  card, below the other entries apart by a line; before, they stood on their own below the block.
- Bot page, block "Chats": no "New chat" below it any more; the "+" beside the chat's tabs starts one.
- Bot page, block "Chats": each section (open, closed, on the machine) shows three chats and "Show N more", like the
  other lists of the page; the open chat and a card with its preview unfolded never fold, a search shows every hit.
- Bot page: the block "Instructions" (the bot's own instructions and the RULES.md files) stands right below "Skills &
  commands", as a block of its own with a tab in the row; before, it sat inside "Way of working" further down.
- Rows of tabs that scroll sideways (the chat menu's, the tabs to a panel's blocks, Setup's, Status's) follow the
  mouse: the wheel moves them sideways, and held down and dragged they follow the mouse; the release after a drag opens
  no tab. The tabs to a panel's blocks no longer jump back to the marked one whenever the panel redraws.
- Bot page, block "Skills & commands": each card that may be deleted has a trash can of its own (on hover where there is
  a mouse), so a skill or command goes without opening its page first; it asks first, like Delete on the page.
- A turn that fails because the Claude sign-in on its machine expired has "Sign in again" right under the error:
  Anthropic's sign-in opens there as in the first steps (the outcome comes as a toast), on a server in a container the
  steps for its terminal show in the chat (`HistoryEntry.signIn`). Until a sign-in or a turn that works, the machine
  reports Claude as signed out (`setup_status.claudeExpired`): the settings say "sign-in expired" in Claude's row, with
  "Sign in again" there and in the engine's dialog. Before, they showed "ready", since the stored login looked fine.
- A picture or video shown large has a row of buttons on top, like the file page's head: its name, copy (a picture,
  as PNG), share (where the device has a share sheet), download and close. A Markdown attachment's view has copy, share
  and download as the same round buttons instead of the button "Save".
- File page: the file's name stands large in the head, its folder small beneath. New buttons next to "Download": copy
  the contents, share the file (where the device has a share sheet) and show it in Explorer or Finder on its machine
  (Linux: its folder in the file manager). The menu of a file's tab offers the same.
- README: three new sections. "Cost control" gathers what limits and shows the bots' usage (subscription windows, the
  daily cap on the API key, mission budgets, usage per bot, model suggestions). "For agencies: one closed space per
  customer" names the three ways to keep customers apart (an account, a relay, the customer's own computer). "In
  short" under License answers the usual questions about the AGPL.
- Groups like in WhatsApp: "Team chat" is called "group" again everywhere ("New group", "Group name", "Participants").
  The participants are listed by the sections of the chat list with avatar, name and field of work. A section's box ticks
  all its bots and shows a dash while only some are ticked, like the agent filter of the tasks. The order of ticking
  stays, and the first one is marked "answers without @". "Create with AI" makes a group picture with the image model:
  a symbolic motif from the group name and the participants' fields of work, no people (`SuggestionRequest.group`,
  optional; older backends make a portrait).
- Claude with the subscription on a server, from a phone or iPad: the first steps and Setup › AI providers show three
  steps for a terminal of the container (Coolify's terminal, `docker compose exec`) instead of the button that opened
  the server's own browser, which claude.ai's check turns away. The new command `openfolk-login` in the image
  (`local/src/claude-login-cli.ts`) runs `claude auth login` as the user `node` and says what to do in the app's
  language; the user signs in at Anthropic and pastes the code back into the CLI, OpenFolk never sees it
  (`setup_status.claudeLogin`).
- A bot without a picture of its own is a person now instead of the logo's agent: a woman or a man by its first name,
  one of five skin tones and brown or blond hair, fixed per bot; the hat and clothes of its role in the bot's color, in
  a circle of a pale tone of that color, always with the glasses. "Choose avatar" has the skin tones below the colors
  and every outfit as a woman and as a man (32); a chosen one is stored as a PNG.
- Setup › AI providers › Claude Code shows the account the subscription login runs on (`setup_status.claudeEmail`)
  and "Sign in with another account", Anthropic's own sign-in on that machine (`claude_sign_in`); without a browser or
  terminal there the command `claude auth login`.
- "Only in its own folder" in a bot's settings (`Bot.ownFolderOnly`, `local/src/folder-only.ts`): reads, searches,
  writes and paths in shell commands outside the bot's folder are refused in every approval level, for example for a
  bot in an Obsidian vault. Claude Code's project folder of the bot (its memory) stays reachable. `set_bot_settings`
  switches it on at once and off only behind a card. Best effort: a program of the bot's own and Codex's read commands
  that ask nobody get past it.
- Moving between the two vaults in the tab "Vault" next to a chat: a variable of the folder's .env moves into the
  global vault as an entry for the bots of that folder, a global entry moves into the .env with all its fields
  (`vault_move`); a question first, the value goes from file to vault on the machine, never through the app. Refused
  for reserved names, a name the .env has already and entries from a password manager.
- Password managers behind the vault (Setup › Vault › Password managers; `local/src/password-managers.ts`): a field of a
  vault entry can hold a reference in place of its value, `op://vault/item/field` (1Password), `bws://<secret id>`
  (Bitwarden Secrets Manager) or `keepass://group/entry/attribute` (KeePassXC). The value then lives in the password
  manager only; each machine fetches it with the manager's command line and its own access when a bot starts or signs
  in with `vault_login`, keeps it in memory only and blacks it out of the chats like a typed value. The block shows per
  machine whether the command line is installed and the access works, a manager's page has the steps, takes the access
  write-only (a token in the backend's environment counts too) and lets the lead of all bots set it up in its chat
  (`password_manager_setup`). The vault's list says which entries come from a password manager. Tested live with
  1Password; Bitwarden and KeePassXC against a stand-in for their command lines.
- Machines can be named: the name comes first in "Settings of this machine" and the app shows it wherever it showed the
  machine's name in capitals, on every device of the account (shared setting `machineLabels`). It is only a label: the
  machine keeps its name at the relay, in bots, chats and waking. An empty field goes back to the machine's name.

### Changed
- A computer that signs in under the name of a machine already connected (a `.env` copied with `MACHINE_NAME`) no longer
  just looks asleep: the backend sends its own computer name (`X-Host`), the relay names it to the app (`agents.clashes`),
  and Setup › Machines and the status page say which computer it is and which line to remove; the push warning says it
  too, now also behind the same router. Its own log says the same.
- OpenFolk's own Claude Code missing on a machine (npm left the optional package out) shows as "Claude Code is missing on
  …" with the command (`npm install --include=optional`, in the desktop app: install anew), not as "Sign in again", whose
  button could not help; the backend notices the installation by itself.
- A machine's name taken from its computer name is kept in the data folder (`machine-name.json`), no longer in the `.env`,
  so a copied `.env` does not take it along; a name the backend had written into the `.env` moves there on the next start.
- Links in messages show their full address on hover, and the browser link names whose browser it opens (#114). A right
  click on a link offers "Copy link" for that one, "Copy links" for all of them below it (#119).
- A message's time says "today 09:05" for today and gives the date otherwise, with the year when it is another; its
  tooltip names the weekday and the full date (#116).
- A tall dialog over the settings keeps its title and X at the top while it scrolls, on the PC (#110).
- "No section" in the chat list has a menu: it can keep its bots in place like any section, kept in the account's
  settings (`SharedSettings.restStay`) (#113).
- The Agents view leaves out a section whose bots are all in a running mission, instead of an empty box (#107).
- "Sign in again" / "Sign in to Claude" on a machine without a desktop of its own (backend in session 0): the terminal
  it opens starts the subscription sign-in at once (`claude auth login --claudeai`) and the browser opens; no `/login`
  to type in Claude Code any more.
- A bot's question: Enter in the field of an own answer goes on to the next question, and after the last one sends
  the answers, like "Answer".
- Desktop app: OpenCode is no longer part of the installer (about 80 MB less to download, 200 MB less on disk). It is
  downloaded when it is needed, like Codex and Copilot: by "Free models, continue" in the setup window with the
  progress, otherwise by the backend as soon as OpenCode is switched on or a Langdock key is stored; Setup shows
  "downloading to the machine …" until it is ready.
- Setup has seven tabs instead of fifteen: AI (agents, keys, usage), Voice, Bots (for all bots, Git, missions,
  registration profile, hosting), Access (vault, devices, accounts), Machines, App (appearance, shortcuts,
  notifications, privacy) and About. Each group has a heading of its own; the search and the palette find groups and
  blocks. Everything about voice stands in one place now (reading aloud, dictation, talk mode, language, terms, a
  button to speech recognition per machine), the push preview moved to the notifications, auto-pull and the webhook
  to a block "Git". Rarely changed switches are folded under "More": the job queue and the pause hint, in a machine's
  settings the claude.ai connectors and handing chats over to an IDE or terminal; the shutdown times fold under
  "Times".
- Git sign-in for pushes comes from the vault: `GIT_PUSH_HOST`, `GIT_PUSH_USER` and `GIT_PUSH_TOKEN` (one entry or
  three) set up git's credential helper for the bots that get them, on every engine, and cloning a new bot's
  repository uses them too; "Open changes" no longer warns for a host the bot's vault covers. The fields "Pushing with
  git" left a machine's settings; a sign-in stored there before keeps working, is named there and can be removed.
- Chat list: the row of a further chat has no buttons on hover any more (close, read/unread); its menu of a right click
  or a long press has them, now with "Mark as read/unread" too. Swiping a row to the right on a touch screen sets or
  takes off the flag instead of read/unread; swiping left still closes a further chat.
- The error of an expired Claude sign-in says it in plain words, without commands: "Sign in again" right under it does
  the rest.
- Bot page, block "Routines": an order (next run, last run, name; kept on the device) and a magnifier with a search
  over name, instruction and schedule in the block's head, like the knowledge's, from two routines on. One waiting for
  approval stays on top.
- The chats of a bot are back on its page, as the block "Chats" styled like the knowledge: an order (last active, name,
  last created) and a magnifier with the search in the block's head, each chat a card with chips for its state
  (running, waiting, unread, flagged, closed), "New chat" below. The tab "Chats" of the side panel is gone; "All" in
  the quick pick opens the block.
- Chat list: beside "Unread" a filter "Flagged", both as one switch of two halves like "Sections | Chats"; at most one
  is on, a second tap shows every chat again.
- The context ring's tooltip says how long Claude's prompt cache of the chat lasts: the minutes left and until when, or
  since when it ran out (an hour on the subscription, five minutes on an API key), reckoned anew on pointing at it.
- Open changes follow at once: a bot's command or file write makes its machine look at the repos again within seconds
  (at most one look per few seconds while it works), not only after its answer or every two minutes; an open list of a
  bot's changes loads anew when they changed.
- Split view: it shows the chats of one bot only, and each tab stands either in the left or in the right row, never in
  both. A new split starts with every tab on the left and the one split off on the right; a tab dragged into the other
  row (the main chat too) moves there and opens. The last tab of a side moved over closes the split; a chat of another
  bot, a group or a person from the list ends it too.
- Bot page: the connectors (MCP servers) have a block of their own, "Connectors", a card each with where it comes from
  (OpenFolk, the bot's browser, the folder's .mcp.json, Claude Code for this folder or for all, the claude.ai account); a
  tap explains the source. The block above is now "Skills & commands". A server of the folder hides one of the same name
  from Claude Code's user config, as in Claude Code. Older backends send the names only: cards without a source.
- Bot page, blocks "Knowledge", "Skills & commands" and "Connectors": the search field hides behind a magnifier in the
  block's head; a tap shows and focuses it, a second tap (or Escape in the empty field) hides it and ends the search. The
  order of the knowledge stands small in the same head, without its label "Order" (kept for screen readers). Skills and
  commands are also found by what they are for.
- Claude keeps the system prompt it recorded at the start of a conversation (`snapshot`), until a compaction or a new
  session. A change of the working instructions, rules, settings or knowledge between two starts of the process no
  longer makes the whole conversation be written to the prompt cache anew (measured: 410 instead of 28,974 tokens on
  resuming a chat of 29,000). What changed reaches the bot once, in front of its next message: the new paragraphs, new
  entries of the knowledge index, a new title, thrifty mode (`local/src/prompt-record.ts`). The lines of the chat
  stand last in the prompt, so the chats of a bot share more of their beginning.
- Usage: a cache write weighs twice the input, not a quarter more: Claude Code writes the cache of a subscription for an
  hour, which costs double. Fresh sessions count more in the shares and the ranking.
- "Clear" in the context menu and its explanation say what clearing costs: the new session loads the bot's base load
  again, worth it in a large chat, not in a small one; the same holds for a new chat tab.
- A smaller base load for Claude bots: a session lists only the bot's own skills (its folder, the folders above, the
  user's folder, plugins), no longer the ones Claude Code brings along (code-review, loop, dataviz and others) nor the
  ones synced from the claude.ai account. Their list went into every request, several thousand tokens per new session
  (measured: 41,900 to 35,100 in a folder with five commands and two plugins). "Load all of Claude's skills" on the bot
  page, or `all_skills` of `set_bot_settings`, brings them back for a bot that needs them. Bots also no longer get four
  tools of Claude Code that OpenFolk has its own way for (Workflow, ReportFindings, ScheduleWakeup, ListAgents): some
  5,300 tokens less per new session; a bot can no longer start a workflow or pace `/loop` by itself.
- New logo: three plain people in three colors, instead of the agent with the hat on orange. Without a tile, transparent, it
  is the logo inside the app, the favicon, the tray icon and the icon of the desktop app; on a white tile the PWA icon, the icon and launch screen of the iOS and Android apps and the store
  graphics. The people of the bots keep hat and glasses.
- On a computer without a touch screen, a panel of the side column opened by a click (the icons in a chat's head, its
  tabs) puts the cursor into its search, so typing searches at once; on phones and tablets it does not.
- On the bot's page, avatar and name scroll with the page; only the tabs and the search stay on top (with the line
  "Saved"). The block "Rules" is called "Instructions" and holds, as cards, first the bot's own instructions (the
  former field "Tone and way of working" of the profile; a tap opens a field that saves by itself and says what it is
  for: only this bot, always in full in its prompt), then the RULES.md files of its folder and above.
- Name suggestions for a new bot follow its field of work when one is set and always alliterate (first name and field
  start with the same letter); they ask the smallest, fastest model (Claude: Haiku).
- A bot's question (AskUserQuestion) nobody answers within 30 minutes no longer closes: the bot stops waiting and ends
  its turn, but the card stays open, marked, also after a reload or a restart of the backend (kept for 30 days). An
  answer then reaches the bot as a new message with the question and the answer, and it goes on from there.
- A file of a bot's folder opens as a tab in the bot's tab row, after its chats: the file stands in the pane under the
  head and the tabs instead of the messages, a chat's tab leads back, its x closes it; several files stay open, per bot
  on this device. Before, a file covered the chats as a page of its own.
- The bot's page shows routines, skills and commands, rules and knowledge alike as cards: the name, below it a line of
  at most two rows; a tap opens the card's page (a dialog on wide screens, a page with Back on the phone) with its
  details, its actions and "Delete", whose tooltip says what deleting means (a skill from a folder above: every bot
  that gets it from there loses it too). Routines no longer unfold in place, skills have no buttons in their row.
- A bot that waits for you has a frame of its own: a thicker ring with a halo that stands still, on the tiles and the
  rows of the chat list and on the team map, there with the number of open questions. Before, it looked almost like
  the ring of a bot at work.
- The line "New session: … tokens of context loaded" names the share of the context window and lists below it what
  went in: the parts of the prompt in characters, the MCP servers, plus the engine's own prompt and tools (new optional
  `baseMax`, `baseOf` on the entry).
- Tasks: a card in "Review" looks like the cards of the other columns (no pale picture of the user assumed, its note
  with a dot like "In progress"), and its details let you change title, text, priority, due date and assignee there
  too, also when a question of the bot hangs on it; the question and its answer stand below the text.
- The tab "Vault" next to a chat shows two parts: "Folder vault (.env)" with the variables of the bot's folder and
  "Global vault" with the entries of the account's vault this bot may use (all bots, this bot, a mission it works in),
  each with "Edit"; the search covers both. Each variable of the .env is a card like an entry of the global vault
  (name, value, a secret as dots, "Edit", trash); "Edit" opens it: value, "Save" and "Secret" on one line.
- Removed: Setup: the hidden switch for the official catalog (hidden since its page's way in went); the setting itself stays
  on.
- Removed: The switch "Each run in an empty session of its own" in the routine editor: every routine now runs in an empty
  session of its own, routines from before too, and its answer still shows in the bot's main chat. `set_routine` has
  no `fresh` field any more, routines.md no "Session:" line (an old one is ignored); `routine_save` still accepts the
  field from older apps and ignores it.
- Removed: The block "What the bot gets at the start" on the bot's page; the line of a new session and Setup › Usage show the
  base load. The backend still answers `bot_prompt`.
- Removed: `E2E_KEY=off`: end-to-end encryption is always on. A backend with that line ignores it, uses its own key (or
  generates one) and says so in its log; devices and further machines pair once more. The vault therefore always
  travels between the machines, encrypted.

### Fixed
- Editing an account set up on its owner's computer: whom it can write to and the hand-over are saved even while a
  bot's card is incomplete (the bots then stay as stored, the dialog says so), "nobody" as hand-over and unticked
  contacts stay over a redraw such as "Remove bot", and a new setup starts without bots until one is added; the last
  bot can be removed too (#109).
- Container: after a restart the bots' browser no longer stays dead. The entrypoint clears the lock and socket of the
  Xvfb before (`/tmp` survives a restart), waits for the new one and sets `DISPLAY` only once it runs, its errors go to
  the log; `tini` is PID 1 and reaps dead children. A browser that quits before it answers fails at once instead of
  after 20 seconds, on Linux it is started headless instead, the log names the reason (`browser: <bot>: could not
  start: …`), and the bot's tool gets it with a 502 instead of a bare 404 (#118).
- Browser tools chosen for a bot while the machine has no browser automation set up: the bot's settings say so,
  naming the machine, and the log says it once per bot; the bot still gets only the tools that are there (#115).
- Desktop app, setup window: a sign-in to Claude that the browser did not report back stayed unnoticed (a VPN or an
  extension swallowing the redirect to this computer, the page showing a code instead). The window now looks itself
  whether Claude Code holds a login (`claude auth status`): when it opens, so a computer where Claude Code was
  signed in before counts as connected at once, and every few seconds while the sign-in runs, so a login made in a
  terminal meanwhile ends the step. After a minute without an answer the window says what to do.
- Desktop app: signing in to Codex or Copilot failed with "The Codex CLI is not installed: run npm install …",
  because the installer leaves both out (about 600 MB) while the setup offered them. The sign-in now downloads the
  one asked for first (Codex 170 MB, Copilot 100 MB): the version the lockfile pins, from the npm registry, checked
  against the lockfile's hash, into the user's own folder; the setup window and the first steps show the progress.
  A machine where Codex was signed in before needs no code afterwards. After an update of OpenFolk the backend
  fetches the newer pinned version in the background. The same holds for a checkout installed with
  `npm install --omit=optional`.
- A chat with a person no longer shows a bot's working line ("Untangling … (0 s)"): opened in a pane where a bot was
  working, the line stayed and kept ticking, since the person chat's header skipped redrawing it.
- The mouse wheel scrolls a panel of the chat menu wherever the mouse is: over a title cut off with "…" (a card's
  name) it did nothing, since every element of the panel stopped the wheel's chain (`overscroll-behavior: contain`).
- Messages folded into a Claude bot's running turn were lost when that turn ended with an error (an expired sign-in,
  say): they now go back to the front of the queue, in their order, and are answered after it.
- Tooltips: every mouse-over shows in the app's design. On the team map the bots' circles showed the browser's grey
  tooltip (an empty title of their status ring hid theirs), and so did the lines of the jobs between bots (an SVG
  title); both use the app's tooltip now.
- `npm test` run from a bot session or a terminal of the desktop app could overwrite the installation's real `.env`
  (`RELAY_URL` to a test port, the backend offline after the next restart): the test runner no longer passes on
  `OPENFOLK_ENV_FILE`, `DATA_DIR`, `RELAY_URL`, `RELAY_PORT`, `AGENT_TOKEN` and `E2E_KEY`, and the claim and embedded
  tests point their tools at files of their own (#106).
- Accounts on a phone: the buttons of an account card wrap instead of running over its edge (#111).
- Opening Setup no longer shows "autologin could not be switched" for machines that cannot do autologin: only
  machines that report autologin are asked for its state, one reporting later is asked then, and only a switch the user
  started gets a message when it fails (#112).
- Bots no longer sleep "on" a machine that is on: with the embedded relay (also the desktop app's "on this computer")
  the backend took the host name at every start, and a Mac changes it with the network it is in. The name now goes into
  the `.env` on the first start and stays (`MACHINE_NAME`), and bots of this machine under a former name move to it,
  as long as no other machine shares the relay (not with `RELAY_LISTEN`).
- A Claude login swapped from outside (a terminal, a script exchanging the login files) left the running sessions on
  the old account, and their token refresh could write the old login back. The backend now checks the account every
  2 minutes and starts the sessions anew when it changed.

## [1.4.0] - 2026-12-14

### Added
- Branches by button (`Bot.branches`, switch "Enable Git branches" in the bot settings and `set_bot_settings`
  `branches`): "Open changes" offers a branch of one's own (`<person>/<topic>` from the fresh main branch, open changes
  along, not tracking the main branch), catching up with the main branch, merging it back (main brought up to date,
  `--no-ff`, pushed, branch deleted here and on the remote), back to the main branch and discarding; frame `git_branch`,
  `git.ts branchAction`. A merge git cannot do alone is undone and offers the bot the job in its input field; refused
  while a bot works in the folder. Such a bot's own `git switch/checkout/merge/rebase/branch -D` ask in every level
  (`policy.ts branchAsk`, also in the Claude hook). `GitRepo` carries `main`, `behindMain`, `aheadMain` and `people`
  (authors on the main branch in two weeks), and a repo two people commit to shows the hint for a branch of one's own.
- Flag a chat as in a mail program: "Flag" / "Remove flag" in the list's and the tab's menu, a red flag in the row and
  a block "Flagged" in the list below the running and unread chats (a bot counts as flagged when one of its chats is); a flagged chat stays visible
  in a folded section, among folded conversations and with the filter "unread only".
  The flag travels with the read state (`SeenEntry.flagged`) to every device and machine and stays when the chat is read.
- Browser extension for Chrome and Edge (`extension/`, plan `2026-12-12-browser-extension.md`): the whole web app in
  the side panel (`platformKind` `extension`, bundled like the mobile apps; the relay accepts `chrome-extension://`
  origins), "Send to OpenFolk" in the context menu of a page, a selection, a link or an image, and "Attach this page"
  next to the message box. Permissions `sidePanel`, `activeTab`, `contextMenus`, `storage`, `scripting`, no host
  permissions. `node extension/scripts/build.mjs [--zip]` builds it.
- A bot may work in the user's own Chrome (`Bot.userChrome`, `Bot.userChromeSites`): the tool server `user-chrome`
  (Chrome DevTools MCP with `--autoConnect`, idle after five minutes) attaches while remote debugging is on at
  `chrome://inspect/#remote-debugging`; the machine reports the switch (`machine_capabilities.userChrome`, request
  `user_chrome_check`), the side panel shows it and opens Chrome's page. Payment and banking sites are refused in every
  level, every website outside the bot's list asks (`policy.ts userChromeCheck`). Messages from the side panel name the
  active tab (`send.tab`).
- "Sign in with the vault" (`local/src/user-chrome.ts`): on a page with exactly a vault entry's origin the backend types
  the entry's user name and password into the sign-in form over the local debugging connection, from the side panel
  (frame `vault_login`, admins) and as the bots' tool `vault_login` (their own browser or the user's Chrome). The values
  never reach a frame, the extension, the relay or the bot.
- Claude's helper agents report progress: about every 30 seconds a one-line summary of what a subagent does now, in the
  row of the call that started it (new frame `tool_progress`, `ToolCall.progress`) or in the status line of a
  background task (`BackgroundTask.summary`); `agentProgressSummaries` of the Agent SDK, riding on the subagent's cache.
- "Rewind files to before this" in the menu of the user's own message in a Claude chat: a preview names the files and
  lines, then the files the bot's edit tools changed since go back (`enableFileCheckpointing` and `rewindFiles`;
  frames `rewind_files` and `rewind_result`). The uuid of a message to the CLI now follows from chat and history entry
  (`turnUuid`), so works for messages from this version on; without a running process a short one resumes the session
  for it, while the bot works it is refused.
- "Details" in the context ring's menu (Claude): the context of the running process by category
  (`getContextUsage`) and its MCP servers with state and weight; switch one off for this chat until it starts afresh
  (`toggleMcpServer`, applied again to the chat's next process) or reconnect a failed one (frames `context_detail`,
  `mcp_toggle`, `mcp_reconnect`).
- The recommended rule "estimate effort for doing it with AI" (`aiEffort`) now brings rules of thumb: about 30–90
  minutes of bot time for a planned feature across modules, 5–20 minutes for a single piece, what sets the duration named
  apart (decisions, deploys and reviews, acceptance on the device), the classic estimate beside it where it helps.
- Bots change a bot's settings with the new tool `set_bot_settings`: their own, or those of a bot they may give jobs on
  the same machine (never a bot of an admin's setup, never in a chat with a person). Name, field of work, role, website,
  model, effort, thrifty mode, browser tools, voice, favorite and mute are saved at once; the approval level, tools
  allowed for good (only taken off), whom it may give jobs, the hand-over contact, the folder and working instructions
  that replace others wait for "Apply" on a card. Saved through the frames the app sends. `get_settings` shows the
  bot's own settings and, with `bot`, those of another; `set_settings` also takes `terminalCommandsByBot` (card).
- Voice messages and dictation are transcribed on a machine of the account whose speech recognition runs on a graphics
  card, while it is awake: the bot's machine sends it the recording through the relay and gets the text back, and
  transcribes itself when there is none or it fails. On by default, switched off per machine under Setup › Machines ›
  Voice messages ("Transcribe on a machine with a graphics card"); a machine reports its device in `VoiceSetup.device`
  and to the others (peer data `voice_gpu`, `voice_transcribe`, `voice_text`), and the microphone of a bot whose machine
  has no speech recognition works while such a machine is awake (#96).
- Missions: on the website of an account the team made itself (`vault_store` with the provider's new `url`), every
  team member works in its OpenFolk browser without approval cards: signing in, settings, keys, limits, also outside a
  task and while the mission is paused, noted in the mission's log and the chat. Ordering, subscribing, checkouts and
  card data keep the card, and so do accounts the user attached.
- Setup › Bots › "Recommended rules from OpenFolk": ways of working every bot of the account gets in its system
  prompt, each with a switch, all on by default: tick off what is done in other tasks of the tasks.md too, check
  whether something exists before building it, mind other chats working in the same folder, estimate effort for work
  with AI. The user's own RULES.md and instructions come first; bots can switch them with set_settings (`rulesOff`).
- The lead of all bots sets OpenFolk up more fully: after the experience with AI and AI agents it asks whether it
  should help with the setup; on yes it goes through the goal, the folder structure under the folder for bots, the
  bots there already and a small starting team. Setup › Bots › Lead of all bots has "Open chat" and "Start
  setup" below the choice, which starts this setup again any time (admins).
- With a mouse, hovering the "+" above a bot's chat lists its last closed chats below it: one click brings one back,
  "All chats …" opens the panel. A click on "+" itself still starts a new chat at once.
- Bot browser, easier to use, above all on a phone or tablet:
  - What is typed in the field below the page goes to the page at once, character by character (also an "@" with
    Option, dictation and autofill), instead of after Enter; Backspace and the arrows in the empty field act on the
    page. After a click into a field of the page that takes text, the field below is marked (for a password it says
    so). On an iPhone or iPad a tap on a field of the page opens the keyboard at once: the machine keeps telling the
    app where the page's fields are, so the field below takes the focus inside the tap itself, as iOS demands; a tap
    elsewhere puts the keyboard away.
  - "Paste" puts the clipboard into the page, "Copy" puts the text selected on the page on the clipboard (a code
    from the page, for instance).
  - "Done" at the bottom tells the bot in the chat the browser came from that what it waited for is done (a sign-in,
    a code), instead of writing that in the chat.
  - A check whether a human is there (Cloudflare Turnstile, hCaptcha, reCAPTCHA) on the page shows a hint above it:
    a driven browser, above all on a server, often fails it, and what to do then. The check is only noticed, never
    worked around.
  - As with a browser of one's own: a double or triple click (or tap) selects a word or a line; the pointer takes the
    page's shape (hand over links, text cursor); the picture gets sharper while the connection keeps up and coarser
    when it lags.
  - A file input of the page asks here for the file: "Choose file" picks it on this device (up to 20 MB, several where
    the page takes several) and puts it into the input on the bot's machine.
  - Downloads of the bot's browser go into its profile folder (`downloads`, after the browser's next start) and,
    while the view is open, show as buttons below the page that fetch the file onto this device.
  New input `copy`, frames `browser_view_focus` and `browser_view_copied`, optional `challenge` in
  `browser_view_state`; mouse input with `clicks`, input `files`, frames `browser_view_fields`,
  `browser_view_cursor`, `browser_view_chooser` and `browser_view_download`.
- Tool `message_person` for every engine: a bot writes to another person of the account (a colleague who works with
  the same bots) in the user's chat with them, marked with the bot's name, e.g. a project status instead of a mail. The
  user approves the full text on a card first, whatever the bot's approval level, and the answer goes to the user, not
  to the bot. Without a person the tool lists who can be reached; it is only there when the account has someone.
- The anonymous count of the desktop app also tells new installations from returning ones: a profile's first counted
  update check sends `X-OpenFolk-New: 1`, and every counted check the week of that first count
  (`X-OpenFolk-Since`), so openfolk.app shows new installations per day and how many of a week are still in use. Still
  daily totals only, no identifier; "Privacy" in the settings switches it off as before.

### Security
- A bot no longer gets the machine's own secrets: its engine, the commands it runs, the terminal and a handover to the
  IDE start without the backend's sign-in at the relay, the relay's password and second factor, the end-to-end key,
  one-time codes and the push key. Whoever read them could sign in as the machine or read every chat. The bot's vault
  and its folder's `.env` reach it as before; a bot working in the OpenFolk folder itself no longer gets these
  secrets from its `.env` either, which is also the backend's.
- The name of a routine in `routines.md` keeps no comment marker: nested `<!--` in its heading are taken out as well
  (code scanning).

### Changed
- Panel "Chats": an unfolded closed chat or session of the machine has "Continue" with its label at the bottom,
  right before "Delete permanently"; it does what the row's icon "Take over" does.
- Long lists on the bot page fold like those in Setup: routines and skills show the first three from five on and
  "Show N more"; the knowledge folds each group (own, folder, all bots) on its own, the button at the end of the group.
  A search shows every hit, an opened routine (one waiting for approval) never folds, another bot's page folds again.
- Approvals in the tab "Tasks" instead of badges and alerts: a block "Approvals" on top of the tab lists the approvals
  of missions and of bots waiting in their chats, each with "Allow" and "Deny" there, and the repos a machine could not
  pull; all count in the badge of "Tasks". The badge on "Setup" and the block "Alerts" on the status page are gone; a
  mission's approval, a machine awake and a usage limit no longer make an entry in `notifications.json` (the push stays),
  only a stuck repo does.
- Setup › AI services shows each coding agent and each provider of pictures and voice with its logo, as the vault
  does for its logins; the vault now follows right after the AI services.
- "For you to do" no longer caps the open points: a bot can put as many as it needs on the list (the former limits
  were 10 per bot and 50 per account).
- The chat list shows a bot's context share from 60 % on, in amber, and from 80 % in red as before, with the figures in
  its tooltip; no ring around the avatar, the list stays calm (#91).

### Fixed
- The context ring drops right after a compaction (`/compact` or automatic), not only with the next answer.
- The Linux AppImage starts without `libfuse2`, which Ubuntu 22.04 and later no longer install: it is built with the
  static AppImage runtime. Before, it did not start at all there, without a word. CI now starts the AppImage and the
  .deb package themselves on a stock Ubuntu, not only the unpacked folder.
- Bot browser: a character typed with Option (Mac, iPad keyboard) or AltGr (Windows, Linux), such as "@" on a German
  layout, reaches the page again. It went as a key with Alt, which the page took for a shortcut, so no "@" could be
  typed into the Claude sign-in.

## [1.3.0] - 2026-12-10

### Added
- Jobs between bots, checked: a job for a busy bot on another machine now goes into a conversation of its own there
  too (its machine decides on arrival, `TurnSpec.routeOnArrival`), not always into the main chat's queue; a second
  job while the main chat is about to start (pulling first) no longer takes it for free; a conversation made for a
  job takes the main chat's thrifty mode and thinking effort and is archived by itself once its result went back,
  unless the user wrote in it (`Conversation.job`).
- On a subscription (Claude, Codex) usage shows as a share of the plan's weekly quota instead of dollars at API
  prices: on result cards, routine runs, the costliest turns, per bot in the usage overview ("This week about 12 % of
  the Claude weekly quota"), in `get_usage` and the weekly report. The engines report only how full the window is;
  the backend spreads that over this machine's turns by weight (`plan-share.ts`, `plan-weeks.json`), so the bots'
  shares add up to the reported fill and work in a terminal counts in. Dollars stay on an API key. New optional
  `quotaPct`/`plan` on `ResultCard`, `UsageTop` and routine runs, `week` in `usage_summary`.
- Commands on the bot's page: "Skills, commands & connectors" lists Claude Code's slash commands (`.claude/commands`
  of the folder, the folders above, the user and plugins) beside the skills. A play button runs a skill or command in a
  new chat with the bot (Claude gets `/name`, Codex a sentence naming the skill); the trash can deletes commands too.
- Thrifty mode per chat, for every engine: a chip next to "Plan" in the model switch. On, the bot gets rules that
  spare tokens (read files selectively, hand broad searches to a subagent on a small model, limit command output, read
  nothing twice, report briefly, suggest a new chat for a new topic) and runs at low thinking effort unless the chat
  chose a level. A new session has the rules in its system prompt; a switch in the middle reaches the bot once with
  the next message. The model chip says "Thrifty". New frame `thrifty_mode`, optional `Bot.thrifty` and
  `Conversation.thrifty`.
- Tool `get_usage` for every engine: a bot reads its own token usage of a month (sums, what started the turns,
  routines, chats, models, base load, costliest turns, the Claude plan's windows) and, with `week`, what stood out in
  the last 7 days against the 4 weeks before. All bots only when its user is an admin. Figures and names, no chat
  content.
- Weekly token report: "Set up weekly report" in the usage overview opens the routine editor filled in for the bot
  you pick (Mondays 8:00, empty session, a small model). Its built-in check `openfolk:usage-week` runs no model in a
  quiet week; otherwise the bot gets the findings and names at most five points, each with one suggestion.
- A smaller base load on Claude: the tools a bot needs rarely (settings, routines, the vault, setting itself up, 20
  of them) no longer travel with every request; Claude loads their descriptions on demand through its tool search.
  Measured on a fresh session: about 7,800 tokens less per request. Daily tools (jobs, files, knowledge, history,
  result card) and the mission tools are there at once as before; the other engines are unchanged.
- A new session shows how much context it loaded: after its first request a small line in the chat, "New session:
  24,500 tokens of context loaded" (system prompt, tools, CLAUDE.md, knowledge and the first message), with
  "Optimize context", which opens the bot's base load in Setup › Usage with its breakdown open. Not for a routine's own
  run or a group. New field `baseLoad` on an event entry.
- A long chat after a pause offers compacting as soon as it is opened: when a Claude chat's context is large (from
  100k tokens by default, set under Setup › Bots, "Never" switches it off; no share of the window) and its prompt cache has run out (an hour on the subscription, five minutes on an API
  key), a line above the input offers "Compact now", "Clear context" (a new session, with "Undo" in the chat) or "Not needed", before anything is typed; a message typed during
  the compaction comes after it. Sending is never held up: without an answer the message goes out as it is,
  and the line goes away the moment the chat goes on: typed, spoken or sent from another device. New account setting
  `pauseHintTokens`.
- "New session with handover" in the menu of the context ring, for every engine: the bot writes a short note for
  itself, the session ends, and the next message starts a new one with the note in front instead of the whole chat.
  New frame `handover`.
- Thinking effort per chat: a button left of "Plan" in the model switch picks a level of the chat's model (Claude low to max, Codex
  as its models name them). "Default" names the level that really runs: Claude's settings (an `/effort` in a terminal,
  `effortLevel`, `modelSettings`, capped by `maxEffortLevel`) or Codex's `model_reasoning_effort`, else the model's
  own as the engine reported it. A chosen level shows on the model chip. New frame `chat_effort`, optional
  `Bot.effort`, `Conversation.effort`, `ModelInfo.efforts` and `ModelInfo.effort`.
- Routines in an empty session of their own: each run of a new routine starts without the main chat's history, so
  a daily check no longer carries a long conversation along; its messages still show in the main chat. A switch in
  the routine editor, `fresh` in `set_routine` and "Session: empty / main chat" in `routines.md`; routines from
  before keep the main chat. New optional `Routine.fresh`.
- Default model of an engine in Setup: the settings of Claude and Codex under "Coding agents" have "Default model";
  the choice is written into the engine's own settings (Claude's `settings.json`, Codex's `config.toml`), so new chats
  on "default" and a terminal session on the machine start on it. A change made there by hand shows within 30
  seconds. Claude offers only names without a version (Opus, Sonnet …), which run the newest model after an update;
  without one in its settings the field shows the model Claude Code runs. Codex keeps "As Codex (now …)". Beside it
  "Default thinking effort" (`effortLevel` in Claude's settings, `model_reasoning_effort` in Codex's config), its
  first entry naming the level that runs without one, e.g. "As Claude Code (medium)". New frames
  `engine_default_model` and `engine_default_effort`, `engineDefaults` and `engineEfforts` in `machine_settings`,
  `ModelInfo.effortOwn`.
- Jobs can wait for a busy bot: with "Let jobs for a busy bot wait in its main chat" in Setup (off by default), a
  job from one bot to another that is working waits in that bot's main chat and runs there with what it knows,
  instead of starting in a new conversation without it. New account setting `jobQueue`.
- Release notes that invite reading: the highlights of a version as short cards, the full notes folded below them,
  and a call to join the community, recommend OpenFolk or star it on GitHub, with its author, which stays at the bottom of the pop-up.
  An unobtrusive list next to the title picks an earlier version and shows its notes instead; the section of older
  versions below is gone. The desktop app shows them by itself on its first start after an update, once per version.
- Usage broken down: the usage in Setup has a month picker, and per bot a folded breakdown by what started the
  turns (messages in the chat, routines, jobs of other bots, missions, going on after the limit), per routine and
  per chat, with the input split into new, read from the cache and written to the cache. Below, the costliest jobs
  of the month over all bots; a tap opens the answer in its chat. Counted by the backends from now on, as the
  engines report it.
- Base load per bot: the usage breakdown shows what a bot carries into every turn before it does anything, measured
  as the context of the first request of a new chat (Claude and Codex), and the parts of its system prompt in
  characters (OpenFolk's lines, house rules, working instructions, knowledge index, the folder's CLAUDE.md and rules,
  Claude's MEMORY.md) with its MCP servers.
- A lighter knowledge index: the system prompt lists at most 25 facts per scope (before 60), the user's preferences
  and ways of working always, the others by how often and how lately the bots read them, facts changed in the last
  14 days first; descriptions are cut at 140 characters. The rest stays one `read_knowledge` away.
- Browser tools per bot: on the bot's page, "Browser tools" gives a bot those of its machine, Playwright only or
  none (its browser in the app stays). The usage counts the tool calls per MCP server and suggests turning them off
  for a bot that used none this month, or keeping Playwright alone; new frame `bot_browser_tools`.
- Routines in a file: the routines of a folder's bots also stand in `routines.md` in that folder, kept in sync both
  ways (name, bot, schedule, trigger, model, active, wake, webhook, check, instruction; runs and webhook keys stay in
  the backend). A new routine or a new check from the file waits for "Approve" on the bot's page before it runs.
- The subscription's limit as a trigger: a chat whose turn ended at the Claude or Codex limit goes on by itself after
  the reset ("Do not continue" on the line in the chat), and routines can start when the limit is reached or reset
  (routine editor, `set_routine`, `routines.md`).
- The favorites at the top of the chat list show a bot's field of work below its name (shortened, the whole of it on hover).
- "Saved" right at the field: after a change in the settings or a bot's settings saves, a green check with "Saved"
  shows next to the field's label for two seconds (a toast only where no field was changed).
- The bot's page lists its connectors next to the skills: OpenFolk's own, the browser, those of its folder and of
  Claude Code's user config, and the claude.ai connectors when they are on.
- Skills on the bot's page one per row like the routines, each saying where it comes from: the bot's folder, a folder
  above it (named), the user skills of the engine (Claude or Codex) or a plugin.
- The knowledge on the bot's page is one list grouped by who sees it ("Only this bot", "All bots in this folder", team
  chat, "All bots"), without the scope tabs and kind chips; a new fact asks who should see it. A new folded block "What
  the bot gets at the start" shows the texts of a session's start: OpenFolk's part (role, house rules, working
  instructions, knowledge index), the CLAUDE.md files and rules, on Claude also MEMORY.md (new frame `bot_prompt`).
  A trash can on a skill's row deletes it after asking (admins; not a plugin's skill; a shared one warns that the
  other bots lose it too).
- The folded "CLAUDE.md of the folder" is gone from the bot's page.
- A background task shortened to "Still running: …" shows its whole description on hover (list, chat head, status
  line); a tap on the status line shows it there, a second tap shortens it again.
- A bot's picture comes three ways: "Upload picture", "Choose avatar" (the logo's agent in every outfit and bot color,
  "Automatic" first) and "Create with AI" (a photo by the image model). The drawn portraits and the drawing kit are gone;
  without an image model's key "Create with AI" (and `make_avatar`) points to Setup › AI services instead of drawing.
- A search at the top of the bot's page (finds blocks, fields, facts and routines like the search of Setup) and of the
  panel "Tasks" (filters its tasks as you type). Setup in the chat menu has the same head and search field as the other
  panels.
- "New" in the chat list is no longer pinned to the foot of the list; it comes after the last chat.
- "Settings" is now called "Setup" (bottom button and page, gear icon) and also opens as a tab in the chat menu
  right of "Bot", there entirely inside the panel with the search fixed on top. The Setup search hides behind a
  magnifier like the chat's. Sub-pages open as a pop-up from a row with a summary: coding agents (like the other AI
  services), a machine's settings, two-factor, relay claim, keyboard shortcuts, the registration profile and a
  mission's own profile. More tooltips instead of help text: an ⓘ on the headings and many fields of Setup, the machine
  settings without any open help text (state lines such as "Not set up" short, the explanation in the ⓘ). Long lists in Setup (machines, coding agents, API
  keys, devices, usage, hosting, vault, accounts) show the first three from five entries on, and "Show N more". The ⓘ
  now shows on phones and tablets too: a tap shows the explanation, the next tap closes it; with a mouse it stays on
  mouse-over. The last open explanations of the bot editor and routines moved into the ⓘ as well. The info column
  next to Setup is gone; its explanations of the blocks are now in the ⓘ of the headings.
- Claude bots know what they sign in with (the machine's subscription and its folder, an API key, Langdock or the
  account's own sign-in): asked about a sign-out they say they sign nobody out and point to Setup › AI providers
  instead of guessing at causes.
- The terminal's saved commands are kept per bot now: each bot (and so its folder) has its own chips. The commands saved
  for all bots before are the starting list of a bot until it saves or removes one of its own.
- Desktop app: "New window" opens a further complete OpenFolk window, signed in like the first. In the File menu
  (Ctrl+Alt+N, on the Mac in the Window menu), the tray menu, a right-click on the app's icon in the taskbar (Windows)
  or the Dock (macOS), and the menu of the logo top left. That menu also has the app's update below a line: "Check for
  updates", or "Restart and update to <version>" once a version is downloaded.
- A chat into the IDE again at one click: "Open this chat in <IDE>" in the chat tab's menu and the list's menu.
  Only where the chat's machine has an IDE set up and the chat runs on Claude; it asks first, as before.
- Split like VS Code: "Split right" in a chat tab's menu puts that chat into a second pane next to the first, each with
  its own row of tabs; "Move to the other side" and "Close the split" in the same menu, and an x left of the search in each head while split.
  "To the main chat" left the tab menu. At most two side by side, only
  where both have room; a narrower window shows the active one, a phone has no split. The split comes back after a
  reload.
- The order of a bot's chat tabs is the same on every device: dragged on one, it is kept with the bot on its machine
  (new frame `tab_order`, optional field `tabOrder` of a bot) and comes along to the browser, the desktop and the
  phone. An order dragged on a device before stays until the first drag.
- A chat's tab is marked read or unread in its menu (right click, long press) instead of a dot that showed on hover; the
  tab's dot only says "working", "waiting" or "unread". A double click on a conversation's tab renames it right there
  in the browser with a mouse too, not only in the desktop app.
- Langdock as an engine: the models of a Langdock workspace through its API, with a key in the settings of the machine
  (AI providers, Langdock), checked with Langdock before it is stored. Claude models run on Claude Code with Langdock's
  address, the others (GPT, Gemini …) on OpenCode with Langdock as its only provider; the Model Gateway where the
  workspace has it, otherwise the classic API (then only Anthropic's and OpenAI's models). EU region.
- A bot can enter in the settings what it set up itself: `set_settings` now takes every setting of the account, of the
  machine it runs on and the relay (claim with the setup code, leave, book), `get_settings` shows them. Harmless values
  are saved at once; approval levels, push preview, git pulls, sign-ins, engines, shutdown, folders, keys and the relay
  first show a card with "Apply" and "Not now". Keys come from the bot's vault or a file in its folder, never as a value.
- In the desktop app, "Choose …" for a folder on the computer the app runs on (a bot's folder, the folder for bots, the
  knowledge folder) opens the system's folder dialog, starting at the folder set so far. The app's own picker stays for
  the browser, the phone and folders on another machine.
- A search at the top of the settings: it finds the blocks, fields, switches and machine sections the page shows, also
  by the words of their hints, names the block of each hit, and a tap (or Enter) scrolls there, opens a folded section
  on the way and lights the place up for a moment.
- Plan mode per chat for bots on Claude: a button at the top of the model switch; while on, the composer's chip says
  "Opus · Plan", the bot only reads and plans, and its plan comes as a card "Carry out this plan?" whatever the bot's
  approval level. Confirming it ends plan mode and the bot carries the plan out; rejecting it with a reason keeps it
  planning (new frame `plan_mode`, optional field `plan` of a bot and a conversation). Other engines have no plan mode.
- Cleaner pages with a mouse: explaining hints under headings and fields fold into a small "i" after them, whose tooltip
  is the hint's text; icon buttons without text show their label as a tooltip. Phones and tablets keep the hints as
  text. Status lines and warnings stay visible everywhere.
- Large downloads show how far they are: a file from the machine comes in pieces of 1 MiB (optional field `parts` of
  `file_get`, new frame `file_part`), and a panel at the top shows its name, the share in percent and the megabytes so
  far, for every file the app fetches (download, video, image). Older backends and apps keep sending and taking the
  file in one frame.
- The chat list shows what waits: a person's message you have not answered gets the hourglass and the colour of
  "waiting for you"; a chat whose bot gave another bot a job and waits for its answer says "waiting for <name>" in a
  quiet line. A chip with the hourglass in the head of the list counts the chats waiting for you (approvals,
  questions, unanswered people), also on the phone, and opens the oldest of them.
- Approval cards warn in one line about the kind of risk: "Cannot be undone" (deleting, resetting, force push, dropping
  tables), "Leaves this computer" (push, publish, deploy, ssh, a foreign MCP tool) or "Changes sign-in or security"
  (rights, scheduled tasks, secret files) (`approvalRisk` in `local/src/policy.ts`, optional field `risk` of an
  approval). An expired card of a foreign MCP tool keeps "Next time allow always" for the tool or its whole server.
- A bot that wants to replace working instructions it already has (`set_profile` with `tone`) shows a proposal card
  with the new text first, "Not now" or "Apply", whatever its approval level; a first setup and the other fields save at
  once as before. OpenFolk's own cards no longer offer "Always allow".
- An accent color per bot: a line in its color on its answers and its approval cards, taken from its picture or the
  color of its figure; per device under Setup › Appearance, on by default (`webapp/js/bot-accent.js`).
- Mission Control: a mission's card and page show the next scheduled cycle in this device's time, with the machine's
  time and zone beside it where they differ ("Tue 10:00 (09:00 UTC)"); its page gives the cadence in words next to the
  cron text and says that it runs in the local time of the mission's machine, naming its time zone, and so does the
  form's hint. Only the mission's machine sends the zone and the next cycle (new optional fields `timeZone` and
  `nextCycle` in `Mission`, never stored), so the list of another machine keeps them (#97).

### Changed
- Thinking effort without "Default": the effort switch of a chat and the default effort in the AI coding settings mark
  the level that really runs (from the engine's settings or the model). Tapping that level in a chat takes its own away
  again; "Default" stays only where the machine does not know the level.
- The bot's settings show the rules (RULES.md) inside "Way of working" instead of in a block of their own.
- The bot's page no longer has "Move to a chat of its own"; the menu of the bot's row in the chat list keeps it.
- The bot's page is the same whichever of its chats it is opened from: the same entries as from the main chat.
  "Delete chat" for a further chat moved into its tab's menu (right click or long press), next to "Close chat".
- Bots made by a bot (`create_bot`), by a mission and at setup get the level set for new bots, "never ask" too; until
  now they got "before risky actions" instead. A bot still cannot choose "never ask" itself.
- "Write as package" left the menus of a bot's row and page. The bot's settings show "Offer in the agent
  marketplace" in its place, greyed out and marked as coming soon; a bot still writes itself as a package when asked.
- The menu of a bot's row in the chat list no longer has "Edit bot": "Info, routines" opens the same page with its
  settings.
- Folder knowledge always points from AGENTS.md now: the first fact makes an AGENTS.md if the folder has none,
  and its CLAUDE.md imports it (a new one with `@AGENTS.md`, one of its own gets a marked block unless it names
  AGENTS.md already). A pointer of before in CLAUDE.md moves over; the last fact takes out only what OpenFolk wrote.
- The knowledge is a block of the bot's page again, below the routines; the chat
  menu has no tab "Knowledge" any more. The bot's tab and the button in the chat's head show the agent figure instead
  of the gear.
- Role suggestions for a new bot reworked: CEO first (instead of Chief of Staff), then Development, Cloud & Hosting,
  Sales, Support, Bookkeeping, Mail, Social Media, Website & Landing Pages, Apps, Research, Product Scout and Community,
  each with working instructions that ask before anything goes out.
- Reading aloud: "Automatic" takes Gemini, ElevenLabs and Inworld before OpenAI, whose speech models end on
  2027-01-06 without a successor for single audio files; from that day OpenAI reads nothing and a choice of "OpenAI"
  counts as "Automatic" (`OPENAI_SPEECH_END`). The choice says until when it works.
- The tab "Tasks" in the tab bar shows a check mark instead of the columns of a board.
- The bot's settings page without the remaining explanations: the lines about the folder, the repository read from
  the folder (now the field's mouse-over) and the voice of the device are gone; a new bot keeps them, and what a
  folder check finds (clone, no push access) still shows.
- Setup on the PC: what opens from them (adding an AI key, a person, a machine, a vault entry, a hosting, the
  release notes …) is a dialog over them with an X again, closed by Escape or a click beside it, no longer a second
  column next to them. On the phone it stays a page with "Back".
- Chat list: a folded section shows next to its count what goes on inside, as one dot, the strongest first (a chat
  waiting for you, a bot working, something unread; mostly in sections that keep their bots in place). "No section"
  folds like the other sections and stays a built-in heading that cannot be dragged. The tooltip of "New" names the
  shortcut for a new bot (Ctrl+N, or the one set) (#91).

### Fixed
- New bots of a mission team got no picture since the drawn portraits were removed; they get the automatic avatar now.
- The favorites row no longer jumps back to the start a moment after scrolling it sideways.
- Two pasted images with the same name (both "image.png") no longer overwrite each other: each attachment keeps a
  file of its own (#100).
- "New mission": the checkboxes for the vault and the registration profile show their label again (#101).
- A model the machine refuses (not valid for the bot) no longer stays in the picker: the old one comes back and the
  chat says why (#103).
- Deleting an account: its row says "being deleted …" until the relay confirms it, then it and its sign-in on this
  device go at once; "Edit" on an account the relay no longer knows offers to remove the sign-in instead of doing
  nothing (#105).
- The model button named another model than the one that ran: a chat set to the default starts without a model, and
  Claude Code then takes the model of its settings (`/model` in a terminal, `ANTHROPIC_MODEL`, a folder's
  `.claude/settings.json`) before its built-in default, while the app showed the built-in one. The default now
  names the model of those settings, per machine and per bot folder; a change there is noticed within 30 seconds
  and the chats on the default start on it with their next message.
- Chat menu panels: the search comes first wherever there is one (Files and Vault had the path above it), and the
  content follows the tabs closer.
- The cloud agent finds its hosting skills again after its folder moved or it runs on another machine: a session start
  puts back the ones missing in its folder (changed ones stay), instead of the prompt naming skills that are not there.
- The right-click menu (and the long press) works on chats and agents found by the list's search too.
- Saving a bot in its editor no longer drops the main chat's plan mode.
- Mission Control on the PC: its overview, a mission and the builder had no arrow back, so from a mission there was no
  way back to the settings; the arrow now leads to the overview and from there to the settings, as on the phone.
- `npm run desktop:install` waited without end at "[3/4] Quitting the running app" while an app with a profile of its
  own ran (`npm run desktop:fresh`): its `--quit` reached only the app with the usual profile. It now sends one per
  profile of the running apps.
- Cursor and the other engines on ACP: the context ring and its menu with "Clear context" show also when the engine
  reports no token count (an empty ring with a dash), and "/" in the composer suggests the commands the agent
  announced for its running session; a command sent as the first message of a new session stays at the start, the
  bot's instructions follow it (#92).
- Claude: after a new sign-in the bots' sessions start their process anew (a working one after its job), so the
  connectors of the claude.ai account are there again without restarting the backend. This happens after a sign-in
  from the app, when the machine turns from "sign in" to ready, and in a session whose turn failed on the expired
  sign-in (#95).
- Joining a machine with an invitation or a setup link (`npm run join`, the desktop app) no longer spends the
  single-use link on a machine that cannot keep it: the tool first checks that it can write the `.env` and the data
  folder and otherwise stops before redeeming it, naming `OPENFOLK_ENV_FILE` (in a container the `.env` is often
  mounted read-only). Should writing fail after the relay took the link, the values go to `join.env` in the data
  folder instead of being lost. The desktop app says both in its own words; `docs/running.md` describes the container
  case (#102).
- A chat scrolled up to read no longer jumps to the end when something arrives: another bot's answer to a job (a bot
  handing out jobs gets several in a row), a message the bot just read leaving the queue, or the history drawn anew
  from the machine (a reconnect asks for it). Only your own message and the arrow down go to the end; at the end the
  chat follows as before (#104).

### Security
- Sign-in, field "Invitation link" and the scanner on the start page: a link of another relay opens that relay's page
  rebuilt from the checked address and hash, no longer the text as typed. A text like `javascript:0//#pair=x%0a…`
  passed the check as "https://javascript:0" and ran as a script in the relay's page (code scanning).
- tasks.md: the title and steps of a point "@you" lose comment markers until none are left, and `--!>` too; removing
  one could join a new one (`<<!--!--`) and break the hidden part of the line (code scanning).

## [1.2.0] - 2026-12-08

### Added
- Knowledge as a second brain, after the model of Obsidian: a fact points to another one with `[[name]]` in its text
  (not inside code), and every fact knows the facts that mention it (`local/src/knowledge-links.ts`). `read_knowledge`
  names them ("Mentioned in"), `remember_fact` tells the bot about a link without a fact, renaming a fact in the app
  carries the links to it along, and the system prompt asks the bots to set links. The backend counts which bot read
  which fact when and in which chat (`local/src/knowledge-use.ts`, `knowledge-use.json` per account, per machine and
  not synced, like the usage): `read_knowledge` with a name on every engine, and on Claude a `Read` of a fact's file
  in `knowledge/`; the index in the prompt is no read. The bot info carries both as optional fields of the facts
  (`links`, `backlinks`, `use`). The knowledge moves from the bot's page into a tab "Knowledge" of the chat menu
  (`webapp/js/knowledge.js`): search over all scopes, the scopes as tabs, the kinds as chips, ordered by last change,
  last use, most use or only those never used; a fact's page shows its links (a missing one opens a new fact of that
  name), the facts mentioning it and who read it when. The bot's page keeps a line with the count that opens the tab.
- Rules of your own for every bot, as files of your repos: OpenFolk reads `RULES.md` from a bot's folder and from
  every folder above it and puts them into the system prompt in full, the outermost first and before the bot's own
  instructions, for every engine (`local/src/rules.ts`; at most 8,000 characters per file, a longer one is cut and
  the bot told to read the rest). Where no file holds, the prompt carries a short block of basic rules (secrets,
  sending things outside, deleting, unknown scripts). The bot's page lists the files that hold for it (`BotInfo.rules`,
  optional). The rules reach a session when it starts. "Create rules" on the bot's page writes a first `RULES.md` from
  templates (security, privacy, acting outside, AI labelling) into the bot's folder or, admins only, a folder above it
  (new frame `rules_create`, `BotInfo.rulesPlaces`; never overwrites); the open sessions below it start anew. A bot's
  change, move or deletion of a `RULES.md` (file tools and shell) asks for approval on every approval level, "never"
  included; Claude sessions check it in their PreToolUse hook as well.
  The head of a `RULES.md` (front matter) is enforced (`local/src/rules-hard.ts`): `deny_paths` (relative to the file
  or absolute, `*` and `**`) are refused to file tools, searches running through them and shell commands naming them,
  on every level; `always_ask` (command words, `/regex/` or tool names with `*`) and `allowed_hosts` (WebFetch and
  download tools: curl, wget, Invoke-WebRequest, scp, ssh …; a target that cannot be read asks too) ask on every
  level, "read" included. The heads add up from the outermost file in; hosts intersect, so a folder further down only
  tightens. Claude sessions check it in a PreToolUse hook, as reads skip canUseTool. The bot's page lists what holds
  (`BotInfo.rulesHard`, optional) and, for Codex, that harmless read commands run without asking there.
- The knowledge of all bots as Markdown in a repo: a new machine setting "Folder for the knowledge of all bots"
  (`MachineSettings.knowledgeFolder`, main account only, an existing folder inside the allowed ones) puts the scope
  "all" into that folder's `knowledge/` with its `INDEX.md`. It is one with that folder's own knowledge, so the bots
  working right there see it once and a deletion through either scope leaves the tombstone for the sync. The
  backends keep syncing it, so bots outside the folder and machines without it lose nothing. Setting it moves the
  facts out of the data folder (the newer state wins), clearing it copies them back and leaves the files in the repo;
  each start moves facts that reached the data folder meanwhile.
- Sign in to Claude with the subscription on a server, from the phone: on a machine without a desktop that has a
  display nobody sees (the backend image now brings Chromium and Xvfb, `--build-arg BROWSER=0` leaves them out),
  "Sign in to Claude" in the first steps runs `claude auth login` with an opener in `BROWSER` that hands the link to a
  browser of its own with a throwaway profile. The app shows it as a browser view (`claude_sign_in` answers with the
  new value `via: 'view'`, `browser_view_open` takes the botId `@claude-sign-in`, owner only); Anthropic's page signs
  in, the CLI takes the redirect on localhost itself, and OpenFolk never sees a code or a token. The browser and its
  profile end with the sign-in. In a container Chrome runs with `--no-sandbox` and `--disable-dev-shm-usage`.
- Booking a relay: while a machine runs the relay itself, Settings › Devices and security offers "Book a relay" (€9 a
  month incl. VAT at openfolk.app, a paid offer of Flowdesk GmbH, billing address in the EU only), with links to its
  terms, cancellation policy and privacy notice. The payment page opens in the browser, the app waits, and once paid the machine sets the relay
  up and moves there by itself; the page follows with the pairing link. An unpaid order can be cancelled, which also
  closes its payment page. New frames `relay_order` (`start`, `cancel`) and the
  fields `relayShop`, `relayShopUrl` and `relayOrder` of `setup_status`. With a relay booked there, the same place
  offers "Manage subscription" (the payment provider's customer portal) and "Cancel" (the shop's cancellation form,
  no sign-in), `relayAccount` in `setup_status`; an order the shop refuses ends with the shop's reason. The backend orders at the relay shop (`RELAY_SHOP_URL`, by
  default `https://relay.openfolk.app`, `off` switches it off), keeps the order in the data folder across restarts,
  picks up address and setup code with a secret only it knows once the checkout is paid, and claims the relay; every
  browser of the main account gets the pairing link there. The setup code never reaches a client.
- After going back from a booked relay, its subscription runs on: "Manage subscription" and "Cancel contract" stay in
  Settings › Devices and security until "Hide" (`relayAccountKept` in `setup_status`, `relay_order` action `forget`).
- The bots' browser as a window on the user's desktop: a backend without a desktop (a Windows task in session 0) has
  the desktop app start it in the user's session (a handover job, `launchOnDesktop`); the desktop app says it is there
  with `~/.openfolk/handover/desktop-app.alive`. In the desktop app on the bot's own computer, "Open the browser" brings
  that window to the front (`browser_show`, answer `browser_shown`) instead of the view in the chat menu, which stays
  for every other device. Such a window stays open when the backend stops and is not ended as unused while it is not
  minimized.
- The way back from a relay claimed from the app: "Back to the built-in relay" in Settings › Devices and security, after a
  confirmation that says which devices lose the connection; `relay_leave` starts the embedded relay again, answers `relay_left`
  with a pairing link there and moves the backend back (`relayLeave` in `setup_status`). Offered only for a relay
  claimed from the app (`RELAY_CLAIMED` in the .env, written by the claim), never for a machine that joined someone
  else's relay.
- Vault: a bot that needs a credential only the user has prepares the entry itself (`vault_add` without a value: name,
  title, label, website). The vault lists it with "Value missing", and opening it leaves only the value to type in;
  the bot gets the variable once it has a value. Bots no longer ask for a name to be created by hand or for a value in the chat.
- Tasks begun and not finished: `- [/]` in the tasks.md (also read: `- [~]`) puts a task under "In progress" on the board without a chat started by "Implement". Dragging a card to "In progress" marks it so instead of starting a chat, back to Open unmarks it, ticking it off makes it `- [x]`; an open card's window has "Started". Bots whose folder has a tasks.md learn the marks in their system prompt.
- Browser automation per machine: Settings › Machines › Browser has a button "Set up browser automation". It installs
  Playwright MCP and Chrome DevTools MCP with npm into the data folder (no entry in the Claude settings needed any
  more), and every bot on the machine gets both, with any engine (Claude, Codex, OpenCode, Hermes …), attached to the
  bot's own browser that the tab "Browser" shows. Playwright's snapshots go into the data folder, not into the bot's
  repository. "Update" brings both to their newest versions.
- The tab "Team" at the bottom is now "Agents" with a group of people as its icon, and has two tabs of its own: "Team" (the map
  as before) and "Marketplace". The marketplace, marked "Coming soon": ready-made agents shown as the CV of someone looking for a job
  (picture, personal details, strengths, tools, cover letter, what they take over and need to start). A read-only
  preview with nine example agents; "Hire" and "Job interview" are not active yet.
- The machines in the settings can be sorted by dragging their grip, with a mouse or a finger, or with the arrow keys on it. The order is a shared setting of the account (`machineOrder`) and applies to every list of machines: the status page, the bot editor's and the chat's choice of machine, waking, packages, VS Code and the messages about backends.
- Desktop app: when it runs on another machine than the open chat's bot, a hint above the composer names both and
  offers "Move to <this machine>" (or "Do not ask again", per bot and machine). Only a hint, never a move by itself:
  two open apps on two machines would pass a bot back and forth.
- Tab "Browser" in the column next to the chat (admins only): the bot's browser live from its machine, to click and
  type in, for a sign-in, a two-factor code or a captcha the bot cannot do, also from the phone with a field for its
  keyboard. Each bot gets a browser of its own (Chrome, Edge or Chromium, `BROWSER_PATH`) with a profile of its own,
  started on first use and ended when unused; a Claude bot's Playwright MCP attaches to it
  (`PLAYWRIGHT_MCP_CDP_ENDPOINT`), so the bot goes on where the user signed in. Pictures go as frames through the
  relay like everything else, one at a time as fast as the app takes them. A switch in the machine's settings turns it
  off. A Claude bot that needs the user there writes the link "Open the browser" (`#browser`), which opens the tab on
  its browser; approval cards of the browser tool have "Show the browser". An empty browser shows the website of the
  bot's folder: its own field "Website in the browser" (an address, or a folder or HTML file of the folder; also set by
  the bot with `set_profile`), else a dev server started from the folder, else a
  virtual host of the machine's Apache serving the folder, else a built site (`dist/`, `build/`, `out/`,
  `public/` … with an `index.html`) on a static server of its own on 127.0.0.1. A page someone opened stays; the
  button "Website" in the address bar goes back to it. New optional `Bot.website`, `home` in "browser_view_state" and
  the navigation `home`.
- Webhooks for routines: a routine can start from outside through its address `<relay>/hook/<token>` (a POST from
  GitHub, Forgejo, n8n, a script), with a schedule or without one. The relay knows only the token's hash and passes on
  only that the hook was called; with "pass the content on" the bot gets the call (method, event headers, body up to
  64 KB) as data from outside, which the relay then sees. Calls can be required to be signed (GitHub, Forgejo, Gitea,
  GitLab); a wrong signature is a failed run with its reason. Calls during a run, or within a minute of the last,
  start one run together. A machine that is off is woken for a routine with "wake", and the call is handed over when
  its backend connects. `set_routine` switches the webhook on and names address and key, `list_routines` shows them.
- ElevenLabs and Inworld as voices for reading aloud: their API key goes into the AI services of the settings like
  OpenAI's and Gemini's, and either can be chosen as the voice ("auto" takes them after OpenAI and Gemini). A bot can
  have a voice of its own with each: ElevenLabs' 19 "Infinity" voices (its default voices are gone after 2026-12-31),
  which read any language, and Inworld's German and English voices for the language of the settings. ElevenLabs reads
  with `eleven_multilingual_v2`, Inworld with `inworld-tts-2`; a text over Inworld's 2000 characters goes in pieces.
- Hermes Agent (Nous Research) as a fifth engine over ACP: a bot or a chat can run on "Hermes" or one of the models its
  provider offers. Hermes is installed on the machine (`uv tool install "hermes-agent[acp,mcp]"`) and set up there with
  `hermes setup` (OpenRouter, OpenAI, Gemini, a ChatGPT subscription, the Nous Portal …); OpenFolk never hands it keys.
  It gets the app's tools, continues its sessions, and its approvals always come to the bot's approval rules (OpenFolk
  sets them to "manual"): file changes and the commands Hermes considers dangerous ask, harmless commands run. Its
  memory and the skills it writes itself stay in `~/.hermes` on the machine. On machines that stored their choice of
  engines before, Hermes starts switched off.
- Tab "Tasks" in place of the bell: the tasks.md of every bot as a board with the columns Open, In progress, Review and
  Done, or as the list of the panel. A card shows the task's number, its priority (from its block, Critical to Low) and
  its due date as badges. The board sorts by priority, by due date or as in the file, and each column can sort on its
  own; a filter shows one bot. Where a card stands follows from its chat: "Implement" moves it to In progress, a point
  the bot asks of you or an approval to Review. Dragging a card does what its column means (implement, tick off, open
  again, back to open); on a phone the columns are tabs, Review first when something waits there. The points the bots
  need from you are on top of the tab, its badge counts what waits for you.
- Tasks are ticked off on their own when the chat working on them ends without an error and with nothing open for you.
  Where a review matters (anything that reaches outside, changes the bot could not check, a decision it made for you)
  the bot asks for it with a point "Review: …", and the task waits in Review until you answer. Settings → "Tick a task
  off when its chat ends with nothing open for you" turns this off.
- Due dates in the tasks.md: "📅 2026-12-20" at the end of a task's first line (also read: "due 2026-12-20", "fällig
  bis 20.12.2026"); set on the card, the bot writes it. A task's own "!1" to "!4" or "P1" to "P4" outvotes its block's
  priority. The bot writes into the file in the language set in OpenFolk, or in the file's own language.
- The plans of a bot's folder (`.claude/plans/`) stand in the tab "Tasks" under "Plans": a fifth column on the
  board, a section in the list, newest first. A plan counts as open until a "Status:" line near its top says done;
  "Done" on its card writes that line, "Include archive" shows the done ones too, a tap opens the file.
- A task deleted in the app came back: its line in the file's overview stayed, and the bot took the task for lost
  and restored it from git. Deleting now takes the overview line along, and the bots are told that a task missing
  against git was removed on purpose.
- "Implement" on a card goes straight into the task's new chat, like "Evaluate"; the board keeps its place for
  coming back.
- The board's picker is "All agents and people" and is grouped like the chat list: each section with its agents and
  people, then those in no section, then you and the other people.
- The board's picker takes several at once: a box before each agent and person adds it to the others, the box of a
  section picks all of its agents and people; a tap on the row still shows that one only.
- The tasks in a bot's panel end with a block "Plans": the open plans of its folder, newest first; a tap opens the plan.
- "Evaluate" also on cards in progress and in review: the chat working on the task says where it stands, what is
  missing and how it would go on, without changing anything; the end of that answer does not tick the task off.
- The result card shows the bot's full answer below it at once, no more "Full answer" to unfold.
- Wider than a phone the board stands still and each column scrolls on its own; a redraw keeps every column where
  it was.
- "Evaluate" takes an optional note ("Mainly the cost"), so the bot weighs what you want to know; Enter in the
  field evaluates.
- On a phone a task's page closes with a swipe to the right, and the board keeps its column and place when you come
  back from the task's page or from a chat.
- Done tasks move out: a ticked task gets the day ("✅ 2026-12-06"), and after 14 days the backend moves it with its
  lines into a tasks-done.md beside the tasks.md, a block per month, newest first, so the tasks.md stays short and a
  bot reading it reads no history. "Include archive" on the board adds those tasks to Done and to the search, to
  read only. A done card shows the day it was ticked off. On each card the bot now stands at the foot with avatar,
  name and role.
- Cards can be assigned to people: "👤 Sven" (or "👤 Sven, Anna") at the end of a task's first line, chosen under
  "Assigned to" in the card's window from you and the people of the account; the bot writes it. The card shows their
  avatars; a card in Review without one shows yours, faded, without writing it. The agent filter lists the people
  below the agents and shows one person's cards across all agents; the search finds them by name. The people
  themselves see nothing of it yet.
- "Evaluate" beside "Implement": the task's chat opens and the bot explains and weighs the task (approach, effort,
  risks, open questions) without changing anything; ask it more there. The card stays in Open until "Implement",
  which then starts the work in that same chat, with what was said there.
- The board follows the tasks.md at once, also when it changes outside OpenFolk (edited by hand, a git pull): the
  machine of the bot watches the folder while an app looks at its tasks.

### Changed
- Git pull, more often and more useful: a repo is fast-forwarded over open changes too, as long as the new commits touch other files (before, any open change blocked it); before a bot's job its repo is brought up to date (at most every three minutes, the chat says when commits came in); a repo that cannot be fast-forwarded (commits of its own, or open changes on the incoming files) shows once as an alert in the status tab, whose button "Have the bot bring it up to date" puts that job into the bot's chat for you to send; and "Webhook for pushes" in the settings gives an address for GitHub, Forgejo or GitLab, whose call makes the machines pull at once instead of within 15 minutes.
- The tasks in a bot's panel are plain rows now, without the checkbox and the buttons "Implement" and "Delete": a tap opens the same window as the task's card on the board (description, Work on it, Evaluate, Done, priority, due date, Delete), a task "@you" with its steps and answer. The board's list view does the same.
- Claude bots now follow a folder's `AGENTS.md` too: before a Claude session starts, a folder with an `AGENTS.md` and no `CLAUDE.md` (nor `.claude/CLAUDE.md`) gets a `CLAUDE.md` holding only `@AGENTS.md`, which Claude Code imports. A `CLAUDE.md` of the folder's own is never touched; the bridge goes again when the `AGENTS.md` is gone. A fresh folder stays empty.
- The knowledge of a folder (scope "folder") lies in `knowledge/` in the folder, one Markdown file per fact with an `INDEX.md`, instead of the hidden `.openfolk/knowledge/`. The folder's `AGENTS.md` (else its `CLAUDE.md`, else a new `AGENTS.md`) gets a short marked block pointing to the index, so Claude Code, Codex, Cursor and others find it outside OpenFolk too; it goes again with the last fact. Facts at the old place move over by themselves; where `knowledge/` is a folder of the project's own, they stay at the old place.
- Desktop app, "Allowed folders …": no "Save" button any more; adding or removing a folder saves by itself (changes in quick succession once), and the backend restarts as before once no bot is working.
- Desktop setup in three fixed steps. Step 1, always first: "Connect a coding engine", Claude (subscription) on top and chosen, then Claude (API key), Codex, GitHub Copilot and the free models without an account. Signing in needs no backend yet; the app keeps the choice (an API key only checked, in memory) and switches it on once the backend runs, then restarts it once. An engine connected on this computer before counts as done. Step 2 shows only after step 1 and is the fork "What would you like to do?" with two large buttons, "Set up OpenFolk anew" (bots and chat on this computer) or "Bring OpenFolk to this computer" (it then asks how: "Invitation link", "QR code from the phone", "Own relay server", formerly "URL and password"); each way says whether this window only signs in or bots run here too. Step 3 follows from it: "Folders for the bots" with "Set up this computer", or the fields of the way and the folders after the sign-in. The folders lost "(optional)", the address field says "Address", the API key's button "Check and continue" instead of "Save", and the German texts say "Rechner" throughout.
- The chief: a new installation of its own (relay on the same machine) gets as its first bot "Chief", the lead of all bots (`settings.lead`), in the folder for bots itself (the root above the other bots' folders). Once an engine is ready it sets OpenFolk up with the user: it looks at what the setup made (bots for repos, folders), asks for experience with AI agents and the goal, keeps both as knowledge for all bots, suggests a small team and makes the bots the user agrees to (`local/src/setup-bots.ts`, `chief-setup.json`). Machines joining a relay get no chief.
- Desktop setup, step 4 "Bots for your projects": when the folders of step 3 hold Git repos (subfolders down to two levels, and the folder itself; a chosen folder that is a repo and holds repos, like a workspace, comes first and unticked), a box per repo, all ticked, and "All"; each one ticked gets a bot named after its folder at the backend's start (`setup-bots.json`, `local/src/setup-bots.ts`), folders with a bot already are skipped. Step 3 has one field for the folder, to type or paste into, and "Choose …" for the system's folder dialog, instead of a list with "Add" and "Remove"; the window "Allowed folders …" keeps its list, its button says "Choose another folder …" while the default applies and "Add another folder …" once one is chosen. New installations get the default folder `openfolk` in the home folder, lower case; an `OpenFolk` there already stays.
- Desktop setup, step 1: Hermes as an engine ("Hermes (own provider)"): the page shows the two commands for a terminal (`uv tool install "hermes-agent[acp,mcp]"`, `hermes setup`), checks every few seconds and with "Check again" whether Hermes is installed and has a model (`ai-setup.mjs hermes`), and goes on to step 2 once it has.
- Sign-in page of the web app and the mobile apps in the words of the desktop setup: the list says "How do you get in?" instead of "Choose a setup method", the way "URL and password" is called "Own relay server", its field "Address" instead of "URL".
- Desktop setup: when a backend runs on the computer already (the scheduled task "openfolk local" of a working copy, or a node process of the backend), step 3 says so and offers "Use as window only" first: the window signs in at that relay as a device, without a second backend under the same name. "Set up this computer" stays below it.
- Desktop setup: after the phone approved the QR code (or after an invitation or a password), step 1 says it is done instead of showing its button and fields again, which looked like starting over; step 2 follows below as before.
- A chat whose context is above 80 % shows the share as a small red figure in its row of the list (e.g. "85%") instead of a red dot, which next to the dot of something unread looked like two of the same.
- Voice messages are set up per machine, so the machine's row on the status page now has "Set up voice messages" while they are missing there (or "again" after a failed setup), and its line says how far the setup is. Model and device stay in the machine's settings.
- "New chat" opens at once: the app chooses the chat's id and opens it empty, its machine makes it under that id meanwhile (no more waiting tab "New chat …"); the session starts with the first message as before. An older backend that makes its own id still works, the chat opened then gives way to its one.
- A chat moves up in the list as soon as something is typed into it, as a new message would, and its row shows "Draft: …", now also while the chat is open. Emptying the field gives it back its place; the order stays after a reload (this device).
- The bot's page has a new order: overview, routines, knowledge and skills first, then the settings (way of working, working with others, voice), the profile last, then the actions.
- At the very bottom of the chat list, "Mark all as read" reads every chat with something unread at once; it shows only while something is unread.
- Chat tabs can be dragged with a finger on phone and tablet too: hold a tab, then move it; lifting it without moving still opens its menu.
- What a bot needs from you (ask_user) is a task of its tasks.md now, marked "@you" ("@du" in German) with a hidden
  comment the app routes the answer by; on the board it stands in Review, in the list in its block, with its steps
  and the answer. Ticking or deleting it answers it, so the bot always hears of it. The separate list (todos.json) is
  gone: its open points move into the tasks.md of their bots once, on the machine each bot runs on, and the old file
  is kept as todos.migrated.json. Points no longer sync between machines; the file travels with the repository.
- The alerts are a block on top of the tab "Status" now, their number in its badge; the bell's tab is gone.
- Desktop setup: each of the three steps has an "i" beside its title that opens a short explanation right below
  (which setup method fits, what the allowed folders do, how the AI providers differ), and one line under the chosen
  option says what it means. The tagline no longer speaks of coding.
- Chat list: with a machine ready and no bot yet, a card "Your first bot" says in plain words what a bot is and opens
  the editor for a new one.
- "Clear context" in the menu of the context ring no longer asks first, it clears at once. The chat says "Context cleared, new
  session started" with "Undo" right next to it (no message over the composer) while nothing came after it: the bot's
  machine then puts the old session back with its context size, as long as no new session has started.
- Chat list: the button "Collapse/expand all chats" now sits at the right end of the row with "Sections | Chats" and
  "Unread", no longer at the bottom beside "New".
- Chat list: when a bot is folded and one of its hidden chats has finished (or waits for an approval), a tap on the bot
  opens that chat instead of the quiet main chat.
- Chat tabs: a click on a tab was sometimes lost and needed a second one, when a status frame redrew the tabs during the
  click or the mouse moved slightly (which started a drag). Both count as the click now.
- Chat tabs: the dot for unread or working sits in the middle of the line, like the x.
- Large picture view: the mouse wheel zooms in and out towards the pointer (up to 8×); zoomed in, the picture moves
  with the pressed mouse. A plain click closes the view as before. On a phone it works like the photo app: pinch
  with two fingers, move the zoomed picture with one, a double tap zooms in and back out; a single tap closes.
  Several pictures of one message page on from there: a swipe on the phone, the arrows beside the picture or the arrow
  keys on a computer, with "2 / 3" below.
- To do: deleting a task from the tasks.md is now done by the bot's machine itself and at once, like ticking it off; no
  job goes to the bot any more. An overview or counts elsewhere in the file stay as they are.
- Machines: joining a relay now always writes the machine's name into the `.env` (`MACHINE_NAME`), and a machine that
  joined without a fixed name writes it at its next start. A Mac changes its host name with the network; the relay,
  which binds the token to the name, then refused every sign-in.
- Chat list: an account that runs on its own computer only (setup link) sees "Your computer is not connected" while
  that computer is away, instead of the note about the inviter. The desktop app adds "Set up this computer", which joins
  the computer anew even when its backend runs but is refused.
- Desktop app: when the key was missing at sign-in and comes later (typed in), the app offers to set up this computer
  once more instead of leaving it for the session.
- Chat tabs: tabs scrolled sideways no longer jump back to the open tab when a status frame redraws them; only opening
  another tab brings it into sight.
- Chat tabs: a long press on a tab opens a small menu right at the tab on the phone, not a page of its own.
- Status: a row of tabs at the top like the settings, one per block (alerts, machines, quota, open changes); a tap
  jumps to the block, while scrolling the block at the top is marked.
- Interface: every head (chat list, chat, status, settings, missions) has the same height, and so has the second row
  below it (the list's filters, the chat tabs, the tabs of status and settings), with the same background; the lines
  run through side by side. The list's search row belongs to the head.

### Fixed
- Codex bots can use the tools of MCP servers that ask first (Zernio, for one): Codex's question about an MCP tool call, and any other question of an MCP server, is an approval card of the bot now under its approval level; until now it was declined unseen and the call failed with "user rejected MCP tool call". A form is answered with its defaults; one whose required fields have none, or a link to open, is still declined.
- The light dot of a read chat in the chat list shows only while the mouse is over its row; its place stays, so nothing moves. On a touch screen it is gone (marking unread stays in the swipe).
- The chat tabs on top no longer grow wider when the mouse is over them: the x and the read/unread dot now lie over the end of the name instead of beside it.
- Your own messages no longer show the copy button in their time line; copying stays in the message's menu.
- Cursor models whose id carries parameters (`cursor:grok-4.7[context=256k,reasoning_effort=high]`) can be chosen for a chat and a routine; they were refused as "Invalid model" (#88).
- Chat menu: scrolling in a panel stays there and no longer goes on in the chat at the end of a list. The section
  headings of "Chats" and of the bot page look alike (small capitals, as meant; a general rule made them 15 px). On
  the phone the searches of "Chats" and "Files" are folded away until the panel is pulled down at its top; "Changes"
  has a search of its own that finds changed files by path or repository.
- Phone: moving the row of a chat's tabs to the right no longer closes the chat. Swiping back works everywhere
  else; rows that scroll sideways keep the gesture for themselves.
- Task board: "To the bot's chat" in a task's window (and "Work" on a task already running) left the window open over
  the chat, so the app seemed frozen. The window closes now.
- The own profile picture shows wherever you appear, like a bot's avatar: on top of the team map (instead of the sign
  of a person), at the tasks you created in a mission and on the cards of the task board that are for you (before
  only initials). A new or removed picture shows there at once.
- The queue above the input no longer shows long done messages as waiting after a bot moved to another machine: a bot's chat loads its history from the machine it runs on, and the sync takes over the marks read, moved, deleted and discarded from the other machines (before only new entries and likes).
- The relay image has `curl`: Coolify's health check runs it in the container and, without it, counted a new container as healthy at once, so a deploy moved the traffic before the relay listened. The image's own `HEALTHCHECK` uses it too, with a start period.
- Moving a bot with its work no longer stashes the changes of other bots: when a bot staying on the previous machine
  works in the same repo, the work is copied instead of set aside with `git stash`, and the moved bot's chat says so.
  Before, a move took the uncommitted work of every chat in that working copy along into the stash.
- A file a bot sends (`send_file`, the screenshot of a result card) is copied into the chat's uploads at once, so it still opens after the bot deletes its temporary file; a download of a file that is gone says so in words instead of `ENOENT … stat`.
- The macOS desktop app checks for updates again: it read the signature check's report (`codesign -dv`) from the
  wrong stream, took itself for unsigned and never checked, so it neither updated itself nor counted as active.
  Installations up to 1.1.0 need this version installed once by hand.
- Chat tabs: a tab stays in its place. The tabs are no longer sorted by working, unread or the newest message but stand
  in the order the chats were made in (or dragged into); a tap that reads a chat no longer moves it. The chat list
  still sorts by activity.
- Like: a thumb up instead of the heart, outlined in grey and filled in the accent colour once liked, also as the mark
  on a message in a chat with a person.
- Messages: "Copy" is also a button right in the line below the message (next to read aloud and like) and says
  "Copied"; "Like" is back in the message menu as well.

### Security
- Dependencies updated for known vulnerabilities: `ws` 8.23.1 (relay and backend, memory exhaustion through pongs),
  DOMPurify 3.5.1 (web app), `cross-spawn` 7.1.2 (command injection on Windows), and for the desktop and mobile
  builds `tar` 8.1.3 (forced, as electron-builder and Capacitor still ask for 7), `minimatch` and `glob`.

## [1.1.0] - 2026-12-03

### Added
- Desktop app: a bot folder outside the allowed folders gets a button "Allow this folder" in the bot editor instead of
  the words about `ALLOWED_ROOTS` and the `.env`. The app asks in a dialog of its own, creates the folder if it is
  missing, adds it to its list and restarts the backend (once no bot is working); the editor then saves by itself.
- From the source: a new installation without `ALLOWED_ROOTS` sets the default folder for new bots to `OpenFolk` in
  the home folder, as the desktop app does, so a bot without a folder of its own no longer lands directly in the home
  folder. Existing installations keep theirs.
- Suggested next message, as in the Claude Code plugins: after a turn you started, a bot on Claude predicts your next
  message, and the empty input field shows it greyed; Tab or the arrow in the field takes it, to be changed or sent.
  Not for routines, jobs of other bots, team chats and the other engines. New frame `suggestion` and the optional
  field `suggestion` of `history`.
- Catalog of checked agents in the app: "Install from a package" lists the agents of the catalog above the address
  field; a tap shows the preview of exactly the checked version, marked "Checked", while a package by an address of
  your own is marked "Not checked". The official catalog on openfolk.app is on by default (`CATALOG_URL` names another,
  `off` none) and can be switched off in Settings › Bots for every machine of the account (new shared setting `catalog`).
- Catalog of checked agents, backend part: `CATALOG_URL` names a `catalog.json` (schema 1: id, repository, tag and
  commit, name, role, summary, publisher, license, engines); the frame `catalog` lists its agents, and `package_preview`
  with `catalogId` installs exactly the commit that was checked, refusing a tag that points elsewhere now. The preview
  of such a package carries `curated`.
- Keyboard shortcuts of your own: Settings › Keyboard shortcuts lists every command, a tap on its key records a new
  combination (Esc cancels, Backspace removes it), one already taken moves over with a note, Ctrl+C/V/Z, zoom and
  close stay the system's. Per device; the shortcuts so far keep their keys. New and without a key at first:
  microphone (on, pressed again send or insert the dictation), discard the recording, voice conversation, attach,
  send later, stop the bot, read the last answer aloud, automatic reading, new chat, close chat, unread, to the end,
  status, notifications and the tabs of the chat menu. The overview (Ctrl+/) shows your keys and leads to the settings
  with "Change", the desktop app's "Go" menu shows them too.
- The relay's version on the status page next to its address and in Settings › About. When the relay is older than
  the app or a connected backend (major.minor only), a line on the status page says so and the status tab gets a "!".
  The relay tells it in `relay_hello` (new optional field `version`), the backends pass it on as `relayVersion` in
  `backend_status`; a relay before 1.1.0 sends none and shows as "unknown (older than 1.1.0)" (#76 by @SvenvanB,
  fixes #69).
- Desktop app: the update shows what it does. "Restart now" opens a small window "Installing OpenFolk {version} …"
  while the backend ends, and the Windows installer then runs with its own progress window instead of silently. The
  download's progress shows in Settings › About, on the taskbar button (the Dock on macOS) and in the dialog of "Check
  for updates" (#77 by @SvenvanB, fixes #68).

### Changed
- Demo accounts of the store reviewers (`DEMO_ACCOUNTS`) run Claude on the API key of the backend's main account once
  that account set Claude to the key, so the demo bot no longer depends on a Claude login that expires and the card
  "Sign in to an AI provider" goes away for reviewers. Every other account still never uses the owner's keys. So the
  reviewers cannot empty that key, a demo account always runs on Haiku, whatever its bots are set to, and starts at
  most `DEMO_DAILY_MESSAGES` turns a day (default 50, `0` = no limit); past that its chat says "Demo limit reached for
  today" instead of starting a turn.
- `npm run desktop:fresh` starts the installed Windows app with an empty profile, to try the setup as after a fresh
  installation; it also works from OpenFolk's terminal tab and leaves the real app and profile alone.
- Desktop app on Windows and Linux: "Later" in the dialog "Update ready" means not now. Quitting no longer installs
  the update, so no administrator prompt comes as a surprise; the app asks again at its next start. This revises #58.
  On macOS the update still installs on quit, which Squirrel.Mac needs for "Restart now" (no prompt there). The dialog
  comes to the front, says on Windows that the administrator prompt may appear behind other windows, and while the app
  waits for a working bot after "Restart now" it can be cancelled (#77 by @SvenvanB, fixes #68).
- A bot's settings on its page: "Saved" now shows in the page's head, which stays in view while the settings scroll,
  green with a check mark next to the bot's name and gone after two seconds. A save that did not go through shows
  "Not saved" in red there, with its reason below the head, until the next save works; before, both sat at the end of
  the settings, out of sight. A new bot and the move dialog keep both above their buttons (#78 by @SvenvanB).

### Fixed
- Bot settings: the field "Repository" of a bot whose folder is a repository already only shows the folder's origin,
  with a note that the address is read from the folder and changed there. It looked editable, but clearing it and
  saving did nothing and the address was back on the next opening. It stays editable where the address is used: a new
  bot, a move, another folder or machine than the bot's own, a folder without a repository (#79 by @SvenvanB).
- Bot settings: while a save still clones its repository the line no longer says "Saved" too early.
- Missions: a bot that a team member makes with `create_bot` while working for the mission joins the team the way
  `mission_add_member` makes one: in the mission's folder and list folder, reaching the team only and reached by it,
  only by the supervisor and, up to level 2, after the user allows it. Before, it landed outside the mission, out of the
  supervisor's reach, and could give every bot of the account jobs. On a turn for the mission a member reaches only the
  team, also one the user added with "all bots"; in its own chats it keeps its list (#81).
- Missions: a project folder given as a name without a path is made in the folder for new bots (otherwise the first
  allowed folder), as the hint says, instead of in the backend's working directory, which in a container refused
  "Save as draft" with "Folder does not exist: /app/…" (#80).
- Liking a bot's answer and taking the like back right away no longer leaves it liked: when both landed within the
  same millisecond, the taking back was dropped and the bot still heard of the like.

## [1.0.0] - 2026-11-30

### License

- **OpenFolk changes its license from MIT to the GNU Affero General Public License, version 3 (AGPL-3.0-only),
  starting with this version.** Every version up to and including 0.8.x stays under the MIT License for good.
  What stays allowed: running OpenFolk yourself, in your company and for your customers, setting it up and hosting it
  for others, changing it and passing it on, also for money. What is new: whoever passes on a changed version, or
  runs a changed version as a service for others, offers them the source of that version under the same license;
  hosting for others stays allowed, also changed.
  [LICENSING.md](https://github.com/OpenFolk/OpenFolk/blob/main/LICENSING.md) says how we read the license: separate
  works that only use OpenFolk's interfaces (agent packages, skills, MCP servers, programs talking to it from outside)
  and whatever your bots produce are not regarded as covered; an additional permission allows combining OpenFolk
  with the Claude Agent SDK and the GitHub Copilot CLI. Other license terms are available on request. The name
  "OpenFolk" and its logo belong to Flowdesk GmbH and are not licensed with the code.
- **The agent package format is Apache-2.0** and lives in a repository of its own (specification, JSON Schema,
  validator), independent of OpenFolk's license: anyone may build, check and publish packages, free or paid, under
  the license they choose.
- **Contributions come in under a contributor agreement** ([CLA.md](https://github.com/OpenFolk/OpenFolk/blob/main/CLA.md)): you keep your copyright and allow
  Flowdesk GmbH to license your contribution under other terms as well; Flowdesk commits to keep it publicly
  available with its source. A check on every pull request asks for it once. Contributions made before under MIT are
  named in [NOTICE](https://github.com/OpenFolk/OpenFolk/blob/main/NOTICE) and stay available under MIT.

### Added
- **The vault of a folder is its `.env`.** A tab "Vault" in the column next to the chat (admins only) and Settings ›
  Vault, which lists every bot folder, show the variables of
  the folder's `.env` as the machine reads them now and write every change into the file at once, so the two never
  differ. The first variable creates the file (in a git repository after putting `.env` into the `.gitignore`). The
  bots in the folder get its variables as environment variables, the secret ones are blacked out from the chats, and
  `vault_add` writes there with `place: "folder"`. A secret is write-only in the app, a host stays readable; which is
  which follows the name and can be switched. New frames `vault_folder`, `vault_folder_save`, `vault_folder_delete`.
- The folder tree lists a `.env` or key file by its name, marked "credentials"; a tap does not open it. The `.env` of
  the bot's folder opens the folder's vault, any other points to Settings › Vault. The content of a key file never
  leaves the machine (new optional field `FileEntry.secret`).
- The own answer to a bot's question can be spoken: a microphone next to the field records like the composer's, a
  second tap ends it, and the machine's transcript goes into the field.
- A tab "Chats" first in the column next to the chat: the bot's main chat and further chats (with the dots for running
  and unread), then the closed ones with their date; a tap opens one or brings a closed one back, an × closes one,
  "New chat" at the bottom starts one. It replaces the entry "Earlier conversations" and its page on the bot's page.
- "Restart now": while a requested backend restart waits, the hint names what holds it up (the bots working, open
  approvals) and the button restarts at once after a question, aborting what runs. New optional fields
  `backend_restart.now` and `backend_status.blockers`.
- Terminal in the column next to the chat, its tab between "Open" and "Bot": run shell commands in the bot's
  folder on its machine (PowerShell on Windows, the shell elsewhere), the output streamed in its colors, stop, a `cd` carries over
  to the next command, arrow up brings back the last ones. Commands can be saved and come back as chips above the
  field, on every device of the account. Admins only; vault values are blacked out of the output.
- Agent packages: a bot as a git repository with `openfolk-agent.json` (profile, publisher, author, picture, link,
  license, engines, proposed approval, knowledge, routines, names of access data, MCP servers, declared permissions,
  setup; version = git tag). "Install from a package…" on the new-bot page fetches it without running anything (no
  hook templates, hooks path, submodules or LFS, https only, a token for a private repository stays on the machine),
  shows what it brings and may do, and installs it: routines paused, access data into the vault for this bot alone,
  MCP servers only those ticked, `.claude/settings.json`, `.mcp.json` and the other engines' configuration put aside
  as `*.package-disabled`, approval never looser than the package's and `write` for a source the account has no bot
  from. "Write as package" on the bot's page and the bot tool `package_export` write one, after a search for vault
  values and keys. A newer tag shows at the bot with what it changes and is taken over only as a fast-forward of a
  clean folder; package bots are left out of the automatic pull. Engines but Claude get the package's skills with the
  path of their `SKILL.md` in the system prompt, Claude a pointer to `AGENTS.md`. An anonymous measurement (installed,
  used in weeks 1–8, people joined) is kept only with consent, off by default, and sends nothing yet. New frames
  `package_preview`, `package_install`, `package_cancel`, `package_export`, `package_update`, `package_telemetry` and
  their answers, new optional field `Bot.package`.
- `set_settings`: a bot changes the account's registration profile (Settings › Registration; fields merge, "" clears
  one) and the words for voice messages at the user's request, saved like a change in the app (new `updatedAt`, to
  every browser and machine) with a line in the bot's chat. Only these two; API keys, approval levels and the other
  settings are refused, and a vault value is blacked out before it is stored.
- Model hints: a routine whose last 5 runs were short (under 1500 output tokens) and fine, and a bot whose turns this
  month were mostly light (20 or more on its model, 80 % without tools, under 800 output tokens and without error),
  show "<smaller> would likely do" with "Switch to …" and "Do not suggest again": at the routine, on the bot's page
  and in the usage of the settings, for admins. Never a switch by itself. One step smaller only (Fable/Opus → Sonnet →
  Haiku, Codex to its "-mini"), none for the ACP engines. On an API key the hint names what the work cost so far, on
  a subscription that it spares the plan's limits. `usage.json` counts turns and light turns per model (routines and
  missions not); new optional fields `Bot.modelHintOff`, `Routine.modelHintOff`, `UsageMonth…models` and the frame
  `model_hint_off`.
- A routine can run on a model of its own (routine editor › "Model", or the bot with `set_routine`), of its bot's
  engine only: the session switches before the run's message and back for the next turn (Claude in the running
  process, ACP agents back to the session's default). Each run keeps its model, tokens, cost and number of tool calls,
  and the routine's page shows them. New optional fields `Routine.model`, `RoutineRun.model/usage/subscription/tools`
  and `TurnSpec.model`.
- A restart (web app, desktop app, phone app) draws the chat list at once from what the device saw last: bots, team
  chats, sections, each chat's last message and the plans' quota in the head, kept per relay and account; the
  machines' answers then replace it.
  Large pictures stay out of the cache, forgetting an account on the device takes its list along.
- A "+" in a bot chat's head starts a new conversation of that bot (disabled while its machine sleeps).
- Alerts: a bell in the tab bar ("Alerts", between Bots and Status) opens the page "Alerts", laid out like the status
  page. It lists the unread alerts, one for every push the backend sends, whether a device got it, a desktop in use
  held it back or no device is subscribed (a kind set to off makes none, a muted chat neither); their number is the
  bell's badge. Tasks are not on it: a task's push is an alert like any other and leads to its chat. The list icon
  left the head of the chat list; in a chat header it counts and opens only the open tasks of that chat's bot (a
  group: its members), none in a person chat. A tap leads to the chat and the message, opening a chat reads its
  alerts, "Mark all read" clears the list; opening the page reads nothing. Per account in `notifications.json`, at most 200, a week long,
  synced (`notifications`, the newer read wins). New frames `notifications` and `notification_read`.
- Hosting: Settings › "Hosting" keeps the targets bots may deploy to (Hetzner Cloud, Coolify, GitHub, Forgejo, Hetzner
  DNS, Cloudflare, All-Inkl, other) with their limits (orders that cost never / ask / free up to a monthly budget,
  ask before deleting). The token is a vault entry for the gate only; bots reach the provider through the gate on
  their machine (`OPENFOLK_HOSTING_<NAME>_URL`), which classifies every request, works out Hetzner prices, asks on a
  card in the running job's chat and logs what it ordered, so the budget counts only orders through OpenFolk;
  "Check connection" per target. One bot is the account's cloud agent (`Bot.cloudAgent`, chosen or made under
  Settings › Hosting); it gets the hosting skills `hetzner-server-coolify`, `coolify-app-from-git`, `dns-record` and
  `health-check` in its folder, the tools `hosting_targets` and `hosting_target_add`, and the other bots give it jobs.
  New frames `hosting`, `hosting_save`, `hosting_delete`, `hosting_check`, `hosting_agent`; synced `hosting` and
  `hostingOrders`.
- Settings › Bots: "Explain mode", shared by all machines of the account, off by default. Switched on, every bot
  says before a change in two or three plain sentences what it is about to do and why, afterwards what is different
  and how to check it, and explains a technical term the first time it comes up; it still works on its own, without
  more questions. Off, the system prompt is exactly as before. Claude and Codex take it over with their next message
  (the context stays), the ACP engines with their next new session. New field `explain` of the shared settings.
  The notes stand apart from the chat: the bots send them with the new tool `explain` (only while the mode is on), the
  chat shows a small line for each, and a button "Information" in the chat's head (only in a chat that has notes) opens them,
  marked "Before" and "After", a "before" and its "after" on one page, the newest first as page 1, a bar at the bottom pages back to the earlier ones ("2 / 5"): the fifth part of the column next to the chat on wide screens, a panel on a tablet, a
  page on the phone. New field `explain` of a history entry; older apps show the note as a plain line.
- Files: a folder icon in a bot's chat header opens its working folder as a tree, a page on the phone, a panel over
  the chat on a tablet, a column of its own on wide screens (it takes turns with the bot's page). Folders load as
  they unfold, a file takes the main area: text in a field that saves by itself, Markdown rendered first with
  "Edit", images shown, the rest as a download. The tools and the row menu (long press, right click, ⋯) create,
  rename, delete and upload; a file the bot changed meanwhile is not overwritten without asking. `.git`,
  `node_modules` and secret files stay hidden and unreachable. New frames `files_list`, `file_read`, `file_write`,
  `file_create`, `file_rename`, `file_delete`, `file_upload` and their answers `files_listed`, `file_content`,
  `file_written`.
- Chat header: how full the context is, as a thin bar with the percentage next to the figure, green up to 40 %,
  amber up to 80 % (a yellower amber than the accent), red from there; the exact figures ("588,000 of 1,000,000 tokens
  (59%)") in its tooltip and on the bot's page, and a red mark in the chat list from 80 %. The engines report the
  model's context window (Claude: `modelUsage` of the result, Codex: `modelContextWindow`, ACP: `usage_update.size`);
  `context.json` keeps it next to the tokens, the frames carry it as the optional `max` and `contextMax`. Without a
  reported window the figure stays as before. (#72)
- The sidebar's head keeps the plans in sight: two limits as thin bars with their share, by default after the
  subscription (Pro: 5 hours and the week; Max and bigger: the week and a model's own week such as Fable), chosen
  per device with checkboxes in Settings › Appearance; a tap opens the status page. Room for it comes from the account switch,
  which is gone: the account stands after the name ("OpenFolk · Alex"), and a tap on logo or name opens the accounts.
- Settings: a row of tabs below the head, one per block (Appearance, AI services, Bots, Machines …), styled like a
  bot's conversation tabs. A tab scrolls to its block, the block in view is marked, a block hidden on this device has
  no tab.
- "For you to do": a bot puts what only the person can do on their list with the new tool `ask_user` (title, steps,
  link, "the job waits for it"). It shows as a card above the bot's chat; a list icon with the number of the bot's
  open points in its chat header opens them as a panel (a page on the phone, a panel over
  the chat on a tablet, a column of its own on wide screens, taking turns with the bot's page and the folder tree),
  with a push like an approval. Done with a short answer or dropped with a reason,
  it writes into the bot's chat and wakes the bot (a waiting job goes on); a bot that gave the job hears of it too.
  Per account, synced (`todos`), answered points go after a week, at most 10 open per bot; a plain line in the
  chat for older apps. New frames `todos` and `todo_resolve`.
- The backend counts tokens and cost of every turn itself, as the engines report them (Claude: tokens and cost;
  Codex: tokens; ACP engines: cost when they send one), never estimated: per month and bot in `usage.json`, shown on
  the result card, on the bot's page ("This month") and in Settings › "Usage this month", added up over the machines
  awake (new frame `usage_summary`). On the Claude subscription the cost is marked as at API prices. `send_result`
  names the way to a screenshot on the machine (Edge headless on Windows, none in a container without a browser).
- Result card: a bot closes a verified job with the new tool `send_result` (one line of result, links, a screenshot,
  the checks it ran). The app shows a card with each check's evidence, the cost and duration of the job and the full
  answer folded; a check whose command really ran in the job carries that run's output, the others say "only stated".
  The entry's text is a plain fallback with everything in it, for older apps, push, search, the sync and results
  passed to other bots (new optional `result` on a history entry).
- Words for voice messages (Settings): local Whisper spells the bots' names and a short list of the account's terms
  as written (start list OpenFolk, Claude Code, Codex, Cursor, Copilot, GitHub, Coolify,
  Whisper), in voice messages, dictation and the voice conversation; synced like the other settings (new optional
  `speechTerms`).
- Bots put credentials into the account's vault with the new tool `vault_add`: the value comes from a key of a `.env`
  file or a file in the bot's folder, read by the backend, so it never passes the model or the chat (or given as
  `value`). The entry is for that bot only until an admin shares it under Settings › Vault, which shows who added it
  and from where; a bot replaces only its own entries. New optional `by` and `source` on a vault entry.
- The store apps ask once for the terms of use before the first message to a person (Apple's rules for content of
  other people); the browser and the desktop apps do not.
- Settings › About links the privacy policy and the page on deleting your account at openfolk.app.

### Changed
- Desktop app: "Change setup …" is no longer in the tray menu; it stays under File (on the Mac in the app menu).
- Desktop app: "Count this installation anonymously" moved from the menus to a block "Privacy" at the end of the
  settings.
- The menu of a chat in the list (long press, right click) no longer has "Open changes" and "Search in chat": both
  are buttons in the chat's head.
- The Windows installer is smaller (about 320 instead of 405 MB, 600 instead of 950 MB installed): of OpenCode
  only the build the backend starts is shipped, not also the build for older CPUs and a third copy.
  `npm run desktop:install` waits as long as a bot works before it installs (before, it gave up after three minutes),
  `--now` ends the app at once. With the same version installed it builds only the app folder and copies the
  changed files over the installation, about half a minute instead of four (`--installer` runs the full installer);
  it keeps the dependencies of the last build when nothing changed, and removes
  installers of earlier builds. It numbers its steps with the time so far, and a step that stays quiet says every
  15 seconds that it is still running; the notes about the missing signature of a local build come as one line. It
  refuses to run in OpenFolk's terminal tab or from a bot (Windows session 0, where it cannot reach the app's window
  or show the admin prompt).
- Wording: "conversation" is "chat" everywhere in the app, in both languages ("New chat", "Close the chat", a bot's
  further chats); "session" stays the word for the agent's context. Internal names (`conversation_new` …) stay.
- One chat at a time. On wide screens (from about 1320 px, the desktop app and the browser alike) the bot's page, its
  folder tree, its tasks and its open changes open as a panel over the chat that a click beside it closes; the pin on
  its top pins it as a column next to the chat, which stays, follows the chat that opens and is switched by tabs on
  its top or the icons in the chat's head. A second tap on that icon folds it away until an icon opens it again (the three panels have no × any more); pin, part and fold stay
  on the device. The chats side by side are gone: no Ctrl-click or middle click into a column of its
  own, no "+" strip, no dragging a chat onto a column, no Ctrl+Enter in the palette. Tablets keep the panel over the
  chat, phones the page.
- A conversation closes with the x on its tab or its row in the list (with a mouse it shows on hover); closed ones
  are the bot's "Earlier conversations" (was: archive), a tap opens one again. The bot's page no longer offers "Close". In the desktop app a double
  click on a conversation's tab edits its name right in the tab: Enter saves, Escape keeps it. The tabs above a bot's chat are always there, with the main chat alone too, so their "+"
  is always in sight; the "+" in the chat's head is gone.
- The microphone stays when text is in the field: what is spoken then goes into the field at the cursor (or at the
  end) instead of becoming a voice message; an empty field still records a voice message.
- "Mark as unread" in a message's menu and in the list's menu marks a chat unread again: it moves up and keeps its
  dot until it is read, the open chat too. A tap on the unread dot in the list marks the chat read without opening it.
- The tab of the chat list is called "Chats" instead of "Bots": the list holds people too.
- "For you to do" is called "Tasks" everywhere (the bell's page, the panel, the counts). The icons in a chat's head
  stand in the order of the column's tabs: bot, files, tasks, open changes; each tab carries the icon of its button. The git icon stands there for every bot like the others, the number of
  repos with open changes as a badge. The bot's page has no model switch any more (the chip in the composer has it), and
  the open changes in the column start with the repos, without the count above them. With more than one machine the bot's machine sits in the composer right of the model
  and moves the bot from there; the bot's page shows it only.
- The app takes the whole width in the browser too (it stopped at 1500 px), and so do the chat, the status, the
  notifications, the missions and the settings: no block ends at 640 or 760 px any more. While one of these pages is
  open the column next to the chat gives way; it comes back with the chat.
- Knowledge of the scope "folder" lies in the working folder itself, one Markdown file per fact under
  `.openfolk/knowledge/` plus an `INDEX.md`, so every engine and tool can read it and git carries it between machines;
  the backends no longer sync it. Existing folder facts move there on the next start (folders not on the machine or
  outside the allowed folders stay as they are). Engines without a memory of their own are told to keep the user's
  corrections and preferences with `remember_fact`.
- The composer is one rounded box as in the chat apps: the text on top, below it "+" for attachments, the bot's
  model (a tap opens the switch above the box), then microphone, voice conversation and send. The model badge in the
  chat's header is gone. The model in the composer, its switch and the routine's model name the version the machine
  reports ("Opus 5.5", "Sol 6.1"); the chat list keeps the short family name. The switch no longer offers an engine
  on its own ("OpenCode", "Cursor") next to its models: it only followed the engine's default, so a bot set to it
  shows the model behind it as active. OpenCode's free models are listed strongest first, by a ranking kept in the
  web app (its list names no size).
- Deleting a bot or a team chat no longer asks to type its name: the warning with what goes and the red button
  confirm it, as for a conversation.
- The bell's page looks like the status page (a plain head with the title, the same margins and headings) and no
  longer slides in or closes with a swipe; a chat's own points keep the bot page's look.
- Claude Agent SDK 0.3.332: "Fable" now runs Fable 5.2 (it was Fable 5.1 with the bundled Claude Code before).
- A conversation left without a word in it is deleted on its machine, so no empty row stays in the list; one with
  a message, a draft, a message on its way or a running job stays.
- The button that folds or unfolds every bot's conversations left the head of the chat list: a small square beside
  "New bot, team chat or conversation" at the end of the list.
- Chat head: with the model's window known, the context shows as the bar with its share only; the token figures
  are in its tooltip.
- Phone: the pages of the tab bar (status, the missions' overview, settings, notifications) are tabs of their own,
  like the chats: no arrow back, the tab bar always below them. The bell closes the other tabs' pages. A mission, a
  bot's repos, a file and a chat keep their way back.
- Commit & push: the message field with its suggestion no longer takes the focus, so the phone's keyboard stays
  closed until it is tapped.
- Chat head: the machine badge is gone; a bot moves to another machine on its page (machine chips and settings).
- The "+" left the head of the chat list: "New bot, team chat or conversation" is the last entry of the list, its
  menu opens above it (below while the list is short).
- Chat head: the line below the name no longer names the folder (or, in a conversation, the bot); the context bar
  starts it, followed by the figure.
- A bot's settings are part of its page: name, role, model, approvals, voice, instructions and the rest stand below
  the facts and save by themselves, on a computer in the side panel, on the phone as the page. There is no "Edit bot"
  of its own any more; that entry of the chat's menu opens the page at the settings. A new bot and moving a bot keep
  their dialog.
- Settings: "AI services" is the first block and starts with the coding agents of each machine that is awake (which
  engines run, subscription or key), so what is set up shows at once; they left the folded settings of the machine.
- Phone: the gear in a chat's head is gone, its name gets the room; a tap on the title opens the same page.
- Status page: the quota of the plans comes right after the machines, above the open changes, which can run long.
- The "folders" of the chat list are called sections now, and groups team chats: "New section", "Into which
  section?", "No section", "Rename section", "Keep its bots in the section", "New team chat", "Edit team chat" and so
  on, in both languages (German "Bereich" and "Teamchat"); a bot's working folder, the folder picker and the
  knowledge tab "Folder" keep their word, so the three things no longer share one. The bots' tools keep their names
  (`set_folder`, `list_folders`, `folder_of_list`) and describe a section of the list now; nothing changes in the
  protocol (`category` stays). The name of a section is shown as typed, no longer in capitals; the built-in headings
  ("Running now", "Favorites", "All") keep theirs. (#70)
- The light/dark button is gone from the top of the chat list; the appearance is chosen in the settings only.
- No Save button anywhere: editing a group, a routine, a fact of the knowledge, a vault entry and renaming (a
  conversation, a folder, a relay) save every change by themselves, typing after a short pause, a choice at once, a
  change still waiting when the dialog closes; a line says "Saved", "Cancel" became "Close". Creating something new
  keeps its button, now "Create" (`webapp/js/autosave.js`).
- A mission's settings save every change by themselves, without a Save button: typing after a short pause, a choice
  or an added team member at once, a change still waiting when the settings are left; a line below says "Saved". A
  new mission keeps "Create as draft" and "Start mission".
- The vault works like a password manager: an entry is a login with a title, a website (the backend fetches the
  site's own logo, apple-touch-icon or favicon, and the list shows it), a note and fields such as user name and
  password, more with "Add field"; each field is an environment variable of the bots, its name suggested from title
  and label. A secret field stays write-only and blacked out, a user name is readable in the app and in the bots'
  output. `vault_add` takes `title`, `url`, `label` and `secret`, so the values of one login become one entry. Entries
  from before stay one secret each; an older app changes the field of the name it sends. New optional fields `title`,
  `url`, `icon` and `fields` of `VaultEntryView` and `VaultEntryInput`; the main secret stays in `name`/`value`.
- "Report" without another admin on the relay stays in the app: the backend sends the report to the OpenFolk team
  through the push service of openfolk.app (`POST /report`, kept in `reports.jsonl` there; reason, note, the message,
  the model and the version, nothing that names you, a bot or a chat). The mail to the support address remains the
  second way.
- A deleted account's data is removed for good from `deleted-accounts/` after 30 days; until then a mistake can still
  be undone there.
- The store apps no longer link to the Claude Console or mention its credit in the first steps (Apple's rules on
  purchases outside the app); the API key works the same.
- Android: the QR scanner uses ZXing instead of ML Kit, which may send usage data to Google, and the app is left out of
  Google's backup, which would carry the device's sign-in to another phone.
- iOS: the privacy manifest declares the device token for push and the content of a report sent to the OpenFolk team
  (neither linked to you, no tracking).
- The Android app needs Android 8.0 (API 26) or newer: the QR scanner requires it, and the build failed with the
  former minimum of Android 7.0.
- The Windows installer is called just "OpenFolk" in the administrator prompt instead of the app's whole
  description.

### Fixed
- Missions: a field added to Settings › Registration after a mission was set up (a phone number, say) now reaches its
  team; the mission keeps only the fields set for it, empty ones show and use the account's profile. The profile has a
  new field "State / region", which some services ask for.
- The cost of a Claude turn: the CLI reports a running total per session, which was taken as the turn's cost. A
  routine in a long chat (whose process stops after 15 idle minutes, so every run resumes) booked the whole chat's
  cost each day, and the month's usage, a mission's budget and the spend on an API key added it up again. A turn now
  costs the difference to the total last seen for its session (`session-costs.json` of the machine); after a resume
  without one, the turn has no cost rather than a wrong one. Figures recorded before stay as they are.
- iPhone home screen app: no light strip above the grey head of the settings and the notifications any more.
- Jobs between conversations: every chat knows which one it is from its start (a line in the system prompt: main
  chat, or the conversation's name and id; a rename reaches the bot with its next message), so a conversation no longer
  guesses its own name from the history. A job names the chat that gave it ("bot › conversation", "main chat of …",
  the group), and the result names the chat that answered, in the bot's prompt, the event line and the push alike.
  In the chat the result is headed "Reply from {bot} › {conversation}" instead of "Job from {bot}", quotes the first
  line of the job, and a tap on head or quote opens the answering conversation at the job. New optional field
  `fromChat` on the history entry, synced with it; the job's entry in the answering chat carries the job's id. (#71)
- The level of a voice recording fills the composer on a tablet and a PC too: as many bars as fit instead of a fixed
  40 that ended after a third of the width.
- An archived conversation no longer pops up again for a moment: a bot list sent before the archiving reached its
  machine keeps the archiving done in the app until a list confirms it.
- A computer whose name is cut to 32 characters right after a dash or dot (long macOS host names) joins a relay
  again: joining registered the name with the dash at its end, the backend signed in without it, and the relay
  rejected every sign-in.
- Desktop app: the window no longer opens out of sight on a display that is gone (an unplugged second screen); it
  comes up centred on the primary display, shrunk if it is larger. A display that goes away or changes its
  resolution while the app runs takes the window along (#73).
- An expired Claude sign-in on a machine shows one message instead of four: which machine, and that `claude` with
  /login there signs in again. The CLI's text ("Failed to authenticate …") no longer appears as the bot's answer; the
  same for a rejected API key (#74).
- The microphone of a bot whose machine has no voice messages set up is greyed and says so before recording; a tap
  opens the machine's settings at "Set up voice messages". Without the machine's settings (an older backend, another
  account) it stays as before (#75).

## [0.8.0] - 2026-11-26

### Added
- A list folder can keep its bots in place: "Keep its bots in the folder" in the folder's menu (long press or right
  click on its heading) keeps them there while they work or have something unread, instead of moving up to "Running
  now" and "Done, unread"; "Move working and finished bots up" sets it back. New optional field `stay` of `Category`.
- A bot's background tasks (a long test run, a build, a subagent) can be stopped from the app: while only they run, the
  status line above the input has "Stop", which asks first and stops them on their machine; what they did so far stays.
  New frame `task_stop` (the CLI's `stopTask`).
- Mission Control: missions, long-term goals a team of bots pursues on its own, in a tab of their own. A builder turns
  a goal in plain words into an editable proposal (criteria, team with portraits and a supervisor, milestones, risks,
  autonomy, approval rules, budget, guardrails, schedule); the supervisor runs the mission in cycles of one turn each,
  delegates tasks to the team as jobs between bots and records its decisions; results, approvals, reports of the team
  and the schedule start the next cycle. Four autonomy levels, persistent approval requests with push, a budget per
  mission (cost and turns), a kill switch, and cycles that survive a restart. The project of a mission reads its limits
  from `.openfolk/mission.json`, which bots may not change, and reports figures in `.openfolk/metrics.json` for the
  mission page. New frames `missions`, `mission_open`, `mission_propose`, `mission_save`, `mission_control`,
  `mission_approval_reply`, `mission_task_save`, `mission_delete` and the answers `missions`, `mission_detail`,
  `mission_proposal`, `mission_saved`; new tools `mission_*` for the bots of a mission's team; missions travel in the
  sync. Vault entries can be attached to a mission (its team gets them as environment variables), and a team bot puts
  credentials it obtained into the vault with `vault_store`, attached to the mission, without the value touching a chat.
  The supervisor proposes changes of the frame (goal, criteria, guardrails, budget, schedule) with
  `mission_propose_change`; the user's "allow" applies them. A mission's new folder starts as a git repository. The team grows and equips
  itself: `mission_add_member` adds a bot to the team, `mission_add_tool` an MCP server to the project's `.mcp.json`
  (approval kinds `team` and `tools`).
- Drafts per chat: text typed and not sent stays with its chat when the pane shows another one, which starts with an
  empty field (or its own draft); coming back brings the text again, also after a reload (this device only). The list
  shows "Draft: …" for a chat not open; sending clears it.
- Markdown attachments (`.md`, e.g. plans a bot sends) open to read in the app, formatted like a bot's answer, with
  "Save" for the file; until now they were only downloaded.
- Demo accounts for the app stores' reviewers: `DEMO_ACCOUNTS` and `DEMO_PASSWORD` on a relay create accounts with a
  fixed name and password, which come back under a new id after a reviewer deleted one, and a backend with `DEMO_BOT`
  gives each of them a bot from that template. New optional field `demo` of an account and a person.
- `message_bot` with `conversation: "new"` opens a new conversation for the job: of the bot named, or without a bot
  one of the asking bot itself. Until now a bot could hand itself a side job only into a conversation it already had.
- A bot's chat shows its main chat and its conversations as tabs right below the header: a tap switches the pane,
  "+" starts a new conversation, a long press (or a right click) on a conversation's tab renames it, a dot marks a tab that works or has something unread. Only for a bot with
  conversations.
- Settings › Bots: "Approvals for new bots", shared by all machines of the account. Every new bot starts with this
  level: from "New bot" (the templates no longer bring their own), from the command line and from `create_bot` without
  a level; a bot made by a bot never gets "never ask" (then "on risky actions"). New field `botApproval` of the shared
  settings.
- Report and block, for the app stores' rules on AI content and content of other people: "Report" in the ⋯ menu of a
  bot's answer or a person's message opens a page with reason and note; the backend quotes the stored message into
  the person chat with each admin of the relay, and without another admin the report goes by mail to
  support@openfolk.app (now also under Settings › About). "Block" in the menu of a person chat drops that person's
  messages and hand-overs on every machine and stops writing to them, until "Unblock". New frames `report`,
  `report_sent` and `person_block`, new optional `PersonChat.blocked`.
- Messages to a working Claude bot go into its running job instead of the queue, as in the terminal (the CLI reads
  them at the next step; the chat says so); "Afterwards" next to the input field queues one behind the job (new
  optional `later` on `send`). Jobs of other bots, routines, groups and other engines queue as before.
- Push service for the store apps: the relay of openfolk.app (`PUSH_SERVICE=on`, `POST /push`) delivers app push for
  every backend on any relay, with the preview the backend reduced by "App notifications show", limited per device
  token and per sender, storing nothing; a backend uses it last, after its own APNs/FCM credentials and its relay
  (`PUSH_SERVICE_URL`, default `https://push.openfolk.app`, `off` switches it off). The second exception to "the relay
  sees no contents" (AGENTS.md).
- Every account but the relay owner's deletes itself in the app: "Delete my account" in its own account's form, asked
  twice; the relay removes it with its devices, and its machines remove its data.
- Voice conversation in the app on a fast model: it runs in the bot's conversation "Voice conversation" on Sonnet,
  each dialog with fresh context; the first message gets the main chat's last messages, the bot hands heavy work to
  its main chat with `message_bot` (its own model, all its context), and when the dialog ends what was said goes along
  with the main chat's next message. Per bot "Voice conversation on a fast model" in the editor (on by default, new
  optional `talkFast`); bots on another engine talk in their chat as before. New frames `talk_start`, `talk_end`,
  `talk_started`, new optional `talk` on a conversation.
- Voice conversation in the app: the answer is read sentence by sentence while the bot still writes it, instead of
  once it is done; what arrives while a sentence is read follows in one go, a code block once it is closed, and the
  finished answer reads only what is left.
- The vault: credentials for the bots' work (API tokens, passwords of services) under Settings › "Vault", admins
  only. Each entry has a name shaped like an environment variable, a note, a value and the bots that may use it (all or
  ticked ones); a bot gets its entries as environment variables of its engine process and of every command it runs,
  and its system prompt names them. A value is write-only in the app (replace or delete, never shown) and is blacked
  out as `[vault:NAME]` from everything a bot says, its tool calls and results, approval cards and the history. On
  disk the vault is encrypted with a key of the machine (`vault-key` in the data folder); it travels to the other
  machines only in the encrypted sync, like the API keys. Names the engines sign in with (`ANTHROPIC_*`,
  `OPENAI_API_KEY`, `GH_TOKEN`, …) are refused. In the approval level "risky" a command that prints the whole
  environment (`printenv`, `env`, `Get-ChildItem Env:`) asks first. New frames `vault`, `vault_save`, `vault_delete`.
- Bots create bots on request with the new tool `create_bot` (name, folder, optionally field of work, role, working
  instructions, approval level other than "never", folder of the list), saved like "New bot" in the app; the new bot
  sets itself up in its own chat.
- Chats with people go into folders of the chat list like bots and groups: "Folder" in their menu, dragging them onto a
  folder's heading, and `set_folder` by the person's name (new optional `category` on a person chat).
- A bot of an account's setup can show the profile picture of one of the admin's own bots ("Profile picture": "Like my
  bot …" in the setup dialog, new optional `avatarFrom` in the setup); the picture goes along with the setup, and a new
  picture of that bot sends the setup again by itself, so the person's bot follows it; after a start the backend sends
  such setups once, in case a picture changed meanwhile. SVGs are not taken.
- Desktop app: the settings show the app's own update under "About": whether it is up to date, a new version
  downloading or ready, "Check for updates", "Restart now" once a version is downloaded, and the switch for the
  automatic checks, as in the app's menus.
- Chats with people: "Like" in the ⋯ menu of a message the other person wrote puts a heart on it that both sides see,
  "Unlike" takes it back. It needs the new version on the backends of both accounts.
- "Like" on a bot's answer: a heart on it, and with the next message in that chat the bot learns which answers you
  liked, without a turn of its own, and may keep what you value as workstyle knowledge. Not in group chats.

### Changed
- Approval level "risky": deleting inside the bot folder (`rm`, `rmdir`, `del`, `Remove-Item`, `find -delete`) no
  longer asks; it is the bot's everyday work. Deleting outside the folder, the folder itself or a target the rule cannot
  tell (a variable) asks with the reason "deletes outside the bot folder". Destructive git commands still ask.
- Drawn profile pictures (without an image model's key) come from a kit instead of a freehand drawing of the model: the
  model only chooses skin tone, hair, clothes, glasses, beard, headphones and background from fixed options, and the kit
  (`local/src/avatar-kit.ts`) draws a calm flat portrait as on a firm's team page: business look (blazer, shirt, turtleneck), no beards and
  mostly light skin unless the wishes ask otherwise, muted colors, no cartoon faces. The
  24 ready-made pictures under "AI avatar" are drawn by the same kit (`npm run avatar-set`) and changed with it.
- The conversation tabs above a bot's chat move like the chat list: working or waiting first, then finished ones with
  something unread, then the rest, each newest message first; the main chat stays the first tab.
- @ mentions by first name: the completion inserts a bot's first name (`@Hugo`, not `@hub`) when no other bot has
  it as name or id, and finds bots by the start of their name too; the backend already matched names and ids alike,
  whatever the case.
- "Edit bot" saves every change by itself, without Save and Cancel: typing after a short pause, a choice at once, a
  change still waiting when the editor closes as it goes; a line below says "Saved". Folder, repository and machine are
  checked once left, as a save did. A new bot keeps its "Create".
- A bot's background task shows short in the list and the header: "Still running: …" with the first real step of a
  shell command (no `cd`, pipes or redirections, at most 32 characters) instead of the whole command, and the row's dot
  pulses until the task ends.
- The tab "Repos" is part of "Status": the status page shows the open changes of all bots between the machines and
  the quota, with commit and push as before; the status tab carries their count ("!" for a hint or a lost sign-in).
- The limit of 30 failed sign-ins per hour counts per account: guessing at one account no longer locks the password
  sign-in of every other, and failed joins, claims and setup links no longer lock it at all.

### Fixed
- The empty input field keeps the height of one line: measured while hidden (during a recording, in a parked pane,
  switching chats) it was squeezed to a sliver with the placeholder cut off.
- A message to a bot, photos and voice messages included, no longer vanishes when the relay restarts (a deploy) or the
  connection drops while it is on its way: the app keeps it with "Sending …" in the chat until the machine stored it,
  sends it again after a reconnect or 15 seconds without an answer, and after three minutes says "Not delivered" with
  "Send again". The machine stores a message once by the new optional field `cid` of `send` (kept in the history entry)
  and answers a copy with the stored entry.
- Jumping into a chat (a tab, the command palette, a notification, a favorite tile) scrolls the chat list on the
  left to its row, just far enough; a conversation under a folded bot shows the bot's row.
- iPhone and iPad (web app and home screen app): with the keyboard open the window no longer jumps up. iOS ignores
  `interactive-widget=resizes-content` and scrolled the whole page instead; the app now takes the height left above
  the keyboard (`visualViewport`), the side panels and dialogs too (a dialog's field stays above the keyboard), and
  keeps the window in place. Renaming a conversation by a long press on its tab opens the keyboard in the field.
- On a tablet or a computer the open changes of a bot (the git badge in the chat's header and in the list) open in
  the side panel, as the bot's page right at its open changes, like "Edit bot"; the phone keeps the page of their own.
- The model chips go from the strongest on the left to the weakest on the right (Fable, Opus, Sonnet, Haiku), then
  the other engines, whatever order the machine lists the models in.
- The chat list shows running and waiting bots at the very top, the finished ones with something unread below them
  (it was the other way round).
- The search above the chat list has its chips (messages, bots, files, routines) on every screen, not only on the
  phone; on a desktop it searched messages only.
- Voice messages with the language on "Detect automatically" are detected only among the app's languages (English,
  German): Whisper took short recordings for French now and then and wrote them down in French ("Oui, elle est
  close" for "Ja, leg los"). Needs faster-whisper 1.0 or newer; with an older one detection stays free.
- The favorite tiles at the top of the list move like the list: a bot that works or waits for you jumps to the front,
  finished ones with something unread come next, the rest after them, each newest message first.
- "Clear context" is a chip in the line of the context figure at the top of the bot's page and of a chat's menu (no
  entry "New session" further down any more), and a tap clears the figure at once, in the header and on the page; the
  open page also follows new figures.
- "Edit bot" in the side panel no longer puts the focus into the first field (no keyboard popping up on a tablet), and
  where the panel lies over the chat a click beside it closes the editor together with the bot page.
- Voice messages with a short transcript take the full bubble width, so the track is as long as with a long one (on
  an iPad it was a short stub).
- Profile pictures: with the image model's key missing but the other provider's stored (Gemini chosen, only an OpenAI
  key), the photo comes from that provider's model instead of a drawn picture; only without any key is it drawn. Photos through OpenAI
  use `gpt-image-2`, since OpenAI retired `gpt-image-1` (the setting keeps its value).


## [0.7.1] - 2026-11-20

### Fixed
- The desktop apps of 0.7.0 are here: their builds stopped at a test that still expected the start page before the
  setup wizard, so 0.7.0 shipped without downloads and without an update for installed apps. The apps are the same as
  0.7.0 would have been.

## [0.7.0] - 2026-11-20

### Added
- Release notes in German too: "What's new?" shows the notes in the app's language; the German ones come from the new
  `docs/CHANGELOG.de.md`, which holds every version, and a version without them shows the English ones with a hint.
- The desktop app's setup is a wizard in three steps (setup method, this computer, AI provider; the third, right
  below the second on the same page, is the choice of one provider: Claude with the subscription or with an API key,
  Codex, GitHub Copilot, or none with OpenCode's free models; skipped when an engine is ready already): after every sign-in at a relay (invitation link, URL and
  password, QR code) "Set up this computer" follows, which asks for the folders and starts the backend on this
  computer for the signed-in account, so a person invited with a plain link no longer ends with "no machine
  reachable". For that every account may bring its own computer in: a signed-in device asks the relay for an
  invitation (new request `machine_own`; the main account gets a machine of the relay, every other account a machine
  bound to it, valid 15 minutes). The setup method "On this computer" is now
  "Without setup" and goes to the second step at once; a machine's invitation and a setup link ask for the folders
  there before they join.
- Folders of the chat list keep an order of their own: with a mouse a folder is dragged onto another, on the phone its
  menu has "Move up" and "Move down" (new frame `category_order`, optional `order` on the folder, synced with it).
  A bot or group dragged onto a folder's heading goes into it, onto "In no folder" out of it.
- The open changes of a bot's repos show in its chat's header as in the list (the git symbol with the number of
  repos); a tap opens them, and back from there leads to the chat.
- Bots sort the chat list into folders on request: the new tools `set_folder` (bots and groups by id or name into a
  folder, created when new; an empty folder takes them out; an unknown name changes nothing) and `list_folders`, on
  every engine, with a line in the chat.
- Pictures and videos in the chat: a picture a bot sends with `send_file` (no preview) loads from its machine into
  the message once it scrolls into view and opens large without a second fetch; videos (MP4, WebM, MOV) play in a
  player over the page instead of downloading, fetched once per page.
- Which IDE "Open this chat in the IDE" opens is chosen in the settings of the machine: VS Code (as before), Cursor,
  Windsurf, VS Code Insiders or VSCodium (new machine setting `handoverIdeApp`); the button, the question and the
  line in the chat name it. An own `HANDOVER_IDE` in the `.env` still wins and locks the choice with the reason
  (`offers.ideFromEnv` in `machine_settings`, `ide` in `backend_status`).
- Profile pictures for accounts: everyone sets their own under "Edit" in the accounts list, an admin sets one for every
  account in its "Edit" dialog. The picture is cropped square and shrunk to 256 px on the device; the relay keeps it
  with the account (new optional `avatar` in `account_update`, `RelayAccount` and `Person`, a PNG, JPEG or WebP data
  URL of at most 150,000 characters, `null` removes it) and hands it to the backends with the people, so person chats
  and the accounts list show it instead of the initials.

### Changed
- An invited account lists everyone it may write to in its chat list from the start, not only once a message was
  exchanged (the main account, which reaches every account, keeps listing only the people it writes with).
- Right after the app starts, an empty list of machines shows the loading bar for up to 45 seconds instead of "No
  machine reachable yet": the desktop app's own backend connects some seconds after its setup.
- The provider chosen in the desktop setup's third step becomes the only one switched on; one left on from before
  started new bots without a sign-in ("Not logged in").
- With Claude switched off on a machine, a chat set to Claude (a new bot's "default" model) runs on the first engine
  that is on instead of answering "Not logged in · Please run /login"; the editor preselects that engine for a new bot,
  and the model switch shows it instead of "Default".
- The editor's suggestions (name, role, profile picture) and a bot's own picture no longer need Claude: with Claude
  switched off on the machine, an engine that is on answers them.
- Signing in on the desktop setup page (an invitation link, URL and password) no longer shows the web app in between:
  it signs in out of sight and the page goes on to step 2, with all steps in sight.
- A sign-in refused on the desktop setup page (a used or expired invitation link, a wrong password) goes back to step 1
  with the reason under the field, instead of to the web app's own sign-in page; a TOTP code is still asked there.
- Step 2 of the desktop setup after a sign-in has no "Not now" any more: this computer joins the relay, or step 1 goes
  another way.
- A machine that runs bots and lost its sign-in is named on the status page, with its bots and how to sign in there,
  and the status tab carries a "!" meanwhile; the chat list keeps only the first steps of a new installation.
- A machine that runs bots and lost its sign-in (an expired Claude login) is named at the top of the phone's list
  ("Sign in on OFFICE-PC again", with its bots and the way to sign in there), also while another machine is signed
  in. Before, the card only came while no machine at all was ready, and then as the first steps.
- A bot's menu and page show the switches (context, model, machine) first; "New conversation" and "Move to a
  conversation" (in a conversation "Rename") lead the entries below them instead of standing above the switches.
- The sign-in and the desktop app's setup page drop their explanations (the intro line, the hints under the password,
  the QR code and the folders, the links for newcomers, the warning on the password way, which the question before
  connecting repeats) and keep only fields, buttons, short separators, the question and errors. The fields read
  "Password" and "URL" (no example address in it) instead of "Relay password" and "Server URL".
- The sign-in (browser, apps) and the desktop app's setup page are a small wizard: first "Choose a setup method",
  then only the fields of that method. In the sign-in: invitation link, URL and password (in the browser just the
  password), show a QR code, scan a QR code (where there is a camera), and the device sign-in code from the backend
  log while the main account has no device. On the setup page: invitation link, URL and password (the password
  typed there signs in, the relay's page no longer asks for it), QR code (shown at once when the URL is known; the
  apps' sign-in does the same), and on this computer, with the folders the bots may work in no longer folded away and without the sentence about the
  default folder (the list names it).
- The four first steps (machine, AI provider, first bot, devices) left the list. The sign-in to an AI provider is the
  one left: while a machine is connected and none of its providers is ready, it stands in the start view next to the
  list, on a phone at the top of the list. A new bot comes from "+", the phone from the settings' devices, the move
  to a relay on a server from there too.
- The desktop app's setup page and its folder window use the web app's colors: orange instead of green for the main
  button, the same background, card and fields, so the window no longer changes color after the sign-in.
- The choice of accounts after signing out no longer offers "Create a new account": a new account comes from the
  account menu or the settings of an admin who is signed in.
- A tap on a favorite at the top of the list opens the chat that waits for you: one with an open question, else the
  newest finished chat with something unread, which may be one of the bot's conversations; otherwise the main chat.
- The speech model for voice messages stays loaded while "Keep the model loaded" (formerly "Load the model when the
  backend starts", on by default) is on in the settings of the machine: it is no longer stopped after 30 idle minutes,
  so a voice message after a pause no longer waits for Whisper's cold start. Switched off, the model loads on demand
  and stops after 30 idle minutes as before.
- Models are named without their version everywhere: in the chat header, the list, the model switch (no version in
  its tooltip either), the chat's line after a switch, the plan's weekly bars per model and the image and speech
  models in the settings ("Opus" instead of "Opus 5.5", "GPT Sol (Codex)" instead of "GPT-6.1 Sol (Codex)"). A model id
  pinned in the bot's settings that would read like a family's chip says "(pinned)".
- One link for a person set up on their own computer: "Create invitation link" in the row of an account with a stored
  setup makes its setup link, shown with "Revoke link" like an invitation; "Make setup link" and "Delete setup" left
  the account's "Edit" dialog. Delete and remove sit at the bottom of that dialog; it has no "Close" and no "Save
  name" any more, names and passwords are saved as their field is left. In the list of accounts on a phone the buttons
  of a row with two go below its text.
- The invitation of a person into an account is valid for 7 days instead of 15 minutes and survives a restart of the
  relay, so the person can install an app first. It still works once; a new invitation replaces the account's last,
  and deleting the account ends it. Pairing links for one's own further devices stay at 15 minutes.
- One way in: the sign-in of the web app and the desktop app's setup page are the same card. Both start with the field
  "Invitation link", which takes any link someone sent (an invitation into an account, a pairing link, a setup link,
  on the desktop also a machine's invitation) and tells them apart; below follow the QR code and the password. The
  desktop app adds only "Start on this computer" for someone without an invitation; its ways A to C and the glossary
  are gone. In the apps the address field of the sign-in is the server URL again.
- An admin can invite by QR code: "Scan QR code" in the row of an account that is not signed in here scans the code on
  that person's sign-in and, after a confirmation naming device and account, sends the account's invitation sealed to
  that device. The code on the setup page of the person's desktop app gets the account's setup link, so the computer
  is set up without a link; an account without a stored setup says so. No new frame.

### Fixed
- A redeployed backend container was away for five minutes: the relay rejected its sign-in while the old container
  was still connected, and it waited five minutes for the next try. Right after a start it now tries again every
  20 seconds (up to nine times); once it was in, a rejection still means a second backend and the long wait.
- Cards and hints in the chat list (sign-in, loading, first steps) no longer take the grid of a chat row, which put
  their text into the 48 px picture column; only the rows of chats have it now.
- Phone: the card "Sign in to an AI provider" at the top of the chat list squeezed its text into a column of 48 px,
  a word a line; it took the grid of a chat row. Seen when only a machine without a sign-in was awake.
- The first voice message after a machine woke up was often not transcribed: loading Whisper (Python, the CUDA
  libraries, 1.6 GB of model from a cold disk) took longer than the three minutes allowed, the start was given up and
  not tried again. It may now take ten minutes, and with "Keep the model loaded" a failed start is tried again three
  times, 90 seconds apart, with the reason in the backend's log.
- "Open this chat in the IDE" opens the chat's session again instead of an empty one: Claude Code's extension leaves
  sessions started by a program out of its list and then starts a new one, so the backend marks the transcript as one
  to show before it opens the IDE.
- A long press on a link in a message no longer opens the system's link preview, which loaded the target page and
  could take the iOS app and home screen app down (a card scanner link, for one); the message's ⋯ menu has "Copy
  link" instead. The iOS app turns the preview off as well (`allowsLinkPreview: false`).
- A setup link pasted where an invitation goes ("Add" under accounts, the address field of the sign-in, the scanner)
  was cut down to the relay's address and ended at the password form. The desktop app now takes it over and asks
  whether to set this computer up, a browser shows the link's page, and a phone says the link belongs on the computer.
- A person's profile picture no longer disappears when a backend from before profile pictures answers last: the app
  keeps the picture any backend of the account knows, and drops it once none does.

### Security
- "Status" of an account other than the owner's lists only the machines that serve it (its own computer, the relay's
  machines it runs on), no longer all of the owner's, and such an account can wake only those: waking another machine
  is answered as an unknown one. The owner's account sees and wakes every machine as before.

## [0.6.0] - 2026-11-15

### Added
- "Sign in to Claude" in the first steps signs Claude Code in with the subscription without a terminal: the backend
  runs `claude auth login`, the browser on that machine shows Anthropic's sign-in, and the CLI takes the answer
  itself, so OpenFolk never sees a code or a token. A second tap starts over (a tab closed too early). A backend
  without a desktop (a Windows task in session 0, Linux without a display) opens the terminal as before. The answer
  `claude_sign_in` carries the new optional field `via: 'browser'`.
- "Duplicate bot" on a bot's page and in its menu: a copy under a new name on the bot's machine with its profile,
  model, approval level, folder and picture, and copies of its routines, paused so nothing runs twice; history,
  knowledge, conversations, favorite, mute and the tools allowed for good stay with the original. New frames
  `bot_duplicate` and `bot_duplicated`; bots of an admin's setup cannot be copied.
- Fewer steps for newcomers: a new installation whose computer has Claude Code signed in already starts with Claude
  on and skips the choice of AI providers (the backend asks the CLI on its first start, for at most 20 seconds). "Try
  it without signing in" in the first steps switches on OpenCode's free models, which need no subscription or key,
  and says that their providers may train on the data; a new bot then starts on OpenCode while Claude is not ready.
- An Anthropic API key is checked before it is stored (`GET /v1/models`, no tokens): a key Anthropic does not know
  (401) or refuses access (403) is not stored, and the machine says why; without a clear answer (no network, 429,
  5xx) it is stored as before. The first steps link to the Console page for keys and say how the key is billed.
- Forwarding a message: "Forward" in the ⋯ menu of a message opens a page with the other chats (search included); the
  chosen chat opens with the message above the input, where you add words of your own or send it as it is. The quote
  carries the new optional fields `forwarded`, `origin` and `originChat` and keeps up to 20,000 characters (a reply
  keeps 300); the bot reads the forwarded text whole, with its line breaks. Into a person chat it goes without the
  origin. In the chat a forward shows four lines; a tap opens the whole text in place (also in the bar above the
  input), the line "from …" opens the chat it came from.
- The phone stays quiet while a desktop is in use: the desktop app and browsers on a wide screen report whether
  they are visible with input in the last two minutes (`presence` with the new optional fields `desktop` and
  `active`, now sent to every machine awake). Meanwhile the phone gets no answers, routine results or person
  messages, and approvals, questions and hand-overs only after three minutes, unless answered or the chat was opened
  by then; machine awake and usage limits are unchanged. A visible desktop without input no longer keeps the phone
  silent. "Always notify on this device" in a phone's notification settings opts out; it travels with the
  subscription (`push_subscribe` with the new optional fields `form` and `always`) and syncs between machines.
- Routines on the bot's page: a row each with when it runs in words ("weekdays 8:00", "every 2 hours"), the next run
  and a switch active/paused; opened, the instruction, "Run now", "Edit", "Edit in chat" and the last 20 runs with
  start, duration, status (ok, error, running), the reason of a failure and a jump to the answer in the chat. The
  backend keeps the runs in the routine (new optional `runs`, synced to the other machines with it) and sends the next
  due time from the cron expression (new optional `nextRun`, never stored); a turn's result names the recorded answer
  (optional `entryId`). "Edit in chat" puts "Change the routine “…”: " into the composer, and the bot changes or creates
  its own routines with the new tools `set_routine` and `list_routines` on every engine, with a line in the chat;
  waking the machine stays with the user.
- Command palette and keyboard shortcuts on desktop and in the browser: Ctrl+K (Cmd+K on a Mac) searches bots,
  groups, people, conversations, routines, the settings' sections and actions (new bot, new group, settings, status,
  waking a machine), plus messages of the last four weeks with "Search older messages" and attached files by name; a
  hit opens the chat at the message. Shortcuts: Ctrl+N, Ctrl+Shift+N, Ctrl+F, Ctrl+1 to 9, Alt+Up/Down,
  Ctrl+[ and Ctrl+], Ctrl+I, Ctrl+Enter, Ctrl+B, Ctrl+, and Ctrl+/ for an overview. The desktop app lists them in a
  new menu "Go". The frame `search` takes the new optional fields `since` and `files` (echoed in `search_result`).
  On the phone the search above the list gets chips instead: messages, bots, files, routines.
- Dictation as a setting of the device ("Microphone: dictate into the input field instead of sending a voice
  message", off by default): while recording, the text field, attaching and pasting stay usable, X discards (also
  Escape in the field) and a checkmark next to it asks the bot's machine for the text, which goes where the cursor
  was; the microphone dictates more, and the message leaves as text with the send button, without the recording and
  without reading the answer aloud. New frames `transcribe` and `transcribed`; an older backend says it is too old
  for it. Whisper gets the bot's name, folder and repository (in a group its members') as `initial_prompt` for a
  dictation; voice messages stay as they were (#59).
- The status page names each machine's backend version first in the line below it; a backend before 0.2.1 sends none
  and shows none (#64).
- Desktop app for Intel Macs: CI builds it on an Intel runner, signs and notarizes it like the Apple Silicon one and
  attaches `OpenFolk-X.Y.Z-x64.dmg` and `-mac.zip` to the release. One `latest-mac.yml` names the files of both, so each
  Mac updates with its own build. Both READMEs open with a download table that links each system's package
  through openfolk.app and stays the same across versions.

### Changed
- A new message in a bot's chat closes its open approval and question cards: the bot is told nothing it asked about
  happens and to end its turn, the message follows as the next instruction. Groups keep their cards, since the message
  may be meant for another member.
- An approval nobody answers within 30 minutes stays in the chat as an expired card without buttons ("nothing
  happened") instead of vanishing (`approval_done` with the new optional field `expired`).
- The phone's search above the list looks through the messages of the last four weeks first, like the palette, with
  "Search older messages" below; hits show newest first, and the answers of several machines add up instead of the
  last one replacing the others.
- An admin chooses the machines an account runs on: in the form for a new account and under "Edit" in its row, "All my
  machines, new ones too" (as before) or one by one. A machine not ticked does not serve the account and its devices do
  not see it; it keeps the account's data and takes it up again when ticked. An account with a setup link is no longer
  a kind of its own: its first link unticks the relay's machines, and the admin can tick some again, next to the
  person's own computer. The relay keeps the choice (`machines` in `RelayAccount`, new optional fields in
  `account_create`, `account_update` and, for an admin, the relay's machines in `accounts`) and tells the backends with
  `account_added` and `account_released`; the backends need no change.
- The model switch names the Claude models by family only (Fable, Opus, Sonnet, Haiku), without a version: each
  chip is the alias that always runs the newest version the CLI offers; the version behind it is in the tooltip. A
  model id pinned in the editor keeps its version. Header and chat list still show the version that runs.
- "Add machine" shows the link for the desktop app's setup first, with "Copy link" copying only the link, and the
  `npm run join` command below it with "Copy command". The desktop app's setup and `npm run join` also take the whole
  command pasted, quotation marks included (#61).
- A machine's settings list its allowed folders (changed at that computer: the desktop app's tray or `ALLOWED_ROOTS`)
  and call the folder below them "Default folder for new bots", chosen with the bot editor's folder picker ("Choose …")
  or typed as before (#62).
- The page "New bot" asks for role, name, folder and repository only, the role first; the templates stand under the
  role as chips (a tap takes the role and, unseen, the template's working instructions and approval level, dropped
  again when the role is typed over), three first names alliterating with the role come without the model ("Others"
  for three more), the machine shows only when there is a choice, and the button says "Create". Everything else
  (picture, field of work, model, approval level, tone, voice, list folder, whom it may message) waits in the bot's
  settings, and the bot asks what is still open in its chat. The template select, "Set up in the chat" and "no
  template" are gone.
- The Windows installer installs with one click: it asks for administrator rights once, installs for all users into
  `C:\Program Files\OpenFolk` as before and starts the app, without the pages for language, folder and finish. An
  update keeps the folder an earlier version was installed to.

### Fixed
- An account other than the main one, while none of its machines is awake (right after an invitation, say), no
  longer sees the first steps of a new installation with "npm start", but a note that no machine is reachable yet and
  that its bots and people appear once one runs.
- Bot editor, "New bot", the model switch and the model in the chat header take the engines and models of the bot's
  machine (in the editor: the machine chosen there). Each backend's `models` replaced the list of every other one, so
  with two machines Cursor of one could go missing for its bots (#63).
- iPhone, home screen app: iOS 27 blurred the top of the page, header included. A fixed strip in the header's color
  now lies at the very top, which is what makes iOS leave the blur out and color the status bar like the header; the
  status bar style is `default` instead of the deprecated `black-translucent`, so the page starts below the status
  bar. The app has to be removed from the home screen and added again (#65).
- Desktop app: the tray menu is complete right after the first setup ("Allowed folders …", "Sign this window in
  again", "Disconnect from …", "Run without signing in"); it was built once at start and came complete only after a
  restart (#60).

### Security
- The web app shows a profile picture only from a data URL of an image or an object URL; anything else in `avatar`
  shows the initials (CodeQL js/xss, js/client-side-unvalidated-url-redirection).
- hono 4.13.18 and @hono/node-server 2.1.8, which the Agent SDK's MCP server pulls in (CSRF, middleware bypasses with
  `mount()` and the RegExpRouter, `validator('form')`, a backslash in the path, a crash on `ECONNRESET` during a
  WebSocket upgrade).

## [0.5.0] - 2026-11-10

### Added
- Setting a person up on their own computer with one link: an admin chooses in settings → Accounts → "Set up" the
  bots of an account (each with a repository, a token of its own and its approval level), whom the person can write
  to and whom the bots hand over to, and makes a setup link (7 days, once, revocable). The person installs the desktop
  app, signs in to Claude and opens the link ("Open in OpenFolk", the app registers `openfolk://`); the app joins the
  relay as a machine bound to that account (`/setup-invite`, `/setup`), clones each repository with its token behind a
  credential helper and makes the bots, which the person cannot change or delete (`Bot.managed`). A bound machine
  serves its account only, and the account runs only on such machines; person chats and the setup cross between the
  machines through the relay's new person route (`person` with the sender's `id`, `person_result`), kept in an outbox
  until delivered and taken once by the receiver (`person-seen.json`), however often it is sent again. The
  account owns the machine (its own Claude sign-in, its settings). "Disconnect from …" in the desktop app's menu is the
  way back. New frames `setups`, `setup_save`, `setup_delete`, `setup_link`; new peer data `person_message`, `setup`,
  `setup_request`.
- Approval level "only reads" (`read`): a bot that reads and answers, and is refused writing, commands and foreign
  services without a card. A support bot of a setup fetches and fast-forwards its clone before answering, at most
  every five minutes.
- Reach "chosen contacts" (`listed`, with `contacts` in `account_update`): an account reaches exactly the accounts it
  names.
- A new bot sets itself up in its chat: the template "Set up in the chat" (the default) needs only a name and a folder;
  once saved, the bot looks at the folder, asks a few questions with options and fills in field of work, role and
  working instructions itself with the new tool `set_profile` (also for the user's later wishes), with a line in the
  chat and everything editable in its settings (optional `setup` in `bot_save`). Last it offers a profile picture:
  `make_avatar` runs the editor's generator for the bot itself (a 512-pixel photo with the image model's key, from
  Nano Banana 2 on; otherwise the drawn SVG, kept as it is), with a wish for the picture (`wish` in the suggestion).
  Every new bot does this, also one from another template (it skips what the template set), and its chat opens
  right after saving.
- Jobs between bots come back by themselves: `message_bot` returns at once, and the result arrives in the conversation
  that gave the job as a new message the bot there carries on with, with a notification, however long the job takes;
  `wait_for_reply=true` still waits up to 20 minutes. A bar above the input names whom the chat waits for since when,
  opens that chat, and stops waiting or cancels the job. Open jobs survive a restart, a job to a sleeping machine goes
  out once it wakes, and a result for a sleeping machine waits on the target until it is confirmed (new peer data
  `job_feedback`, `job_ack`, `job_cancel`; an older target's `job_done` counts as well). `list_conversations` and
  `message_bot`'s `conversation` give a specific conversation a job, also another one of the same bot; loops are told
  by the chats along the chain (#43).
- "Machine sessions" in the "+" menu (VS Code and terminal): the sessions of every folder on each awake machine, newest first, to read,
  follow live and continue with the bot whose folder holds them. The list on a bot's page keeps to its folder.
  `vscode_sessions` and `vscode_open` work without `botId` for this; an older backend answers with an error, which the
  list shows for that machine.
- Codex sessions from its VS Code extension and CLI in both lists, marked "Codex": read and follow them live, and
  continue one as a branch in a conversation on Codex (the app-server lists, reads and forks them; optional `engine`
  in `vscode_open`, `vscode_adopt` and the list entries).
- "Open changes" says since when a repo has something open: the newest change of its files, for one with only
  unpushed commits the last commit (`since` in `GitRepo`, optional; older backends send none) (#46).
- A clone that git refuses for want of credentials (a private repository) says where the git token goes, with a
  button to the settings of the bot's machine at "Pushing with git" (`credentials` in `folder_cloned`) (#38).
- Deleting a bot can delete its working folder too: the delete dialog asks the bot's machine first and offers
  "Also delete the working folder" when no other bot of any account there works in it, inside it or around it, it is
  no allowed folder or folder for bots itself and holds no work that is not on a git server; otherwise the box stays
  off with the reason (`folder_delete_check`, `deleteFolder` in `bot_delete`; an older backend keeps the folder) (#36).
- `set_avatar`: asked to, a bot sets its own profile picture from a PNG, JPEG, WebP or GIF of its folder (up to 300 KB,
  told apart by its bytes, no SVG); its chat says so (#44).
- Screenshots and a short demo GIF in both READMEs, drawn from demo data by `npm run screenshots` (#12).
- Desktop app on Linux: "Run without signing in" runs the backend as the systemd user service `openfolk-backend`
  with lingering, so a woken machine reports without a sign-in (the .deb package; the AppImage cannot). `docs/running.md`
  shows the same service for a checkout and why a Mac needs a sign-in (#11).
- A wake agent for a relay on a server: `WAKE_METHOD=agent` with `WAKE_AGENT_TOKEN`, and `wake-agent/wake-agent.mjs` on
  a small device in the home network (a Raspberry Pi, a NAS) that connects to the relay by itself and sends the
  Wake-on-LAN packet there, without a port opened on the router. It only ever gets "wake <MAC>" for the machines in
  `WAKE_MACHINES`; one file, Node 22, no npm packages, setup in `wake-agent/README.md`. The Compose files pass the wake
  settings to the relay (#45).

### Changed
- The settings page without its explanatory texts below the fields; notices of a state stay (all machines asleep,
  no provider switched on, no shutdown in this setup, the iPhone's home screen app). "About" without the emoji, and
  its release notes use the width of a wide screen.
- Signing out leads to a choice of the accounts on this device: a tap signs in again without a password, "Sign in with
  another account" opens the form. An account not used as the active one for 30 days loses its key on the device and
  asks for its password again; the "⋮" menu of a row forgets the account. "Sign out" sits at the very bottom of the
  settings, below the account signed in to. The account menu of the sidebar is now shown on every relay with accounts; an
  admin creates a new account from that menu or the choice, and the device is signed in to it at once.
- The list of accounts looks like the list of devices, with at most two buttons on the right: "Switch" or "Create
  invitation link", and "Set up". "Set up" holds the account itself (its name, now changeable by an admin, admin
  rights, "Only admins", delete) and, for an account that is no admin, its bots on the person's own computer, each
  closed to a line with its repository and level. "Add an account or relay" asks for the new person's name first, and
  creating an account no longer opens its invitation at once. Dialogs use more of a wide screen.
- Desktop app: Ctrl and + or - zooms with every keyboard layout (the + key of a German keyboard did nothing), on the
  number pad and with Ctrl and the mouse wheel; Ctrl+0 resets. The level stays across starts and pages.
- Moving a bot to another machine asks nothing any more: a tap on the machine moves it, a sleeping machine is woken
  for it, and work not on the git server yet comes along by itself (put aside on the previous machine with git stash);
  the toast says what happened. The app no longer sends `bot_move` with `dryRun`.

### Fixed
- Deleting an account could end the backend of a machine that served it: traffic of the account still on its way (its
  browsers closing) made the backend serve it again, whose data was gone. Such traffic now finds nobody.
- A test run of the desktop app (`scripts/desktop-smoke.mjs`) no longer registers itself for `openfolk://` links in
  place of the installed app.
- Opening the web app sometimes left only an empty page with a bare search field: when one of its modules did not
  load (a network gap as the phone wakes, the relay restarting during a deploy), nothing started. `boot.js` now loads
  the page again, up to three times within two minutes, and then says so with a "Reload" button.
- Desktop app: the "Update ready" dialog opens once per version; the six-hourly checks and "Check for updates" no
  longer stack one on top of the other (#58).
- Desktop app on Windows: the "Update ready" dialog says that the install asks for administrator rights, also when it
  runs on quit (#58).
- Desktop app: a failed "Check for updates" says in two short lines why each source failed (openfolk.app and GitHub)
  instead of electron-updater's whole message with response headers and the feed (#57, #58).

### Security
- The desktop apps are built with minimatch 11 where electron-builder pulled 9.x and 10.x (GHSA-g3hv-75wg-m249, a
  denial of service through a crafted pattern); it only ever ran at build time, not in the app.

## [0.4.0] - 2026-11-08

### Added
- Folders in the chat list: "+" → "New folder"; a bot or group goes into one from its menu ("Folder") or its settings.
  A tap on the heading folds the folder, a long press renames or deletes it. Running bots and unread answers sit at the
  top meanwhile; folders sync between the machines like bots.
- A set of 24 ready-made profile pictures: "AI avatar" in the bot editor opens it first, the image model is the last
  entry. Drawn by `npm run avatar-set` into `webapp/avatars/`.
- `FIRST_DEVICE_CODE` for a backend in a container: the code for the main account's first device can be set
  beforehand and handed to someone who starts with nothing but a phone. It stays out of the log; the first steps in a
  container now lead with the API key and the device codes, which need no computer.
- A bar above code blocks in answers with the language, "Copy" and line wrap (#55, by @SvenvanB).
- A gear in the chat header opens the bot's page or the group's editor, like a tap on the title (#50, by @SvenvanB).
- Bots without a project folder: with folder and repository left empty, the bot gets a folder named after it in its
  machine's folder for bots (#37). The folder picker creates a new folder below the one it shows (#35). Both go
  through the new frame `folder_create`; an older backend says to enter a folder.
- The backend image with voice messages: every tag of `ghcr.io/openfolk/openfolk-local` also as `-voice`, with Python
  and faster-whisper on the CPU (`local/Dockerfile.voice`, #41).
- `docs/running.md` says in what order to update relay, backends and apps, and how a desktop window in the mode
  "relay address" signs in again after the move to `openfolk://app` (#40).
- Voice conversation: the button next to the microphone opens a page where you talk with a bot hands-free. The
  recording goes out after a pause, the answer is read aloud (what the bot says before a tool runs right away) and
  the microphone opens again; a tap on the picture sends at once or stops the voice. The bot is asked to answer
  briefly.
- With "OpenAI Realtime" in the settings and an OpenAI key, the voice conversation runs over `gpt-realtime-2.1` (or
  mini) like ChatGPT's: interrupting works, OpenAI speaks the bot's answer. The backend opens the connection with the
  stored key; this needs backends of this version.
- Reading aloud on the bot's machine: "The bot's machine" as the voice in the settings reads with Piper, free and
  offline, a male and a female voice per language; "Automatic" takes it when no key is stored. It needs voice
  messages set up on the machine, whose setup now installs `piper-tts` and loads the voices; an environment of
  one's own needs `pip install piper-tts`, which the machine's row in the settings says.
- A voice of its own per bot: the editor lists the voices of the provider reading right now (OpenAI's 13, Gemini's 30,
  Piper's per language) with "Listen" for a sample; it is kept per provider, another provider reads with the kind
  (male or female). The voice conversation over OpenAI Realtime takes it too where the Realtime models have it.
- Reading aloud with the device's voice picks one of the bot's kind (male or female) by the names of the system's
  voices; without one of that kind another reads with a changed pitch, and a hint says how to load one.

### Changed
- The code for a first device works once only: after a device of the main account has talked to the backend it opens
  nothing more, even while no device is signed in at the relay.
- Questions and notices are HTML dialogs of the app instead of the browser's `confirm()` and `alert()` (#48, by @SvenvanB).
- Deleting a bot or a group asks for its name in a "danger zone" that lists what goes and what stays (#49, by @SvenvanB).
- From the bot's page, the editor opens in the side panel in place of the page, which is drawn again after saving
  (#56, by @SvenvanB).
- Answers of a bot fill the width of their column (#54, by @SvenvanB).
- The switch for reading answers aloud sits next to the voice it belongs to (#53, by @SvenvanB).
- The sign-in and the pairing name their secrets apart: relay password, key and pairing link (#52, by @SvenvanB).

### Fixed
- The "Key needed" dialog takes the full pairing link, as its text says, not only the key (#47 by @SvenvanB, fixes #42).
- The top of the sign-in page stays reachable in a low window (#51, by @SvenvanB).

## [0.3.0] - 2026-11-06

### Added
- Chats with people: "+" → "Person" writes to another account on the same relay, a team member or a customer, with
  files, voice messages, notifications, unread, favorite, mute and search. Each side keeps its own copy. Person
  chats and customer accounts need the relay of this version; update it together with the apps.
- Customer accounts: "Customer: chats with the admins only" when creating an account, or "Admins only" and "Reaches
  everyone" in the list, so a customer reaches their team and no other customer.
- Hand-over from a bot to a person: "Hand over to" in the bot's settings gives it the tool `hand_over`; the person gets
  the bot's summary and a notification, the user a "Continue with …" button in the bot's chat.
- Push kinds "Message from a person" and "A bot hands a chat over to you".
- Slash commands: "/" at the start of a message in a bot's chat lists Claude Code's commands for its folder (your own,
  the project's, plugins', a few built-in ones). A message starting with `/name` reaches the bot without a quote,
  delegation or group note in front, so Claude Code runs it, also in groups and routines.
- Desktop app: "Also connect this computer to my relay server" works by QR code too. The setup page shows a code for
  the relay's address, a signed-in phone scans it and confirms, and the computer joins without copying a link.
- Moving a bot to another machine needs no folder or repository any more: a tap on the machine and one confirmation.
  Each machine has a "Folder for bots" in its settings, a bot's machine remembers where the bot lives below it and its
  repository, and the new machine puts the bot at the same place below its own folder for bots, cloning the
  repository or creating the folder. The dialog with both fields stays for a place that is taken there. The bot
  editor's clones go into the folder for bots too.

### Fixed
- VS Code sessions of a bot whose folder sits behind a junction or symlink, or has a very long path, are listed and
  followed again: OpenFolk names the transcript folder the way Claude Code does (resolved path, cut at 200 characters
  plus a hash, `CLAUDE_CODE_PROJECT_DIR_NAME`).

### Security
- Moving to a relay of one's own: the page follows the link from the backend only if it leads to the relay typed into
  the form (http or https), never elsewhere.

## [0.2.1] - 2026-11-04

### Added
- Desktop app: "Allowed folders …" in the tray and app menu chooses the folders bots may work in (`ALLOWED_ROOTS` in
  the profile's `.env`), also on the setup page for "start on this computer"; saving restarts the backend once no bot
  is working. A new installation without a choice gets a folder of its own (`<user folder>/OpenFolk`) instead of the
  whole user folder; an installation that ran before keeps the user folder, written down, and the window warns that
  it is wide (by @SvenvanB).
- A bot whose folder is refused names the folder and the allowed ones apart and says how to allow more, in the
  desktop app with its menu (by @SvenvanB).
- "About" at the end of the settings names the version of OpenFolk in every app (browser, desktop, phone); a click
  shows what is new in it, the earlier versions folded below. Below it the desktop app's version, the web app's
  protocol version and, per connected backend, its protocol version and start (by @SvenvanB).
- The version stands next to the name at the top of the sidebar; a click shows what is new in it.
- After moving to a relay on a server, the app says once "Moved to <relay>" when it is signed in there
  (by @SvenvanB).
- `docs/running.md` explains which steps the desktop app does without the `npm run …` commands of a checkout, the
  allowed folders of a machine (`ALLOWED_ROOTS`) and how git pushes without anyone to answer a prompt (a token in the
  machine settings, SSH keys from an agent or the macOS keychain); the German README has a five-step guide for a relay
  of your own. Both READMEs say in what order to invite a person into a new account, that the account name in the
  sidebar is the active account, and that OpenFolk is a companion to the IDE, not a replacement.
- Desktop app: "Check for updates automatically" right below "Check for updates" switches the automatic checks and
  downloads off and on, without a restart; a check from the menu works either way (by @SvenvanB).
- The color of your own messages can be chosen under "Appearance" among eight, per device; green stays the default
  (by @SvenvanB).
- On an iPhone or iPad in a Safari tab the settings say that only the home screen app gets notifications and that
  the device has to be paired there again (by @SvenvanB).
- The status lines say whether the connection is local or via which relay (by @SvenvanB).
- A pencil in the head of a bot's page opens its editor (by @SvenvanB).

### Changed
- A second backend sign-in under a connected name from the same address is a restart (a container being redeployed,
  the backend started twice): still rejected, but no longer pushed as a security notice; the notice for another
  address names the address as the reason.
- The desktop setup page letters its three ways A to C (start on this computer, also connect this computer to my
  relay server, display only), explains bot, backend and relay server, and asks before "display only", because
  the app then runs no bots on this computer (by @SvenvanB).
- The desktop apps run on Electron 44.10.2 (from 44.7.0).
- The head of a bot's page stays in view while the page scrolls (by @SvenvanB).
- "New conversation" says what it is for: a fresh session of the same bot without the history of the other chats, in
  the "+" menu, its tooltip and in the empty conversation (by @SvenvanB).
- The bot editor marks its required fields: name, and a folder or a repository (by @SvenvanB).
- The account name next to the title in the sidebar says in its tooltip that it is the active account and switches
  on a tap; the list of a device with several accounts was hard to read without it.
- "Set up voice messages" loads the speech model as a step of its own, with its size, so the first voice message no
  longer waits for a download of up to 1.6 GB; it installs the CUDA libraries also where `nvidia-smi` is not on the
  path, and a Python of the machine that has faster-whisper already is used as it is.
- A container's log names the code for a first device only until a device of the main account has connected, and an
  engine that is merely not signed in (Copilot on a machine that does not use it) no longer logs a line at every start.
- "About" in the settings names the version of OpenFolk each connected backend runs (`version` in `backend_status`,
  optional; older backends show their protocol version as before).
- A refused bot folder comes with the folder and the allowed ones as fields of the answer (`refused` in
  `folder_checked` and `folder_cloned`), so the app no longer reads them out of an English or German message.

### Fixed
- Desktop app: closing "Change setup" without a choice brought the setup page back on the next click on the tray
  or Dock icon instead of the chat (by @SvenvanB).
- Desktop app: after the update to 0.2.0 the window showed the sign-in page instead of the chat, because the web app's
  storage moved with its new address; "on this computer" now notices the missing sign-in and pairs the window again.
  A relay before 0.2.0 refuses the app's new address altogether: with such a relay the window shows the web app the
  relay serves, as before, signed in as before, until the relay is updated. "Sign this window in again" did nothing
  while the window showed the app.
- Claude Code signed in with `CLAUDE_CODE_OAUTH_TOKEN` (from `claude setup-token`) counts as signed in; the first
  steps asked for a sign-in.
- A voice message on a machine without voice messages set up says so at once instead of ending after three minutes
  with "Whisper does not start"; a speech model still to be downloaded gets half an hour, and with the CUDA libraries
  missing, "automatic" runs on the CPU instead of failing.
- The git host under "Pushing with git" takes an address (`https://git.example.com/…`) and keeps its host name; it was
  refused with "Invalid string". Changed git credentials reach the bots' running sessions on their next turn instead
  of after a restart of the backend.
- Saving a bot with a repository and a folder that exists but holds no clone of it (empty after a clone that failed)
  clones into the folder or says why it cannot, instead of saving the bot without its repository.
- A wrong `E2E_KEY` names the expected format and what it got; a byte order mark, quotes or invisible characters
  around a copied key no longer count.
- The log line about a missing Claude sign-in of another account names the account and its command.

## [0.2.0] - 2026-11-04

### Added
- `docker-compose.coolify.yml` runs relay and backend in Coolify from the prebuilt images, without a host port and
  with a setup code that Coolify generates; `docker-compose.server.yml` built both images on the server there.
- "Always for this bot" on the approval card of an external MCP tool: the tool no longer asks for that bot, on
  every machine. The bot editor lists these tools; unticking one makes it ask again.
- The desktop apps let you drag the chat list's right edge to change its width (260 to 640 px); the width is kept,
  a double click restores it.

### Changed
- Muting a bot or group moved from the push settings to its page and the list's menu ("Mute", next to the favorite).
- One block "Accounts" in the settings for everything that is a sign-in: one list grouped by relay with the accounts
  of this device (switch, remove) and, for an admin, everyone else on the relay (invitation, admin, delete); one "Add"
  takes an invitation, a pairing link of another relay, an address or, for an admin, a new person; the switch for the
  shared list sits below it. The blocks "Relays" and "All accounts" and "Sign in to another account" in the sidebar
  menu are gone; the main account has nothing of its own to edit; signing out stays under "Devices and security". The
  settings are a page like the repos page (a head with the title, the content over the whole width), without icons
  in the headings; the back arrows of the pages show on the phone only. Adding something there (an AI key, a person
  or link, a machine, a device) opens a small dialog like the bot editor instead of a form inside the page.
- The desktop apps take their update feed from openfolk.app, straight from GitHub when that does not answer. The first
  check of a day counts the installation anonymously (daily totals per system and version, no IP, no identifier,
  public at `openfolk.app/update/stats.json`); "Count this installation anonymously" in the menu switches it off.
- Moving a bot to a sleeping machine asks before waking it; declined, nothing is woken and the move is not started.
- The accounts settings explain themselves: signing this device in to another account has its own section, the list
  and the form for new accounts say what an invitation link and the admin right do, and the buttons name what they make.

### Fixed
- "Add machine" and the second factor in the settings stayed empty once the device had the end-to-end key: the web
  app dropped the relay's own answers as unencrypted (#17).
- A bot's row in the chat list no longer grows when it shows open git changes, further conversations, a queue or a
  mute mark; these marks share one line.

### Security
- The connectors of the claude.ai account Claude Code is signed in with (Gmail, Google Drive and others) no longer
  reach the bots' sessions. They came with the login, so a bot that read a prepared page or file could have been
  talked into reading mail or a server's variables. "Connectors" in the settings of a machine lets them in again.
- In *risky*, every call of an external MCP tool asks, also those named get, list, search or read: the name says
  nothing about what comes back. The MCP resource tools (`ListMcpResourcesTool`, `ReadMcpResourceTool`) and allow
  rules in the user's Claude Code settings no longer skip the approval.
- `docs/running.md` explains that a container reaches the host's ports through the Docker gateway, past the hosting
  provider's firewall.

## [0.1.2] - 2026-10-20

### Fixed
- Quitting the desktop app no longer asks whether to wait for working bots while an idle backend is still shutting
  down.

### Security
- The relay keeps passwords (`USER_PASSWORD`, the claimed password, the passwords of further accounts) as salted
  scrypt hashes instead of SHA-256. A relay that gets `USER_PASSWORD` from its environment needs nothing. A relay
  claimed with `npm run claim` stays claimed and keeps its backends, but its old password no longer signs in: pair
  devices with a link (`npm run pair`), or set `USER_PASSWORD` and `AGENT_TOKEN`, or delete `owner.json` and claim it
  again; the relay's start log says so. An admin sets the password of a further account again.
- The web app no longer lets a chat or machine id like `__proto__` from a frame reach `Object.prototype`, and answers
  to name suggestions only call the suggestion buttons it knows.

## [0.1.1] - 2026-10-20

### Fixed
- macOS: the desktop app is signed and notarized; 0.1.0 shipped without a Mac package. electron-builder 26.17.0
  unlocks its temporary keychain with the right password, and the licence moved into the app's resources.
- A machine whose host name is longer than 32 characters (common on Macs) was refused by the relay and never
  connected; the name is cut to fit.
- Windows: a bot whose folder lies behind a short (8.3) name, a junction or a link was not recognised as working
  inside its repo, so pulling all repos could pull under it.
- The settings of a machine closed again when a message from the backend arrived right after opening them.

## [0.1.0] - 2026-10-20

First public release. The backend is developed and tested on Windows 11; the relay runs wherever Node 22 or
Docker runs.

### Added
- Messenger-style web app (phone first, installable as PWA) for bots, each with picture, name, role, tone, model,
  approval level and one working folder on one machine. English and German.
- Engines: Claude Code (Claude Agent SDK) by default, OpenAI Codex, and Cursor, GitHub Copilot, Google Antigravity
  and OpenCode through the Agent Client Protocol. "AI providers" in the settings of a machine switch each engine on
  or off and choose subscription or API key. Claude can run on "subscription and API key, by rules": when the
  subscription reports its limit the sessions go on with the key until it resets, up to a daily cap in US dollars.
- The first steps include the sign-in to an AI provider: each machine reports which engines are ready, the web app
  shows the command for Claude Code and starts the device-code sign-in of Codex and Copilot, so a backend in a
  container needs no terminal for them.
- Approvals and multiple-choice questions as cards in the chat, push notifications to browsers (Web Push) and the
  apps (APNs, FCM), usage of the subscription windows.
- Group chats, bot-to-bot jobs with `message_bot` (per bot: "Can give jobs to" all bots, selected bots or none),
  routines with optional wake-up and shutdown of the machine, knowledge scoped to a bot, folder, group or everyone,
  files in both directions, voice messages transcribed on the machine ("Set up voice messages" installs
  faster-whisper).
- Bots search the history of all chats on their machine with `search_history` and read a hit in context with
  `read_history`; the web app's search finds entries with all words of a query.
- The bot editor has a folder and a repository field; each fills the other, and saving clones the repository into
  the folder. A bot moved to another machine takes its sessions along. "Open changes" warns when a machine has no
  credentials to push to one of its bots' repositories.
- Several chats side by side on wide screens, each in a column of its own; the settings open as a pane next to them.
- "Open this chat in the IDE" and "… in a terminal" on the machine (by default VS Code with Claude Code for VS Code
  and `claude --resume`).
- `npm start` without any `.env`: the backend runs the relay inside its own process on 127.0.0.1, generates every
  key on its first start and opens the web app with a pairing link. `npm run pair` makes a link for one more device,
  `npm run env` writes the generated values into the `.env` for further machines.
- A relay of one's own: started without tokens it waits for its owner and prints a setup code to its log;
  `npm run claim` (or `RELAY_SETUP_CODE` in the backend's environment) claims it. Prebuilt image
  `ghcr.io/openfolk/openfolk` for amd64 and arm64, and a template for Unraid (`deploy/unraid/openfolk-relay.xml`).
- The backend as a Linux container: the image `ghcr.io/openfolk/openfolk-local` with `docker-compose.local.yml`,
  and `docker-compose.server.yml` for relay and backend on one server, claimed automatically. The bots' folders
  live in a folder of the host (`WORK_DIR`), so they can be opened over SSH or with VS Code Remote.
- Further machines join by invitation: "Add machine" in the settings, then `npm run join -- "<link>"`; each gets an
  agent token of its own, and "Log out" disconnects it again.
- Desktop apps for Windows, macOS and Linux (AppImage, .deb) that run the bots "on this computer" or connect to a
  relay, and update themselves from the GitHub releases after the bots have finished. Apps for iOS and Android
  (Capacitor) around the same web app.
- Sign-in by QR code: a signed-in device scans the code on the sign-in page of a new one; the mobile apps, the
  browser and the desktop app scan with the device's camera.
- Releases carry the desktop packages, their update feeds and a `SHA256SUMS`, built and smoke-tested by CI on each
  system.
- `npm install --omit=optional` leaves out Codex and Copilot (about 600 MB).
- `PROTOCOL_VERSION`: web app and backends report what they speak and say which side needs an update.
- The sign-in step of the first steps opens a terminal with Claude Code on the machine (the desktop apps bring Claude
  Code without a `claude` on the PATH) and takes an Anthropic API key instead of a subscription.
- Moving to a relay on a server from the app: the first steps and the settings claim it with the setup code from its
  log; the backend moves over without a restart and the page follows, signed in there.
- Desktop app: "Connect this computer to my server" on the setup page joins the computer with the link from "Add
  machine"; on Windows, "Run without signing in" runs its backend from system start through a scheduled task.
- A backend in a container prints a code for the main account's first device to its log; the sign-in page takes it
  ("Code from the server log") while there is no device, so the first device needs no `docker exec`.

### Changed
- A new installation starts with no AI provider switched on: the first steps ask which ones you use, and only those
  start. Existing machines keep all of them. A machine may now have every provider switched off.
- Notifications, devices and security, and accounts are blocks of the settings page instead of pages of their own.
- Reaching the phone through Tailscale Serve without a server is no longer offered; the phone needs a relay on a
  server. Tailscale still keeps the backend's connection to such a relay off the internet (`docs/tailscale.md`).

### Security
- The relay stores no messages and holds no model credentials. End-to-end encryption between devices and backends
  is on by default (the key is generated on the first start, `E2E_KEY=off` switches it off); every encrypted frame
  carries a counter and its sending time, and frames delivered twice or more than ten minutes off are dropped. With
  the key on a device, the web app ignores unencrypted frames from backends.
- The relay keeps the password and the agent token only as SHA-256 hashes, at least 16 characters when claimed.
  Pairing links, TOTP as second factor (set up in the app, each code accepted once), device keys that expire after
  90 days unused, optional Tailscale restriction. The pairing link with the end-to-end key goes to an interactive
  terminal only, never into a log file.
- Relay limits: 16 KB before sign-in, ten unsigned connections per address, a client that stops reading is dropped
  once 96 MB wait for it. `/ws/client` refuses foreign web pages (Origin). `X-Forwarded-For` counts only from a proxy
  at a private or loopback address unless `TRUST_PROXY` says otherwise.
- Files go to the app only from the bots' folders and the uploads, never from the dot folders under home; links and
  junctions are resolved before every check, and a bot's folder is checked against the machine's `ALLOWED_ROOTS`
  before every job.
- Reading tools are refused for `.env` files, keys and credentials in every approval level; templates such as
  `.env.sample` stay readable. In "risky", a shell command is split into the commands it runs, and each one asks
  when it writes outside the bot folder, reads a secret, runs code from the internet, installs packages or runs with
  elevated rights. ACP calls of unknown kind ask instead of passing.
- Peer data between backends is checked against a schema before use; bot text is sanitized without classes, ids,
  styles and `data-` attributes; only the desktop app's bundled setup page can change its relay address; the mobile
  apps refuse a plain `http://` relay address.
- Files in the backend's data folder are written with mode 0600 (Linux and macOS). Recursive deletes go through
  `removeTree`, because `fs.rmSync` on Windows under Node 24 follows directory junctions.

[Unreleased]: https://github.com/OpenFolk/OpenFolk/compare/v1.8.0...HEAD
[1.8.0]: https://github.com/OpenFolk/OpenFolk/compare/v1.7.0...v1.8.0
[1.7.0]: https://github.com/OpenFolk/OpenFolk/compare/v1.6.0...v1.7.0
[1.6.0]: https://github.com/OpenFolk/OpenFolk/compare/v1.5.0...v1.6.0
[1.5.0]: https://github.com/OpenFolk/OpenFolk/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/OpenFolk/OpenFolk/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/OpenFolk/OpenFolk/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/OpenFolk/OpenFolk/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/OpenFolk/OpenFolk/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/OpenFolk/OpenFolk/compare/v0.8.0...v1.0.0
[0.8.0]: https://github.com/OpenFolk/OpenFolk/compare/v0.7.1...v0.8.0
[0.7.1]: https://github.com/OpenFolk/OpenFolk/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/OpenFolk/OpenFolk/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/OpenFolk/OpenFolk/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/OpenFolk/OpenFolk/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/OpenFolk/OpenFolk/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/OpenFolk/OpenFolk/compare/v0.2.1...v0.3.0
[0.2.1]: https://github.com/OpenFolk/OpenFolk/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/OpenFolk/OpenFolk/compare/v0.1.2...v0.2.0
[0.1.2]: https://github.com/OpenFolk/OpenFolk/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/OpenFolk/OpenFolk/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/OpenFolk/OpenFolk/releases/tag/v0.1.0
