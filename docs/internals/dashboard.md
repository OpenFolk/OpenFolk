# A bot's dashboard

A bot that builds or looks after a dashboard on the net gets a third part in the tab "Tools": the dashboard itself, in
a frame of the app. Unlike the bot's browser (`browser-view.md`) it is no picture from the bot's machine: the page
loads straight from its server into the user's device, scrolls and types like any page, and works while the bot's
browser is busy.

## Only pages that are on the net

The frame takes an https address and nothing else (`Bot.dashboard`, `bot-dashboard.ts cleanDashboard`). A dashboard
that runs only on the bot's machine (`http://name.localhost`) is out of reach for a phone; showing it would mean
carrying its pages through the relay, which would then read them. That is the line the relay does not cross
(AGENTS.md), so such a page stays what it was: the website of the folder in the bot's browser. The user chose this on
2026-12-30 over a tunnel through the relay.

The page never passes the backend or the relay. The backend hands out one thing, the address to open.

## Signed in without a password

The dashboard would ask for its own sign-in in every frame and on every device. Instead the bot's machine signs the
address: where the vault of the bot's folder holds `AUTH_SSO_SECRET`, the link leads to `/login/sso` of the dashboard
with a token and on to the page.

- The secret is the line the dashboard itself reads from that `.env`, so one value serves both sides and nothing is
  copied into OpenFolk's own data. It never leaves the machine; only the token does.
- Token: `<payload>.<signature>`, both base64url. Payload: JSON with `aud` (host of the dashboard, with its port),
  `exp` (Unix seconds, one minute ahead) and `jti` (32 hex characters). Signature: HMAC-SHA256 over `sso1.` and the
  payload text. The dashboard checks signature, host and time and takes each `jti` once.
- `to` names the path to go on to, `frame=1` asks for a session cookie that works inside a frame of another site
  (`SameSite=None; Secure; Partitioned`); the usual `Lax` cookie never arrives there. For "Open in the browser" the
  link comes without it.

This is the contract of `dashboard/core` 2.4 (Flowdesk's dashboards); any dashboard that implements the route works.
Without the secret the frame loads the plain address and says that nobody is signed in.

A link works once, so the app loads the frame once per bot and keeps it while the panel is closed; "Reload" asks the
machine for a new link. The backend never logs a link: until it is used it is a sign-in.

## Who may ask

Admins only, as for the browser and the terminal: the link signs in as whoever the dashboard configured for it,
usually its admin. The frame is asked from the bot's own machine, where the folder and its vault are.

## What the dashboard must allow

- Framing by the app: `frame-ancestors` with the origins the app runs under. These are the relay's address in a
  browser, `openfolk:` for the desktop app, `capacitor://localhost` (iOS) and `https://localhost` (Android) for the
  mobile apps, and `chrome-extension://<id>` for the extension. In `dashboard/core`: `AUTH_SSO_FRAME_ANCESTORS`.
- A browser that takes partitioned cookies. One that blocks every cookie of a framed site shows the dashboard's
  sign-in page again and again; "Open in the browser" is the way out, and why the button is always there.

## What the app allows

`frame-src` of the app's policy names `https:` for this (relay.ts, desktop/main.js). The frame is sandboxed with
scripts, forms and its own origin, without top navigation: the page cannot replace the app. It is another origin, so
it reaches nothing of the app, and the app sends it no referrer. Scripts of the app itself stay `'self'`.
