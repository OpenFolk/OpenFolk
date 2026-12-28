// Open changes: the uncommitted files of a bot's repos in the panel next to the chat, opened from the chat's head.
import { bot, onDialog } from './harness.mjs';

const REPOS = [
    { name: 'group/b', path: 'group/b', branch: 'main', ahead: 0, behind: 0, files: [], more: 0 },
    { name: 'zeta', path: 'zeta', branch: 'master', ahead: 2, behind: 0, files: [], more: 0 },
    { name: 'skool', path: '', branch: 'main', ahead: 0, behind: 1, files: [{ status: ' M', path: 'src/a.ts' }, { status: '??', path: 'new ä.txt' }, { status: 'D ', path: 'old.md' }], more: 3 },
];

export default async function ({ start, check }) {
    let answer = (f) => ({ type: 'git_changes', machine: 'desk', botId: f.botId, repos: REPOS });
    const h = await start({
        bots: [bot('skool', 'Skool Sven'), bot('mia', 'Mia')],
        onSend: async (f, push) => {
            if (f.type === 'git_changes') await push(answer(f));
        },
    });
    const p = h.page;
    const content = (sel) => p.evaluate((sel) => {
        const m = document.querySelector(sel);
        if (!m || m.hidden) return null;
        const text = (n) => n.textContent.replace(/\s+/g, ' ').trim();
        return [...m.querySelectorAll('.menu-info, .git-repo, .git-file')].flatMap((n) => !n.children.length ? [text(n)]
            : n.classList.contains('menu-info') ? [...n.children].map(text) : [[...n.children].map(text).join(' ')]);
    }, sel);

    // the git icon in the chat's head; on the PC the list comes in the panel next to the chat (the phone gets the page, see git-status)
    await p.setViewportSize({ width: 1200, height: 860 });
    await p.click('#chat-list li[data-chat="skool"]');
    await h.wait(300);
    await p.$eval('.pane:not([hidden]) [data-el=chat-git]', (b) => b.click());
    await h.wait(200);
    const request = h.sent.find((f) => f.type === 'git_changes');
    check('request to the bot\'s machine', request && request.botId === 'skool' && request.machine === 'desk', request);
    const list = await content('#changes-list');
    check('list: own repo first, clean ones only counted', JSON.stringify(list) === JSON.stringify([
        'Commit & push all (2)',
        'skool main · 1 not pulled Commit & push', 'M src/a.ts', 'U new ä.txt', 'D old.md', '… and 3 more',
        'zeta master · 2 not pushed Push',
    ]), list);

    // commit & push: the message in a dialog of the app (a page on the phone) with a suggestion; cancel sends nothing
    const asked = () => p.evaluate(() => document.getElementById('text-dialog').hidden ? null : ['text-title', 'text-hint', 'text-input', 'text-submit']
        .map((id) => { const n = /** @type {HTMLInputElement} */ (document.getElementById(id)); return id === 'text-input' ? n.value : n.textContent; }));
    let dialog = null;
    await onDialog(p, (d) => { dialog = { kind: d.type(), text: d.message() }; return d.accept(); });
    await p.locator('#changes-list .git-list .git-button', { hasText: 'Commit' }).click();
    await h.wait(100);
    const question = await asked();
    check('message asked with a suggestion from the file names', JSON.stringify(question) === JSON.stringify([
        'skool', 'Commit message for skool. Commits all 6 files (new ones too) and pushes.', 'Update a.ts, new ä.txt, old.md and 3 more', 'Commit & push',
    ]) && dialog === null, question);
    check('the message field waits for a tap: no focus, no keyboard', await p.evaluate(() => document.activeElement?.id !== 'text-input'));
    await p.click('#text-dialog [data-close]');
    await h.wait(100);
    check('cancel: no request, the list stays open', !h.sent.some((f) => f.type === 'git_commit') && (await asked()) === null && (await content('#changes-list')) !== null);
    await p.locator('#changes-list .git-list .git-button', { hasText: 'Commit' }).click();
    await p.fill('#text-input', 'New feature');
    await p.click('#text-submit');
    await h.wait(100);
    const commit = h.sent.find((f) => f.type === 'git_commit');
    check('request with repo and message to the machine', commit && commit.botId === 'skool' && commit.path === '' && commit.message === 'New feature' && commit.machine === 'desk', commit);
    check('meanwhile "running …", all buttons disabled', JSON.stringify(await p.$$eval('#changes-list .git-list .git-button', (k) => k.map((x) => x.textContent + (x.disabled ? '!' : '')))) === '["running …!","Push!"]');
    await h.push({ type: 'git_commit', machine: 'desk', botId: 'skool', path: '', ok: true, message: 'skool: commit abc1234, pushed' });
    await h.push({ type: 'git_changes', machine: 'desk', botId: 'skool', repos: [REPOS[0], REPOS[1]] });
    await h.wait(100);
    const after = await content('#changes-list');
    check('result at the top, list new', JSON.stringify(after) === JSON.stringify([
        'skool: commit abc1234, pushed', 'zeta master · 2 not pushed Push',
    ]), after);

    // push only: confirmation instead of a message; an error stands in red at the top
    await p.locator('#changes-list .git-list .git-button', { hasText: 'Push' }).click();
    await h.wait(100);
    const push = h.sent.findLast((f) => f.type === 'git_commit');
    check('push only asks to confirm', dialog.kind === 'confirm' && dialog.text === 'Push 2 commits from zeta?' && push.path === 'zeta' && push.message === '', { dialog, push });
    await h.push({ type: 'git_commit', machine: 'desk', botId: 'skool', path: 'zeta', ok: false, message: 'zeta: push failed: rejected' });
    await h.wait(100);
    check('no page errors up to here', !h.errors.length, h.errors);
    check('error in red at the top, buttons free again', await p.$eval('#changes-list .git-message', (n) => n.classList.contains('error') && n.textContent === 'zeta: push failed: rejected')
        && !(await p.$eval('#changes-list .git-list .git-button', (k) => k.disabled)));
    await p.keyboard.press('Escape');
    await h.wait(100);
    check('Escape closes the panel again', await p.evaluate(() => document.getElementById('changes').hidden));

    // open changes on the bot's page (the header opens it), requested as soon as it opens; everything clean
    answer = (f) => ({ type: 'git_changes', machine: 'desk', botId: f.botId, repos: [REPOS[0]] });
    const requests = () => h.sent.filter((f) => f.type === 'git_changes').length;
    const before = requests();
    await p.evaluate(() => window.openBotChanges(window.activePane().chatId));
    await h.wait(200);
    check('the bot\'s page asks for the open changes right away', requests() === before + 1);
    check('no "Open changes" entry among the actions', !(await p.locator('#info-actions button').allTextContents()).some((t) => t.startsWith('Open changes')));
    const clean = await content('#changes-list');
    check('bot\'s page: everything committed', JSON.stringify(clean) === JSON.stringify(['Everything committed and pushed (1 repo).']), clean);

    // an error from the machine shows on the page; a late answer does not change another menu
    answer = () => ({ type: 'error', machine: 'desk', request: 'git_changes', message: 'Open changes: folder C:/www/skool does not exist on this machine' });
    await p.keyboard.press('Escape');
    await p.evaluate(() => window.openBotChanges(window.activePane().chatId));
    await h.wait(200);
    check('error on the bot\'s page', JSON.stringify(await content('#changes-list')) === JSON.stringify(['Open changes: folder C:/www/skool does not exist on this machine']), await content('#changes-list'));
    await p.keyboard.press('Escape');
    await h.wait(100);
    await p.click('#chat-list li[data-chat="skool"]', { button: 'right' });
    await h.wait(100);
    await h.push({ type: 'git_changes', machine: 'desk', botId: 'skool', repos: REPOS });
    await h.wait(100);
    check('a late answer does not overwrite the long-press menu', await p.locator('#row-menu button', { hasText: 'Machine sessions' }).count() === 1);
    await p.keyboard.press('Escape');

    // "commit & push all" goes on after an error answer to a commit, and a list that fails in between is no step:
    // it used to stand at "running … 2/2" for good
    answer = (f) => ({ type: 'git_changes', machine: 'desk', botId: f.botId, repos: REPOS });
    await p.evaluate(() => window.openBotChanges(window.activePane().chatId));
    await h.wait(200);
    const commitsBefore = h.sent.filter((f) => f.type === 'git_commit').length;
    await p.locator('#changes-list .git-all').click();
    await h.wait(150);
    const firstAll = h.sent.filter((f) => f.type === 'git_commit').slice(commitsBefore);
    check('commit & push all: the first repo goes', firstAll.length === 1 && firstAll[0].path === 'zeta', firstAll);
    await h.push({ type: 'error', machine: 'desk', request: 'git_changes', message: 'Open changes: list failed' });
    await h.wait(100);
    check('… a failed list in between moves nothing on', h.sent.filter((f) => f.type === 'git_commit').length === commitsBefore + 1);
    await h.push({ type: 'error', machine: 'desk', request: 'git_commit', message: 'Bot not found' });
    await h.wait(150);
    const secondAll = h.sent.filter((f) => f.type === 'git_commit').slice(commitsBefore);
    check('… an error answer to the commit moves on to the next repo', secondAll.length === 2 && secondAll[1].path === '', secondAll);
    await h.push({ type: 'git_commit', machine: 'desk', botId: 'skool', path: '', ok: true, message: 'skool: commit abc1234, pushed' });
    await h.wait(150);
    const doneAll = await p.$eval('#changes-list .git-message', (n) => n.textContent);
    check('… at the end the result with the error, the button free again', doneAll.includes('zeta: Bot not found') && !(await p.locator('#changes-list .git-all').isDisabled()), doneAll);

    // who changed what (GitRepo chats): the files under their chats, shared and unknown ones last; a chat at work there
    // keeps its repo out of "commit & push all" and is named before a single commit
    const marked = [
        { name: 'skool', path: '', branch: 'main', ahead: 0, behind: 0, more: 0, chats: ['*', 'mia', 'skool'], files: [
            { status: ' M', path: 'hand.ts' }, { status: ' M', path: 'both.ts', chats: ['mia', 'skool'] }, { status: ' M', path: 'sven.ts', chats: ['skool'] },
            { status: ' M', path: 'mia.ts', chats: ['mia'] }, { status: ' M', path: 'else.ts', chats: ['*'] }] },
        { name: 'zeta', path: 'zeta', branch: 'main', ahead: 0, behind: 0, more: 0, chats: ['skool'], files: [{ status: ' M', path: 'z.ts', chats: ['skool'] }] },
    ];
    await h.push({ type: 'state', machine: 'desk', botId: 'mia', state: 'thinking', chatId: 'mia' });
    await h.push({ type: 'git_changes', machine: 'desk', botId: 'skool', repos: marked });
    await h.wait(200);
    const rows = await p.$$eval('#changes-list .git-chat, #changes-list .git-file', (n) => n.map((x) => [...x.children].map((c) => c.textContent).join(' ')));
    check('files under their chats', JSON.stringify(rows) === JSON.stringify([
        'Mia 1 file · working', 'M mia.ts', 'Skool Sven 1 file', 'M sven.ts', 'Chat of another account 1 file', 'M else.ts',
        'Several chats 1 file', 'M both.ts Mia, Skool Sven', 'Not assigned 1 file', 'M hand.ts', 'Skool Sven 1 file', 'M z.ts',
    ]), rows);
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/git-chats.png` });
    dialog = null;
    const sentBefore = h.sent.filter((f) => f.type === 'git_commit').length;
    await p.locator('#changes-list .git-all').click();
    await h.wait(150);
    const free = h.sent.filter((f) => f.type === 'git_commit').slice(sentBefore);
    check('commit & push all leaves the repo out a bot works in, and says so', free.length === 1 && free[0].path === 'zeta' && dialog?.text.includes('1 repo') && dialog.text.includes('skool (Mia)'), { free, dialog });
    await h.push({ type: 'git_commit', machine: 'desk', botId: 'skool', path: 'zeta', ok: true, message: 'zeta: pushed' });
    await h.wait(150);
    await p.locator('#changes-list .git-list .git-button', { hasText: 'Commit' }).first().click();
    await h.wait(100);
    check('a single commit names who still works there', (await asked())?.[1].includes('Still working in it: Mia.'), await asked());
    await p.click('#text-dialog [data-close]');
    await p.locator('#changes-list .git-chat button', { hasText: 'Mia' }).click();
    await h.wait(200);
    check('the chat\'s name opens it', await p.evaluate(() => window.activePane().chatId === 'mia'));
    check('no page errors', !h.errors.length, h.errors);
}
