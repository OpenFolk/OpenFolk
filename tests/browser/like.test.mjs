// Likes: the other person's message and a bot's answer carry a thumb-up button next to read aloud, always visible; a tap
// sends the like, the thumb fills once the backend stored it (frame "liked"), a second tap takes it back; a like of the
// other person shows as a mark on one's own message; a history that carries likes shows them; own messages have no
// button; the message menu offers it too (wish of the user, 2026-12-05), and "Copy" sits in the time line as well.
import { bot } from './harness.mjs';

const people = [{ id: 'kunde', name: 'Kunde Müller', admin: false, reach: 'admins' }];

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('anna', 'Anna')],
        history: {
            anna: [{ id: 'a1', role: 'assistant', botId: 'anna', text: 'Done.', ts: '2026-11-05T09:00:05Z' }],
            'p:kunde': [
                { id: 'k1', role: 'user', from: 'person:kunde', text: 'The invoice is paid', ts: '2026-11-05T09:00:00Z' },
                { id: 'm1', role: 'user', from: 'me', text: 'Thanks a lot', ts: '2026-11-05T09:01:00Z' },
                { id: 'k2', role: 'user', from: 'person:kunde', text: 'See you', ts: '2026-11-05T09:02:00Z', like: { on: true, at: '2026-11-05T09:03:00Z' } },
            ],
        },
        onSend: async (f, push, z, reply) => {
            if (f.type === 'auth' || f.type === 'people') await reply({ type: 'people', machine: 'desk', list: people, chats: [{ id: 'kunde', updatedAt: '2026-11-05T09:00:00Z' }] });
            if (f.type === 'like') await push({ type: 'liked', machine: 'desk', chatId: f.chatId, entryId: f.entryId, on: f.on });
        },
    });
    const p = h.page;
    await h.openChat('Kunde Müller');
    await h.wait(200);
    /** The like button of a message: null without one, else whether it is on and its title. */
    const button = (id) => p.evaluate((i) => {
        const k = document.querySelector(`.bubble[data-eid="${i}"] .time .like-btn`);
        if (!k) return null;
        const r = k.getBoundingClientRect();
        return { on: k.classList.contains('on'), title: k.title, visible: r.width > 0 && getComputedStyle(k).visibility !== 'hidden', nextToSpeak: k.previousElementSibling?.classList.contains('speak') };
    }, id);
    const mark = (id) => p.evaluate((i) => {
        const m = document.querySelector(`.bubble[data-eid="${i}"] .like-mark`);
        return m ? m.title : '';
    }, id);
    const menu = async (id) => {
        await p.click(`.bubble[data-eid="${id}"] .more`);
        const items = await p.locator('#message-menu button').allTextContents();
        await p.evaluate(() => { document.getElementById('message-menu').hidden = true; });
        return items;
    };

    const k2 = await button('k2');
    check('a like from the history shows as a filled thumb', k2 && k2.on && k2.title === 'You like this', k2);
    const k1 = await button('k1');
    check('the other person\'s message has a visible thumb', k1 && !k1.on && k1.visible && k1.title.startsWith('Like\nKunde Müller sees the thumb'), k1);
    check('the menu offers the like too', (await menu('k1')).includes('Like'), await menu('k1'));
    check('a copy button in the time line', await p.isVisible('.bubble[data-eid="k1"] .time .copy-btn'));
    check('my own message: no copy button in the time line, copying stays in its menu', !(await p.$('.bubble[data-eid="m1"] .time .copy-btn')) && await p.isVisible('.bubble[data-eid="m1"] .time .more-btn, .bubble[data-eid="m1"] .time button'));

    await p.click('.bubble[data-eid="k1"] .like-btn');
    await h.wait(200);
    const sent = h.sent.find((f) => f.type === 'like');
    check('the like goes to the backend', sent && sent.chatId === 'p:kunde' && sent.entryId === 'k1' && sent.on === true, sent);
    check('the thumb fills', (await button('k1'))?.on === true, await button('k1'));
    check('no extra mark on the bubble', (await mark('k1')) === '');

    await p.click('.bubble[data-eid="k1"] .like-btn');
    await h.wait(200);
    check('a second tap takes it back', h.sent.findLast((f) => f.type === 'like').on === false && (await button('k1'))?.on === false);

    check('one\'s own message has no like button', (await button('m1')) === null);
    await h.push({ type: 'liked', machine: 'desk', chatId: 'p:kunde', entryId: 'm1', on: true });
    await h.wait(200);
    check('the other person\'s like shows on one\'s own message, with their name', (await mark('m1')) === 'Kunde Müller likes this', await mark('m1'));
    await h.push({ type: 'liked', machine: 'desk', chatId: 'p:kunde', entryId: 'm1', on: false });
    await h.wait(200);
    check('… and goes when they take it back', (await mark('m1')) === '');

    await p.click('[data-el=btn-back]');
    await h.openChat('Anna');
    await h.wait(200);
    const a0 = await button('a1');
    check('a bot\'s answer has a like button next to read aloud', a0 && a0.on === false && a0.visible && a0.nextToSpeak, a0);
    check('its tooltip says what a like does', a0?.title.startsWith('Like\n') && a0.title.includes('Anna does not answer it') && a0.title.includes('next message') && a0.title.includes('takes it back'), a0);
    await p.click('.bubble[data-eid="a1"] .like-btn');
    await h.wait(200);
    const toBot = h.sent.findLast((f) => f.type === 'like');
    check('the like goes to the backend for the bot\'s chat', toBot && toBot.chatId === 'anna' && toBot.entryId === 'a1' && toBot.on === true, toBot);
    const a1 = await button('a1');
    check('the thumb says the bot hears of it with the next message', a1?.on && a1.title.startsWith('You like this\nAnna hears of it with the message you send next'), a1);
}
