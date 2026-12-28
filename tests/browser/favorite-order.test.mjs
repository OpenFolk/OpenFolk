// The favorite tiles move like the list: a bot that works or waits jumps to the front, finished ones with something
// unread come next, the rest after them, each newest message first.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        bots: ['anna', 'bert', 'cleo'].map((id) => bot(id, id[0].toUpperCase() + id.slice(1), { favorite: true })),
        history: {
            anna: [{ id: 'a1', role: 'assistant', botId: 'anna', text: 'Old', ts: '2026-10-10T08:00:00Z' }],
            bert: [{ id: 'b1', role: 'assistant', botId: 'bert', text: 'Middle', ts: '2026-10-10T09:00:00Z' }],
            cleo: [{ id: 'c1', role: 'assistant', botId: 'cleo', text: 'New', ts: '2026-10-10T10:00:00Z' }],
        },
    });
    const p = h.page;
    const tiles = () => p.locator('#chat-list .fav-tile .fav-name').allTextContents();
    const order = async () => (await tiles()).join(' ');
    await h.wait(200);
    check('nothing runs: newest message first', (await order()) === 'Cleo Bert Anna', await order());
    await h.push({ type: 'state', machine: 'desk', botId: 'anna', state: 'thinking', chatId: 'anna' });
    await h.waitList();
    check('Anna works: in front', (await order()) === 'Anna Cleo Bert', await order());
    await h.push({ type: 'state', machine: 'desk', botId: 'bert', state: 'waiting', chatId: 'bert' });
    await h.waitList();
    check('Bert waits for you: in front too', (await order()).split(' ').slice(0, 2).sort().join(' ') === 'Anna Bert', await order());
    await h.push({ type: 'state', machine: 'desk', botId: 'anna', state: 'idle' });
    await h.push({ type: 'state', machine: 'desk', botId: 'bert', state: 'idle' });
    await h.push({ type: 'done', machine: 'desk', chatId: 'anna', botId: 'anna', entry: { id: 'a2', role: 'assistant', botId: 'anna', text: 'Done', ts: new Date().toISOString() } });
    await h.waitList();
    check('Anna done with a new answer: in front of the rest', (await order()).startsWith('Anna'), await order());
    // a job given to another bot: not done yet, so no dot and no place in front (wish of the user, 2026-12-27)
    const dots = async () => (await p.locator('#chat-list .fav-tile:has(.dot.new) .fav-name').allTextContents()).join(' ');
    await h.push({ type: 'done', machine: 'desk', chatId: 'cleo', botId: 'cleo', entry: { id: 'c2', role: 'assistant', botId: 'cleo', text: 'Done', ts: new Date().toISOString() } });
    await h.push({ type: 'done', machine: 'desk', chatId: 'bert', botId: 'bert', entry: { id: 'b2', role: 'assistant', botId: 'bert', text: 'Asked Cleo', ts: new Date().toISOString() } });
    await h.waitList();
    check('all done: a dot each', (await dots()) === 'Bert Cleo Anna', await dots());
    await h.push({ type: 'jobs', machine: 'desk', jobs: [{ id: 'j1', from: { botId: 'bert', chatId: 'bert' }, to: { machine: 'desk', botId: 'cleo', chatId: 'cleo' }, text: 'Check the build', ts: new Date().toISOString(), state: 'running' }] });
    await h.waitList();
    check('Bert waits for another bot: no dot', (await dots()) === 'Cleo Anna', await dots());
    const bert = async () => {
        const row = p.locator('#chat-list li[data-chat="bert"]:not(.fav-tile)');
        const heading = await row.evaluate((x) => { while (x && !x.classList.contains('section')) x = x.previousElementSibling; return x?.textContent ?? 'one section'; });
        return `${heading} / ${await row.evaluate((x) => x.classList.contains('unread'))} / ${await row.locator('.dot').count()} / ${await p.textContent('#tab-bots-badge')}`;
    };
    check('… its row is not unread either, nor counted', (await bert()) === 'All / false / 0 / 2', await bert());
    check('… and behind the finished ones', (await order()) === 'Cleo Anna Bert', await order());
    await h.push({ type: 'jobs', machine: 'desk', jobs: [] });
    await h.waitList();
    check('… the job done: dot and place are back', (await dots()) === 'Bert Cleo Anna', await dots());
    check('… and the row is unread again', (await bert()) === 'one section / true / 1 / 3', await bert());
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
