// A card in a chat with a person: choosing with an instruction and a bot, declining, the bot's result released, and
// what the sender sees of it.
import { bot } from './harness.mjs';

const options = [{ id: 'A', label: 'Yes, today', hint: 'All three', instruction: 'Write to the three leads.\n<img src=x onerror="window.hacked=1">', bot: 'sales' }, { id: 'B', label: 'Later' }];
const card = (id, from, more = {}) => ({ id, role: 'user', from, text: '**Follow-up?**\n\n- A: Yes', ts: '2026-12-28T09:00:00Z', ask: { title: 'Follow-up?', text: 'Three leads are **open**.', options, ...more } });

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('sales', 'Vera', { area: 'Sales' }), bot('mail', 'Marie')],
        auth: () => ({ type: 'auth', ok: true, account: { id: 'main', name: 'Marco', admin: true } }),
        history: {
            'p:anna': [card('c1', 'person:anna'), card('c2', 'person:anna'), card('m1', 'me')],
            sales: [{ id: 'j1', role: 'user', from: 'person:anna', text: 'Write to **the three** leads.', ts: '2026-12-28T09:01:00Z' }],
        },
        onSend: async (f, _push, _z, reply) => {
            if (f.type === 'auth') await reply({ type: 'people', machine: 'desk', list: [{ id: 'anna', name: 'Anna', admin: false, reach: 'all' }], chats: [{ id: 'anna', updatedAt: '2026-12-28T09:00:00Z' }] });
        },
    });
    const p = h.page;
    await p.evaluate(() => openChat('p:anna'));
    await h.wait(300);
    const at = (id, sel = '') => `.bubble[data-eid="${id}"] .ask-card ${sel}`;
    const text = (id) => p.evaluate((s) => document.querySelector(s)?.textContent || '', at(id));
    const ask = (id, change) => h.push({ type: 'ask', machine: 'desk', chatId: 'p:anna', entryId: id, ask: { title: 'Follow-up?', options, ...change } });
    const answers = () => h.sent.filter((f) => f.type === 'person_ask_answer' || f.type === 'person_ask_result');

    check('the card shows title, text and options instead of its plain text', (await text('c1')).includes('Three leads are open.') && await p.locator(at('c1', 'button.option')).count() === 2 && !(await p.locator('.bubble[data-eid="c1"] > .text').count()));
    check('nothing can be sent before a choice', await p.locator(at('c1', '.primary')).isDisabled());
    await p.click(at('c1', '[data-option="A"]'));
    check('chosen: the whole instruction is open, as plain text', await p.locator(at('c1', '.ask-instruction[open] pre')).textContent() === options[0].instruction && !(await p.evaluate(() => window.hacked)));
    check('the bot of the suggested field is picked', await p.locator(at('c1', 'select')).inputValue() === 'sales' && !(await p.locator(at('c1', '.primary')).isDisabled()));
    await p.selectOption(at('c1', 'select'), '');
    check('without a bot it cannot be approved', await p.locator(at('c1', '.primary')).isDisabled() && answers().length === 0);
    await p.selectOption(at('c1', 'select'), 'mail');
    await p.click(at('c1', '.primary'));
    await h.wait(100);
    check('approved: option and bot go out once, the card waits', JSON.stringify(answers().map(({ option, botId, entryId, chatId }) => [chatId, entryId, option, botId])) === '[["p:anna","c1","A","mail"]]' && await p.locator('.bubble[data-eid="c1"] .ask-card.sent').count() === 1, answers());

    const answer = { option: 'A', at: '2026-12-28T09:05:00Z' };
    await ask('c1', { answer, run: { botId: 'mail', chatId: 'mail', job: 'j', state: 'working' } });
    await h.wait(100);
    check('the bot at work, nothing left to choose', (await text('c1')).includes('Marie') && await p.locator(at('c1', 'button.option')).count() === 0 && await p.locator(at('c1', '.actions')).count() === 0);
    await ask('c1', { answer, run: { botId: 'mail', chatId: 'mail', job: 'j', state: 'done', result: 'All **three** written.' } });
    await h.wait(100);
    check('done: the result with "send" and "do not send"', (await text('c1')).includes('All three written.') && await p.locator(at('c1', '.actions button')).count() === 2);

    await p.click(at('c1', '.actions .primary'));
    await h.wait(100);
    check('released', answers().at(-1).type === 'person_ask_result' && answers().at(-1).send === true && answers().at(-1).entryId === 'c1');
    await ask('c1', { answer, run: { botId: 'mail', chatId: 'mail', job: 'j', state: 'sent', result: 'All three written.' } });

    check('one main button, declining is behind "More"', await p.locator(at('c2', '.actions .primary')).count() === 1 && await p.locator(at('c2', '.actions button')).count() === 2);
    await p.click(at('c2', '.ask-menu'));
    await p.click(at('c2', '[data-tool=drop]'));
    await h.wait(100);
    check('declined without a choice', answers().at(-1).option === null && answers().at(-1).entryId === 'c2' && !('botId' in answers().at(-1)));
    await ask('c2', { answer: { option: null, at: answer.at } });

    check('the sender\'s own card waits and offers no choice', (await text('m1')).includes('Anna') && await p.locator(at('m1', 'button')).count() === 0);
    await ask('m1', { answer });
    await h.wait(100);
    check('the choice shows on it', await p.locator(at('m1', '.option.selected')).textContent().then((x) => x.includes('Yes, today')));
    const wide = await p.evaluate(() => [...document.querySelectorAll('.ask-card')].some((x) => x.scrollWidth > x.clientWidth + 1) || document.documentElement.scrollWidth > innerWidth);
    check('nothing runs out of the screen', !wide);

    await p.evaluate(() => openChat('sales'));
    await h.wait(300);
    const job = await p.evaluate(() => { const b = document.querySelector('.bubble[data-eid="j1"]'); return { head: b?.querySelector('.sender')?.textContent, bold: !!b?.querySelector('strong') }; });
    check('in the bot\'s chat the instruction says who it is from', !!job.head?.includes('Anna') && job.bold, job);
    check('no script errors', !h.errors?.length, h.errors);
}
