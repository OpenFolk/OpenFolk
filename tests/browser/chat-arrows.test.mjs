// The arrows in a chat's head lead to the next and the previous chat of the list as it is set, with its filter (wishes
// of the user, 2026-12-25 and 2026-12-28).
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const ids = ['anna', 'bert', 'cara', 'dora'];
    // the newest first: anna, bert, cara unread, dora read
    const ts = (id) => `2026-12-20T10:0${9 - ids.indexOf(id)}:00.000Z`;
    const seenAt = (id) => (id === 'dora' ? '2026-12-20T11:00:00.000Z' : '2026-12-20T09:00:00.000Z');
    const h = await start({
        bots: ids.map((id) => bot(id, id)),
        history: Object.fromEntries(ids.map((id) => [id, [{ id: id + '1', role: 'assistant', botId: id, text: 'New', ts: ts(id) }]])),
        seen: Object.fromEntries(ids.map((id) => [id, { until: seenAt(id), updatedAt: seenAt(id) }])),
    });
    const p = h.page;
    await p.setViewportSize({ width: 390, height: 800 });
    await h.wait(300);
    await p.evaluate((all) => {
        for (const [id, at] of all) state.incoming[id] = state.lastTs[id] = at;
        renderChatList();
    }, ids.map((id) => [id, ts(id)]));
    const open = () => p.evaluate(() => new URLSearchParams(location.search).get('chat'));
    const arrows = () => p.evaluate(() => [...document.querySelectorAll('.chat-step')].filter((k) => k.offsetWidth > 0).length);
    const unread = (id) => p.evaluate((c) => {
        state.incoming[c] = new Date().toISOString();
        renderChatList();
    }, id);

    await p.click('#chat-list li[data-chat="dora"]');
    // the list, and with it the arrows, is drawn a moment after the chat opens; later still on a busy machine
    for (let i = 0; i < 20 && (await arrows()) !== 2; i++) await h.wait(150);
    check('without a filter: both arrows', (await arrows()) === 2, await arrows());
    const listed = () => p.evaluate(() => [...document.querySelectorAll('#chat-list > li[data-chat]')].map((li) => li.dataset.chat));
    for (const sort of ['sections', 'recent']) {
        await p.evaluate((s) => document.querySelector(`#list-sort [data-sort="${s}"]`).click(), sort);
        await h.waitList();
        for (const [arrow, step] of [['chat-next', 1], ['chat-prev', -1]]) {
            const order = await listed();
            const want = order[(order.indexOf(await open()) + step + order.length) % order.length];
            await p.click(`[data-el="${arrow}"]`);
            await h.waitList();
            check(`${sort}, ${arrow}: the chat beside in the list`, (await open()) === want, [order, want, await open()]);
        }
    }
    await p.click('[data-el="btn-back"]');
    await h.wait(300);
    // unread again for the filter, newest first as before; back to the list by section
    await p.evaluate((all) => {
        for (const [id, at] of all) state.incoming[id] = state.lastTs[id] = at;
        document.querySelector('#list-sort [data-sort="sections"]').click();
    }, ids.map((id) => [id, ts(id)]));
    await h.push({ type: 'seen', state: Object.fromEntries(ids.map((id) => [id, { until: seenAt(id), updatedAt: '2098-01-01T00:00:00.000Z' }])) });
    await h.waitList();
    await p.click('#list-unread');
    await h.waitList();
    await p.click('#chat-list li[data-chat="bert"]');
    await h.waitList();
    check('filter "Unread" on: both arrows', (await arrows()) === 2, await arrows());
    const fits = await p.evaluate(() => {
        const bar = document.querySelector('.pane:not([hidden]) > .bar');
        return bar.scrollWidth <= bar.clientWidth && document.querySelector('[data-el="chat-name"]').clientWidth > 20;
    });
    check('they fit into the head on a phone', fits);
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
    await p.click('[data-el="chat-next"]');
    await h.waitList();
    check('down: the unread chat below', (await open()) === 'cara', await open());
    await p.click('[data-el="chat-next"]');
    await h.waitList();
    check('after the last one it goes on at the top, past what is read', (await open()) === 'anna', await open());
    check('nothing else unread: the arrows are gone', (await arrows()) === 0, await arrows());
    await unread('cara');
    await h.waitList();
    check('something new comes in: they are back', (await arrows()) === 2, await arrows());
    await p.click('[data-el="chat-prev"]');
    await h.waitList();
    check('up leads there too', (await open()) === 'cara', await open());
    await p.click('[data-el="btn-back"]');
    await h.wait(300);
    check('back leads to the list, not through the chats', await p.evaluate(() => document.querySelector('#chat-list').offsetWidth > 0 && !new URLSearchParams(location.search).get('chat')), await open());
    await h.push({ type: 'seen', state: Object.fromEntries(['anna', 'dora'].map((id) => [id, { until: new Date().toISOString(), flagged: true, updatedAt: '2099-01-01T00:00:00.000Z' }])) });
    await p.click('#list-flagged');
    await h.waitList();
    await p.click('#chat-list li[data-chat="anna"]');
    await h.waitList();
    await p.click('[data-el="chat-next"]');
    await h.waitList();
    check('filter "Flagged": only through the flagged chats', (await open()) === 'dora', await open());
    await p.click('[data-el="chat-next"]');
    await h.waitList();
    check('and round to the first again', (await open()) === 'anna', await open());
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
