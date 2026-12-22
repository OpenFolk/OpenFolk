// Setup page, a wizard in three steps (wish of the user, 2026-12-06). Step 1, always first: connect a coding engine for
// the bots of this computer: Claude with the subscription or an API key, Codex or Copilot with a device code, or
// OpenCode's free models without one. The main process keeps the choice and switches it on once the backend runs
// (main.js engineChoice); an engine ready from before counts as connected. Then step 2, the fork: "set up OpenFolk
// anew" (backend and relay on this computer) or "bring OpenFolk to this computer", which asks how: the link someone
// sent (an invitation into an account, a setup link, a machine's invitation; main.js tells them apart), the relay's
// address with a password, or the QR code for that address. Step 3 follows from it: the folders and "Set up this
// computer" for "anew", the fields of the way for "bring it here", then the folders as well once a sign-in brought
// this computer's invitation (the page opens with ?step=machine). Step 4 shows below the folders when they hold Git
// repos: a box per repo, all ticked, and a bot for each one ticked (made by the backend at its start, main.js
// writeSetupBots). The main process then loads the web app. Also shown
// while the backend starts and when it does not.
// Texts come from the main process (English or German, depending on the operating system's language).
'use strict';
const params = new URLSearchParams(location.search);
const input = document.getElementById('url');
const password = /** @type {HTMLInputElement} */ (document.getElementById('password'));
const error = document.getElementById('error');
const failed = document.getElementById('failed');
input.value = params.get('url') || '';
// Decided before the main process answers (info below): the start shows its loading bar at once, every other page its
// steps; setup.html keeps both hidden, so a restart never flashes the steps up
const starting = params.get('starting') === '1';
document.getElementById('starting').hidden = !starting;
document.getElementById('choice').hidden = starting;

/** Texts and mode of the app, set once the main process has answered. */
let texts = {};
let currentMode = '';

const fill = (text, values) => text.replace(/\{(\w+)\}/g, (m, k) => (k in values ? values[k] : m));

const method = /** @type {HTMLSelectElement} */ (document.getElementById('method'));
/**
 * The second step after a sign-in at a relay: this computer joins that relay. Step 1 stays in sight with the method
 * that signed in (main.js passes it); another method there leaves this step (machineDrop) and goes that way.
 */
let machineStep = params.get('step') === 'machine';
/** The fork of step 1: 'new' (set up anew, the method is "local"), 'join' (one of the other methods), '' while not chosen. */
let fork = '';
/** Step 1 is done: an engine was connected here (or before, main.js keeps it across pages) or one is ready already. */
let engineDone = false;
/** An engine of this computer was ready already (local/tools/ai-setup.mjs status): another choice in step 1 is optional. */
let engineReady = false;
if (machineStep) {
    const used = params.get('method') || '';
    method.value = ['invite', 'password', 'qr'].includes(used) ? used : 'password';
    fork = 'join';
}

/**
 * The QR code needs the relay's address only while none is known: with one (saved, or typed for the password) the code
 * shows at once. After a failure or "Cancel" the field is back, to correct the address.
 */
let qrNeedsUrl = false;

/** Shows the elements of the chosen method; nothing but the choice while none is chosen. */
function applyMethod() {
    // After a sign-in step 1 is done: only the method that signed in and that it worked, not its button again (it looked
    // like starting over after the phone had approved; 2026-12-06); step 2 below
    const tags = fork === 'new' ? ['local'] : fork === 'join' ? ['join', machineStep ? 'local' : method.value] : [];
    if (fork === 'join' && !machineStep && method.value === 'qr' && (qrNeedsUrl || !input.value.trim())) tags.push('qr-url');
    for (const [id, f] of [['fork-new', 'new'], ['fork-join', 'join']]) {
        const b = document.getElementById(id);
        b.classList.toggle('on', fork === f);
        b.setAttribute('aria-pressed', String(fork === f));
    }
    for (const n of document.querySelectorAll('[data-for]')) n.classList.toggle('method-off', !n.dataset.for.split(' ').some((x) => tags.includes(x)));
    const hint = document.getElementById('method-hint');
    hint.textContent = (machineStep ? texts.setupMethodDone || {} : texts.setupMethodHints || {})[method.value] || '';
    hint.classList.toggle('done', machineStep);
}

