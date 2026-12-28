// Raw store pictures (no headline) of the web app of a release with invented bots, in a real German and English UI. The scaffold of
// the browser tests (tests/browser/harness.mjs) serves the app and plays the backend: no relay, no account, no key,
// and nothing on demo.openfolk.app is touched. The web app comes from git, so unreleased changes stay out.
//
//   node mobile/store/demo-screenshots.mjs [--only=iphone,ipad,play] [--lang=en,de] [--shot=1,3] [--ref=<commit>]
//
// Output: mobile/store/screenshots-demo/<device>/<lang>/NN-<name>.png in the sizes of screenshots.mjs.
// --ref: the release's commit; default is the last one that changed the version in package.json.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import QRCode from 'qrcode';
import { start } from '../../tests/browser/harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const OUT = path.join(HERE, 'screenshots-demo');
const DEVICES = {
    iphone: { viewport: { width: 402, height: 874 }, deviceScaleFactor: 3 },
    ipad: { viewport: { width: 1032, height: 1376 }, deviceScaleFactor: 2 },
    play: { viewport: { width: 360, height: 720 }, deviceScaleFactor: 3 },
};
const LOCALES = { en: 'en-US', de: 'de-DE' };
/** A reserved name (RFC 2606): the address in the pictures can never belong to anyone. */
const HOST = 'home.example';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const only = (args.only || Object.keys(DEVICES).join(',')).split(',');
const langs = (args.lang || 'en,de').split(',');

// A fixed morning, so the times in the pictures do not depend on when they were drawn
const DAY = '2026-11-09';
const at = (time) => new Date(`${DAY}T${time}:00`).toISOString();

/** Everything a person reads, per language. */
const TEXTS = {
    en: {
        machines: { desk: 'Home', cloud: 'Office' },
        bots: { nora: ['Nora', 'Website'], emil: ['Emil', 'Accounting'], ida: ['Ida', 'Online shop'], jonas: ['Jonas', 'Support'], mila: ['Mila', 'Newsletter'], theo: ['Theo', 'Server'] },
        job: 'The contact form sends no mail, find out why and fix it.',
        found: 'Found it: since the move, the form has been using the old mail server, which no longer accepts anything. The error was only in the log.\n\n**Fixed**\n- New mail server entered\n- Failed messages now show an error\n- 3 lost requests recovered and delivered',
        thanks: 'Great! Please test it once more.',
        tested: 'Test message sent and received after 4 seconds. The form works again.',
        deploy: 'Then put the new version online, please.',
        ready: 'All 48 tests pass. May I go ahead?',
        approval: { summary: './deploy.sh live', detail: 'Puts the new contact form online' },
        voice: 'I am on the train. Please check which invoices are still open, and write a friendly reminder for everything older than 30 days. Drafts only, do not send anything yet.',
        voiceAnswer: 'Done. 4 invoices are open, 2 of them for more than 30 days:\n\n| Invoice | Open for | Amount |\n|---|---|---|\n| 1042 | 41 days | €480 |\n| 1047 | 34 days | €1,250 |\n\nBoth reminders are ready as drafts. Nothing has been sent.',
        routine: 'Morning report',
        routinePrompt: 'Check server, backups and website, and sum up the night.',
        report: '**Good morning! All quiet last night.**\n\n- **Backup:** complete at 3:10 AM, 3.2 GB\n- **Website:** reachable all night\n- **Updates:** 2 installed, no restart needed\n- **Storage:** 61% used\n\n**For you today:** the certificate of the shop expires in 12 days. Shall I renew it?',
        renew: 'Yes, please renew it.',
        renewed: 'Renewed, valid for another 90 days.',
        list: { emil: 'Both reminders are ready as drafts.', jonas: 'Three new requests answered, one is for you.', mila: 'The November issue is ready to read.', theo: 'Good morning! All quiet last night.' },
        activity: { nora: 'Testing the contact form', ida: 'Updating 24 product pages' },
        idaDone: '24 product pages updated.',
        idaJob: 'Please update the product pages for winter.',
    },
    de: {
        machines: { desk: 'Zuhause', cloud: 'Büro' },
        bots: { nora: ['Nora', 'Website'], emil: ['Emil', 'Buchhaltung'], ida: ['Ida', 'Onlineshop'], jonas: ['Jonas', 'Support'], mila: ['Mila', 'Newsletter'], theo: ['Theo', 'Server'] },
        job: 'Das Kontaktformular verschickt keine Mails, finde heraus warum und behebe es.',
        found: 'Gefunden: Seit dem Umzug nutzt das Formular noch den alten Mailserver, und der nimmt nichts mehr an. Der Fehler stand nur im Protokoll.\n\n**Behoben**\n- Neuen Mailserver eingetragen\n- Fehlgeschlagene Nachrichten zeigen jetzt einen Fehler\n- 3 verlorene Anfragen gerettet und zugestellt',
        thanks: 'Super! Teste es bitte noch einmal.',
        tested: 'Testnachricht verschickt und nach 4 Sekunden angekommen. Das Formular funktioniert wieder.',
        deploy: 'Dann stell die neue Version bitte online.',
        ready: 'Alle 48 Tests bestanden. Darf ich?',
        approval: { summary: './deploy.sh live', detail: 'Stellt das neue Kontaktformular online' },
        voice: 'Ich sitze gerade im Zug. Schau bitte nach, welche Rechnungen noch offen sind, und schreib für alles, was älter als 30 Tage ist, eine freundliche Erinnerung. Nur als Entwurf, noch nichts verschicken.',
        voiceAnswer: 'Erledigt. 4 Rechnungen sind offen, 2 davon seit mehr als 30 Tagen:\n\n| Rechnung | Offen seit | Betrag |\n|---|---|---|\n| 1042 | 41 Tagen | 480 € |\n| 1047 | 34 Tagen | 1.250 € |\n\nBeide Erinnerungen liegen als Entwurf bereit. Verschickt ist noch nichts.',
        routine: 'Morgenbericht',
        routinePrompt: 'Prüfe Server, Backups und Website und fasse die Nacht zusammen.',
        report: '**Guten Morgen! Die Nacht war ruhig.**\n\n- **Backup:** um 3:10 Uhr fertig, 3,2 GB\n- **Website:** die ganze Nacht erreichbar\n- **Updates:** 2 installiert, kein Neustart nötig\n- **Speicher:** zu 61 % belegt\n\n**Für dich heute:** Das Zertifikat des Shops läuft in 12 Tagen ab. Soll ich es erneuern?',
        renew: 'Ja, bitte erneuern.',
        renewed: 'Erneuert, es gilt jetzt weitere 90 Tage.',
        list: { emil: 'Beide Erinnerungen liegen als Entwurf bereit.', jonas: 'Drei neue Anfragen beantwortet, eine ist für dich.', mila: 'Die November-Ausgabe ist fertig zum Lesen.', theo: 'Guten Morgen! Die Nacht war ruhig.' },
        activity: { nora: 'Testet das Kontaktformular', ida: 'Aktualisiert 24 Produktseiten' },
        idaDone: '24 Produktseiten aktualisiert.',
        idaJob: 'Bring bitte die Produktseiten auf Winter.',
    },
};

