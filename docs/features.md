# OpenFolk features

What OpenFolk does, feature by feature, written for the people who use it. Every section stands on its own, so it
can be read, quoted or posted alone. The German version is [features.de.md](features.de.md), with the same sections
under the same numbers. How to install and run OpenFolk is in the [README](../README.md).

## 1. Bots

Running one AI coding agent in a terminal is easy. Running five of them across several projects, and knowing which one
is waiting for you, is not. OpenFolk turns every agent into a bot: a colleague with a picture, a name, a role and a
tone, who works in one fixed folder, for example one bot per repository.

The bots sit in a list like the chats of a messenger. You see at a glance who is working, on what, and who has an
answer you have not read yet. Those two groups move to the top of the list, so the bots that need you are always the
first thing you see.

A bot keeps working when you close the app. When it is done or needs a decision, you get a notification on your phone.

## 2. Creating a bot

A new bot takes a minute. "+" opens a short page that asks for a role, a name and a folder or the address of a git
repository, nothing more. Ready-made templates stand under the role: Chief of Staff, Developer, Infrastructure, Social
Media, Landing Pages, Product Scout and Mail. A tap takes the role along with fitting working instructions and an
approval level.

OpenFolk suggests first names that go with the role, and you can ask for more. If you enter a repository address
instead of a folder, the machine clones it for the bot. A bot without a project of its own, for research or
brainstorming, leaves both fields empty and gets a folder named after it.

After "Create" the bot's chat opens and the bot does the rest itself: it looks at its folder, asks you a few questions
with options to tap, writes its own field of work and working instructions and offers a profile picture at the end.

## 3. Bot profile

Every bot has a page of its own with everything that makes it this bot: picture, field of work, role, tone, model,
approval level, the section of the list it sits in, the bots it may give jobs to, and the voice that reads its answers
aloud.

For the picture there is a set of ready-made portraits. With an OpenAI or Gemini key in the settings, "AI avatar"
generates a photo instead, and "Suggest" proposes a name, a role or a picture from what the bot's folder says about
the project. A bot can also set or make its own picture when you ask it to in the chat.

"Duplicate bot" makes a copy under a new name with the same profile, model, folder and picture. Its routines come
along paused; history, knowledge and further chats stay with the original.

## 4. Approvals in the chat

An agent that may do anything is a risk, and an agent that asks about everything is useless. OpenFolk lets you choose
per bot. In the default level the bot asks before the things that can hurt: deleting, pushing, deploying, SSH,
restarting services, writing outside its folder, installing packages, running code from the internet, and every call
to an external service.

The request appears as a card in the chat, on your phone too. You allow it once, allow it for the rest of the session,
or deny it with a reason the bot reads and works with. A request nobody answers is denied after 30 minutes, and the
card stays in the chat, marked as expired. If you write a new message instead of answering, the open cards close,
nothing that was asked happens, and your message is the bot's next instruction.

Two more levels cover the edges: one asks before every single change, the other never asks. Whatever the level, a bot
never gets to read your secret files or keys.

## 5. Questions

Sometimes a bot does not need permission but a decision: which of three approaches, which name, which of the open
points first. It asks with a card in the chat that shows the options as buttons.

One tap answers. If none of the options fit, the card has a free text field, and the microphone next to it lets
you speak the answer instead of typing it on the phone. The question arrives as a notification
like an approval, so a bot never sits idle for hours because of a decision that takes you five seconds.

## 6. Notifications

Your phone tells you when a bot is done, when a routine has run, when a bot needs an approval or has a question, when
a machine has woken up, when a usage limit is reached, and when a person writes to you. Every kind can be set to off,
quiet, normal or high, for all your devices at once. Single bots and groups can be muted.

While you are working at a computer, the phone stays quiet: answers and routine results do not buzz in your pocket
when you are looking at them anyway. Approvals and questions only come through after three minutes, if nobody has
opened the chat or answered by then. One switch on the phone turns this off if you want every notification there.

You decide how much a notification of the mobile apps shows: the name of the bot, or nothing but "OpenFolk".