// The "i" beside each step title opens and closes its explanation right below; it stays usable while the steps are off
for (const b of document.querySelectorAll('.help-btn')) {
    b.addEventListener('click', () => {
        const text = document.getElementById(b.getAttribute('aria-controls'));
        text.hidden = !text.hidden;
        b.setAttribute('aria-expanded', String(!text.hidden));
    });
}

/** Buttons and fields a step switches off while it is done or under way; the "i" buttons stay on. */
const FIELDS = 'button:not(.help-btn), input, select';

/** The first field of the chosen method gets the focus, the choice while there is none. */
function focusMethod() {
    const urlFirst = !input.value.trim() ? 'url' : 'password';
    const first = !engineDone ? 'ai-provider' : !fork ? 'fork-new' : machineStep ? 'local' : { invite: 'join', password: urlFirst, qr: 'url', local: 'local' }[method.value] || 'method';
    const n = document.getElementById(first);
    if (n.offsetParent) n.focus();
}

function chooseMethod(m) {
    method.value = m;
    fork = m === 'local' ? 'new' : 'join';
    applyMethod();
}

/** The fork: "anew" is the method "local" at once, "bring it here" asks for the way. The same as another method. */
function chooseFork(f) {
    if (fork === f) return;
    fork = f;
    method.value = f === 'new' ? 'local' : '';
    method.dispatchEvent(new Event('change'));
}
document.getElementById('fork-new').addEventListener('click', () => chooseFork('new'));
document.getElementById('fork-join').addEventListener('click', () => chooseFork('join'));

method.addEventListener('change', () => {
    // Another way in after a sign-in: the invitation for this computer is dropped, the page goes that way instead
    if (machineStep) {
        machineStep = false;
        for (const n of document.getElementById('local-way').querySelectorAll(FIELDS)) n.disabled = false;
        void window.openfolkDesktop.machineDrop();
    }
    applyMethod();
    focusMethod();
    // A known address: the code at once
    if (method.value === 'qr' && !qrNeedsUrl && input.value.trim()) qrForm.requestSubmit();
});
applyMethod();

/**
 * Step 3: one field for the folder the bots work in, typed, pasted or chosen in the system's dialog; it starts with the
 * folders of the profile or the default folder. `get()` hands the main process the folders (several separated by
 * ";"), none for the default folder, which the main process creates and writes itself.
 */
const folderInput = /** @type {HTMLInputElement} */ (document.getElementById('setup-folder'));
const folderWarn = document.getElementById('setup-folder-warn');
let defaultRoot = '';
let homeFolder = '';
let envRoots = '';
const plainPath = (p) => p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
const folders = {
    get: () => {
        const list = folderInput.value.split(';').map((f) => f.trim()).filter(Boolean);
        return list.length === 1 && plainPath(list[0]) === plainPath(defaultRoot) ? [] : list;
    },
};
/** The warnings under the field: a variable that wins over the field, a folder far too wide. */
function applyFolder() {
    const notes = [];
    if (envRoots) notes.push(fill(texts.foldersEnvWarn || '', { value: envRoots }));
    for (const f of folders.get()) {
        const p = plainPath(f);
        if (p === plainPath(homeFolder) || p === '' || /^[a-z]:$/.test(p)) notes.push(fill(texts.foldersWide || '', { folder: f }));
    }
    folderWarn.textContent = notes.join(' ');
}
let folderTimer = 0;
folderInput.addEventListener('input', () => {
    applyFolder();
    clearTimeout(folderTimer);
    folderTimer = setTimeout(() => void scanRepos(), 500);
});
document.getElementById('setup-folder-pick').addEventListener('click', async () => {
    const picked = await window.openfolkDesktop.pickFolder();
    if (!picked) return;
    folderInput.value = picked;
    applyFolder();
    void scanRepos();
});

