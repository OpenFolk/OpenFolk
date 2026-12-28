// An answer to a bot's question over a connection that is dead without the app noticing (reported by the user, 2026-12-26):
// the card says "Sending …", the app connects anew by itself, and what the machine then lists decides: still open, the
// answer goes again; gone, it had arrived. Never closed: the card says so, with "Send again".
import { bot } from './harness.mjs';

const question = { id: 'q1', chatId: 'dev', botId: 'dev', kind: 'question', tool: 'AskUserQuestion', summary: 'Question', detail: '', ts: new Date().toISOString(),
    questions: ['Which colour?', 'Which size?'].map((q) => ({ question: q, header: '', multiSelect: false, options: [{ label: `${q} A`, description: '' }, { label: `${q} B`, description: '' }] })) };

export default async function ({ start, check }) {
    const bots = [bot('dev', 'Dev', { machine: 'desk' })];
    const open = async (listed) => {
        let dead = false;
        const h = await start({
            bots, botsLater: true,
            async onSend(f, push) {
                if (f.type === 'auth') await push({ type: 'bots', machine: 'desk', bots, groups: [], categories: [], states: {}, activity: {}, activeChats: {}, approvals: listed() ? [question] : [] });
                if (f.type === 'ping' && !dead) await push({ type: 'pong', machine: 'desk' });
            },
        });
        await h.openChat('Dev');
        await h.push({ type: 'approval', machine: 'desk', approval: question });
        await h.wait(100);
        dead = true;
        const card = h.page.locator('.approval[data-approval=q1]');
        return { h, card, line: () => card.locator('.approval-sending').textContent({ timeout: 2000 }).catch(() => ''),
            replies: () => h.sent.filter((f) => f.type === 'approval_reply'), auths: () => h.sent.filter((f) => f.type === 'auth').length };
    };
    const answer = async (x) => {
        await x.card.locator('.option', { hasText: 'colour? B' }).click();
        await x.card.locator('.option', { hasText: 'size? A' }).click();
        await x.card.locator('button.primary').click();
        await x.h.wait(100);
    };

    // still listed after the reconnect: the answer was lost and goes again; the three run side by side, they mostly wait
    const lost = async () => {
        const x = await open(() => true);
        await answer(x);
        check('answered: "Sending …" on the card', (await x.line()) === 'Sending …' && x.replies().length === 1, await x.line());
        await x.h.wait(10_500);
        check('a dead connection: made anew by itself, the answer goes again, once', x.auths() === 2 && x.replies().length === 2, { auths: x.auths(), replies: x.replies().length });
        check('… the same answer, the card with its picks still there', JSON.stringify(x.replies()[0]) === JSON.stringify(x.replies()[1]) && (await x.card.locator('.option.selected').count()) === 2);
        await x.h.wait(16_000);
        check('never closed: the card says so', (await x.line()).startsWith('Not delivered.'), await x.line());
        await x.h.page.screenshot({ path: '.shots/answer-lost.png' });
        const before = x.auths();
        await x.card.locator('.approval-sending button').click();
        await x.h.wait(400);
        check('"Send again": a new connection, the answer again, "Sending …"', x.auths() === before + 1 && (await x.line()) === 'Sending …' && x.replies().length >= 3, { auths: x.auths(), line: await x.line() });
        await x.h.push({ type: 'approval_done', machine: 'desk', id: 'q1', chatId: 'dev', result: 'B · A' });
        await x.h.wait(200);
        check('the machine closes it: the card goes', (await x.card.count()) === 0);
        check('no errors', x.h.errors.length === 0, x.h.errors);
    };
    // no longer listed: it had arrived, only the word of it was lost
    const arrived = async () => {
        let listed = true;
        const x = await open(() => listed);
        await answer(x);
        listed = false;
        await x.h.wait(10_500);
        check('arrived, only the confirmation lost: the card goes, nothing is sent twice', (await x.card.count()) === 0 && x.replies().length === 1, x.replies().length);
    };
    // the machine briefly gone (a relay restarting): the card comes back answered, not empty
    const away = async () => {
        const x = await open(() => true);
        await x.card.locator('.option', { hasText: 'colour? B' }).click();
        await x.h.page.evaluate(() => { window.__ws.readyState = 3; });
        await x.card.locator('button.primary').click();
        await x.h.wait(100);
        check('no connection: nothing went out', x.replies().length === 0);
        await x.h.push({ type: 'agents', online: [] });
        await x.h.page.evaluate(() => { window.__ws.readyState = 1; });
        await x.h.push({ type: 'agents', online: ['desk'] });
        await x.h.push({ type: 'bots', machine: 'desk', bots, groups: [], categories: [], states: {}, activity: {}, activeChats: {}, approvals: [question] });
        await x.h.wait(300);
        check('back at once: the answer goes out, the card keeps its pick', x.replies().length === 1 && (await x.card.locator('.option.selected').count()) === 1 && (await x.line()) === 'Sending …', { replies: x.replies().length, line: await x.line() });
    };
    await Promise.all([lost(), arrived(), away()]);
}
