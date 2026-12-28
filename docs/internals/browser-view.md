# The bots' browser and its view

A bot often gets stuck where only a person can go on: a sign-in, a code from an authenticator app, a captcha. The
part "Browser" of the tab "Tools" lets the user do that step in the bot's own browser, from any device, and hand back.

## One browser per bot, shared with its tool

OpenFolk does not own the bot's browser tool. The Playwright MCP comes from the user's Claude configuration, and
OpenFolk cannot change its arguments. What it can set is the environment of the session: `PLAYWRIGHT_MCP_CDP_ENDPOINT`
makes the MCP attach to an existing browser instead of starting its own. So the backend runs one browser per bot,
with a profile of its own under the data folder, and both the tool and the view talk to it over the DevTools protocol.
Sign-ins stay in that profile, which is the point: the user signs in once, the bot is signed in from then on.

The variable goes before the vault's variables, so one the user set there wins. A Playwright MCP configured with its
own `--cdp-endpoint` keeps it, since an argument beats the environment. Codex and the ACP engines run one process for
all bots, so there is no environment per bot; the tab still works for their bots but shows only OpenFolk's browser
(`shared: false`, the tab says so).

## The address starts the browser

A browser per bot that runs all the time would cost memory for nothing. The variable therefore points at
`http://127.0.0.1:<port>/browser/<secret>` on the backend's local server (`mcp-http.ts`), not at the browser.
Playwright reads `<endpoint>/json/version/` and connects to the `webSocketDebuggerUrl` it finds there; the backend
starts the browser on that question. A browser ends 15 minutes after its last use (a view, a working session of its
bot), and starts again on the next question. The bot's session and its tool's process may end before that: neither closes
the browser or its pages.

A bot often leaves a page open for the user, who comes an hour later or after a restart. So the backend writes down the
addresses a browser showed when it ends it (`openfolk-pages.json` in the profile), and opens them again when the user
opens the browser within a day; only the address comes back, not what was typed. Pages of the machine itself are left out
(their server may be gone; the website of the folder is found anew), and a bot starting the browser gets it empty.

The secret path keeps web pages from finding that address; any process of the machine's user can reach the browser's
own DevTools port anyway, so it is no stronger guard than that. The port listens on 127.0.0.1 only.

After a restart of the backend, a browser it left running (a crash; on a clean stop the backend closes them) is taken
over through the profile's `DevToolsActivePort` file. Starting a second one on the same profile would only hand its
arguments to the running one and exit without a port.

## One browser for all bots

With the machine setting `botBrowserShared` the bots of a machine work in one window, each in tabs of its own, instead
of a window per bot (wish of the user, 2026-12-28: windows kept opening). Chrome knows tabs of one window only within
one profile, so these bots share the profile `@shared` and with it every sign-in: that is the price. The
setting is on by default all the same (decision of the user, 2026-12-28), also after an update, where the sign-ins of
the bots' own browsers stay behind in their profiles; a bot with `ownBrowser` keeps its profile. A bot's address stays its own; what it answers
changes. `webSocketDebuggerUrl` then points to `/browser/<secret>/cdp` on the backend, and `browser-tabs.ts` stands
between the tool and the browser's DevTools connection: a tab belongs to the bot that opened it (or whose page opened
it), and the filter drops every other tab from what the tool is told. Playwright and Puppeteer attach to all targets
of a browser, so without it a bot's first step would land in another bot's tab. Tabs the filter hides are let go of at
once (`Runtime.runIfWaitingForDebugger`, then detach), or a new tab of one bot would wait for the go-ahead of every
other bot's tool. Who owns which tab is kept in the profile (`openfolk-tabs.json`) for a backend that takes the
browser over.

The tab in front is the user's. A tool's new tab opens in the background and its `Page.bringToFront` is answered
without being passed on while the front shows another bot's tab; a popup, which the browser opens in front whatever
anyone asks, gives the front back. Otherwise a bot opening a page would take the sign-in form from under the user's
hands, and what they type next would go to another website. Work in a background tab is not held back: a screenshot
answers, and Playwright makes its pages believe they are focused. The backend's own connections (the view, "Open the
browser", the website of the folder) go through the same filter as the bot, so they show that bot's tabs only, but
with a key in the path that lets them bring a tab to the front. The screencast of a tab in the background stands
still, so a view brings its tab to the front as before.

What does not divide: the downloads folder and Playwright's `Browser.setDownloadBehavior` are the browser's, so a
download may land with the bot that set it last; and the window's size is everybody's.

## The website of the folder

An empty browser (only `about:blank` or new-tab pages, or none) shows the website of the bot's folder
(`bot-website.ts`), on both ways it starts: when a view opens and when the bot's tool asks for `/json/version/`, the
latter before it answers, so the tool's first step is not overtaken. A page someone opened stays. In this order:

