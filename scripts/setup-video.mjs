// Renders the setup video into dist/video/: the desktop app's setup page, then the real web app in which the chief
// (the first bot) asks its questions and creates the first team. Staged after a storyboard: the pages are the real
// ones, the backend is the scaffold of the browser tests (tests/browser/harness.mjs), so no engine, relay or key
// answers and every run gives the same film. Demo names and folders only.
//   node scripts/setup-video.mjs               German, with the narrator
//   node scripts/setup-video.mjs --lang=en     English
//   node scripts/setup-video.mjs --no-voice    without the narrator (no text leaves the machine)
// Needs ffmpeg on the PATH. The narrator is the read-aloud voice of this machine's backend (local/src/speech.ts): with a
// cloud voice the narration text goes to that provider.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { start } from '../tests/browser/harness.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LANG = process.argv.includes('--lang=en') ? 'en' : 'de';
const VOICE = !process.argv.includes('--no-voice');
const OUT = path.join(ROOT, 'dist', 'video');
const WORK = path.join(OUT, `work-${LANG}`);
const FRAMES = path.join(WORK, 'frames');

// The film is 1920 x 1080: the page on top, a band for the caption below
const WIDTH = 1920;
const PAGE_HEIGHT = 984;
const BAND = 96;
const BAND_COLOR = '05090c';
/** Seconds between two sentences of the narrator: the scenes follow each other without a pause. */
const BREATH = 0.25;
const FONT = process.platform === 'win32' ? 'C:/Windows/Fonts/seguisb.ttf' : '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';
const view = (scale) => ({ viewport: { width: WIDTH / scale, height: PAGE_HEIGHT / scale }, deviceScaleFactor: scale, isMobile: false, hasTouch: false, colorScheme: 'dark' });

const FOLDER = 'C:/Users/alex/openfolk';
const de = LANG === 'de';
const T = (german, english) => (de ? german : english);

const TEAM = [
    { id: 'mara', name: 'Mara', area: 'Mail', role: T('Posteingang sortieren, Antworten entwerfen', 'Sorts the inbox, drafts replies'), dir: 'mail' },
    { id: 'rico', name: 'Rico', area: T('Recherche', 'Research'), role: T('Themen recherchieren und zusammenfassen', 'Researches topics and sums them up'), dir: T('recherche', 'research') },
    { id: 'mia', name: 'Mia', area: 'Marketing', role: T('Posts und Newsletter schreiben', 'Writes posts and newsletters'), dir: 'marketing' },
    { id: 'bruno', name: 'Bruno', area: T('Buchhaltung', 'Bookkeeping'), role: T('Belege und Rechnungen vorbereiten', 'Prepares receipts and invoices'), dir: T('buchhaltung', 'bookkeeping') },
];
const CHIEF = { id: 'chief', name: T('Chef', 'Chief'), area: T('Leitung', 'Lead'), role: T('Einrichtung, Überblick und Aufträge an die anderen Bots', 'Setup, overview and jobs for the other bots'), folder: FOLDER, model: 'default', approval: 'risky', tone: '', avatar: '', machine: 'desk' };

