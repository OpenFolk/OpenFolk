// The search above the files: by name in the whole folder (the backend walks it), hits with the folder they lie in
// in place of the tree; a file opens, a folder unfolds the tree to it; × brings the tree back.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const lists = { '': [{ name: 'docs', kind: 'dir' }, { name: 'README.md', kind: 'file', size: 24, mtime: 1000 }], docs: [{ name: 'plan.md', kind: 'file', size: 7, mtime: 3000 }] };
    const h = await start({
        bots: [bot('anna', 'Anna', { machine: 'desk', folder: 'C:/www/anna' })],
        context: { isMobile: false, hasTouch: false },
        async onSend(f, push) {
            if (f.type === 'files_list') await push({ type: 'files_listed', botId: f.botId, path: f.path, entries: lists[f.path] || [] });
            if (f.type === 'files_find') await push({ type: 'files_found', botId: f.botId, text: f.text, hits: f.text === 'plan' ? [{ path: 'docs/plan.md', kind: 'file' }] : f.text === 'doc' ? [{ path: 'docs', kind: 'dir' }] : [] });
            if (f.type === 'file_read') await push({ type: 'file_content', botId: f.botId, path: f.path, mime: 'text/markdown', size: 7, mtime: 3000, kind: 'text', text: '# Plan\n' });
        },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1300, height: 800 });
    await h.openChat('Anna');
    await h.wait(200);
    await p.$eval('.pane:not([hidden]) [data-el=chat-files]', (b) => b.click());
    await h.wait(300);
    check('no search field until the magnifier is pressed', await p.isHidden('#files-search') && await p.isVisible('#side-find'));
    await p.click('#side-find');
    check('the magnifier shows it above the tree', await p.isVisible('#files-search'));
    await p.fill('#files-search', 'plan');
    await h.wait(500);
    const asked = h.sent.findLast((f) => f.type === 'files_find');
    check('the backend is asked for the name', asked && asked.botId === 'anna' && asked.text === 'plan', asked);
    const hit = await p.evaluate(() => { const li = document.querySelector('#files-tree li[data-hit]'); return li && { path: li.dataset.path, name: li.querySelector('.tree-name').textContent, where: li.querySelector('.tree-where')?.textContent }; });
    check('the hit with its name and its folder, in place of the tree', hit && hit.name === 'plan.md' && hit.where === 'docs' && !(await p.$('#files-tree li[data-path="README.md"]')), hit);
    await p.fill('#files-search', 'zzz');
    await h.wait(500);
    check('nothing found: says so', (await p.textContent('#files-tree')).includes('Nothing found'));
    await p.fill('#files-search', 'plan');
    await h.wait(500);
    await p.click('#files-tree li[data-hit] .tree-row');
    await h.wait(400);
    check('a file hit opens the file, the tree unfolded to it, the search empty and folded', h.sent.some((f) => f.type === 'file_read' && f.path === 'docs/plan.md') && (await p.inputValue('#files-search')) === '' && await p.isHidden('#files-search') && h.sent.some((f) => f.type === 'files_list' && f.path === 'docs'));
    await p.evaluate(() => closeFilePage());
    await h.wait(200);
    // the file took the panel's place; open it again
    if (await p.isHidden('#files')) await p.$eval('.pane:not([hidden]) [data-el=chat-files]', (b) => b.click());
    await h.wait(300);
    await p.click('#side-find');
    await p.fill('#files-search', 'zzz');
    await h.wait(400);
    await p.click('#files .files-search .field-clear');
    await h.wait(300);
    check('× brings the tree back', !!(await p.$('#files-tree li[data-path="README.md"]')));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
