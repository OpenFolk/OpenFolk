// The search fields of the chat menu's panels on a phone (wish of the user, 2026-12-07): always shown at the top
// (2026-12-12); "Changes" has one that finds files by path or repository;
// the section headings look the same everywhere; scrolling in a panel does not chain on to the page.
import { bot } from './harness.mjs';

const REPO = (name, files) => ({ name, path: '', branch: 'main', ahead: 0, behind: 0, files: files.map((path) => ({ status: ' M', path })), more: 0 });

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('skool', 'Skool Sven', { machine: 'desk', conversations: [{ id: 'aa11', title: 'Release', createdAt: '' }] })],
        async onSend(f, push) {
            if (f.type === 'git_changes') await push({ type: 'git_changes', machine: 'desk', botId: f.botId, repos: [REPO('skool', ['src/app.ts', 'README.md']), REPO('docs', ['guide.md'])] });
        },
    });
    const p = h.page;
    await h.openChat('Skool');
    const box = (id) => p.evaluate((id) => {
        const b = document.getElementById(id).closest('.field-x');
        return { closed: b.classList.contains('closed'), height: Math.round(b.getBoundingClientRect().height) };
    }, id);

    // the panel's openChats (connection.js exports one of the same name onto window)
    const showChats = () => p.evaluate(async () => (await import(`${location.origin}/js/chats.js`)).openChats('skool'));
    await showChats();
    await h.wait(300);
    const opened = await box('chats-search');
    check('Chats: the search shown on the phone', !opened.closed && opened.height > 20, opened);
    const heading = await p.evaluate(() => { const c = getComputedStyle(document.querySelector('#chats-list .chats-section')); return `${c.fontSize} ${c.textTransform}`; });
    check('the chats’ section headings: small capitals as on the bot page', heading === '12px uppercase', heading);
    check('scrolling in the panel stays there', await p.evaluate(() => getComputedStyle(document.getElementById('chats-list')).overscrollBehaviorY === 'contain'));
    await p.evaluate(() => closeDialog(document.getElementById('chats')));
    await showChats();
    await h.wait(300);
    check('opened again: still shown', (await box('chats-search')).height > 20);

    await p.evaluate(() => { closeDialog(document.getElementById('chats')); openInfo('skool'); });
    await h.wait(300);
    const info = await p.evaluate(() => { const c = getComputedStyle(document.querySelector('#info .info-block > h3')); return `${c.fontSize} ${c.textTransform}`; });
    check('the bot page’s headings: the same', info === '12px uppercase', info);

    await p.evaluate(() => { closeDialog(document.getElementById('info')); openBotChanges('skool'); });
    await h.wait(400);
    check('Changes: a search, shown', (await box('changes-search')).height > 20);
    const files = () => p.evaluate(() => [...document.querySelectorAll('#changes-list .git-file')].filter((r) => !r.hidden).map((r) => r.querySelector('.git-path').textContent));
    const repos = () => p.evaluate(() => [...document.querySelectorAll('#changes-list .git-repo')].filter((r) => !r.hidden).map((r) => r.querySelector('strong').textContent));
    check('all files without a search', JSON.stringify((await files()).toSorted()) === '["README.md","guide.md","src/app.ts"]', await files());
    await p.fill('#changes-search', 'readme');
    await h.wait(100);
    check('a word of the path: only that file, its repository above it', JSON.stringify(await files()) === '["README.md"]' && JSON.stringify(await repos()) === '["skool"]', { files: await files(), repos: await repos() });
    await p.fill('#changes-search', 'docs');
    await h.wait(100);
    check('the repository’s name: all its files', JSON.stringify(await files()) === '["guide.md"]' && JSON.stringify(await repos()) === '["docs"]', { files: await files(), repos: await repos() });
    await p.evaluate(() => openBotChanges('skool'));
    await h.wait(400);
    check('drawn anew: still filtered', JSON.stringify(await files()) === '["guide.md"]', await files());
    await p.fill('#changes-search', '');
    await h.wait(100);
    check('emptied: everything again', (await files()).length === 3, await files());
    check('no page errors', h.errors.length === 0, h.errors);
}
