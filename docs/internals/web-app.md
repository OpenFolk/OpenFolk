# The web app

One `webapp/` for the browser, the desktop apps and the mobile apps. No framework, no build: ES modules with JSDoc
types, checked by `tsc -p webapp` (`npm run typecheck`). This keeps the barrier for contributors at `npm install`
and lets the relay serve the files as they are.

## Load-time code lives in start.js

The modules import each other, and `connection.js` alone pulls in most of them, so the import graph decides when a
module is evaluated; the list in `js/main.js` only loads everything and puts `start.js`, which nothing imports, last.
Nobody can tell from one file in which order the others ran. Hence:

- Code that acts at load time (wiring events, creating the first pane, starting the connection) belongs in
  `start.js`. The other modules declare and export; `core.js` looking up DOM elements and configuring marked and
  DOMPurify, and the dictionaries registering, are the exceptions, because they read nothing from other modules.
  Reading another module's `const` or `let` while loading fails with a TDZ error, and every browser test fails on a
  page error, so such a slip shows at once.
- Nothing imports from `start.js`. A module that did would pull `start.js` forward in the evaluation and run its
  wiring before the modules it needs exist. Shared code that `start.js` and others need lives in the module that
  owns the feature; `start.js` only wires.
- Cross-module `let` bindings are not reassigned from outside. ES module bindings are read-only for importers, so a
  module exposes a function (`activePane()`, `setActivePane()`) and tests read such values through functions.

The browser tests expose every module's exports on `window` in the test page only (`harness.mjs`,
`exposeModules`), so a test can call `openEditor(null)` or read `activePane().chatId` the way the old classic scripts
allowed. Production pages have no globals besides the two vendored libraries.

## Panes

The open chat lives in a pane: a clone of `#pane-template` in `index.html` whose elements are found by `data-el`,
never by id. There is one pane on every screen. Until 2026-11-29 wide screens put several side by side; the user
preferred one chat with a fixed column next to it (below), so the code still speaks of `panes` and `paneFor(chatId)`
without needing more than one. Frames carry a chat id and go to `paneFor(chatId)`.

- **What belongs to one chat on screen lives on the pane,** not in `state`: follow, queue open, uploads, reply,
  chat search, mention list, what was rendered. `state` keeps what is true per chat regardless of the screen
  (history, live answers, approvals).
- **Events are delegated on `#panes`** (`start.js`), because panes are created after `start.js` ran and nothing may
  import it. A handler finds its pane with `paneOf(event)`. Only the scroll observers are attached per pane, in
  `createPane()`.
- **Singletons record their pane.** The recording belongs to the chat it was started in and is discarded when the
  pane switches chats. Messages without a chat (errors, file saving) go to the pane.
- **Visible means read.** The chat on screen counts as seen; one hidden behind a page (status, settings) does not. Push is unaffected; the backend only knows whether the
  app is visible and, on a desktop, in use (`activity.js`, [push.md](./push.md)).
- **Notifications are per machine.** Each backend keeps the notifications of its own pushes and sends its whole list;
  the app keeps one list per machine and unites them by id, a read anywhere winning. A read goes to every machine
  awake, because a frame without `machine` reaches only the first one; a machine that comes back with one read here
  still unread is told again. The app reads by id, never "all", so one arriving meanwhile is not read unseen.
- **One column on the right.** The bot's page (`#info`), the folder tree (`#files`), the open changes (`#changes`) and the tasks
  (`#todos`, one chat's points from its header) use the same three-way layout (page, side overlay, docked column from
  `canDockInfo()`) and are never open together: opening one closes the others. Docking needs the user's pin as well (`js/side.js`, `setSidePinned()`); pinned, the column is always there for
  the open chat: `syncSide()` after every chat change and resize opens the part chosen last for that
  chat, `noteSide()` after the user's own tap (tabs, the header icons, whose second tap closes) records the part and whether it is folded. Only
  user taps write the choice; the panels also open and close each other on the way, and reading those as choices
  would fold the column by itself. Docking needs the overlay
  to be a direct child of `#app`; a dialog placed after the app cannot become a column. A file of the tree is a page of the frame over the panes
  (`#git-page`, page `file`), like the status and the missions, not a pane: it must work where only one pane fits.
  Leaving that page in any way (`closeGitPage`, another page, `openChat`) goes through `leaveFilePage()`, so a change
  still in the autosave pause is written.

