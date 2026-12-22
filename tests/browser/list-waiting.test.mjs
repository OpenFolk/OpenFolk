// What waits in the chat list (#58): a person's last word unanswered and an open approval wait for you (hourglass in
// the colour of "waits for you", counted in a chip of the list head that opens the first of them); a chat whose bot
// gave another bot a job and waits for its answer says "waiting for …" in a quiet colour, not "waits for you".
import { bot } from './harness.mjs';

const people = [{ id: 'kunde', name: 'Kunde Müller', admin: false, reach: 'admins' }];

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('anna', 'Anna', { machine: 'desk' }), bot('ben', 'Ben', { machine: 'desk' })],
        history: {
            anna: [{ id: 'a1', role: 'assistant', botId: 'anna', text: 'Asked Ben.', ts: '2026-12-08T09:00:05Z' }],
            'p:kunde': [
                { id: 'm1', role: 'user', from: 'me', text: 'Is the invoice paid?', ts: '2026-12-08T09:00:00Z' },
                { id: 'k1', role: 'user', from: 'person:kunde', text: 'Not yet, next week', ts: '2026-12-08T09:02:00Z' },
            ],
        },
        onSend: async (f, push, z, reply) => {
            if (f.type === 'auth' || f.type === 'people') await reply({ type: 'people', machine: 'desk', list: people, chats: [{ id: 'kunde', updatedAt: '2026-12-08T09:02:00Z' }] });
        },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1100, height: 800 });
    const row = (chat) => p.locator(`.chat-list li[data-chat="${chat}"] .last`);
    await h.openChat('Kunde Müller');
    await h.wait(300);
    check('a person\'s last word unanswered: the hourglass, marked as waiting', (await row('p:kunde').textContent()) === '⏳ Kunde Müller: Not yet, next week'
        && await row('p:kunde').evaluate((x) => x.classList.contains('waiting')), await row('p:kunde').textContent());
    check('the chip in the list head counts it', await p.isVisible('#list-waiting') && (await p.textContent('#list-waiting')) === '1'
        && (await p.getAttribute('#list-waiting', 'title')) === 'One chat waits for you');

    // an approval in Anna's chat: two chats wait
    await h.push({ type: 'approval', machine: 'desk', approval: { id: 'ap1', chatId: 'anna', botId: 'anna', kind: 'tool', tool: 'Bash', summary: 'Run', detail: 'ls', ts: '2026-12-08T09:03:00Z' } });
    await h.wait(200);
    check('an approval counts too', (await p.textContent('#list-waiting')) === '2' && (await p.getAttribute('#list-waiting', 'title')) === '2 chats wait for you');
    // waiting for you: the picture framed, on the team map too with the number of open questions (wish of the user, 2026-12-14)
    check('the row\'s picture gets the frame of waiting', await p.locator('.chat-list li[data-chat="anna"] .avatar').evaluate((x) => x.classList.contains('waiting'))
        && !(await p.locator('.chat-list li[data-chat="ben"] .avatar').evaluate((x) => x.classList.contains('waiting'))));
    await p.click('[data-tab=team]');
    await h.wait(200);
    const node = p.locator('#team-canvas .team-node[data-bot="anna"]');
    check('the team map: the node waiting, its open questions on the ring', /\bwaiting\b/.test(await node.getAttribute('class')) && (await node.locator('.team-ring > .badge').textContent()) === '1'
        && !(await p.locator('#team-canvas .team-node[data-bot="ben"] .team-ring > .badge').count()));
    await p.click('[data-tab=bots]');
    await h.wait(200);
    await h.push({ type: 'approval_done', id: 'ap1', chatId: 'anna', result: 'approved' });
    await h.wait(200);
    check('answered: the frame goes', !(await p.locator('.chat-list li[data-chat="anna"] .avatar').evaluate((x) => x.classList.contains('waiting'))));

    // answered: the person chat no longer waits, the chip goes
    await p.evaluate(async () => {
        const { setLast } = await import('./js/connection.js');
        const { renderChatList } = await import('./js/list.js');
        setLast('p:kunde', { id: 'm2', role: 'user', from: 'me', text: 'Fine, thanks', ts: '2026-12-08T09:05:00Z' });
        renderChatList();
    });
    await h.wait(100);
    check('answered: no hourglass, the chip is gone', !(await row('p:kunde').textContent()).startsWith('⏳') && await p.isHidden('#list-waiting'));

    // Anna gave Ben a job and waits for its answer: a quiet line, not "waits for you", not counted
    await h.push({ type: 'jobs', machine: 'desk', jobs: [{ id: 'j1', from: { botId: 'anna', chatId: 'anna' }, to: { machine: 'desk', botId: 'ben', chatId: 'ben' }, text: 'Check the build', ts: '2026-12-08T09:06:00Z', state: 'running' }] });
    await h.waitList();
    check('a job to another bot: "waiting for Ben", quietly', (await row('anna').textContent()) === '⏳ waiting for Ben'
        && await row('anna').evaluate((x) => x.classList.contains('delegated') && !x.classList.contains('waiting')) && await p.isHidden('#list-waiting'));
    await h.push({ type: 'jobs', machine: 'desk', jobs: [] });
    await h.waitList();
    check('the answer came: the line is the last message again', (await row('anna').textContent()) === 'Asked Ben.');

    // the chip opens the chat that waits
    await h.push({ type: 'approval', machine: 'desk', approval: { id: 'ap2', chatId: 'ben', botId: 'ben', kind: 'tool', tool: 'Bash', summary: 'Run', detail: 'ls', ts: '2026-12-08T09:07:00Z' } });
    await h.wait(200);
    await p.click('#list-waiting');
    await h.wait(300);
    check('a tap on the chip opens the chat that waits', (await p.textContent('.pane:not([hidden]) [data-el=chat-name]')).includes('Ben'));
    check('no errors', h.errors.length === 0, h.errors);
}
