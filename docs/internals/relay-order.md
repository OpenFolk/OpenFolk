# Booking a relay

"Book a relay" sells a relay of one's own at `<name>.relay.openfolk.app` for a monthly price. It is the only paid part
of OpenFolk, and it is built so that the open-source code stays free of it: the shop is a separate service of
Flowdesk GmbH (not in this repository), the backend only talks to it over a small HTTP interface, and
`RELAY_SHOP_URL=off` removes every trace of it from the app.

## Why the backend orders, not the app

The relay a backend moves to has to be claimed with its setup code, and the code must never reach a client (rule 2:
clients talk to the backend, never to third parties with secrets). So the backend makes the order
(`local/src/relay-order.ts`): it creates a pickup secret, sends the shop only its SHA-256 (`POST /orders`), hands the
checkout address to the app, and asks the shop every few seconds with the secret as bearer token
(`GET /orders/<id>`). Once paid, the answer carries address and setup code, and the backend runs the same
`claimRelay` as for a relay typed in by hand. The app only shows states (`relay_order`, `setupStatus.relayOrder`)
and follows the pairing link (`relay_claimed`) the claim produces.

The order lives in `relay-order.json` in the data folder: a restart while the user pays loses nothing. An unpaid
order expires after two hours, a paid one without a relay fails after a day (the shop's pool stayed empty); "Cancel
order" also closes the checkout at the shop (`DELETE /orders/<id>`), so a payment page left open cannot buy a relay
nobody picks up.

## What the shop never sees

- No chat data: a booked relay runs the public image (`ghcr.io/openfolk/openfolk`) like any other and sees what
  `AGENTS.md` rule 1 allows, nothing more. No new exception.
- No tokens of the relay: the backend claims the relay itself, so its owner and agent tokens exist only at the
  backend and as hashes in the relay. The shop keeps the setup code until ten minutes after the first pickup, then
  clears it.
- No pickup secret: only its hash. A wrong secret and an unknown order get the same 404.

What the shop does keep: the payment provider's ids, the e-mail address of the order, the relay's name and state, and
the times of order, assignment, cancellation and deletion.

## The way back and the end

A relay claimed from the app (`RELAY_CLAIMED=1`, written by the claim) can always be left: `relay_leave` starts the
embedded relay again and moves the backend back (`relay-switch.ts`). That is the reverse state the subscription needs:
cancelled, the shop stops the relay at the end of the paid month and deletes it 30 days later; within those days a new
subscription starts the same relay again.

For a relay booked at the configured shop (its host a name under the shop's host), `setupStatus.relayAccount` points
the settings to the shop's `/account` (the payment provider's customer portal) and `/cancel` (a cancellation form
without sign-in). The legal texts are linked through the shop too (`/terms`, `/privacy`), so a shop of someone else's
shows its own. The official shop sells to businesses only since 2026-12-12, so there is no withdrawal; its
`/withdrawal`, still linked by older apps, leads to the terms.

## Where it is not offered

Only the main account of a backend that runs its relay embedded and has no further accounts sees the offer (the
claim refuses a backend with further accounts, since accounts live in the relay). Not in a container, not at a relay
of one's own, and not in the store apps: Apple and Google require their own purchase flow for digital services, and
the phone joins only after the booking anyway, by QR code.
