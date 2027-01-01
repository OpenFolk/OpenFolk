// OpenFolk as a desktop app for Windows, Linux and macOS: a tray icon on Windows and Linux, Dock and menu bar on the
// Mac, start at login everywhere. Two ways to run: "on this computer" runs the backend inside the app (backend.js),
// with the relay embedded or, once joined to a server (or a relay claimed from the app), with the relay there;
// "connect to a relay" talks to a relay elsewhere. Either way the window shows the app's own copy of the web app
// (openfolk://app, like the mobile apps), pointed at that relay, so the app can also hold several relays (webapp/js/relays.js).
// Login, device key and display settings stay in the app's profile (%APPDATA%\OpenFolk, ~/.config/OpenFolk,
// ~/Library/Application Support/OpenFolk).
'use strict';

const { app, BrowserWindow, Tray, Menu, shell, ipcMain, nativeImage, dialog, powerMonitor, protocol, screen, session } = require('electron');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { Backend, aiSetup, findRepos, dataDir, freePort, guardQuit, joinServer, machineNames, otherBackendHere, profileRoots, remoteUrl, root, setProfileEnv } = require('./backend.js');
const task = require('./task.js');
const { watchHandovers } = require('./handover.js');
const { pauseMusic } = require('./media.js');
const { startQrJoin, stopQrJoin } = require('./qr-join.js');
const { startUpdates, updateMenuItems, updateState, checkFromApp, setAutoFromApp, setCountingFromApp, restartToUpdate, restarting, abortRestart } = require('./updater.js');
const { visibleBounds } = require('./window-bounds.js');

const CONFIG = () => path.join(app.getPath('userData'), 'config.json');
const SETUP = path.join(__dirname, 'setup.html');
const FOLDERS = path.join(__dirname, 'folders.html');
const MAC = process.platform === 'darwin';
/** Where bots work when no folder is chosen: the backend's own default would be the whole user folder, with documents and downloads. */
// The folder for bots in the home folder, as local/src/folders.ts ownFolderIn: `openfolk`, or one there already in any case
const DEFAULT_ROOT = () => {
    for (const name of ['openfolk', 'OpenFolk']) {
        try { return fs.realpathSync.native(path.join(os.homedir(), name)); } catch { /* not there */ }
    }
    return path.join(os.homedir(), 'openfolk');
};

/**
 * The web app's own address in the app. A scheme of its own, registered as standard and secure, so the page has an
 * origin (storage, crypto, IndexedDB) and the relays can allow exactly it (relay/src/auth.ts, originAllowed).
 */
const APP = 'openfolk://app/';
/** The password typed on the setup page, until the web app takes it (take-password). */
let pendingPassword = null;
// codeCache: V8 keeps the compiled modules of the web app between starts, as for https; it needs `standard`
protocol.registerSchemesAsPrivileged([{ scheme: 'openfolk', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, codeCache: true } }]);

const WEBAPP = () => path.join(root(), 'webapp');
/** The libraries the web app loads from the relay's /vendor/ (relay/src/relay.ts): here from the bundled node_modules. */
const VENDOR = {
    '/vendor/marked.umd.js': ['marked', 'lib', 'marked.umd.js'],
    '/vendor/purify.min.js': ['dompurify', 'dist', 'purify.min.js'],
    '/vendor/qrcode.js': ['qrcode-generator', 'dist', 'qrcode.js'],
    '/vendor/jsQR.js': ['jsqr', 'dist', 'jsQR.js'],
};
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };

/** The web app's files for openfolk://app/…; nothing outside webapp/ and the vendor files, nothing from a relay. */
function serveWebApp(request) {
    const url = new URL(request.url);
    const pathname = url.pathname === '/' ? '/index.html' : url.pathname;
    const file = VENDOR[pathname] ? path.join(root(), 'node_modules', ...VENDOR[pathname]) : path.resolve(WEBAPP(), '.' + pathname);
    if (!VENDOR[pathname] && !file.startsWith(WEBAPP() + path.sep)) return new Response('', { status: 403 });
    let body;
    try { body = fs.readFileSync(file); } catch { return new Response('', { status: 404 }); }
    // the frame of a bot's HTML page, sandboxed by the app: the looser policy of relay.ts HTML_FRAME_CSP
    if (pathname === '/html-frame.html') {
        return new Response(body, {
            headers: {
                'content-type': 'text/html',
                'content-security-policy': "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' https:; style-src 'unsafe-inline' https:; "
                    + "img-src data: blob: https:; media-src data: blob: https:; font-src data: https:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'",
                'x-content-type-options': 'nosniff',
            },
        });
    }
    // The relay's security headers (relay.ts), with connect-src open: the page talks to relays elsewhere
    return new Response(body, {
        headers: {
            'content-type': TYPES[path.extname(file)] || 'application/octet-stream',
            'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; frame-src 'self' blob: https:; "
                + "connect-src https: wss: http: ws:; manifest-src 'self'; worker-src 'self'; font-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
            'x-content-type-options': 'nosniff',
        },
    });
}

/**
 * The page for a relay: `#relay=` names it, a pairing link's `#pair=…&e2e=…` follows (webapp/js/core.js takes the
 * relay in, e2e.js the sign-in and the key).
 * @param {string} relay http(s) address of the relay
 * @param {string} [hash] the part behind '#' of a pairing link from that relay
 */
const appLink = (relay, hash = '') => `${APP}#relay=${encodeURIComponent(relay.replace(/\/+$/, ''))}${hash ? '&' + hash : ''}`;

