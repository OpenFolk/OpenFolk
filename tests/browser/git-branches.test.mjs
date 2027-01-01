// Branches by button (Bot.branches, wish of the user 2026-12-12): the switch in the bot settings, the hint when two
// people commit to a repo, the buttons on the main branch and on a branch of its own, and a conflict that offers the
// bot the job in its input field.
import { bot, onDialog } from './harness.mjs';

const MAIN = { name: 'app', path: '', branch: 'main', ahead: 0, behind: 0, files: [], more: 0, main: 'main', people: 2 };
const OWN = { name: 'app', path: '', branch: 'anna/filter', ahead: 0, behind: 0, files: [], more: 0, main: 'main', behindMain: 2, aheadMain: 3 };

export default async function ({ start, check }) {
    let repos = [{ ...MAIN, main: undefined }];
    const h = await start({
        bots: [bot('dev', 'Dev')],
        async onSend(f, push) {
            if (f.type === 'git_changes') await push({ type: 'git_changes', botId: f.botId, repos });
            if (f.type === 'folder_check') await push({ type: 'folder_checked', asked: f.folder, ok: true, folder: f.folder });
        },
    });
    const p = h.page;
    let dialog = null;
    await onDialog(p, (d) => { dialog = d.message(); return d.accept(); });
    const text = () => p.textContent('#changes-list');
    const buttons = () => p.$$eval('#changes-list .git-branch .git-button', (n) => n.map((k) => k.textContent.trim()));
    // the button toggles the panel: closed first, so the list is asked anew
    const openChanges = async () => {
        if (await p.isVisible('#changes')) await p.$eval('.pane:not([hidden]) [data-el=chat-git]', (b) => b.click());
        await h.wait(100);
        await p.$eval('.pane:not([hidden]) [data-el=chat-git]', (b) => b.click());
        await h.wait(200);
    };

    await p.setViewportSize({ width: 1200, height: 860 });
    await p.click('#chat-list li[data-chat="dev"]');
    await h.wait(300);

    // ---- Switch off: a clean repo two people share shows only the hint, which points to the switch
    await openChanges();
    check('switch off: the hint with the way to the switch', (await text()).includes('2 people commit to this repo') && (await text()).includes('Enable Git branches'), await text());
    check('switch off: no branch buttons', (await buttons()).length === 0, await buttons());

    // ---- The switch in the bot settings saves by itself
    await p.keyboard.press('Escape');
    await h.wait(150);
    await p.evaluate(() => openEditor(bot('dev')));
    await h.wait(300);
    check('switch in the settings, off', await p.$eval('#editor-branches', (x) => !x.checked && x.closest('label').textContent.includes('Enable Git branches')));
    await p.click('#editor-branches');
    await h.wait(600);
    const saved = h.sent.findLast((f) => f.type === 'bot_save');
    check('switch on: saved by itself with branches', saved && saved.bot.branches === true, { saved: saved && saved.bot, types: h.sent.map((f) => f.type).slice(-6), checked: await p.isChecked('#editor-branches') });
    // the switch beside it: only in its own folder (Bot.ownFolderOnly, folder-only.ts)
    check('"Only in its own folder": off, with its text', await p.$eval('#editor-own-folder', (x) => !x.checked && x.closest('label').textContent.includes('Only in its own folder')));
    await p.click('#editor-own-folder');
    await h.wait(600);
    const fenced = h.sent.findLast((f) => f.type === 'bot_save');
    check('… on: saved by itself', fenced && fenced.bot.ownFolderOnly === true && fenced.bot.branches === true, fenced && fenced.bot);
    await p.click('#editor-own-folder');
    await h.wait(600);
    check('… off again: saved by itself', h.sent.findLast((f) => f.type === 'bot_save')?.bot.ownFolderOnly === false);
    // its right in the machine's documents folder (Bot.documents, documents.ts)
    check('documents folder: no access', (await p.inputValue('#editor-documents')) === '' && await p.isHidden('#editor-documents-missing'));
    await p.evaluate(() => { const m = document.getElementById('editor-machine').value; state.machineSettings[m] = { ...state.machineSettings[m], documents: 'none' }; });
    await p.selectOption('#editor-documents', 'read');
    await h.wait(600);
    check('… reading: saved by itself', h.sent.findLast((f) => f.type === 'bot_save')?.bot.documents === 'read');
    check('… a machine without a folder: said', (await p.textContent('#editor-documents-missing')).includes('no documents folder yet'));
    await p.selectOption('#editor-documents', '');
    await h.wait(600);
    check('… taken away: saved by itself, the note gone', h.sent.findLast((f) => f.type === 'bot_save')?.bot.documents === '' && await p.isHidden('#editor-documents-missing'));
    // what the backend's answer would bring: the bot with the switch on
    await p.evaluate(() => { bot('dev').branches = true; });
    await p.keyboard.press('Escape');
    await h.wait(150);

    // ---- On the main branch: "Branch of my own" asks for the topic
    repos = [MAIN];
    await p.evaluate(() => openChat('dev'));
    await h.wait(200);
    await openChanges();
    check('on main: hint without the switch, one button', JSON.stringify(await buttons()) === JSON.stringify(['Branch of my own']) && !(await text()).includes('Switch on'), { b: await buttons(), t: await text() });
    await p.locator('#changes-list .git-button', { hasText: 'Branch of my own' }).click();
    await h.wait(100);
    check('the topic is asked', await p.$eval('#text-dialog', (d) => !d.hidden));
    await p.fill('#text-input', 'Rechnungsfilter');
    await p.click('#text-submit');
    await h.wait(100);
    const create = h.sent.find((f) => f.type === 'git_branch');
    check('create goes to the bot\'s machine with the topic', create && create.action === 'create' && create.name === 'Rechnungsfilter' && create.path === '', create);
    check('meanwhile "running …"', (await buttons()).includes('running …'), await buttons());

    // ---- On a branch of its own: where it stands and the four buttons
    repos = [OWN];
    await h.push({ type: 'git_branch', botId: 'dev', path: '', action: 'create', ok: true, message: 'app: now on the new branch anna/filter, from main.' });
    await h.push({ type: 'git_changes', botId: 'dev', repos });
    await h.wait(150);
    check('message after create', (await p.textContent('#changes-list .git-message')).includes('now on the new branch'));
    check('where the branch stands', (await text()).includes('branched from main · main is 2 ahead · 3 commits of its own'), await text());
    check('four buttons', JSON.stringify(await buttons()) === JSON.stringify(['Catch up with main', 'Merge', 'Back to main', 'Discard']), await buttons());

    // Merge asks first
    dialog = null;
    await p.locator('#changes-list .git-button', { hasText: 'Merge' }).click();
    await h.wait(150);
    const merge = h.sent.findLast((f) => f.type === 'git_branch');
    check('merge asks, then goes out', dialog && dialog.includes('Merge anna/filter into main (3 commits)') && merge.action === 'merge', { dialog, merge });

    // ---- A conflict: the bot can take the job, the user sends it
    await h.push({ type: 'git_branch', botId: 'dev', path: '', action: 'merge', ok: false, conflict: true, message: 'app: anna/filter and main change the same lines.' });
    await h.push({ type: 'git_changes', botId: 'dev', repos });
    await h.wait(150);
    const job = p.locator('#changes-list .git-branch-job');
    check('conflict: the job button stays after the new list', await job.count() === 1);
    await job.click();
    await h.wait(200);
    const input = await p.$eval('.pane:not([hidden]) [data-el=text]', (x) => x.value);
    check('the job is in the input field, not sent', input.includes('merge main into the branch anna/filter') && !h.sent.some((f) => f.type === 'send'), input);

    // ---- Open files: merge waits for a commit
    repos = [{ ...OWN, files: [{ status: ' M', path: 'a.ts' }] }];
    await openChanges();
    check('open files: merge disabled with the reason', await p.locator('#changes-list .git-branch .git-button', { hasText: 'Merge' }).evaluate((k) => k.disabled && k.title.includes('Commit')));

    // ---- Discard names what would be lost
    dialog = null;
    await p.locator('#changes-list .git-button', { hasText: 'Discard' }).click();
    await h.wait(150);
    check('discard names the commits that would be lost', dialog && dialog.includes('3 commits are lost'), dialog);
}
