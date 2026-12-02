// A new chat: the waiting tab, then the new chat as soon as the bot list carries it, without both tabs side by side
// while the machine shares it with the other machines before it answers "created".
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('skool', 'Skool Sven', { conversations: [{ id: 'aa11', title: 'Old', createdAt: '' }] })],
        onSend: async (f, push, z) => {
            if (f.type !== 'conversation_new') return;
            await new Promise((r) => setTimeout(r, 200));
            z.bots[0].conversations.push({ id: 'bb22', title: '', createdAt: '' });
            await push({ type: 'bots', machine: 'desk', bots: z.bots, groups: [], states: {}, activity: {}, activeChats: {}, approvals: [] });
            await new Promise((r) => setTimeout(r, 600));
            await push({ type: 'conversation_created', chatId: 'skool~bb22' });
        },
    });
    const p = h.page;
    await h.openChat('Skool');
    await h.wait(300);
    const tabs = () => p.evaluate(() => [...document.querySelectorAll('.pane:not([hidden]) .conv-tab')].map((x) => (x.classList.contains('on') ? '*' : '') + x.textContent).join('|'));
    await p.click('.pane:not([hidden]) .conv-tab.conv-new');
    await h.wait(100);
    check('the waiting tab at once', (await tabs()) === 'Main chat|Old|*New chat …|+', await tabs());
    const seen = new Set();
    for (let i = 0; i < 12; i++) { await h.wait(100); seen.add(await tabs()); }
    check('then only the new chat, open, never both', [...seen].join(' / ') === 'Main chat|Old|*New chat|+', [...seen]);
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
