// A bot's checklist: open and last in the running answer, folded in the finished one, without the rows of its calls.
import { bot } from './harness.mjs';

const items = (a, b) => [
    { id: '1', text: 'Read the code', status: a },
    { id: '2', text: 'Write <b>tests</b>', status: b, active: 'Writing tests' },
];

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('pdf', 'PDF-Reader')], history: { pdf: [{ id: 'u1', role: 'user', from: 'me', text: 'Go', ts: '2026-12-26T08:00:00Z' }] } });
    const p = h.page;
    await h.openChat('PDF');
    await h.wait(200);
    const live = p.locator('.pane:not([hidden]) .answer.live');
    const list = live.locator('.checklist');

    await h.push({ type: 'state', botId: 'pdf', chatId: 'pdf', state: 'thinking' });
    await h.push({ type: 'tool', chatId: 'pdf', botId: 'pdf', tool: { id: 't1', name: 'TaskCreate', summary: 'Read the code' } });
    await h.push({ type: 'tool_result', chatId: 'pdf', botId: 'pdf', id: 't1', ok: true, result: '', durationMs: 1 });
    await h.push({ type: 'checklist', chatId: 'pdf', botId: 'pdf', items: items('completed', 'in_progress') });
    await h.push({ type: 'tool', chatId: 'pdf', botId: 'pdf', tool: { id: 't2', name: 'Read', summary: 'a.ts' } });
    await h.push({ type: 'delta', chatId: 'pdf', botId: 'pdf', text: 'Working on it' });
    await h.wait(300);
    check('the list is open with its steps', await list.evaluate((d) => /** @type {any} */ (d).open) && (await list.locator('li').count()) === 2);
    check('the head counts', (await list.locator('.count').textContent()) === '1 of 2', await list.locator('.count').textContent());
    check('a step is text, not HTML', (await list.locator('li').nth(1).locator('.step').textContent()) === 'Write <b>tests</b>');
    check('its own calls have no visible row, others do', !(await live.locator('.checklist-tool').isVisible()) && (await live.locator('.tool:visible').count()) === 1);
    const below = await live.evaluate((w) => w.querySelector('.checklist').getBoundingClientRect().top >= w.querySelector('.bubble').getBoundingClientRect().bottom);
    check('it stands below the text that came later', below);

    await list.locator('summary').click();
    await h.push({ type: 'checklist', chatId: 'pdf', botId: 'pdf', items: items('completed', 'completed') });
    await h.wait(150);
    check('folded by the user it stays folded', !(await list.evaluate((d) => /** @type {any} */ (d).open)) && (await list.locator('.count').textContent()) === '2 of 2');

    if (process.env.CHECKLIST_SHOT) {
        await list.locator('summary').click();
        await h.push({ type: 'checklist', chatId: 'pdf', botId: 'pdf', items: [...items('completed', 'in_progress'), { id: '3', text: 'Update the docs', status: 'pending' }] });
        await h.wait(150);
        await p.screenshot({ path: process.env.CHECKLIST_SHOT });
    }

    await h.push({ type: 'done', chatId: 'pdf', botId: 'pdf', durationMs: 10, entry: { id: 'a1', role: 'assistant', botId: 'pdf', text: 'Finished.', ts: '2026-12-26T08:01:00Z', checklist: items('completed', 'completed'),
        tools: [{ id: 't1', name: 'TaskCreate', summary: 'Read the code', ok: true }, { id: 't2', name: 'Read', summary: 'a.ts', ok: true }] } });
    await h.wait(300);
    const done = p.locator('.pane:not([hidden]) .answer:not(.live)');
    check('the finished answer keeps the list, folded', (await done.locator('.checklist').count()) === 1 && !(await done.locator('.checklist').evaluate((d) => /** @type {any} */ (d).open)));
    check('its tools are only the others', (await done.locator('.tool').count()) === 1 && (await done.locator('.tool b').first().textContent()) === 'Read');
}
