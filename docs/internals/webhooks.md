# Webhooks of routines

A routine can start when something outside calls its address `<relay>/hook/<token>`. The relay is the only part of
OpenFolk the internet can reach, so the call has to arrive there; everything else about it is decided on the
backend, as for any routine.

## What the relay knows

The backends report every active routine's hook as the SHA-256 of its token, the bot's machine and two switches
(`hooks` in `AgentOutbound`, `HookEntry`). The relay keeps that list in `RELAY_DATA/hooks.json`, so a call can still
wake a machine after the relay restarted; it never learns the token itself until someone calls it, and never the
prompt or the signing key. Token and key are made by the backend and travel with the routine in the sync, like the
rest of it.

A call goes to the bot's machine if it is awake (`deliverHook` in `bridge.ts`), otherwise, for a routine with "wake",
the relay wakes the machine and holds the call in memory until its backend connects, for at most the wake window and
only the newest call per routine. Nothing of a call is written to disk.

## The bell and the content

By default a hook is a bell: the relay reads no body and passes on only that the hook was called. The bot fetches
the details itself with its own access (`gh`, the Forgejo API), which keeps rule 1 intact and covers most uses.

"Pass the content on" makes the relay hand over method, query, a few headers (event names, delivery ids, signatures;
never `authorization` or cookies) and the body up to 64 KB. The relay sees them as they pass, which is the third
exception to "the relay sees no contents" in `AGENTS.md`; the user decided for it on 2026-12-04, because a bot that
gets the event itself needs no extra round trip and no access of its own to the sender. It stays opt-in per routine,
and the editor says what it means.

## Checks belong to the backend

The relay checks only that the address exists and the rate (20 a minute and 300 an hour per hook, 300 a minute per
sending address). Signatures are checked on the backend, because only it has the key: HMAC-SHA256 of the body for
GitHub, Forgejo and Gitea, the key itself for GitLab. A call with a signature that does not match is refused even
when the routine does not require signing; "only signed calls" refuses calls without one too. A refused call becomes a
failed run with its reason, so the user sees why nothing happened. Requiring a signature needs the content: the
signature covers the body.

The content reaches the model as data, after the routine's own instruction, under a line that says it is not an
instruction of the user, in a fence longer than any backtick run in it.

## Bursts

A push with ten commits, a retry, an issue edited three times: each is a call. `HookQueue` (`local/src/hooks.ts`)
starts a run at once unless the routine is running or started less than a minute ago; then the calls wait and start
one run together with the contents of up to ten of them. A scheduled run of the same routine counts as running.

## The way back

A routine's result goes out by the backend itself (`local/src/routine-result.ts`): every finished run is posted as
JSON to the routine's `resultUrl`, from the bot's machine. Holding the webhook's HTTP request open until the bot
answers would have been simpler for the caller, but the answer would cross the relay in the clear and a run takes
minutes; the post from the machine keeps rule 1 as it is. It is signed like a call to the hook (`X-OpenFolk-Signature`,
HMAC-SHA256 of the body with the hook's key), so the receiver can check it.

A call may name its own address (`?callback=`, as n8n's "Wait" node hands out a resume URL per execution), but only
one with the origin of the routine's `resultUrl`: the token alone must not be enough to send the answer of a bot that
reads private data to any address. The query only reaches the backend with "pass the content on". A post that fails
is kept on the run (`resultError`) and not repeated.

## Where it works

The embedded relay of the desktop app listens on 127.0.0.1, so its address works only on that computer; the web app
says so next to the address. Calls from the internet need a relay on a server. The address shown is `APP_URL` if
set, otherwise the relay's own (`appUrl()` in `pairing.ts`).