All tasks live in one place: the tasks.md in the bot's folder. What a bot needs from you, such as a token or a review,
is a task there too, marked "@you" ("@du" in German). You answer it on its card or just tick it, and the bot goes on.
A ticked task gets the day ("✅ 2026-12-06"); after 14 days OpenFolk moves it into a tasks-done.md beside it, by month,
so the tasks.md stays short and the bot reads no history. "Include archive" on the board shows those tasks under Done
and in the search.

The list icon in a chat's header opens the bot's tasks: the tasks.md of its folder, if it has one, in the file's own blocks: by priority, or however the file is organised.
A tap opens a task, the checkbox on its left ticks it off. Ticking off moves the task to the top of the done block at once, unticking back to the top of its old block, without the bot. A new task, deleting (after asking) or a move to another block goes to the bot, which writes it into the file the
way the file keeps it, numbers and overview included. Without a file, the bot creates one on request.
The button behind an open task hands it to the bot to implement: in a new chat, with the task's full text. When that
chat ends with nothing open for you, the task is ticked off by itself. Where a review matters, because something
reaches outside or the bot could not check it itself, the bot asks you for it first, and the task waits for your
answer. While that chat exists, the button leads there.

The tab "Tasks" shows the tasks of all your bots on one board: Open, In progress, Review and Done. You do not move the
cards to keep it up to date; they move by themselves with the work. A card shows the task's number, its priority and
its due date. Sort the board by priority or by due date, or a single column on its own, and filter it to one bot.
A card can be assigned to a person, yourself, a colleague or a customer you added as an account: their avatar shows
on it, and the filter shows one person's cards across all bots. What waits in Review is yours unless it says otherwise.
Not sure yet? "Evaluate" opens the task's chat, where the bot explains what it means, how it would go about it and what
it costs, without changing anything; ask it whatever you like there. "Implement" then starts the work in that chat.
Dragging a card hands the task over, ticks it off or puts it back. On the phone the columns are tabs, and the one
where something waits for you comes first. The same tasks also show as a plain list. What waits for you stands in Review.

## 7. Messages while a bot works

You do not have to wait until a bot has finished to tell it something. A message you send while it works, typed or
spoken, goes into the running job: the bot reads it at its next step and takes it into its plan, the way it works in
the terminal. The chat tells you that this happened.

If the message is meant for later, "Afterwards" next to the input field queues it behind the running job. This works
for bots on Claude; the other AI providers queue every message until the job is done.

When a bot on Claude has answered you, the empty input field often shows a greyed guess at your next message, as in
Claude Code in VS Code. Tab on a keyboard or the arrow in the field puts it into the field, where you can change it
before sending; typing something else makes it disappear.

## 8. Activity

A bot's chat shows what the bot is doing, not just what it says. Every step, a file it reads, a command it runs, a
search, appears as a row you can open to see the result and how long it took. The list shows in one line what each
bot is working on right now.

Long tasks a bot starts in the background, a test run, a build, a helper agent, show in the status line above the
input field. While only those are running, "Stop" ends them on the bot's machine after asking you. What they did so
far stays.

## 9. Further chats and drafts

One bot, several topics. Besides its main chat a bot can have further chats, each a fresh session in the same
folder: one for the refactoring, one for the bug of the day, one for brainstorming. They appear as tabs right below
the bot's name. A tap switches, "+" starts a new one, and a dot marks a tab that is working or has something unread. The tab "Chats" in the
column next to the chat shows all chats of the bot at a glance, the closed ones too: a tap opens one, a closed one
comes back with it, "New chat" at its bottom starts a new one.

Text you typed and did not send stays with its chat. Look into another chat and come back, and the text is there
again, also after a reload. The list shows "Draft: …" for such a chat, so you do not forget the half-written
message.

## 10. Team chats

Several bots in one chat ("New team chat"). You address one bot with @ and its name, or everyone with @all, and each
answers from its own folder with its own knowledge: the developer about the code, the infrastructure bot about the
server.

Bots can hand over to each other in the team chat with @, up to four times per message. A question about a failing
deploy goes from the developer to the infrastructure bot and back without you passing messages between two chats.

## 11. Sections

