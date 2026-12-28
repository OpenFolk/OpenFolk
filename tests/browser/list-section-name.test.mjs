// A bot listed at the top (running, unread, flagged) names its section there (#125); in its section it does not.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('sara', 'Sara', { category: 'sm' }), bot('max', 'Max')],
        categories: [{ id: 'sm', name: 'Social media', createdAt: '', updatedAt: '' }],
    });
    const p = h.page;
    await h.wait(700);
    const name = (id) => p.locator(`#chat-list li[data-chat="${id}"] .name`).first().textContent();
    check('in its section: only its name', !(await name('sara')).includes('Social media'), await name('sara'));
    await h.push({ type: 'state', machine: 'desk', chatId: 'sara', botId: 'sara', state: 'thinking', activity: 'Working' });
    await h.wait(700);
    const headings = await p.locator('#chat-list li.section').allTextContents();
    check('running: at the top, with the section after the name', headings[0].includes('Running') && (await name('sara')).includes('Social media'), { headings, name: await name('sara') });
    check('no errors', h.errors.length === 0, h.errors);
}
