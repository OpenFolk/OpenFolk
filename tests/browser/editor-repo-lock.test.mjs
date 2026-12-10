// Bot editor: when the bot's folder is a repository already, the field "Repository" only shows the folder's origin (the
// address lives in the folder: clearing the field changed nothing, and the address was back on the next opening). It is
// editable where the address is used: a new bot, a move to another machine, another folder, a folder without a repository.
import { bot } from './harness.mjs';

const WEB = 'https://git.example.com/team/web.git';
const API = 'https://git.example.com/team/api.git';

export default async function ({ start, check }) {
    const h = await start({
        online: ['desk', 'laptop'],
        bots: [bot('web', 'Web Wanda', { machine: 'desk' })],
        async onSend(f, push) {
            if (f.type === 'folder_check') {
                const remote = { 'C:/www/web': WEB, 'C:/www/api': API }[f.folder];
                await push({ type: 'folder_checked', asked: f.folder, ok: true, folder: f.folder, ...(remote ? { remote } : {}) });
            }
            if (f.type === 'folder_propose') await push({ type: 'folder_proposed', url: f.url, ok: true, folder: 'C:/code/web', existing: false });
        },
    });
    const p = h.page;
    const repo = () => p.inputValue('#editor-repo');
    const locked = () => p.evaluate(() => /** @type {HTMLInputElement} */ (document.getElementById('editor-repo')).readOnly);
    const hint = async () => (await p.isVisible('#editor-repo-hint')) ? p.textContent('#editor-repo-hint') : '';
    const saves = () => h.sent.filter((f) => f.type === 'bot_save');

    await p.evaluate(() => openEditor(bot('web')));
    await h.wait(300);
    check('a folder that is a repository: the address shown, the field read-only', (await repo()) === WEB && (await locked()));
    check('… with a note where it comes from', (await hint()).includes('DESK') && (await hint()).includes('Change it there'), await hint());
    check('… and the field takes no typing', await p.evaluate(() => { const e = /** @type {HTMLInputElement} */ (document.getElementById('editor-repo')); e.focus(); return e.readOnly && document.activeElement === e; }));
    await p.fill('#editor-name', 'Web Willy');
    await h.wait(1200);
    check('a change elsewhere is saved, the address is not sent as a change', saves().length === 1 && saves()[0].bot.name === 'Web Willy' && !JSON.stringify(saves()[0]).includes('git.example.com'));
    check('… and the field is still the folder\'s', (await repo()) === WEB && (await locked()));

    await p.fill('#editor-folder', 'C:/www/plain');
    await h.wait(900);
    check('another folder without a repository: empty and editable, no note', (await repo()) === '' && !(await locked()) && (await hint()) === '', [await repo(), await locked()]);
    await p.fill('#editor-folder', 'C:/www/api');
    await h.wait(900);
    check('another folder that is a repository: its address, editable (the bot is not there yet)', (await repo()) === API && !(await locked()), [await repo(), await locked()]);
    await p.fill('#editor-folder', 'C:/www/web');
    await h.wait(900);
    check('back to the bot\'s own folder: read-only again', (await repo()) === WEB && (await locked()) && (await hint()) !== '', [await repo(), await locked()]);
    await p.keyboard.press('Escape');
    await h.wait(200);

    await p.evaluate(() => openEditor(bot('web'), 'laptop'));
    await h.wait(300);
    check('the move dialog: the address is there and can be changed', (await repo()) === WEB && !(await locked()) && (await hint()) === '', [await repo(), await locked()]);
    await p.keyboard.press('Escape');
    await h.wait(200);

    await p.evaluate(() => openEditor(bot('web')));
    await h.wait(300);
    await p.selectOption('#editor-machine', 'laptop');
    await h.wait(300);
    check('another machine chosen in the editor: the address stays and can be changed', (await repo()) === WEB && !(await locked()) && (await hint()) === '', [await repo(), await locked()]);
    await p.keyboard.press('Escape');
    await h.wait(200);

    await p.evaluate(() => openEditor(null));
    await h.wait(200);
    check('a new bot: the field is editable', !(await locked()) && (await hint()) === '');
    await p.fill('#editor-folder', 'C:/www/api');
    await h.wait(900);
    check('… also when its folder is a repository (it is filled in)', (await repo()) === API && !(await locked()));
    await p.fill('#editor-repo', WEB);
    check('… and takes another address', (await repo()) === WEB);
    await p.keyboard.press('Escape');
    await h.wait(200);

    // The bot's settings on its page are the same form: read-only there too
    await h.openChat('Web');
    await p.evaluate(() => openTitlePage());
    await h.wait(400);
    // no explanation lines on the bot's page (2026-12-08): the note is the field's mouse-over
    check('the bot\'s page: the address read-only, the note as its mouse-over, no line', await p.isVisible('#info-edit #editor-repo') && (await repo()) === WEB && (await locked()) && (await hint()) === ''
        && ((await p.getAttribute('#editor-repo', 'title')) || '').includes('DESK'), [await repo(), await locked(), await hint()]);
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
