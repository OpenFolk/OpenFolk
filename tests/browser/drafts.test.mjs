// What is typed and not sent stays with its chat as a draft: switching chats empties the field for the other chat,
// coming back brings the text again, the list shows "Draft: …" for the chat not open, sending clears it, a reload keeps it.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('anna', 'Anna', { conversations: [{ id: 'aa11', title: 'Side', createdAt: '' }] }), bot('bert', 'Bert')] });
    const p = h.page;
    const field = () => p.inputValue('.pane:not([hidden]) [data-el=text]');
    const row = (id) => p.evaluate((id) => document.querySelector(`#chat-list li[data-chat="${id}"] .last`)?.textContent ?? '', id);
    await p.evaluate(() => openChat('anna'));
    await h.wait(200);
    await p.fill('.pane:not([hidden]) [data-el=text]', 'Half a thought');
    await p.evaluate(() => openChat('bert'));
    await h.wait(200);
    check('another chat: the field is empty', (await field()) === '', await field());
    check('the list shows the draft of the chat left', (await row('anna')) === 'Draft: Half a thought', await row('anna'));
    await p.evaluate(() => openChat('anna~aa11'));
    await h.wait(200);
    check('a conversation of the same bot: empty as well', (await field()) === '');
    await p.evaluate(() => openChat('anna'));
    await h.wait(200);
    check('back: the draft is in the field again', (await field()) === 'Half a thought', await field());
    await p.click('.pane:not([hidden]) [data-el=btn-send]');
    await h.wait(200);
    await p.evaluate(() => openChat('bert'));
    await h.wait(200);
    check('sent: no draft any more', !(await row('anna')).startsWith('Draft') && h.sent.some((f) => f.type === 'send' && f.text === 'Half a thought'), await row('anna'));
    await p.fill('.pane:not([hidden]) [data-el=text]', 'For later');
    await p.evaluate(() => openChat('anna'));
    await h.wait(200);
    await p.reload();
    await h.wait(800);
    await p.evaluate(() => openChat('bert'));
    await h.wait(300);
    check('after a reload the draft is still there', (await field()) === 'For later', await field());
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();

    // ---- a draft begun moves its chat up like a new message, marked as a draft also while it is open
    const h2 = await start({
        bots: [bot('anna', 'Anna'), bot('bert', 'Bert'), bot('cleo', 'Cleo')],
        history: {
            anna: [{ id: 'a1', role: 'assistant', botId: 'anna', text: 'Newest', ts: '2026-12-01T10:00:00Z' }],
            bert: [{ id: 'b1', role: 'assistant', botId: 'bert', text: 'Middle', ts: '2026-12-01T09:00:00Z' }],
            cleo: [{ id: 'c1', role: 'assistant', botId: 'cleo', text: 'Oldest', ts: '2026-12-01T08:00:00Z' }],
        },
    });
    const q = h2.page;
    const order = () => q.$$eval('#chat-list li[data-chat]:not(.fav-tile)', (l) => [...new Set(l.map((x) => x.dataset.chat))].join());
    const line = (id) => q.evaluate((id) => document.querySelector(`#chat-list li[data-chat="${id}"] .last`)?.textContent ?? '', id);
    for (const id of ['anna', 'bert', 'cleo']) { await q.evaluate((id) => openChat(id), id); await h2.wait(150); }
    check('at first by newest message', (await order()) === 'anna,bert,cleo', await order());
    await q.locator('.pane:not([hidden]) [data-el=text]').pressSequentially('Idea');
    await h2.wait(100);
    check('typing begun: the chat moves to the top at once', (await order()) === 'cleo,anna,bert', await order());
    await h2.wait(500);
    check('the open chat is marked as a draft with what is typed', (await line('cleo')) === 'Draft: Idea', await line('cleo'));
    await q.fill('.pane:not([hidden]) [data-el=text]', '');
    await q.locator('.pane:not([hidden]) [data-el=text]').dispatchEvent('input');
    await h2.wait(100);
    check('emptied: no draft, back to its place', (await order()) === 'anna,bert,cleo' && !(await line('cleo')).startsWith('Draft'), [await order(), await line('cleo')]);
    await q.locator('.pane:not([hidden]) [data-el=text]').pressSequentially('Later');
    await q.evaluate(() => openChat('bert'));
    await h2.wait(200);
    await q.reload();
    await h2.wait(800);
    check('after a reload the chat with the draft stays on top', (await order()) === 'cleo,anna,bert', await order());
    check('no errors (2)', h2.errors.length === 0, h2.errors);
}
