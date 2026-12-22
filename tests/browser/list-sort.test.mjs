// The switch beside the search's filters: the chat list by section, or "Chats": every chat on its own by its last
// action without any heading, a bot's further chat as a row with its picture, the section after the role; the choice
// stays on this device.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('anna', 'Anna', { category: 'kunden', role: 'Sales', conversations: [{ id: 'x1', title: 'Offer', createdAt: '' }] }), bot('bert', 'Bert'), bot('cleo', 'Cleo', { category: 'kunden' })],
        categories: [{ id: 'kunden', name: 'Kunden', createdAt: '', updatedAt: '' }],
        context: { isMobile: false, hasTouch: false },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1200, height: 800 });
    const rows = () => p.evaluate(() => [...document.querySelectorAll('#chat-list > li:not(.fav-strip):not(.list-new):not(.list-read-all)')].map((l) => l.classList.contains('section') ? `[${l.querySelector('.cat-name')?.textContent ?? l.textContent}]` : l.classList.contains('empty-hint') ? `(${l.textContent})` : l.querySelector('.name').firstChild.textContent.trim()).join(' '));
    const say = (id, min) => h.push({ type: 'done', machine: 'desk', chatId: id, botId: id, entry: { id: id + min, role: 'assistant', botId: id, text: 'Hi', ts: new Date(Date.now() - min * 60_000).toISOString() } });
    await say('cleo', 30);
    await say('bert', 20);
    await say('anna', 10);
    await h.wait(200);
    check('by default the list has its sections', (await rows()).includes('[Kunden]'), await rows());
    const on = () => p.$$eval('#list-sort [data-sort]', (ks) => ks.filter((k) => k.getAttribute('aria-checked') === 'true').map((k) => k.textContent).join());
    check('two halves, Sections marked', (await p.$$eval('#list-sort [data-sort]', (ks) => ks.map((k) => k.textContent).join('|'))) === 'Sections|Chats' && (await on()) === 'Sections', await on());

    await p.click('#list-sort [data-sort=recent]');
    await h.wait(150);
    check('by last action: no headings, the newest first, the further chat without a message last', (await rows()) === 'Anna Bert Cleo Anna', await rows());
    check('Chats marked now', (await on()) === 'Chats', await on());
    await say('cleo', 0);
    await h.waitList();
    check('a new message moves the chat to the top', (await rows()).startsWith('Cleo'), await rows());
    check('the section after the role', (await p.textContent('#chat-list li[data-chat="anna"] .name small')) === ' · Sales · Kunden', await p.textContent('#chat-list li[data-chat="anna"] .name small'));
    // a further chat of Anna's: a row of its own with her picture and its title, not indented below her
    await h.push({ type: 'done', machine: 'desk', chatId: 'anna~x1', botId: 'anna', entry: { id: 'x1', role: 'assistant', botId: 'anna', text: 'Hi', ts: new Date().toISOString() } });
    await h.waitList();
    const conv = await p.evaluate(() => {
        const li = document.querySelector('#chat-list > li[data-chat="anna~x1"]');
        return li && { sub: li.classList.contains('sub'), avatar: Boolean(li.querySelector('.avatar')), small: li.querySelector('.name small')?.textContent, first: document.querySelector('#chat-list > li[data-chat]')?.dataset.chat };
    });
    check('a further chat: own row with the picture of the bot and its title, newest first', Boolean(conv) && !conv.sub && conv.avatar && conv.small === ' · Offer · Kunden' && conv.first === 'anna~x1', conv);

    await p.reload();
    await h.wait(800);
    check('after a reload the order is kept', !(await rows()).includes('[') && (await on()) === 'Chats', await rows());
    await p.click('#list-sort [data-sort=sections]');
    await h.wait(150);
    check('back to the sections', (await rows()).includes('[Kunden]'), await rows());
    // the filter in the same row: only the chats with something unread, in either order; empty sections leave no heading
    const tools = await p.evaluate(() => {
        const s = document.getElementById('search').getBoundingClientRect();
        const k = document.getElementById('list-unread').getBoundingClientRect();
        return { below: k.top >= s.bottom, sameRow: Math.abs(k.top - document.getElementById('list-sort').getBoundingClientRect().top) < 2 };
    });
    check('sort switch and unread filter in one row below the search field', tools.below && tools.sameRow, tools);
    await h.openChat('Cleo');
    await h.openChat('Bert');
    await h.wait(200);
    await say('anna', 0);
    await h.wait(150);
    await p.click('#list-unread');
    await h.wait(150);
    const filtered = await rows();
    check('unread: only the chats with something unread', !filtered.includes('Cleo') && !filtered.includes('Bert') && filtered.includes('Anna'), filtered);
    check('… pressed', (await p.getAttribute('#list-unread', 'aria-pressed')) === 'true');
    await p.click('#list-unread');
    await h.wait(150);
    check('off again: every chat', (await rows()).includes('Cleo'), await rows());
    // "Flagged" beside it as the second half of one switch (wish of the user, 2026-12-17): only the flagged chats
    const filters = await p.evaluate(() => [...document.querySelectorAll('#list-filter button')].map((k) => k.textContent));
    check('the filters as one switch: Unread | Flagged', filters.join('|') === 'Unread|Flagged', filters);
    await p.evaluate(() => toggleFlag('cleo'));
    await p.click('#list-flagged');
    await h.wait(150);
    const flagged = await rows();
    check('flagged: only the flagged chats', flagged.includes('Cleo') && !flagged.includes('Anna') && !flagged.includes('Bert')
        && (await p.getAttribute('#list-unread', 'aria-pressed')) === 'false' && (await p.getAttribute('#list-flagged', 'aria-pressed')) === 'true', flagged);
    // "unread" alone leaves the flagged, read chat out (wish of the user, 2026-12-19)
    await p.click('#list-flagged');
    await p.click('#list-unread');
    await h.wait(150);
    const unreadOnly = await rows();
    check('unread: the flagged, read chat stays out', unreadOnly.includes('Anna') && !unreadOnly.includes('Cleo'), unreadOnly);
    // one at a time (wish of the user, 2026-12-21): "Flagged" switches "Unread" off, and back
    await p.click('#list-flagged');
    await h.wait(150);
    const switched = await rows();
    check('flagged while unread is on: switches to flagged, unread goes off',
        (await p.getAttribute('#list-unread', 'aria-pressed')) === 'false' && (await p.getAttribute('#list-flagged', 'aria-pressed')) === 'true'
        && switched.includes('Cleo') && !switched.includes('Anna'), switched);
    check('… kept on this device', (await p.evaluate(() => localStorage.getItem('openfolk-list-unread'))) === 'flagged');
    await p.click('#list-unread');
    await h.wait(150);
    check('… and back to unread', (await p.getAttribute('#list-unread', 'aria-pressed')) === 'true' && (await p.getAttribute('#list-flagged', 'aria-pressed')) === 'false');
    await p.click('#list-unread');
    await h.wait(150);
    check('off again: every chat (flagged)', (await rows()).includes('Bert'), await rows());
    // both kept from the days they combined: the first one counts
    await p.evaluate(() => localStorage.setItem('openfolk-list-unread', 'unread,flagged'));
    await p.reload();
    await p.waitForSelector('#list-unread');
    await h.wait(300);
    check('both stored from before: only unread is on', (await p.getAttribute('#list-unread', 'aria-pressed')) === 'true' && (await p.getAttribute('#list-flagged', 'aria-pressed')) === 'false');
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