## The platform layer

Everything that differs between browser, desktop and mobile goes through `js/platform.js`: the relay address (the
page's origin, or the address the app stores), push (Web Push, or APNs and FCM through Capacitor), opening a chat
from a notification, the end-to-end key's storage (IndexedDB as a non-extractable key, or Keychain and Keystore),
saving a file (download, or the share sheet) and the number on the app icon. Feature code asks the platform layer
and does not test `navigator` itself. A new native capability gets a function there first and a stand-in in the
browser tests (`native-app.test.mjs`), which is how the app paths are tested without a device.

## Several relays

The apps can be signed in to several relays, typically one per customer, each with its own end-to-end key, devices,
accounts and machines (`js/relays.js`; the settings show them as one list grouped by relay in the accounts block,
`js/accounts.js`: the device's sign-ins and, for an admin, everyone on the relay, where one "Add" takes an invitation,
a pairing link of another relay, an address or a new person). The page still belongs to one relay at a time: `core.js` picks the relay's
scope while loading and appends it to everything kept per relay (device key, accounts, seen state, panes, the key's
slot `e2e<scope>`), and switching loads the page again, as switching accounts does. The first relay's scope is
empty, so a device from before keeps its data without a migration; scopes never change, so removing one relay cannot
touch another's keys. This needs a page that brings the web app along (`bundled` in `platform.js`): the mobile apps,
and the desktop app, which serves the web app itself under `openfolk://app` (`desktop/main.js`) and hands it the
relay as `#relay=` next to a pairing link's parameters; every relay allows that origin (`relay/src/auth.ts`). The
browser's page is served by its relay, whose `connect-src 'self'` and Origin check keep it on that one. The shared
chat list (`others.js`) also opens one connection per account of every other relay, each with that relay's address
and end-to-end key; a tap loads the page with `?relay=`, as does a notification of another relay.

## The voice conversation

`talk.js` is a page over a bot's chat that drives the existing voice message and read-aloud code; it owns no
microphone and no voice of its own. What would be easy to get wrong:

- **Silence is decided from the recorder's meter.** `voice.js` keeps a level per 100 ms for the bars; the page
  reads the last three and ends the turn after 1.5 s of quiet following speech. What counts as speech follows the
  room's noise: phones differ widely in level, and a fixed threshold left quiet ones listening forever. There is no voice-activity model
  and no server round trip for it, so a noisy room needs the tap on the picture, which sends at once.
- **The bot's state, not a frame, says the answer is not coming.** An answer may be tools only or fail; the page
  then falls back to listening when the chat has been idle for five seconds. That grace also covers the moment
  between the transcript and the bot's first `state`.
- **Text before a tool is read while the tool runs.** `connection.js` hands the live text to `talkInterim` at the
  `tool` frame, the same moment it ends that bubble. The final `done` text begins with those blocks (the backend
  joins them with blank lines, exactly as the deltas arrived), so the page strips the prefix it already read. If the
  prefix does not match, the whole text is read once more rather than a sentence lost.
- **Nothing listens while the bot speaks.** On a phone's speaker the microphone would hear the voice; interrupting
  is a tap. The read-aloud module reports its end through `onReadingEnd`, and `talk.js` ignores that report while
  it starts or stops reading itself (`starting`), since `readAloud` ends the previous message first.
- **In the background the page waits.** iOS lets no sound start there; the microphone is closed, a finished answer
  is queued and read when the app returns, and the wake lock is requested again then.
- **Over OpenAI Realtime the model is only the voice.** It has one tool, `ask_bot`; `talk.js` turns a call into a
  typed message in the bot's chat and the bot's `done` into the call's result. One call at a time: a second one
  while the bot works gets "still working" from the page, so the bot's queue does not fill with rephrasings.
- **The backend opens that connection.** The page's offer goes to the bot's machine (`talk_connect`), which posts it
  with the stored key to OpenAI (`local/src/realtime.ts`). A browser could not reach OpenAI anyway (the relay's
  `connect-src 'self'`), and the key never leaves the machine. Audio then flows between the device and OpenAI
  directly; the relay sees neither.

## One card for every question

A bot's question (`Approval`, kind `question`), its point of `ask_user` (`Todo`) and the card of a person (`PersonAsk`)
stay three things in the backend: they live in different places (`late-questions.json`, the folder's `tasks.md` with
`todo-items.json`, the chat with the person) for reasons of their own. What is one is the card (`webapp/js/ask-card.js`,
`ask-tools.js`) and what the user can do with it.

- **What was done with a question lies beside it** (`local/src/asks.ts`, `asks.json` by the question's id): put off,
  advice, the background of a point. So one frame each (`ask_defer`, `ask_more`, `ask_pass`) serves all of them, a card
  of a person under `p:<id>/<entry id>`. It does not travel to other machines; the app takes these fields from whichever
  machine has them (todos.js `unite`).
- **Picks belong to the question, not to the element.** The same card can be in the chat, on "Tasks" and on the board at
  once; every copy is painted from one draft, and a card whose question changed is replaced with its focus kept.
- **One main button, the rest behind "More" beside it** (`cardTools`, decided by the user, 2027-01-01): with four equal buttons it was not clear
  which one to tap. Whatever a card gains goes into that menu with a sentence, not beside the button.
- **Putting off or asking back releases the waiting tool call** with a word to the bot; the question itself stays as one
  answered late. A bot that kept waiting would hold its turn for days.
  Putting off never comes with a reminder: the user wanted one tap and no times to choose (2026-12-30).
- **A card taken to a new chat moves, it is not copied** (`ask_move`, 2027-01-01): two open copies could be answered twice, each
  waking another session. A bot still waiting is released as with putting off. The new session knows nothing, so its first
  message carries what was asked and where (`movedNote`, from the history entry `askMoved`). The task of the old chat goes
  along, else `autoTick` would tick it off when that chat ends without its question.
- **Advice never answers.** The lead or a person is asked for one question; what they say lands on the card with the option
  they name. The user wanted the lead to advise only (2026-12-30).
- **"Take the recommendations" fills in choices and stops there.** Nothing goes out, and a wording to release is never among
  them: texts leave in the user's name.
- **Only questions can be answered from a notification**, one with a single choice, never an approval: `sw.js` adds the
  question's random id and the option to the app's address, `push-answer.js` answers once the machine lists it as open. The
  options are in the browser's push only, which is encrypted to it; Apple's and Google's services get none.
- **An approval looks like a question but is not one** (`approval-card.js`): same head and list of answers, in the chat, on
  "Tasks" and on a mission's page. It is a security prompt, so the step and its warning are never folded away, no answer is marked as
  recommended, and there is no putting off, passing on or "always decide like this".
- **`asks` in the `bots` frame** says that a machine knows all this; for one without it the card shows no tools.

## The tasks.md in the panel

The panel of a bot's points also shows the `tasks.md` of its folder (`local/src/tasks-file.ts`, `todos.js`).

- **The backend only reads it, the bot writes it.** People keep these files by rules of their own: numbers and
  anchors, an overview with counts, done ones moved into a block with a date. A writer in the backend would either
  break those rules or have to know every one of them. So a new task, a deletion and a move are a job for the
  bot (`task_change`), in a conversation "Tasks" of its own with fresh context each time, and the job names the
  task's line so the bot does not read a large file whole. This costs a turn per change; the user chose that over a
  plain line the backend would append.
- **Ticking off is the one write of the backend** (`task_tick`, `tickTask`). The user wanted it instant and free:
  the task's lines move to the top of the done block with the box set, unticking moves them to the top of the block
  they left (kept in `tasks-origin.json`, else the first open block). Nothing else is touched, so an overview with
  counts goes stale until the bot's next pass over the file.
- **The parser is lenient on purpose.** Every `## ` heading is a block in the file's order, every checkbox at the
  margin a task, an indented one a step of the task above; blocks without a checkbox (an overview) drop out. Nothing
  else about the file is assumed, so a list without headings works as well as one by priority.
- **"Implement" is a conversation per task.** The button behind a task starts a new conversation of the bot with the
  task's full text (`task_work`), so the main chat stays free and several tasks run side by side. The conversation
  carries the task's key (`Conversation.task`), which syncs with the bot; that is how the panel on any device knows a
  task is being implemented and leads there instead of starting it twice.
- **No sync of its own.** The file travels between machines with the repository (git); the panel asks the bot's
  machine each time it opens, and after any turn of that bot the backend compares the file's time and sends it again.
  Changes from outside (by hand, a git pull) arrive at once too: once a browser asked for a bot's tasks, its machine
  watches the folder (`agent.ts watchTasks`; the folder, since writers replace the file by renaming), gathers a burst
  of events for 300 ms and sends the file when its time differs from the one sent last. No timer, no polling.
- **The board stores nothing.** The tab "Tasks" (`board.js`) reads the same answers as the panel and derives a card's
  column: no chat of the task = Open, its chat running = In progress, an approval or a point of ask_user from that chat,
  an error or a stop = Review, ticked = Done. A column of its own in a file or the app would drift from what the bots
  do; moving a card therefore always does something (implement, tick, archive the task's chat) instead of recording a
  state. Priority comes from the block's heading in either language (or a task's own `!2`/`P2`), the due date from
  `📅 YYYY-MM-DD` and the spellings around it, so a file needs nothing new to work on the board.
- **The points of ask_user are tasks of the file** (`todos.ts`, wish of the user 2026-12-04: one place for every
  task). A point is a task `@you`/`@du` (the configured language) with a hidden comment
  `<!-- todo:<id> bot:<id> chat:<chatId> at:<iso> [waits] [from:<bot>@<chat>] -->`: everything the answer needs to
  wake the right chat, in the file itself, so there is no second store and no sync of its own (the file travels with
  git). It goes right below the task whose chat asked (a review), else on top of the first open block. Done ticks it
  with a line `↳ Answer: …` below, dropped takes it out; a `task_tick` or delete on such a task is turned into the
  answer, so the bot always hears of it. Dropped without a word and with no job waiting it costs no turn: the chat gets
  an event `todoDropped`, and `droppedNote` puts it in front of the chat's next message. The machine a bot is placed on lists its points (`todos` frame); the web app
  shows a point inside its file (todos.js `inFile`) and lists only the rest on its own. The old `todos.json` moves
  into the files once per account and machine (`migrateTodos`, kept as `todos.migrated.json`). A package's folder
  ignores an untracked `tasks.md`, so it does not block the package's update.
- **The items of a card are the exception** (`ask_user` with `items`, `todo-items.ts`, `webapp/js/todo-items.js`). They
  hold messages in the user's name to other people, which must not end up in a repository, and would swell a file every
  bot of the folder reads. So the task only says `items:<count>` in its comment, the items and the decisions so far lie in
  the account's `todo-items.json` and go once the card is answered; the ticked task keeps the numbers only. They do not
  follow a bot to another machine: there the card says so and its answer releases nothing. That is the rule everywhere:
  without a decision that fits, on a dropped card or without the data an item is reported as `unanswered`. "Send" carries
  the decisions as the page shows them, because one lost on a dead connection must not leave an older one standing.
  A bot takes items back with `ask_user_withdraw` or replaces the card (`ask_user` with `replaces`). A replacement is a
  new card with its own id, never a change of the old one: an answer still on its way from an app showing the old card
  could otherwise release a wording the user never saw. Decisions go along only for items that are the same in every word.
- **tasks-done.md** (wish of the user 2026-12-06): tickTask writes "✅ YYYY-MM-DD" at the end of the first line (before
  a hidden comment) and takes it away on unticking; `TaskItem.doneAt`. Once a day per bot, when its tasks are sent and
  no bot of that folder works, `archiveTasksFile` moves the ticked tasks of 14 days or more with their lines into
  `tasks-done.md` (a `## YYYY-MM` block per month, newest first, new tasks on top of their month) and stamps undated
  ticked ones with today. The archive is written before the tasks.md, so a crash leaves a task twice, never lost.
  `tasks_archive_get` answers `tasks_archive` (at most 500 tasks, texts cut at 2000 characters); the board asks only
  when "Include archive" is on and shows them in Done, to read only. Package folders ignore an untracked
  `tasks-done.md` like the `tasks.md`.
- **Goals** (`goals.md`, `goals-file.ts`, `goals.js`, wish of the user 2026-12-30): a file beside the tasks.md, sent with
  the same `tasks` frame; bots write it, the app only shows it. A section counts only with a key, because folders have a
  `goals.md` of other kinds. A value that cannot be read is shown as such and never counts as 0. `🎯 key` counts only
  behind a title, so a 🎯 that is part of one stays; the backend writes it itself (`task_goals`), like the box. The
  `[tag]` in front of a title is no goal: files use it for areas. `goals` missing in the frame means an older backend.
- **Quadrants** (`🧭 A` to `D`, wish of the user 2026-12-30): the Eisenhower matrix, a view of the board's open cards. A
  quadrant and a priority could contradict each other, so only one speaks: with a quadrant, its badge, colour and rank
  (A = 1 to D = 4, `rankOf` in `todos.js`) stand in for the priority's, which only orders cards within the quadrant. The
  file keeps both, setting one never rewrites the other. A priority is never turned into a quadrant: such cards are
  "Not sorted in". Letters, because "Q1" is a quarter in the goals. Written by `task_quadrant`, offered with `goals`.
- **People** ("👤 Name[, Name]" in a task's first line, `TaskItem.who`, wish of the user 2026-12-05): set with the
  job `assign` like the due date. Names, not account ids, so the file stays readable and works without accounts; the
  board matches them to the account's people for the avatar. A card in Review without one counts as the signed-in
  person's, shown and filtered so, never written. Only display and filter for now; what the person sees comes with the
  team board.
- **Evaluate** (`task_work` with `evaluate`, wish of the user 2026-12-05): the task's conversation is made with
  `taskEval` and the job `tasks.evaluate` (explain, weigh, ask; change nothing). The `tasks` frame lists such keys in
  `evaluating`; the board keeps the card in Open with a note. A later plain `task_work` clears the mark and sends
  `tasks.workAfterEval` into the same conversation, so the work builds on the talk; autoTick skips a chat while it
  only evaluates.
- **Ticking off when the chat ends** (`agent.ts autoTick`). The user wanted done work off the board without a tap,
  but not what still needs them: the end of a task's chat ticks it only without an error or stop and with no
  approval or open point from that chat. A review that matters is such a point ("Review: …", asked for by the job
  `tasks.work`), so it holds the card in Review until the user answers, and the end of the bot's next turn ticks it.

## Texts

Every text a user reads is a key in `webapp/i18n/en.js` and `de.js`, with the same keys and the same
placeholders; `tests/browser/i18n-keys.test.mjs` fails on a key that exists in one language only or is used in
the code but missing. Texts produced by a backend come as keys too (`local/src/i18n.ts`) or as a `MessageCode`
the web app translates, so a backend never has to know the device's language.
