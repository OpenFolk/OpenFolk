// The result of a job in the chat that gave it: headed "Reply from {bot} › {conversation}" instead of "Job from",
// quoting the job; only its button opens the answering chat, a tap on the head folds the message. A real job keeps "Job from".
import { bot } from './harness.mjs';

const ts = '2026-11-28T10:00:00.000Z';

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('lena', 'Lena'), bot('tom', 'Tom', { conversations: [{ id: 'aa11', title: 'Developer', createdAt: '' }] })],
        history: {
            lena: [
                { id: 'e1', role: 'event', text: 'Tom › Developer answered the job after 3 min.', ts },
                { id: 'r1', role: 'user', text: 'Index added.', ts, from: 'tom', fromChat: 'tom~aa11', replyTo: { id: 'j1', from: 'lena', text: 'Add the index' } },
                { id: 'r2', role: 'user', text: 'Nothing to do.', ts, from: 'tom', fromChat: 'tom', replyTo: { id: 'j2', from: 'lena', text: 'Check the logs' } },
                { id: 'r3', role: 'user', text: 'Please review', ts, from: 'tom' },
                { id: 'r4', role: 'user', text: 'Done.\n\n- **Repo:** `cla-signatures`\n- **Secret:** missing', ts, from: 'tom', fromChat: 'tom', replyTo: { id: 'j3', from: 'lena', text: 'Prepare the CLA check for the release, the workflow, the repo for the signatures and the token that it needs, one long line without a break at all' } },
            ],
            'tom~aa11': [
                { id: 'j1', role: 'user', text: 'Add the index', ts, from: 'lena' },
                { id: 'a1', role: 'assistant', botId: 'tom', text: '**Index** added.', ts, answerTo: { botId: 'lena', chatId: 'lena' } },
                { id: 'a2', role: 'assistant', botId: 'tom', text: 'For you.', ts },
                { id: 'a3', role: 'assistant', botId: 'tom', text: 'Three ways.\n\n| Way | State here | Effect in the apps that read it |\n|---|---|---|\n| `serverInfo.icons.somewhere` | notavailableanywhere | ' + 'Neverconfirmedbyanyonesofar and so on. '.repeat(8) + '|\n\n`' + 'a/long/path/'.repeat(20) + '`', ts, answerTo: { botId: 'lena', chatId: 'lena' } },
            ],
            tom: [
                { id: 'q0', role: 'event', text: 'Something before.', ts },
                { id: 'q1', role: 'user', from: 'routine:Morning report', text: 'Read the inbox.\n\n' + 'Then go through every step of the list. '.repeat(30), ts },
                { id: 'q2', role: 'user', text: 'My own message', ts },
            ],
        },
    });
    const p = h.page;
    await h.openChat('Lena');
    const heads = await p.$$eval('.pane:not([hidden]) .bubble.job .sender', (n) => n.map((x) => x.textContent));
    check('a reply names bot and conversation, the main chat as such, a job stays a job',
        heads[0] === 'Reply from Tom › Developer' && heads[1] === 'Reply from Tom › main chat' && heads[2] === 'Job from Tom', heads);

    // ---- one line per job (#124)
    const line = (id) => `.pane:not([hidden]) .bubble[data-eid=${id}] > .job-line`;
    const seen = (sel) => p.$eval(sel, (n) => n.getClientRects().length > 0);
    const folded = await p.$$eval('.pane:not([hidden]) .bubble.job', (n) => n.map((x) => ({ h: x.getBoundingClientRect().height, text: x.querySelector('.job-line-text').textContent })));
    check('jobs and results start folded, one line each', folded.length === 4 && folded.every((x) => x.h > 15 && x.h < 45), folded);
    check('the line begins like the message, without Markdown', folded[0].text === 'Index added.' && folded[3].text === 'Done.', folded);
    check('the event before a result is in its bubble, not a line of its own', !(await p.$$eval('.pane:not([hidden]) .event', (n) => n.some((x) => x.textContent.includes('answered the job')))) && !(await seen('.pane:not([hidden]) .bubble[data-eid=r1] .job-event')));
    await p.click(line('r4'));
    check('a tap shows the message', await seen('.pane:not([hidden]) .bubble[data-eid=r4] .content') && (await p.$eval(line('r4'), (n) => n.getAttribute('aria-expanded'))) === 'true');
    await p.click(line('r4'));
    check('one more folds it again', !(await seen('.pane:not([hidden]) .bubble[data-eid=r4] .content')));
    await p.evaluate(() => { const x = activePane(); x.jumpTo = 'r3'; jumpToEntry(x); });
    check('a message jumped to is open', await seen('.pane:not([hidden]) .bubble[data-eid=r3] .content') && !(await seen('.pane:not([hidden]) .bubble[data-eid=r1] .content')));
    for (const id of ['r1', 'r2', 'r4']) await p.click(line(id));
    const quote = await p.$eval('.pane:not([hidden]) .bubble[data-eid=r1] .quote', (n) => n.textContent);
    check('the reply quotes the job', quote.includes('Add the index'), quote);

    await p.click('.pane:not([hidden]) .bubble[data-eid=r1] .quote');
    await h.wait(300);
    check('a tap on the quote stays in the chat', await p.evaluate(() => activePane().chatId) === 'lena' && await seen('.pane:not([hidden]) .bubble[data-eid=r1] .content'));
    await p.click('.pane:not([hidden]) .bubble[data-eid=r1] .sender');
    await h.wait(300);
    check('a tap on the head folds the message and stays in the chat', await p.evaluate(() => activePane().chatId) === 'lena' && !(await seen('.pane:not([hidden]) .bubble[data-eid=r1] .content')));
    check('a job has no button to another chat', await p.locator('.pane:not([hidden]) .bubble[data-eid=r3] .open-other-chat').count() === 0);
    await p.click(line('r1'));
    await p.click('.pane:not([hidden]) .bubble[data-eid=r1] .open-other-chat');
    await h.wait(300);
    check('the button opens the conversation that answered', await p.evaluate(() => activePane().chatId) === 'tom~aa11');

    // the answering chat: the answer to the other bot is a line like the job, the one to the user a normal bubble
    const look = await p.$$eval('.pane:not([hidden]) .bubble[data-eid]', (n) => n.map((x) => ({ id: x.dataset.eid, h: x.getBoundingClientRect().height, bg: getComputedStyle(x).backgroundColor, who: x.querySelector('.job-line-who')?.textContent, text: x.querySelector('.job-line-text')?.textContent })));
    const [j1, a1, a2] = ['j1', 'a1', 'a2'].map((id) => look.find((x) => x.id === id));
    check('the answer to another bot: one line in the color of jobs', a1?.who === 'Reply to Lena' && a1.text === 'Index added.' && a1.h > 15 && a1.h < 45 && a1.bg === j1.bg, look);
    check('an answer to the user stays a normal bubble', a2 && !a2.who && a2.bg !== a1.bg, look);
    await p.click(line('a1'));
    check('a tap shows the answer', await seen('.pane:not([hidden]) .bubble[data-eid=a1] .content'));
    // a wide table in it scrolls within itself; it widened the whole answer beyond the screen before
    await p.setViewportSize({ width: 390, height: 800 });
    await p.click(line('a3'));
    const wide = await p.evaluate(() => {
        const b = document.querySelector('.pane:not([hidden]) .bubble[data-eid=a3]');
        const box = b.closest('.messages').getBoundingClientRect();
        const r = (x) => Math.round(x.getBoundingClientRect().right);
        const table = b.querySelector('table');
        return { bubble: r(b), content: r(b.querySelector('.content')), text: r(b.querySelector('.content > p')), messages: Math.round(box.right), scrolls: table.scrollWidth > table.clientWidth };
    });
    check('an answer with a wide table stays inside the chat, the table scrolls', wide.bubble <= wide.messages && wide.content <= wide.bubble && wide.text <= wide.bubble && wide.scrolls, wide);
    await p.click('.pane:not([hidden]) .bubble[data-eid=a1] .open-other-chat');
    await h.wait(300);
    check('its button opens the chat that asked', await p.evaluate(() => activePane().chatId) === 'lena');

    await p.click('.back').catch(() => undefined);
    await h.openChat('Lena');
    await p.click('.pane:not([hidden]) .bubble[data-eid=r2] .open-other-chat');
    await h.wait(300);
    check('the button opens a main chat that answered too', await p.evaluate(() => activePane().chatId) === 'tom');

    // the instruction of a routine: one line as well (wish of the user, 2026-12-28)
    const q1 = await p.$eval('.pane:not([hidden]) .bubble[data-eid=q1]', (n) => ({ h: n.getBoundingClientRect().height, who: n.querySelector('.job-line-who')?.textContent, text: n.querySelector('.job-line-text')?.textContent, bg: getComputedStyle(n).backgroundColor }));
    check('a routine starts folded: its name and how it begins', q1.h > 15 && q1.h < 45 && q1.who === '⏰ Morning report' && q1.text === 'Read the inbox.', q1);
    check('it keeps its color, the line before it stays', q1.bg !== look.find((x) => x.id === 'j1').bg && await seen('.pane:not([hidden]) .event'));
    check('the user\'s own message is not folded', await p.locator('.pane:not([hidden]) .bubble[data-eid=q2] .job-line').count() === 0);
    await p.click(line('q1'));
    check('a tap shows the instruction', await seen('.pane:not([hidden]) .bubble[data-eid=q1] > .text'));
    await p.click('.pane:not([hidden]) .bubble[data-eid=q1] .sender');
    check('a tap on its head folds it', !(await seen('.pane:not([hidden]) .bubble[data-eid=q1] > .text')));
    await p.click('.back').catch(() => undefined);
    await h.openChat('Lena');
    check('what was opened stays open when the chat is drawn anew', await seen('.pane:not([hidden]) .bubble[data-eid=r2] .content'));
    const md = await p.evaluate(() => { const c = document.querySelector('.pane:not([hidden]) .bubble[data-eid=r4] .content'); return c && { strong: c.querySelector('li strong')?.textContent, code: c.querySelector('code')?.textContent, raw: c.textContent.includes('**') }; });
    check('the reply of a bot is rendered as Markdown', md && md.strong === 'Repo:' && md.code === 'cla-signatures' && !md.raw, md);
    const fits = await p.evaluate(() => { const b = document.querySelector('.pane:not([hidden]) .bubble[data-eid=r4]'); const q = b.querySelector('.quote'); return q.getBoundingClientRect().right <= b.getBoundingClientRect().right + 1; });
    check('a long quoted job stays inside the bubble', fits);
    check('no page errors', h.errors.length === 0, h.errors);
    await h.close();
}