const user = (id, time, text, extra = {}) => ({ id, role: 'user', from: 'me', text, ts: at(time), readAt: at(time), ...extra });
const answer = (id, time, botId, text) => ({ id, role: 'assistant', botId, text, ts: at(time) });

/** The state all pictures start from; `o` changes what one of them needs. */
function options(lang, device, webapp, o = {}) {
    const x = TEXTS[lang];
    return {
        // The small Play screen has room for five rows above the tab bar
        bots: Object.entries(x.bots).filter(([id]) => device !== 'play' || id !== 'mila').map(([id, [name, area]]) => ({
            id, name, area, role: area, folder: `/work/${id}`, model: 'default', approval: 'risky', tone: '', avatar: '', machine: ['jonas', 'mila'].includes(id) ? 'cloud' : 'desk',
        })),
        history: {
            nora: [answer('n4', '09:12', 'nora', x.tested)],
            ida: [answer('i2', '08:51', 'ida', x.idaDone)],
            emil: [answer('e1', '08:44', 'emil', x.list.emil)],
            jonas: [answer('j1', '08:30', 'jonas', x.list.jonas)],
            mila: [answer('m1', '08:12', 'mila', x.list.mila)],
            theo: [answer('t1', '07:00', 'theo', x.list.theo)],
            ...o.history,
        },
        states: {}, activity: {}, activeChats: {}, ...o.live,
        online: ['desk', 'cloud'], now: new Date(`${DAY}T09:16:00`), language: lang, locale: LOCALES[lang], host: HOST, webapp, secure: true,
        context: { ...DEVICES[device], isMobile: true, hasTouch: true },
        onSend: o.onSend,
    };
}

const toEnd = (h) => h.page.evaluate(() => { for (const m of document.querySelectorAll('[data-el=messages]')) m.scrollTop = m.scrollHeight; });