/** What the narrator says per scene, and the line in the band below the page. */
const SCENES = {
    intro: {
        say: T('OpenFolk einrichten dauert keine zwei Minuten. So geht es.', 'Setting up OpenFolk takes less than two minutes. Here is how.'),
        caption: T('OpenFolk einrichten', 'Setting up OpenFolk'),
    },
    engine: {
        say: T('Nach der Installation verbindest du zuerst deine KI, zum Beispiel dein Claude-Abo. Ein Klick, und die Anmeldung öffnet sich im Browser.',
            'After installing, you first connect your AI, for example your Claude subscription. One click, and the sign-in opens in your browser.'),
        caption: T('Schritt 1: deine KI verbinden', 'Step 1: connect your AI'),
    },
    fork: {
        say: T('Dann wählst du: OpenFolk neu einrichten. Bots und Chat laufen auf deinem eigenen Computer.',
            'Then you choose: set up OpenFolk anew. Bots and chat run on your own computer.'),
        caption: T('Schritt 2: neu einrichten, alles läuft auf deinem Computer', 'Step 2: set up anew, everything runs on your computer'),
    },
    folder: {
        say: T('Zuletzt der Ordner, in dem deine Bots arbeiten dürfen. Fertig.', 'Last, the folder your bots may work in. Done.'),
        caption: T('Schritt 3: ein Ordner für deine Bots', 'Step 3: a folder for your bots'),
    },
    chief: {
        say: T('Jetzt meldet sich dein erster Bot: der Chef. Er leitet später alle anderen Bots, und er richtet OpenFolk gemeinsam mit dir ein.',
            'Now your first bot says hello: the chief. Later it leads all the other bots, and it sets OpenFolk up together with you.'),
        caption: T('Dein erster Bot: der Chef', 'Your first bot: the chief'),
    },
    questions: {
        say: T('Er stellt dir ein paar kurze Fragen: Wie viel Erfahrung hast du mit KI? Soll er dir bei der Einrichtung helfen? Und wofür möchtest du OpenFolk nutzen? Du tippst einfach die passende Antwort an.',
            'It asks you a few short questions: how much experience do you have with AI? Shall it help you with the setup? And what do you want to use OpenFolk for? You simply pick the answer that fits.'),
        caption: T('Ein paar Fragen, die Antwort tippst du an', 'A few questions, you pick the answers'),
    },
    proposal: {
        say: T('Daraus schlägt er dir eine Ordnerstruktur und ein kleines Startteam vor. Nichts passiert ohne deine Zustimmung.',
            'From that it suggests a folder structure and a small starting team. Nothing happens without your consent.'),
        caption: T('Der Chef schlägt vor, du entscheidest', 'The chief suggests, you decide'),
    },
    team: {
        say: T('Ein Okay genügt, und der Chef legt los. Er erstellt die Ordner und legt die Bots an, einen nach dem anderen: Mara für die Mails, Rico für die Recherche, Mia fürs Marketing und Bruno für die Buchhaltung.',
            'One okay is enough, and the chief gets going. It makes the folders and creates the bots, one after the other: Mara for mail, Rico for research, Mia for marketing and Bruno for bookkeeping.'),
        caption: T('Ein Okay, und das Team entsteht', 'One okay, and the team is there'),
    },
    chats: {
        say: T('Jeder Bot arbeitet in seinem eigenen Ordner und stellt sich in seinem eigenen Chat vor.', 'Each bot works in a folder of its own and introduces itself in its own chat.'),
        caption: T('Jeder Bot hat seinen eigenen Chat', 'Each bot has a chat of its own'),
    },
    outro: {
        say: T('Fünf Bots, bereit für die Arbeit, am Rechner und auf dem Handy. OpenFolk: deine KI-Kollegen im Chat.',
            'Five bots, ready for work, on your computer and on your phone. OpenFolk: your AI colleagues in a chat.'),
        caption: 'openfolk.app',
    },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ffmpeg = (args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: ['ignore', 'inherit', 'inherit'] });
const seconds = (file) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }).trim());

/** The narrator's clips, one per scene, with their length in seconds; {} without the narrator. */
async function narration() {
    if (!VOICE) return {};
    const { synthesize } = await import('../local/src/speech.ts');
    const { inAccount, ownerAccount } = await import('../local/src/store.ts');
    const dir = path.join(WORK, 'audio');
    fs.mkdirSync(dir, { recursive: true });
    const clips = {};
    await inAccount(ownerAccount(), async () => {
        for (const [id, scene] of Object.entries(SCENES)) {
            const audio = await synthesize(scene.say, 'female');
            const raw = path.join(dir, `${id}.${audio.mime === 'audio/wav' ? 'wav' : 'mp3'}`);
            fs.writeFileSync(raw, Buffer.from(audio.data, 'base64'));
            clips[id] = { file: raw, length: seconds(raw) };
            console.log(`narrator: ${id} ${clips[id].length.toFixed(1)} s`);
        }
    });
    return clips;
}

/**
 * The film: a screenshot whenever the page changed, each with the time it was taken, over several pages one after the
 * other. Chromium's screencast only says that something changed: its own frames come in CSS pixels, a screenshot in the
 * pixels of the film. Sharper than Playwright's own video, and a still page costs no frames.
 */
class Tape {
    frames = [];
    length = 0;
    marks = [];
    #cdp = null;
    #from = 0;
    #shots = null;