window.openfolkDesktop.info().then((i) => {
    texts = i.texts;
    currentMode = i.mode;
    if (!input.value) input.value = i.url || '';
    // Connected on an earlier page (before a sign-in, a refusal): step 1 shows it as done
    if (i.engine) engineConnected(i.engine === 'claude' && i.engineKey ? 'claude-key' : i.engine === 'opencode' ? 'free' : i.engine);
    else applyProvider();
    defaultRoot = i.defaultRoot || '';
    homeFolder = i.home || '';
    envRoots = i.envRoots || '';
    folderInput.value = (i.roots || []).length ? i.roots.join('; ') : defaultRoot;
    applyFolder();
    void scanRepos();
    document.documentElement.lang = i.language;
    for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = i.texts[el.dataset.i18n] ?? el.textContent;
    for (const b of document.querySelectorAll('.help-btn')) b.setAttribute('aria-label', i.texts.setupHelpLabel || 'Explain');
    document.getElementById('help-machine').textContent = fill(i.texts.setupHelpMachine || '', { default: i.defaultRoot || '' });
    applyMethod();
    document.getElementById('info').textContent = fill(i.texts.setupHint, { version: i.version });
    // Chosen beforehand: the relay's address when that is the way in use or a relay did not answer, this computer when
    // its backend did not start
    const refused = params.get('refused');
    if (machineStep) applyMethod();
    else if (refused) {
        // The sign-in at the relay was refused (a used link, a wrong password): the same way again, with the reason
        const way = ['invite', 'password', 'qr'].includes(params.get('method') || '') ? params.get('method') : 'password';
        chooseMethod(way);
        document.getElementById({ invite: 'join-error', password: 'error', qr: 'qr-error' }[way]).textContent = refused;
    } else if (params.get('error') && params.get('log')) chooseMethod('local');
    else if (i.mode === 'relay' || params.get('error')) chooseMethod('password');
    applyMethod();
    if (!starting) focusMethod();
    if (!starting) void checkEngines();
    if (params.get('error') && params.get('log')) {
        failed.hidden = false;
        failed.textContent = fill(i.texts.setupFailed, { error: params.get('error'), log: params.get('log') });
    } else if (params.get('error')) {
        error.textContent = fill(i.texts.setupNoAnswer, { error: params.get('error') });
    }
});

const machineError = document.getElementById('machine-error');

// A backend of a working copy runs here already (main.js otherBackendHere): the window alone comes first, setting this
// computer up as well stays possible below it (wish of the user, 2026-12-06)
const otherBackend = document.getElementById('other-backend');
if (machineStep && params.get('other') === '1') {
    otherBackend.hidden = false;
    document.getElementById('local').classList.add('secondary');
}
document.getElementById('window-only').addEventListener('click', async (e) => {
    const button = /** @type {HTMLButtonElement} */ (e.currentTarget);
    machineError.textContent = '';
    button.disabled = true;
    const r = await window.openfolkDesktop.windowOnly();
    if (r && r.error) {
        button.disabled = false;
        machineError.textContent = r.error;
    }
});
document.getElementById('local').addEventListener('click', async (e) => {
    const button = /** @type {HTMLButtonElement} */ (e.currentTarget);
    const list = folders.get();
    machineError.textContent = '';
    button.disabled = true;
    const repos = ticked();
    const r = await (machineStep ? window.openfolkDesktop.machineSetup(list, repos) : window.openfolkDesktop.chooseLocal(list, repos));
    button.disabled = false;
    if (r && r.error) {
        machineError.textContent = r.error;
        return;
    }
    // The main process shows the start and then the web app; meanwhile nothing here changes
    for (const n of document.getElementById('choice').querySelectorAll(FIELDS)) n.disabled = true;
});

// ---- Step 4: bots for the Git repos in the folders of step 3 (main.js find-repos)
const reposWay = document.getElementById('repos-way');
const reposList = document.getElementById('repos');
const reposAll = /** @type {HTMLInputElement} */ (document.getElementById('repos-all'));
/** Repos the user unticked, by folder: they stay unticked when the list is looked up anew (another folder chosen). */
const unticked = new Set();
/** Repos the user ticked by hand: an outer one (`outer`) stays ticked when the list is looked up anew. */
const ticks = new Set();
/** Counts the lookups, so an older answer does not replace a newer one. */
let scans = 0;

/** The boxes of the repos. */
const repoBoxes = () => /** @type {HTMLInputElement[]} */ ([...reposList.querySelectorAll('input')]);
/** The folders of the repos ticked; none while step 4 is not shown. */
const ticked = () => (reposWay.hidden ? [] : repoBoxes().filter((b) => b.checked).map((b) => b.value));

/** "All" ticked when every repo is, half when some are. */
function applyAll() {
    const boxes = repoBoxes();
    const on = boxes.filter((b) => b.checked).length;
    reposAll.checked = on === boxes.length;
    reposAll.indeterminate = on > 0 && on < boxes.length;
}

