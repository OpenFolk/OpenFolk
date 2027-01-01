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
    check('the other card still asks', (await p.locator('.approval[data-approval=ap2] .option').count()) > 0);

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

    // #140: a note goes along with "Allow" too, and the card says when the bot reads it
    const noted = p.locator('.approval[data-approval=ap4]');
    check('nothing typed: no word about the note', !(await noted.locator('.approval-late').isVisible()));
    await noted.locator('input.free').fill('also in English');
    check('something typed: the card says the bot reads it after the step', /reads your note right after/.test(await noted.locator('.approval-late').textContent()) && await noted.locator('.approval-late').isVisible());
    await noted.locator('.option', { hasText: 'Just this once' }).click();
    await h.wait(100);
    const withNote = h.sent.findLast((f) => f.type === 'approval_reply');
    check('"Allow" sends the note', withNote?.id === 'ap4' && withNote.allow === true && withNote.message === 'also in English', withNote);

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

    // #62: a bot proposing new working instructions: the text, "Apply" and "Not now", no field and no "always"
    await h.push({ type: 'approval', machine: 'desk', approval: { id: 'ap6', chatId: 'dev', botId: 'dev', kind: 'tool', tool: 'openfolk_profile_proposal', summary: 'Dev proposes new working instructions', detail: 'Report every evening.', ts: new Date().toISOString() } });
    await h.wait(200);
    const prop = p.locator('.approval[data-approval=ap6]');
    check('proposal: the text, "Apply" and "Not now" only', (await prop.locator('pre').textContent()) === 'Report every evening.'
        && (await prop.locator('.option strong').allTextContents()).join('|') === 'Apply|Not now' && (await prop.locator('input').count()) === 0);
    await prop.locator('button', { hasText: 'Apply' }).click();
    await h.wait(100);
    const applied = h.sent.findLast((f) => f.type === 'approval_reply');
    check('… "Apply" allows it', applied?.id === 'ap6' && applied.allow === true && !applied.always, applied);

    // A question past the time limit stays answerable (2026-12-14): the note, options and "Answer" still there
    const q = { id: 'ap7', chatId: 'dev', botId: 'dev', kind: 'question', tool: 'AskUserQuestion', summary: 'Question', detail: '', ts: new Date().toISOString(),
        questions: [{ question: 'Which colour?', header: 'Colour', multiSelect: false, options: [{ label: 'Blue', description: '' }, { label: 'Red', description: '' }] }] };
    await h.push({ type: 'approval', machine: 'desk', approval: q });
    await h.wait(100);
    await h.push({ type: 'approval', machine: 'desk', approval: { ...q, late: true } });
    await h.wait(200);
    const lateCard = p.locator('.approval[data-approval=ap7]');
    check('late question: one card, with the note', (await lateCard.count()) === 1 && /new message/.test((await lateCard.locator('.approval-late').textContent()) ?? ''));
    await lateCard.locator('.option', { hasText: 'Red' }).click();
    await h.wait(100);
    const lateReply = h.sent.findLast((f) => f.type === 'approval_reply');
    check('… still answerable', lateReply?.id === 'ap7' && lateReply.allow === true && lateReply.answers?.['Which colour?'] === 'Red', lateReply);

    // A redraw (another card, the list of bots) keeps what was picked and typed on an open question (2026-12-15)
    await h.push({ type: 'approval', machine: 'desk', approval: { ...q, id: 'ap8', questions: [q.questions[0], { question: 'Which size?', header: 'Size', multiSelect: false, options: [{ label: 'S', description: '' }, { label: 'L', description: '' }] }] } });
    await h.wait(100);
    const two = p.locator('.approval[data-approval=ap8]');
    await two.locator('.option', { hasText: 'Blue' }).click();
    await two.locator('input[data-question="Which size?"]').fill('XL');
    await h.push({ type: 'approval', machine: 'desk', approval: { ...q, id: 'ap9' } });
    await h.wait(200);
    check('redraw: the pick and the typed answer stay', (await two.locator('.option.selected strong').allTextContents()).join('|') === 'Blue'
        && (await two.locator('input[data-question="Which size?"]').inputValue()) === 'XL');
    await two.locator('button', { hasText: 'Answer' }).click();
    await h.wait(100);
    const both = h.sent.findLast((f) => f.type === 'approval_reply');
    check('… and go out with the answer', both?.id === 'ap8' && both.answers?.['Which colour?'] === 'Blue' && both.answers?.['Which size?'] === 'XL', both);
    // the machine still lists it open a while later: the answer was lost on the way and goes again
    const count = () => h.sent.filter((f) => f.type === 'approval_reply' && f.id === 'ap8').length;
    await h.wait(3200);
    await h.push({ type: 'approval', machine: 'desk', approval: { ...q, id: 'ap10' } });
    await h.wait(200);
    check('a lost answer goes again on the next redraw', count() === 2 && (await two.count()) === 1, count());
    check('no errors', h.errors.length === 0, h.errors);
}
