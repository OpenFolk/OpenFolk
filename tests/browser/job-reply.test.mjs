// The result of a job in the chat that gave it: headed "Reply from {bot} › {conversation}" instead of "Job from",
// quoting the job, and a tap on either opens the answering chat at the job. A real job keeps "Job from".
import { bot } from './harness.mjs';

const ts = '2026-11-28T10:00:00.000Z';

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('lena', 'Lena'), bot('tom', 'Tom', { conversations: [{ id: 'aa11', title: 'Developer', createdAt: '' }] })],
        history: {
            lena: [
                { id: 'r1', role: 'user', text: 'Index added.', ts, from: 'tom', fromChat: 'tom~aa11', replyTo: { id: 'j1', from: 'lena', text: 'Add the index' } },
                { id: 'r2', role: 'user', text: 'Nothing to do.', ts, from: 'tom', fromChat: 'tom', replyTo: { id: 'j2', from: 'lena', text: 'Check the logs' } },
                { id: 'r3', role: 'user', text: 'Please review', ts, from: 'tom' },
                { id: 'r4', role: 'user', text: 'Done.\n\n- **Repo:** `cla-signatures`\n- **Secret:** missing', ts, from: 'tom', fromChat: 'tom', replyTo: { id: 'j3', from: 'lena', text: 'Prepare the CLA check for the release, the workflow, the repo for the signatures and the token that it needs, one long line without a break at all' } },
            ],
            'tom~aa11': [{ id: 'j1', role: 'user', text: 'Add the index', ts, from: 'lena' }],
        },
    });
    const p = h.page;
    await h.openChat('Lena');
    const heads = await p.$$eval('.pane:not([hidden]) .bubble.job .sender', (n) => n.map((x) => x.textContent));
    check('a reply names bot and conversation, the main chat as such, a job stays a job',
        heads[0] === 'Reply from Tom › Developer' && heads[1] === 'Reply from Tom › main chat' && heads[2] === 'Job from Tom', heads);
    const quote = await p.$eval('.pane:not([hidden]) .bubble[data-eid=r1] .quote', (n) => n.textContent);
    check('the reply quotes the job', quote.includes('Add the index'), quote);

    await p.click('.pane:not([hidden]) .bubble[data-eid=r1] .sender');
    await h.wait(300);
    check('a tap on the head opens the conversation that answered', await p.evaluate(() => activePane().chatId) === 'tom~aa11');

    await p.click('.back').catch(() => undefined);
    await h.openChat('Lena');
    await p.click('.pane:not([hidden]) .bubble[data-eid=r2] .quote');
    await h.wait(300);
    check('a tap on the quote opens the answering chat too', await p.evaluate(() => activePane().chatId) === 'tom');
    await p.click('.back').catch(() => undefined);
    await h.openChat('Lena');
    const md = await p.evaluate(() => { const c = document.querySelector('.pane:not([hidden]) .bubble[data-eid=r4] .content'); return c && { strong: c.querySelector('li strong')?.textContent, code: c.querySelector('code')?.textContent, raw: c.textContent.includes('**') }; });
    check('the reply of a bot is rendered as Markdown', md && md.strong === 'Repo:' && md.code === 'cla-signatures' && !md.raw, md);
    const fits = await p.evaluate(() => { const b = document.querySelector('.pane:not([hidden]) .bubble[data-eid=r4]'); const q = b.querySelector('.quote'); return q.getBoundingClientRect().right <= b.getBoundingClientRect().right + 1; });
    check('a long quoted job stays inside the bubble', fits);
    check('no page errors', h.errors.length === 0, h.errors);
    await h.close();
}