/** One picture each: what differs from the common state, and the way to it. */
const SHOTS = [
    {
        name: '01-chat', chat: 'nora',
        // The small Play screen shows the job and its result only, else the job scrolls out at the top
        options: (x, device) => ({ history: { nora: [user('n1', '09:02', x.job), answer('n2', '09:09', 'nora', x.found), user('n3', '09:11', x.thanks), answer('n4', '09:12', 'nora', x.tested)].slice(0, device === 'play' ? 2 : 4) } }),
    },
    {
        // The iPad shows list and chat side by side: a working bot's chat instead of an empty half
        name: '02-list', chat: (device) => (device === 'ipad' ? 'nora' : ''),
        options: (x) => ({ history: { nora: [user('n1', '09:02', x.job)], ida: [user('i1', '08:51', x.idaJob)] }, live: { states: { nora: 'thinking', ida: 'thinking' }, activity: x.activity, activeChats: { nora: 'nora', ida: 'ida' } } }),
    },
    {
        name: '03-approval', chat: 'nora',
        options: (x, device) => ({ history: { nora: [...(device === 'play' ? [] : [answer('n4', '09:12', 'nora', x.tested)]), user('n5', '09:14', x.deploy), answer('n6', '09:15', 'nora', x.ready)] }, live: { states: { nora: 'waiting' }, activeChats: { nora: 'nora' } } }),
        before: (h, x) => h.push({ type: 'approval', machine: 'desk', approval: { id: 'ap1', chatId: 'nora', botId: 'nora', kind: 'tool', tool: 'Bash', machine: 'desk', risk: 'leaves', ts: at('09:15'), ...x.approval } }),
    },
    {
        name: '04-voice', chat: 'emil',
        options: (x) => ({ history: { emil: [
            user('e1', '08:40', x.voice, { voice: true, attachments: [{ name: 'voice.webm', type: 'audio/webm', path: 'voice.webm', size: 90_000, durationMs: 14_000 }] }), answer('e2', '08:44', 'emil', x.voiceAnswer)] } }),
    },
    {
        name: '05-routine', chat: 'theo',
        options: (x) => ({ history: { theo: [user('t0', '07:00', x.routinePrompt, { from: `routine:${x.routine}` }), answer('t1', '07:01', 'theo', x.report), user('t2', '07:24', x.renew), answer('t3', '07:26', 'theo', x.renewed)] } }),
    },
    {
        // Opened over the chat as from the logo's menu: the settings behind it would show names of other vendors
        name: '06-pairing', chat: (device) => (device === 'ipad' ? 'nora' : ''),
        options: () => ({
            onSend: async (f, push) => {
                if (f.type !== 'pair_link') return;
                // Neither a token nor a key, and an address nobody can own: scanning it leads nowhere
                const url = `https://${HOST}/#pair=DEMO-NOT-VALID&e2e=DEMO-NOT-VALID`;
                await push({ type: 'pair_link', machine: 'desk', url, expiresAt: at('09:26'), svg: await QRCode.toString(url, { type: 'svg', margin: 2 }), e2e: true });
            },
        }),
        after: async (h) => {
            await h.page.evaluate(() => document.getElementById('pair-create').click());
            await h.page.waitForSelector('#pair-box svg');
        },
    },
];

async function draw(browser, webapp, device, lang) {
    const x = TEXTS[lang];
    const dir = path.join(OUT, device, lang);
    fs.mkdirSync(dir, { recursive: true });
    for (const s of SHOTS.filter((s) => !args.shot || args.shot.split(',').includes(String(Number(s.name.slice(0, 2)))))) {
        const h = await start(browser, options(lang, device, webapp, s.options(x, device)));
        const settings = { language: lang, updatedAt: at('06:00'), machineLabels: x.machines };
        await h.push({ type: 'settings', machine: 'desk', settings });
        await s.before?.(h, x);
        const chat = typeof s.chat === 'function' ? s.chat(device) : s.chat;
        if (chat) {
            await h.openChat(x.bots[chat][0]);
            await toEnd(h);
        }
        await s.after?.(h);
        await h.wait(700);
        // The picture must really be in its language, else it repeats the mistake it is there to fix
        const shown = await h.page.evaluate(() => document.documentElement.lang);
        if (shown !== lang) throw new Error(`${s.name}: UI is ${shown}, not ${lang}`);
        if (h.errors.length) throw new Error(`${s.name}: ${h.errors.join('; ')}`);
        await h.page.screenshot({ path: path.join(dir, `${s.name}.png`) });
        console.log(path.relative(HERE, path.join(dir, `${s.name}.png`)));
        await h.close();
    }
}

const git = (...a) => execFileSync('git', a, { cwd: ROOT, maxBuffer: 1 << 28 });
const ref = args.ref || git('log', '-1', '--format=%h', '-G"version":', '--', 'package.json').toString().trim();
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-store-'));
const browser = await chromium.launch();
try {
    console.log(`web app of ${ref}, version ${JSON.parse(git('show', `${ref}:package.json`).toString()).version}`);
    fs.writeFileSync(path.join(temp, 'webapp.tar'), git('archive', '--format=tar', ref, 'webapp'));
    execFileSync('tar', ['-xf', 'webapp.tar'], { cwd: temp });
    const jobs = await Promise.allSettled(only.flatMap((device) => langs.map((lang) => draw(browser, path.join(temp, 'webapp'), device, lang))));
    const failed = jobs.filter((j) => j.status === 'rejected');
    for (const j of failed) console.error(j.reason);
    if (failed.length) process.exitCode = 1;
} finally {
    await browser.close();
    fs.rmSync(temp, { recursive: true, force: true });
}
