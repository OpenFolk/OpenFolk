// The filter "Unread" leaves out chats still at work: one counts only once it is done and unread (wish of the user,
// 2026-12-20).
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const ts = (m) => `2026-12-20T10:${String(m).padStart(2, '0')}:00Z`;
    const h = await start({
        bots: [bot('anna', 'Anna'), bot('bert', 'Bert')],
        history: {
            anna: [{ id: 'a1', role: 'assistant', botId: 'anna', text: 'New', ts: ts(1) }],
            bert: [{ id: 'b1', role: 'assistant', botId: 'bert', text: 'New', ts: ts(2) }],
        },
        context: { isMobile: false, hasTouch: false },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1440, height: 800 });
    await h.wait(300);
    const rows = () => p.evaluate(() => [...document.querySelectorAll('#chat-list > li[data-chat]')].map((li) => li.dataset.chat).sort().join(','));
    await p.evaluate(() => {
        const now = new Date().toISOString();
        for (const id of ['anna', 'bert']) { state.incoming[id] = now; state.lastTs[id] = now; }
        renderChatList();
    });
    await h.push({ type: 'state', machine: 'desk', botId: 'anna', state: 'thinking', chatId: 'anna' });
    await p.click('#list-unread');
    await h.wait(200);
    check('filter "Unread": a chat still at work stays out', (await rows()) === 'bert', await rows());
    await h.push({ type: 'state', machine: 'desk', botId: 'anna', state: 'idle', chatId: 'anna' });
    await h.waitList();
    check('… once done and unread it comes in', (await rows()) === 'anna,bert', await rows());
    // an open question counts as unread, even in a chat read already and while the bot is still at work there
    await p.evaluate(() => { state.incoming.anna = ''; renderChatList(); });
    await h.wait(150);
    check('a read chat leaves the filter', (await rows()) === 'bert', await rows());
    await h.push({ type: 'state', machine: 'desk', botId: 'anna', state: 'thinking', chatId: 'anna' });
    await h.push({ type: 'approval', machine: 'desk', approval: {
        id: 'q1', chatId: 'anna', botId: 'anna', kind: 'question', tool: 'AskUserQuestion', summary: '', detail: '', ts: new Date().toISOString(),
        questions: [{ question: 'Which colour?', header: 'Colour', multiSelect: false, options: [{ label: 'Red', description: '' }, { label: 'Blue', description: '' }] }],
    } });
    await h.wait(200);
    check('an open question counts as unread', (await rows()) === 'anna,bert', await rows());
    await h.push({ type: 'approval_done', id: 'q1', chatId: 'anna', result: 'approved' });
    await h.wait(200);
    check('… answered, the chat at work leaves the filter again', (await rows()) === 'bert', await rows());
    // a job given to another bot: what the chat said so far is no result yet (wish of the user, 2026-12-27)
    await h.push({ type: 'state', machine: 'desk', botId: 'anna', state: 'idle', chatId: 'anna' });
    await h.push({ type: 'jobs', machine: 'desk', jobs: [{ id: 'j1', from: { botId: 'bert', chatId: 'bert' }, to: { machine: 'desk', botId: 'anna', chatId: 'anna' }, text: 'Check the build', ts: new Date().toISOString(), state: 'running' }] });
    await h.waitList();
    check('an unread chat waiting for another bot stays out', (await rows()) === '', await rows());
    await h.push({ type: 'approval', machine: 'desk', approval: {
        id: 'q2', chatId: 'bert', botId: 'bert', kind: 'question', tool: 'AskUserQuestion', summary: '', detail: '', ts: new Date().toISOString(),
        questions: [{ question: 'Which size?', header: 'Size', multiSelect: false, options: [{ label: 'Small', description: '' }, { label: 'Large', description: '' }] }],
    } });
    await h.wait(200);
    check('… with an open question it is in', (await rows()) === 'bert', await rows());
    await h.push({ type: 'approval_done', id: 'q2', chatId: 'bert', result: 'approved' });
    await h.push({ type: 'jobs', machine: 'desk', jobs: [] });
    await h.waitList();
    check('… and once the job is done', (await rows()) === 'bert', await rows());
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
