# Voice assistants outside OpenFolk

Claude and ChatGPT can talk to the user's bots from their own voice mode: OpenFolk is an MCP server at
`<relay>/mcp/<token>`, switched on under Setup › App › "OpenFolk as an MCP server" (off by default). The voice conversation of the
app itself (`webapp/js/talk.js`) has nothing to do with it.

## The fourth exception

Those assistants call from their makers' clouds and know no end-to-end encryption, so the call has to come in through
the relay, and the relay sees it and the answer in the clear. The user decided for it on 2026-12-29. What speaks for it:
the maker of the assistant reads the same words anyway, and the alternative, a tunnel per machine, is a setup few people
finish and cannot wake a machine. Unlike a webhook the answer goes back through the relay too, because the assistant
waits for it on the same request. What limits it: only this connector, only while it is on, in memory only. The relay
knows the address as a hash and the machine it belongs to (`RELAY_DATA/assistants.json`).

The answer is served under the relay's own name, while the machine behind it can belong to someone else (a bound one).
So `cleanAnswer` (`relay/src/assistants.ts`) lets out JSON and plain text only, and a redirect only into the relay's app.

## Sign-in

The backend is the OAuth server, not the relay: the relay must not be able to let anybody in. `authorize` leads the
browser into the web app with `?assistant=<id>&machine=<machine>`; the question, the answer and the code travel in
end-to-end encrypted frames, so the user needs nothing but a browser signed in to OpenFolk. The dialog names the host the
sign-in goes back to, because the name is only what the assistant calls itself.

Registration is open to anyone who has the address, as the protocol wants it, so nothing of it is stored: the client id is
the registration itself, signed. Client ID metadata documents are left out on purpose, as this backend would have to
fetch an address a stranger names, from inside the user's network.

Tokens are stored as hashes and synced with the connector. Signing out must win over any newer state of a machine that
has not heard of it, so what was given up stays in `gone` (`mergeConnector`).

## What the tools are like

The lead of all bots gets the user's words, in one conversation of its own that shows everything said this way. What
needs no model (`status`) is answered by the backend: voice modes give up on a tool after about half a minute, so
`ask_lead` waits 20 seconds, then says that the lead is still at it, and `get_updates` brings the answer. The tools run on
the lead's machine, which is why the relay asks that one. It knows only of its own chats whether they work.

`status` keeps two things apart (`model-status.ts`): the model a bot is set to, and the one a session reported itself. The
second lives in memory only, so after a restart of the backend it is unknown until the chat's next answer, and it must
never be filled in from the setting: a fallback after a refusal or a folder's own settings would go unseen.

The picture an assistant shows for the connector is not in anyone's standard yet: the server names its icons in
`serverInfo` (the relay's own, `webapp/icons`), and the relay has a `/favicon.ico`, because Claude takes the favicon
of the domain. A client keeps what it read when the connector was added.

A bot's text comes back as data, and the instructions of the server say so. Vault, settings, files and pairing are not
reachable this way. The words an assistant passes on never run a slash command.

## Decisions by voice

The user wanted approvals and questions answered by voice from the start (2026-12-29), without a stage that only reads.
The danger is a bot's text that talks the assistant into an approval, and voice modes need their tools on "Always allow",
so the maker's own question falls away. What holds against it, all in `assistant-tools.ts`:

- `decide` never passes `always` or `remember` on: it allows one step. It names the item by the card's own id, never by a
  number in a list that shifts between reading out and answering.
- Its answer says what was decided including the command, since the card's summary is often only "Run command", and a line
  with the assistant's name goes into the lead's chat.
- Cards that change settings or accounts, and points with several items to release one by one, are decided only in the app.
- "Approvals by voice" switches approvals off per assistant. Questions and points stay, as they are answers to the bot.
  `approvalsAt` keeps the later switch in a merge: another machine that only renewed a token has the newer file and must
  not switch approvals back on.

A long command is cut off when read out, and the text says so. Approvals of missions are not listed; they stay on the
mission's page. Like `status`, all of this knows only the lead's machine.

A machine that is asleep is woken only by a tool call with a token; the relay cannot check that token, and it need not:
waking is all a made-up one gets, and only for someone who knows the address.
