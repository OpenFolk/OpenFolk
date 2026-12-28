// The folder tree of a bot: opened from the header, a page on the phone, a panel on a tablet, a column of its own on a
// wide screen; a file opens as a tab of the bot's chats and stands in the pane instead of the messages (wish of the user,
// 2026-12-14), its text saves by itself, a conflict with the machine is shown, the row menu
// renames and deletes, the tools create and upload. The test plays the backend's answers.
import { bot, onDialog } from './harness.mjs';

export default async function ({ start, check }) {
    const anna = bot('anna', 'Anna', { machine: 'desk', folder: 'C:/www/anna' });
    const lists = {
        '': [{ name: 'docs', kind: 'dir' }, { name: 'README.md', kind: 'file', size: 24, mtime: 1000 }, { name: 'notes.txt', kind: 'file', size: 12, mtime: 2000 }],
        docs: [{ name: 'plan.md', kind: 'file', size: 7, mtime: 3000 }],
    };
    const texts = { 'notes.txt': 'hello world\n', 'README.md': '# Anna\n\nHello **there**.\n', 'docs/plan.md': '# Plan\n' };
    let conflict = false;
    const h = await start({
        bots: [anna],
        groups: [{ id: 'g:team', name: 'Team', members: ['anna'] }],
        async onSend(f, push) {
            if (f.type === 'files_list') await push({ type: 'files_listed', botId: f.botId, path: f.path, entries: lists[f.path] || [] });
            if (f.type === 'file_read') await push({ type: 'file_content', botId: f.botId, path: f.path, mime: f.path.endsWith('.md') ? 'text/markdown' : 'text/plain', size: 12, mtime: 2000, kind: 'text', text: texts[f.path] ?? '' });
            if (f.type === 'file_write') {
                if (conflict) await push({ type: 'file_written', botId: f.botId, path: f.path, ok: false, conflict: true, mtime: 2001 });
                else await push({ type: 'file_written', botId: f.botId, path: f.path, ok: true, mtime: 2002, size: f.text.length });
            }
        },
    });
    const p = h.page;
    const sentOf = (type) => h.sent.filter((f) => f.type === type);
    const row = (path) => `#files-tree li[data-path="${path}"] > .tree-line > .tree-row`;
    const visible = (sel) => p.isVisible(sel);
    const hidden = (id) => p.evaluate((id) => document.getElementById(id).hidden, id);
    // the file a pane shows as a tab ('' none): the file page stands in the pane, the frame over the panes stays closed
    const page = () => p.evaluate(() => (document.querySelector('.pane.file-open #file-page:not([hidden])') && document.getElementById('git-page').hidden ? 'file' : ''));
    const fileTabs = () => p.$$eval('.pane:not([hidden]) .conv-tab[data-file]', (els) => els.map((e) => e.dataset.file + (e.classList.contains('on') ? '*' : '')));
    // the chat's own tab leads back from a file
    const back = async () => { await p.click('.pane:not([hidden]) .conv-tab[data-chat="anna"]'); await h.wait(300); };
    const rowNames = () => p.$$eval('#files-tree .tree-name', (els) => els.map((e) => e.textContent));
    const docked = () => p.evaluate(() => document.getElementById('app').classList.contains('files-docked'));
    const asked = [];
    await onDialog(p, (d) => { asked.push(d.message()); d.accept(); });

    // ---- Phone: the icon only for bots; the tree and the file are pages, back leads to the tree
    await h.openChat('Team');
    check('phone: a group has no files button', !(await visible('[data-el=chat-files]')));
    await p.click('[data-el=btn-back]');
    await h.wait(300);
    await h.openChat('Anna');
    // on the phone the head shows the menu button for the column; the files button is there for the column's logic
    check('phone: a bot has the files button (behind the menu button)', await p.$eval('.pane:not([hidden]) [data-el=chat-files]', (b) => !b.hidden) && await visible('.pane:not([hidden]) [data-el=chat-menu]'));
    await p.$eval('[data-el=chat-files]', (b) => b.click());
    await h.wait(300);
    check('phone: the tree opens and asks for the root', !(await hidden('files')) && sentOf('files_list').some((f) => f.botId === 'anna' && f.path === ''));
    check('phone: the tree is a full page', (await p.locator('#files-panel').boundingBox()).width >= 399);
    check('phone: no row of the root, the folders first, then the files', JSON.stringify(await rowNames()) === JSON.stringify(['docs', 'README.md', 'notes.txt']), await rowNames());
    check('phone: the button shows the tree as open', (await p.getAttribute('[data-el=chat-files]', 'aria-pressed')) === 'true');
    await p.click(row('docs'));
    await h.wait(300);
    check('phone: unfolding a folder asks for it and shows its files', sentOf('files_list').some((f) => f.path === 'docs') && (await rowNames()).includes('plan.md'));
    await p.click(row('notes.txt'));
    await h.wait(400);
    check('phone: a file closes the tree and opens as a tab', (await hidden('files')) && (await page()) === 'file' && sentOf('file_read').some((f) => f.path === 'notes.txt'));
    check('phone: the file\'s tab is open after the chat\'s, the chat\'s is not', JSON.stringify(await fileTabs()) === '["notes.txt*"]'
        && !(await p.$eval('.pane:not([hidden]) .conv-tab[data-chat="anna"]', (k) => k.classList.contains('on'))), await fileTabs());
    check('phone: the head and the tabs stay, the messages and the field give way', (await visible('.pane:not([hidden]) [data-el=chat-name]')) && !(await visible('.pane:not([hidden]) [data-el=text]')));
    check('phone: the text is in the field, the path above it', (await p.inputValue('#file-editor')) === 'hello world\n' && (await p.textContent('#file-path')) === 'notes.txt');
    await p.fill('#file-editor', 'hello world\nmore\n');
    await h.wait(1200);
    const written = sentOf('file_write').at(-1);
    check('typing saves after the pause with the mtime read', written && written.path === 'notes.txt' && written.text === 'hello world\nmore\n' && written.mtime === 2000 && written.botId === 'anna', written);
    check('the line says saved', ((await p.textContent('#file-body .autosave-line')) || '').length > 0);
    await p.fill('#file-editor', 'hello world\nmore\nagain\n');
    await back();
    check('the chat\'s tab saves a change still waiting', sentOf('file_write').at(-1)?.text === 'hello world\nmore\nagain\n');
    check('phone: the chat\'s tab shows the chat again, the file keeps its tab', (await page()) === '' && (await visible('.pane:not([hidden]) [data-el=text]')) && JSON.stringify(await fileTabs()) === '["notes.txt"]', await fileTabs());
    await p.click('.pane:not([hidden]) .conv-tab[data-file="notes.txt"]');
    await h.wait(400);
    check('phone: the file\'s tab shows it again', (await page()) === 'file' && (await p.inputValue('#file-editor')) === 'hello world\n');
    check('the open file tabs stay on this device', await p.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('openfolk-file-tabs') && localStorage.getItem(k).includes('notes.txt'))));
    await back();
    await p.$eval('[data-el=chat-files]', (b) => b.click());
    await h.wait(300);

    // ---- Markdown: rendered first, the switch edits
    await p.click(row('README.md'));
    await h.wait(400);
    check('markdown opens rendered', (await visible('#file-rendered strong')) && !(await visible('#file-editor')));
    check('the switch says Edit', (await p.textContent('#file-edit')) === 'Edit');
    // "Reload" in the head (wish of the user, 2026-12-23): the file as it is on the machine now
    const before = texts['README.md'];
    texts['README.md'] = '# Anna\n\nChanged **elsewhere**.\n';
    await p.click('#file-reload');
    await h.wait(200);
    check('"Reload" shows what the machine has now, still rendered', (await p.textContent('#file-rendered strong')) === 'elsewhere' && (await page()) === 'file');
    await p.click('#file-edit');
    const reads = sentOf('file_read').length;
    await p.fill('#file-editor', 'my edit');
    await p.click('#file-reload');
    await h.wait(100);
    check('with an edit not saved yet "Reload" saves it and reads nothing over it', sentOf('file_write').at(-1)?.text === 'my edit' && sentOf('file_read').length === reads && (await p.inputValue('#file-editor')) === 'my edit');
    texts['README.md'] = before;
    await p.click('#file-reload');
    await h.wait(200);
    await p.click('#file-edit');
    await h.wait(100);
    await p.click('#file-edit');
    await h.wait(100);
    check('"Edit" shows the field with the text', (await visible('#file-editor')) && (await p.inputValue('#file-editor')) === texts['README.md'] && (await p.textContent('#file-edit')) === 'View');
    await p.click('#file-edit');
    await h.wait(100);
    check('"View" renders again', (await visible('#file-rendered')) && !(await visible('#file-editor')));
    check('a second file gets a tab of its own', JSON.stringify(await fileTabs()) === '["notes.txt","README.md*"]', await fileTabs());
    await p.click('.pane:not([hidden]) .conv-tab[data-file="README.md"] .conv-close');
    await h.wait(300);
    check('its x closes the tab, the chat comes back', (await page()) === '' && JSON.stringify(await fileTabs()) === '["notes.txt"]', await fileTabs());
    await p.$eval('[data-el=chat-files]', (b) => b.click());
    await h.wait(300);

    // ---- A conflict with the machine: two buttons, "Overwrite" writes with force
    conflict = true;
    await p.click(row('notes.txt'));
    await h.wait(400);
    await p.fill('#file-editor', 'conflict\n');
    await h.wait(1200);
    check('a conflict shows the line with two buttons', (await visible('#file-status.conflict')) && (await p.$$eval('#file-status button', (b) => b.length)) === 2);
    conflict = false;
    await p.click('#file-status button:nth-of-type(2)');
    await h.wait(200);
    const forced = sentOf('file_write').at(-1);
    check('"Overwrite" writes with force', forced && forced.force === true && forced.text === 'conflict\n', forced);
    check('after the write the line is gone', !(await visible('#file-status')));
    await back();
    await p.$eval('[data-el=chat-files]', (b) => b.click());
    await h.wait(300);

    // ---- The row menu (the ⋯ here; a long press on the phone): rename and delete
    await p.click('#files-tree li[data-path="notes.txt"] > .tree-line > .tree-more');
    await h.wait(200);
    check('⋯ opens the row menu', await visible('#row-menu [data-action=rename]'));
    await p.click('#row-menu [data-action=rename]');
    await h.wait(200);
    check('rename asks for the name with the old one filled in', (await visible('#text-dialog')) && (await p.inputValue('#text-input')) === 'notes.txt');
    await p.fill('#text-input', 'renamed.txt');
    await p.click('#text-submit');
    await h.wait(200);
    const rename = sentOf('file_rename').at(-1);
    check('rename sends path and new name', rename && rename.path === 'notes.txt' && rename.name === 'renamed.txt', rename);
    await p.click('#files-tree li[data-path="README.md"] > .tree-line > .tree-more');
    await h.wait(200);
    await p.click('#row-menu [data-action=delete]');
    await h.wait(400);
    const del = sentOf('file_delete').at(-1);
    check('delete asks and sends after the confirmation', del && del.path === 'README.md', { del, asked });

    // ---- The tools act on the selected folder (docs was tapped last)
    await p.click('#files-new-file');
    await h.wait(200);
    check('"New file" asks for a name in the selected folder', (await visible('#text-dialog')) && (await p.textContent('#text-title')).includes('docs'));
    await p.fill('#text-input', 'todo.md');
    await p.click('#text-submit');
    await h.wait(200);
    const created = sentOf('file_create').at(-1);
    check('a new file is created in the selected folder', created && created.path === 'docs/todo.md' && created.kind === 'file', created);
    const chooser = p.waitForEvent('filechooser');
    await p.click('#files-upload-button');
    await (await chooser).setFiles([{ name: 'up.txt', mimeType: 'text/plain', buffer: Buffer.from('up!') }]);
    await h.wait(400);
    const up = sentOf('file_upload').at(-1);
    check('an upload goes to the selected folder as base64', up && up.path === 'docs' && up.files.length === 1 && up.files[0].name === 'up.txt' && Buffer.from(up.files[0].data, 'base64').toString() === 'up!', up);

    // ---- After a bot's turn the root and the unfolded folders are read anew
    h.sent.length = 0;
    await h.push({ type: 'done', chatId: 'anna', botId: 'anna', entry: { id: 'e1', role: 'assistant', text: 'done', ts: new Date().toISOString() }, durationMs: 10 });
    await h.wait(300);
    check('a finished turn reloads the root and the unfolded folder', sentOf('files_list').map((f) => f.path).sort().join() === ',docs', sentOf('files_list').map((f) => f.path));

    // ---- An error of the backend (an older one does not know the request) stands in the tree
    await h.push({ type: 'error', request: 'files_list', message: 'The backend on DESK does not know the request "files_list".' });
    await h.wait(200);
    check('an error stands in the tree', (await p.textContent('#files-tree')).includes('does not know'));
    await p.click('#files [data-page-back]');
    await h.wait(300);
    check('phone: back closes the tree', await hidden('files'));

    // ---- Tablet: a panel over the chat; a file takes the main area, the folder button brings the panel back
    await p.setViewportSize({ width: 1100, height: 900 });
    await h.wait(300);
    await p.$eval('[data-el=chat-files]', (b) => b.click());
    await h.wait(300);
    const panel = await p.locator('#files-panel').boundingBox();
    check('tablet: the tree is a panel at the right edge, not docked', panel && Math.round(panel.x + panel.width) === 1100 && panel.width <= 440 && !(await docked()), panel);
    const text = await p.locator('[data-el=text]').boundingBox();
    check('tablet: the chat stays visible on the left', text && text.x < panel.x, text);
    check('tablet: the tree opens as it was left (docs unfolded)', await visible(row('docs/plan.md')));
    if (!(await visible(row('docs/plan.md')))) await p.click(row('docs'));
    await h.wait(300);
    await p.click(row('docs/plan.md'));
    await h.wait(400);
    check('tablet: the file opens as a tab in the chat, the panel leaves', (await hidden('files')) && (await page()) === 'file' && (await visible('#file-rendered')));
    check('tablet: the folder button is on the page', await visible('#file-tree-button'));
    await p.click('#file-tree-button');
    await h.wait(300);
    check('tablet: the tree comes back over the file', !(await hidden('files')) && (await page()) === 'file');
    await p.keyboard.press('Escape');
    await h.wait(200);
    check('tablet: Escape closes the panel, the file stays', (await hidden('files')) && (await page()) === 'file');
    await back();
    check('tablet: the chat\'s tab leads from the file to the chat', (await page()) === '');

    // ---- Desktop: a column of its own next to the file; the bot's page and the tree take turns
    await p.setViewportSize({ width: 1900, height: 900 });
    await h.wait(300);
    await p.$eval('[data-el=chat-files]', (b) => b.click());
    await h.wait(300);
    // pinned, the tree is a column of its own (side.js); unpinned a panel over the chat as on a tablet
    await p.click('#files .side-pin');
    await h.wait(300);
    check('desktop: the tree is docked as a column', await docked());
    if (!(await visible(row('docs/plan.md')))) await p.click(row('docs'));
    await h.wait(300);
    await p.click(row('docs/plan.md'));
    await h.wait(400);
    const column = await p.locator('#files-panel').boundingBox();
    const body = await p.locator('#file-body').boundingBox();
    check('desktop: the file stands left of the docked tree', !(await hidden('files')) && (await page()) === 'file' && body && column && body.x + body.width <= column.x + 2, { column, body });
    check('desktop: the folder button is not needed', !(await visible('#file-tree-button')));
    // the x of a file's tab without hovering, the box around the file, the tab's menu, "Close" above the file (2026-12-15)
    const fileTab = '.pane:not([hidden]) .conv-tab[data-file="docs/plan.md"]';
    // the name large, its folder beneath; copy, and Explorer where the machine has one (2026-12-16)
    check('desktop: the head shows the name and its folder apart', (await p.textContent('#file-name')) === 'plan.md' && (await p.textContent('#file-dir')) === 'docs/');
    check('desktop: the name is set larger than the folder', await p.evaluate(() => parseFloat(getComputedStyle(document.getElementById('file-name')).fontSize) > parseFloat(getComputedStyle(document.getElementById('file-dir')).fontSize)));
    check('desktop: no Explorer button while the machine names none', !(await visible('#file-reveal')));
    await h.push({ type: 'backend_status', machine: 'desk', since: new Date().toISOString(), changed: [], reveal: 'explorer' });
    await p.click(fileTab);
    await h.wait(300);
    check('desktop: the machine names Explorer, its button shows', (await visible('#file-reveal')) && (await p.getAttribute('#file-reveal', 'title')) === 'Show in Explorer', await p.getAttribute('#file-reveal', 'title'));
    await p.evaluate(() => { window.__copied = ''; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (x) => { window.__copied = x; } } }); });
    await p.click('#file-copy');
    await h.wait(200);
    check('desktop: copy puts the file\'s text on the clipboard', (await p.evaluate(() => window.__copied)) === '# Plan\n', await p.evaluate(() => window.__copied));
    await p.mouse.move(5, 5);
    check('desktop: a file\'s tab shows its x without hovering', await visible(`${fileTab} .conv-close`));
    check('desktop: the file lies in a box of its own', await p.$eval('.pane #file-body', (b) => getComputedStyle(b).boxShadow !== 'none' && parseFloat(getComputedStyle(b).marginTop) > 0));
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
    await p.click(fileTab, { button: 'right' });
    await h.wait(200);
    const menu = await p.$$eval('#row-menu:not([hidden]) button', (bs) => bs.map((b) => b.dataset.action));
    check('desktop: a right click on a file\'s tab opens its menu, with the actions of the file\'s head',
        JSON.stringify(menu.filter((a) => a !== 'share')) === '["split","close","close-others","close-all","copy-path","copy","reveal","download"]', menu);
    await p.click('#row-menu button[data-action="reveal"]');
    await h.wait(200);
    check('desktop: "Show in Explorer" of the tab asks the machine', sentOf('file_reveal').some((f) => f.botId === 'anna' && f.path === 'docs/plan.md'), sentOf('file_reveal'));
    await p.click(fileTab, { button: 'right' });
    await h.wait(200);
    await p.click('#row-menu button[data-action="close-others"]');
    await h.wait(300);
    check('desktop: "close the others" leaves this file\'s tab only', JSON.stringify(await fileTabs()) === '["docs/plan.md*"]', await fileTabs());
    // a file's tab splits like a chat's (wish of the user, 2026-12-21): the file into the other side, made empty for it
    await p.click(fileTab, { button: 'right' });
    await h.wait(200);
    await p.click('#row-menu button[data-action="split"]');
    await h.wait(400);
    const sides = () => p.$$eval('.pane:not([hidden])', (ps) => ps.map((x) => (x.classList.contains('empty-side') ? 'empty' : 'chat') + (x.classList.contains('file-open') ? '+file' : '')));
    check('desktop: "Split right" of a file: the chat stays left, the file stands in the empty right side', JSON.stringify(await sides()) === '["chat","empty+file"]'
        && await p.locator('.pane.empty-side #file-page').isVisible() && await p.locator('.pane.empty-side .split-empty').isHidden(), await sides());
    await p.locator('.pane.empty-side .conv-tab[data-file="docs/plan.md"]').click({ button: 'right' });
    await h.wait(200);
    check('desktop: in the split the file\'s menu offers the other side and closing the split', (await p.$$eval('#row-menu:not([hidden]) button', (bs) => bs.map((b) => b.dataset.action))).join() .startsWith('split,unsplit'));
    await p.click('#row-menu button[data-action="unsplit"]');
    await h.wait(300);
    check('desktop: "Close the split" of the file: one pane again, the file\'s tab stays', JSON.stringify(await sides()) === '["chat"]' && JSON.stringify(await fileTabs()) === '["docs/plan.md"]', [await sides(), await fileTabs()]);
    await p.click(fileTab);
    await h.wait(300);
    await p.click('#file-close');
    await h.wait(300);
    check('desktop: "Close" above the file closes its tab, the chat comes back', (await page()) === '' && JSON.stringify(await fileTabs()) === '[]', await fileTabs());
    await p.click(row('docs/plan.md'));
    await h.wait(400);
    await h.push({ type: 'files_listed', botId: 'anna', path: 'docs', entries: [] });
    await h.wait(300);
    check('desktop: a file gone from the machine closes its page', (await page()) === '');
    await p.evaluate(() => openTitlePage());
    await h.wait(300);
    check('desktop: the bot page takes the column, the tree leaves', (await hidden('files')) && !(await hidden('info')));
    await p.$eval('[data-el=chat-files]', (b) => b.click());
    await h.wait(300);
    check('desktop: the tree takes the column back, the page leaves', !(await hidden('files')) && (await hidden('info')));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
