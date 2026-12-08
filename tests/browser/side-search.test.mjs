// The search fields of the chat menu's panels on a phone (wish of the user, 2026-12-07): folded away until the panel is
// pulled down at its top, folded again on every opening; "Changes" has one that finds files by path or repository;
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
    // a pull at the top of the panel, as a phone delivers it
    const pull = (sel) => p.evaluate((sel) => {
        const target = document.querySelector(sel);
        const r = target.getBoundingClientRect();
        const at = (y) => [new Touch({ identifier: 1, target, clientX: r.left + 40, clientY: y })];
        const y0 = r.top + 10;
        target.dispatchEvent(new TouchEvent('touchstart', { touches: at(y0), changedTouches: at(y0), bubbles: true }));
        for (let y = y0 + 20; y <= y0 + 120; y += 20) target.dispatchEvent(new TouchEvent('touchmove', { touches: at(y), changedTouches: at(y), bubbles: true }));
        target.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: at(y0 + 120), bubbles: true }));
    }, sel);

    // the panel's openChats (connection.js exports one of the same name onto window)
    const showChats = () => p.evaluate(async () => (await import(`${location.origin}/js/chats.js`)).openChats('skool'));
    await showChats();
    await h.wait(300);
    check('Chats: the search folded away on the phone', JSON.stringify(await box('chats-search')) === '{"closed":true,"height":0}', await box('chats-search'));
    await pull('#chats-list');
    await h.wait(300);
    const opened = await box('chats-search');
    check('… pulled down at the top: it appears', !opened.closed && opened.height > 20, opened);
    const heading = await p.evaluate(() => { const c = getComputedStyle(document.querySelector('#chats-list .chats-section')); return `${c.fontSize} ${c.textTransform}`; });
    check('the chats’ section headings: small capitals as on the bot page', heading === '12px uppercase', heading);
    check('scrolling in the panel stays there', await p.evaluate(() => getComputedStyle(document.getElementById('chats-list')).overscrollBehaviorY === 'contain'));
    await p.evaluate(() => closeDialog(document.getElementById('chats')));
    await showChats();
    await h.wait(300);
    check('opened again: folded again', (await box('chats-search')).closed);

    await p.evaluate(() => { closeDialog(document.getElementById('chats')); openInfo('skool'); });
    await h.wait(300);
    const info = await p.evaluate(() => { const c = getComputedStyle(document.querySelector('#info .info-block > h3')); return `${c.fontSize} ${c.textTransform}`; });
    check('the bot page’s headings: the same', info === '12px uppercase', info);

    await p.evaluate(() => { closeDialog(document.getElementById('info')); openBotChanges('skool'); });
    await h.wait(400);
    check('Changes: a search, folded away', (await box('changes-search')).closed);
    await pull('#changes-list');
    await h.wait(300);
    check('… pulled down: it appears', !(await box('changes-search')).closed);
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
