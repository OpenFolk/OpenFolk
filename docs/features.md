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

What waits for you is marked with an hourglass: an approval or a question of a bot. A person's message is only
marked as unread. A chip with the hourglass at the top of the list counts these chats, on the phone too, and a tap opens
the oldest of them. A bot that gave another bot a job and waits for its answer says "waiting for" and the name in a
quiet line. The favorites at the top show each bot's field of work below its name.

A bot keeps working when you close the app. When it is done or needs a decision, you get a notification on your phone.

## 2. Creating a bot

A new bot takes a minute. "+" opens a short page that asks for a role, a name and a folder or the address of a git
repository, nothing more. Ready-made templates stand under the role: CEO, Development, Cloud & Hosting, Sales,
Support, Bookkeeping, Mail, Social Media, Website & Landing Pages, Apps, Research, Product Scout and Community. A tap
takes the role along with fitting working instructions, which ask you before anything goes out. A new bot gets the
approval level you set for new bots in Setup, also when another bot or a mission creates it. In the desktop app,
"Choose …" for a folder on that computer opens the system's own folder dialog.

OpenFolk suggests first names that go with the role, and you can ask for more. If you enter a repository address
instead of a folder, the machine clones it for the bot. A bot without a project of its own, for research or
brainstorming, leaves both fields empty and gets a folder named after it.

After "Create" the bot's chat opens and the bot does the rest itself: it looks at its folder, asks you a few questions
with options to tap, writes its own field of work and working instructions and offers a profile picture at the end.

## 3. Bot profile

Every bot has a page of its own with everything that makes it this bot: picture, field of work, role, tone, model,
approval level, the section of the list it sits in, the bots it may give jobs to, and the voice that reads its answers
aloud.

For the picture you upload one, choose the logo's agent in an outfit and color, or, with an OpenAI or Gemini key in
Setup, let the image model make a photo ("Create with AI"). "Suggest" proposes a name or a role from what the bot's
folder says about the project. A bot can also set or make its own picture when you ask it to in the chat. Without an
image model's key, "Create with AI" points you to Setup › Vault › Tools.

Each bot has an accent color, taken from its picture: a thin line in that color marks its answers and its approval
cards, so you see at a glance who is talking. It can be switched off per device under Setup › Appearance.

The page is the same from whichever of the bot's chats you open it, and a search at its top finds blocks, fields,
facts and routines as you type. It also lists the bot's skills, commands and connectors, its routines and its
knowledge; long lists show the first three and "Show N more", the knowledge per group. Routines, skills, rules and
facts are cards of the same kind: the name and a line below it; a tap opens the card's page with its details, its
actions and "Delete", whose tooltip says what deleting means. The first answer of a new chat says how much context the
session loaded, which share of the window that is, and lists what went in.

"Duplicate bot" makes a copy under a new name with the same profile, model, folder and picture. Its routines come
along paused; history, knowledge and further chats stay with the original.

A bot without a picture of its own looks like the logo: a plain, flat person in the bot's color, with the hat and clothes
of its role.

What you change saves by itself, here and everywhere in the app: the field shows a green frame and a check once the
machine has confirmed it, or red and "Not saved" if it did not get through.

## 4. Approvals in the chat

An agent that may do anything is a risk, and an agent that asks about everything is useless. OpenFolk lets you choose
per bot. In the default level the bot asks before the things that can hurt: deleting, pushing, deploying, SSH,
restarting services, writing outside its folder, installing packages, running code from the internet, and every call
to an external service.

The request appears as a card in the chat, on your phone too. You allow it once, allow it for the rest of the session,
or deny it with a reason the bot reads and works with. A note you add while allowing it reaches the bot right after the
step. A request nobody answers is denied after 30 minutes, and the
card stays in the chat, marked as expired. If you write a new message instead of answering, the open cards close,
nothing that was asked happens, and your message is the bot's next instruction.

A question with answers to pick stays open until you answer or cancel it, whatever happens in between: a new message, a
stop, a restart. If a routine asks one, its run moves into a chat of its own, so every open decision has its place.

A line on the card says what kind of risk it is: "Cannot be undone" (deleting, resetting, a force push, dropping
tables), "Leaves this computer" (push, publish, deploy, SSH, a tool of an outside service) or "Changes sign-in or
security" (rights, scheduled tasks, secret files). Even an expired card of an outside service's tool still offers
"Next time allow always", for that tool or its whole service.

Some changes always come as a proposal, whatever the bot's approval level. A bot that wants to replace working
instructions it already has shows the new text first, with "Apply" and "Not now". A bot can also enter into Setup what
it set up itself, say a relay or a key; harmless values are saved at once, while approval levels, sign-ins, engines,
folders, keys and the relay first show a card with "Apply" and "Not now". Keys come from the vault or a file, never as
text in the chat.

For bots on Claude, "Plan" at the top of the model switch puts a chat in plan mode: the bot only reads and plans, the
model chip says "Plan", and the plan comes as a card "Carry out this plan?". Confirming it ends plan mode and the bot
sets to work; rejecting it with a reason keeps it planning.

Two more levels cover the edges: one asks before every single change, the other never asks. Just reading asks at none. Whatever the level, a bot
never gets to read your secret files or keys.

## 5. Questions

Sometimes a bot does not need permission but a decision: which of three approaches, which name, which of the open
points first. It asks with a card in the chat that shows the options as buttons.

One tap answers. If none of the options fit, the card has a free text field, and the microphone next to it lets
you speak the answer instead of typing it on the phone. The question arrives as a notification
like an approval, so a bot never sits idle for hours because of a decision that takes you five seconds. In a browser the
notification of a single question carries its options as buttons: a tap opens OpenFolk and answers at once.

The same card stands for everything a bot wants from you: a choice, a text to release or change before it goes out, or
something only you can do, such as entering a token. It looks and works the same in the chat, on top of the tab "Tasks"
and on the board, and what you picked in one place is picked in the others.

Every card has one main button at most: "Answer", or "Done" for something you do yourself. **More info** under the question
unfolds the background: why the bot asks, what follows from each option, what it would look like. Everything else is behind
**More** beside the main button, each with a sentence on what it does:

- **Ask back** sends your question to the bot. It explains in the chat, and the card stays open.
- **Later** puts the question off with one tap, without a reminder. In the
  chat it shrinks to a line, on "Tasks" it waits under "Put off", and the bot goes on with whatever does not depend on it.
- **Pass on** asks the lead of your bots or a person for advice. You see the whole text before it goes. The advice comes
  back on the card, with a reason; the decision stays yours.
- **Always decide like this** makes your answer a rule for the bot. It stands with the bot's knowledge, where you can read
  and delete it.
- **To its place in the chat** and **In a new chat**, on "Tasks": to where the bot asked, or to a new chat with nothing but
  this card.
- **Drop** closes the card without an answer. If the bot still waits for it, the entry says that it stops the job.

A bot marks what it recommends. "Take the recommendations" fills those in on a card with several questions; nothing goes
out before you tap "Answer", and a text to release is never among them. "Go through" on "Tasks" brings up one open question
after the other, the bots that wait first.

## 6. Notifications

