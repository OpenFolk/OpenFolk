# Chats across relays

People on different relays write to each other: `marco@relay-a.example` adds `lisa@relay-b.example`, who gets a contact
request. The relays talk to each other directly, like mail servers, but keep nothing. The code: `shared/address.ts`
(addresses), `relay/src/federation.ts` and `relay/src/safe-request.ts` (the bridge), `local/src/identity.ts` (keys and
envelopes), `local/src/remote-contacts.ts`, `local/src/remote-chat.ts` (contacts and rules), `local/src/person-route.ts`
(the outbox), `webapp/js/contacts.js` and `webapp/js/relay-chats.js`; the mailbox: `relay/src/mailbox.ts` and
`relay/src/mailbox-client.ts`.

## Why the relays store nothing

The relay stays dumb (principle 1 in `AGENTS.md`), so there is no mailbox to wait in. The message waits with whoever
wrote it: in the outbox of the sending machine, for a week, one message per address at a time. If no machine of the
receiver is awake, the receiving relay remembers in memory which relay knocked for which account, no content, and calls
`/federation/awake` there once a machine is back. A knock lost in a restart costs only time, because the outbox tries again
by itself (with growing pauses, 4 minutes to an hour). In the chat the message carries `HistoryEntry.delivery`: `pending`
until the other **backend** has acknowledged it, not when the relay took it; `failed` after the week.

What a relay learns that it did not see before: the addresses of sender and receiver across relays, the size and the
time. It cannot open an envelope. Public is what the relay hands out about a person: user name, display name, picture
and public keys, for admins and for accounts that reach everyone. A customer account (`reach` other than `all`) has no
address, or a business would publish the list of its customers.

## Who is calling

Each relay has a signing key (`federation.json` in its data folder) and publishes the public half under its host name.
A call carries a signature over method, path, **target relay**, time and digest of the body. The target is part of it, or a
relay could pass a call on to a third one in the caller's name. The receiver fetches the key from the caller's host name
over https: TLS and DNS say whose it is, as DKIM does for mail. The signature is checked before the body is read, so
an unsigned stranger cannot make a relay hold 24 MB.

A relay may send only for its own host, or for a domain that points to it **and** that it names itself. Both directions
are needed: with the file alone anyone could claim addresses on a relay that knows nothing of it, with the relay's word
alone anyone could claim a domain. One relay has one address domain; user names are unique on it and former ones stay
taken, so an address never comes to mean someone else.

| Address | Example | Answer |
| --- | --- | --- |
| `GET /.well-known/openfolk/relay` | – | `{"v":[1],"host":"relay-a.example","domain":"company.example","key":"MCow…","software":"1.6.0"}` |
| `GET /.well-known/openfolk/user/marco` | – | `{"address":"marco@company.example","name":"Marco","identity":{"v":1,"sign":"…","agree":"…"}}` |
| `POST /federation/deliver` | from, to, id and the sealed envelope, signed | whether a machine took it, nobody is awake, or why it was refused |
| `POST /federation/awake` | an empty body, signed: a machine someone there wrote to is back | `{"ok":true}` |

A domain of one's own holds a file at `https://company.example/.well-known/openfolk` with `{"relay":"relay-a.example"}`.

**Versions.** `v` in the relay's document lists what it speaks, `v` in the envelope says how it is sealed. A new way to
seal (keys that change with every message, group keys) is a new envelope version both backends agree on; the relays do not
notice. Within a version fields are only added.

## The relay as a target and as a springboard

- The public name of the relay is `RELAY_PUBLIC_HOST`, or the host an **admin's signed-in device** used over https (Traefik reports
  a WebSocket as `wss` in `X-Forwarded-Proto`, which counts as well). A `Host` header of anyone else counts for nothing, or a stranger could rename the relay. Without a name the bridge is off, which is
  the normal state of the relay inside the desktop app; Setup says so.
- Whatever a stranger names is fetched through `safe-request.ts` only: https, port 443 or from 1024 up, no private or local
  address (checked after resolving the name, IPv6 spellings of IPv4 included, and the connection goes to the address that was
  checked), no redirects, limits on time and size. Do not use `fetch` in this code.
- Limits: 20 envelopes a minute per sender, 300 per relay, 24 MB per delivery, few bodies read at a time. A refusal
  for a limit (429, 503) means "later" to the outbox, never "no".
- A delivery to an unknown user name and one to an account that takes nothing get the same answer. The user document does say
  whether a name exists, as it has to for adding someone; reading it is limited per address (120 a minute), which slows
  down trying names one after the other but does not hide them.
- Ways off: the relay's switch and block list (Setup, `federation_set`), `FEDERATION=off` (the addresses do not exist
  then), per account the policy "nobody", per person block and remove.

## Keys, and the one weak moment

Each account has a pair of keys (Ed25519 to sign, X25519 to agree), made by its first backend and carried to its
other machines in the sync, **only while that is encrypted**. No frame to a browser contains the private half. The
envelope is sealed for the receiver's key (HKDF, AES-256-GCM), signed, and bound to version, sender, receiver and id.

