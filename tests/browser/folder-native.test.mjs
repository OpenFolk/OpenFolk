// The desktop app on the bot's machine opens the system's folder dialog for "Choose …" (wish of the user, 2026-12-09):
// its folder goes into the field with '/', the app's own picker stays shut and nothing is listed on the machine. For a
// folder on another machine, and in the browser, the own picker lists that machine's folders as before.
const ELECTRON = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) OpenFolk/1.2.0 Chrome/140.0.0.0 Electron/44.7.0 Safari/537.36';
const desktop = `Object.defineProperty(navigator, 'userAgent', { get: () => '${ELECTRON}' });
    window.picked = [];
    window.openfolkDesktop = { machineNames: async () => ['laptop'], pickFolder: async (start) => { window.picked.push(start); return window.pickAnswer ?? ['C:', 'work', 'blog'].join(String.fromCharCode(92)); } };`;

export default async function ({ start, check }) {
    const h = await start({
        online: ['desk', 'laptop'],
        bots: [],
        before: desktop,
        async onSend(f, push) {
            if (f.type === 'folder_list') await push({ type: 'folder_listed', asked: f.folder, ok: true, folder: '', folders: ['D:/data'] });
            if (f.type === 'folder_check') await push({ type: 'folder_checked', asked: f.folder, ok: true, folder: f.folder });
        },
    });
    const p = h.page;
    await h.wait(200);
    await p.evaluate(() => openEditor(null));
    await h.wait(150);
    const machine = async (m) => { await p.selectOption('#editor-machine', m); await h.wait(100); };

    await machine('laptop');
    await p.fill('#editor-folder', 'C:/work');
    await p.click('#editor-folder-browse');
    await h.wait(200);
    check('this computer: the system\'s dialog, starting at the folder set so far', JSON.stringify(await p.evaluate(() => window.picked)) === '["C:/work"]', await p.evaluate(() => window.picked));
    check('its folder in the field, with "/"', (await p.inputValue('#editor-folder')) === 'C:/work/blog', await p.inputValue('#editor-folder'));
    check('the own picker stays shut, nothing listed', await p.isHidden('#folder-picker') && !h.sent.some((f) => f.type === 'folder_list'));
    await p.evaluate(() => { window.pickAnswer = ''; });
    await p.click('#editor-folder-browse');
    await h.wait(200);
    check('cancelled: the field stays', (await p.inputValue('#editor-folder')) === 'C:/work/blog');

    await machine('desk');
    await p.click('#editor-folder-browse');
    await h.wait(200);
    check('another machine: the own picker lists its folders', await p.isVisible('#folder-picker') && h.sent.some((f) => f.type === 'folder_list') && (await p.evaluate(() => window.picked.length)) === 2);
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