1. `Bot.website`: an http(s) address as it is, or a folder or HTML file relative to the bot's folder.
2. A dev server started from the folder: the listening ports of the machine (`netstat -ano` plus the processes'
   command lines on Windows, where a process's working folder cannot be read; `ss` or `lsof` and `/proc` elsewhere),
   those whose working folder lies in the bot's folder or whose command line names it, the lowest that answers with
   HTML. Never the backend itself, never a bot's browser (its profile may lie in the folder).
3. A virtual host of Apache whose `DocumentRoot` is the folder or lies in it (`openfolk.localhost`), the closest to
   the folder first, plain http before https: the config of a running `httpd` (ServerRoot next to its `bin`, or
   `-d`/`-f`), else the usual places on Linux and macOS, with `Define` and `Include`/`IncludeOptional` followed.
4. A built site: the first of `dist/`, `build/`, `out/`, `_site/`, `public/` and the folder itself with an
   `index.html`.

A folder is served by a static server of its own on 127.0.0.1 (one per folder for as long as the backend runs), not
as `file://`, where pages load no module scripts. It answers only for `localhost:<port>` and `127.0.0.1:<port>`, so
another site cannot reach it by DNS rebinding, serves no hidden files (`.env`, `.git`) and nothing above its folder,
and gives an app's routes (`/settings`) its `index.html`. The view gets the address as `home` in
"browser_view_state" for its button "Website", which sends the navigation `home`; the backend turns it into a `goto`
in the tab that shows.

## The bot calls the user

A Claude bot with its own browser is told in its prompt to write `[Open the browser](#browser)` when it needs the
user there. A fragment, because the sanitizer of the web app drops schemes of our own; the web app marks each such
link with the bot of its message (a group chat has several) and opens the tab on that bot's browser instead of
following it. Approval cards of the `playwright` server get the same as a button, since a bot waiting for an
approval cannot write anything.

## A window on the desktop

In the desktop app on the bot's own computer (`hereMachine`), the link sends `browser_show` instead: the backend brings
the bot's browser to the front as a window (`bringToFront`: minimized, then normal, since Windows refuses the focus to
a process the user did not just use but lets a restored window come up). A backend without a desktop (a Windows task
in session 0) cannot open such a window; while the desktop app touches `~/.openfolk/handover/desktop-app.alive`, it
hands the browser's command line over as a handover job (`launchOnDesktop`), and the browser runs in the user's
session. Whether it started, the backend asks the browser and not the job's answer: Chrome keeps the pipes of the command
that started it, so the desktop app answers only after its ten seconds. A marker `openfolk-desktop` in the profile tells a restarted backend that the browser it takes over is such a
window. A browser started out of sight before the desktop app was there starts again as a window, unless the bot or a
view is using it; then `browser_shown` says `window: false` and the app opens the view. Windows on the desktop stay
when the backend stops and are not ended as unused while one is not minimized.

## Admins only, and no blacking out

Whoever uses the view uses the bot's sign-ins, as the terminal uses its vault: the backend refuses everyone but
admins. The view is a picture: the vault's values that a page shows cannot be blacked out as in text. Input is never
logged, because what the user types there is often a password.

## Pictures as fast as the app takes them

The screencast of the DevTools protocol sends a JPEG when the page changes. The backend acknowledges each to the
browser at once and keeps only the newest; it sends one to the app and the next only after the app's
`browser_view_ack` (or after two seconds without one). Without that, a phone on a slow line would let pictures pile up
in the relay's buffer until the relay drops the connection (`MAX_BUFFERED` in `relay/src/bridge.ts`). Positions travel
as shares of the picture (0..1), so neither side needs the other's pixels.

The app ends the view after a minute in the background, not at once: fetching a code from another app is what the view
is for. A view lives and ends with its connection to the relay, and a phone often loses that in the background, so
coming back opens a new one as soon as the machine is known to be awake (`browserOnline`). The tap that wakes a paused
view is not passed on to the page, and nothing typed meanwhile is kept: the page may show another field by then.

## The sign-in to Claude on a server

A machine without a desktop (a server, the container with its virtual display: `OPENFOLK_VIRTUAL_DISPLAY=1` makes
`hasDesktop()` say no) cannot open the system browser for `claude auth login`. `claude-view-login.ts` runs the CLI
with `BROWSER` pointing to a small opener that writes the link into a file; a browser of its own with a throwaway
profile in the temp folder opens it, and the app shows that browser as a view with the botId `@claude-sign-in`
(machine owner only, no bot, no website, not shared with a tool). The redirect goes to the CLI on localhost in the
same machine. With the sign-in's outcome browser and profile go, which closes the view (`browser_view_closed` with
reason `browser`). Headless Chrome does not pass claude.ai's Cloudflare check, a window on Xvfb sometimes does: hence
the display in the image. On a server's address it keeps failing all the same (the box ticks itself off again), so a
web app that knows `claudeLogin` (setup_status, containers) shows the steps for the container's terminal instead
(`openfolk-login`, `local/src/claude-login-cli.ts`), and since 2026-12-22 first a terminal inside the app
(`claude-terminal-login.ts`, frame `claude_terminal`): the backend runs the same CLI with pipes, the app shows its
output and types the line pasted, the code, into the CLI's input. The user decided this knowingly against the earlier
line "OpenFolk never carries the code" (engine-login.ts): hardly anyone gets as far as Coolify's terminal. The code
crosses only as an end-to-end encrypted frame, is never logged, kept or echoed back. The view stays for older web apps.

## The relay

Pictures and input are ordinary frames: routed, end-to-end encrypted where the device has the key, never stored. This
needs no exception to the rule that the relay sees no contents.