/** Looks for repos in the folders of step 3 (the default folder while none is chosen) and shows step 4 for them. */
async function scanRepos() {
    const scan = ++scans;
    const found = (await window.openfolkDesktop.findRepos?.(folders.get())) || [];
    if (scan !== scans) return;
    reposList.textContent = '';
    for (const repo of found) {
        const label = document.createElement('label');
        label.className = 'repo';
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.value = repo.folder;
        // A chosen folder that holds repos of its own starts unticked; the user's ticks win
        box.checked = repo.outer ? ticks.has(repo.folder) : !unticked.has(repo.folder);
        box.addEventListener('change', () => {
            if (box.checked) { unticked.delete(repo.folder); ticks.add(repo.folder); } else { unticked.add(repo.folder); ticks.delete(repo.folder); }
            applyAll();
        });
        const name = document.createElement('span');
        name.textContent = repo.name;
        const where = document.createElement('span');
        where.className = 'repo-path';
        where.textContent = repo.folder;
        label.append(box, name, where);
        reposList.append(label);
    }
    reposWay.hidden = found.length === 0;
    applyAll();
}
reposAll.addEventListener('change', () => {
    for (const b of repoBoxes()) {
        b.checked = reposAll.checked;
        if (b.checked) { unticked.delete(b.value); ticks.add(b.value); } else { unticked.add(b.value); ticks.delete(b.value); }
    }
    applyAll();
});

const joinError = document.getElementById('join-error');
const joinInput = document.getElementById('join');
const joinForm = document.getElementById('join-form');

async function join(link) {
    asking(null);
    joinError.textContent = '';
    const button = joinForm.querySelector('button');
    button.disabled = true;
    const r = await window.openfolkDesktop.joinServer(link);
    button.disabled = false;
    if (r && r.error) joinError.textContent = r.error;
    if (r && r.signingIn) signingIn();
}

/**
 * The app signs in at the relay out of sight (main.js signInAway); the page stays until step 2 or the web app comes,
 * its fields off meanwhile.
 */
function signingIn() {
    document.getElementById('signing-in').hidden = false;
    for (const n of document.getElementById('choice').querySelectorAll(FIELDS)) n.disabled = true;
}

joinForm.addEventListener('submit', (e) => {
    e.preventDefault();
    joinError.textContent = '';
    const link = joinInput.value.trim();
    if (!link) { joinError.textContent = texts.setupInviteEmpty || ''; return; }
    // An invitation into an account signs this window in at that relay without a backend here, as the address with a
    // password does: asked first when this computer runs bots of its own
    if (/[#&]pair=/.test(link) && currentMode === 'local') { asking(() => void join(link)); return; }
    void join(link);
});

// The same invitation by QR code: main.js waits at the relay (qr-join.js), a signed-in phone scans and approves
const qrForm = document.getElementById('qr-form');
// The one URL field of the password way serves the QR code too
const qrInput = input;
const qrError = document.getElementById('qr-error');
const qrBox = document.getElementById('qr-box');
const qrCode = document.getElementById('qr-code');
const qrHint = document.getElementById('qr-hint');

function qrWaiting(on) {
    qrBox.hidden = !on;
    qrForm.hidden = on;
    if (!on) qrCode.replaceChildren();
}

qrForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    qrError.textContent = '';
    if (!qrInput.value.trim()) { qrError.textContent = texts.invalidAddress || ''; return; }
    const button = qrForm.querySelector('button');
    button.disabled = true;
    const r = await window.openfolkDesktop.qrJoinStart(qrInput.value);
    button.disabled = false;
    if (r && r.error) qrFailed(r.error);
});

/** The code did not come or was dropped: the address field is back, with the reason if there is one. */
function qrFailed(text) {
    qrWaiting(false);
    qrNeedsUrl = true;
    qrError.textContent = text;
    applyMethod();
}
document.getElementById('qr-cancel').addEventListener('click', () => {
    void window.openfolkDesktop.qrJoinStop();
    qrFailed('');
});
window.openfolkDesktop.onQrJoin((s) => {
    if (s.state === 'code') {
        // Markup from the main process (qr-join.js), drawn from the request id and key only
        qrCode.innerHTML = s.svg;
        qrHint.textContent = '';
        qrWaiting(true);
    } else if (s.state === 'joining') {
        qrCode.replaceChildren();
        qrHint.textContent = texts.setupQrJoining || '';
    } else if (s.state === 'error') {
        const text = (texts.setupQrFailed || {})[s.reason];
        qrFailed(text ? fill(text, { message: s.message || '' }) : s.message || s.reason);
    }
});