With ten or twenty bots the list needs order. "+" → "New section" adds a section to the list, a heading of your own
(not a folder on the disk; that is the bot's working folder); bots and team chats go in from their menu or by dragging
them onto the section's heading. A tap on the heading folds the section, and sections can be renamed, moved and
deleted. A section's name is shown as you typed it.

Bots that are working or have an unread answer move to the top of the list, whatever section they are in. For a
section where that is not wanted, "Keep its bots in the section" leaves them where they are.

You can also just ask a bot to tidy up: it sorts bots and team chats into sections, creates new ones and says in its
chat what it moved. Sections are the same on all your devices.

The tab "Agents" at the bottom, under "Team", draws the same bots as an organisation chart: you on top, below you the bot that leads all
bots (Settings › Bots) and, side by side with it, every running mission with its own lead and team; the sections hang
under the lead of all bots, each with its lead above its bots ("Lead …" in the section's menu, or a tap on its name in
the map). A ring around a picture shows who is working or waiting for an approval. A tap opens the chat, a long press
the bot's menu, where "Move to …" puts it into another section (with a mouse, drag it onto the section); zoom with two
fingers, ctrl + wheel or the buttons. A mission's box is marked as such; a tap on its name opens it in Mission Control.

The map is also where the team is built: "New bot" in a section creates a bot right there, "New section" adds a
section, and the dashed place at the top of a section chooses its lead. The bots know their place: each one's
instructions say whom it leads, who leads it and who leads all bots, and change as soon as you change the map.

## 12. Bot to bot

A bot can give another bot a job, on the same machine or on another one. The product bot asks the developer to build
something, the developer asks the infrastructure bot to check the server. A bot can also give a job to one of its own
chats, say from brainstorming to coding.

The asking bot does not block. The result comes back into the chat that gave the job by itself, however long
it takes; the bot carries on with it there, and you get a notification. A bar above the input field shows whom the
chat is waiting for and since when, with "Stop waiting" and "Cancel job".

Open jobs survive a restart. A job for a sleeping machine goes out when it wakes. Loops are refused, and in every
bot's settings you decide whom it may give jobs to: everyone, selected bots or nobody.

## 13. Missions

A mission gives a team of bots a long-term goal that it pursues on its own. You describe the goal in your own words,
and the builder turns it into a proposal: success and abort criteria, a team with one supervisor, milestones, risks,
a budget, guardrails and a schedule. You edit all of it before anything is created.

The supervisor then runs the mission in cycles. It plans tasks, hands them to the team, checks the results and
writes down its decisions with the reason. Four autonomy levels decide what it has to ask you first, from every
delegation down to only changes of limits. Budget, autonomy, rules and guardrails can only be changed by you in the
app, never by a bot.

The mission page shows the goal, the progress, the team at work, the tasks, the decisions waiting for you, the log
and the figures of the project as tiles, charts and tables. A kill switch stops everything until you resume.

## 14. Routines

A routine is a prompt on a schedule: daily, on weekdays, weekly, hourly or at any interval. "Check the open pull
requests every morning at 8", "write the weekly report on Friday".

On the bot's page every routine has a row that says in words when it runs, when the next run is, and a switch to
pause it. Opened, it shows its instruction, "Run now" and the last 20 runs with start, duration, status and, for a
failed run, the reason, and the model, tokens and cost of each run as the engine reported them. "Show in chat"
jumps to the answer.

A routine can run on a model of its own, for example Sonnet or Haiku for a short daily report while the bot itself
works on Opus. Only models of the bot's engine can be chosen, so the routine stays in the bot's session; the bot's next
message runs on its own model again. On an API key this saves money, on a subscription it spares the plan's limits.

OpenFolk also suggests it, but never switches by itself. When the last five runs of a routine were short and without
errors, the routine shows "Sonnet would likely do" with "Switch to Sonnet" and "Do not suggest again". The same for a
bot whose answers this month were mostly short and without tools (at least 20 turns, four in five of them): in the
usage in the settings and on its page. The suggestion is always one step smaller (Fable or Opus to Sonnet, Sonnet to
Haiku, Codex to its "mini"); the other engines get none, their model lists say nothing about size.

You can also ask the bot in the chat: it creates and changes its own routines, never another bot's. A routine can wake
its machine for the run and shut it down afterwards.

A routine can also start from outside, when something happens: a new issue on GitHub, a push to Forgejo, a form in
n8n. Switch on "webhook" in its editor and it gets an address to copy; whatever sends a POST there starts the
routine, with its schedule or instead of one. By default the bot only learns that the address was called and looks
up the details itself, so nothing of the event passes the relay. With "pass the content on" it gets the event itself,
for example which issue was opened; GitHub, Forgejo, Gitea and GitLab can sign their calls with the routine's key, and
"only signed calls" refuses the rest. Ten events in a row start one run, not ten. The bot can set this up itself too:
ask it to "answer new issues" and it creates the routine and, with access to the repository, enters the address at GitHub.

## 15. Slash commands

If you use Claude Code in the terminal, you have commands and skills you rely on. They are there in OpenFolk too: "/"
at the start of a message lists the commands for the bot's folder, your own, the project's, those of plugins and a
few built-in ones.

They run exactly as in the terminal, also in group chats and inside routines. So a routine can start a command you
already wrote instead of repeating a long prompt.

This is for bots on Claude; the other AI providers have no such list.

## 16. Files, pictures and videos

Attach, paste or drop files into a chat. Images and PDFs go straight to the model, so a screenshot of the error is
often the fastest bug report. Bots send files back: the finished export, the generated image, the plan.

Pictures show in the chat and open large with a tap, videos play in the app, and Markdown files such as a plan a bot
wrote open formatted to read, with "Save" for the file.

The folder icon in a bot's header opens its working folder as a tree: folders unfold, a file opens in the main area.
Text is edited right there and saves by itself; Markdown shows formatted first, "Edit" switches to the text. Images
show, other files download. New file, new folder, upload, rename and delete sit in the tools and the row menu. The
tree hides `.git`, `node_modules` and secret files, and a file the bot changed since you opened it is not overwritten
without asking.

Files travel end-to-end encrypted, up to 20 MB each. Secret files and keys are never handed out, whoever asks.

## 17. Knowledge

Bots remember. A bot keeps single facts, such as how you want commits written or which server is the staging system,
and has them at hand in every later chat. A fact belongs to one bot, to a folder, to a group or to everyone.
What a folder's bots know lies in the folder itself, as plain Markdown files in `knowledge/`, and its `AGENTS.md` points there: Claude, Codex,
Cursor or any other tool reads them, also outside OpenFolk, and git takes them along to your other computers. Name a
folder for the knowledge of all bots in the settings of a machine, say the folder above all your projects, and what
everyone knows lies there as Markdown too; your machines keep syncing it, so no bot loses anything.

The tab "Knowledge" in the chat menu shows everything a bot knows, searchable across all scopes and sorted by when a
fact was last changed or last used, or by how often. Facts point to each other with `[[name]]`, as in Obsidian, and
each fact's page shows what it links to, which facts mention it and which bot read it when. So you see what your bots
actually use, and which facts nobody has needed in weeks.

Your own rules, such as what counts as personal data, what never leaves the house and what needs your go-ahead, go
into a file `RULES.md`. OpenFolk reads it from a bot's folder and from every folder above it and gives it to the bot
in full, on every engine: one file at the top of your projects holds for all bots below, a project adds its own. The
bot's page shows which files hold for it. Without a file, a short set of basic rules holds. "Create rules" on the
bot's page writes a first `RULES.md` from templates (security, privacy, acting outside, AI labelling), into the bot's
folder or, for admins, a folder above it; after that it is your file. A bot changes a `RULES.md` only with your
approval, whatever its approval level.

What must not happen goes into the head of the file, and OpenFolk enforces it instead of asking the bot:

```markdown
---
deny_paths: [kunden/vertraulich, "**/*.sqlite"]
always_ask: [git push, deploy, "mcp__gmail__send*"]
allowed_hosts: [github.com, api.stripe.com]
---
```

A bot never reads or writes a blocked path, a command or tool on the list always asks you first, and a download or
upload to any other host asks too, on every approval level. A folder further down can tighten the rules above it,
never loosen them. On Codex, harmless read commands such as `cat` run without asking, so there a blocked path holds
for its file tools and every other command; the bot's page says so.

Bots can also search the earlier messages of all chats on their machine. "What did we decide about the deploy?" gets
answered from the chat in which it was decided, even if that was another bot's chat weeks ago.

Knowledge from outside, a wiki, Notion or Confluence, comes in through the services you connect to your bots.

## 18. Likes

"Like" in the menu of a bot's answer puts a heart on it. The bot does not answer the like. It hears of it with your
next message, and it may remember what you valued as part of how it works with you.

It is the quiet way of giving feedback: no "well done, more like this" message, just a tap, and the bot learns over
time what a good answer looks like for you. In chats with people a heart works as in any messenger: both of you see
it.

## 19. Voice messages and dictation

Hold the microphone and say what you want; the bot gets it as text. The recording is transcribed on the machine that
runs the bot, not by a cloud service. The machine's settings set this up with one button.

If you would rather see the text before it goes out, switch the microphone to dictation for that device: the text
field stays usable while you speak, the checkmark writes the text where the cursor was, and you send it as a normal
message. For better hits on project terms, the transcription gets the bot's name, folder and repository as hints.

## 20. Reading answers aloud

Every answer can be read aloud, from the message's menu or by itself when you asked with a voice message. That makes
a bot usable while cooking, driving or walking.

You choose where the voice comes from. The bot's machine reads free and offline, with a male and a female voice per
language. With a key from OpenAI, Gemini, ElevenLabs or Inworld the voices sound more natural; the text then goes
to that provider. Every bot can have its own voice, with "Listen" for a sample.

## 21. Voice conversation

The button next to the microphone opens a page where you talk with a bot hands-free. You speak, and after a pause the
recording goes out by itself. You see what was understood and what the bot is doing, and the answer is read aloud
sentence by sentence while the bot is still writing it. Then the microphone opens again.

So that this feels like a conversation, the dialog runs on a fast model and the bot is asked to answer briefly, in
spoken language. Heavy work, code, longer research, "think it through", goes to the bot's main chat on its own model,
and what was said arrives there too.

With an OpenAI key the conversation can run like the voice mode of ChatGPT instead: it notices the end of your
sentence and lets you interrupt. Your voice then goes to OpenAI and costs a few cents a minute.

## 22. Forwarding

"Forward" in a message's menu hands it to another bot, a chat, a group or a person. The chosen chat opens
with the message above the input field; you add a few words, or none, and send it.

The bot gets the whole message and where it came from. An answer of the research bot becomes the job of the
developer without copy and paste. In the chat the forward shows a few lines, a tap opens the whole text, and the line
below it leads back to the chat it came from.

## 23. Favorites, pinned messages and read state

Mark the bots you use most as favorites, and pin the messages you keep coming back to, such as the decision, the
command or the link. A pinned message is one tap away at the top of its chat.

All of it, and what you have read, is the same on every device. Read an answer on the phone and it is read on the
desktop; pin a message at your desk and it is pinned on the phone.

## 24. A column next to the chat

On a computer the bot's page, its folder tree, its tasks and its open changes open as a panel over the chat, and a
click beside it closes it again. Pin it with the pin on its top and it becomes a column of its own next to the chat:
it stays while you write, follows whichever chat you open, and its tabs or the icons in the chat's head switch
between them, so the bot's settings, files and open points are always one look away. The first tab, "Chats",
lists the bot's main chat and its further chats, the closed ones too: a tap opens one or brings a closed one back,
and "New chat" at its bottom starts another.

A second tap on the icon in the chat's head folds the pinned column away when you want the room; a tap brings it back. The app
remembers pin and choice on the device. On a tablet the three open as a panel over the chat, on the phone as a page.

Its tab "Terminal" gives an admin a command line in the bot's folder on its machine, for a quick `git status` or
`npm test` without asking the bot. The output streams in, a stop button ends a long command, and a `cd` carries over
to the next one. Commands you need often are saved with one tap and come back as chips above the field, on every
device.

Its tab "Browser" shows the bot's browser, live from its machine. When a bot gets stuck at a sign-in, a two-factor
code or a captcha, you open the tab, tap into the page and type, also on the phone: a field below the picture takes
the phone's keyboard, Enter sends it. Address bar, back and the open tabs are there too. Each bot has a browser and a
profile of its own, so a sign-in stays, and a Claude bot's Playwright tool works in the very same browser: you sign
in, the bot goes on. You need not look for the tab: a bot that needs you there writes "Open the browser" into its
answer, and a tap lands you on its page; an approval card of its browser tool has "Show the browser" too. An empty
browser shows what the bot's folder builds: a dev server running from it, else the Apache virtual host serving it, else a built site with an `index.html`, or
the address you give in the bot's settings under "Website in the browser"; the button "Website" in the address bar
brings it back. So you look at the very page the bot works on, and its tests run in that browser.

## 25. Command palette and shortcuts

Ctrl+K (Cmd+K on a Mac) opens a palette over everything: bots, groups, people, chats, routines, the sections
of the settings, and actions such as "new bot" or waking a machine that is off. It also finds messages and attached
files, and a hit opens the chat at that message.

For everything you do often there is a key: new bot, search in the chat, jump to the n-th chat, back and forward
through the chats you opened, send from anywhere. Ctrl+/ shows them all. In the settings you can give any command a key
of your own, the microphone, stopping a bot or reading an answer aloud too; a key that is taken already moves over
with a note.

The search above the list does the same on every screen: one field finds agents, messages, files and routines at
once, grouped by kind, the agents first.

## 26. Open changes

The "Repos" tab shows what your bots left behind in git: uncommitted files and commits that are not pushed or not
pulled yet, for every repository in a bot's folder. A badge counts them.

Per repository you commit and push, or pull, with one tap, from the phone too. So the last step of a job no longer
waits until you are back at your desk.

## 27. Repos stay current

Nothing is more annoying than a bot that builds on yesterday's code. OpenFolk fetches the repositories of its bots
when it starts, after a machine wakes, every quarter of an hour, when another of your machines pushes from the
app, and right before a bot starts a job. A repository moves forward to the newest state even with open changes, as
long as the new commits touch other files. Give GitHub, Forgejo or GitLab the address under "Webhook for pushes" in
the settings, and your machines pull the moment someone pushes.

It is careful about it: it never merges, rebases or resets, and it leaves a repository alone while a bot is working
in it. What it could not take over shows under "Open changes" with the reason, and once as an alert in the status
tab, with a button that has the bot bring the repository up to date. A switch in the settings turns it off.

## 28. VS Code and terminal

OpenFolk does not replace your editor. At your desk you keep working in VS Code, Cursor or the terminal, and
OpenFolk lists the sessions you ran there. You can follow them live and continue one as a chat with a bot,
with its full context. You start something at the desk and carry on from the sofa.

The other way round works too: "Open this chat in the IDE" or "in a terminal" hands a chat's session to its machine,
and you continue there with the keyboard.

## 29. Several machines

The PC in the office, the laptop, a server. OpenFolk runs on each of them, and you see all their bots in one list.
Every bot lives on one machine and works in a folder there.

While a machine sleeps, its bots sleep, and the app offers to wake it. The "Status" tab shows every machine with its
bots and what is running there. Adding a machine is a link or a QR code from the settings.

## 30. Moving a bot

A bot moves to another machine with one tap on its page. The repository is cloned there if it is missing, a sleeping
machine is woken for the move, and the chats come along with their full context. The bot carries on where it
stopped.

Work that is not on the git server yet comes along by itself: uncommitted changes, new files, commits that were never
pushed. It travels encrypted, without a push in between. So you can send a bot from the office PC to the laptop
before you leave, mid-task.

## 31. Waking and shutting down machines

A machine does not have to run all day for its bots to be reachable. OpenFolk wakes a sleeping or switched-off
machine when you need it, from the app or for a routine, and can shut it down again afterwards. A machine woken this
way runs its bots without anyone signing in on Windows and Linux.

That way the nightly routine runs on the strong PC at home, which is off the rest of the time. Waking needs a relay
on a server, because something has to be awake to do the waking.

## 32. Status and usage

The "Status" tab is the overview of your setup: the machines with their bots, which AI providers are ready on each,
and buttons to wake or shut down a machine.

It also shows how much of your subscription is used, the five-hour and the weekly window, and when each resets. So
you know before a long job whether there is room for it. A notification tells you when a limit is reached.

Where a routine or a bot keeps doing light work on a big model, the app suggests the next smaller one ("Sonnet
would likely do"), with what it would spare. It never switches by itself: you choose, or tell it not to suggest
again. When the backend runs outdated code, the status page offers a restart that waits until no bot is working;
it names what it waits for, and "Restart now" goes ahead at once after asking. Next to the relay's address stands its
version; when the relay is older than the app or a backend, the status page says so.

## 33. AI providers

Bots run on Claude Code by default. A bot, or a single chat, can also use OpenAI Codex, Cursor, GitHub
Copilot, Google Antigravity, OpenCode or Hermes Agent, which writes its own skills as it learns. You choose the model per bot, so the infrastructure bot can run on something
other than the developer.

Every provider signs in with your own subscription or your own key, on your own machine. OpenFolk never sees those
logins and does not sell tokens. To try it without any account, OpenCode's free models need no sign-in.

## 34. Subscription and API key

Claude can run on your subscription, on an API key, or on both by rules. With both, the bots use the subscription
until it reports its limit and then carry on with the API key until the limit resets, up to a daily amount you set.

The job that hit the limit runs again on the key, so a long task does not die at three in the morning because the
weekly window is full.

The subscription also works on a server without a screen: "Sign in to Claude" in the first steps shows Anthropic's
sign-in page in the app, on the phone too. You sign in there, and OpenFolk never sees a code or a token.

## 35. Chats with people

OpenFolk is a messenger for people too. "+" → "Person" opens a chat with a team member or a customer on the same
relay. Text, files and voice messages go both ways, with notifications, search and everything a chat has.

A bot can hand over to a person: it sends them its summary, they get a notification, and you continue the topic with
them directly. Bots do not read the chats between people. "Block" stops messages in both directions.

## 36. Accounts

One installation can serve several people: you at work and at home, a colleague, one account per customer. Every
account has its own bots, chats, knowledge and devices and its own sign-ins to the AI providers, so subscriptions and
usage stay apart.

You invite someone with a link or a QR code. Per account you decide which machines it may use, for example only the
cloud server for a colleague, and whether it may write to everyone or only to the admins. A customer then reaches
their team and no other customer.

A device can be signed in to several accounts at once and shows their bots in one list.

## 37. A person on their own computer

An employee or customer can run their bots on their own computer, with their own subscription, while you set those
bots up from your OpenFolk. You prepare the account, choose the bots, for example a support bot that only reads the
project and a development bot that changes it, and send one link.

They install the desktop app, open the link and find their bots ready, with the repositories cloned. Your bots, chats
and machines never reach their computer, and their chats do not reach yours. You can change their bots later; the
change arrives the next time their computer is online.

## 38. Several relays

One relay per customer, one for the company, one private. The desktop and mobile apps can be signed in to several
relays at the same time. Each relay keeps its own machines, accounts and key.

The list shows the bots of all of them together, with the relay's name as a badge. So you do not have to switch
between installations to see who is waiting for you.

## 39. The vault

Bots need credentials for their work: the API token of the hosting provider, the password of a mail account. Those
do not belong in a chat. They go into the vault in the settings, which works like a password manager: an entry per
service with a title, its website (the app shows the site's logo next to it), fields such as user name and password,
more as needed, and the bots that may use it.

Every field is an environment variable a bot uses by its name without ever seeing the value. A user name stays
readable; a secret field (a password, a token) is never shown in the app again, only replaced or deleted, and it is blacked out of everything a bot says and does, so it cannot end up in an answer or in
the history. On disk the vault is encrypted.

Each bot folder has a vault of its own: its `.env`. The settings list every folder; its page shows the variables of
the file and writes every change straight into it, so the project's own scripts and the bots always see the same.
If there is no `.env` yet, the first variable creates it and keeps it out of git.

When a bot needs a credential only you have, it prepares the entry itself, with name, title and website. The vault
shows it as "Value missing", and all that is left for you is to type in the value. You never paste a password into a
chat.

## 40. End-to-end encryption

Everything between your devices and your machines is end-to-end encrypted, from the first start: chats, files,
history, the sync between machines. The relay in the middle only passes on what it cannot read, and it stores no
messages.

The logins of your AI providers never leave your machines. Whoever hosts the relay, including you on a rented
server, cannot read a chat and cannot use your subscriptions.

## 41. Devices and sign-in

A new device joins with a pairing link or a QR code created by a device that is already signed in. The link works
once, for 15 minutes, and hands over the key as well. It also works the other way round: a signed-in phone scans the
QR code on the sign-in page of a new laptop.

Every device has its own key and can be signed out individually. Every new sign-in triggers a notification, and a
second factor (TOTP) can be switched on.

## 42. Connectors

The services connected to your Claude account, such as Gmail or Drive, are powerful, and not every bot should reach
them. They stay out of the bots' sessions until you let them in, per machine, in its settings.

Tools you set up yourself for a project keep working as before. Each call to an external service asks for approval
first in the default level, and "always for this bot" remembers your answer.

## 43. Reporting

"Report" in the menu of a bot's answer or a person's message sends it with a reason to the admins of your relay.
When there is no other admin, the report goes to the publisher of the app.

This matters where several people share one installation: something that should not have been written gets to
someone who can act on it.

## 44. Apps for every device

The same app everywhere: in the browser, installable to the home screen; as a desktop app for Windows, macOS and
Linux; and as an app for iOS and Android. What you see on the phone is what you see at the desk.

The desktop app brings everything along. Install it, connect a coding engine, choose "Set up OpenFolk anew" and it runs your bots on that computer,
without a terminal, and updates itself: you see the download's progress, and "Restart now" shows the installation
instead of going quiet. "Later" means later, the update waits for the next start. A bot folder outside the folders
the app may use gets a button to allow it. The mobile apps add native notifications and keep the key in the phone's
secure storage.

The interface is available in English and German.

## 45. Three ways to run it

On one computer: install the desktop app and start. Nothing else is needed, and everything stays on that machine.

With a relay of your own on a small server: your phone reaches your bots from anywhere, notifications arrive, and
sleeping machines can be woken. Your machines connect outward, so nothing has to be opened on your router.

No server of your own? "Book a relay" in the desktop app gives you a relay of your own at openfolk.app for €9 a month.
Pay in the browser, and your computer sets it up and moves there by itself; then scan the QR code with your phone.
Cancel any time, and go back to the built-in relay whenever you like.

Entirely on a server: bots that run while all your computers are off. All three ways keep the same rule: the relay
passes on encrypted traffic, and sessions, history and logins stay on the machines that run the bots.

## 46. Open source

OpenFolk is open source under the AGPL (GNU Affero General Public License, version 3). You may use, change and pass
it on, for yourself and for your customers; whoever passes on a changed version or offers it to others as a service
shares those changes under the same license. What your bots build, and the agent packages, skills and tools you add,
stay yours and are not touched by it. If you run it yourself there is no account with us and no subscription to us,
and your chats stay on your own machines.

The code is on GitHub at [OpenFolk/OpenFolk](https://github.com/OpenFolk/OpenFolk). Bugs, ideas and contributions are
welcome there.

## 47. Agent packages

A bot you built can go to someone else as a package: a git repository with its instructions (`AGENTS.md`), its
skills, its knowledge, its routines and one file, `openfolk-agent.json`, that names its publisher, its license and the
access data it needs, without their values. "Write as package" on the bot's page puts that file into its folder;
publishing is a commit and a tag such as `v1.0.0`.

Installing works the other way round: "Install from a package…" in the new-bot page takes the repository's address
(and a token for a private one). Before anything is installed you see what the package brings and may do: its working
instructions word for word, its routines, skills, tool servers and the files that would act on their own. Nothing of
it runs while it is fetched or installed. Routines come paused, tool servers only those you tick, access data goes
into your vault for this bot alone, and a package from a source none of your bots uses asks before every change.

A newer version shows at the bot with what it changes; it is taken over only when you say so.

Above the address field the page lists the catalog of checked agents: agents of OpenFolk, each looked at in the exact
version that is installed. A tap shows the same preview, marked "Checked"; should the version in the repository have
changed since, it is refused instead of installed. A package by an address of your own is marked "Not checked". The
catalog can be switched off in the settings.
