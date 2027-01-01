// Person chats: "+" → "Person" opens a chat with someone on the relay, messages go out with `p:<account>` and come in
// from `person:<account>`, the list shows the chat with name, last message and unread, its menu deletes this side, a
// bot's hand-over event leads to the chat with the person, and the bot editor offers the contact.
import { bot, onDialog } from './harness.mjs';

const people = [{ id: 'kunde', name: 'Kunde Müller', admin: false, reach: 'admins' }];

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('anna', 'Anna')],
        history: {
            anna: [
                { id: 'u1', role: 'user', from: 'me', text: 'I need a person', ts: '2026-11-05T09:00:00Z', readAt: '2026-11-05T09:00:01Z' },
                { id: 'e1', role: 'event', from: 'anna', person: 'kunde', text: 'Handed over to Kunde Müller.', ts: '2026-11-05T09:00:05Z' },
            ],
        },
        onSend: async (f, push, z, reply) => {
            if (f.type === 'auth' || f.type === 'people') await reply({ type: 'people', machine: 'desk', list: people, chats: [] });
            if (f.type === 'folder_check') await reply({ type: 'folder_checked', machine: 'desk', asked: f.folder, ok: true, folder: f.folder });
            if (f.type === 'send' && f.chatId.startsWith('p:')) {
                await push({ type: 'user', machine: 'desk', chatId: f.chatId, entry: { id: 's' + h.sent.length, role: 'user', from: 'me', text: f.text, ts: new Date().toISOString() } });
            }
        },
    });
    const p = h.page;
    await onDialog(p, (d) => d.accept());
    const rows = () => p.evaluate(() => [...document.querySelectorAll('#chat-list li[data-chat]')].map((l) => l.dataset.chat));

    check('no person chat in the list before a message', !(await rows()).includes('p:kunde'), await rows());
    await p.click('#new-bar [data-new="menu"]');
    const entries = await p.locator('#new-menu [data-new]').allTextContents();
    check('the "+" menu offers "Person"', entries.includes('Person'), entries);
    await p.click('#new-menu [data-new="person"]');
    const names = await p.locator('#new-menu button').allTextContents();
    check('… with the people this account can write to', names.some((x) => x.includes('Kunde Müller')), names);
    await p.locator('#new-menu button', { hasText: 'Kunde Müller' }).click();
    await h.wait(300);
    const head = await p.evaluate(() => {
        const pane = document.querySelector('.pane:not([hidden])') || document;
        return {
            name: pane.querySelector('[data-el=chat-name]').textContent, sub: pane.querySelector('[data-el=chat-sub]').textContent,
            model: pane.querySelector('[data-el=chat-model]').hidden, placeholder: pane.querySelector('[data-el=text]').placeholder,
        };
    });
    check('header: the person, no model', head.name === 'Kunde Müller' && head.sub === 'Person' && head.model && head.placeholder === 'Message to Kunde Müller', head);
    check('the open chat stands in the list', (await rows()).includes('p:kunde'));

    // The person's panel (wish of the user, 2026-12-17): from the head's menu button, a short profile, the chat's
    // actions, block and delete apart, and for an admin the account's settings from Setup
    await h.push({ type: 'accounts', list: [{ id: 'main', name: 'Marco', admin: true, reach: 'all' }, { id: 'kunde', name: 'Kunde Müller', admin: false, reach: 'admins' }], current: 'main' });
    await p.evaluate(() => document.querySelector('.pane:not([hidden]) [data-el=chat-menu]').click());
    await h.wait(300);
    const panel = await p.evaluate(() => {
        const s = document.getElementById('person-side');
        return {
            shown: !s.hidden, name: document.getElementById('person-name').textContent, role: document.getElementById('person-role').textContent,
            actions: [...document.querySelectorAll('#person-actions [data-action]')].map((b) => b.dataset.action),
            danger: [...document.querySelectorAll('#person-danger [data-action]')].map((b) => b.dataset.action),
            account: !document.getElementById('person-account-block').hidden, nameField: document.querySelector('#person-account input')?.value,
            tab: !document.querySelector('#side-tabs [data-side=person]').hidden,
        };
    });
    check('the menu button opens the person\'s panel with name and role', panel.shown && panel.name === 'Kunde Müller' && panel.role === 'Customer, writes to the admins only' && panel.tab, panel);
    check('… the chat\'s actions, block and delete apart at the end', panel.actions.includes('mute') && panel.actions.includes('favorite') && panel.actions.includes('category')
        && panel.danger.join() === 'person_block,person_delete', panel);
    check('… and for an admin the account as in Setup', panel.account && panel.nameField === 'Kunde Müller', panel);
    await p.click('#person-actions [data-action=mute]');
    await h.wait(200);
    const muted = await p.evaluate(() => document.querySelector('#person-actions [data-action=mute]')?.textContent || '');
    check('muting from the panel: the entry turns into its undo', muted === 'Notify again', muted);
    await p.click('#person-actions [data-action=mute]');
    await h.wait(100);
    await p.evaluate(() => document.querySelector('.pane:not([hidden]) [data-el=chat-menu]').click());
    await h.wait(200);
    check('a second tap closes it', await p.evaluate(() => document.getElementById('person-side').hidden));

    await p.fill('[data-el=text]', 'Hello, your invoice is on its way');
    await p.evaluate(() => document.querySelector('[data-el=composer]').requestSubmit());
    await h.wait(200);
    const sent = h.sent.find((f) => f.type === 'send');
    check('the message goes to p:kunde', sent && sent.chatId === 'p:kunde' && sent.text === 'Hello, your invoice is on its way', sent);
    check('own message on the right', await p.locator('.bubble.me', { hasText: 'invoice is on its way' }).count() === 1);

    await h.push({ type: 'user', machine: 'desk', chatId: 'p:kunde', entry: { id: 'k1', role: 'user', from: 'person:kunde', text: 'Thanks!', ts: new Date().toISOString() } });
    await h.wait(200);
    const answer = await p.evaluate(() => { const b = document.querySelector('.bubble[data-eid="k1"]'); return b ? { cls: b.className, sender: !!b.querySelector('.sender') } : null; });
    check('the person\'s answer on the left, without a "job from" head', answer && answer.cls.includes('person') && !answer.cls.includes('me') && !answer.sender, answer);
    // Markdown in a person chat (texts there often come from a bot): bold, no stars, on both sides (2026-12-21)
    await h.push({ type: 'user', machine: 'desk', chatId: 'p:kunde', entry: { id: 'k-md', role: 'user', from: 'person:kunde', text: '**Status:** done\n\n- one\n- two', ts: new Date().toISOString() } });
    await h.push({ type: 'user', machine: 'desk', chatId: 'p:kunde', entry: { id: 'me-md', role: 'user', from: 'me', text: '**Dashboard:** live', ts: new Date().toISOString() } });
    await h.wait(150);
    const md = await p.evaluate(() => ['k-md', 'me-md'].map((id) => {
        const b = document.querySelector(`.bubble[data-eid="${id}"]`);
        return b ? { bold: b.querySelector('.content strong')?.textContent, items: b.querySelectorAll('.content li').length, stars: (b.textContent || '').includes('**') } : null;
    }));
    check('person chat: the other\'s Markdown rendered', md[0] && md[0].bold === 'Status:' && md[0].items === 2 && !md[0].stars, md[0]);
    check('… and my own', md[1] && md[1].bold === 'Dashboard:' && !md[1].stars, md[1]);

    // Read receipt: the other side read it, the ticks turn read
    const ownId = await p.evaluate(() => document.querySelector('.bubble.me[data-eid]')?.dataset.eid);
    await h.push({ type: 'read', machine: 'desk', chatId: 'p:kunde', id: ownId, ts: new Date().toISOString() });
    await h.wait(150);
    check('the other person read it: the ticks turn read', await p.evaluate((id) => !!document.querySelector(`.bubble[data-eid="${id}"] .read-ticks.read`), ownId));
    // A voice message transcribed after it arrived: the text takes the place of "(not transcribed)"
    await h.push({ type: 'user', machine: 'desk', chatId: 'p:kunde', entry: { id: 'v1', role: 'user', from: 'person:kunde', text: '', voice: true, ts: new Date().toISOString(),
        attachments: [{ name: 'voice.webm', type: 'audio/webm', size: 10, path: 'x/voice.webm', durationMs: 2000 }] } });
    await h.wait(150);
    const before = await p.evaluate(() => document.querySelector('.bubble[data-eid="v1"] .transcript')?.textContent);
    await h.push({ type: 'transcript', machine: 'desk', chatId: 'p:kunde', entryId: 'v1', text: 'Kurz gesagt: passt.' });
    await h.wait(150);
    const after = await p.evaluate(() => document.querySelector('.bubble[data-eid="v1"] .transcript')?.textContent);
    check('a voice message gets its text once transcribed', before === '(not transcribed)' && after === 'Kurz gesagt: passt.', { before, after });
    // A bot working in this pane before: its working line goes with the switch to the person (it kept "(0 s)")
    await p.evaluate(() => openChat('anna'));
    await h.wait(200);
    await h.push({ type: 'state', machine: 'desk', botId: 'anna', state: 'thinking', chatId: 'anna', activity: 'Reading' });
    await h.wait(200);
    const busy = await p.evaluate(() => !document.querySelector('.pane:not([hidden]) [data-el=working]').hidden);
    await p.evaluate(() => openChat('p:kunde'));
    await h.wait(300);
    const line = await p.evaluate(() => document.querySelector('.pane:not([hidden]) [data-el=working]').hidden);
    check('no working line in a person chat, also after a working bot in the same pane', busy && line, { busy, line });
    // Nothing to choose about bots stays in the composer either: model, machine and context of the bot before
    await h.push({ type: 'machine_status', configured: true, hosts: { desk: { active: true }, laptop: { active: true } } });
    const chips = () => p.evaluate(() => [...document.querySelectorAll('.pane:not([hidden]) :is([data-el=chat-model], [data-el=chat-machine], [data-el=context-ring])')].filter((x) => !x.hidden).map((x) => x.dataset.el));
    await p.evaluate(() => openChat('anna'));
    await h.wait(200);
    const ofBot = await chips();
    await p.evaluate(() => openChat('p:kunde'));
    await h.wait(200);
    check('no model, machine or context in the composer of a person chat', ofBot.includes('chat-model') && ofBot.includes('chat-machine') && !(await chips()).length, { ofBot, person: await chips() });
    await h.push({ type: 'state', machine: 'desk', botId: 'anna', state: 'idle' });
    // "@" offers people too: first in a person chat, after the bots in a bot's (wish of the user, 2026-12-31)
    const offered = async (chat, typed) => {
        await p.evaluate((c) => openChat(c), chat);
        await h.wait(200);
        await p.fill('.pane:not([hidden]) [data-el=text]', '');
        await p.click('.pane:not([hidden]) [data-el=text]');
        await p.keyboard.type(typed);
        await h.wait(100);
        return (await p.locator('[data-el=mention]:visible .match .who').allTextContents()).join('|');
    };
    const inBot = await offered('anna', '@');
    const inPerson = await offered('p:kunde', '@');
    check('"@" offers people in a bot\'s chat and in a person chat', inBot === 'Kunde MüllerPerson' && inPerson.startsWith('Kunde MüllerPerson|Anna · @anna'), { inBot, inPerson });
    await offered('p:kunde', '@mül');
    await p.keyboard.press('Enter');
    check('… chosen: the name in one word, not the id', (await p.inputValue('.pane:not([hidden]) [data-el=text]')) === '@KundeMüller ', await p.inputValue('.pane:not([hidden]) [data-el=text]'));
    await p.fill('.pane:not([hidden]) [data-el=text]', '');

    await p.click('[data-el=btn-back]');
    await h.wait(300);
    await h.push({ type: 'user', machine: 'desk', chatId: 'p:kunde', entry: { id: 'k2', role: 'user', from: 'person:kunde', text: 'One more question', ts: new Date().toISOString() } });
    await h.wait(200);
    const row = await p.evaluate(() => { const l = document.querySelector('#chat-list li[data-chat="p:kunde"]'); return l ? { unread: l.classList.contains('unread'), text: l.textContent } : null; });
    check('in the list: unread, name and the last message', row && row.unread && row.text.includes('Kunde Müller') && row.text.includes('One more question'), row);

    // A bot handed a chat over: the event leads to the person
    await h.openChat('Anna');
    const link = p.locator('.event .handover-link');
    check('the hand-over event links to the person', (await link.textContent()) === 'Continue with Kunde Müller');
    await link.click();
    await h.wait(300);
    check('… and opens the chat with them', await p.evaluate(() => [...document.querySelectorAll('.pane')].some((x) => !x.hidden && x.querySelector('[data-el=chat-name]').textContent === 'Kunde Müller')));

    // The menu of the chat: favorite, mute, delete this side
    await p.evaluate(() => openRowMenu('p:kunde', 50, 50));
    const menu = await p.locator('#row-menu button').allTextContents();
    check('menu of a person chat: search, favorite, mute, delete; nothing of bots', menu.some((x) => /favorite/i.test(x)) && menu.some((x) => x.includes('Delete chat'))
        && !menu.some((x) => /session|Edit bot|conversation/i.test(x)), menu);
    // … and the folder of the list, as for bots: the chooser, a new folder from there
    check('… a person chat goes into a folder too', menu.includes('Section'), menu);
    await p.evaluate(() => {
        document.getElementById('row-menu').hidden = true;
        state.categories = [{ id: 'personen', name: 'Personen', createdAt: '', updatedAt: '' }];
        openRowMenu('p:kunde', 50, 50);
    });
    await p.locator('#row-menu button', { hasText: 'Section' }).click();
    await h.wait(100);
    await p.locator('#row-menu button', { hasText: 'Personen' }).click();
    await h.wait(100);
    const assign = h.sent.findLast((f) => f.type === 'category_assign');
    check('… the chosen folder goes to the backend for the person chat', assign?.chatId === 'p:kunde' && assign.categoryId === 'personen', assign);
    // Put nowhere, a person chat is in the section for people: the user's own, renamed too, else a built-in one
    const sectionOf = (categories, category) => p.evaluate(([cats, cat]) => {
        state.categories = cats.map(([id, name]) => ({ id, name, createdAt: '', updatedAt: '' }));
        for (const c of state.personChats) if (c.id === 'kunde') c.category = cat || undefined;
        state.lastRead = { ...state.lastRead, 'p:kunde': new Date(Date.now() + 60_000).toISOString() };
        renderChatList();
        let l = document.querySelector('#chat-list li[data-chat="p:kunde"]');
        while (l && !l.classList.contains('section')) l = l.previousElementSibling;
        return l ? l.dataset.category ?? l.dataset.fold : null;
    }, [categories, category]);
    const placed = [await sectionOf([['a', 'Agenten'], ['personen', 'Personen']]), await sectionOf([['a', 'Agenten'], ['personen', 'Leute']]), await sectionOf([['x', 'People']]),
        await sectionOf([['a', 'Agenten']]), await sectionOf([['a', 'Agenten'], ['personen', 'Personen']], 'a')];
    check('a person chat put nowhere else stands under "People"', placed.join() === 'personen,personen,x,s:people,a', placed);
    await sectionOf([['a', 'Agenten']]);
    await p.evaluate(() => openRowMenu('p:kunde', 50, 50));
    await p.locator('#row-menu button', { hasText: 'Section' }).click();
    await h.wait(100);
    const choice = (await p.locator('#row-menu button').allTextContents()).filter(Boolean);
    check('… and the chooser says so instead of "No section"', choice.join('|') === 'People|Agenten|New section …', choice);
    await p.evaluate(() => openRowMenu('p:kunde', 50, 50));
    await p.locator('#row-menu button', { hasText: 'Delete chat' }).click();
    await h.wait(200);
    const del = h.sent.find((f) => f.type === 'person_chat_delete');
    check('deleting asks the backend for this side', del && del.account === 'kunde', del);

    // The bot editor offers the contact for hand-overs
    await p.evaluate(() => openEditor(state.bots[0]));
    await h.wait(200);
    const contact = await p.evaluate(() => ({ hidden: document.getElementById('editor-contact-block').hidden, options: [...document.querySelectorAll('#editor-contact option')].map((o) => o.textContent) }));
    check('bot editor: "Hand over to" with the people', !contact.hidden && contact.options.join() === 'Nobody,Kunde Müller', contact);
    await p.selectOption('#editor-contact', 'kunde');
    await p.evaluate(() => document.getElementById('editor-form').requestSubmit());
    await h.wait(300);
    const saved = h.sent.find((f) => f.type === 'bot_save');
    check('saving sends the contact along', saved && saved.bot.contact === 'kunde', saved);
    await p.keyboard.press('Escape');

    // The person's picture, set on the relay, shows instead of the initials
    const picture = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC';
    await h.push({ type: 'people', machine: 'desk', list: [{ ...people[0], avatar: picture }], chats: [] });
    await p.evaluate(() => openChat('p:kunde'));
    await h.wait(300);
    check('a person\'s picture in the chat\'s header', (await p.evaluate(() => document.querySelector('.pane:not([hidden]) [data-el=chat-avatar] img')?.getAttribute('src'))) === picture);
    // A backend from before profile pictures answers last without the picture: it stays
    const headerPicture = () => p.evaluate(() => document.querySelector('.pane:not([hidden]) [data-el=chat-avatar] img')?.getAttribute('src') || null);
    await h.push({ type: 'people', machine: 'old', list: people, chats: [] });
    await h.wait(200);
    check('… kept when an older backend sends the people without it', (await headerPicture()) === picture);
    // Removed on the relay: no backend has it any more, the initials come back
    await h.push({ type: 'people', machine: 'desk', list: people, chats: [] });
    await h.wait(200);
    check('… and gone once no backend has it', (await headerPicture()) === null);
    check('no page errors', h.errors.length === 0, h.errors);
    await h.close();

    // An invited account: everyone its invitation lets it write to is in the list from the start, without a message
    const marco = [{ id: 'main', name: 'Marco', admin: true, reach: 'all' }];
    const inv = await start({
        bots: [], device: 'test', auth: () => ({ type: 'auth', ok: true, account: { id: 'erik', name: 'Erik', admin: false } }),
        onSend: async (f, push, z, reply) => {
            if (f.type === 'auth' || f.type === 'people') await reply({ type: 'people', machine: 'desk', list: marco, chats: [] });
        },
    });
    await inv.push({ type: 'people', machine: 'desk', list: marco, chats: [] });
    await inv.wait(300);
    const invRows = await inv.page.evaluate(() => [...document.querySelectorAll('#chat-list li[data-chat]')].map((l) => l.dataset.chat));
    check('invited account: the people it may write to are in the list without a message', invRows.includes('p:main'), invRows);
    await inv.close();
}