The public keys come from the other relay, so whoever runs one of the two relays could hand out keys of their own at the
**very first** contact and read along. The guards:

- the contact link carries the key's fingerprint in its fragment, which no relay sees; a contact added by link counts
  as compared, and a damaged fingerprint makes the link invalid instead of being ignored;
- the key is pinned at the contact. A different one later stops the chat in both directions until the user accepts it;
- both sides see the same safety number to compare in a call.

## Why a stranger gets one short text

An open network brings spam. A stranger's first message is a contact request: text only, at most 1000 characters, once,
shown apart from the chats with accept, decline and block. The backend enforces this on receipt; the web app only shows
it earlier. An entry from another relay is never stored as it came: `remote-chat.ts` builds it anew from the fields it
knows, with cleaned names and files under names of this machine, because the sender's software may be anything. Likewise
nothing local leaves: no path, no machine name, no id of another chat.

An accepted contact is a person chat like any other (`p:<handle>@<domain>`; account ids never contain an `@`). Only the
own half exists here, the other backend writes its own with the same entry id, which is how likes and read receipts find
the entry. A contact removed keeps its chat in the list until the user deletes it.

Several machines: contacts, keys and policy travel in the snapshot, the outbox stays with the machine that wrote. A
relay hands an envelope to one awake machine, so an acknowledgement may reach the wrong one and is passed on
(`remote_ack`).

## Cards with instructions

`ask_person` puts a card on an entry of the person chat (`HistoryEntry.ask`, `local/src/person-ask.ts`), on one relay or
across two. An instruction on it is someone else's text aimed at a bot with tools, so three things hold on both routes:

- Only the content travels. `cleanAsk` rebuilds it on both ends; an answer, a run or a source that comes along is dropped,
  or a sender could mark their own card as approved.
- It runs only from `person_ask_answer` of a signed-in device, with a bot named by the receiver, as a job whose source is
  the person chat (`JobOrigin.chatId` `p:…`). `deliverFeedback` puts its result on the card instead of into a bot's chat.
- Back goes the choice. The result goes only when released, a failure never, as an error text can name paths. On the
  sender's side one answer and one result per card count, so a card cannot start the asking bot again and again.

An answer to a card the machine does not know is not acknowledged: another machine of the account may have it.

## Relays without a public name

The relay inside the desktop app cannot be reached from outside. It becomes the **guest** of a mailbox: it keeps a
WebSocket open to a public relay with `MAILBOX=on` (`chat.openfolk.app`, free; `MAILBOX_HOST` names another one, `off`
none) and its accounts take user names there, `lisa@chat.openfolk.app`, which the app shows as `@lisa`. To every other
relay the mailbox is an ordinary relay, so older ones can write to its people too.

- **Still no store.** The mailbox passes an envelope through the open connection and says "delivered" only once the guest
  says that a machine took it. With the guest away the sender hears "asleep" and waits. What it keeps is the directory
  (`mailbox.json`): name, display name, picture, public keys, the guest's key, a hash of the recovery code.
- **Nothing connects before the user chose a name.** A name is a decision and tells openfolk.app that this installation
  exists; so no default, and Setup says what the mailbox sees.
- **The guest is its signing key**, the one of "Who is calling". The proof contains the mailbox's own name, or a false
  mailbox could pass the real one's question on.
- **A name is given once and for good.** Never to someone else, or an address would come to mean another person; not
  changed either, as everyone who knows the old one would meet a stranger. A lost computer gets it back with the recovery
  code, which counts once: the mailbox gives a new one with it.
- **Two addresses.** A booked relay (`*.relay.openfolk.app`, `MAILBOX_BOOKED`) is reachable by itself, but under a random
  name, so it takes names at the mailbox as well; it proves itself by publishing the same key under its host. A contact
  hears from the address it wrote to (`RemoteContact.me`): from the other one this account would be a stranger to it.
- **Limits:** three new names a day per address, five per guest, 300 envelopes an hour and 3000 a day per name (every
  acknowledgement and read receipt is one), files of 6 MB per message; booked relays have those of any relay. A limit on
  the envelopes held in memory protects the process, as a slow receiver holds them for up to a minute.
- **The weak moment is the same**, but here one operator has that role for many people: whoever runs the mailbox could
  hand out false keys at the very first contact. The contact link and the safety number guard against it.
- Blocking a name or a guest: `"blocked": ["name", "<key>"]` in `mailbox.json`, then a restart. A damaged file stops the
  start; an empty directory would give every name away again. Back it up.

## What this stage leaves out

- Files are not split: together at most 12 MB per message (`REMOTE_FILES_MAX`).
- A message from another relay wakes no machine.
- A user name changed later makes a new address: messages still find the way (former names resolve), but contacts on
  other relays see a new person.
- Rooms with several people.