    async attach(page) {
        const cdp = await page.context().newCDPSession(page);
        this.#cdp = cdp;
        this.#from = Date.now();
        let changed = true;
        cdp.on('Page.screencastFrame', (f) => {
            changed = true;
            cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => undefined);
        });
        await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 20, maxWidth: 320, maxHeight: 180, everyNthFrame: 1 });
        this.#shots = (async () => {
            while (this.#cdp === cdp) {
                if (!changed) { await sleep(8); continue; }
                changed = false;
                const at = this.now();
                const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 93 }).catch(() => null);
                if (!shot || this.#cdp !== cdp) continue;
                const file = path.join(FRAMES, `${String(this.frames.length).padStart(6, '0')}.jpg`);
                fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
                this.frames.push({ file, at });
            }
        })();
    }

    /** Seconds of film so far. */
    now() {
        return this.length + (this.#cdp ? (Date.now() - this.#from) / 1000 : 0);
    }

    async detach() {
        const cdp = this.#cdp;
        this.length = this.now();
        this.#cdp = null;
        await this.#shots;
        await cdp.send('Page.stopScreencast').catch(() => undefined);
    }

    /**
     * Fits every scene to its narrator's clip, so the narrator never waits for the picture: the frames of a scene
     * that ran longer come closer together. `lengths`: seconds per scene id; a scene without one keeps its length.
     */
    retime(lengths) {
        const old = this.marks.map((m, i) => ({ id: m.id, from: m.at, to: this.marks[i + 1]?.at ?? this.length }));
        let at = 0;
        const fitted = old.map((o) => {
            const length = lengths[o.id] ?? o.to - o.from;
            const f = { ...o, at, by: length / (o.to - o.from) };
            at += length;
            return f;
        });
        const move = (t) => {
            const f = fitted.findLast((x) => t >= x.from) ?? fitted[0];
            return f.at + (t - f.from) * f.by;
        };
        for (const f of this.frames) f.at = move(f.at);
        this.marks = fitted.map((f) => ({ id: f.id, at: f.at }));
        this.length = at;
        return fitted;
    }

    /** The list ffmpeg's concat reads: every frame stays until the next one came. */
    list() {
        const lines = [];
        this.frames.forEach((f, i) => {
            const until = this.frames[i + 1]?.at ?? this.length;
            lines.push(`file '${f.file.replaceAll('\\', '/')}'`, `duration ${Math.max(0.001, until - f.at).toFixed(3)}`);
        });
        // concat ignores the last duration without the file named once more
        lines.push(`file '${this.frames.at(-1).file.replaceAll('\\', '/')}'`);
        return lines.join('\n');
    }
}

/** A pointer that follows the mouse and a ring where it clicks: a headless page draws no cursor. */
function pointer() {
    const make = () => {
        if (!document.documentElement || document.getElementById('__pointer')) return;
        const p = document.createElement('div');
        p.id = '__pointer';
        p.style.cssText = 'position:fixed;left:0;top:0;width:26px;height:26px;z-index:2147483647;pointer-events:none;transform:translate(-100px,-100px)';
        p.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 2l15 9-6.6 1.6L16 20l-3 1.3-3.5-7.5L5 18z" fill="#fff" stroke="#15191c" stroke-width="1.5" stroke-linejoin="round"/></svg>';
        document.documentElement.appendChild(p);
        addEventListener('mousemove', (e) => { p.style.transform = `translate(${e.clientX - 4}px,${e.clientY - 2}px)`; }, true);
        addEventListener('mousedown', (e) => {
            const ring = document.createElement('div');
            ring.style.cssText = `position:fixed;left:${e.clientX - 16}px;top:${e.clientY - 16}px;width:32px;height:32px;border-radius:50%;border:3px solid #d97757;z-index:2147483646;pointer-events:none;opacity:.9;transition:transform .35s ease-out,opacity .35s ease-out`;
            document.documentElement.appendChild(ring);
            requestAnimationFrame(() => { ring.style.transform = 'scale(1.9)'; ring.style.opacity = '0'; });
            setTimeout(() => ring.remove(), 450);
        }, true);
    };
    make();
    document.addEventListener('DOMContentLoaded', make);
}

/** The harness serves the web app from test.local; the desktop app's own relay reads "local" in the status line. */
function localRelay(word) {
    const fix = () => {
        const line = document.querySelector('#agent-status span');
        if (line && line.textContent.includes('test.local')) line.textContent = line.textContent.replace(/ · [^·]*test\.local/, ` · ${word}`);
    };
    new MutationObserver(fix).observe(document, { childList: true, subtree: true, characterData: true });
}