const form = document.getElementById('form');
const confirmBox = document.getElementById('relay-confirm');

/** What "Yes" does while the question is open; null when none is. */
let confirmed = null;

/**
 * The question before this computer stops running bots of its own; null closes it. While it is open the fields cannot
 * change and their buttons are out of the way.
 * @param {(() => void) | null} then
 */
function asking(then) {
    confirmed = then;
    const on = !!then;
    confirmBox.hidden = !on;
    for (const f of [form, joinForm]) {
        for (const i of f.querySelectorAll('input')) i.disabled = on;
        f.querySelector('button').hidden = on;
    }
}

async function saveAddress() {
    asking(null);
    const r = await window.openfolkDesktop.saveAddress(input.value, password.value);
    if (r.error) error.textContent = r.error;
    if (r.signingIn) signingIn();
}

form.addEventListener('submit', (e) => {
    e.preventDefault();
    // Enter in the URL field of the QR code method shows the code
    if (method.value === 'qr') { qrForm.requestSubmit(); return; }
    error.textContent = '';
    if (!input.value.trim()) { error.textContent = texts.invalidAddress || ''; return; }
    // Already the way in use: nothing changes for the backend, no question
    if (currentMode === 'relay') { void saveAddress(); return; }
    // Connecting to a server means this app starts no backend here: said before it happens
    asking(() => void saveAddress());
});
document.getElementById('relay-confirm-yes').addEventListener('click', () => { if (confirmed) confirmed(); });
document.getElementById('relay-confirm-no').addEventListener('click', () => asking(null));

// ---- Step 1: connect a coding engine (main.js ai-*, local/tools/ai-setup.mjs)
const aiWay = document.getElementById('ai-way');
const aiState = document.getElementById('ai-state');
const aiError = document.getElementById('ai-error');

/** Steps 2 and 3 show once step 1 is done. */
function applyEngine() {
    document.getElementById('steps').hidden = !engineDone;
    aiState.classList.toggle('done', engineDone);
    // Connected: its button stays for another sign-in, no longer as the next thing to do
    document.getElementById('ai-login').classList.toggle('secondary', engineDone);
}

/** Step 1 worked with `way` (the choice in the list): it says so, and step 2 follows. */
function engineConnected(way) {
    engineDone = true;
    if (way) provider.value = way;
    applyProvider();
    aiState.textContent = texts.setupAiDone || '';
    aiBusy(false);
    applyEngine();
    applyMethod();
    focusMethod();
}

/** An engine of this computer ready from before (signed in on an earlier setup): step 1 counts as done. */
async function checkEngines() {
    const s = await window.openfolkDesktop.aiStatus();
    if (!s || !s.ok || engineDone) return;
    // Claude Code signed in here before the app came (the backend has not run yet): step 1 is done with Claude
    if (!s.ready && s.signedIn) return engineConnected('claude');
    if (!s.ready) return;
    engineReady = true;
    engineDone = true;
    applyProvider();
    aiState.textContent = texts.setupAiReady || '';
    applyEngine();
    applyMethod();
}

/** Switches step 1 off while a sign-in or a check is under way. */
function aiBusy(on) {
    for (const b of aiWay.querySelectorAll(FIELDS)) b.disabled = on;
}

const provider = /** @type {HTMLSelectElement} */ (document.getElementById('ai-provider'));
const aiCode = document.getElementById('ai-code');

/** Shows the button or field of the chosen provider only; nothing but the choice while none is chosen. */
function applyProvider() {
    for (const n of aiWay.querySelectorAll('[data-ai]')) n.classList.toggle('ai-off', !n.dataset.ai.split(' ').includes(provider.value));
    const label = (texts.setupAiSignIn || {})[provider.value];
    if (label) document.getElementById('ai-login').textContent = label;
    aiError.textContent = '';
    aiState.textContent = '';
    aiCode.hidden = true;
    document.getElementById('ai-hint').textContent = (texts.setupAiHints || {})[provider.value] || '';
}
provider.addEventListener('change', () => {
    clearTimeout(slowTimer);
    // Another engine: what was connected here is dropped (an engine ready from before stays enough for step 2)
    void window.openfolkDesktop.aiCancel();
    engineDone = engineReady;
    applyEngine();
    applyProvider();
    if (engineReady) aiState.textContent = texts.setupAiReady || '';
    const first = { claude: 'ai-login', codex: 'ai-login', copilot: 'ai-login', 'claude-key': 'ai-key', free: 'ai-try', hermes: 'ai-hermes-check' }[provider.value];
    if (provider.value === 'hermes') void watchHermes();
    if (first) document.getElementById(first).focus();
});

