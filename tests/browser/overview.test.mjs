// Overview: unread answers with an orange dot, tabs, loading bar when opening,
// no "no machine awake" as long as the machine list is missing.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const old = (id) => [{ id: 'old-' + id, role: 'assistant', botId: id, text: 'Old answer', ts: '2026-10-07T10:00:00Z' }];
    const h = await start({
        bots: [bot('anna', 'Anna'), bot('bert', 'Bert')],
        history: { anna: old('anna'), bert: old('bert') },
        onSend: async (f) => { if (f.type === 'machine_shutdown') return; },
    });
    const p = h.page;
    const unread = () => p.evaluate(() => [...document.querySelectorAll('#chat-list li.unread')].map((l) => l.querySelector('.name').firstChild.textContent + (l.querySelector('.dot.new') ? '•' : '')));
    check('old answers count as seen', (await unread()).length === 0);
    await h.push({ type: 'done', chatId: 'bert', botId: 'bert', entry: { id: 'n1', role: 'assistant', botId: 'bert', text: 'New answer', ts: new Date().toISOString() }, durationMs: 1 });
    await h.wait(150);
    check('new answer: dot at Bert', (await unread()).join() === 'Bert•', await unread());
    await h.openChat('Bert');
    await h.push({ type: 'done', chatId: 'bert', botId: 'bert', entry: { id: 'n2', role: 'assistant', botId: 'bert', text: 'Another one', ts: new Date().toISOString() }, durationMs: 1 });
    await h.wait(100);
    await p.click('[data-el=btn-back]');
    await h.wait(200);
    check('opened and back: no dot any more', (await unread()).length === 0, await unread());

    // tabs: the machines on a page of their own, the list again with "Bots"
    await h.push({ type: 'machine_status', configured: true, hosts: { desk: { active: true }, workstation: { active: false } } });
    await h.wait(150);
    const rows = () => p.evaluate(() => [...document.querySelectorAll('.machine-row')].filter((z) => z.offsetParent).length);
    check('machines hidden in the list', (await rows()) === 0, await rows());
    await p.click('[data-tab=machines]');
    await h.wait(100);
    check('tab "Status": all machines, tab marked', (await rows()) === 2 && (await p.getAttribute('[data-tab=machines]', 'aria-current')) === 'page', await rows());
    // tabs at the top like the settings (2026-12-04): one per block shown, a tap scrolls to it and marks it
    const tabs = () => p.evaluate(() => { const n = document.getElementById('status-tabs'); return n.hidden ? null : [...n.children].map((b) => b.textContent + (b.classList.contains('on') ? '*' : '')); });
    const shown = await tabs();
    check('status: tabs for the blocks, the first marked while unscrolled', shown?.join('|') === 'Alerts*|Machines|Quota|Open changes', shown);
    await p.locator('#status-tabs .conv-tab', { hasText: 'Quota' }).click();
    await h.wait(150);
    check('… a tap on "Quota" marks it', (await tabs())?.includes('Quota*'), await tabs());
    await p.click('[data-tab=bots]');
    await h.wait(100);
    check('… gone with the page', (await tabs()) === null);
    await p.click('[data-tab=machines]');
    await h.wait(100);
    await p.click('[data-tab=bots]');
    await h.wait(100);
    check('tab "Bots": page closed, list marked', (await rows()) === 0 && (await p.getAttribute('[data-tab=bots]', 'aria-current')) === 'page');
}
