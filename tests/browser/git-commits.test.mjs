// What a push would send: under a repo of the open changes the commits not pushed yet, their files and a file's diff.
import { bot, onDialog } from './harness.mjs';

const A = 'a'.repeat(40), B = 'b'.repeat(40);
const REPO = { name: 'skool', path: '', branch: 'main', ahead: 3, behind: 0, files: [], more: 0, commits: [
    { hash: A, subject: 'Wording: group chat', at: '2026-12-27T13:00:00.000Z', files: 2 },
    { hash: B, subject: '<b>Second</b>', at: '2026-12-27T12:00:00.000Z', files: 1 },
] };

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('skool', 'Skool Sven')],
        onSend: async (f, push) => {
            if (f.type === 'git_changes') await push({ type: 'git_changes', machine: 'desk', botId: f.botId, repos: [REPO] });
            if (f.type !== 'git_show') return;
            const base = { type: 'git_show', machine: 'desk', botId: f.botId, path: f.path, commit: f.commit };
            if (f.commit === B) await push({ ...base, error: 'bad object' });
            else if (f.file) await push({ ...base, file: f.file, diff: '@@ -1 +1 @@\n-old <i>\n+new\n', cut: true });
            else await push({ ...base, files: [{ status: 'M ', path: 'src/a.ts' }, { status: 'D ', path: 'old.md' }], more: 0 });
        },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1200, height: 860 });
    await h.openChat('Skool Sven');
    await p.evaluate(() => window.openBotChanges(window.activePane().chatId));
    await h.wait(200);
    const list = p.locator('#changes-list');
    const texts = (sel) => list.locator(sel).allTextContents();
    check('heading with all commits, a row each, the rest counted', (await texts('.git-push-head'))[0] === 'Will be pushed3 commits'
        && JSON.stringify(await texts('.git-subject')) === '["Wording: group chat","<b>Second</b>"]' && (await texts('.git-file')).join() === '… and 1 more', await texts('.git-list > *'));
    check('nothing asked before a tap', !h.sent.some((f) => f.type === 'git_show'));

    await list.locator('.git-commit').first().click();
    await h.wait(100);
    const asked = h.sent.find((f) => f.type === 'git_show');
    check('a tap asks the machine for the files', asked && asked.commit === A && asked.path === '' && asked.machine === 'desk' && !('file' in asked), asked);
    check('the files stand under it', JSON.stringify(await texts('.git-of-commit')) === '["Msrc/a.ts","Dold.md"]', await texts('.git-of-commit'));
    await list.locator('.git-of-commit .git-path').first().click();
    await h.wait(100);
    check('a tap on a file: its diff, as text', JSON.stringify(await texts('.git-diff > div')) === '["@@ -1 +1 @@","-old <i>","+new","Only the start of the change is shown."]'
        && await list.locator('.git-diff .add').count() === 1 && await list.locator('.git-diff .del').count() === 1, await texts('.git-diff > div'));
    await h.push({ type: 'git_changes', machine: 'desk', botId: 'skool', repos: [REPO] });
    await h.wait(100);
    check('a new list keeps it unfolded', await list.locator('.git-diff').count() === 1);
    await list.locator('.git-commit').nth(1).click();
    await h.wait(100);
    check('an error stands under its commit', (await texts('.git-error')).join() === 'bad object');
    await list.locator('.git-commit').first().click();
    await h.wait(100);
    check('another tap folds it', await list.locator('.git-diff').count() === 0 && await list.locator('.git-commit[aria-expanded=true]').count() === 1);

    let question = '';
    await onDialog(p, (d) => { question = d.message(); return d.dismiss(); });
    await list.locator('.git-repo .git-button', { hasText: 'Push' }).click();
    await h.wait(100);
    check('the question before the push names the commits', question === 'Push 3 commits from skool?\n\n• Wording: group chat (2 files)\n• <b>Second</b> (1 file)\n… and 1 more', question);
    check('dismissed: nothing pushed', !h.sent.some((f) => f.type === 'git_commit'));
    check('no errors', h.errors.length === 0, h.errors);
}
