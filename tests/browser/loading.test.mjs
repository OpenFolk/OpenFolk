// Loading bar until the history is there; sleep hint only after the machine list; reconnecting after 1012.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const history = [{ id: 'a', role: 'user', from: 'me', text: 'Hello', ts: '2026-10-08T05:00:00Z', readAt: '2026-10-08T05:00:00Z' }];
    // history only after 1.2 s (the preview, limit 1, right away)
    const h = await start({
        bots: [bot('pdf', 'PDF-Reader'), bot('max', 'Max')],
        ownHistory: true,
        onSend: async (f, push) => {
            if (f.type !== 'history') return;
            if (f.limit === 1) await push({ type: 'history', chatId: f.chatId, entries: history.slice(-1), live: [] });
            else setTimeout(() => push({ type: 'history', chatId: f.chatId, entries: history, live: [] }), 1200);
        },
    });
    const p = h.page;
    const bar = () => p.evaluate(() => !document.querySelector('[data-el=loading-bar]').hidden);
    await p.locator('#chat-list li').first().click();
    await h.wait(300);
    check('loading bar visible when opening', await bar());
    await h.wait(1300);
    check('gone as soon as the history is there', !(await bar()) && (await p.locator('[data-el=messages] .bubble').count()) === 1);

    // to another chat and back (#127): shown from memory, refreshed without the bar
    const asked = () => h.sent.filter((f) => f.type === 'history' && f.limit !== 1 && f.chatId === first).length;
    const first = await p.evaluate(() => activePane().chatId);
    await p.evaluate((id) => openChat(allChats().find((c) => c !== id)), first);
    await h.wait(100);
    check('another chat, opened for the first time: the bar', await bar());
    const askedBefore = asked();
    await p.evaluate((id) => openChat(id), first);
    await h.wait(100);
    check('back: the messages at once, no bar, still refreshed', !(await bar()) && (await p.locator('[data-el=messages] .bubble').count()) === 1 && asked() === askedBefore + 1, { asked: asked(), askedBefore });
    await h.wait(1300);

    // the relay restarts (1012): reconnect right away, briefly "Relay is restarting …"
    const before = h.sent.filter((f) => f.type === 'auth').length;
    await p.evaluate(() => window.__ws.onclose({ code: 1012 }));
    check('status "Relay is restarting …"', (await p.locator('#agent-status span').textContent()).includes('Relay is restarting'));
    await h.wait(1500);
    check('after 1012 signed in again within 1.5 s', h.sent.filter((f) => f.type === 'auth').length === before + 1);

    // sleep hint: does not flash up while the machine list is missing; comes with an empty list
    const s = await start({ agentsLater: true, path: '?chat=pdf' });
    await s.wait(300);
    const hint = () => s.page.evaluate(() => document.querySelector('[data-el=sleep]').hidden ? '' : document.querySelector('[data-el=sleep-text]').textContent);
    check('no sleep hint before the machine list', (await hint()) === '', await hint());
    await s.push({ type: 'agents', online: [] });
    await s.wait(150);
    check('with an empty list: "no machine is awake"', (await hint()).includes('no machine is awake'), await hint());
}