Your phone tells you when a bot is done, when a routine has run, when a bot needs an approval or has a question, when
a machine has woken up, when a usage limit is reached, and when a person writes to you. Every kind can be set to off,
quiet or on, for all your devices at once, sorted by who reports: people, bots, machines and plan. Single chats can be
muted; a list shows the muted ones and lets them notify again.

While you are working at a computer, the phone stays quiet: answers and routine results do not buzz in your pocket
when you are looking at them anyway. Approvals and questions only come through after three minutes, if nobody has
opened the chat or answered by then. One switch on the phone turns this off if you want every notification there.

You decide how much a notification of the mobile apps shows: the name of the bot, or nothing but "OpenFolk".

Whatever waits for your decision stands on top of the tab "Tasks": the open questions as cards, and in the block
"Approvals" the approvals of your
missions and of bots waiting in their chats, each with "Allow" and "Deny" right there, and repos a machine could not
simply bring up to date. A tap leads to the mission or the chat. A mission's approvals also stand in its chat, as cards from
its supervisor. The badge on "Tasks" counts them with your open tasks;
"Setup" carries no badge.

All tasks live in one place: the tasks.md in the bot's folder. What a bot needs from you, such as a token or a review,
is a task there too, marked "@you" ("@du" in German). You answer it on its card or just tick it, and the bot goes on.
A bot with many things to decide puts them on one card: each a text you release, change or drop, or a choice between
options. You decide them one by one, stop halfway and finish on another device, then send them all at once. A text you
did not decide on is not released, even if you tick the whole card off. What is settled meanwhile the bot takes off the
card again; your other decisions stay.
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
Goals stand above the board: each with its target and actual value for the year and the quarter, a bar and the day the
values are from. They come from a goals.md in a bot's folder, which your bots keep up to date. Assign a card to a goal and
tap the goal to see only its cards; "Without a goal" shows open work that pays into none.
The view "Matrix" sorts the open cards by the Eisenhower quadrants, important and urgent. Drag a card into one or choose it in
the card; what has no quadrant yet stands apart.
A card can be assigned to a person, yourself, a colleague or a customer you added as an account: their avatar shows
on it, and the filter shows one person's cards across all bots. What waits in Review is yours unless it says otherwise.
Not sure yet? "Evaluate" opens the task's chat, where the bot explains what it means, how it would go about it and what
it costs, without changing anything; ask it whatever you like there. "Implement" then starts the work in that chat.
Dragging a card hands the task over, ticks it off or puts it back. On the phone the columns are tabs, and the one
where something waits for you comes first. The same tasks also show as a plain list. What waits for you stands in Review.

When a task gets done while you look, its card lights up for a moment, and an emptied Review tells you so. When a
mission ends successfully, a panel at the top shows its result. Setup › App switches this off.

Every bot has a CV on its page that grows with finished work: its level from "New to the team" to "Veteran", what it
got done and its milestones. From the second level on its picture wears a frame everywhere: bronze, silver, gold.
A calendar shows on which days of the last nine weeks it got something done.
"Recap" in the team map turns a week, a month or a year into a picture you can share; no
task appears on it.

## 7. Messages while a bot works

You do not have to wait until a bot has finished to tell it something. A message you send while it works, typed or
spoken, goes into the running job: the bot reads it at its next step and takes it into its plan, the way it works in
the terminal. The chat tells you that this happened.

If the message is meant for later, "Afterwards" next to the input field queues it behind the running job. This works
for bots on Claude; the other AI providers queue every message until the job is done.

When a bot on Claude has answered you, the empty input field often shows a greyed guess at your next message, as in
Claude Code in VS Code. Tab on a keyboard or the arrow in the field puts it into the field, where you can change it
before sending; typing something else makes it disappear.

A job cut off by a restart of OpenFolk goes on by itself afterwards. The bot first checks which of its last steps took
effect, and a line in the chat says that it was interrupted.

## 8. Activity

A bot's chat shows what the bot is doing, not just what it says. Every step, a file it reads, a command it runs, a
search, appears as a row you can open to see the result and how long it took. The list shows in one line what each
bot is working on right now.

Long tasks a bot starts in the background, a test run, a build, a helper agent, show in the status line above the
input field. While only those are running, "Stop" ends them on the bot's machine after asking you. What they did so
far stays. A task shortened to "Still running: …" shows its whole description when you hover over it, or with a tap
on the status line.