/** Says what to do when the sign-in in the browser has not reported back after a minute. */
let slowTimer = 0;
const SLOW_MS = 60_000;

document.getElementById('ai-login').addEventListener('click', () => {
    clearTimeout(slowTimer);
    aiError.textContent = '';
    aiState.textContent = '';
    aiCode.hidden = true;
    void window.openfolkDesktop.aiLogin(provider.value);
});
window.openfolkDesktop.onAiState?.((s) => {
    clearTimeout(slowTimer);
    if (s.state === 'browser') {
        aiState.textContent = texts.setupAiBrowser || '';
        slowTimer = setTimeout(() => { aiState.textContent = `${texts.setupAiBrowser || ''} ${texts.setupAiSlow || ''}`; }, SLOW_MS);
    }
    // Codex, Copilot and OpenCode are not in the installer: fetched before their first use
    else if (s.state === 'fetching') aiState.textContent = fill(texts.setupAiFetching || '', { engine: { codex: 'Codex', copilot: 'Copilot' }[provider.value] || 'OpenCode', percent: s.percent || 0 });
    else if (s.state === 'code' && (s.url || '').startsWith('https://')) {
        // The device code of Codex or Copilot: the page to open (in the browser, main.js) and the code to enter there
        const text = document.getElementById('ai-code-text');
        const [before, after] = (texts.setupAiCode || '{url}').split('{url}');
        const link = document.createElement('a');
        link.href = s.url;
        link.target = '_blank';
        link.rel = 'noreferrer';
        link.textContent = s.url;
        text.replaceChildren(before, link, after);
        document.getElementById('ai-code-value').textContent = s.code || '';
        aiState.textContent = '';
        aiCode.hidden = false;
    } else if (s.state === 'done') engineConnected('');
    else if (s.state === 'failed') {
        aiState.textContent = '';
        aiCode.hidden = true;
        aiError.textContent = fill(texts.setupAiFailed || '{message}', { message: s.message || '' });
    }
});
document.getElementById('ai-key-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const keyError = document.getElementById('ai-key-error');
    keyError.textContent = '';
    aiBusy(true);
    const r = await window.openfolkDesktop.aiKey(/** @type {HTMLInputElement} */ (document.getElementById('ai-key')).value);
    if (r && r.error) {
        aiBusy(false);
        keyError.textContent = r.error;
    } else engineConnected('');
});
// Hermes: set up in a terminal; the page asks every few seconds while it is chosen, and on "Check again"
const hermesState = document.getElementById('ai-hermes-state');
let hermesWatch = 0;
async function checkHermes() {
    const r = await window.openfolkDesktop.aiHermes();
    if (provider.value !== 'hermes') return false;
    if (r && r.state === 'ready') { engineConnected(''); return true; }
    hermesState.textContent = r && r.error ? r.error : r && r.state === 'setup' ? texts.setupHermesNotSet || '' : texts.setupHermesMissing || '';
    return false;
}
async function watchHermes() {
    const watch = ++hermesWatch;
    for (let i = 0; i < 400 && watch === hermesWatch && provider.value === 'hermes' && !engineDone; i++) {
        if (await checkHermes()) return;
        await new Promise((r) => setTimeout(r, 3000));
    }
}
document.getElementById('ai-hermes-check').addEventListener('click', () => void checkHermes());

document.getElementById('ai-try').addEventListener('click', async () => {
    const tryError = document.getElementById('ai-try-error');
    tryError.textContent = '';
    aiBusy(true);
    const r = await window.openfolkDesktop.aiTry();
    aiState.textContent = '';
    // error '': another provider was chosen meanwhile
    if (r && 'error' in r) {
        aiBusy(false);
        tryError.textContent = r.error;
    } else engineConnected('');
});
