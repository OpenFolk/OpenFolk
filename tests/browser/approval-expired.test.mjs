// An approval card nobody answered in time stays in the chat, without its buttons and with the backend's word that
// nothing happened; a card closed otherwise goes and leaves the event line.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('dev', 'Dev', { machine: 'desk' })] });
    const p = h.page;
    const card = (id) => ({ type: 'approval', machine: 'desk', approval: { id, chatId: 'dev', botId: 'dev', kind: 'tool', tool: 'Bash', summary: `Run ${id}`, detail: '', ts: new Date().toISOString() } });

    await h.openChat('Dev');
    await h.push(card('ap1'));
    await h.push(card('ap2'));
    await h.wait(200);
    await h.push({ type: 'approval_done', id: 'ap1', chatId: 'dev', result: 'expired after 30 minutes without an answer, nothing happened', expired: true });
    await h.wait(200);
    const expired = p.locator('.approval[data-approval=ap1]');
    check('the expired card stays, marked', (await expired.count()) === 1 && await expired.evaluate((k) => k.classList.contains('expired')));
    check('… without buttons or fields, with the note', (await expired.locator('button, input').count()) === 0
        && (await expired.locator('.approval-expired').textContent()).includes('nothing happened'));
    check('the other card still asks', (await p.locator('.approval[data-approval=ap2] .actions button').count()) > 0);

    await h.push(card('ap3'));
    await h.wait(200);
    check('a new card: the expired one is still there', (await expired.count()) === 1 && (await p.locator('.approval[data-approval=ap3]').count()) === 1);

    await h.push({ type: 'approval_done', id: 'ap2', chatId: 'dev', result: 'not answered, you wrote a new message; nothing happened' });
    await h.wait(200);
    check('closed otherwise: the card goes, the event line says why', (await p.locator('.approval[data-approval=ap2]').count()) === 0
        && (await p.locator('[data-el=messages]').textContent()).includes('you wrote a new message'));

    // #58: a warning line for the kind of risk; none without one
    await h.push({ type: 'approval', machine: 'desk', approval: { id: 'ap4', chatId: 'dev', botId: 'dev', kind: 'tool', tool: 'Bash', summary: 'Push', detail: 'git push', ts: new Date().toISOString(), risk: 'leaves' } });
    await h.wait(200);
    check('a risk: one warning line on the card', (await p.locator('.approval[data-approval=ap4] .approval-risk.leaves').textContent()) === 'Leaves this computer');
    check('no risk: no warning line', (await p.locator('.approval[data-approval=ap3] .approval-risk').count()) === 0);

    // An expired card of a foreign MCP tool keeps "next time allow always", for the tool or its server
    await h.push({ type: 'approval', machine: 'desk', approval: { id: 'ap5', chatId: 'dev', botId: 'dev', kind: 'tool', tool: 'mcp__zernio__post', summary: 'Post', detail: '', ts: new Date().toISOString(), rememberable: true, risk: 'leaves' } });
    await h.wait(200);
    await h.push({ type: 'approval_done', id: 'ap5', chatId: 'dev', result: 'expired after 30 minutes without an answer, nothing happened', expired: true });
    await h.wait(200);
    const mcp = p.locator('.approval[data-approval=ap5]');
    check('expired MCP card: the two buttons for next time', (await mcp.locator('.actions button').allTextContents()).join('|') === 'Next time allow always|Next time allow all of zernio');
    check('the plain expired card has none', (await expired.locator('button').count()) === 0);
    await mcp.locator('.actions button', { hasText: 'all of zernio' }).click();
    await h.wait(100);
    const reply = h.sent.findLast((f) => f.type === 'approval_reply');
    check('… the answer asks to remember the server', reply?.id === 'ap5' && reply.allow === true && reply.remember === true && reply.server === true, reply);
    await h.push({ type: 'approval_done', id: 'ap5', chatId: 'dev', result: 'expired; from now on every tool of zernio allowed for this bot without asking', expired: true });
    await h.wait(200);
    check('… the backend\'s word replaces the line, no buttons left', (await mcp.locator('button').count()) === 0
        && (await mcp.locator('.approval-expired').allTextContents()).join('|').startsWith('expired; from now on'));

    // #62: a bot proposing new working instructions: the text, "Not now" and "Apply", no field and no "always"
    await h.push({ type: 'approval', machine: 'desk', approval: { id: 'ap6', chatId: 'dev', botId: 'dev', kind: 'tool', tool: 'openfolk_profile_proposal', summary: 'Dev proposes new working instructions', detail: 'Report every evening.', ts: new Date().toISOString() } });
    await h.wait(200);
    const prop = p.locator('.approval[data-approval=ap6]');
    check('proposal: the text, "Not now" and "Apply" only', (await prop.locator('pre').textContent()) === 'Report every evening.'
        && (await prop.locator('.actions button').allTextContents()).join('|') === 'Not now|Apply' && (await prop.locator('input').count()) === 0);
    await prop.locator('button', { hasText: 'Apply' }).click();
    await h.wait(100);
    const applied = h.sent.findLast((f) => f.type === 'approval_reply');
    check('… "Apply" allows it', applied?.id === 'ap6' && applied.allow === true && !applied.always, applied);
    check('no errors', h.errors.length === 0, h.errors);
}