/** A pairing link of a relay (`https://relay/#pair=…&e2e=…`) as the app's page for that relay. */
function appLinkFromPairing(link) {
    const u = new URL(link);
    return appLink(u.origin, u.hash.replace(/^#/, ''));
}

/** Origins of relays before 0.2.0 found by relayRefusesApp(): their pages may load in the window. */
const oldRelays = new Set();
/** Origins that took the app's page: asked no more in this run. */
const newRelays = new Set();

/**
 * Relays before 0.2.0 refuse the app's own page as a foreign origin (relay/src/auth.ts, originAllowed) and close the
 * web socket with 403. Asked once per relay with a handshake from that origin; false when the relay does not answer,
 * so the app's page loads and reports the trouble itself.
 */
function relayRefusesApp(relay) {
    let url;
    try { url = new URL('/ws/client', relay); } catch { return Promise.resolve(false); }
    if (oldRelays.has(url.origin)) return Promise.resolve(true);
    if (newRelays.has(url.origin)) return Promise.resolve(false);
    const client = url.protocol === 'https:' ? https : http;
    return new Promise((resolve) => {
        const done = (old) => {
            if (old) oldRelays.add(url.origin);
            resolve(old);
        };
        const fresh = () => {
            newRelays.add(url.origin);
            done(false);
        };
        const req = client.request(url, {
            headers: {
                Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13',
                'Sec-WebSocket-Key': crypto.randomBytes(16).toString('base64'), Origin: 'openfolk://app',
            },
            timeout: 10_000,
        });
        req.on('upgrade', (res, socket) => { socket.destroy(); fresh(); });
        req.on('response', (res) => { res.resume(); if (res.statusCode === 403) done(true); else fresh(); });
        req.on('timeout', () => { req.destroy(); done(false); });
        req.on('error', () => done(false));
        req.end();
    });
}

/**
 * The page for a relay: the app's own, or, for a relay before 0.2.0 that refuses it, the web app that relay serves,
 * as up to 0.1.2 (its storage still holds the sign-in from then). `link`: the relay's address or one of its pairing links.
 */
async function relayPage(link) {
    const u = new URL(link);
    if (await relayRefusesApp(u.origin)) {
        console.log(`relay ${u.origin} is older than 0.2.0: showing its own web app until it is updated`);
        return `${u.origin}/${u.hash}`;
    }
    return appLinkFromPairing(link);
}

/** Texts of the app itself (menus, tray, setup page); the web app from the relay translates itself. */
const TEXTS = {
    en: {
        open: 'Open OpenFolk',
        changeAddress: 'Change setup …',
        foldersMenu: 'Allowed folders …',
        newWindow: 'New window',
        foldersTitle: 'Allowed folders',
        foldersIntro: 'Bots only work in these folders and below them. A bot with a folder outside is refused when it is saved. Changes apply by themselves.',
        foldersDefault: 'No folder chosen: bots work in their own folder {default}, not in your whole user folder.',
        foldersDefaultTag: 'default',
        foldersLastRemoved: 'The last folder cannot be removed: without a choice the own folder {default} applies.',
        foldersWide: '{folder} is very wide: bots could work on all documents, downloads and other files in it. Better choose the folders they need.',
        foldersAdd: 'Add another folder …',
        foldersChoose: 'Choose another folder …',
        setupFolderPick: 'Choose …',
        foldersRemove: 'Remove',
        foldersClose: 'Close',
        foldersPickTitle: 'Choose a folder for bots',
        foldersEnvWarn: 'The environment variable ALLOWED_ROOTS is set on this computer ({value}) and takes precedence over this list. Remove the variable (Windows: system settings, environment variables) and restart the app for the list to apply.',
        foldersSaved: 'Saved. The backend restarts now.',
        foldersWaiting: 'Saved. A bot is still working: the backend restarts as soon as no bot is working, until then the old folders apply.',
        foldersNotFolder: '{folder} is not a folder that exists.',
        foldersBadChars: '{folder} cannot be used: a folder name must not contain “;”.',
        foldersSetupSummary: 'Folders the bots may work in',
        folderAllowAsk: 'Let bots work in this folder?',
        folderAllowDetail: '{folder}\n\nBots may then read and change files in this folder and below it. You can take it back under “Allowed folders …”.',
        folderAllowNew: 'The folder does not exist yet and is created.',
        folderAllowYes: 'Allow folder',
        folderAllowNotAbsolute: '{folder} is not a full path. Enter the folder with its drive or from the root, or pick it with “Choose”.',
        folderAllowFailed: 'The folder could not be created: {error}',
        pairAgain: 'Sign this window in again',
        setupRelayConfirmText: 'Connect to this relay server? This computer then works for the account there; what its bots did here so far stays in the profile.',
        setupRelayConfirmYes: 'Yes, connect',
        setupRelayConfirmNo: 'Back',
        setupLocal: 'Set up this computer',
        setupStepTitle: 'Step 2: what would you like to do?',
        setupForkNew: 'Set up OpenFolk anew',
        setupForkNewHint: 'You are starting out: bots and chat run on this computer.',
        setupForkJoin: 'Bring OpenFolk to this computer',
        setupForkJoinHint: 'You use OpenFolk already (phone, another computer), or you were sent an invitation.',
        setupJoinHow: 'How do you get in?',
        setupMachineTitle: 'Step 3: folders for the bots',
        setupOtherBackend: 'A backend runs on this computer already (e.g. the scheduled task “openfolk local”). Setting it up here as well would start a second one under the same name. You only need the window: sign in there with the relay password or a QR code.',
        setupWindowOnly: 'Use as window only',
        setupSigningIn: 'Signing in …',
        setupAiTitle: 'Step 1: connect a coding engine',
        setupAiDone: 'Connected. Now step 2.',
        setupAiReady: 'A coding engine is connected on this computer already. Now step 2, or connect another one.',
        setupAiChoose: 'Choose an engine',
        setupAiClaude: 'Claude (subscription)',
        setupAiClaudeKey: 'Claude (API key)',
        setupAiCodex: 'Codex (ChatGPT account)',
        setupAiCopilot: 'GitHub Copilot',
        setupAiFree: 'Without an account (free models)',
        setupAiHermes: 'Hermes (own provider)',
        setupHermesInstall: 'Install it once in a terminal:',
        setupHermesSetup: 'Then choose provider, model and key there:',
        setupHermesCheck: 'Check again',
        setupHermesMissing: 'Hermes is not installed yet. This page checks by itself.',
        setupHermesNotSet: 'Hermes is installed but has no model yet: run hermes setup.',
        setupAiSignIn: { claude: 'Sign in to Claude', codex: 'Sign in to Codex', copilot: 'Sign in to Copilot' },
        setupAiCode: 'Enter the code at {url}:',
        setupAiBrowser: 'Sign-in opened in the browser …',
        setupAiSlow: 'Nothing arrived yet? If the browser shows a code after the sign-in instead of a confirmation, its answer did not reach this computer: switch a VPN or an ad blocker off for a moment and click the button again. If Claude Code is installed on this computer, signing in there (claude in a terminal) is enough too; this window notices it by itself.',
        setupAiFailed: 'The sign-in did not work: {message}',
        setupAiFetching: 'Downloading {engine} … {percent} %',
        setupAiFetchFailed: 'OpenCode could not be downloaded: {message}',
        setupAiKeyLink: 'Create an API key',
        setupAiKeyLabel: 'Anthropic API key',
        setupAiKeySave: 'Check and continue',
        setupAiTry: 'Free models, continue',
        aiKeyEmpty: 'Paste the key first.',
        aiKeyInvalid: 'Anthropic does not know this key.',
        aiKeyForbidden: 'This key may not use the API (check its permissions in the Console).',
        setupQrShow: 'Show QR code',
        setupQrCancel: 'Cancel',
        setupQrJoining: 'Approved, connecting this computer …',
        setupQrFailed: {
            unreachable: 'The relay server does not answer ({message}). Check the address.',
            closed: 'The connection to the relay server dropped ({message}). Show a new code.',
            refused: 'The relay server refused the request: {message}',
            open: 'The answer from your phone could not be opened ({message}). Show a new code.',
            old_app: 'Your phone signed in a device instead of connecting a computer: its OpenFolk is too old for this. Update it, or use the link from “Add machine”.',
            join: '{message}',
        },
        joinFailed: {
            not_a_link: 'That is not a link. Copy the whole link you were sent.',
            no_invitation: 'The link has no invitation in it. Ask for a new one.',
            https: 'The relay server needs HTTPS.',
            unreachable: 'The relay server does not answer: {message}',
            expired: 'The invitation is used up or expired (15 minutes). Create a new one in the app.',
            setup_expired: 'The setup link is used up, revoked or expired (7 days). Ask the person who sent it for a new one.',
            too_old: 'The relay server is too old for invitations: update it first.',
            too_many: 'Too many attempts from this address; wait an hour.',
            not_writable: 'This computer cannot write its settings, so the link was not used: {message}',
            write_failed: 'The link was used, but the settings could not be written: {message}',
        },
        setupLinkTitle: 'Set up OpenFolk',
        setupLinkConfirm: 'Set this OpenFolk up with the link from {relay}?',
        setupLinkDetail: 'This computer then works for your account there: your bots run here, with your own Claude sign-in, and the person who sent you the link sets them up. Nobody else’s bots or chats come to this computer.',
        setupLinkYes: 'Set up',
        setupLinkNo: 'Cancel',
        setupLinkBots: 'This OpenFolk already has bots of its own. A setup link is for an OpenFolk that is new; keep using it as it is, or ask for access as a further device instead.',
        setupLinkJoined: 'This OpenFolk is connected to {relay} already. Disconnect it first (menu File), then open the link again.',
        setupLinkFailed: 'The setup did not work: {error}',
        disconnect: 'Disconnect from {relay} …',
        disconnectConfirm: 'Disconnect this computer from {relay}?',
        disconnectDetail: 'Its bots stop running here and the app starts on this computer again, without them. What they did stays in this app’s profile.',
        disconnectYes: 'Disconnect',
        setupStarting: 'OpenFolk is starting …',
        setupTagline: 'Your AI colleagues in a chat: they write, research and build for you.',
        setupMachineHint: 'You can leave this as it is: each bot then gets a folder of its own.',
        setupReposTitle: 'Step 4: bots for your projects',
        setupReposHint: 'Your folders hold Git repos. Each one ticked gets a bot named after its folder, working there with the engine of step 1.',
        setupReposAll: 'All',
        setupInviteLabel: 'Invitation link',
        setupInviteGo: 'Continue',
        setupInviteEmpty: 'Paste the link you were sent.',
        setupMethod: 'Choose a way',
        setupMethodInvite: 'Invitation link',
        setupMethodPassword: 'Own relay server',
        setupMethodQr: 'QR code from the phone',
        setupMethodLocal: 'Set up anew',
        setupHelpLabel: 'Explain',
        setupHelpMethod: 'Two ways:\n• Set up OpenFolk anew: you are starting out. Bots and chat run on this computer, without a relay server; the phone can be added later.\n• Bring OpenFolk to this computer: you use OpenFolk already or were invited. Then choose how you get in:\n  – Invitation link: someone sent you a link. An invitation into an account signs this window in (to watch and chat); a setup link or an invitation for a computer lets bots run here too.\n  – QR code from the phone: your phone is signed in already and lets this computer in, with bots of its own running here.\n  – Own relay server: you run one yourself and know its address and password; this window signs in there.\nNot sure? Take “Set up OpenFolk anew”. It can be changed later with “Change setup …” in the menu.',
        setupMethodDone: {
            qr: 'Done: your phone approved this computer. Now step 3.',
            invite: 'Done: the invitation is accepted. Now step 3.',
            password: 'Done: signed in. Now step 3.',
        },
        setupMethodHints: {
            invite: 'For a link you were sent: an invitation into an account signs this window in, a setup link or an invitation for a computer lets bots run here too.',
            password: 'This window signs in at your own relay server: its address (https://…) and the password set when it was set up.',
            qr: 'Your phone is signed in already: it scans the code and connects this computer to your account, with bots of its own running here.',
            local: 'Bots and chat run on this computer. The phone can be added later.',
        },
        setupHelpMachine: 'Bots read and change files only in the folders allowed here and below them. With none chosen each bot works in a folder of its own under {default}.\nAllow only the folders the bots need (your project folder, say), not your whole user folder. This can be changed any time with “Allowed folders …” in the menu.',
        setupHelpAi: 'The bots work with a coding engine, an AI model with its tools. Which one fits:\n• Claude (subscription): you have Claude Pro or Max. A fixed monthly price, use within the limits of the plan. The best choice for coding.\n• Claude (API key): paid by use in the Anthropic Console, without a subscription; the cost grows with the work.\n• Codex (ChatGPT account): you have ChatGPT Plus, Pro or Team.\n• GitHub Copilot: you have Copilot with your GitHub account.\n• Hermes: Hermes Agent with a provider of your choice, installed and set up in a terminal.\n• Without an account: free models through OpenCode. For trying it out; they are weaker than Claude or Codex.\nYour sign-in stays on this computer. Further engines can be connected later in the app.',
        setupAiHints: {
            claude: 'With your Claude Pro or Max subscription; the sign-in opens in the browser.',
            'claude-key': 'Paid by use; you create the key in the Anthropic Console.',
            codex: 'With your ChatGPT account (Plus, Pro, Team); you enter a code in the browser.',
            copilot: 'With your GitHub account and Copilot; you enter a code in the browser.',
            free: 'Free models through OpenCode, without an account: for trying it out, weaker than the paid ones.',
            hermes: 'Hermes Agent with a provider of your choice (OpenRouter, OpenAI, Gemini …); it remembers and writes skills of its own. For the experienced.',
        },
        setupPassword: 'Password',
        setupFailed: 'The backend does not start ({error}). Its log: {log}',
        quitWaitTitle: 'A bot is still working',
        quitWaitText: 'OpenFolk quits as soon as the bots are done.',
        quitWait: 'Wait',
        quitNow: 'Quit now',
        quitCancel: 'Cancel',
        quitWaitUpdateText: 'OpenFolk installs the update as soon as the bots are done. "Cancel" keeps OpenFolk running; the update waits.',
        thisComputer: 'this computer',
        startWithWindows: 'Start with Windows',
        startAtLogin: 'Start at login',
        runWithoutSignIn: 'Run without signing in (for waking)',
        runWithoutSignInFailed: 'The scheduled task could not be changed: {error}',
        runWithoutSignInFailedLinux: 'The service openfolk-backend could not be changed: {error}',
        runWithoutSignInLinger: 'This system does not let your services run without a sign-in. An administrator can allow it once with "sudo loginctl enable-linger {user}"; then switch it on again.',
        runWithoutSignInOn: 'The bots of this computer now run from system start, also without signing in. The relay can wake this computer for routines; set that up on the relay (WAKE_METHOD).',
        quit: 'Quit',
        quitApp: 'Quit OpenFolk',
        hide: 'Hide OpenFolk',
        hideOthers: 'Hide others',
        unhide: 'Show all',
        file: 'File',
        edit: 'Edit',
        undo: 'Undo',
        redo: 'Redo',
        cut: 'Cut',
        copy: 'Copy',
        paste: 'Paste',
        selectAll: 'Select all',
        view: 'View',
        viewMac: 'View',
        reload: 'Reload',
        forceReload: 'Reload without cache',
        resetZoom: 'Actual size',
        zoomIn: 'Zoom in',
        zoomOut: 'Zoom out',
        fullscreen: 'Full screen',
        devTools: 'Developer tools',
        window: 'Window',
        minimize: 'Minimize',
        zoom: 'Zoom',
        help: 'Help',
        go: 'Go',
        palette: 'Command palette …',
        newBot: 'New bot',
        newGroup: 'New group chat',
        searchChat: 'Search in the chat',
        previousChat: 'Previous chat',
        nextChat: 'Next chat',
        back: 'Back',
        forward: 'Forward',
        composer: 'Input field',
        microphone: 'Microphone',
        toggleList: 'Show or hide the chat list',
        settings: 'Settings …',
        shortcuts: 'Keyboard shortcuts',
        about: 'About OpenFolk',
        aboutProfile: 'Profile folder',
        notSetUp: 'not set up',
        invalidAddress: 'Please enter a URL like https://openfolk.example.com.',
        setupTitle: 'Set up OpenFolk',
        setupLabel: 'Address',
        setupConnect: 'Connect',
        setupNoAnswer: 'The relay server does not answer: {error}',
        setupHint: 'OpenFolk {version}',
        checkUpdates: 'Check for updates …',
        autoUpdate: 'Check for updates automatically',
        autoUpdateEnv: 'Check for updates automatically (off: OPENFOLK_NO_UPDATE is set)',
        checkUpdatesTitle: 'Updates',
        updateReadyMenu: 'Restart to update to {version}',
        updateReadyTitle: 'Update ready',
        updateReadyText: 'OpenFolk {version} has been downloaded. Restart now to install it. With "Later" nothing is installed when you quit; the app asks again the next time it starts. A working bot finishes first.',
        updateReadyTextAdmin: 'OpenFolk {version} has been downloaded. Restart now to install it. With "Later" nothing is installed when you quit; the app asks again the next time it starts. A working bot finishes first. Windows asks for administrator rights for the install; the prompt may appear behind other windows. Declined, the update waits for the next start.',
        updateReadyTextQuit: 'OpenFolk {version} has been downloaded. Restart now, or it is installed the next time you quit. A working bot finishes first.',
        installingTitle: 'Installing OpenFolk {version} …',
        installingText: 'Please wait. OpenFolk starts again once the update is installed.',
        installingTextAdmin: 'Please wait. The administrator prompt of Windows may appear behind other windows.',
        updateRestart: 'Restart now',
        updateLater: 'Later',
        updateNone: 'OpenFolk {version} is the latest version.',
        updateDownloading: 'OpenFolk {version} is being downloaded. The app asks to restart once it is ready.',
        updateDownloadingPercent: 'OpenFolk {version} is being downloaded ({percent} %). The app asks to restart once it is ready.',
        updateFailed: 'The update servers could not be reached. Try again later, or download the new version from openfolk.app.\n\nopenfolk.app: {feed}\nGitHub: {github}',
        updateNotHere: 'This build of OpenFolk {version} does not update itself. New versions are on openfolk.app.',
    },
    de: {
        open: 'OpenFolk öffnen',
        changeAddress: 'Einrichtung ändern …',
        foldersMenu: 'Freigegebene Ordner …',
        newWindow: 'Neues Fenster',
        foldersTitle: 'Freigegebene Ordner',
        foldersIntro: 'Bots arbeiten nur in diesen Ordnern und darunter. Ein Bot mit einem Ordner außerhalb wird beim Speichern abgelehnt. Änderungen gelten von selbst.',
        foldersDefault: 'Kein Ordner gewählt: Bots arbeiten in ihrem eigenen Ordner {default}, nicht in deinem ganzen Benutzerordner.',
        foldersDefaultTag: 'Standard',
        foldersLastRemoved: 'Der letzte Ordner lässt sich nicht entfernen: Ohne Auswahl gilt der eigene Ordner {default}.',
        foldersWide: '{folder} ist sehr weit gefasst: Bots könnten dort an allen Dokumenten, Downloads und anderen Dateien arbeiten. Besser nur die Ordner wählen, die sie brauchen.',
        foldersAdd: 'Weiteren Ordner hinzufügen …',
        foldersChoose: 'Anderen Ordner wählen …',
        setupFolderPick: 'Auswählen …',
        foldersRemove: 'Entfernen',
        foldersClose: 'Schließen',
        foldersPickTitle: 'Ordner für Bots wählen',
        foldersEnvWarn: 'Auf diesem Rechner ist die Umgebungsvariable ALLOWED_ROOTS gesetzt ({value}) und geht dieser Liste vor. Entferne die Variable (Windows: Systemeinstellungen, Umgebungsvariablen) und starte die App neu, damit die Liste gilt.',
        foldersSaved: 'Gespeichert. Das Backend startet jetzt neu.',
        foldersWaiting: 'Gespeichert. Ein Bot arbeitet noch: Das Backend startet neu, sobald kein Bot mehr arbeitet, bis dahin gelten die alten Ordner.',
        foldersNotFolder: '{folder} ist kein vorhandener Ordner.',
        foldersBadChars: '{folder} geht nicht: Ein Ordnername darf kein „;“ enthalten.',
        foldersSetupSummary: 'Ordner, in denen Bots arbeiten dürfen',
        folderAllowAsk: 'Bots in diesem Ordner arbeiten lassen?',
        folderAllowDetail: '{folder}\n\nBots dürfen dann Dateien in diesem Ordner und darunter lesen und ändern. Zurücknehmen lässt sich das unter „Freigegebene Ordner …“.',
        folderAllowNew: 'Den Ordner gibt es noch nicht; er wird angelegt.',
        folderAllowYes: 'Ordner freigeben',
        folderAllowNotAbsolute: '{folder} ist kein vollständiger Pfad. Gib den Ordner mit Laufwerk bzw. ab der Wurzel an oder wähle ihn mit „Auswählen“.',
        folderAllowFailed: 'Der Ordner ließ sich nicht anlegen: {error}',
        pairAgain: 'Dieses Fenster neu anmelden',
        setupRelayConfirmText: 'Mit diesem Relay-Server verbinden? Dieser Rechner arbeitet dann für das Konto dort; was seine Bots hier bisher getan haben, bleibt im Profil.',
        setupRelayConfirmYes: 'Ja, verbinden',
        setupRelayConfirmNo: 'Zurück',
        setupLocal: 'Rechner einrichten',
        setupStepTitle: 'Schritt 2: Was möchtest du tun?',
        setupForkNew: 'OpenFolk neu einrichten',
        setupForkNewHint: 'Du fängst neu an: Bots und Chat laufen auf diesem Rechner.',
        setupForkJoin: 'OpenFolk auf diesen Rechner holen',
        setupForkJoinHint: 'Du nutzt OpenFolk schon (Handy, anderer Rechner) oder hast eine Einladung bekommen.',
        setupJoinHow: 'Wie kommst du hinein?',
        setupMachineTitle: 'Schritt 3: Ordner für die Bots',
        setupOtherBackend: 'Auf diesem Rechner läuft schon ein Backend (etwa die Aufgabe „openfolk local“). Hier noch einmal einzurichten startet ein zweites unter demselben Namen. Du brauchst nur das Fenster: Dort meldest du dich mit dem Relay-Passwort oder per QR-Code an.',
        setupWindowOnly: 'Nur als Fenster nutzen',
        setupSigningIn: 'Anmeldung läuft …',
        setupAiTitle: 'Schritt 1: Coding-Engine verbinden',
        setupAiDone: 'Verbunden. Weiter mit Schritt 2.',
        setupAiReady: 'Auf diesem Rechner ist schon eine Coding-Engine verbunden. Weiter mit Schritt 2, oder verbinde eine andere.',
        setupAiChoose: 'Engine wählen',
        setupAiClaude: 'Claude (Abo)',
        setupAiClaudeKey: 'Claude (API-Schlüssel)',
        setupAiCodex: 'Codex (ChatGPT-Konto)',
        setupAiCopilot: 'GitHub Copilot',
        setupAiFree: 'Ohne Konto (kostenlose Modelle)',
        setupAiHermes: 'Hermes (eigener Anbieter)',
        setupHermesInstall: 'Einmal in einem Terminal installieren:',
        setupHermesSetup: 'Dann dort Anbieter, Modell und Schlüssel wählen:',
        setupHermesCheck: 'Erneut prüfen',
        setupHermesMissing: 'Hermes ist noch nicht installiert. Die Seite prüft von selbst.',
        setupHermesNotSet: 'Hermes ist installiert, hat aber noch kein Modell: hermes setup ausführen.',
        setupAiSignIn: { claude: 'Bei Claude anmelden', codex: 'Bei Codex anmelden', copilot: 'Bei Copilot anmelden' },
        setupAiCode: 'Den Code eingeben unter {url}:',
        setupAiBrowser: 'Anmeldung im Browser geöffnet …',
        setupAiSlow: 'Noch nichts angekommen? Zeigt der Browser nach der Anmeldung einen Code statt einer Bestätigung, kam seine Antwort nicht bis zu diesem Rechner: VPN oder Werbeblocker kurz ausschalten und den Knopf noch einmal klicken. Ist Claude Code auf diesem Rechner installiert, reicht auch die Anmeldung dort (claude im Terminal); dieses Fenster bemerkt sie von selbst.',
        setupAiFailed: 'Die Anmeldung hat nicht geklappt: {message}',
        setupAiFetching: '{engine} wird geladen … {percent} %',
        setupAiFetchFailed: 'OpenCode ließ sich nicht laden: {message}',
        setupAiKeyLink: 'API-Schlüssel erstellen',
        setupAiKeyLabel: 'Anthropic-API-Schlüssel',
        setupAiKeySave: 'Prüfen und weiter',
        setupAiTry: 'Kostenlose Modelle, weiter',
        aiKeyEmpty: 'Bitte zuerst den Schlüssel einfügen.',
        aiKeyInvalid: 'Anthropic kennt diesen Schlüssel nicht.',
        aiKeyForbidden: 'Dieser Schlüssel darf die API nicht nutzen (Berechtigungen in der Console prüfen).',
        setupQrShow: 'QR-Code anzeigen',
        setupQrCancel: 'Abbrechen',
        setupQrJoining: 'Freigegeben, der Rechner wird angeschlossen …',
        setupQrFailed: {
            unreachable: 'Der Relay-Server antwortet nicht ({message}). Adresse prüfen.',
            closed: 'Die Verbindung zum Relay-Server ist abgebrochen ({message}). Neuen Code anzeigen.',
            refused: 'Der Relay-Server hat die Anfrage abgelehnt: {message}',
            open: 'Die Antwort vom Handy ließ sich nicht öffnen ({message}). Neuen Code anzeigen.',
            old_app: 'Dein Handy hat ein Gerät angemeldet statt einen Rechner anzuschließen: Sein OpenFolk ist dafür zu alt. Aktualisieren oder den Link aus „Rechner hinzufügen“ nehmen.',
            join: '{message}',
        },
        joinFailed: {
            not_a_link: 'Das ist kein Link. Den ganzen Link kopieren, den du bekommen hast.',
            no_invitation: 'Im Link steckt keine Einladung. Bitte um einen neuen.',
            https: 'Der Relay-Server braucht HTTPS.',
            unreachable: 'Der Relay-Server antwortet nicht: {message}',
            expired: 'Die Einladung ist verbraucht oder abgelaufen (15 Minuten). In der App eine neue erstellen.',
            setup_expired: 'Der Einrichtungslink ist verbraucht, widerrufen oder abgelaufen (7 Tage). Bitte die Person, die ihn geschickt hat, um einen neuen.',
            too_old: 'Der Relay-Server ist zu alt für Einladungen: erst aktualisieren.',
            too_many: 'Zu viele Versuche von dieser Adresse; eine Stunde warten.',
            not_writable: 'Dieser Rechner kann seine Einstellungen nicht schreiben, der Link ist deshalb nicht verbraucht: {message}',
            write_failed: 'Der Link ist verbraucht, aber die Einstellungen ließen sich nicht schreiben: {message}',
        },
        setupLinkTitle: 'OpenFolk einrichten',
        setupLinkConfirm: 'Dieses OpenFolk mit dem Link von {relay} einrichten?',
        setupLinkDetail: 'Dieser Rechner arbeitet dann für dein Konto dort: Deine Bots laufen hier, mit deiner eigenen Claude-Anmeldung, und wer dir den Link geschickt hat, richtet sie ein. Bots und Chats anderer kommen nicht auf diesen Rechner.',
        setupLinkYes: 'Einrichten',
        setupLinkNo: 'Abbrechen',
        setupLinkBots: 'Dieses OpenFolk hat schon eigene Bots. Ein Einrichtungslink ist für ein neues OpenFolk; nutze es weiter wie bisher oder lass dich stattdessen als weiteres Gerät einladen.',
        setupLinkJoined: 'Dieses OpenFolk ist schon mit {relay} verbunden. Trenne es zuerst (Menü Datei) und öffne den Link dann noch einmal.',
        setupLinkFailed: 'Die Einrichtung hat nicht geklappt: {error}',
        disconnect: 'Von {relay} trennen …',
        disconnectConfirm: 'Diesen Rechner von {relay} trennen?',
        disconnectDetail: 'Seine Bots laufen dann nicht mehr hier, und die App startet wieder auf diesem Rechner, ohne sie. Was sie getan haben, bleibt im Profil dieser App.',
        disconnectYes: 'Trennen',
        setupStarting: 'OpenFolk startet …',
        setupTagline: 'Deine KI-Kollegen im Chat: Sie schreiben, recherchieren und bauen für dich.',
        setupMachineHint: 'Du kannst das so lassen: Jeder Bot bekommt dann einen eigenen Ordner.',
        setupReposTitle: 'Schritt 4: Bots für deine Projekte',
        setupReposHint: 'In deinen Ordnern liegen Git-Repos. Jedes angehakte bekommt einen Bot mit dem Namen seines Ordners, der dort mit der Engine aus Schritt 1 arbeitet.',
        setupReposAll: 'Alle',
        setupInviteLabel: 'Einladungslink',
        setupInviteGo: 'Weiter',
        setupInviteEmpty: 'Füge den Link ein, den du bekommen hast.',
        setupMethod: 'Weg wählen',
        setupMethodInvite: 'Einladungslink',
        setupMethodPassword: 'Eigener Relay-Server',
        setupMethodQr: 'QR-Code vom Handy',
        setupMethodLocal: 'Neu einrichten',
        setupHelpLabel: 'Erklärung',
        setupHelpMethod: 'Zwei Wege:\n• OpenFolk neu einrichten: Du fängst neu an. Bots und Chat laufen auf diesem Rechner, ohne Relay-Server; das Handy lässt sich später dazuholen.\n• OpenFolk auf diesen Rechner holen: Du nutzt OpenFolk schon oder wurdest eingeladen. Dann wählst du, wie du hineinkommst:\n  – Einladungslink: Jemand hat dir einen Link geschickt. Eine Einladung in ein Konto meldet dieses Fenster an (ansehen und chatten); ein Einrichtungslink oder eine Einladung für einen Rechner lässt hier auch Bots laufen.\n  – QR-Code vom Handy: Dein Handy ist schon angemeldet und lässt diesen Rechner hinein, mit eigenen Bots, die hier laufen.\n  – Eigener Relay-Server: Du betreibst selbst einen und kennst Adresse und Passwort; dieses Fenster meldet sich dort an.\nUnsicher? Nimm „OpenFolk neu einrichten“. Ändern lässt sich das später im Menü unter „Einrichtung ändern …“.',
        setupMethodDone: {
            qr: 'Erledigt: Dein Handy hat diesen Rechner freigegeben. Jetzt noch Schritt 3.',
            invite: 'Erledigt: Die Einladung ist angenommen. Jetzt noch Schritt 3.',
            password: 'Erledigt: angemeldet. Jetzt noch Schritt 3.',
        },
        setupMethodHints: {
            invite: 'Für einen Link, den du bekommen hast: Eine Einladung in ein Konto meldet dieses Fenster an, ein Einrichtungslink oder eine Einladung für einen Rechner lässt hier auch Bots laufen.',
            password: 'Dieses Fenster meldet sich an deinem eigenen Relay-Server an: seine Adresse (https://…) und das Passwort, das beim Einrichten gesetzt wurde.',
            qr: 'Dein Handy ist schon angemeldet: Es scannt den Code und schließt diesen Rechner an dein Konto an, mit eigenen Bots, die hier laufen.',
            local: 'Bots und Chat laufen auf diesem Rechner. Das Handy lässt sich später dazuholen.',
        },
        setupHelpMachine: 'Bots lesen und ändern Dateien nur in den hier freigegebenen Ordnern und darunter. Ohne Auswahl arbeitet jeder Bot in einem eigenen Ordner unter {default}.\nGib nur die Ordner frei, die die Bots brauchen (etwa deinen Projektordner), nicht den ganzen Benutzerordner. Ändern lässt sich das jederzeit im Menü unter „Freigegebene Ordner …“.',
        setupHelpAi: 'Die Bots arbeiten mit einer Coding-Engine, einem KI-Modell samt Werkzeugen. Welche passt:\n• Claude (Abo): Du hast Claude Pro oder Max. Fester Monatspreis, Nutzung im Rahmen des Abos. Die beste Wahl fürs Programmieren.\n• Claude (API-Schlüssel): Bezahlung je Nutzung über die Anthropic Console, ohne Abo; die Kosten wachsen mit der Arbeit.\n• Codex (ChatGPT-Konto): Du hast ChatGPT Plus, Pro oder Team.\n• GitHub Copilot: Du hast Copilot zu deinem GitHub-Konto.\n• Hermes: Hermes Agent mit einem Anbieter deiner Wahl, installiert und eingerichtet im Terminal.\n• Ohne Konto: kostenlose Modelle über OpenCode. Zum Ausprobieren; sie sind schwächer als Claude oder Codex.\nDie Anmeldung bleibt auf diesem Rechner. Weitere Engines verbindest du später in der App.',
        setupAiHints: {
            claude: 'Mit deinem Claude-Pro- oder -Max-Abo; die Anmeldung öffnet sich im Browser.',
            'claude-key': 'Bezahlung je Nutzung; den Schlüssel erstellst du in der Anthropic Console.',
            codex: 'Mit deinem ChatGPT-Konto (Plus, Pro, Team); den Code gibst du im Browser ein.',
            copilot: 'Mit deinem GitHub-Konto und Copilot; den Code gibst du im Browser ein.',
            free: 'Kostenlose Modelle über OpenCode, ohne Konto: zum Ausprobieren, schwächer als die bezahlten.',
            hermes: 'Hermes Agent mit einem Anbieter deiner Wahl (OpenRouter, OpenAI, Gemini …); merkt sich Dinge und schreibt eigene Skills. Für Fortgeschrittene.',
        },
        setupPassword: 'Passwort',
        setupFailed: 'Das Backend startet nicht ({error}). Sein Log: {log}',
        quitWaitTitle: 'Ein Bot arbeitet noch',
        quitWaitText: 'OpenFolk beendet sich, sobald die Bots fertig sind.',
        quitWait: 'Warten',
        quitNow: 'Jetzt beenden',
        quitCancel: 'Abbrechen',
        quitWaitUpdateText: 'OpenFolk installiert das Update, sobald die Bots fertig sind. „Abbrechen“ lässt OpenFolk weiterlaufen; das Update wartet.',
        thisComputer: 'dieser Rechner',
        startWithWindows: 'Mit Windows starten',
        startAtLogin: 'Beim Anmelden starten',
        runWithoutSignIn: 'Auch ohne Anmeldung laufen (zum Wecken)',
        runWithoutSignInFailed: 'Die geplante Aufgabe ließ sich nicht ändern: {error}',
        runWithoutSignInFailedLinux: 'Der Dienst openfolk-backend ließ sich nicht ändern: {error}',
        runWithoutSignInLinger: 'Dieses System lässt deine Dienste nicht ohne Anmeldung laufen. Ein Administrator erlaubt es einmal mit „sudo loginctl enable-linger {user}“; danach noch einmal einschalten.',
        runWithoutSignInOn: 'Die Bots dieses Rechners laufen jetzt ab dem Systemstart, auch ohne Anmeldung. Das Relay kann den Rechner für Routinen wecken; das wird am Relay eingerichtet (WAKE_METHOD).',
        quit: 'Beenden',
        quitApp: 'OpenFolk beenden',
        hide: 'OpenFolk ausblenden',
        hideOthers: 'Andere ausblenden',
        unhide: 'Alle einblenden',
        file: 'Datei',
        edit: 'Bearbeiten',
        undo: 'Widerrufen',
        redo: 'Wiederholen',
        cut: 'Ausschneiden',
        copy: 'Kopieren',
        paste: 'Einsetzen',
        selectAll: 'Alles auswählen',
        view: 'Ansicht',
        viewMac: 'Darstellung',
        reload: 'Neu laden',
        forceReload: 'Neu laden ohne Cache',
        resetZoom: 'Normale Größe',
        zoomIn: 'Vergrößern',
        zoomOut: 'Verkleinern',
        fullscreen: 'Vollbild',
        devTools: 'Entwicklerwerkzeuge',
        window: 'Fenster',
        minimize: 'Im Dock ablegen',
        zoom: 'Zoomen',
        help: 'Hilfe',
        go: 'Gehe zu',
        palette: 'Befehlspalette …',
        newBot: 'Neuer Bot',
        newGroup: 'Neuer Gruppenchat',
        searchChat: 'Im Chat suchen',
        previousChat: 'Voriger Chat',
        nextChat: 'Nächster Chat',
        back: 'Zurück',
        forward: 'Vor',
        composer: 'Eingabefeld',
        microphone: 'Mikrofon',
        toggleList: 'Chatliste ein- oder ausblenden',
        settings: 'Einstellungen …',
        shortcuts: 'Tastenkürzel',
        about: 'Über OpenFolk',
        aboutProfile: 'Profilordner',
        notSetUp: 'nicht eingerichtet',
        invalidAddress: 'Bitte eine URL wie https://openfolk.example.com eingeben.',
        setupTitle: 'OpenFolk einrichten',
        setupLabel: 'Adresse',
        setupConnect: 'Verbinden',
        setupNoAnswer: 'Der Relay-Server antwortet nicht: {error}',
        setupHint: 'OpenFolk {version}',
        checkUpdates: 'Nach Updates suchen …',
        autoUpdate: 'Automatisch nach Updates suchen',
        autoUpdateEnv: 'Automatisch nach Updates suchen (aus: OPENFOLK_NO_UPDATE ist gesetzt)',
        checkUpdatesTitle: 'Updates',
        updateReadyMenu: 'Neu starten für Version {version}',
        updateReadyTitle: 'Update bereit',
        updateReadyText: 'OpenFolk {version} ist geladen. Jetzt neu starten, um es zu installieren. Mit „Später“ wird beim Beenden nichts installiert; die App fragt beim nächsten Start erneut. Ein arbeitender Bot macht vorher fertig.',
        updateReadyTextAdmin: 'OpenFolk {version} ist geladen. Jetzt neu starten, um es zu installieren. Mit „Später“ wird beim Beenden nichts installiert; die App fragt beim nächsten Start erneut. Ein arbeitender Bot macht vorher fertig. Für die Installation fragt Windows nach Administratorrechten; die Abfrage kann hinter anderen Fenstern erscheinen. Abgelehnt, wartet das Update bis zum nächsten Start.',
        updateReadyTextQuit: 'OpenFolk {version} ist geladen. Jetzt neu starten, oder es wird beim nächsten Beenden installiert. Ein arbeitender Bot macht vorher fertig.',
        installingTitle: 'OpenFolk {version} wird installiert …',
        installingText: 'Bitte warten. OpenFolk startet wieder, sobald das Update installiert ist.',
        installingTextAdmin: 'Bitte warten. Die Abfrage von Windows nach Administratorrechten kann hinter anderen Fenstern erscheinen.',
        updateRestart: 'Jetzt neu starten',
        updateLater: 'Später',
        updateNone: 'OpenFolk {version} ist die aktuelle Version.',
        updateDownloading: 'OpenFolk {version} wird geladen. Die App fragt, ob sie neu starten soll, sobald es fertig ist.',
        updateDownloadingPercent: 'OpenFolk {version} wird geladen ({percent} %). Die App fragt, ob sie neu starten soll, sobald es fertig ist.',
        updateFailed: 'Die Update-Server sind nicht erreichbar. Versuche es später noch einmal oder lade die neue Version auf openfolk.app.\n\nopenfolk.app: {feed}\nGitHub: {github}',
        updateNotHere: 'Dieser Build von OpenFolk {version} aktualisiert sich nicht selbst. Neue Versionen gibt es auf openfolk.app.',
    },
};

/** German for a German operating system, English otherwise (available after app ready). */
// Also the backend's on its first start (backend.js, OPENFOLK_LANGUAGE)
const language = () => (app.getLocale().toLowerCase().startsWith('de') ? 'de' : 'en');
const t = (key) => TEXTS[language()][key] ?? TEXTS.en[key];

/** { autoUpdate (false = no automatic checks; absent = on), mode: 'local' | 'relay', url, localPort, paired (the address this window is signed in at), window: { x, y, width, height } } */
let config = {};
/** The backend of "on this computer"; null in relay mode. */
let backend = null;
/** The stops of backends that ran here: a new one starts only after the last ended, never two on the same data folder. */
let backendStopped = Promise.resolve();

/**
 * Stops the backend of this computer. It is gone from `backend` at once, so nothing reuses one that is ending; a new
 * one waits for `backendStopped` (startLocal).
 */
function stopBackend() {
    if (backend) {
        const old = backend;
        backend = null;
        backendStopped = backendStopped.then(() => old.stop()).catch(() => undefined);
    }
    return backendStopped;
}
let win = null;
/** The setup page is open on top of a working setup ("Change setup"): closing the window without a choice brings the app back. */
let choosing = false;
/**
 * The invitation the setup page's third step ("Set up this computer") joins with, a link with `#join=` or `#setup=`:
 * pasted or scanned in the first step, or asked from the relay by the web app after its sign-in ("machine_own").
 * `signedIn`: the window is signed in at that relay with the right end-to-end key and needs no new pairing link.
 * @type {{ link: string, signedIn: boolean } | null}
 */
let pendingMachine = null;
/**
 * The coding engine connected in the setup page's first step, applied once this computer's backend runs (it writes
 * its own machine settings at its first start, which would replace ours): `engine` claude, codex, copilot or opencode,
 * `key` an Anthropic API key (memory only). Null: nothing chosen here, or a window without a backend of its own.
 * @type {{ engine: string, key?: string } | null}
 */
let engineChoice = null;
/** The sign-in of step 1 runs (local/tools/ai-setup.mjs claude or device), so another tap or quitting ends it. */
let aiLogin = null;
/** End-to-end keys learned at a sign-in (an invitation's link, the web app's key dialog), by the relay's origin: for the backend of the third step. Memory only. */
const machineKeys = new Map();
const originOf = (u) => { try { return new URL(u).origin; } catch { return ''; } };
/** The window's user agent as Electron made it, without our mark. */
let baseAgent = '';
let tray = null;
let quitting = false;

// Electron's login items exist only on Windows and macOS; Linux desktops start what lies in ~/.config/autostart
const AUTOSTART = () => path.join(app.getPath('appData'), 'autostart', 'openfolk.desktop');

function startsAtLogin() {
    if (process.platform !== 'linux') return app.getLoginItemSettings().openAtLogin;
    return fs.existsSync(AUTOSTART());
}

function setStartAtLogin(on) {
    if (process.platform !== 'linux') return app.setLoginItemSettings({ openAtLogin: on });
    if (!on) return fs.rmSync(AUTOSTART(), { force: true });
    fs.mkdirSync(path.dirname(AUTOSTART()), { recursive: true });
    // An AppImage runs from a mount that changes with every start; APPIMAGE names the file itself
    const exe = process.env.APPIMAGE || process.execPath;
    fs.writeFileSync(AUTOSTART(), `[Desktop Entry]\nType=Application\nName=OpenFolk\nExec="${exe}"\nX-GNOME-Autostart-enabled=true\n`);
}

function loadConfig() {
    try { config = JSON.parse(fs.readFileSync(CONFIG(), 'utf8')); } catch { config = {}; }
    // configs written by older versions stored the window bounds under `fenster`
    if (!config.window && config.fenster) config.window = config.fenster;
    delete config.fenster;
    // Configs from before the local mode only had an address
    if (!config.mode && config.url) config.mode = 'relay';
    // `paired` was a yes before the relay could be one on a server: then it meant the embedded one
    if (config.paired === true) config.paired = config.localPort ? `http://127.0.0.1:${config.localPort}/` : '';
    if (process.env.OPENFOLK_URL) Object.assign(config, { mode: 'relay', url: process.env.OPENFOLK_URL });
}

function saveConfig() {
    fs.mkdirSync(path.dirname(CONFIG()), { recursive: true });
    fs.writeFileSync(CONFIG(), JSON.stringify(config, null, 2));
}

/** Only http(s); input without a scheme gets https, the result ends with "/". */
function normalizeAddress(input) {
    let text = String(input || '').trim();
    if (!text) return null;
    if (!/^https?:\/\//i.test(text)) text = 'https://' + text;
    try {
        const u = new URL(text);
        if (!['http:', 'https:'].includes(u.protocol)) return null;
        return u.origin + u.pathname.replace(/\/?$/, '/');
    } catch { return null; }
}

/**
 * Counts the window's page changes. A page decided before an await (a relay's answer, the backend's start) is shown
 * only with the count of that moment, so it never replaces a newer one, e.g. a setup step the user went on to.
 */
let shown = 0;

/** The setup page (with `query`), unless another page came since `since`. */
/** The setup or another relay in the main window: further windows would show a state that is gone, so they close. */
function closeExtras() {
    for (const w of extraWins) if (!w.isDestroyed()) w.destroy();
    extraWins.clear();
}

function showSetup(query = undefined, since = shown) {
    if (!win || since !== shown) return false;
    shown++;
    closeExtras();
    win.loadFile(SETUP, query ? { query } : undefined);
    return true;
}

/** A page of the web app, unless another page came since `since`; null then, else the load's promise. */
function showPage(url, since = shown) {
    if (!win || since !== shown) return null;
    shown++;
    closeExtras();
    return Promise.resolve(win.loadURL(url));
}

function loadWebApp() {
    choosing = false;
    stopQrJoin();
    // The web app tells "on this computer" (it has the menu "Allowed folders …") from a display-only window by this mark
    win.webContents.setUserAgent(config.mode === 'local' ? `${baseAgent} OpenFolkLocal` : baseAgent);
    if (config.mode === 'local') void startLocal();
    else if (config.mode === 'relay' && config.url) {
        const since = shown;
        void relayPage(config.url).then((page) => showPage(page, since), () => showPage(appLink(config.url), since));
    } else showSetup();
}

/**
 * The web app signing in at a relay out of sight while the setup page stays (signInAway): its hidden window, the page
 * it loaded, whether it got signed in, the password typed, and the page count when it began.
 */
let signIn = null;

/**
 * Signs the app in at a relay without leaving the setup page (an invitation into an account, or the address with a
 * password): the web app runs in a hidden window of the same session, so its keys land where the window's web app
 * finds them, and asks the relay for this computer's invitation; the setup page then goes on to step 3. The window
 * shows the web app itself when there is nothing to set up, the user is needed (a refused password, a TOTP code) or
 * the hidden one does not get on (signInDone).
 */
function signInAway(page, since = shown) {
    if (since !== shown) return;
    endSignIn();
    // A relay older than 0.2.0 shows its own page, which knows nothing of the desktop app: in the window as before
    if (!page.startsWith(APP)) return void showPage(page, since);
    const hidden = new BrowserWindow({ show: false, webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
    hidden.webContents.setUserAgent(baseAgent);
    hidden.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    signIn = { win: hidden, page, authed: false, password: pendingPassword, since: shown, timer: setTimeout(() => signInDone(true), 45_000) };
    void Promise.resolve(hidden.loadURL(page)).catch(() => signInDone(true));
}

/** Ends the hidden sign-in, if one runs. */
function endSignIn() {
    if (!signIn) return;
    clearTimeout(signIn.timer);
    const w = signIn.win;
    signIn = null;
    if (!w.isDestroyed()) w.destroy();
}

/** The hidden sign-in is over; `show`: the window shows the web app (signed in by now, or with the page it began with). */
function signInDone(show) {
    if (!signIn) return;
    const { page, authed, password, since } = signIn;
    endSignIn();
    if (!show) return;
    // The password once more for the window's web app, which asks for it as the hidden one did
    if (password && !pendingPassword) pendingPassword = { ...password, until: Date.now() + 120_000 };
    void showPage(authed ? appLink(originOf(config.url)) : page, since);
}

/** The hidden sign-in was refused: the setup page again, step 2 with the method used and the reason below it. */
function signInRefused(message) {
    if (!signIn) return;
    const { since } = signIn;
    endSignIn();
    showSetup({ url: config.url || '', method: signedInWith || 'password', refused: message }, since);
}

/** Whether a request comes from the web app signing in out of sight. */
const fromSignIn = (e) => Boolean(signIn) && e.sender === signIn.win.webContents;

/** Starts the backend (once) and shows the web app for its relay; the first time with a pairing link. */
async function startLocal() {
    showSetup({ starting: '1' });
    const since = shown;
    if (!config.localPort) {
        config.localPort = await freePort();
        saveConfig();
    }
    // One that was stopped a moment ago (another way chosen and back) ends first
    await backendStopped;
    if (!backend) {
        if (!profileRoots().length) {
            // A profile that ran before the folder list let its bots work in the whole user folder (the backend's default
            // without ALLOWED_ROOTS): written down as it was, so no bot is refused after the update; the folders window
            // warns that it is wide. A new profile, or a setup page that sent nothing, gets the own folder.
            if (usedBefore()) setProfileEnv('ALLOWED_ROOTS', os.homedir());
            else writeRoots([]);
        }
        backend = new Backend(config.localPort);
        backend.useTask = Boolean(config.task);
        backend.start();
    }
    if (!(await backend.ready())) {
        showSetup({ error: backend.failure || 'no answer', log: backend.log }, since);
        return;
    }
    if (since !== shown) return;
    if (!(await applyEngine(since)) || since !== shown) return;
    await openApp(since);
}

/**
 * The engine of step 1 goes into the machine settings of the running backend, which reads them at its start, so it
 * restarts (nothing works yet this early). False when it did not come back (the setup page shows why). A setting that
 * fails is no reason to stop: the web app's own sign-in card helps on.
 */
async function applyEngine(since) {
    const choice = engineChoice;
    engineChoice = null;
    if (!choice || !backend) return true;
    await backend.settled();
    const r = await aiSetup(choice.key ? 'key' : `on ${choice.engine}`, { input: choice.key || '' }).done;
    if (!r.ok) return true;
    if ((await backend.restartWhenIdle(12_000, 'desktop app: coding engine connected')) === 'restarted' && !(await backend.ready())) {
        showSetup({ error: backend.failure || 'no answer', log: backend.log }, since);
        return false;
    }
    return true;
}

/** Shows the web app of the backend's relay, signed in; the first time with a pairing link. */
async function openApp(since = shown) {
    if (!backend) return loadWebApp();
    // Signed in at this relay already; a relay claimed from the app or joined by invitation needs a new sign-in
    if (config.paired === backend.url) {
        const loading = showPage(await relayPage(backend.url), since);
        if (!loading) return;
        try { await loading; } catch { /* the page reports it */ }
        // The page may have lost its sign-in, though: up to 0.1.2 it ran at the relay's address, since 0.2.0 at
        // openfolk://app with a storage of its own. Without a device key it would show the sign-in page; a fresh
        // pairing link signs it in again, as on the first start.
        const now = shown;
        if (!(await pageSignedIn(backend.url))) await pairAgain(now);
        return;
    }
    await pairAgain(since);
}

/**
 * Whether the web app in the window holds a device key (or a password still to be exchanged) for this relay; see
 * relayEntry and DEVICE_KEY in webapp/js/core.js. True when that cannot be told, so nothing pairs by mistake.
 */
async function pageSignedIn(relay) {
    let origin;
    try { origin = new URL(relay).origin; } catch { return true; }
    try {
        // The web app of an old relay keeps its keys without a relay's scope (webapp/js/core.js, relayScope)
        if (!win.webContents.getURL().startsWith(APP)) {
            return Boolean(await win.webContents.executeJavaScript("Boolean(localStorage.getItem('openfolk-device') || localStorage.getItem('openfolk-token'))"));
        }
        return Boolean(await win.webContents.executeJavaScript(`(() => {
            try {
                const list = JSON.parse(localStorage.getItem('openfolk-relays') || '[]');
                const entry = Array.isArray(list) ? list.find((r) => r && r.url === ${JSON.stringify(origin)}) : null;
                if (!entry) return false;
                return Boolean(localStorage.getItem('openfolk-device' + entry.scope) || localStorage.getItem('openfolk-token' + entry.scope));
            } catch { return true; }
        })()`));
    } catch {
        return true;
    }
}

/** Loads the web app with a fresh pairing link, which signs this window in and hands it the end-to-end key. */
async function pairAgain(since = shown) {
    if (!backend) return;
    try {
        const link = await relayPage(await backend.pairingUrl());
        // Already on that page, the link would only change what follows '#', and the web app reads the pairing link
        // when it starts: through a blank page it loads anew
        if (!win.webContents.getURL().startsWith('file:')) {
            const blank = showPage('about:blank', since);
            if (!blank) return;
            await blank.catch(() => undefined);
            since = shown;
        }
        if (!showPage(link, since)) return;
        config.paired = backend.url;
        saveConfig();
    } catch (e) {
        showSetup({ error: e.message, log: backend.log }, since);
    }
}

/**
 * Joins this computer to a relay with the invitation from "Add machine" (pasted or received by QR code) and starts the
 * backend against it; the window then signs itself in with a pairing link from that backend (startLocal).
 */
async function joinWith(link, signedIn = false) {
    stopQrJoin();
    const r = await joinServer(link);
    if (!r.ok) {
        const text = TEXTS[language()].joinFailed[r.error] ?? TEXTS.en.joinFailed[r.error];
        return { error: text ? text.replace('{message}', r.message || '') : r.message || r.error };
    }
    // A backend of "on this computer" still runs against the embedded relay: start it anew with the new .env
    await stopBackend();
    config.mode = 'local';
    // A window signed in at that relay already keeps its sign-in; otherwise the backend's pairing link signs it in
    config.paired = signedIn ? remoteUrl() : '';
    saveConfig();
    createMenu();
    loadWebApp();
    return { machine: r.machine };
}

/** A link that joins a computer (`#join=` from "Add machine", `#setup=` from a setup link), also inside a pasted command; '' otherwise. */
function machineLinkOf(text) {
    try {
        const u = new URL(String(text || '').match(/https?:\/\/[^\s"'“”]+/)?.[0] ?? '');
        const p = new URLSearchParams(u.hash.slice(1));
        if (p.get('join') || p.get('setup')) return u.href;
    } catch { /* not an address */ }
    return '';
}

/** The third step of the setup: the page asks for the folders, then joins with `link`. */
/** How the window signed in last (the setup page shows it as step 2 above step 3): invite, password or qr. */
let signedInWith = '';

function offerMachine(link, signedIn) {
    pendingMachine = { link, signedIn };
    stopQrJoin();
    endSignIn();
    const since = shown;
    // A backend of a working copy runs here already: step 3 says so and offers the window alone (2026-12-06)
    void otherBackendHere().then((other) => showSetup({ step: 'machine', method: signedInWith, ...(other ? { other: '1' } : {}) }, since));
}

/**
 * The setup link inside `openfolk://setup?link=…` (the button on the relay's page for a setup link) or a setup link
 * itself (`https://relay/#setup=…`); '' for anything else.
 */
function setupLinkOf(arg) {
    try {
        const u = new URL(String(arg || ''));
        if (u.protocol === 'openfolk:' && u.hostname === 'setup') return setupLinkOf(u.searchParams.get('link') || '');
        if ((u.protocol === 'https:' || u.protocol === 'http:') && new URLSearchParams(u.hash.slice(1)).get('setup')) return u.href;
    } catch { /* not an address */ }
    return '';
}

/** A pairing link (`https://relay/#pair=…&e2e=…`, also an invitation into an account) itself; '' for anything else. */
function pairingLinkOf(text) {
    try {
        const u = new URL(String(text || '').trim());
        if ((u.protocol === 'https:' || u.protocol === 'http:') && new URLSearchParams(u.hash.slice(1)).get('pair')) return u.href;
    } catch { /* not an address */ }
    return '';
}

/** The profile has bots of its own from "on this computer": a setup link must not put them aside unasked. */
function hasOwnBots() {
    try {
        const list = JSON.parse(fs.readFileSync(path.join(dataDir(), 'accounts', 'main', 'bots.json'), 'utf8'));
        return Array.isArray(list) && list.length > 0;
    } catch { return false; }
}

/** Why this OpenFolk cannot take a setup link; '' when it can. A setup link is for an OpenFolk that is new. */
function setupBlocked(link) {
    const relay = remoteUrl();
    if (relay) return t('setupLinkJoined').replace('{relay}', new URL(relay).host);
    if (hasOwnBots()) return t('setupLinkBots');
    return link ? '' : t('invalidAddress');
}

let setupRunning = false;
/** A setup link from the browser: asked once, then joined like an invitation (the relay binds the machine). */
async function openSetupLink(link) {
    if (!link || setupRunning || !win) return;
    show();
    const title = t('setupLinkTitle');
    const blocked = setupBlocked(link);
    if (blocked) {
        await dialog.showMessageBox(win, { type: 'info', title, message: blocked });
        return;
    }
    const { response } = await dialog.showMessageBox(win, {
        type: 'question', title, message: t('setupLinkConfirm').replace('{relay}', new URL(link).host), detail: t('setupLinkDetail'),
        buttons: [t('setupLinkYes'), t('setupLinkNo')], defaultId: 0, cancelId: 1,
    });
    if (response !== 0) return;
    setupRunning = true;
    try {
        const r = await joinWith(link);
        if (r.error) await dialog.showMessageBox(win, { type: 'error', title, message: t('setupLinkFailed').replace('{error}', r.error) });
    } finally {
        setupRunning = false;
    }
}

/**
 * The way back from a relay this computer joined (by invitation or setup link): the backend lets go of it and the app
 * runs "on this computer" again. The profile keeps what the bots did; the relay's owner removes the machine there.
 */
async function disconnectRelay() {
    const relay = remoteUrl();
    if (!relay) return;
    const host = new URL(relay).host;
    const { response } = await dialog.showMessageBox(win, {
        type: 'question', title: 'OpenFolk', message: t('disconnectConfirm').replace('{relay}', host), detail: t('disconnectDetail'),
        buttons: [t('disconnectYes'), t('setupLinkNo')], defaultId: 1, cancelId: 1,
    });
    if (response !== 0) return;
    await stopBackend();
    // The embedded relay takes its own token and key from the data folder again
    for (const key of ['RELAY_URL', 'AGENT_TOKEN', 'E2E_KEY', 'MACHINE_NAME']) setProfileEnv(key, '');
    config.mode = 'local';
    config.paired = '';
    saveConfig();
    createMenu();
    loadWebApp();
}

const disconnectItem = () => (config.mode === 'local' && remoteUrl()
    ? [{ label: t('disconnect').replace('{relay}', new URL(remoteUrl()).host), click: () => void disconnectRelay() }] : []);

/** The window signed itself in at a relay with a pairing link in its address: remembered, so the next start needs no new one. */
function notePairing(url) {
    if (config.mode !== 'local' || !url.startsWith(APP)) return;
    const params = new URLSearchParams(url.split('#')[1] || '');
    const relay = params.get('relay');
    if (!params.get('pair') || !relay || !/^https?:\/\//.test(relay)) return;
    const paired = relay.replace(/\/?$/, '/');
    if (config.paired === paired) return;
    config.paired = paired;
    saveConfig();
}

/** The window's bounds moved onto a display that exists now (see window-bounds.js). */
function onScreen(bounds) {
    if (!screen) return bounds;
    return visibleBounds(bounds, screen.getAllDisplays().map((d) => d.workArea), screen.getPrimaryDisplay().workArea);
}

/** A display that goes away or changes (resolution, scaling) while the app runs takes the window along. */
function watchDisplays() {
    if (!screen) return;
    const check = () => {
        if (!win || win.isDestroyed() || win.isMaximized() || win.isFullScreen()) return;
        const now = win.getBounds();
        const fit = onScreen(now);
        if (fit.x !== now.x || fit.y !== now.y || fit.width !== now.width || fit.height !== now.height) win.setBounds(fit);
    };
    screen.on('display-removed', check);
    screen.on('display-metrics-changed', check);
}

function createWindow() {
    const bounds = onScreen({ width: 1100, height: 800, ...config.window });
    win = new BrowserWindow({
        width: bounds.width,
        height: bounds.height,
        x: bounds.x,
        y: bounds.y,
        minWidth: 360,
        minHeight: 500,
        title: 'OpenFolk',
        icon: path.join(__dirname, 'build', 'icon.png'),
        backgroundColor: '#111b21',
        autoHideMenuBar: true,
        show: false,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            spellcheck: true,
            // Chromium's PDF viewer, for a PDF attachment shown in the app (webapp/js/media.js)
            plugins: true,
        },
    });

    baseAgent = win.webContents.userAgent;
    win.once('ready-to-show', () => win.show());
    win.on('resize', rememberBounds);
    win.on('move', rememberBounds);
    // Closing only hides the window (like messengers do); the app quits via the tray menu, Ctrl+Q or Cmd+Q
    win.on('close', (e) => {
        if (quitting) return;
        e.preventDefault();
        win.hide();
        if (choosing) loadWebApp();
    });
    win.on('closed', () => { win = null; });
    watchZoom(win);

    // Links to other sites (files, docs) open in the default browser, not in the app
    win.webContents.setWindowOpenHandler(({ url }) => {
        shell.openExternal(url);
        return { action: 'deny' };
    });
    win.webContents.on('will-navigate', (e, url) => {
        if (url.startsWith('file://') || url.startsWith(APP)) return;
        // A setup link pasted into the web app ("Add", the sign-in's address field): asked like one from the browser
        const setup = setupLinkOf(url);
        if (setup) {
            e.preventDefault();
            void openSetupLink(setup);
            return;
        }
        // The page of a relay before 0.2.0 reloads itself, e.g. after the sign-in
        try { if (oldRelays.has(new URL(url).origin)) return; } catch { /* no address */ }
        e.preventDefault();
        shell.openExternal(url);
    });
    // The web app follows its backend to a relay claimed from the app: it puts that relay's pairing link into its
    // address and loads again (webapp/js/relays.js), which is no will-navigate; both events carry the address with '#'
    win.webContents.on('did-navigate', (e, url) => notePairing(url));
    win.webContents.on('did-navigate-in-page', (e, url) => notePairing(url));
    win.webContents.on('did-fail-load', (e, code, text, url) => {
        if (code === -3 || !url || url.startsWith('file://')) return; // -3 = aborted (own navigation)
        showSetup({ error: `${text} (${code})`, url: config.url || '', ...(backend ? { log: backend.log } : {}) });
    });

    loadWebApp();
}

// Chromium keeps a zoom level per origin and only until quit; the app keeps one level for every page it shows
// (openfolk://app, a relay's page, the setup page) and across starts. Steps of 0.5 like the browser's own (about 10 %).
const ZOOM_MIN = -3;
const ZOOM_MAX = 4.5;
function setZoom(level) {
    config.zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, level));
    saveConfig();
    for (const w of [win, foldersWin, ...extraWins]) if (w) w.webContents.setZoomLevel(config.zoom);
    showZoomBadge(BrowserWindow.getFocusedWindow() || win);
}

/** The zoom level in percent, as Chromium maps a level: each step of 1 is a factor of 1.2. */
const zoomPercent = (level) => Math.round(Math.pow(1.2, level || 0) * 100);

/**
 * Shows the new zoom level for a moment in the top right corner of the window, like the browser's own bubble. Works on
 * every page the window shows (web app, a relay's page, the setup page): built through the CSSOM, which the pages'
 * style-src 'self' allows, and sized against the zoom so it keeps its size.
 */
function showZoomBadge(w) {
    if (!w || w.isDestroyed()) return;
    const text = `Zoom ${zoomPercent(config.zoom)} %`;
    const scale = 1 / Math.pow(1.2, config.zoom || 0);
    w.webContents.executeJavaScript(`(() => {
        let b = document.getElementById('openfolk-zoom-badge');
        if (!b) {
            b = document.createElement('div');
            b.id = 'openfolk-zoom-badge';
            b.setAttribute('role', 'status');
            const s = b.style;
            s.position = 'fixed'; s.top = '12px'; s.right = '12px'; s.zIndex = '2147483647'; s.pointerEvents = 'none';
            s.padding = '6px 12px'; s.borderRadius = '8px'; s.background = 'rgba(20, 24, 32, .88)'; s.color = '#fff';
            s.font = '600 13px system-ui, sans-serif'; s.boxShadow = '0 4px 14px rgba(0, 0, 0, .25)'; s.transformOrigin = 'top right';
            s.transition = 'opacity .2s';
            document.body.appendChild(b);
        }
        b.textContent = ${JSON.stringify(text)};
        b.style.transform = 'scale(${scale})';
        b.style.opacity = '1';
        clearTimeout(window.__openfolkZoomBadge);
        window.__openfolkZoomBadge = setTimeout(() => { b.style.opacity = '0'; }, 1500);
    })()`).catch(() => {});
}
const zoomBy = (step) => setZoom((config.zoom || 0) + step);

/** Ctrl and + / - / 0 in every keyboard layout and on the number pad, Ctrl and the mouse wheel; Cmd on the Mac. */
function watchZoom(w) {
    w.webContents.on('did-finish-load', () => w.webContents.setZoomLevel(config.zoom || 0));
    w.webContents.on('zoom-changed', (e, direction) => zoomBy(direction === 'in' ? 0.5 : -0.5));
    w.webContents.on('before-input-event', (e, input) => {
        if (input.type !== 'keyDown' || input.alt || !(MAC ? input.meta : input.control)) return;
        const key = input.code === 'NumpadAdd' ? '+' : input.code === 'NumpadSubtract' ? '-' : input.code === 'Numpad0' ? '0' : input.key;
        if (key === '+' || key === '=') zoomBy(0.5);
        else if (key === '-') zoomBy(-0.5);
        else if (key === '0') setZoom(0);
        else return;
        e.preventDefault();
    });
}

let boundsTimer = null;
function rememberBounds() {
    if (!win || win.isMinimized() || win.isMaximized() || win.isFullScreen()) return;
    clearTimeout(boundsTimer);
    boundsTimer = setTimeout(() => {
        config.window = win.getBounds();
        saveConfig();
    }, 500);
}

function show() {
    if (!win) return createWindow();
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
}

/**
 * Further windows of the web app ("New window"): the same page in the same session, so they are signed in like the
 * main window, each with a chat list and a chat of its own. The main window stays the one for the tray, the setup,
 * updates and setup links; these only show the web app and close for good. Notifications come through push, not per
 * window, so a second window does not double them.
 * @type {Set<BrowserWindow>}
 */
const extraWins = new Set();

/** The address the main window shows the web app at, without its fragment (a pairing link works once); '' while it shows none. */
function webAppAddress() {
    const url = win && !win.isDestroyed() ? win.webContents.getURL() : '';
    if (!url.startsWith(APP) && !/^https?:\/\//.test(url)) return '';
    return url.split('#')[0];
}

/** Opens a further window of the web app beside the focused one; nothing while the main window shows the setup. */
function newWindow() {
    const url = webAppAddress();
    if (!url) return show();
    const from = BrowserWindow.getFocusedWindow() || win;
    const b = from.getBounds();
    const bounds = onScreen({ width: b.width, height: b.height, x: b.x + 32, y: b.y + 32 });
    const w = new BrowserWindow({
        ...bounds,
        minWidth: 360,
        minHeight: 500,
        title: 'OpenFolk',
        icon: path.join(__dirname, 'build', 'icon.png'),
        backgroundColor: '#111b21',
        autoHideMenuBar: true,
        show: false,
        webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true, plugins: true },
    });
    extraWins.add(w);
    w.on('closed', () => extraWins.delete(w));
    w.once('ready-to-show', () => w.show());
    watchZoom(w);
    w.webContents.setUserAgent(win.webContents.getUserAgent());
    w.webContents.setWindowOpenHandler(({ url: u }) => {
        shell.openExternal(u);
        return { action: 'deny' };
    });
    // Its own page only; anything else goes to the browser (a setup link belongs to the main window)
    w.webContents.on('will-navigate', (e, u) => {
        if (u.startsWith(APP) || u.split('#')[0] === url) return;
        e.preventDefault();
        const setup = setupLinkOf(u);
        if (setup) {
            show();
            void openSetupLink(setup);
        } else shell.openExternal(u);
    });
    void w.loadURL(url);
    return w;
}

/** The small window for the folders bots may work in; the main window stays where it is. */
let foldersWin = null;
function openFolders() {
    if (foldersWin) {
        foldersWin.show();
        foldersWin.focus();
        return;
    }
    foldersWin = new BrowserWindow({
        width: 620, height: 560, minWidth: 420, minHeight: 420, parent: win || undefined,
        title: t('foldersTitle'), icon: path.join(__dirname, 'build', 'icon.png'), backgroundColor: '#111b21', autoHideMenuBar: true,
        webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    foldersWin.removeMenu();
    foldersWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    foldersWin.loadFile(FOLDERS);
    foldersWin.on('closed', () => { foldersWin = null; });
    watchZoom(foldersWin);
}

/** Only the backend of "on this computer" has folders to choose; with a server in the browser's place they belong to its machines. */
const foldersItem = () => (config.mode === 'local' ? [{ label: t('foldersMenu'), click: openFolders }] : []);

/**
 * The folders for ALLOWED_ROOTS: existing folders, no ";" (it separates them), no duplicates.
 * @returns {{ roots: string[] } | { error: string }}
 */
function checkRoots(list) {
    const roots = [];
    for (const raw of Array.isArray(list) ? list : []) {
        const folder = String(raw || '').trim();
        if (!folder) continue;
        if (folder.includes(';')) return { error: t('foldersBadChars').replace('{folder}', folder) };
        let isDir = false;
        try { isDir = path.isAbsolute(folder) && fs.statSync(folder).isDirectory(); } catch { /* not there */ }
        if (!isDir) return { error: t('foldersNotFolder').replace('{folder}', folder) };
        if (!roots.includes(folder)) roots.push(folder);
    }
    return { roots };
}

/**
 * The folders for ALLOWED_ROOTS, never none: bots without a choice work in their own folder (created here), where the
 * backend's own default would be the whole user folder.
 */
/** The profile's backend has run before: its data folder holds something. */
function usedBefore() {
    try { return fs.readdirSync(dataDir()).length > 0; } catch { return false; }
}

function writeRoots(roots) {
    const list = roots.length ? roots : [DEFAULT_ROOT()];
    if (!roots.length) fs.mkdirSync(list[0], { recursive: true });
    setProfileEnv('ALLOWED_ROOTS', list.join(';'));
}

/**
 * Step 4 of the setup page: the repos ticked there, for the backend to make a bot each at its next start
 * (local/src/setup-bots.ts). Only folders inside `roots`, the folders the bots may work in.
 */
function writeSetupBots(repos, roots) {
    const plain = (p) => (process.platform === 'linux' ? path.resolve(p) : path.resolve(p).toLowerCase());
    const inside = (p) => roots.some((r) => { const rel = path.relative(plain(r), plain(p)); return !rel.startsWith('..') && !path.isAbsolute(rel); });
    const list = (Array.isArray(repos) ? repos : []).filter((r) => typeof r === 'string' && path.isAbsolute(r) && fs.existsSync(r) && inside(r)).slice(0, 50);
    if (!list.length) return;
    fs.mkdirSync(dataDir(), { recursive: true });
    fs.writeFileSync(path.join(dataDir(), 'setup-bots.json'), JSON.stringify(list));
}

function changeAddress() {
    show();
    choosing = Boolean(config.mode);
    pendingMachine = null;
    endSignIn();
    showSetup({ url: config.url || '', choose: '1' });
}

function quit() {
    quitting = true;
    app.quit();
}

/** The settings of the app's own page show the update too (webapp/js/settings.js). */
function sendUpdateState() {
    if (win && !win.isDestroyed() && win.webContents.getURL().startsWith(APP)) win.webContents.send('update-state', updateState());
}

/** "Run without signing in": Windows or Linux (task.js), the backend in the app, and a relay on a server that can wake this computer. */
const taskOffered = () => task.available() && config.mode === 'local' && Boolean(remoteUrl());

const taskItem = () => (taskOffered() ? [{ label: t('runWithoutSignIn'), type: 'checkbox', checked: Boolean(config.task), click: (m) => void switchTask(m.checked) }] : []);

/**
 * Hands the backend to the scheduled task or takes it back. Our own backend ends first, so the two never run against
 * the same data; if the task cannot be changed, the backend runs as before.
 */
async function switchTask(on) {
    const refresh = () => {
        createMenu();
    };
    if (on && backend?.child) await backend.stop();
    const error = await task.setTask(on, root(), app.getPath('userData'));
    if (!error) {
        config.task = on;
        saveConfig();
    }
    if (backend) {
        backend.stopping = false;
        backend.useTask = Boolean(config.task);
        if (!backend.useTask && !backend.child) backend.start();
    }
    refresh();
    if (error) {
        const message = error === 'linger' ? t('runWithoutSignInLinger').replace('{user}', os.userInfo().username)
            : t(process.platform === 'linux' ? 'runWithoutSignInFailedLinux' : 'runWithoutSignInFailed').replace('{error}', error);
        dialog.showMessageBox(win, { type: 'warning', title: 'OpenFolk', message });
        return;
    }
    if (on) dialog.showMessageBox(win, { type: 'info', title: 'OpenFolk', message: t('runWithoutSignInOn') });
    // The window waits for the backend that runs now (the task's, or ours again)
    if (win && config.mode === 'local') void startLocal();
}

const trayMenu = () => Menu.buildFromTemplate([
    // "Change setup" stays in the File menu (the app menu on the Mac): rarely needed, not a tray action
    { label: t('open'), click: show },
    { label: t('newWindow'), click: newWindow },
    ...foldersItem(),
    ...(config.mode === 'local' ? [{ label: t('pairAgain'), click: () => { show(); void pairAgain(); } }] : []),
    ...disconnectItem(),
    { type: 'separator' },
    { label: t(process.platform === 'win32' ? 'startWithWindows' : 'startAtLogin'), type: 'checkbox', checked: startsAtLogin(), click: (m) => setStartAtLogin(m.checked) },
    ...taskItem(),
    ...updateMenuItems(),
    { type: 'separator' },
    { label: t('quit'), click: quit },
]);

function createTray() {
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'build', 'tray.png')).resize({ width: 16, height: 16 }));
    tray.setToolTip('OpenFolk');
    tray.setContextMenu(trayMenu());
    tray.on('click', show);
    tray.on('right-click', () => tray.setContextMenu(trayMenu()));
}

const about = () => dialog.showMessageBox(win, { title: 'OpenFolk', message: `OpenFolk ${app.getVersion()}`, detail: `Server: ${config.mode === 'local' ? t('thisComputer') : config.url || t('notSetUp')}\n${t('aboutProfile')}: ${app.getPath('userData')}\nZoom: ${zoomPercent(config.zoom)} %\nElectron ${process.versions.electron}` });

const viewMenu = (label) => ({
    label,
    submenu: [
        { role: 'reload', label: t('reload') },
        { role: 'forceReload', label: t('forceReload') },
        { type: 'separator' },
        // The keys themselves go through watchZoom (the roles' Ctrl+Plus misses the + key of a German keyboard)
        { label: t('resetZoom'), accelerator: 'CmdOrCtrl+0', registerAccelerator: false, click: () => setZoom(0) },
        { label: t('zoomIn'), accelerator: 'CmdOrCtrl+Plus', registerAccelerator: false, click: () => zoomBy(0.5) },
        { label: t('zoomOut'), accelerator: 'CmdOrCtrl+-', registerAccelerator: false, click: () => zoomBy(-0.5) },
        { type: 'separator' },
        { role: 'togglefullscreen', label: t('fullscreen') },
        { role: 'toggleDevTools', label: t('devTools') },
    ],
});

/**
 * A command of the web app's keyboard shortcuts (webapp/js/palette.js): the page runs it as if the keys were pressed.
 * The keys themselves reach the page (registerAccelerator: false), so a shortcut does not run twice; the menu shows them.
 */
function pageCommand(command) {
    const front = BrowserWindow.getFocusedWindow();
    const target = front && extraWins.has(front) ? front : win;
    if (target === win) show();
    if (target) target.webContents.executeJavaScript(`document.dispatchEvent(new CustomEvent('openfolk:command', { detail: ${JSON.stringify(command)} }))`).catch(() => undefined);
}

/**
 * The keys the user gave the commands in the web app's settings (palette.js), as accelerators; until the page told us,
 * the defaults of the menu. Shown only: the page itself handles the keys (registerAccelerator false).
 * @type {Record<string, string> | null}
 */
let pageKeys = null;

/** A combination of the web app (`mod`, `ctrl`, `alt`, `shift` and a key) as an Electron accelerator, or '' if none fits. */
function acceleratorOf(combo) {
    if (!Array.isArray(combo) || !combo.length || combo.length > 5) return '';
    const MODS = { mod: 'CmdOrCtrl', ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift' };
    const KEYS = { ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', '+': 'Plus', ' ': 'Space' };
    const parts = combo.map((k, i) => (i < combo.length - 1 ? MODS[k] : KEYS[k] || (String(k).length === 1 ? String(k).toUpperCase() : String(k))));
    return parts.every((p) => typeof p === 'string' && /^[\w[\]\\,./;'`=\-]+$/.test(p)) ? parts.join('+') : '';
}

/** The page's keys arrived: the menus show them from now on. */
function setPageKeys(map) {
    if (!map || typeof map !== 'object') return;
    pageKeys = {};
    for (const [id, combo] of Object.entries(map).slice(0, 200)) if (/^\w{1,40}$/.test(id)) pageKeys[id] = acceleratorOf(combo);
    createMenu();
}

const pageItem = (label, command, accelerator) => {
    const shown = pageKeys ? pageKeys[command] || undefined : accelerator;
    return { label, accelerator: shown, registerAccelerator: false, click: () => pageCommand(command) };
};

/** The web app's shortcuts as a menu; the zoom keys (Ctrl and + / - / 0) stay the View menu's. On the Mac the settings are in the app menu. */
const goMenu = () => ({
    label: t('go'),
    submenu: [
        pageItem(t('palette'), 'palette', 'CmdOrCtrl+K'),
        { type: 'separator' },
        pageItem(t('newBot'), 'newBot', 'CmdOrCtrl+N'),
        pageItem(t('newGroup'), 'newGroup', 'CmdOrCtrl+Shift+N'),
        { type: 'separator' },
        pageItem(t('previousChat'), 'previous', 'Alt+Up'),
        pageItem(t('nextChat'), 'next', 'Alt+Down'),
        pageItem(t('back'), 'back', 'CmdOrCtrl+['),
        pageItem(t('forward'), 'forward', 'CmdOrCtrl+]'),
        pageItem(t('searchChat'), 'search', 'CmdOrCtrl+F'),
        pageItem(t('composer'), 'composer', 'CmdOrCtrl+I'),
        pageItem(t('microphone'), 'mic'),
        pageItem(t('toggleList'), 'sidebar', 'CmdOrCtrl+B'),
        { type: 'separator' },
        ...(MAC ? [] : [pageItem(t('settings'), 'settings', 'CmdOrCtrl+,')]),
        pageItem(t('shortcuts'), 'shortcuts', 'CmdOrCtrl+/'),
    ],
});

/** The Mac's menu bar: app menu with start at login, Edit (copy and paste need it there), View, Go, Window. */
function createMacMenu() {
    Menu.setApplicationMenu(Menu.buildFromTemplate([
        {
            label: app.name,
            submenu: [
                { label: t('about'), click: about },
                ...updateMenuItems(),
                { type: 'separator' },
                pageItem(t('settings'), 'settings', 'Cmd+,'),
                { type: 'separator' },
                { label: t('changeAddress'), click: changeAddress },
                ...foldersItem(),
                ...disconnectItem(),
                { type: 'separator' },
                { label: t('startAtLogin'), type: 'checkbox', checked: startsAtLogin(), click: (m) => setStartAtLogin(m.checked) },
                { type: 'separator' },
                { role: 'hide', label: t('hide') },
                { role: 'hideOthers', label: t('hideOthers') },
                { role: 'unhide', label: t('unhide') },
                { type: 'separator' },
                { role: 'quit', label: t('quitApp') },
            ],
        },
        {
            label: t('edit'),
            submenu: [
                { role: 'undo', label: t('undo') },
                { role: 'redo', label: t('redo') },
                { type: 'separator' },
                { role: 'cut', label: t('cut') },
                { role: 'copy', label: t('copy') },
                { role: 'paste', label: t('paste') },
                { role: 'selectAll', label: t('selectAll') },
            ],
        },
        viewMenu(t('viewMac')),
        goMenu(),
        {
            label: t('window'),
            role: 'window',
            submenu: [
                { label: t('newWindow'), accelerator: 'CmdOrCtrl+Alt+N', click: newWindow },
                { role: 'minimize', label: t('minimize') },
                { role: 'zoom', label: t('zoom') },
                { type: 'separator' },
                { label: 'OpenFolk', click: show },
                { label: t('pairAgain'), click: () => { show(); void pairAgain(); }, enabled: config.mode === 'local' },
            ],
        },
    ]));
}

/** The application menu and the tray's: both follow the mode and the relay address, so they are rebuilt together (#60). */
/**
 * "New window" on a right-click on the app's icon in the taskbar (Windows: a task of the jump list, which starts the
 * app with --new-window and so lands in second-instance) or the Dock (macOS); in the user's language, so again with
 * every menu. Linux taskbars have no such menu Electron could fill.
 */
function taskbarMenus() {
    if (process.platform === 'win32') {
        const args = app.isPackaged ? '--new-window' : `"${app.getAppPath()}" --new-window`;
        app.setUserTasks([{ program: process.execPath, arguments: args, iconPath: process.execPath, iconIndex: 0, title: t('newWindow'), description: t('newWindow') }]);
    } else if (MAC && app.dock) {
        app.dock.setMenu(Menu.buildFromTemplate([{ label: t('newWindow'), click: newWindow }]));
    }
}

function createMenu() {
    if (tray) tray.setContextMenu(trayMenu());
    taskbarMenus();
    if (MAC) return createMacMenu();
    Menu.setApplicationMenu(Menu.buildFromTemplate([
        {
            label: t('file'),
            submenu: [
                { label: t('newWindow'), accelerator: 'CmdOrCtrl+Alt+N', click: newWindow },
                { type: 'separator' },
                { label: t('changeAddress'), click: changeAddress },
                ...foldersItem(),
                ...disconnectItem(),
                ...(taskOffered() ? [{ type: 'separator' }, ...taskItem()] : []),
                { type: 'separator' },
                { label: t('quit'), accelerator: 'Ctrl+Q', click: quit },
            ],
        },
        viewMenu(t('view')),
        goMenu(),
        {
            label: t('help'),
            submenu: [
                ...updateMenuItems(),
                { type: 'separator' },
                { label: t('about'), click: about },
            ],
        },
    ]));
}

// Tests (scripts/desktop-smoke.mjs) run with a profile of their own, never the user's
if (process.env.OPENFOLK_USER_DATA) app.setPath('userData', process.env.OPENFOLK_USER_DATA);

// openfolk:// links from the browser (the button on a relay's page for a setup link) start this app. Inside the app
// the same scheme serves the web app (serveWebApp); only links from outside come through the system. A test run keeps
// the system's registration (the installed app's) as it is.
if (!process.env.OPENFOLK_USER_DATA) {
    if (process.defaultApp) {
        if (process.argv[1]) app.setAsDefaultProtocolClient('openfolk', process.execPath, [path.resolve(process.argv[1])]);
    } else {
        app.setAsDefaultProtocolClient('openfolk');
    }
}

/** A setup link that came before the window was there (macOS hands it over before ready, the others in argv). */
let pendingSetupLink = process.argv.map(setupLinkOf).find(Boolean) || '';

// A second start only brings the existing window to the front; Windows and Linux hand a link over this way.
// `--quit` instead quits the running app the way the tray menu does (bots finish first), and never starts one:
// scripts/desktop-install.mjs uses it before installing over the app.
const quitRequest = process.argv.includes('--quit');
if (!app.requestSingleInstanceLock() || quitRequest) {
    app.quit();
} else {
    app.on('second-instance', (e, argv) => {
        if (argv.includes('--quit')) {
            app.quit();
            return;
        }
        // The task "New window" of the taskbar's jump list
        if (argv.includes('--new-window')) {
            newWindow();
            return;
        }
        show();
        const link = argv.map(setupLinkOf).find(Boolean);
        if (link) void openSetupLink(link);
    });
    // macOS hands links over as an event, also the one the app was started with
    app.on('open-url', (e, url) => {
        e.preventDefault();
        const link = setupLinkOf(url);
        if (!link) return;
        if (win) void openSetupLink(link);
        else pendingSetupLink = link;
    });

    app.whenReady().then(() => {
        loadConfig();
        protocol.handle('openfolk', serveWebApp);
        // Allow microphone (voice messages) and notifications without a browser prompt
        session.defaultSession.setPermissionRequestHandler((wc, permission, callback) => {
            callback(['media', 'notifications', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'screen-wake-lock'].includes(permission));
        });
        // Before the menus: they show its entries in the user's language
        startUpdates({
            t,
            quit,
            window: () => win,
            auto: () => config.autoUpdate !== false,
            setAuto: (on) => {
                config.autoUpdate = on;
                saveConfig();
            },
            onChange: () => {
                createMenu();
                sendUpdateState();
            },
            // Every whole percent of a download: the page only, the menus stay as they are
            onProgress: sendUpdateState,
        });
        createMenu();
        if (!MAC) createTray();
        createWindow();
        watchDisplays();
        // In every mode: a backend of this machine without a desktop hands its IDE and terminal windows to the app
        watchHandovers(() => powerMonitor.getSystemIdleTime());
        if (pendingSetupLink) void openSetupLink(pendingSetupLink);
        pendingSetupLink = '';
    });

    // Only the setup page (file://) may change the address, not the web app loaded from the relay
    const fromSetup = (e) => String(e.senderFrame?.url || '').startsWith('file://');
    // The web app asks once for the password typed on the setup page; only the app's own page, only for that relay
    ipcMain.handle('take-password', (e, relay) => {
        const p = pendingPassword;
        pendingPassword = null;
        const origin = (u) => { try { return new URL(u).origin; } catch { return ''; } };
        if (!p || Date.now() > p.until || !String(e.senderFrame?.url || '').startsWith(APP) || !relay || origin(relay) !== origin(p.url)) {
            // The hidden sign-in at its sign-in form without a password: the user is needed, in the window
            if (fromSignIn(e)) signInDone(true);
            return '';
        }
        return p.password;
    });
    // The hidden sign-in's web app needs the user (a refused password, a code) or has nothing to set up here
    // Refused (a used link, a wrong password): back to step 2 with the reason; asked for a TOTP code: the user is needed
    // in the window, which has the field for it
    ipcMain.handle('sign-in-needed', (e, message, code) => {
        if (!fromSignIn(e)) return;
        if (!message || /^totp_/.test(String(code))) return void signInDone(true);
        signInRefused(String(message).slice(0, 300));
    });
    ipcMain.handle('machine-none', (e) => { if (fromSignIn(e)) signInDone(true); });
    const fromApp = (e) => String(e.senderFrame?.url || '').startsWith(APP);
    // The update in the settings of the app's own page: its state, "Check for updates", the restart and the switch
    ipcMain.handle('update-state', (e) => (fromApp(e) ? updateState() : null));
    ipcMain.handle('update-check', (e) => (fromApp(e) ? checkFromApp() : null));
    ipcMain.handle('update-auto', (e, on) => (fromApp(e) ? setAutoFromApp(on === true) : null));
    ipcMain.handle('update-count', (e, on) => (fromApp(e) ? setCountingFromApp(on === true) : null));
    ipcMain.handle('update-restart', (e) => { if (fromApp(e)) restartToUpdate(); });
    ipcMain.handle('new-window', (e) => { if (fromApp(e)) newWindow(); });
    // "Pause music while I speak": the web app says when a recording starts and ends
    ipcMain.handle('pause-music', (e, on) => { if (fromApp(e)) pauseMusic(e.sender, on === true); });
    // "Allow this folder" below a bot's folder the backend refused (webapp/js/editors.js): only the app's own page, only
    // for the backend here, and only once the user said yes in a dialog of the app itself, so no page widens the
    // folders on its own. The backend reads the list by a restart, which waits for the bots.
    ipcMain.handle('folder-allow', async (e, raw) => {
        if (!fromApp(e) || config.mode !== 'local') return { error: 'not allowed' };
        const typed = String(raw || '').trim();
        if (!path.isAbsolute(typed)) return { error: t('folderAllowNotAbsolute').replace('{folder}', typed) };
        const folder = path.resolve(typed);
        if (folder.includes(';')) return { error: t('foldersBadChars').replace('{folder}', folder) };
        // The variable goes before the list: saying yes would change nothing
        if (process.env.ALLOWED_ROOTS) return { error: t('foldersEnvWarn').replace('{value}', process.env.ALLOWED_ROOTS) };
        let there = false;
        try { there = fs.statSync(folder).isDirectory(); } catch { /* created below */ }
        const plain = (p) => p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
        const wide = plain(folder) === plain(os.homedir()) || plain(folder) === '' || /^[a-z]:$/.test(plain(folder));
        const detail = [t('folderAllowDetail').replace('{folder}', folder), ...(there ? [] : [t('folderAllowNew')]), ...(wide ? [t('foldersWide').replace('{folder}', folder)] : [])].join('\n\n');
        const { response } = await dialog.showMessageBox(win, {
            type: 'question', title: 'OpenFolk', message: t('folderAllowAsk'), detail,
            buttons: [t('folderAllowYes'), t('setupLinkNo')], defaultId: 0, cancelId: 1,
        });
        if (response !== 0) return { cancelled: true };
        try { fs.mkdirSync(folder, { recursive: true }); } catch (err) { return { error: t('folderAllowFailed').replace('{error}', err.message) }; }
        const roots = profileRoots();
        if (!roots.some((r) => plain(r) === plain(folder))) writeRoots([...roots, folder]);
        return { state: backend ? await backend.restartWhenIdle() : 'saved' };
    });
    // The names this computer may have at the relay: the composer hints when a bot works on another one (webapp/js/chat.js)
    ipcMain.handle('machine-names', (e) => (fromApp(e) ? machineNames() : []));
    // The keys the user gave the commands (webapp/js/palette.js): the menu "Go" shows them
    ipcMain.handle('page-keys', (e, map) => { if (fromApp(e)) setPageKeys(map); });
    /** The relay this window is signed in at as a mere window: the one a computer can be set up for. */
    const windowRelay = (relay) => (config.mode === 'relay' && relay && originOf(relay) === originOf(config.url) ? originOf(relay) : '');
    // The web app, signed in: is this computer still to be set up at its relay, and do we know the end-to-end key?
    ipcMain.handle('machine-wanted', (e, relay) => {
        // Asked once the web app is signed in
        if (fromSignIn(e)) signIn.authed = true;
        const origin = fromApp(e) ? windowRelay(relay) : '';
        return { wanted: Boolean(origin) && !pendingMachine, key: machineKeys.has(origin) };
    });
    ipcMain.handle('machine-key', (e, relay, key) => {
        const origin = fromApp(e) ? originOf(relay) : '';
        if (origin && typeof key === 'string' && /^[\w-]{43}$/.test(key)) machineKeys.set(origin, key);
    });
    // The relay's invitation for this computer, asked by the web app ("machine_own"): on to the third step
    ipcMain.handle('machine-offer', (e, o) => {
        // Also when this computer's backend already serves that relay but is refused there (its token no longer fits,
        // wish of the user, 2026-12-04): the button "Set up this computer" joins it anew
        const own = config.mode === 'local' && o?.relay && remoteUrl() && originOf(remoteUrl()) === originOf(o.relay) ? originOf(o.relay) : '';
        const origin = fromApp(e) ? windowRelay(o?.relay) || own : '';
        if (!origin || pendingMachine || !['join', 'setup'].includes(o?.kind) || !/^[\w-]{16,128}$/.test(String(o?.token))) {
            if (fromSignIn(e)) signInDone(true);
            return;
        }
        const key = machineKeys.get(origin);
        offerMachine(`${origin}/#${o.kind}=${o.token}${key ? `&e2e=${key}` : ''}`, Boolean(key));
    });
    // The third step: the folders, then this computer joins the relay and its backend starts
    ipcMain.handle('machine-setup', async (e, folders, repos) => {
        if (!fromSetup(e)) return { error: 'not allowed' };
        if (!pendingMachine) return { error: t('invalidAddress') };
        if (Array.isArray(folders)) {
            const checked = checkRoots(folders);
            if (checked.error) return { error: checked.error };
            writeRoots(checked.roots);
        }
        writeSetupBots(repos, profileRoots());
        const r = await joinWith(pendingMachine.link, pendingMachine.signedIn);
        if (!r.error) pendingMachine = null;
        return r;
    });
    // Step 2 changed after a sign-in: this computer's invitation is dropped, the page goes the other way
    ipcMain.handle('machine-drop', (e) => {
        if (fromSetup(e)) pendingMachine = null;
    });
    // A backend runs here already: this window only signs in at the relay of the invitation, as a device, without a
    // backend of its own; the web app's sign-in (password, QR code) takes over
    ipcMain.handle('window-only', (e) => {
        if (!fromSetup(e) || !pendingMachine) return { error: 'not allowed' };
        let url = '';
        try { url = normalizeAddress(new URL(pendingMachine.link).origin); } catch { /* not an address */ }
        if (!url) return { error: t('invalidAddress') };
        config.url = url;
        config.mode = 'relay';
        pendingMachine = null;
        signedInWith = '';
        saveConfig();
        createMenu();
        void stopBackend();
        loadWebApp();
        return { url };
    });
    ipcMain.handle('save-address', (e, input, password) => {
        if (!fromSetup(e)) return { error: 'not allowed' };
        const url = normalizeAddress(input);
        if (!url) return { error: t('invalidAddress') };
        // Only in memory, for the web app's sign-in at this relay right after; gone after two minutes
        pendingPassword = typeof password === 'string' && password ? { url, password, until: Date.now() + 120_000 } : null;
        signedInWith = 'password';
        config.url = url;
        config.mode = 'relay';
        pendingMachine = null;
        saveConfig();
        createMenu();
        // The bots of "on this computer" stop with the switch; their data stays in the profile
        void stopBackend();
        // With a password the web app signs in out of sight and the setup page goes on to step 3; without, it asks
        if (!pendingPassword) {
            loadWebApp();
            return { url };
        }
        choosing = false;
        stopQrJoin();
        win.webContents.setUserAgent(baseAgent);
        const since = shown;
        void relayPage(url).then((page) => signInAway(page, since), () => signInAway(appLink(originOf(url)), since));
        return { url, signingIn: true };
    });
    ipcMain.handle('choose-local', (e, folders, repos) => {
        if (!fromSetup(e)) return { error: 'not allowed' };
        endSignIn();
        // The folders chosen on the setup page go into the profile's .env before the backend starts
        if (Array.isArray(folders)) {
            const checked = checkRoots(folders);
            if (checked.error) return { error: checked.error };
            writeRoots(checked.roots);
            writeSetupBots(repos, profileRoots());
            // "Change setup" with the backend running already: it reads the folders by a restart
            if (backend) void backend.restartWhenIdle();
        }
        config.mode = 'local';
        saveConfig();
        createMenu();
        if (aiLogin) aiLogin.stop();
        aiLogin = null;
        loadWebApp();
        return {};
    });
    // Step 4: the Git repos in the folders of step 3 (or the default folder while none is chosen)
    ipcMain.handle('find-repos', (e, folders) => {
        if (!fromSetup(e)) return [];
        const list = Array.isArray(folders) && folders.length ? folders.filter((f) => typeof f === 'string') : [DEFAULT_ROOT()];
        return findRepos(list);
    });
    // Step 1: connect a coding engine for the backend on this computer (local/tools/ai-setup.mjs). Signing in needs no
    // backend; what it switches on waits for one (engineChoice, applyEngine)
    ipcMain.handle('ai-status', async (e) => {
        if (!fromSetup(e)) return { ok: false };
        const r = await aiSetup('status').done;
        // Claude Code signed in on this computer before the app came: step 1 is done with it, unless another way was taken meanwhile
        if (r.ok && r.signedIn && !engineChoice && !aiLogin) engineChoice = { engine: 'claude' };
        return r;
    });
    // Claude with the subscription in the browser, Codex and Copilot with a device code (link and code on the page)
    ipcMain.handle('ai-login', (e, engine) => {
        if (!fromSetup(e) || !['claude', 'codex', 'copilot'].includes(engine)) return;
        if (aiLogin) aiLogin.stop();
        engineChoice = null;
        const sender = e.sender;
        const run = aiSetup(engine === 'claude' ? 'claude' : `device ${engine}`, { onLine: (r) => { if (!sender.isDestroyed()) sender.send('ai-state', r); } });
        aiLogin = run;
        void run.done.then((r) => {
            if (aiLogin !== run) return;
            aiLogin = null;
            if (r.state === 'done') engineChoice = { engine };
            else if (!sender.isDestroyed()) sender.send('ai-state', r.state === 'failed' ? r : { state: 'failed', message: r.message || '' });
        });
    });
    // The API key is only checked here; it is saved with the backend's settings once that runs
    ipcMain.handle('ai-key', async (e, key) => {
        if (!fromSetup(e)) return { error: 'not allowed' };
        if (typeof key !== 'string' || !key.trim() || key.length > 500) return { error: t('aiKeyEmpty') };
        const r = await aiSetup('check', { input: key.trim() }).done;
        if (!r.ok) return { error: r.error === 'invalid' || r.error === 'forbidden' ? t(r.error === 'invalid' ? 'aiKeyInvalid' : 'aiKeyForbidden') : r.message || r.error || 'error' };
        engineChoice = { engine: 'claude', key: key.trim() };
        return {};
    });
    // Hermes is set up in the terminal (the page shows the commands); ready, it is the choice
    ipcMain.handle('ai-hermes', async (e) => {
        if (!fromSetup(e)) return { error: 'not allowed' };
        const r = await aiSetup('hermes').done;
        if (r.ok && r.state === 'ready') engineChoice = { engine: 'hermes' };
        return r.ok ? { state: r.state } : { error: r.message || r.error || 'error' };
    });
    // The free models need no sign-in; OpenCode itself is not in the installer and is fetched here (the page shows the progress)
    ipcMain.handle('ai-try', async (e) => {
        if (!fromSetup(e)) return { error: 'not allowed' };
        if (aiLogin) aiLogin.stop();
        const sender = e.sender;
        const run = aiSetup('fetch opencode', { onLine: (r) => { if (r.state === 'fetching' && !sender.isDestroyed()) sender.send('ai-state', r); } });
        aiLogin = run;
        const r = await run.done;
        if (aiLogin !== run) return { error: '' };
        aiLogin = null;
        if (!r.ok) return { error: t('setupAiFetchFailed').replace('{message}', r.message || r.error || '') };
        engineChoice = { engine: 'opencode' };
        return {};
    });
    // Another provider chosen in step 1: a sign-in under way ends, nothing chosen stays
    ipcMain.handle('ai-cancel', (e) => {
        if (!fromSetup(e)) return;
        if (aiLogin) aiLogin.stop();
        aiLogin = null;
        engineChoice = null;
    });
    // The one field of the setup page takes every link someone sends: a setup link, an invitation into an account (a
    // pairing link: this window signs in at that relay, as with its address and a password) or a machine's invitation
    ipcMain.handle('join-server', async (e, link) => {
        if (!fromSetup(e)) return { error: 'not allowed' };
        // A setup link pasted here: the same checks as one from the browser
        const blocked = setupLinkOf(link) ? setupBlocked(setupLinkOf(link)) : '';
        if (blocked) return { error: blocked };
        const pairing = pairingLinkOf(link);
        if (pairing) {
            config.url = normalizeAddress(new URL(pairing).origin);
            config.mode = 'relay';
            pendingMachine = null;
            // The key of the invitation: the backend this computer gets in the third step reads with the same one
            const key = new URLSearchParams(new URL(pairing).hash.slice(1)).get('e2e');
            if (key && /^[\w-]{43}$/.test(key)) machineKeys.set(new URL(pairing).origin, key);
            saveConfig();
            createMenu();
            void stopBackend();
            choosing = false;
            stopQrJoin();
            win.webContents.setUserAgent(baseAgent);
            signedInWith = 'invite';
            const since = shown;
            void relayPage(pairing).then((page) => signInAway(page, since), () => signInAway(appLinkFromPairing(pairing), since));
            return { signingIn: true };
        }
        // A machine's invitation or a setup link: the third step asks for the folders, then joins
        const machine = machineLinkOf(link);
        if (machine) {
            signedInWith = 'invite';
            offerMachine(machine, false);
            return {};
        }
        return joinWith(link);
    });
    // The same invitation by QR code: a signed-in device scans it and sends the link back sealed (qr-join.js)
    ipcMain.handle('qr-join-start', async (e, input) => {
        if (!fromSetup(e)) return { error: 'not allowed' };
        const url = normalizeAddress(input);
        if (!url) return { error: t('invalidAddress') };
        const sender = e.sender;
        try {
            await startQrJoin({
                relay: url, root: root(),
                emit: (state) => { if (!sender.isDestroyed()) sender.send('qr-join', state); },
                // An admin approving from the row of an account sends its setup link: the same checks as a pasted one
                onLink: async (link) => {
                    const blocked = setupLinkOf(link) && setupBlocked(setupLinkOf(link));
                    if (blocked) return blocked;
                    if (!machineLinkOf(link)) return (await joinWith(link)).error || '';
                    signedInWith = 'qr';
                    offerMachine(machineLinkOf(link), false);
                    return '';
                },
            });
        } catch (err) {
            return { error: err.message };
        }
        return {};
    });
    ipcMain.handle('qr-join-stop', (e) => {
        if (fromSetup(e)) stopQrJoin();
    });
    ipcMain.handle('folders-info', (e) => (!fromSetup(e) ? {} : { roots: profileRoots(), home: os.homedir(), defaultRoot: DEFAULT_ROOT(), env: process.env.ALLOWED_ROOTS || '', language: language(), texts: TEXTS[language()] }));
    // The setup page, and the app's own web app for a folder on this computer (a bot's folder, the folder for bots):
    // the system's dialog instead of the web app's own picker; `start` is the folder set so far
    const pickFolder = async (e, start) => {
        const owner = BrowserWindow.fromWebContents(e.sender) || undefined;
        let defaultPath;
        try { if (typeof start === 'string' && start && fs.statSync(start).isDirectory()) defaultPath = start; } catch { /* the dialog starts where it likes */ }
        const r = await dialog.showOpenDialog(owner, { title: t('foldersPickTitle'), properties: ['openDirectory', 'createDirectory'], defaultPath });
        return r.canceled ? '' : r.filePaths[0] || '';
    };
    ipcMain.handle('folders-pick', (e, start) => (fromSetup(e) ? pickFolder(e, start) : ''));
    ipcMain.handle('folder-pick', (e, start) => (fromApp(e) ? pickFolder(e, start) : ''));
    // Saves into the profile's .env; the running backend picks it up by a restart, which waits for the bots
    ipcMain.handle('folders-save', async (e, list) => {
        if (!fromSetup(e)) return { error: 'not allowed' };
        const checked = checkRoots(list);
        if (checked.error) return { error: checked.error };
        writeRoots(checked.roots);
        return { state: config.mode === 'local' && backend ? await backend.restartWhenIdle() : 'saved' };
    });
    ipcMain.handle('info', (e) => (!fromSetup(e) ? {} : { step: pendingMachine ? 'machine' : '', engine: engineChoice?.engine || '', engineKey: Boolean(engineChoice?.key), mode: config.mode || '', url: config.url || '', roots: profileRoots(), home: os.homedir(), defaultRoot: DEFAULT_ROOT(), envRoots: process.env.ALLOWED_ROOTS || '', version: app.getVersion(), platform: process.platform, language: language(), texts: TEXTS[language()] }));

    // A click on the Dock icon brings the hidden window back (macOS only)
    app.on('activate', show);
    app.on('before-quit', () => {
        quitting = true;
        // A sign-in of step 1 still running (a CLI waiting for the browser) and the hidden sign-in end with the app
        if (aiLogin) aiLogin.stop();
        aiLogin = null;
        endSignIn();
    });
    guardQuit(() => backend, async () => {
        // After "Restart now" the quit can be called off, which also takes the install back (updater.js abortRestart)
        const cancellable = restarting();
        const { response } = await dialog.showMessageBox({
            type: 'info', title: 'OpenFolk', message: t('quitWaitTitle'), detail: t(cancellable ? 'quitWaitUpdateText' : 'quitWaitText'),
            buttons: [t('quitWait'), t('quitNow'), ...(cancellable ? [t('quitCancel')] : [])], defaultId: 0, cancelId: 0,
        });
        return response === 1 ? 'now' : response === 2 ? 'cancel' : 'wait';
    }, () => {
        // Closing the window hides it again (while `quitting` is set it would close for good)
        quitting = false;
        abortRestart();
    });
    app.on('window-all-closed', () => { /* keeps running in the tray or the Dock */ });
}
