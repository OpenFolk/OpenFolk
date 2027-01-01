// Approvals and questions of a job in the chat of the bot that gave it (Bot.gatherAsks, wish of a user, 2026-12-31): one
// place per project. The card shows in both chats, leads to the bot's own, and goes from both once answered.
import { bot } from './harness.mjs';

const now = () => new Date().toISOString();
const ask = (id, jobChats, more = {}) => ({ type: 'approval', machine: 'desk', approval: { id, chatId: 'dev', botId: 'dev', kind: 'tool', tool: 'Bash', summary: `Step ${id}`, detail: 'git push', ts: now(), ...(jobChats ? { jobChats } : {}), ...more } });

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('shop', 'Shop', { machine: 'desk', gatherAsks: true }), bot('blog', 'Blog', { machine: 'desk' }), bot('dev', 'Dev', { machine: 'desk' })], online: ['desk'] });
    const p = h.page;
    const open = async (id) => { await p.evaluate(async (c) => (await import('/js/chat.js')).openChat(c), id); await h.wait(250); };
    const cards = () => p.evaluate(() => [...document.querySelectorAll('.messages .approval[data-approval]')].map((k) => k.dataset.approval).join());
    await open('shop');
    await h.push(ask('a1', ['shop']));
    await h.push(ask('a2', ['blog']));
    await h.push(ask('a3'));
    await h.push(ask('a4', ['shop', 'blog']));
    await h.wait(200);
    check('the project bot shows the cards of its jobs, also of a job further down the chain, no others', (await cards()) === 'a1,a4', await cards());
    check('the card names the bot that asks', (await p.textContent('.messages [data-approval="a1"] .approval-head strong')).includes('Dev'));
    const row = (id) => p.evaluate((c) => { const r = document.querySelector(`#bot-list [data-chat="${c}"]`) ?? document.querySelector(`[data-chat="${c}"]`); return r && { badge: r.querySelector('.badge')?.textContent ?? '', last: r.querySelector('.last')?.textContent ?? '' }; }, id);
    const shop = await row('shop');
    check('its row in the list counts them and says it waits', shop?.badge === '2' && shop.last.includes('waiting for you'), shop);
    check('the chip counts each waiting chat once', (await p.textContent('#list-waiting span')) === '2', await p.textContent('#list-waiting'));
    await open('blog');
    check('a bot without the switch shows none', (await cards()) === '', await cards());
    await open('dev');
    check('the asking bot keeps all of its cards', (await cards()) === 'a1,a2,a3,a4', await cards());
    await open('shop');
    await p.click('.messages [data-approval="a1"] button:has-text("Deny")');
    await h.wait(150);
    check('answered in the project chat: goes to the machine that waits', h.sent.some((f) => f.type === 'approval_reply' && f.id === 'a1' && f.allow === false && f.machine === 'desk'));
    await h.push({ type: 'approval_done', machine: 'desk', id: 'a1', chatId: 'dev', result: 'rejected' });
    await h.wait(150);
    check('the answered card is gone', (await cards()) === 'a4', await cards());
    await h.push(ask('q1', ['shop'], { kind: 'question', tool: 'AskUserQuestion', summary: 'Question', detail: '', questions: [{ question: 'Which color?', header: 'Color', multiSelect: false, options: [{ label: 'Red', description: '' }, { label: 'Blue', description: '' }] }] }));
    await h.wait(150);
    await p.click('.messages [data-approval="q1"] .option:has-text("Blue")');
    await h.wait(150);
    check('a question is answered there too', h.sent.some((f) => f.type === 'approval_reply' && f.id === 'q1' && f.answers?.['Which color?'] === 'Blue'));
    await p.click('.messages [data-approval="a4"] .task-work');
    await h.wait(300);
    check('the button on the card leads to the bot\'s own chat', (await p.evaluate(() => activePane().chatId)) === 'dev');

    // ---- The switch in the bot's settings saves by itself
    await p.evaluate(() => openEditor(bot('blog')));
    await h.wait(300);
    check('the switch: off, with its text', await p.$eval('#editor-gather-asks', (x) => !x.checked && x.closest('label').textContent.includes('Show approvals and questions from its jobs here')));
    await p.click('#editor-gather-asks');
    await h.wait(600);
    const saved = h.sent.findLast((f) => f.type === 'bot_save');
    check('… on: saved by itself', saved?.bot.id === 'blog' && saved.bot.gatherAsks === true, saved?.bot);
}
