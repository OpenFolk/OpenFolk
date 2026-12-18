// The desktop app's setup page (desktop/setup.html, setup.js): step 1 connects a coding engine, step 2 is the fork (set
// up anew, or bring OpenFolk here by invitation link, QR code or the relay's address with a password), step 3 the
// folders; a question before this computer is left without a backend of its own, and every text of the page in both
// languages of desktop/main.js.
// The page runs without Electron here; a stand-in for the bridge of preload.js records what the page asks for.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PAGE = pathToFileURL(path.join(ROOT, 'desktop', 'setup.html')).href;

/** The keys of the text blocks of desktop/main.js (TEXTS: en first, then de). */
function textKeys() {
    const lines = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8').split('\n');
    const en = lines.findIndex((l) => l === '    en: {');
    const de = lines.findIndex((l) => l === '    de: {');
    const keys = (from, to) => new Set(lines.slice(from, to).flatMap((l) => { const m = /^\s{8}(\w+): /.exec(l); return m ? [m[1]] : []; }));
    return { en: keys(en, de), de: keys(de, lines.length), blocks: en >= 0 && de > en ? 2 : 0 };
}

export default async function ({ check }) {
    const html = fs.readFileSync(path.join(ROOT, 'desktop', 'setup.html'), 'utf8');
    const used = [...html.matchAll(/data-i18n="(\w+)"/g)].map((m) => m[1]);
    const { en, de, blocks } = textKeys();
    check('setup page: every text exists in English and in German', blocks === 2 && used.every((k) => en.has(k) && de.has(k)),
        used.filter((k) => !en.has(k) || !de.has(k)));

    const texts = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8').split('\n');
    const stale = texts.filter((l) => /setup\w+: /.test(l) && /\b(use|nimm stattdessen|usually|meist) [123]\b|\b[123] (or|oder) [123]\b/.test(l));
    check('setup page: the texts point at letters, not at numbers', stale.length === 0, stale);
    const serverWords = texts.filter((l) => /^\s+(setup\w+|https|unreachable|too_old): /.test(l) && /\b[Ss]erver\b/.test(l.replace(/Relay-Server|[Rr]elay server|“[^”]*”|„[^“]*“/g, "")));
    check('setup page: where the relay is meant the texts say relay server', serverWords.length === 0, serverWords);

    const browser = await chromium.launch();
    try {
        const open = async (mode, answer = {}, query = '') => {
            const context = await browser.newContext({ bypassCSP: true });
            await context.addInitScript(`
                window.__calls = [];
                window.openfolkDesktop = {
                    info: async () => ({ engine: ${JSON.stringify(answer.engine ?? 'claude')}, mode: ${JSON.stringify(mode)}, url: ${JSON.stringify(mode === 'relay' ? 'https://known.example.test' : '')}, language: 'en', version: '0.0.0', texts: { setupHint: 'OpenFolk {version}', invalidAddress: 'Please enter a server URL.', setupInviteEmpty: 'Paste the link you were sent.', foldersSetupHint: 'Hint {default}', foldersDefault: 'Own folder {default}', foldersDefaultTag: 'default', foldersAdd: 'Add another folder …', foldersChoose: 'Choose another folder …', foldersRemove: 'Remove', foldersLastRemoved: '{default} applies.', foldersWide: '{folder} is very wide.', foldersEnvWarn: 'ALLOWED_ROOTS ({value})', setupAiBrowser: 'The browser shows it.', setupAiSlow: 'Nothing yet?', setupAiFailed: 'Failed: {message}', setupAiCode: 'Enter the code at {url}:', setupAiSignIn: { claude: 'Sign in to Claude', codex: 'Sign in to Codex', copilot: 'Sign in to Copilot' }, setupHelpLabel: 'Explain', setupHelpMethod: 'Which way fits?', setupHelpMachine: 'Own folders under {default}.', setupOtherBackend: 'A backend runs here already.', setupWindowOnly: 'Use as window only', setupMethodDone: { qr: 'Done: your phone approved this computer. Now step 3.', password: 'Done: signed in. Now step 3.' }, setupAiDone: 'Connected. Now step 2.', setupAiReady: 'Connected before.', setupMethodHints: { local: 'Only here.', invite: 'For a link.' }, setupAiHints: { claude: 'With the plan.' } } }),
                    saveAddress: async (url, password) => { window.__calls.push(url); window.__passwords.push(password); return ${JSON.stringify(answer)}; },
                    chooseLocal: async (list, repos) => { window.__machine.push(repos && repos.length ? ['local', list, repos] : ['local', list]); return {}; },
                    machineSetup: async (list) => { window.__machine.push(['setup', list]); return window.__machineAnswer || {}; },
                    machineDrop: async () => { window.__machine.push(['drop']); },
                    pickFolder: async () => 'E:/Work',
                    findRepos: async (list) => { window.__scans.push(list); return window.__repos || []; },
                    windowOnly: async () => { window.__machine.push(['window']); return { url: 'https://known.example.test' }; },
                    joinServer: async (link) => { window.__joined.push(link); return window.__joinAnswer || {}; },
                    qrJoinStart: async (url) => { window.__qr.push(url); return {}; },
                    qrJoinStop: async () => { window.__qr.push('stop'); },
                    onQrJoin: (handler) => { window.__qrEvent = handler; },
                    aiStatus: async () => window.__aiStatus,
                    aiLogin: async (engine) => { window.__ai.push(['login', engine]); },
                    onAiState: (handler) => { window.__aiEvent = handler; },
                    aiKey: async (key) => { window.__ai.push(['key', key]); return window.__aiKeyAnswer || {}; },
                    aiTry: async () => { window.__ai.push('try'); return {}; },
                    aiHermes: async () => { window.__ai.push('hermes'); return { state: window.__hermes || 'missing' }; },
                    aiCancel: async () => { window.__ai.push('cancel'); },
                };
                window.__qr = []; window.__joined = []; window.__passwords = []; window.__machine = []; window.__ai = []; window.__scans = []; window.__repos = ${JSON.stringify(answer.repos ?? [])};
                window.__aiStatus = ${JSON.stringify(answer.aiStatus ?? { ok: true, known: true, ready: false })};`);
            const page = await context.newPage();
            const errors = [];
            page.on('pageerror', (e) => errors.push(e.message));
            await page.goto(PAGE + query);
            await page.waitForFunction(() => document.getElementById('info').textContent !== '');
            return { page, context, errors, calls: () => page.evaluate(() => window.__calls) };
        };

        // Step 1 connected (the main process keeps the engine across pages): step 2 shows, nothing chosen there yet
        let s = await open('');
        const p = s.page;
        const shown = (sel) => p.isVisible(sel);
        // The fork (2026-12-06): set up anew, or bring OpenFolk to this computer; nothing below it before it is chosen
        check('setup page: step 2 is the fork, its two buttons and nothing else', await p.isVisible('#fork-new') && await p.isVisible('#fork-join')
            && !(await p.isVisible('#method')) && !(await p.isVisible('#machine-title'))
            && await p.$$eval('#steps input, #steps button:not(.help-btn):not(.fork)', (n) => n.every((x) => !x.offsetParent))
            && await p.evaluate(() => document.activeElement?.id === 'fork-new'));
        check('setup page: step 1 above it, done', (await p.textContent('#ai-state')) === 'Connected. Now step 2.'
            && await p.evaluate(() => document.getElementById('ai-way').getBoundingClientRect().bottom <= document.getElementById('method-title').getBoundingClientRect().top));
        await p.click('#fork-new');
        check('setup page: "set up anew": step 3 below, no list of ways, no quick start any more', await p.isVisible('#machine-title') && !(await p.isVisible('#method'))
            && !(await p.$('#quick')) && await p.getAttribute('#fork-new', 'aria-pressed') === 'true');
        await p.click('#fork-join');
        const methods = await p.$$eval('#method option:not([hidden])', (n) => n.map((x) => x.value));
        check('setup page: "bring it here": how, from invitation link, QR code and own relay server; no step 3 yet', methods.join() === ',invite,qr,password' && await p.isVisible('#method')
            && !(await p.isVisible('#machine-title')), methods);
        check('setup page: no lettered ways and no glossary any more', !(await p.$('.badge')) && !(await p.$('.terms')));
        await p.click('#fork-join');
        await p.selectOption('#method', 'invite');
        const filled = await p.$$eval('#steps button', (n) => n.filter((x) => x.offsetParent && getComputedStyle(x).backgroundColor === 'rgb(217, 119, 87)').map((x) => x.textContent));
        check('setup page: the invitation: its field and "Continue", in the orange of the web app', filled.length === 1 && filled[0] === (await p.textContent('#join-form button')) && await shown('#join') && !(await shown('#url')), filled);
        check('setup page: the cursor in the invitation field', await p.evaluate(() => document.activeElement?.id === 'join'));

        // The invitation field: whatever was sent goes to the main process, which tells the links apart
        await p.click('#join-form button');
        check('setup page: an empty invitation field says what to paste', (await p.textContent('#join-error')) === 'Paste the link you were sent.' && (await p.evaluate(() => window.__joined)).length === 0);
        await p.fill('#join', ' https://relay.example.test/#setup=abc&e2e=key ');
        await p.click('#join-form button');
        check('setup page: a link goes to the main process as it is', JSON.stringify(await p.evaluate(() => window.__joined)) === '["https://relay.example.test/#setup=abc&e2e=key"]');

        // By QR code: the phone scans what the main process draws (desktop/qr-join.js)
        await p.click('#fork-join');
        await p.selectOption('#method', 'qr');
        check('setup page: the QR code: the URL and its button, not "Connect"', await shown('#url') && await shown('#qr-form button') && !(await shown('#form button')) && !(await shown('#join')));
        await p.click('#qr-form button');
        check('setup page: QR code: an empty address is refused', (await p.textContent('#qr-error')) === 'Please enter a server URL.' && (await p.evaluate(() => window.__qr)).length === 0);
        await p.fill('#url', 'openfolk.example.test');
        await p.click('#qr-form button');
        check('setup page: QR code: asks the main process with the address', JSON.stringify(await p.evaluate(() => window.__qr)) === '["openfolk.example.test"]');
        await p.evaluate(() => window.__qrEvent({ state: 'code', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><path d="M0 0h1v1h-1z"/></svg>' }));
        check('setup page: QR code: shown instead of the form, without a hint', await shown('#qr-code svg') && !(await shown('#qr-form')) && (await p.textContent('#qr-hint')) === '');
        await p.evaluate(() => window.__qrEvent({ state: 'error', reason: 'closed', message: 'x' }));
        check('setup page: QR code: a failure brings the form back with the reason', !(await shown('#qr-box')) && await shown('#qr-form') && (await p.textContent('#qr-error')) === 'x');
        await p.click('#qr-form button');
        await p.evaluate(() => window.__qrEvent({ state: 'code', svg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>' }));
        await p.click('#qr-cancel');
        check('setup page: QR code: "Cancel" drops the request and brings the form back', (await p.evaluate(() => window.__qr)).at(-1) === 'stop' && await shown('#qr-form') && !(await shown('#qr-box')));

        // The card of the web app's sign-in: 400 px wide in a small window, growing with a large one (2026-12-15),
        // nothing sticking out in a narrow window
        const cardWidth = () => p.$eval('main', (n) => Math.round(n.getBoundingClientRect().width));
        await p.setViewportSize({ width: 700, height: 600 });
        const card = await cardWidth();
        check('setup page: one card like the sign-in, 400 px wide in a small window', card === 400, card);
        await p.setViewportSize({ width: 1600, height: 900 });
        const large = await cardWidth();
        check('setup page: the card grows with a large window, still well inside it', large > 400 && large <= 800, large);
        await p.setViewportSize({ width: 360, height: 900 });
        check('setup page: nothing sticks out sideways when narrow', await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
        await p.setViewportSize({ width: 1280, height: 720 });
        await p.click('#fork-join');
        await p.selectOption('#method', 'password');
        await p.fill('#url', '');
        check('setup page: URL and password: the URL, the password and "Connect", no QR button, no hint text', await shown('#url') && await shown('#password') && await shown('#form button') && !(await shown('#qr-form')) && !(await p.$('#form .warn, #form .hint')));

        await p.click('#form button');
        check('setup page: an empty address is refused without asking', (await p.textContent('#error')) === 'Please enter a server URL.' && !(await shown('#relay-confirm')) && (await s.calls()).length === 0);

        await p.fill('#url', 'https://openfolk.example.test');
        await p.fill('#password', 'pw-123');
        await p.click('#form button');
        check('setup page: connecting asks first; nothing is saved yet', await shown('#relay-confirm') && (await s.calls()).length === 0);
        check('setup page: the question names the consequence, the button says it', (await p.textContent('#relay-confirm .warn')).includes('works for the account there')
            && (await p.textContent('#relay-confirm-yes')) === 'Yes, connect');
        check('setup page: while asking, the address cannot change and "Connect" is out of the way', await p.isDisabled('#url') && !(await shown('#form button')));

        await p.click('#relay-confirm-no');
        check('setup page: "Back" returns to the form, nothing saved', !(await shown('#relay-confirm')) && await p.isEnabled('#url') && await shown('#form button') && (await s.calls()).length === 0);

        await p.click('#form button');
        await p.click('#relay-confirm-yes');
        check('setup page: after "Yes" the address is saved, once, with the password for the web app', JSON.stringify(await s.calls()) === '["https://openfolk.example.test"]' && JSON.stringify(await p.evaluate(() => window.__passwords)) === '["pw-123"]', await s.calls());
        check('setup page: no script errors', s.errors.length === 0, s.errors);
        await s.context.close();

        // A refused address: back at the form with the reason
        s = await open('', { error: 'The server needs HTTPS.' });
        await s.page.click('#fork-join');
        await s.page.selectOption('#method', 'password');
        await s.page.fill('#url', 'http://x.test');
        await s.page.click('#form button');
        await s.page.click('#relay-confirm-yes');
        await s.page.waitForFunction(() => document.getElementById('error').textContent !== '');
        check('setup page: a refused address shows the reason in the form', (await s.page.textContent('#error')) === 'The server needs HTTPS.' && !(await s.page.isVisible('#relay-confirm')) && await s.page.isEnabled('#url'));
        await s.context.close();

        // Already connected to a server: changing the address changes nothing for the backend, so no question
        s = await open('relay');
        await s.page.fill('#url', 'https://other.example.test');
        await s.page.click('#form button');
        await s.page.waitForFunction(() => window.__calls.length > 0);
        check('setup page: from the server way to another address: saved at once', !(await s.page.isVisible('#relay-confirm')) && (await s.calls())[0] === 'https://other.example.test');
        check('setup page: on the server way, the page opens with that method chosen', await s.page.inputValue('#method') === 'password' && await s.page.isVisible('#form'));
        await s.page.fill('#url', 'https://known.example.test');
        await s.page.click('#fork-join');
        await s.page.selectOption('#method', 'qr');
        await s.page.waitForFunction(() => window.__qr.length > 0);
        check('setup page: QR code with a known URL: asked at once, no URL field', JSON.stringify(await s.page.evaluate(() => window.__qr)) === '["https://known.example.test"]' && !(await s.page.isVisible('#url')));
        await s.page.evaluate(() => window.__qrEvent({ state: 'error', reason: 'closed', message: 'gone' }));
        check('setup page: QR code failed: the URL field back, to correct it', await s.page.isVisible('#url') && (await s.page.textContent('#qr-error')) === 'gone');
        await s.context.close();

        // On this computer: an invitation into an account leaves it without bots, so the page asks first
        s = await open('local');
        await s.page.click('#fork-join');
        await s.page.selectOption('#method', 'invite');
        await s.page.fill('#join', 'https://relay.example.test/#pair=tok&e2e=key');
        await s.page.click('#join-form button');
        check('setup page: an invitation on a computer with its own backend asks first', await s.page.isVisible('#relay-confirm') && (await s.page.evaluate(() => window.__joined)).length === 0 && await s.page.isDisabled('#join'));
        await s.page.click('#relay-confirm-yes');
        await s.page.waitForFunction(() => window.__joined.length > 0);
        check('setup page: after "Yes" the invitation goes to the main process', JSON.stringify(await s.page.evaluate(() => window.__joined)) === '["https://relay.example.test/#pair=tok&e2e=key"]' && !(await s.page.isVisible('#relay-confirm')));
        await s.page.fill('#join', 'https://relay.example.test/#setup=abc&e2e=key');
        await s.page.click('#join-form button');
        check('setup page: a setup link is not asked here (the main process asks)', (await s.page.evaluate(() => window.__joined)).length === 2 && !(await s.page.isVisible('#relay-confirm')));
        await s.context.close();

        // "Set up anew": no relay, step 3 right away, which starts backend and relay on this computer
        s = await open('');
        check('setup page: step 2 has its title', (await s.page.textContent('#method-title')) === 'Step 2: what would you like to do?' && await s.page.isVisible('#method-title'));
        check('setup page: the fork names both ways', (await s.page.textContent('#fork-new strong')) === 'Set up OpenFolk anew' && (await s.page.textContent('#fork-join strong')) === 'Bring OpenFolk to this computer');
        check('setup page: no line under the choice while none is made, the explanation closed', !(await s.page.isVisible('#method-hint')) && !(await s.page.isVisible('#help-method')));
        await s.page.click('#method-title + .help-btn');
        check('setup page: the "i" beside step 2 opens its explanation right below, no pop-up', await s.page.isVisible('#help-method') && (await s.page.textContent('#help-method')) === 'Which way fits?'
            && (await s.page.getAttribute('#method-title + .help-btn', 'aria-expanded')) === 'true' && (await s.page.getAttribute('#method-title + .help-btn', 'aria-label')) === 'Explain');
        await s.page.click('#method-title + .help-btn');
        check('setup page: … and closes it again', !(await s.page.isVisible('#help-method')));
        await s.page.click('#fork-join');
        await s.page.selectOption('#method', 'invite');
        check('setup page: one line under the chosen way says what it means', (await s.page.textContent('#method-hint')) === 'For a link.' && await s.page.isVisible('#method-hint'));
        await s.page.click('#fork-new');
        await s.page.click('#machine-title + .help-btn');
        check('setup page: the "i" of step 3 explains the folders, with the default folder filled in', await s.page.isVisible('#help-machine') && (await s.page.textContent('#help-machine')) === 'Own folders under .');
        check('setup page: set up anew: step 3, with the way back by the fork, nothing to skip', await s.page.isVisible('#machine-title') && await s.page.isVisible('#fork-join') && await s.page.isVisible('#local')
            && (await s.page.textContent('#local')) === 'Set up this computer');
        await s.page.click('#local');
        check('setup page: … starts on this computer', JSON.stringify(await s.page.evaluate(() => window.__machine)) === '[["local",[]]]', await s.page.evaluate(() => window.__machine));
        check('setup page: … and takes no other way meanwhile', !(await s.page.isEnabled('#fork-join')) && !(await s.page.isEnabled('#ai-provider')) && !(await s.page.isEnabled('#local')));
        await s.context.close();

        // The second step after a sign-in at a relay: no choice any more, this computer joins that relay
        s = await open('relay', {}, '?step=machine&method=invite');
        check('setup page: step 3 after a sign-in: every step in sight, step 2 with the method that signed in, step 3 below', await s.page.isVisible('#method-title') && await s.page.isVisible('#method')
            && await s.page.inputValue('#method') === 'invite' && !(await s.page.isVisible('#join')) && await s.page.isVisible('#machine-title') && await s.page.isVisible('#setup-folder-pick')
            && await s.page.evaluate(() => document.getElementById('method').getBoundingClientRect().bottom <= document.getElementById('machine-title').getBoundingClientRect().top));
        await s.page.evaluate(() => { window.__machineAnswer = { error: 'The invitation is used up.' }; });
        await s.page.click('#local');
        await s.page.waitForFunction(() => document.getElementById('machine-error').textContent !== '');
        check('setup page: step 3 hands the folders to the main process and shows why it failed', JSON.stringify(await s.page.evaluate(() => window.__machine)) === '[["setup",[]]]' && (await s.page.textContent('#machine-error')) === 'The invitation is used up.' && await s.page.isEnabled('#local'));
        check('setup page: step 3 has no "Not now"', (await s.page.locator('#machine-skip').count()) === 0);
        check('setup page: no script errors in step 3', s.errors.length === 0, s.errors);
        await s.context.close();

        // Step 4: the folders hold Git repos, a box for each, all ticked; none: no step 4
        s = await open('');
        await s.page.click('#fork-new');
        check('setup page: step 3 is one field and "Choose …", no list, no "Add" or "Remove"', await s.page.isVisible('#setup-folder') && await s.page.isEditable('#setup-folder')
            && await s.page.isVisible('#setup-folder-pick') && !(await s.page.$('.folder-add, .folder-remove, .folder-list')));
        check('setup page: no repos in the folders: no step 4', !(await s.page.isVisible('#repos-way')) && JSON.stringify(await s.page.evaluate(() => window.__scans)) === '[[]]');
        await s.page.fill('#setup-folder', 'D:/Pasted');
        await s.page.waitForFunction(() => window.__scans.length > 1);
        check('setup page: a folder typed or pasted: looked up for repos, handed over with "Set up this computer"', JSON.stringify(await s.page.evaluate(() => window.__scans.at(-1))) === '["D:/Pasted"]');
        await s.page.click('#local');
        await s.page.waitForFunction(() => window.__machine.length > 0);
        check('setup page: … the folder of the field goes to the main process', JSON.stringify(await s.page.evaluate(() => window.__machine[0])) === '["local",["D:/Pasted"]]', await s.page.evaluate(() => window.__machine));
        await s.context.close();
        s = await open('', { repos: [{ folder: 'E:/Code', name: 'Code', outer: true }, { folder: 'E:/Code/shop', name: 'shop' }] });
        await s.page.click('#fork-new');
        await s.page.waitForSelector('#repos-way', { state: 'visible' });
        check('setup page: a chosen folder that is a repo with repos inside: listed first, unticked, the others ticked', JSON.stringify(await s.page.$$eval('#repos input', (n) => n.map((x) => [x.value, x.checked]))) === '[["E:/Code",false],["E:/Code/shop",true]]');
        await s.context.close();
        s = await open('', { repos: [{ folder: 'E:/Code/shop', name: 'shop' }, { folder: 'E:/Code/blog', name: 'blog' }] });
        await s.page.click('#fork-new');
        check('setup page: repos found: step 4 with a box each, all ticked', await s.page.isVisible('#repos-way') && (await s.page.textContent('#repos-way h2')) === 'Step 4: bots for your projects'
            && JSON.stringify(await s.page.$$eval('#repos input', (n) => n.map((x) => [x.value, x.checked]))) === '[["E:/Code/shop",true],["E:/Code/blog",true]]' && await s.page.isChecked('#repos-all')
            && await s.page.evaluate(() => document.getElementById('repos-way').getBoundingClientRect().bottom <= document.getElementById('local').getBoundingClientRect().top));
        await s.page.click('#repos label:nth-child(2)');
        check('setup page: … one unticked: "All" half', !(await s.page.isChecked('#repos-all')) && await s.page.evaluate(() => document.getElementById('repos-all').indeterminate));
        await s.page.evaluate(() => { window.__repos = [...window.__repos, { folder: 'E:/Code/api', name: 'api' }]; });
        await s.page.click('#setup-folder-pick');
        await s.page.waitForFunction(() => document.querySelectorAll('#repos input').length === 3);
        check('setup page: another folder chosen in the dialog: in the field, looked up anew, the unticked one stays unticked', JSON.stringify(await s.page.$$eval('#repos input', (n) => n.map((x) => x.checked))) === '[true,false,true]'
            && (await s.page.evaluate(() => window.__scans.length)) === 2 && JSON.stringify(await s.page.evaluate(() => window.__scans[1])) === '["E:/Work"]' && await s.page.inputValue('#setup-folder') === 'E:/Work');
        await s.page.click('#local');
        await s.page.waitForFunction(() => window.__machine.length > 0);
        check('setup page: "Set up this computer" hands over the repos ticked', JSON.stringify((await s.page.evaluate(() => window.__machine))[0][2]) === '["E:/Code/shop","E:/Code/api"]', await s.page.evaluate(() => window.__machine));
        check('setup page: no script errors in step 4', s.errors.length === 0, s.errors);
        await s.context.close();

        // An invitation into an account: the app signs in out of sight, the page stays and says so, its fields off
        s = await open('');
        await s.page.evaluate(() => { window.__joinAnswer = { signingIn: true }; });
        await s.page.click('#fork-join');
        await s.page.selectOption('#method', 'invite');
        await s.page.fill('#join', 'https://relay.example.test/#pair=abc&e2e=key');
        await s.page.click('#join-form button');
        await s.page.waitForSelector('#signing-in', { state: 'visible' });
        check('setup page: signing in out of sight: the page stays, says so and takes no other way meanwhile', !(await s.page.isEnabled('#method')) && !(await s.page.isEnabled('#join')));
        await s.context.close();

        // Step 1, always first (2026-12-06): connect a coding engine; steps 2 and 3 only once one is connected
        s = await open('', { engine: '' });
        const aiShown = () => s.page.evaluate(() => ['ai-login', 'ai-key', 'ai-try'].filter((id) => document.getElementById(id).offsetParent));
        const stepsShown = () => s.page.isVisible('#fork-new');
        check('setup page: step 1 first: its title, Claude chosen, its button; steps 2 and 3 not yet', (await s.page.textContent('#ai-way h2')) === 'Step 1: connect a coding engine'
            && await s.page.inputValue('#ai-provider') === 'claude' && JSON.stringify(await aiShown()) === '["ai-login"]' && !(await stepsShown()) && !(await s.page.isVisible('#machine-title'))
            && await s.page.evaluate(() => document.activeElement?.id === 'ai-provider'), await aiShown());
        check('setup page: step 1: Claude on top, then Claude with a key, Codex, Copilot and the free models', JSON.stringify(await s.page.evaluate(() => [...document.querySelectorAll('#ai-provider option')].map((o) => o.value)))
            === '["","claude","claude-key","codex","copilot","hermes","free"]');
        check('setup page: step 1: Claude subscription: its button and one line about it, nothing else', (await s.page.textContent('#ai-login')) === 'Sign in to Claude'
            && (await s.page.textContent('#ai-hint')) === 'With the plan.' && !(await s.page.isVisible('#help-ai'))
            && await s.page.evaluate(() => [...document.querySelectorAll('#ai-way p:not(#ai-hint):not(.help-text)')].every((p) => !p.offsetParent || !p.textContent.trim())));
        await s.page.clock.install();
        await s.page.click('#ai-login');
        await s.page.evaluate(() => window.__aiEvent({ state: 'browser' }));
        check('setup page: step 1: Claude signs in in the browser, said on the page', JSON.stringify((await s.page.evaluate(() => window.__ai)).at(-1)) === '["login","claude"]' && (await s.page.textContent('#ai-state')) === 'The browser shows it.');
        // the browser's answer may never reach this computer (a VPN, the page showing a code): after a minute it says what to do
        await s.page.clock.fastForward(59_000);
        const early = await s.page.textContent('#ai-state');
        await s.page.clock.fastForward(2000);
        check('setup page: step 1: nothing back from the browser after a minute: what to do', early === 'The browser shows it.' && (await s.page.textContent('#ai-state')) === 'The browser shows it. Nothing yet?', { early, now: await s.page.textContent('#ai-state') });
        await s.page.evaluate(() => window.__aiEvent({ state: 'failed', message: 'cancelled' }));
        check('setup page: step 1: a failed sign-in says why, step 2 stays away', (await s.page.textContent('#ai-error')) === 'Failed: cancelled' && (await s.page.textContent('#ai-state')) === '' && !(await stepsShown()));
        await s.page.selectOption('#ai-provider', 'codex');
        check('setup page: step 1: another engine: its own button, the message of the last one gone, the main process told', (await s.page.textContent('#ai-login')) === 'Sign in to Codex' && (await s.page.textContent('#ai-error')) === ''
            && (await s.page.evaluate(() => window.__ai)).at(-1) === 'cancel');
        await s.page.click('#ai-login');
        await s.page.evaluate(() => window.__aiEvent({ state: 'code', url: 'https://auth.example.test/device', code: 'ABCD-1234' }));
        check('setup page: step 1: Codex with a device code: the link and the code', JSON.stringify((await s.page.evaluate(() => window.__ai)).at(-1)) === '["login","codex"]' && await s.page.isVisible('#ai-code')
            && (await s.page.getAttribute('#ai-code a', 'href')) === 'https://auth.example.test/device' && (await s.page.textContent('#ai-code-value')) === 'ABCD-1234');
        await s.page.evaluate(() => window.__aiEvent({ state: 'done' }));
        check('setup page: step 1: signed in: it says so, step 2 follows with the fork focused', await stepsShown() && (await s.page.textContent('#ai-state')) === 'Connected. Now step 2.'
            && !(await s.page.isVisible('#ai-code')) && await s.page.evaluate(() => document.activeElement?.id === 'fork-new'));
        await s.page.selectOption('#ai-provider', 'claude-key');
        check('setup page: step 1: another engine after all: steps 2 and 3 away until it is connected; Claude with a key: the field only', !(await stepsShown()) && JSON.stringify(await aiShown()) === '["ai-key"]', await aiShown());
        await s.page.evaluate(() => { window.__aiKeyAnswer = { error: 'Anthropic does not know this key.' }; });
        await s.page.fill('#ai-key', 'sk-ant-test');
        await s.page.click('#ai-key-form button');
        await s.page.waitForFunction(() => document.getElementById('ai-key-error').textContent !== '');
        check('setup page: step 1: the key goes to the main process, a refused one is said and the choice stays usable', JSON.stringify((await s.page.evaluate(() => window.__ai)).at(-1)) === '["key","sk-ant-test"]'
            && (await s.page.textContent('#ai-key-error')) === 'Anthropic does not know this key.' && await s.page.isEnabled('#ai-provider') && !(await stepsShown()));
        await s.page.evaluate(() => { window.__aiKeyAnswer = {}; });
        await s.page.click('#ai-key-form button');
        await s.page.waitForSelector('#fork-new', { state: 'visible' });
        check('setup page: step 1: a good key: step 2 follows', (await s.page.textContent('#ai-state')) === 'Connected. Now step 2.' && await s.page.isEnabled('#ai-provider'));
        await s.page.selectOption('#ai-provider', 'hermes');
        await s.page.waitForFunction(() => window.__ai.includes('hermes'));
        check('setup page: step 1: Hermes: the two commands for a terminal, checked by itself, not ready yet: step 2 away', await s.page.isVisible('#ai-hermes')
            && (await s.page.$$eval('#ai-hermes code', (n) => n.map((x) => x.textContent))).join('|') === 'uv tool install "hermes-agent[acp,mcp]"|hermes setup' && !(await s.page.isVisible('#fork-new')));
        await s.page.evaluate(() => { window.__hermes = 'ready'; });
        await s.page.click('#ai-hermes-check');
        await s.page.waitForSelector('#fork-new', { state: 'visible' });
        check('setup page: … set up in the terminal: connected, step 2 follows', (await s.page.textContent('#ai-state')) === 'Connected. Now step 2.');
        await s.page.selectOption('#ai-provider', 'free');
        check('setup page: step 1: the free models, one button', JSON.stringify(await aiShown()) === '["ai-try"]' && !(await stepsShown()), await aiShown());
        await s.page.click('#ai-try');
        await s.page.waitForSelector('#fork-new', { state: 'visible' });
        check('setup page: step 1: the free models chosen: step 2 follows', (await s.page.evaluate(() => window.__ai)).includes('try'));
        check('setup page: no script errors in step 1', s.errors.length === 0, s.errors);
        await s.context.close();

        // Claude Code signed in on this computer before the app came (no backend ran yet): step 1 is done with Claude
        s = await open('', { engine: '', aiStatus: { ok: true, known: false, ready: false, signedIn: true } });
        await s.page.waitForSelector('#fork-new', { state: 'visible' });
        check('setup page: step 1: Claude signed in here already: done without a sign-in', (await s.page.textContent('#ai-state')) === 'Connected. Now step 2.' && (await s.page.inputValue('#ai-provider')) === 'claude');
        await s.context.close();

        // An engine of this computer ready from before: step 1 counts as done, another one stays possible
        s = await open('', { engine: '', aiStatus: { ok: true, known: true, ready: true } });
        await s.page.waitForSelector('#fork-new', { state: 'visible' });
        check('setup page: step 1: an engine ready already: step 2 at once, said in step 1', (await s.page.textContent('#ai-state')) === 'Connected before.' && await s.page.isEnabled('#ai-provider'));
        await s.page.selectOption('#ai-provider', 'codex');
        check('setup page: … another engine chosen: step 2 stays', await s.page.isVisible('#fork-new') && (await s.page.textContent('#ai-state')) === 'Connected before.');
        await s.context.close();

        // Connected with a key on an earlier page: step 1 shows that choice
        s = await open('relay', { engine: 'opencode' }, '?step=machine&method=qr');
        check('setup page: step 1 connected before a sign-in: the page after it shows that engine, done', await s.page.inputValue('#ai-provider') === 'free' && (await s.page.textContent('#ai-state')) === 'Connected. Now step 2.');
        await s.context.close();

        // Another method in step 2 after a sign-in: the invitation for this computer is dropped, that way shows
        s = await open('relay', {}, '?step=machine&method=password');
        check('setup page: after a sign-in with the password, step 2 shows that way, done: not its fields again', await s.page.inputValue('#method') === 'password' && !(await s.page.isVisible('#url')) && await s.page.isVisible('#local')
        && (await s.page.textContent('#method-hint')).startsWith('Done'), await s.page.textContent('#method-hint'));
        await s.page.click('#fork-new');
        await s.page.click('#local');
        await s.page.waitForFunction(() => window.__machine.length > 1);
        check('setup page: … switched to "set up anew": the invitation dropped, this computer set up without it', JSON.stringify(await s.page.evaluate(() => window.__machine.map((m) => m[0]))) === '["drop","local"]', await s.page.evaluate(() => window.__machine));
        await s.context.close();

        // The sign-in at the relay refused (a used link): step 2 again with the way used and the reason, all of the wizard
        s = await open('relay', {}, '?method=invite&refused=' + encodeURIComponent('This pairing link is no longer valid.'));
        check('setup page: a refused sign-in: step 2 with the invitation link and the reason below it', await s.page.isVisible('#method-title') && await s.page.inputValue('#method') === 'invite'
            && await s.page.isVisible('#join') && (await s.page.textContent('#join-error')) === 'This pairing link is no longer valid.' && (await s.page.locator('#method option[value=local]').count()) === 1);
        await s.context.close();
        s = await open('relay', {}, '?method=password&refused=' + encodeURIComponent('Wrong password.'));
        check('setup page: … a wrong password: the URL and password way, the reason under it', await s.page.inputValue('#method') === 'password' && await s.page.isVisible('#password') && (await s.page.textContent('#error')) === 'Wrong password.');
        await s.context.close();

        s = await open('relay', {}, '?step=machine&method=qr');
        await s.page.click('#local');
        await s.page.waitForFunction(() => window.__machine.length > 0);
        check('setup page: after a QR code all three steps are in sight', await s.page.isVisible('#method') && await s.page.inputValue('#method') === 'qr' && await s.page.isVisible('#machine-title'));
        check('setup page: after a QR code step 2 is done: no "Show QR code" again (2026-12-06)', !(await s.page.isVisible('#qr-form button')) && (await s.page.textContent('#method-hint')).includes('approved'), await s.page.textContent('#method-hint'));
        check('setup page: "Set up this computer" after a sign-in: the step is off while the app starts', await s.page.isVisible('#machine-title') && !(await s.page.isEnabled('#local')));
        check('setup page: no hint of another backend without one', !(await s.page.isVisible('#other-backend')));
        await s.context.close();

        // A backend of a working copy runs here already: the window alone first, setting up stays below (2026-12-06)
        s = await open('relay', {}, '?step=machine&method=qr&other=1');
        check('setup page: another backend here: the hint and "Use as window only", "Set up this computer" second', await s.page.isVisible('#other-backend') && await s.page.isVisible('#window-only')
            && await s.page.isVisible('#local') && await s.page.evaluate(() => document.getElementById('local').classList.contains('secondary')));
        await s.page.click('#window-only');
        await s.page.waitForFunction(() => window.__machine.length > 0);
        check('setup page: … "Use as window only" asks the main process for that, nothing set up', JSON.stringify(await s.page.evaluate(() => window.__machine)) === '[["window"]]', await s.page.evaluate(() => window.__machine));
        check('setup page: … no script errors', s.errors.length === 0, s.errors);
        await s.context.close();
    } finally {
        await browser.close();
    }
}
