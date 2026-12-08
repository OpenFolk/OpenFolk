// A new chat opens at once under an id the app chooses; the machine makes it under that id. An older backend that
// makes its own id: the chat opened here gives way to the machine's one when "created" comes.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const tabsOf = (p) => p.evaluate(() => [...document.querySelectorAll('.pane:not([hidden]) .conv-tab')].map((x) => (x.classList.contains('on') ? '*' : '') + x.textContent).join('|'));
    const answer = (ownId) => async (f, push, z) => {
        if (f.type !== 'conversation_new') return;
        await new Promise((r) => setTimeout(r, 300));
        const id = ownId ? 'bb22' : f.id;
        z.bots[0].conversations.push({ id, title: '', createdAt: '' });
        await push({ type: 'bots', machine: 'desk', bots: z.bots, groups: [], states: {}, activity: {}, activeChats: {}, approvals: [] });
        await new Promise((r) => setTimeout(r, 300));
        await push({ type: 'conversation_created', chatId: `skool~${id}` });
    };
    const bots = () => [bot('skool', 'Skool Sven', { conversations: [{ id: 'aa11', title: 'Old', createdAt: '' }] })];

    let h = await start({ bots: bots(), onSend: answer(false) });
    let p = h.page;
    await h.openChat('Skool');
    await h.wait(300);
    await p.click('.pane:not([hidden]) .conv-tab.conv-new');
    await h.wait(30);
    check('the new chat open at once, before the machine answers', (await tabsOf(p)) === 'Main chat|Old|*New chat|+', await tabsOf(p));
    const sent = h.sent.find((f) => f.type === 'conversation_new');
    check('the app names the id', /^[0-9a-f]{8}$/.test(sent?.id || ''), sent);
    check('no loading bar', await p.evaluate(() => !document.querySelector('.pane:not([hidden]) .loading-bar:not([hidden]), .pane:not([hidden]).loading')));
    const seen = new Set();
    for (let i = 0; i < 10; i++) { await h.wait(100); seen.add(await tabsOf(p)); }
    check('stays the one open chat while the machine makes it', [...seen].join(' / ') === 'Main chat|Old|*New chat|+', [...seen]);
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();

    h = await start({ bots: bots(), onSend: answer(true) });
    p = h.page;
    await h.openChat('Skool');
    await h.wait(300);
    await p.click('.pane:not([hidden]) .conv-tab.conv-new');
    await h.wait(1200);
    check('older backend: in the end only its chat, open', (await tabsOf(p)) === 'Main chat|Old|*New chat|+', await tabsOf(p));
    check('older backend: the pane shows its id', await p.evaluate(() => location.search.includes('bb22')));
    check('older backend: no errors', h.errors.length === 0, h.errors);
    await h.close();
}
