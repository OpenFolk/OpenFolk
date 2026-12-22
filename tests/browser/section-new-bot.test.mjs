// "New bot here" in the menu of a section's heading (#90): the new-bot page opens with that section chosen, a short line
// names it (the field itself stays hidden on the short page), and the save takes it along. "New bot" elsewhere starts
// without a section, as before.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('anna', 'Anna', { category: 'kunden' }), bot('bert', 'Bert')],
        categories: [{ id: 'kunden', name: 'Kunden', createdAt: '', updatedAt: '' }],
        // without a folder the bot gets one of its own first, then it is saved
        onSend: async (f, push) => {
            if (f.type === 'folder_check') await push({ type: 'folder_checked', asked: f.folder, ok: true, folder: f.folder });
            if (f.type === 'folder_create') await push({ type: 'folder_created', name: f.name, ok: true, folder: `C:/www/${f.name}` });
        },
    });
    const p = h.page;
    await p.locator('#chat-list li.section[data-category="kunden"]').click({ button: 'right' });
    await h.wait(100);
    const first = await p.evaluate(() => document.querySelector('#row-menu button[data-action]')?.dataset.action);
    check('the section\'s menu starts with "New bot here"', first === 'new-bot', first);
    await p.locator('#row-menu button[data-action="new-bot"]').click();
    await h.wait(200);
    const page = await p.evaluate(() => ({
        open: !document.getElementById('editor').hidden && document.getElementById('editor').classList.contains('new'),
        category: /** @type {HTMLSelectElement} */ (document.getElementById('editor-category')).value,
        line: document.getElementById('editor-new-section').hidden ? '' : document.getElementById('editor-new-section').textContent,
        fieldShown: document.getElementById('editor-category').offsetParent !== null,
    }));
    check('the new-bot page opens with the section chosen and a line naming it, without the field', page.open && page.category === 'kunden' && page.line === 'It goes into the section “Kunden”.' && !page.fieldShown, page);

    await p.fill('#editor-role', 'Support');
    await p.fill('#editor-name', 'Carla');
    await p.evaluate(() => document.getElementById('editor-form').requestSubmit());
    await h.wait(1200);
    const saved = h.sent.findLast((f) => f.type === 'bot_save');
    check('the save takes the section along', saved?.bot?.category === 'kunden', saved?.bot);

    // "New bot" from anywhere else: no section, no line
    await p.evaluate(() => openEditor(null));
    await h.wait(200);
    const plain = await p.evaluate(() => ({
        category: /** @type {HTMLSelectElement} */ (document.getElementById('editor-category')).value,
        line: !document.getElementById('editor-new-section').hidden,
    }));
    check('"New bot" elsewhere starts without a section and without the line', plain.category === '' && !plain.line, plain);
}
