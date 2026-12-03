// Saving a bot with a folder outside the machine's ALLOWED_ROOTS: the backend's refusal (a plain message without a
// code, English or German) gets a note on how to allow more folders. Other errors do not.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    let answer = { ok: false, message: 'Folder is not under C:/Users/sven: D:/Work/site' };
    const h = await start({
        online: ['desk'],
        bots: [bot('web', 'Web Wanda')],
        async onSend(f, push) {
            if (f.type === 'folder_check' && f.folder === 'D:/Work/site') await push({ type: 'folder_checked', asked: f.folder, ...answer });
        },
    });
    const p = h.page;
    const error = () => p.evaluate(() => { const e = document.getElementById('editor-error'); return { visible: !e.hidden, text: e.textContent, head: e.firstChild.textContent, roots: e.querySelector('.error-roots')?.textContent || '', hint: e.querySelector('.error-hint')?.textContent || '' }; });
    const save = async () => {
        await p.fill('#editor-folder', 'D:/Work/site');
        await h.wait(100);
        await p.evaluate(() => document.getElementById('editor-form').requestSubmit());
        await h.wait(300);
        return error();
    };

    await p.evaluate(() => openEditor(null));
    await p.fill('#editor-name', 'Site');
    let e = await save();
    check('the refusal names the refused folder first, the allowed ones as a list below', e.visible && e.head === 'This folder is not allowed: D:/Work/site' && e.roots === 'Allowed folders:\nC:/Users/sven', e);
    check('and how to allow more: ALLOWED_ROOTS, separator, restart', e.hint.includes('ALLOWED_ROOTS') && e.hint.includes('";"') && e.hint.includes('restart'), e.hint);
    check('where: the desktop app\'s .env, a user variable, Docker', e.hint.includes('%APPDATA%\\OpenFolk\\.env') && e.hint.includes('user environment variable') && e.hint.includes('WORK_DIR'), e.hint);

    // Since 0.2.1 the answer names folder and allowed folders apart: the text no longer matters (a third language,
    // a folder with ": " in its name)
    answer = { ok: false, message: 'Dossier refusé', refused: { folder: 'D:/Work/a: b', roots: ['C:/Users/sven', 'E:/Projects'] } };
    e = await save();
    check('a refusal with its fields: read from them, not from the text', e.visible && e.head === 'This folder is not allowed: D:/Work/a: b'
        && e.roots === 'Allowed folders:\nC:/Users/sven\nE:/Projects' && e.hint.includes('ALLOWED_ROOTS'), e);

    answer = { ok: false, message: 'Ordner liegt nicht unter C:/Users/sven: D:/Work/site' };
    e = await save();
    check('German refusal of a backend in German: split the same, worded by the language of the app', e.visible && e.head === 'This folder is not allowed: D:/Work/site' && e.roots === 'Allowed folders:\nC:/Users/sven' && e.hint.includes('ALLOWED_ROOTS'), e);

    await p.evaluate(() => { localStorage.setItem('openfolk-language', 'de'); });
    await p.reload();
    await h.wait(500);
    await p.evaluate(() => openEditor(null));
    await p.fill('#editor-name', 'Site');
    e = await save();
    check('app in German: heading and list in German', e.head === 'Dieser Ordner ist nicht freigegeben: D:/Work/site' && e.roots === 'Freigegebene Ordner:\nC:/Users/sven', e);
    await p.evaluate(() => { localStorage.setItem('openfolk-language', 'en'); });
    await p.reload();
    await h.wait(500);
    await p.evaluate(() => openEditor(null));
    await p.fill('#editor-name', 'Site');

    answer = { ok: false, message: 'Folder is not under C:/Users/sven, D:/Projects, E:/x: y: D:/Work/site' };
    e = await save();
    check('several allowed folders: one per line, the refused one after the last ": "', e.head === 'This folder is not allowed: D:/Work/site' && e.roots === 'Allowed folders:\nC:/Users/sven\nD:/Projects\nE:/x: y', e);

    // The message as the backend builds it from ALLOWED_ROOTS=C:\Users\sven\OpenFolk;C:\OneDrive\OneDrive - TUBIX …;D:\Work\my-site
    answer = { ok: false, message: String.raw`Folder is not under C:\Users\sven\OpenFolk, C:\OneDrive\OneDrive - TUBIX Computer Systeme\Projekte, D:\Work\my-site: D:/Work/site` };
    e = await save();
    check('Windows folders with spaces and hyphens: every folder gets its own line, whole', e.head === 'This folder is not allowed: D:/Work/site'
        && e.roots === String.raw`Allowed folders:
C:\Users\sven\OpenFolk
C:\OneDrive\OneDrive - TUBIX Computer Systeme\Projekte
D:\Work\my-site`, e);

    answer = { ok: false, message: 'Folder is not under somewhere' };
    e = await save();
    check('a message that cannot be split stays as it is, the note remains', e.text.startsWith('Folder is not under somewhere') && e.roots === '' && e.hint.includes('ALLOWED_ROOTS'), e);

    answer = { ok: false, message: 'There is no folder D:/Work/site.' };
    e = await save();
    check('another error: no note', e.visible && e.text === 'There is no folder D:/Work/site.' && e.hint === '', e);
    check('browser: no word about the desktop menu', !(await error()).hint.includes('Allowed folders …'));
    await h.close();

    // The desktop app that runs the backend itself names its menu first; ALLOWED_ROOTS stays as the second way. A
    // display-only desktop window (no mark in the user agent) is told as the browser is.
    for (const [mark, menu] of [[' OpenFolkLocal', true], ['', false]]) {
        const d = await start({
            online: ['desk'],
            bots: [bot('web', 'Web Wanda')],
            before: `Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) OpenFolk/0.1.2 Chrome/140.0.0.0 Electron/44.7.0 Safari/537.36${mark}' });`,
            async onSend(f, push) {
                if (f.type === 'folder_check' && f.folder === 'D:/Work/site') await push({ type: 'folder_checked', asked: f.folder, ok: false, message: 'Folder is not under C:/Users/sven/OpenFolk: D:/Work/site' });
            },
        });
        await d.page.evaluate(() => openEditor(null));
        await d.page.fill('#editor-name', 'Site');
        await d.page.fill('#editor-folder', 'D:/Work/site');
        await d.wait(100);
        await d.page.evaluate(() => document.getElementById('editor-form').requestSubmit());
        await d.wait(300);
        const hint = await d.page.evaluate(() => document.querySelector('#editor-error .error-hint')?.textContent || '');
        const menuAt = hint.indexOf('Allowed folders …');
        const envAt = hint.indexOf('ALLOWED_ROOTS');
        check(menu ? 'desktop app on this computer: the menu comes first, then ALLOWED_ROOTS, the Docker note stays' : 'desktop window without a backend of its own: no menu, as in the browser',
            menu ? menuAt >= 0 && envAt > menuAt && hint.includes('WORK_DIR') : menuAt === -1 && envAt >= 0 && hint.includes('WORK_DIR'), hint);
        await d.close();
    }

    // The desktop app with the bridge allows the folder itself: a button instead of the words about .env, and once the
    // machine names the folder among its allowed ones (the backend restarted), the editor saves by itself
    let allowedNow = false;
    const a = await start({
        online: ['desk'],
        bots: [bot('web', 'Web Wanda')],
        before: `Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) OpenFolk/0.9.0 Chrome/140.0.0.0 Electron/44.7.0 Safari/537.36 OpenFolkLocal' });
            window.asked = []; window.allowAnswer = null;
            window.openfolkDesktop = { allowFolder: async (folder) => { window.asked.push(folder); return window.allowAnswer; } };`,
        async onSend(f, push) {
            if (f.type !== 'folder_check' || f.folder !== 'D:/Work/site') return;
            if (allowedNow) await push({ type: 'folder_checked', asked: f.folder, ok: true, folder: 'D:/Work/site' });
            else await push({ type: 'folder_checked', asked: f.folder, ok: false, message: 'Folder is not under C:/Users/sven/OpenFolk: D:/Work/site', refused: { folder: 'D:/Work/site', roots: ['C:/Users/sven/OpenFolk'] } });
        },
    });
    const ap = a.page;
    const machineSettings = (roots) => a.push({ type: 'machine_settings', machine: 'desk', anthropicKey: false, gitPushToken: false, shutdownMethod: 'none', roots,
        offers: { shutdown: false, ide: false, terminal: false, voice: false },
        settings: { claudeAuth: 'subscription', shutdownDelaySeconds: 60, shutdownAfterWake: 'off', afterWakeWaitMinutes: 60, idleMinutes: 15, handoverIde: true, handoverTerminal: true, voiceModel: '', voiceDevice: 'auto', voicePreload: true, gitPushUser: '', gitPushHost: '', claudeAiConnectors: false, botFolder: '' } });
    await machineSettings(['C:/Users/sven/OpenFolk']);
    await ap.evaluate(() => openEditor(null));
    await ap.fill('#editor-name', 'Site');
    await ap.fill('#editor-folder', 'D:/Work/site');
    await a.wait(100);
    await ap.evaluate(() => document.getElementById('editor-form').requestSubmit());
    await a.wait(300);
    const shown = () => ap.evaluate(() => {
        const e = document.getElementById('editor-error');
        const b = e.querySelector('.error-allow button');
        return { visible: !e.hidden, text: e.textContent, button: b?.textContent || '', disabled: b?.disabled, status: [...e.querySelectorAll('.error-allow .error-hint')].filter((n) => !n.hidden).map((n) => n.textContent).join('') };
    });
    let s = await shown();
    check('desktop app with the bridge: a button allows the folder, no word about ALLOWED_ROOTS', s.visible && s.button === 'Allow this folder' && !s.text.includes('ALLOWED_ROOTS') && s.text.includes('C:/Users/sven/OpenFolk'), s);
    const saves = () => a.sent.filter((f) => f.type === 'bot_save').length;
    const savesBefore = saves();

    await ap.evaluate(() => { window.allowAnswer = { cancelled: true }; });
    await ap.click('#editor-error .error-allow button');
    await a.wait(200);
    s = await shown();
    check('the user says no in the app: the button is there again, nothing else', (await ap.evaluate(() => window.asked.join())) === 'D:/Work/site' && s.disabled === false && s.status === '', s);

    await ap.evaluate(() => { window.allowAnswer = { error: 'ALLOWED_ROOTS is set on this computer' }; });
    await ap.click('#editor-error .error-allow button');
    await a.wait(200);
    s = await shown();
    check('the app cannot allow it: its reason below the button', s.status === 'ALLOWED_ROOTS is set on this computer' && s.disabled === false, s);

    await ap.evaluate(() => { window.allowAnswer = { state: 'restarted' }; });
    await ap.click('#editor-error .error-allow button');
    await a.wait(900);
    s = await shown();
    check('allowed: the editor says it waits for the backend and does not save yet', s.visible && s.status.includes('restarts') && s.disabled === true && saves() === savesBefore, s);
    allowedNow = true;
    await machineSettings(['C:/Users/sven/OpenFolk', 'D:/Work/site']);
    await a.wait(1200);
    const saved = a.sent.findLast((f) => f.type === 'bot_save');
    check('the machine names the folder as allowed: the bot is saved by itself, once', saved?.bot?.folder === 'D:/Work/site' && saved.bot.name === 'Site' && saves() === savesBefore + 1, saved);
    await a.close();
}