A helper agent of a Claude bot says about every 30 seconds in one line what it is doing ("Comparing the README with the
code"): in its row while the bot waits for it, in the status line while it runs in the background.

"Rewind files to before this" in the menu of one of your messages in a Claude bot's chat puts the files the bot changed
since back the way they were, after showing which files and how many lines. It covers what the bot wrote with its edit
tools, not changes made by shell commands; the chat itself stays.

When Claude or Codex plans a longer job in steps, its checklist stands below the running answer: open steps, the one it works on,
and the finished ones ticked off. A tap folds it, and the finished answer keeps it folded. The other engines show no
checklist yet.

## 9. Further chats and drafts

One bot, several topics. Besides its main chat a bot can have further chats, each a fresh session in the same
folder: one for the refactoring, one for the bug of the day, one for brainstorming. They appear as tabs right below
the bot's name. A tap switches, "+" starts a new one, and a dot marks a tab that is working, waiting for you or has
something unread. A tap on the bot in the list opens its main chat while something goes on there; when the main
chat is quiet, it opens the further chat that just finished and is still unread, else the one working. The tab's menu (right click or long press) marks it read or unread, closes or deletes the chat, and a
double click renames it. Drag the tabs into the order you like; the order is kept with the bot and is the same on
every device. The tab "Chats" in the column next to the chat shows all chats of the bot at a glance, the closed ones
too: a tap opens one, a closed one comes back with it, "New chat" at its bottom starts a new one.

On a wide screen two chats fit side by side, as in VS Code: "Split right" in a tab's menu puts that chat into a second
pane next to the first, each with its own row of tabs. "Move to the other side" and "Close the split" sit in the same
menu. A narrower window shows the active pane, a phone has no split, and the split comes back after a reload.

Text you typed and did not send stays with its chat. Look into another chat and come back, and the text is there
again, also after a reload. The list shows "Draft: …" for such a chat, so you do not forget the half-written
message.

Closing a chat that still works or waits for your answer asks first. Chats that have been quiet for two weeks say so in the
list of the bot's chats, "Longest inactive" puts them first, and one button closes them all after asking; flagged,
unread and working ones stay. In Setup › Bots › More they can also close by themselves after 7, 14 or 30 days; that is off
until you choose it.

## 10. Group chats

Several bots in one chat ("New group chat"), like a WhatsApp group: tick the participants, sorted by section (one tick takes a whole section), give the group chat a name and a picture, uploaded or made by the image model ("Create with AI"). You address one bot with @ and its name, or everyone with @all, and each
answers from its own folder with its own knowledge: the developer about the code, the infrastructure bot about the
server.

Bots can hand over to each other in the group chat with @, up to four times per message. A question about a failing
deploy goes from the developer to the infrastructure bot and back without you passing messages between two chats.

## 11. Sections

With ten or twenty bots the list needs order. "+" → "New section" adds a section to the list, a heading of your own
(not a folder on the disk; that is the bot's working folder); bots and group chats go in from their menu or by dragging
them onto the section's heading. A tap on the heading folds the section, and sections can be renamed, moved and
deleted. A section's name is shown as you typed it. A folded section shows next to its count, as one dot, what goes on
inside: a chat waiting for you, a bot working or something unread. "No section" folds like the others, and so do
"Running now", "Done, unread" and "Flagged"; the button in the list's head folds or unfolds everything at once. "New bot
here" in a heading's menu creates a bot that lands right in that section.

Chats with people sort themselves: as long as you put one nowhere else, it stands under "People", in your own section of
that name if you have one. Without any sections the list stays one list.

Bots that are working or have an unread answer move to the top of the list, whatever section they are in. For a
section where that is not wanted, "Keep its bots in the section" leaves them where they are.

Two arrows in an open chat's head lead to the next and the previous chat of the list, without going back to it. They
follow the list as it is set; with the filter "Unread" or "Flagged" on they lead only through those chats.

You can also just ask a bot to tidy up: it sorts bots and group chats into sections, creates new ones and says in its
chat what it moved. Sections are the same on all your devices.

The tab "Agents" at the bottom, under "Team", draws the same bots as an organisation chart: you on top, below you the bot that leads all
bots (Setup › Bots) and, side by side with it, every running mission with its own lead and team; the sections hang
under the lead of all bots, each with its lead above its bots ("Lead …" in the section's menu, or a tap on its name in
the map). A ring around a picture shows who is working or waiting for an approval. A tap opens the chat, a long press
the bot's menu, where "Move to …" puts it into another section (with a mouse, drag it onto the section); zoom with two
fingers, ctrl + wheel or the buttons. A mission's box is marked as such; a tap on its name opens it in Mission Control.

The map is also where the team is built: "New bot" in a section creates a bot right there, "New section" adds a
section, and the dashed place at the top of a section chooses its lead. A long press or right click on a section's box
opens its menu, to rename or delete it; its bots stay. A section can be part of another ("Part of …", "New section
inside"), on as many levels as your company has: a holding, its staff units and subsidiaries, their teams. The bots know their place: each one's
instructions say whom it leads, who leads it and who leads all bots, and change as soon as you change the map.

## 12. Bot to bot

A bot can give another bot a job, on the same machine or on another one. The product bot asks the developer to build
something, the developer asks the infrastructure bot to check the server. A bot can also give a job to one of its own
chats, say from brainstorming to coding.

The asking bot does not block. The result comes back into the chat that gave the job by itself, however long
it takes; the bot carries on with it there, and you get a notification. A bar above the input field shows whom the
chat is waiting for and since when, with "Stop waiting" and "Cancel job"; several jobs share one line that unfolds; the list says "waiting for" and the
other bot's name. Jobs and answers between bots take one colored line each, in both chats; a tap shows the text.

While a bot works on a job, its approvals and questions are in its own chat and under "Tasks". With "Show approvals and
questions from its jobs here" in the giver's settings they appear in the giver's chat as well: a project bot then has
everything its project needs from you in one place. You always decide yourself.

Open jobs survive a restart. A job for a sleeping machine goes out when it wakes. Loops are refused, and in every
bot's settings you decide whom it may give jobs to: everyone, selected bots or nobody.

Is the other bot busy, the job opens a new conversation of it by default. With "Let jobs for a busy bot wait in its
main chat" in Setup, the job waits there instead and runs once the bot is free, with what it already knows.

A bot can also change a bot's settings: its own, or those of a bot it may give jobs to. Name, model, effort, voice and
the like are saved at once; the approval level, tools allowed for good, whom it may give jobs and its folder wait for
"Apply" on a card.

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

The mission's card and page show when the next cycle runs, in your device's time, and the machine's time and zone
beside it where they differ. The schedule is given in words: it runs in the local time of the mission's machine.

## 14. Routines

A routine is a prompt on a schedule: daily, on weekdays, weekly, hourly or at any interval. "Check the open pull
requests every morning at 8", "write the weekly report on Friday".

On the bot's page every routine has a row that says in words when it runs, when the next run is, and a switch to
pause it. Opened, it shows its instruction, "Run now" and the last 20 runs with start, duration, status and, for a
failed run, the reason, and the model, tokens and cost of each run as the engine reported them. "Show in chat"
jumps to the answer.

A routine can run on a model of its own, for example Sonnet or Haiku for a short daily report while the bot itself
works on Opus. Only models of the bot's engine can be chosen, so the routine stays in the bot's session; the bot's next
message runs on its own model again, also in the chat a run leaves behind after a question; "Back to the bot's model after
the run" in the editor switches that off. On an API key this saves money, on a subscription it spares the plan's limits.

Every routine runs each time in an empty session of its own, without the main chat's history, so a daily check does
not carry a long conversation along. Its messages still show in the main chat, or, with "Reports in", in
a chat named after the routine or in an existing chat of the bot. Reply there and the bot goes on from the last run; an
existing chat keeps its memory and gets the last report with your next message.

A run that turns up nothing you need to know ends quietly: the bot says so itself, the chat gets one small line and your
phone stays silent. A routine whose instruction asks for a report every time keeps reporting.

"Report the night's routines together" under Setup › Notifications collects what finishes between two times, 22:00 and
7:00 to begin with. At the end you get one notification, and a panel at the top of the app lists what failed, was missed
and ran; a tap opens the report. Questions and approvals still come at once.

OpenFolk also suggests it, but never switches by itself. When the last five runs of a routine were short and without
errors, the routine shows "Sonnet would likely do" with "Switch to Sonnet" and "Do not suggest again". The same for a
bot whose answers this month were mostly short and without tools (at least 20 turns, four in five of them): in the
usage in Setup and on its page. The suggestion is always one step smaller (Fable or Opus to Sonnet, Sonnet to
Haiku, Codex to its "mini"); the other engines get none, their model lists say nothing about size.

You can also ask the bot in the chat: it creates and changes its own routines, never another bot's. A routine can wake
its machine for the run and shut it down afterwards.

The routines of a folder's bots also stand in a file, `routines.md` in that folder: name, bot, schedule, trigger,
model, check and instruction, readable and editable like any text and kept in sync both ways. A routine or a check that
is new in the file only runs once you approve it: a card in the bot's chat, with a push, shows its schedule, command and
instruction in full and stays until you answer. The routine's page has the same button.

Not every routine needs AI. A check is a command that runs before the run, without a model: if it finds nothing to
do, the run is skipped and costs nothing. It gets the same credentials as the bot's runs, from the vault and its
folder's .env, or only those you choose for it; a value it prints is blacked out. With "Run only the command, no bot" the command is the whole routine: a
backup, a sync, a report a script makes, fast, cheap and the same every time. Only when it fails does the bot take
over, with the job and what the command printed, to find out why; without a job the chat just says that it failed.

If the machine was off when a routine was due, its last runs say "missed". Switch on "Make up for a missed run" and it
runs once when the machine is back, the same day. Leave it off for what belongs to its hour, such as shutting the machine
down. "Try again after an error" gives a failed run a second try after five minutes.

A routine can also start when the Claude or Codex subscription reaches its limit, or when the limit resets, say to
go on with work the limit stopped.

A routine can also start from outside, when something happens: a new issue on GitHub, a push to Forgejo, a form in
n8n. Switch on "webhook" in its editor and it gets an address to copy; whatever sends a POST there starts the
routine, with its schedule or instead of one. By default the bot only learns that the address was called and looks
up the details itself, so nothing of the event passes the relay. With "pass the content on" it gets the event itself,
for example which issue was opened; GitHub, Forgejo, Gitea and GitLab can sign their calls with the routine's key, and
"only signed calls" refuses the rest. Ten events in a row start one run, not ten. The bot can set this up itself too:
ask it to "answer new issues" and it creates the routine and, with access to the repository, enters the address at GitHub.
"Put into the vault" takes address and key straight into a vault entry, for the bots you tick there.
A bot can also ask you for it with a card: one tap saves, and it never sees the values.

The way back: under "Send the result to", a routine gets an address, and every finished run goes there as JSON, with
its status and the bot's answer or the command's output. So n8n, Make or a script of your own can use a bot as one
step of a flow: call the webhook, get the answer back. Your computer sends it directly, not through the relay, signed
with the webhook's key; a call can name its own address with `?callback=…` (n8n's "Wait" node gives one), as long as
it is on the same server as the routine's address.

The tab "Routines" under "Agents" shows the routines of all bots in one plan: on a wide screen a timetable of the week with
the bot's picture on every run and the color of its last result, on a phone an agenda of the next seven days. On the team
map a small clock at a bot counts its routines.

## 15. Slash commands

If you use Claude Code in the terminal, you have commands and skills you rely on. They are there in OpenFolk too: "/"
at the start of a message lists the commands for the bot's folder, your own, the project's, those of plugins and a
few built-in ones.

They run exactly as in the terminal, also in group chats and inside routines. So a routine can start a command you
already wrote instead of repeating a long prompt.

The bot's page lists its skills and commands as cards, with where each comes from: the bot's folder, a folder
above it, your own skills of the engine or a plugin. A card's page runs one in a new chat with the bot or deletes it
after asking (not a plugin's; a shared one warns that the other bots lose it too). On a Claude bot each card has a
switch: off takes the skill out of this bot's list without deleting it, a plugin's too, and the other bots keep it.
The card also names what its line weighs in tokens, as Claude counted it at the bot's last new session; Setup ›
Usage shows the skill list as a part of the base load with the biggest skills. On a Claude bot each card has a
switch: off takes the skill out of this bot's list without deleting it, a plugin's too, and the other bots keep it.
The card also names what its line weighs in tokens, as Claude counted it at the bot's last new session; Setup ›
Usage shows the skill list as a part of the base load with the biggest skills. Skills of Codex show
there as well, and its play button asks Codex for the skill in a sentence.

"Add skill" below the list puts in a checked skill with one button, for every bot of the machine on Claude or Codex. The
first one is for PDFs: read them, take text and tables out, merge and split them, fill in forms, create new ones. It
brings a Python environment of its own and leaves yours alone; what a further program would add stands on the card.
OpenFolk checked every file in the version that is installed, and offers a newer one only once that is checked too. A
skill of the same name that you already have, or one you changed, is never overwritten or deleted. The same cards stand
in the catalog under "Install from a package…". For admins.

The "/" list in the chat is for bots on Claude, and for Cursor and the other agents that announce their commands for a running session.

## 16. Files, pictures and videos

Attach, paste or drop files into a chat. Images and PDFs go straight to the model, so a screenshot of the error is
often the fastest bug report. Bots send files back: the finished export, the generated image, the plan.

Pictures show in the chat and open large with a tap, videos and audio files such as MP3 play in the app, and Markdown files such as a plan a bot
wrote open formatted to read, with "Save" for the file.

The folder icon in a bot's header opens its working folder as a tree: folders unfold, a file opens as a tab next to
the bot's chats, and several can stay open. Text is edited right there and saves by itself; Markdown shows formatted first, "Edit" switches to the text. Images
show, other files download. New file, new folder, upload, rename and delete sit in the tools and the row menu. The
tree hides `.git`, `node_modules` and secret files, and a file the bot changed since you opened it is not overwritten
without asking.

A large file shows how far it is: a panel at the top names it, with the share in percent and the megabytes so far,
for downloads, videos and images alike.

Files travel end-to-end encrypted, up to 20 MB each. Secret files and keys are never handed out, whoever asks.

Ask a bot for a picture and it makes one in the chat, square, landscape or portrait, with your own key for Gemini or
OpenAI. "Reload" in the head of an open text file shows it as it is on the machine now.

A **documents folder** per machine (Setup › Machines) gives bots access to papers your own cloud service keeps in sync there.
OpenFolk knows neither the service nor its password. Each bot has a right of its own in its settings: none, which is the
start, read only, or read and write. Deleting there always asks.

## 17. Knowledge

Bots remember. A bot keeps single facts, such as how you want commits written or which server is the staging system,
and has them at hand in every later chat. A fact belongs to one bot, to a folder, to a group chat or to everyone.
What a folder's bots know lies in the folder itself, as plain Markdown files in `knowledge/`, and its `AGENTS.md` points there: Claude, Codex,
Cursor or any other tool reads them, also outside OpenFolk, and git takes them along to your other computers. Name a
folder for the knowledge of all bots in the settings of a machine, say the folder above all your projects, and what
everyone knows lies there as Markdown too; your machines keep syncing it, so no bot loses anything.

The block "Knowledge" on the bot's page, below its routines, shows everything a bot knows in one list, grouped by who
sees it: "Only this bot", "All bots in this folder", a group chat, "All bots". A new fact asks who should see it. The
list is searchable and sorted by when a fact was last changed or last used, or by how often. Facts point to each other with `[[name]]`, as in Obsidian, and
each fact's page shows what it links to, which facts mention it and which bot read it when. So you see what your bots
actually use, and which facts nobody has needed in weeks.

A bot does not carry all of it into every session. Its start lists at most 25 facts per scope: your preferences and
ways of working always, the others by how often and how lately the bots read them, recent changes first. The rest is
one look-up away, so a growing knowledge does not make every message more expensive.

Your own rules, such as what counts as personal data, what never leaves the house and what needs your go-ahead, go
into a file `RULES.md`. OpenFolk reads it from a bot's folder and from every folder above it and gives it to the bot
in full, on every engine: one file at the top of your projects holds for all bots below, a project adds its own. The
bot's page shows which files hold for it, under "Way of working". Without a file, a short set of basic rules holds. "Create rules" on the
bot's page writes a first `RULES.md` from templates (security, privacy, acting outside, AI labelling), into the bot's
folder or, for admins, a folder above it; after that it is your file. A bot changes a `RULES.md` only with your
approval, whatever its approval level.

Besides your own rules, "Recommended rules from OpenFolk" under Setup › Bots › More give every bot proven ways of working:
tick off what is done in other tasks too, check whether something exists before building it, mind other chats working
in the same folder, and estimate effort for work done with AI. Each has its own switch, all are on at first, and your
`RULES.md` and instructions come first.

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

The other way round, a bot can be kept inside its folder: "Only in its own folder" in its settings refuses every read,
search and write outside, also a path a shell command names, whatever its approval level. That suits a bot working in
an Obsidian vault on a computer that holds other private files. A bot can switch it on for itself, but switching it
off asks you. It is best effort, not a sandbox: a program the bot writes itself gets past it, and so does Codex for the
read commands it runs without asking.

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
runs the bot, not by a cloud service. The machine's settings set this up with one button. If another machine of your
account is awake whose speech recognition runs on a graphics card, the bot's machine hands the recording to it, which
is much faster; when it sleeps or fails, the bot's machine transcribes itself. A switch in the machine's settings
keeps the recordings on that machine.

A recording that ends before you send it, because the chat closed, a call came in or the app reloaded, is not lost: it
stays on your device and waits in its chat, where you listen to it, send it or discard it.

If you would rather see the text before it goes out, switch the microphone to dictation for that device: the text
field stays usable while you speak, the checkmark writes the text where the cursor was, and you send it as a normal
message. For better hits on project terms, the transcription gets the bot's name, folder and repository as hints.

Which microphone records is up to you, per device: "Microphone" under Setup › Voice. If it is not plugged in, the system's
default takes over.

In the desktop app on Windows, "Pause music while I speak" in the same place pauses what plays on the computer while you
record and lets it go on afterwards.

While a voice message records, Enter sends it and Escape discards it; with a dictation Enter puts the text into the field. The
screen stays on while you record.

## 20. Reading answers aloud

Every answer can be read aloud, from the message's menu or by itself when you asked with a voice message. That makes
a bot usable while cooking, driving or walking.

You choose where the voice comes from. The bot's machine reads free and offline, with a male and a female voice per
language. With a key from Gemini, ElevenLabs or Inworld the voices sound more natural; the text then goes to
that provider. "Automatic" takes them in that order. Every bot can have its own voice, with "Listen" for a sample.

## 21. Voice conversation

The button next to the microphone opens a page where you talk with a bot hands-free. You speak, and after a pause the
recording goes out by itself. You see what was understood and what the bot is doing, and the answer is read aloud
sentence by sentence while the bot is still writing it. Then the microphone opens again.

So that this feels like a conversation, the dialog runs on a fast model and the bot is asked to answer briefly, in
spoken language. Heavy work, code, longer research, "think it through", goes to the bot's main chat on its own model,
and what was said arrives there too.

If a bot does not understand you, hold the microphone on the phone and open the microphone test: it shows how loud you are
and what was understood of a sentence, without sending anything to a bot.

With an OpenAI key the conversation can run like the voice mode of ChatGPT instead: it notices the end of your
sentence and lets you interrupt. Your voice then goes to OpenAI and costs a few cents a minute. Each bot can have one of
OpenAI's voices for it.

You can also talk to your bots from the voice mode of Claude or ChatGPT. Setup › App › "OpenFolk as an MCP server" makes an
address to add there as a custom connector. The assistant gives the lead of your bots jobs, says what is new and who is
working, and passes on your answers to questions and approvals; "Approvals by voice" switches approvals off per assistant.
It is off until you switch it on, and it needs a relay on a server. Unlike your chats, these calls pass through your relay
unencrypted, and the assistant sees what it reads to you.

## 22. Forwarding

"Forward" in a message's menu hands it to another bot, a chat, a group chat or a person. The chosen chat opens
with the message above the input field; you add a few words, or none, and send it.

The bot gets the whole message and where it came from. An answer of the research bot becomes the job of the
developer without copy and paste. In the chat the forward shows a few lines, a tap opens the whole text, and the line
below it leads back to the chat it came from.

## 23. Favorites, pinned messages and read state

Mark the bots you use most as favorites, and pin the messages you keep coming back to, such as the decision, the
command or the link. A pinned message is one tap away at the top of its chat.

On a computer, marks at the left edge of a chat lead back to your own messages: one short line each, dark for what is
on screen. Pointing at one shows the message and how its answer begins, a click goes there.

"Flag" in the menu of a chat in the list, or of a tab, marks it as in a mail program: a red flag in its row, and the
chat stands in the list's block "Flagged", below the running and unread ones, until you take the flag away. Reading
the chat keeps it. A flagged chat stays visible when its section or its bot's chats are folded.

Single answers get a flag of their own: the flag in an answer's time line marks it open, a second tap marks it done,
a third takes the mark away (also in the message menu). Open answers flag their chat, with their number next to the
flag in the list and in the chat's head; a tap there lists them and jumps to the one you choose. "Remove flag" on the
chat sets them all done. The marks are only for you: the bot never sees them, unlike a thumbs-up, which it takes as
praise. Under Setup › App › Appearance each device can switch the marks off, or let every new answer start as open.

All of it, and what you have read, is the same on every device. Read an answer on the phone and it is read on the
desktop; pin a message at your desk and it is pinned on the phone.

A message of your own goes for good with "Delete message" in its menu, on all devices and machines, in a chat with a person on
their side too. What a bot has read already stays in its session.

A long chat opens with its last messages; the older ones come as you scroll up.

## 24. A column next to the chat

On a computer the bot's page, its folder tree, its tasks and its open changes open as a panel over the chat, and a
click beside it closes it again. Pin it with the pin on its top and it becomes a column of its own next to the chat:
it stays while you write, follows whichever chat you open, and its tabs or the icons in the chat's head switch
between them, so the bot's settings, files and open points are always one look away. The first tab, "Bot", with
the agent figure, opens the bot's page. "Chats" beside it lists the bot's main chat and its further chats, the closed
ones too: a tap opens one, "Take over" brings a closed one back. "Setup", the last one, opens Setup inside the panel,
with its search on top. The panel "Tasks" has a search that filters
the tasks as you type.

A second tap on the icon in the chat's head folds the pinned column away when you want the room; a tap brings it back. The app
remembers pin and choice on the device. On a tablet the three open as a panel over the chat, on the phone as a page.

Its tab "Tools" holds the terminal and the browser, and the dashboard of a bot that has one, with a row below the tabs to switch; it opens on the one used last.
"Terminal" gives an admin a command line in the bot's folder on its machine, for a quick `git status` or
`npm test` without asking the bot. The output streams in, a stop button ends a long command, and a `cd` carries over
to the next one. Commands you need often are saved with one tap and come back as chips above the field, on every
device; each bot keeps its own chips, fitting its folder.

"Browser" shows the bot's browser, live from its machine. When a bot gets stuck at a sign-in, a two-factor
code or a captcha, you open the tab, tap into the page and type, also on the phone: a field below the picture takes
the phone's keyboard, Enter sends it. Address bar, back and the open tabs are there too. The browser
keeps its profile, so a sign-in stays, and a Claude bot's Playwright tool works in the very same browser: you sign
in, the bot goes on. You need not look for the tab: a bot that needs you there writes "Open the browser" into its
answer, and a tap lands you on its page; an approval card of its browser tool has "Show the browser" too. An empty
browser shows what the bot's folder builds: a dev server running from it, else the Apache virtual host serving it, else a built site with an `index.html`, or
the address you give in the bot's settings under "Website in the browser"; the button "Website" in the address bar
brings it back. So you look at the very page the bot works on, and its tests run in that browser. With "Run the
bots' browser without a window" in the machine settings it runs entirely in the background, also on Windows and
macOS: no window pops up on the desktop, you see it only here in the tab. All bots of a machine share one
browser, each in its own tabs, in one window instead of one per bot: every bot sees and drives only its own tabs, the tab in
front changes only when you open a bot's browser, and the bots share the sign-ins; a bot with "Keeps a browser of
its own" stays apart.

"Dashboard" appears as a third part for a bot that has one: a page on the net, such as the cockpit a bot builds for a
customer, right inside the app. It is the real page, not a picture, loaded straight from its server, so it scrolls and
types as usual, also on the phone. You are signed in without a password: the bot's machine signs the address for one
use with a secret from the folder's vault (`AUTH_SSO_SECRET`, the same line the dashboard reads). "Reload" loads it
anew, "Open in the browser" opens it in your device's browser, signed in as well. The address goes into the bot's
settings under "Dashboard" (https only), or the bot sets it itself once its dashboard is online. Admins only.

## 25. Command palette and shortcuts

Ctrl+K (Cmd+K on a Mac) opens a palette over everything: bots, group chats, people, chats, routines, the sections
of Setup, and actions such as "new bot" or waking a machine that is off. It also finds messages and attached
files, and a hit opens the chat at that message.

For everything you do often there is a key: new bot, search in the chat, jump to the n-th chat, back and forward
through the chats you opened, send from anywhere. Ctrl+/ shows them all. In Setup you can give any command a key
of your own, the microphone, stopping a bot or reading an answer aloud too; a key that is taken already moves over
with a note.

The search above the list does the same on every screen: one field finds agents, messages, files and routines at
once, grouped by kind, the agents first.

Setup, behind the gear at the bottom, has a search of its own behind the magnifier: it finds blocks, fields, switches
and machines, also by the words of their hints, names the block of each hit, and a tap scrolls there, unfolds what is
folded and lights the place up for a moment. With a mouse, explanations sit in a small "i" next to headings and fields
and show as a tooltip; phones and tablets keep them as text.

## 26. Open changes

The "Repos" tab shows what your bots left behind in git: uncommitted files and commits that are not pushed or not
pulled yet, for every repository in a bot's folder. A badge counts them.

Per repository you commit and push, or pull, with one tap, from the phone too. So the last step of a job no longer
waits until you are back at your desk.

"Will be pushed" lists the commits that wait for a push, also those your bots made on their own. Tap a commit for its
files and a file for what changed in it. The question before the push names the commits once more.

When several chats work in one folder, the list shows which chat changed which file, and "Commit & push all" leaves out
the repositories a bot is still working in. A Claude bot about to touch a file another chat left open is told so first.
If another machine pushed to the same repository meanwhile, its commits are merged first and the push goes again; only
when both changed the same place does it stop, and tells you the files.

Working on a project with someone else? Switch on "Enable Git branches" in the bot's settings. "Branch of my own" then
starts a git branch from the current main branch, with your open changes along. The list shows how far the main
branch has moved on, catches up with it in one tap and merges the branch back when it is done, pushes it and tidies
the branch away. If both of you changed the same lines, nothing is merged half: the button hands the bot the job, in
its input field for you to send. The bot itself never switches or merges a branch; such a command asks you. When
OpenFolk sees a second person committing to a repository, it suggests a branch of your own, it does not force one.

## 27. Repos stay current

Nothing is more annoying than a bot that builds on yesterday's code. OpenFolk fetches the repositories of its bots
when it starts, after a machine wakes, every quarter of an hour, when another of your machines pushes from the
app, and right before a bot starts a job. A repository moves forward to the newest state even with open changes, as
long as the new commits touch other files. Give GitHub, Forgejo or GitLab the address under "Webhook for pushes" in
Setup, and your machines pull the moment someone pushes.

It is careful about it: it never merges, rebases or resets, and it leaves a repository alone while a bot is working
in it. What it could not take over shows under "Open changes" with the reason, and once as an alert in the status
tab, with a button that has the bot bring the repository up to date. A switch in Setup turns it off.

## 28. VS Code and terminal

OpenFolk does not replace your editor. At your desk you keep working in VS Code, Cursor or the terminal, and
OpenFolk lists the sessions you ran there. You can follow them live and continue one as a chat with a bot,
with its full context. You start something at the desk and carry on from the sofa.

The other way round works too: "Open this chat in the IDE", "in a terminal" or "in Claude Desktop" hands a chat's session to its machine,
and you continue there with the keyboard. For a chat on Claude whose machine has an IDE set up, the menu of the chat's
tab and of its row in the list offer it in one click, named after the IDE, and ask first.

## 29. Several machines

The PC in the office, the laptop, a server. OpenFolk runs on each of them, and you see all their bots in one list.
Every bot lives on one machine and works in a folder there.

While a machine sleeps, its bots sleep, and the app offers to wake it. The "Status" tab shows every machine with its
bots and what is running there. Adding a machine is a link or a QR code from Setup.

## 30. Moving a bot

A bot moves to another machine with one tap on its page. The repository is cloned there if it is missing, a sleeping
machine is woken for the move, and the chats come along with their full context. The bot carries on where it
stopped.

Work that is not on the git server yet comes along by itself: uncommitted changes, new files, commits that were never
pushed. It travels encrypted, without a push in between. So you can send a bot from the office PC to the laptop
before you leave, mid-task.

A single chat can move on its own too. The bot then works on both machines at once: one chat sets up the laptop, the
main chat carries on at the office PC with its routines and tasks. The bot's folder has to be a git repository for that.

## 31. Waking and shutting down machines

A machine does not have to run all day for its bots to be reachable. OpenFolk wakes a sleeping or switched-off
machine when you need it, from the app or for a routine, and can shut it down again afterwards. A machine woken this
way runs its bots without anyone signing in on Windows and Linux.

That way the nightly routine runs on the strong PC at home, which is off the rest of the time. Waking needs a relay
on a server, because something has to be awake to do the waking.

A routine can also shut the machine down in the evening, once the last bot is done.

## 32. Status and usage

The "Status" tab is the overview of your setup: the machines with their bots, which AI providers are ready on each,
and buttons to wake or shut down a machine.

It also shows how much of your subscription is used, the five-hour and the weekly window, and when each resets. So
you know before a long job whether there is room for it. A notification tells you when a limit is reached.

The usage in Setup (admins) shows tokens and cost per bot and month, added up over the machines awake, with a picker
for earlier months. Each bot unfolds into what started its turns (messages in the chat, routines, jobs of other bots,
missions, going on after the limit), its routines and
its largest chats, with the input split into new, read from the cache and written to the cache. Below stand the
month's costliest jobs; a tap opens the answer in its chat. Figures only as the engines report them, never estimated.
The breakdown also shows the bot's base load: what every turn carries before the bot does anything, measured on the
first job of a new chat (Claude and Codex), split into the parts of its system prompt in characters, with the MCP
servers whose tools weigh as well. On a Claude bot the CLAUDE.md files, rules and MEMORY.md come counted, each file
listed as Claude Code loaded it. It shows where a bot gets lighter: a long knowledge index, a big CLAUDE.md.
A bot that works no web pages can do without the browser tools (bot page, "Browser tools"); the usage suggests it
when a bot used none in a month.
A Claude bot lists only its own skills (its folder, the folders above, your user folder, plugins), not the ones Claude
Code brings along or the ones of your claude.ai account; "Load all of Claude's skills" on the bot page brings them back.

Every message carries the chat so far; the engine keeps it in a cache for a while (Claude: an hour on the
subscription, five minutes on an API key), after that it is read in anew at full price. When you open a long Claude
chat after such a pause, a line above the input offers "Compact" and "Clear" before you type. The menu of
the context ring has one-word buttons: "Compact" (Claude), "Handover", "Clear" and "Details" last. "Handover" works
for every engine: the bot writes itself a short note (goal,
state, open points, files), and your next message starts a new session with it instead of the whole chat. The history
stays visible. "Details" explains what the four buttons do and when each fits; with Claude the page also shows what
fills the context, by system prompt, tools, MCP servers, memory files and
messages, and lists the MCP servers with what their tools weigh: switch one off for this chat until it starts afresh,
or reconnect one that failed, without restarting the chat.

The tooltip of the context ring tells how long the cache of a Claude chat still lasts: the minutes left and until
what time.

"Thrifty" next to "Plan" in the model switch puts a chat in thrifty mode, on any engine: the bot reads files
selectively, keeps command output short, reports briefly, suggests a new chat for a new topic, and thinks at a low
level unless you chose one. The model chip says so while it is on.

Every bot can read its own usage with the tool `get_usage` (an admin's bots all bots' usage), figures and names only.
"Set up weekly report" in the usage overview makes a routine for a bot you pick: every Monday at 8:00, in an empty
session on a small model, it names at most five things that stood out in the week, each with a suggestion. In a
quiet week a check without AI skips the run, so it costs nothing. Changing things stays with you.

Where a routine or a bot keeps doing light work on a big model, the app suggests the next smaller one ("Sonnet
would likely do"), with what it would spare. It never switches by itself: you choose, or tell it not to suggest
again. When the backend runs outdated code, the status page offers a restart that waits until no bot is working;
it names what it waits for, and "Restart now" goes ahead at once after asking. Next to the relay's address stands its
version; when the relay is older than the app or a backend, the status page says so.

## 33. AI providers

Bots run on Claude Code by default. A bot, or a single chat, can also use OpenAI Codex, Cursor, GitHub
Copilot, Google Antigravity, OpenCode, Hermes Agent, which writes its own skills as it learns, Qwen Code, Goose, or the models of your Langdock workspace. You choose the model per bot, so the infrastructure bot can run on something
other than the developer.

The default model of Claude and Codex is set in Setup, in the engine's settings under "Coding agents". It is
written into the engine's own settings, so a terminal on the machine starts on it too, and a bot on "default" shows
the model that really runs. Claude's names carry no version, so after an update the newest Opus or Sonnet runs.
Beside it you set the default thinking effort for every chat that chose none; its first entry names the level the
model takes by itself.

In the model switch a chat can also choose how much the model thinks (Claude and Codex). Less thinking is quicker
and spends fewer tokens, more helps with hard problems. The switch marks the level that really runs, from the
engine's settings or the model's own, and a chosen level shows on the model chip; tapping the marked level again
takes the chat's own choice away.

An endpoint of your own brings any OpenAI-compatible API: Ollama on your machine, LiteLLM, DeepSeek, Qwen or OpenRouter.
Enter its address under Setup, AI, a key where it wants one, and its models stand in the model choice.

Langdock brings the models of your Langdock workspace, with a key in the machine's settings under AI providers that is
checked with Langdock before it is stored. Claude models run on Claude Code, the others, such as GPT or Gemini, on
OpenCode, both through Langdock in its EU region.

Every provider signs in with your own subscription or your own key, on your own machine. OpenFolk never sees those
logins and does not sell tokens. To try it without any account, OpenCode's free models need no sign-in.

Local models with Ollama run on OpenCode too: the model on your own machine is then the bot itself, with its tools
and your approvals, and nothing leaves the machine.

Anthropic's Pro plan does not include Fable. There it is grey wherever a model is chosen, with the reason, and bots set to it
run on Opus. After an upgrade it opens by itself.

## 34. Subscription and API key

Claude can run on your subscription, on an API key, or on both by rules. With both, the bots use the subscription
until it reports its limit and then carry on with the API key until the limit resets, up to a daily amount you set.

The job that hit the limit runs again on the key, so a long task does not die at three in the morning because the
weekly window is full.

A chat whose job stopped at the Claude or Codex limit goes on by itself once the limit resets. A
line in the chat says so, with "Do not continue" if you would rather it waited for you.

Got more than one plan of your own, say a personal plan and a Team seat? Add the further Claude or ChatGPT sign-ins
in Setup › AI services under Claude's or Codex's "Change". With the switch on, a job at the limit runs again on your next free sign-in, the chat says
which one runs now, and the bots go back once the limit resets. For ChatGPT you sign in with a code on any device,
and the thread goes on as it was.

The subscription also works on a server without a screen, from a phone or iPad too, without opening any terminal:
tap "Start sign-in" in the first steps, open the link, sign in at Anthropic and paste the code into the line below.
OpenFolk keeps no code or token and ticks the step off by itself. If you prefer the server's own terminal, type
`openfolk-login` there.

In the last week before a machine's Claude sign-in ends, Setup says so with "Sign in again" next to it, and a notification
comes seven, three and one day before.

## 35. Chats with people

OpenFolk is a messenger for people too. "+" → "Person" opens a chat with a team member or a customer on the same
relay. Text, files and voice messages go both ways, with notifications, search and everything a chat has.

A chat with a person has its own panel in the column next to the chat: a short profile, the actions such as blocking,
and for admins the settings of that account. Read receipts show when the other person has opened the chat: the ticks
of your messages turn read.

A bot can hand over to a person: it sends them its summary, they get a notification, and you continue the topic with
them directly. Bots do not read the chats between people. "Block" stops messages in both directions.

A bot can also write to a person of your account itself, a project status for a colleague instead of a mail. It
shows up in your chat with them, marked with the bot's name; you approve the full text on a card first, and the
answer goes to you, not to the bot.

Work across people goes further with a card: your bot sends a colleague or a partner a question with options, and
an option can carry a ready instruction for one of their bots. They read it, choose one of their bots and approve, or
decline. Their bot works under their rules, and you get the result when they release it.

People with an OpenFolk of their own, on another relay, are within reach too. Everyone has an address such as
`name@relay`: enter it under "+" → "Person" or paste a contact link. The first message is a contact request that the
other person accepts, declines or blocks. The chat is encrypted between your computers, no relay reads or keeps it, and a
message waits on your side until a computer over there is on. You decide whether everyone may ask, only your contacts
may write, or nobody.

You need no relay of your own for this. Where OpenFolk runs only on your computer, "Person" offers a free user name such as
`@lisa`. The mailbox `chat.openfolk.app` passes the encrypted messages on; it sees who writes to whom and when, but cannot read
anything and stores no message. Setup › App › "Chats with other relays" has the switch and the recovery code that takes the
name along to a new computer.

"@" in the composer offers people as well as bots. A bot then knows whom you mean and can write to them after your approval.

## 36. Accounts

One installation can serve several people: you at work and at home, a colleague, one account per customer. Every
account has its own bots, chats, knowledge and devices and its own sign-ins to the AI providers, so subscriptions and
usage stay apart.

You invite someone with a link or a QR code. Per account you decide which machines it may use, for example only the
cloud server for a colleague, and whether it may write to everyone or only to the admins. A customer then reaches
their team and no other customer. You also decide whether it may create and manage bots: without that right the person
chats with the bots that are there and cannot create, copy, change or delete any.

A device can be signed in to several accounts at once and shows their bots in one list.

For each machine you choose whether an account may use all allowed folders or only some; its bots then run only there.
Every account has a user name to sign in with, which is also the front part of its address. A bot can prepare a new account
for you; it is created once you tap "Apply".

A bot can also change the name and the picture of the account it works in when you ask it to: a card shows both first, and your
device makes the change.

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
do not belong in a chat. They go into the vault in Setup, which works like a password manager: an entry per
service with a title, its website (the app shows the site's logo next to it), fields such as user name and password,
more as needed, and the bots that may use it.

Every field is an environment variable a bot uses by its name without ever seeing the value. A user name stays
readable; a secret field (a password, a token) is never shown in the app again, only replaced or deleted, and it is blacked out of everything a bot says and does, so it cannot end up in an answer or in
the history. On disk the vault is encrypted.

"History" keeps values overwritten or deleted for 30 days and brings them back with a tap, also when a bot replaced
them. "Key" hands the vault's key to Windows or the Mac's keychain: a copy of the data folder is then of no use on
another computer. Keep the recovery key somewhere else first, for example in your password manager; it opens the vault
again after a reinstall.

Each bot folder has a vault of its own: its `.env`. Setup lists every folder; its page shows the variables of
the file and writes every change straight into it, so the project's own scripts and the bots always see the same.
If there is no `.env` yet, the first variable creates it and keeps it out of git.

With several machines, Setup › Vault › "Sync between machines" keeps the `.env` files of the same projects alike,
encrypted from machine to machine. It is off at first and starts with a preview if you like. A change on one machine
goes to the others by itself; a value changed on two of them waits for you to choose, and what was written over can be
put back for 30 days. Folders, paths and OpenFolk's own secrets stay on their machine. It is no backup.

When a bot needs a credential only you have, it prepares the entry itself, with name, title and website. The vault
shows it as "Value missing", and all that is left for you is to type in the value. You never paste a password into a
chat.

If you already use a password manager, add it under Setup › Vault › Tools: 1Password, Bitwarden
Secrets Manager or KeePassXC. A field of the vault then holds a reference in place of the password (for example
`op://vault/item/field`), and the machine fetches the value only when a bot needs it. The password lives in the
password manager alone, with its backup and history. The page shows the steps, or the lead of your bots sets it up with
you in its chat.

With 1Password, "Take over logins" on its page brings your logins into the vault: as a copy with password and one-time
password, which works without 1Password from then on, or as a reference. No bot may use them at first, you choose who
does. References can be turned into copies later the same way.

When a website asks for a one-time code (2FA), OpenFolk types the current code itself. For that, "Add one-time password
(2FA)" in the entry takes the secret the website shows during the setup, or the entry points to a login in 1Password or
KeePassXC that has it. The bots do not get the secret. Both factors are then in one place: give the bots only the logins
they need.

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
them. They stay out of the bots' sessions until you let them in: a switch for the machine in its settings, then one
for each connector on the bot's page. A bot has none until you switch it on.

The bot's page lists the connectors it has: OpenFolk's own, the browser, those of its folder and of your Claude Code
settings, and those of your Claude account with their switches. The browser tools can be set per bot: those of its
machine, Playwright only, or none.

Tools you set up yourself for a project keep working as before. Each call to an external service asks for approval
first in the default level, and "always for this bot" remembers your answer.

Servers for further tools (MCP) are managed in the app too: Setup › AI › Claude › "Change" lists those of the machine with
their state, adds one by name and address, and signs in to it or out of it. A server from the `.mcp.json` of a bot's
folder is signed in to on the bot's page: "Connectors", tap the server, "Sign in". That works from the phone too.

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

"New window" opens a further complete OpenFolk window, signed in like the first: from the File menu (Ctrl+Alt+N), the
tray, a right click on the app's icon in the taskbar or the Dock, or the menu of the logo top left. That menu also
checks for updates, or offers "Restart and update" once a new version is downloaded.

After an update the desktop app shows what is new, once per version: the highlights as short cards, the full notes
folded below them. A list next to the title shows the notes of an earlier version.

The interface is available in English and German.

"Try what is new" below the notes hands them to the bot that leads the others. It goes through the news with you in its
chat, one at a time, and sets up what you want.

After the sign-in to the AI provider a new installation asks for what the bots need besides: Node.js, voice messages and the
browser automation, each with what it is good for, "Set up" and "Later". If you are new to AI, tell the lead when it first
asks: every bot then says in plain words what it changes and why.

For screen recordings, "Presentation" under Setup › App hides chosen sections, single bots, group chats and people everywhere on
this device. The menu behind the logo switches it on and off.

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
access data it needs, without their values. Ask the bot to write itself as a package and it puts that file into its
folder; publishing is a commit and a tag such as `v1.0.0`. "Offer in the agent marketplace" in the bot's settings
follows with the marketplace.

Installing works the other way round: "Install from a package…" in the new-bot page takes the repository's address
(and a token for a private one). Before anything is installed you see what the package brings and may do: its working
instructions word for word, its routines, skills, tool servers and the files that would act on their own. Nothing of
it runs while it is fetched or installed. Routines come paused, tool servers only those you tick, access data goes
into your vault for this bot alone, and a package from a source none of your bots uses asks before every change.

A newer version shows at the bot with what it changes; it is taken over only when you say so.

Above the address field the page lists the catalog of checked agents: agents of OpenFolk, each looked at in the exact
version that is installed. A tap shows the same preview, marked "Checked"; should the version in the repository have
changed since, it is refused instead of installed. A package by an address of your own is marked "Not checked". The
catalog can be switched off in Setup.

Whoever builds agents gets a workshop under Agents › Marketplace: each agent in the making with its stage and steps, to test
as a copy, approve for exactly the files you saw, or send back with a note.

## 48. Browser extension

The OpenFolk extension for Chrome and Edge puts the whole app into the browser's side panel: every chat, approval and
setting, next to the page you are on. "Send to OpenFolk" in the context menu puts a page, a selection, a link or an
image into the open chat's message box, and "Attach this page" next to the box adds the tab you are on. Sending stays
with you. The extension asks for no access to your websites: it reads a tab only when you click it.

A bot may also work in your own Chrome, where you are signed in everywhere: "May work in my own Chrome" on its page.
OpenFolk on that computer drives the browser, not the extension, once you have turned on remote debugging in Chrome;
the side panel shows whether it is on and opens Chrome's page for it with one button. Messages from the side panel tell
the bot which tab you mean, and while it works the panel says so, with Stop. Payment and banking sites stay closed to
it, and every website outside the bot's list asks first. While the switch is on, any program under your account on
that computer could drive this Chrome too; the bot's page says so.

On a page that belongs to an entry of your vault, the side panel offers "Sign in with the vault": OpenFolk types user
name and password into the form itself, only on that exact website, and the password never passes the extension, the
app or the relay. The view of a bot's browser shows the same button above the sign-in page. Bots sign in the same way with `vault_login`, without ever seeing the password.
