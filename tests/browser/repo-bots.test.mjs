// A new bot in a folder with git repos below it: a box offers one more bot per repo, the list of suggestions all
// ticked (a repo that has a bot already is shown, not offered); ticked, the folder's own bot becomes the Chief of
// Staff and saving creates it first and then one bot per repo still ticked, each setting itself up in its chat.
import { bot } from './harness.mjs';

const REPOS = { 'C:/www': ['C:/www/agents/mail', 'C:/www/agents/vertrieb', 'C:/www/hub'], 'C:/www/plain': [] };

export default async function ({ start, check }) {
    let oldBackend = false;
    const h = await start({
        online: ['desk'],
        bots: [bot('hub', 'Hub Hanna', { machine: 'desk', folder: 'C:/www/hub' })],
        async onSend(f, push) {
            if (f.type === 'folder_check') await push({ type: 'folder_checked', asked: f.folder, ok: true, folder: f.folder });
            if (f.type === 'folder_repos') {
                if (oldBackend) { await push({ type: 'error', request: 'folder_repos', message: 'Unknown request folder_repos' }); return; }
                await push({ type: 'folder_repos_listed', asked: f.folder, ok: true, repos: REPOS[f.folder] || [] });
            }
        },
    });
    const p = h.page;
    const listed = () => p.locator('#editor-repo-bots-list label').allTextContents();

    await p.evaluate(() => openEditor(null));
    await h.wait(100);
    check('no box before a folder', await p.isHidden('#editor-repo-bots'));

    await p.fill('#editor-folder', 'C:/www/plain');
    await h.wait(900);
    check('the folder is asked for its repos', h.sent.some((f) => f.type === 'folder_repos' && f.folder === 'C:/www/plain'));
    check('a folder without repos: no box', await p.isHidden('#editor-repo-bots'));

    await p.fill('#editor-folder', 'C:/www');
    await h.wait(900);
    check('repos found: the box with their count, unticked, no list yet', await p.isVisible('#editor-repo-bots') && (await p.textContent('#editor-repo-bots-label')).includes('3 found')
        && !(await p.isChecked('#editor-repo-bots-on')) && await p.isHidden('#editor-repo-bots-list'), await p.textContent('#editor-repo-bots-label'));

    await p.check('#editor-repo-bots-on');
    await h.wait(100);
    check('ticked: the list, relative to the folder', JSON.stringify((await listed()).map((x) => x.trim())) === JSON.stringify(['agents/mail', 'agents/vertrieb', 'hub – already has Hub Hanna']), await listed());
    const boxes = p.locator('#editor-repo-bots-list input');
    check('all ticked but the one with a bot, which cannot be ticked', await boxes.nth(0).isChecked() && await boxes.nth(1).isChecked() && !(await boxes.nth(2).isChecked()) && await boxes.nth(2).isDisabled());
    check('the folder\'s own bot becomes the CEO', (await p.inputValue('#editor-role')) === 'Leads the team and hands out the jobs' && (await p.inputValue('#editor-tone')).includes('CEO of my bot team'), await p.inputValue('#editor-role'));

    await p.uncheck('#editor-repo-bots-on');
    await h.wait(100);
    check('unticked: list and CEO gone again', await p.isHidden('#editor-repo-bots-list') && (await p.inputValue('#editor-role')) === '');
    await p.check('#editor-repo-bots-on');
    await boxes.nth(1).uncheck();
    await p.fill('#editor-name', 'Chief Charlotte');
    await p.click('#editor-form button[type="submit"]');
    await h.wait(400);
    const saves = h.sent.filter((f) => f.type === 'bot_save');
    check('saved: the CEO first, then one bot per repo still ticked, each setting itself up', saves.length === 2
        && saves[0].bot.folder === 'C:/www' && saves[0].bot.role === 'Leads the team and hands out the jobs' && saves[0].setup
        && saves[1].bot.folder === 'C:/www/agents/mail' && saves[1].bot.name === 'mail' && saves[1].setup && saves[1].bot.machine === 'desk', saves.map((f) => [f.bot.name, f.bot.folder]));

    // A backend before one bot per repo: the page goes on without the box and without an error
    oldBackend = true;
    await p.evaluate(() => openEditor(null));
    await h.wait(100);
    await p.fill('#editor-folder', 'C:/www');
    await h.wait(900);
    check('old backend: no box, no error', await p.isHidden('#editor-repo-bots') && await p.isHidden('#editor-error'));
}
