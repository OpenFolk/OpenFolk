// A routine waiting for approval as a card in its bot's chat (local/src/routine-cards.ts), on a phone: the schedule in words,
// the whole text, "Allow" and "Deny" only, reachable with a tap; the same on the routine's page. In "Tasks" too.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const long = `Check the versions.\n${'Look at every service and compare it with the list. '.repeat(40)}\nThe last line.`;
    const waiting = { id: 'r1', botId: 'dev', name: 'Versions', cron: '15 6 * * 1', prompt: long, check: 'node check.mjs', enabled: true, pending: 'new', updatedAt: new Date().toISOString() };
    let routines = [waiting];
    const h = await start({
        bots: [bot('dev', 'Dev', { machine: 'desk' })],
        context: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
        onSend: async (f, push) => { if (f.type === 'routines') await push({ type: 'routines', machine: 'desk', routines }); },
    });
    const p = h.page;
    await h.push({ type: 'routines', machine: 'desk', routines });
    const id = 'routine:r1:abc';
    const approval = { id, chatId: 'dev', botId: 'dev', kind: 'tool', tool: 'openfolk_routine_approval', routineId: 'r1', machine: 'desk', summary: 'Approve routine "Versions"', detail: `New from the routines.md.\nSchedule: 15 6 * * 1\n\nCheck:\nnode check.mjs\n\nInstruction:\n${long}`, ts: new Date().toISOString() };
    await h.push({ type: 'approval', machine: 'desk', approval });
    await h.openChat('Dev');
    await h.wait(300);
    const card = p.locator(`.approval[data-approval="${id}"]`);
    check('the card is in the chat, with the schedule in words', await card.isVisible() && (await card.textContent()).includes('6:15'), await card.textContent());
    check('the whole text, down to the last line', (await card.locator('pre').textContent()).includes('node check.mjs') && (await card.locator('pre').textContent()).endsWith('The last line.'));
    check('"Deny" and "Allow" only, no field', (await card.locator('.actions button').allTextContents()).join('|') === 'Deny|Allow' && (await card.locator('input').count()) === 0);
    const boxes = await card.locator('.actions button').evaluateAll((l) => l.map((b) => { const r = b.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; }));
    check('… both on the screen of a phone', boxes.every((b) => b.l >= 0 && b.r <= 390 && b.t >= 0 && b.b <= 844), boxes);
    check('no turn waits for it: nothing to stop', !(await p.locator('button:visible', { hasText: 'Stop' }).count()));
    await card.locator('.actions .primary').tap();
    await h.wait(100);
    const reply = h.sent.findLast((f) => f.type === 'approval_reply');
    check('a tap on "Allow" goes out for this card', reply?.id === id && reply.allow === true, reply);
    await h.push({ type: 'approval_done', machine: 'desk', id, chatId: 'dev', result: 'Approve routine "Versions": approved' });
    await h.wait(200);
    check('answered: the card is gone', (await card.count()) === 0);

    // on the routine's page
    await p.evaluate(() => openInfo('dev'));
    await h.wait(300);
    await p.locator('#info-routines li.routine', { hasText: 'Versions' }).locator('button').first().tap();
    await h.wait(300);
    const approve = p.locator('button[data-action=approve]');
    const box = await approve.boundingBox();
    check('the page of the routine: "Approve" is on the screen', !!box && box.y >= 0 && box.y + box.height <= 844 && box.x + box.width <= 390, box);
    await approve.tap();
    await h.wait(100);
    check('… a tap sends it', h.sent.findLast((f) => f.type === 'routine_approve')?.id === 'r1');
    routines = [{ ...waiting, pending: undefined }];
    await h.push({ type: 'routines', machine: 'desk', routines });
    await h.wait(200);
    check('… approved: "Approve" is gone', (await approve.count()) === 0 || !(await approve.isVisible()));
}