/** Moves the pointer to the middle of an element in sight and clicks it, like a hand would. */
async function click(page, target, { after = 350 } = {}) {
    const el = typeof target === 'string' ? page.locator(target).first() : target;
    await el.scrollIntoViewIfNeeded();
    const box = await el.boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + Math.min(box.height / 2, 60);
    await page.mouse.move(x, y, { steps: 28 });
    await page.waitForTimeout(220);
    await page.mouse.click(x, y);
    await page.waitForTimeout(after);
}

/** The German and English texts of the desktop app, as its main process hands them to the setup page. */
function desktopTexts() {
    const lines = fs.readFileSync(path.join(ROOT, 'desktop', 'main.js'), 'utf8').split('\n');
    const from = lines.findIndex((l) => l === `    ${LANG}: {`);
    const to = lines.findIndex((l, i) => i > from && /^ {4}\},?$/.test(l));
    return new Function(`return ({${lines.slice(from + 1, to).join('\n')}})`)();
}

async function main() {
    fs.rmSync(WORK, { recursive: true, force: true });
    fs.mkdirSync(FRAMES, { recursive: true });
    const clips = await narration();
    const tape = new Tape();
    const browser = await chromium.launch();

    /** One scene: its mark for narrator and caption, what happens, and it lasts at least as long as the narrator speaks. */
    const scene = async (id, page, run) => {
        const from = tape.now();
        tape.marks.push({ id, at: from });
        await run();
        const rest = (clips[id]?.length ?? 0) + BREATH - (tape.now() - from);
        if (rest > 0) await page.waitForTimeout(rest * 1000);
    };

    try {
        // ------------------------------------------------------------ title
        const logo = fs.readFileSync(path.join(ROOT, 'webapp', 'icons', 'logo.svg'), 'utf8');
        const card = async (id, title, line) => {
            const ctx = await browser.newContext(view(1.5));
            const page = await ctx.newPage();
            await page.setContent(`<body style="margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:26px;background:#0b141a;font-family:'Segoe UI',system-ui,sans-serif;color:#e9edef">
                <div id="logo" style="width:150px;height:150px;opacity:0;transform:scale(.92);transition:opacity .5s,transform .5s">${logo}</div>
                <h1 id="title" style="margin:0;font-size:54px;font-weight:650;letter-spacing:-.5px;opacity:0;transition:opacity .5s .25s">${title}</h1>
                <p id="line" style="margin:0;font-size:25px;color:#8696a0;opacity:0;transition:opacity .5s .5s">${line}</p></body>`);
            await tape.attach(page);
            await scene(id, page, async () => {
                await page.evaluate(() => { for (const n of document.querySelectorAll('#logo,#title,#line')) { n.style.opacity = '1'; n.style.transform = 'none'; } });
                await page.waitForTimeout(2600);
            });
            await tape.detach();
            await ctx.close();
        };
        await card('intro', 'OpenFolk', T('In zwei Minuten eingerichtet', 'Set up in two minutes'));

        // ------------------------------------------------------------ the desktop app's setup page
        {
            const texts = desktopTexts();
            const ctx = await browser.newContext({ ...view(1.6), bypassCSP: true, locale: T('de-DE', 'en-US') });
            await ctx.addInitScript(`
                window.openfolkDesktop = {
                    info: async () => ({ engine: '', mode: '', url: '', language: ${JSON.stringify(LANG)}, version: '1.3.0', platform: 'win32', home: 'C:/Users/alex', defaultRoot: ${JSON.stringify(FOLDER)}, roots: [], envRoots: '', texts: ${JSON.stringify(texts)} }),
                    saveAddress: async () => ({}), chooseLocal: async () => ({}), machineSetup: async () => ({}), machineDrop: async () => {},
                    pickFolder: async () => ${JSON.stringify(FOLDER)}, findRepos: async () => [], windowOnly: async () => ({}), joinServer: async () => ({}),
                    qrJoinStart: async () => ({}), qrJoinStop: async () => {}, onQrJoin: () => {},
                    aiStatus: async () => ({ ok: true, known: true, ready: false }), aiLogin: async () => {}, onAiState: (handler) => { window.__aiEvent = handler; },
                    aiKey: async () => ({}), aiTry: async () => ({}), aiHermes: async () => ({ state: 'missing' }), aiCancel: async () => {},
                };`);
            await ctx.addInitScript(pointer);
            const page = await ctx.newPage();
            await page.goto(pathToFileURL(path.join(ROOT, 'desktop', 'setup.html')).href);
            await page.waitForFunction(() => document.getElementById('info').textContent !== '');
            await page.mouse.move(820, 520);
            await tape.attach(page);
            await scene('engine', page, async () => {
                await page.waitForTimeout(2200);
                await click(page, '#ai-login');
                await page.evaluate(() => window.__aiEvent({ state: 'browser' }));
                await page.waitForTimeout(2400);
                await page.evaluate(() => window.__aiEvent({ state: 'done' }));
                await page.waitForTimeout(900);
            });
            await scene('fork', page, async () => {
                await page.waitForTimeout(2600);
                await click(page, '#fork-new');
            });
            await scene('folder', page, async () => {
                await page.waitForTimeout(1800);
                await click(page, '#local', { after: 900 });
            });
            await tape.detach();
            await ctx.close();
        }

        // ------------------------------------------------------------ the web app: the chief sets OpenFolk up
        {
            const stamp = () => new Date().toISOString();
            let entries = 0;
            const answered = [];
            let sentText = null;
            const h = await start(browser, {
                bots: [CHIEF], online: ['desk'], language: LANG, dark: true, secure: true, locale: T('de-DE', 'en-US'), context: view(1.5),
                before: `(${pointer})();(${localRelay})(${JSON.stringify(T('lokal', 'local'))});`,
                onSend: async (f, push) => {
                    if (f.type === 'approval_reply') {
                        answered.push(f);
                        await push({ type: 'approval_done', machine: 'desk', id: f.id, chatId: 'chief', result: T('beantwortet', 'answered') });
                    }
                    if (f.type === 'send') sentText = f.text;
                },
            });
            const p = h.page;
            // What a backend with a Claude subscription reports after the sign-in: its models, the account, the limits
            await h.push({ type: 'models', machine: 'desk', models: [
                { value: 'default', resolvedModel: 'claude-opus-5-5', displayName: 'Default (recommended)' },
                { value: 'opus', resolvedModel: 'claude-opus-5-5', displayName: 'Opus 5.5' },
                { value: 'sonnet', resolvedModel: 'claude-sonnet-5-5', displayName: 'Sonnet 5.5' },
                { value: 'haiku', resolvedModel: 'claude-haiku-5-5', displayName: 'Haiku 5.5' }] });
            await h.push({ type: 'account', subscription: 'max', model: 'claude-opus-5-5', version: '2.5.0', apiKeySource: 'none' });
            await h.push({ type: 'usage', usage: { status: 'allowed', fiveHour: { utilization: 0.04 }, sevenDay: { utilization: 0.02 }, updatedAt: '' } });
            await h.wait(300);
            const to = (chat) => ({ machine: 'desk', chatId: chat, botId: chat });
            const working = (chat, activity) => h.push({ type: 'state', machine: 'desk', botId: chat, chatId: chat, state: 'thinking', activity });
            const idle = (chat) => h.push({ type: 'state', machine: 'desk', botId: chat, chatId: chat, state: 'idle' });
            const event = (chat, text) => h.push({ type: 'user', ...to(chat), entry: { id: `e${++entries}`, role: 'event', text, ts: stamp() } });
            let tools = [];
            const tool = async (chat, name, summary, ms = 450) => {
                const t = { id: `t${++entries}`, name, summary, ok: true };
                tools.push(t);
                await h.push({ type: 'tool', ...to(chat), tool: t });
                await h.wait(ms);
            };
            /** The bot writes: the text arrives in pieces, then the turn ends with the whole entry. */
            const says = async (chat, text, { pace = 26 } = {}) => {
                for (const piece of text.match(/\S+\s*/g)) {
                    await h.push({ type: 'delta', ...to(chat), text: piece });
                    await h.wait(pace);
                }
                await h.push({ type: 'done', ...to(chat), durationMs: 5000, entry: { id: `a${++entries}`, role: 'assistant', botId: chat, ts: stamp(), text, tools: tools.map((t) => ({ ...t, deferred: true })) } });
                tools = [];
                await idle(chat);
            };
            const asks = async (id, question, header, options) => {
                await h.push({ type: 'state', machine: 'desk', botId: 'chief', chatId: 'chief', state: 'waiting' });
                await h.push({ type: 'approval', machine: 'desk', approval: { id, chatId: 'chief', botId: 'chief', kind: 'question', tool: 'AskUserQuestion', summary: '', detail: '', machine: 'desk', ts: stamp(),
                    questions: [{ question, header, multiSelect: false, options: options.map(([label, description]) => ({ label, description })) }] } });
                await h.wait(300);
            };
            const pick = async (id, label, look = 1500) => {
                await h.wait(look);
                await click(p, p.locator(`.approval[data-approval=${id}] .option`, { hasText: label }).first(), { after: 500 });
            };

            await p.mouse.move(900, 420);
            await tape.attach(p);
            await scene('chief', p, async () => {
                await h.wait(1300);
                await click(p, p.locator('#chat-list li', { hasText: CHIEF.name }).first(), { after: 600 });
                await event('chief', T(`${CHIEF.name}, die Leitung deiner Bots, richtet OpenFolk mit dir ein und stellt zuerst ein paar Fragen.`, `${CHIEF.name}, the chief of your bots, sets OpenFolk up with you and asks a few questions first.`));
                await working('chief', 'list_bots');
                await h.wait(700);
                await tool('chief', 'mcp__openfolk__list_bots', '');
                await tool('chief', 'mcp__openfolk__list_folders', '');
                await tool('chief', 'Bash', `ls ${FOLDER}`);
                await says('chief', T(`Hallo, ich bin der **Chef**: dein erster Bot und die Leitung aller weiteren. Ich habe mich umgesehen: Der Ordner \`${FOLDER}\` ist noch leer, andere Bots gibt es noch nicht.\n\nBevor wir loslegen, ein paar kurze Fragen.`,
                    `Hello, I am the **chief**: your first bot and the lead of all others. I had a look around: the folder \`${FOLDER}\` is still empty and there are no other bots yet.\n\nA few short questions before we start.`));
            });
            await scene('questions', p, async () => {
                await asks('q1', T('Wie viel Erfahrung hast du mit KI und KI-Agenten?', 'How much experience do you have with AI and AI agents?'), T('Erfahrung', 'Experience'), [
                    [T('Etwas', 'Some'), T('Ich nutze ChatGPT oder Claude ab und zu', 'I use ChatGPT or Claude now and then')],
                    [T('Neu', 'New'), T('Ich fange gerade erst an', 'I am just starting out')],
                    [T('Erfahren', 'Experienced'), T('Ich arbeite täglich mit KI-Agenten', 'I work with AI agents every day')]]);
                await pick('q1', T('Etwas', 'Some'), 2600);
                await working('chief', 'remember_fact');
                await tool('chief', 'mcp__openfolk__remember_fact', T('ki-erfahrung', 'ai-experience'), 600);
                await asks('q2', T('Soll ich dir helfen, OpenFolk einzurichten?', 'Shall I help you set OpenFolk up?'), T('Einrichtung', 'Setup'), [
                    [T('Ja, Schritt für Schritt', 'Yes, step by step'), T('Ich schlage vor, du entscheidest', 'I suggest, you decide')],
                    [T('Nein, ich richte selbst ein', 'No, I set it up myself'), T('Du kannst mich jederzeit später fragen', 'You can ask me any time later')]]);
                await pick('q2', T('Ja, Schritt', 'Yes, step'), 1700);
                await working('chief', 'remember_fact');
                await h.wait(600);
                await asks('q3', T('Wofür soll OpenFolk da sein?', 'What is OpenFolk for?'), T('Ziel', 'Goal'), [
                    [T('Arbeit im Büro', 'Office work'), T('Mail, Recherche, Marketing, Buchhaltung', 'Mail, research, marketing, bookkeeping')],
                    [T('Programmieren', 'Programming'), T('An eigenen Projekten und Repos', 'On your own projects and repos')],
                    [T('Erst mal ausprobieren', 'Just trying it out'), T('Ein Bot zum Kennenlernen', 'One bot to get to know it')]]);
                await pick('q3', T('Arbeit im Büro', 'Office work'), 2200);
            });
            const tree = TEAM.map((b, i) => `${i === TEAM.length - 1 ? '└─' : '├─'} ${b.dir}/`).join('\n');
            await scene('proposal', p, async () => {
                await working('chief', 'remember_fact');
                await tool('chief', 'mcp__openfolk__remember_fact', T('openfolk-ziel', 'openfolk-goal'), 700);
                await says('chief', `${T('Mein Vorschlag: ein Unterordner je Arbeitsgebiet, jeder Bot in seinem eigenen.', 'My suggestion: one subfolder per field of work, each bot in its own.')}\n\n\`\`\`\nopenfolk/\n${tree}\n\`\`\`\n\n${T('Dazu ein kleines Startteam:', 'And a small starting team:')}\n\n${
                    TEAM.map((b) => `- **${b.name}** · ${b.area}: ${b.role}`).join('\n')}\n\n${T('Soll ich Ordner und Bots so anlegen?', 'Shall I create the folders and bots like this?')}`, { pace: 34 });
            });
            await scene('team', p, async () => {
                await h.wait(1200);
                await click(p, '.pane:not([hidden]) [data-el=text]', { after: 200 });
                await p.keyboard.type(T('Ja, leg los.', 'Yes, go ahead.'), { delay: 75 });
                await h.wait(350);
                await click(p, '.pane:not([hidden]) [data-el=btn-send]', { after: 250 });
                if (sentText) await h.push({ type: 'user', ...to('chief'), entry: { id: 'u1', role: 'user', from: 'me', text: sentText, ts: stamp(), readAt: stamp() } });
                await working('chief', 'mkdir');
                await h.wait(600);
                await tool('chief', 'Bash', `mkdir ${TEAM.map((b) => b.dir).join(' ')}`, 700);
                for (const b of TEAM) {
                    await working('chief', 'create_bot');
                    await tool('chief', 'mcp__openfolk__create_bot', b.name, 500);
                    h.state.bots.push({ id: b.id, name: b.name, area: b.area, role: b.role, folder: `${FOLDER}/${b.dir}`, model: 'default', approval: 'risky', tone: '', avatar: '', machine: 'desk' });
                    // the bot list carries the states too: the chief and the new bots stay at work in it
                    Object.assign(h.state.states, { chief: 'thinking', [b.id]: 'thinking' });
                    Object.assign(h.state.activity, { chief: 'create_bot', [b.id]: T('Richtet sich ein', 'Setting itself up') });
                    await h.sendBots();
                    await event('chief', T(`${CHIEF.name} hat den Bot ${b.name} angelegt; er richtet sich in seinem eigenen Chat ein.`, `${CHIEF.name} created the bot ${b.name}; it sets itself up in its own chat.`));
                    await working(b.id, T('Richtet sich ein', 'Setting itself up'));
                    await h.wait(1300);
                }
                const names = `${TEAM.slice(0, -1).map((b) => b.name).join(', ')} ${T('und', 'and')} ${TEAM.at(-1).name}`;
                await says('chief', T(`Fertig, dein Team steht: ${names} richten sich gerade in ihren eigenen Chats ein und stellen dir dort ein, zwei Fragen.\n\nAufträge schreibst du jedem direkt, oder mir: Ich verteile sie.`,
                    `Done, your team is there: ${names} are setting themselves up in their own chats and ask you a question or two there.\n\nWrite jobs to each of them directly, or to me: I hand them out.`));
                await h.wait(1500);
            });
            await scene('chats', p, async () => {
                for (const b of TEAM) {
                    const text = T(`Hallo, ich bin ${b.name} und kümmere mich um ${b.area}. Mein Ordner ist \`${FOLDER}/${b.dir}\`.\n\nZwei kurze Fragen, dann lege ich los.`,
                        `Hello, I am ${b.name} and I look after ${b.area.toLowerCase()}. My folder is \`${FOLDER}/${b.dir}\`.\n\nTwo short questions, then I start.`);
                    const entry = { id: `a${++entries}`, role: 'assistant', botId: b.id, ts: stamp(), text };
                    h.state.history[b.id] = [entry];
                    await h.push({ type: 'done', ...to(b.id), durationMs: 3000, entry });
                    await idle(b.id);
                    await h.wait(450);
                }
                await h.wait(500);
                await click(p, p.locator('#chat-list li', { hasText: TEAM[0].name }).first(), { after: 1200 });
            });
            await tape.detach();
            if (answered.length !== 3 || !sentText) console.log(`WARNING: the storyboard did not run through (answers: ${answered.length}, message sent: ${Boolean(sentText)})`);
            if (h.errors.length) console.log(`WARNING: script errors in the web app: ${h.errors.join(' | ')}`);
            await h.close();
        }

        await card('outro', 'OpenFolk', T('Deine KI-Kollegen im Chat · openfolk.app', 'Your AI colleagues in a chat · openfolk.app'));
    } finally {
        await browser.close();
    }

    // ---------------------------------------------------------------- the film
    if (VOICE) {
        for (const f of tape.retime(Object.fromEntries(Object.entries(clips).map(([id, c]) => [id, c.length + BREATH])))) {
            if (f.by < 0.8) console.log(`NOTE: scene ${f.id} runs ${(1 / f.by).toFixed(2)} times as fast as recorded: give the narrator more to say there, or the scene less to do`);
        }
    }
    const list = path.join(WORK, 'frames.txt');
    fs.writeFileSync(list, tape.list());
    const end = (i) => tape.marks[i + 1]?.at ?? tape.length;
    // drawtext reads each caption from a file of its own: no escaping of colons and commas
    const captions = tape.marks.map((m, i) => {
        const file = path.join(WORK, `caption-${m.id}.txt`);
        fs.writeFileSync(file, SCENES[m.id].caption);
        const esc = (s) => s.replaceAll('\\', '/').replace(':', '\\:');
        return `drawtext=fontfile='${esc(FONT)}':textfile='${esc(file)}':fontcolor=white:fontsize=38:x=(w-text_w)/2:y=${PAGE_HEIGHT}+(${BAND}-text_h)/2:enable='between(t,${m.at.toFixed(2)},${end(i).toFixed(2)})'`;
    });
    const video = `[0:v]fps=30,scale=${WIDTH}:${PAGE_HEIGHT}:flags=lanczos,pad=${WIDTH}:${PAGE_HEIGHT + BAND}:0:0:color=0x${BAND_COLOR},${captions.join(',')},format=yuv420p[v]`;
    const inputs = ['-f', 'concat', '-safe', '0', '-i', list];
    const map = ['-map', '[v]'];
    const spoken = tape.marks.filter((m) => clips[m.id]);
    if (spoken.length) {
        // The narrator's track first, on its own: mixed in the same run as the film, ffmpeg ended it after the first clip
        const track = path.join(WORK, 'narrator.wav');
        const mix = `${spoken.map((m, i) => `[${i}:a]aresample=48000,adelay=${Math.round((m.at + 0.1) * 1000)}:all=1[a${i}]`).join(';')};${spoken.map((_, i) => `[a${i}]`).join('')}amix=inputs=${spoken.length}:normalize=0,apad[a]`;
        ffmpeg([...spoken.flatMap((m) => ['-i', clips[m.id].file]), '-filter_complex', mix, '-map', '[a]', '-t', tape.length.toFixed(2), track]);
        inputs.push('-i', track);
        map.push('-map', '1:a', '-c:a', 'aac', '-b:a', '160k');
    }
    const target = path.join(OUT, `openfolk-setup-${LANG}.mp4`);
    ffmpeg([...inputs, '-filter_complex', video, ...map, '-c:v', 'libx264', '-preset', 'slow', '-crf', '19', '-movflags', '+faststart', '-t', tape.length.toFixed(2), target]);

    // Subtitles with the narrator's full text, for players that show them
    const clock = (s) => `${new Date(s * 1000).toISOString().slice(11, 19)},${String(Math.round((s % 1) * 1000)).padStart(3, '0')}`;
    fs.writeFileSync(path.join(OUT, `openfolk-setup-${LANG}.srt`), tape.marks.map((m, i) => `${i + 1}\n${clock(m.at + 0.1)} --> ${clock(Math.min(end(i), m.at + 0.1 + (clips[m.id]?.length ?? 4)))}\n${SCENES[m.id].say}\n`).join('\n'));
    console.log(`${path.relative(ROOT, target)}: ${tape.length.toFixed(1)} s, ${tape.frames.length} frames, ${(fs.statSync(target).size / 1e6).toFixed(1)} MB`);
    for (const m of tape.marks) console.log(`  ${m.at.toFixed(1).padStart(6)} s  ${m.id}`);
}

await main();
