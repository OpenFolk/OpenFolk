// Chats with people on other relays: the own address, adding a contact by address, a contact request and its
// answers, the marks of a message on its way, the contact in the person's panel, and the block in Setup.
import { bot, onDialog } from './harness.mjs';

const me = { address: 'marco@a.example', link: 'https://a.example/u/marco#k=AbCdEfGhIjKlMnOpQrStUvWxYz012345', fingerprint: 'AbCdEfGhIjKlMnOpQrStUvWxYz012345', policy: 'requests' };
const contact = (address, name, state, extra = {}) => ({ address, name, state, verified: false, keyChanged: false, requestSent: false, safetyNumber: '11111 22222 33333 44444 55555 66666 77777 88888', ...extra });

export default async function ({ start, check }) {
    let contacts = [contact('felix@b.example', 'Felix', 'accepted', { requestSent: true }), contact('eve@c.example', 'Eve', 'request'), contact('mallory@c.example', 'Mallory', 'request')];
    let kept = [];
    let mine = me;
    let relay = { enabled: true, host: 'a.example', domain: null, blocked: [] };
    const accounts = [{ id: 'main', name: 'Marco', handle: 'marco', admin: true, created: '2026-10-01T08:00:00Z', reach: 'all' }, { id: 'kim', name: 'Kim', handle: 'kim', admin: false, created: '2026-10-01T08:00:00Z', reach: 'all' }];
    const h = await start({
        bots: [bot('anna', 'Anna')],
        auth: () => ({ type: 'auth', ok: true, account: { id: 'main', name: 'Marco', admin: true } }),
        history: {
            'p:felix@b.example': [{ id: 's1', role: 'user', from: 'person:felix@b.example', text: 'Hallo Marco', ts: '2026-12-27T09:00:00Z' }],
            'p:eve@c.example': [{ id: 'v1', role: 'user', from: 'person:eve@c.example', text: 'Hi, Eve here', ts: '2026-12-27T09:05:00Z' }],
            'p:mallory@c.example': [{ id: 'm1', role: 'user', from: 'person:mallory@c.example', text: 'Buy now', ts: '2026-12-27T09:06:00Z' }],
        },
        onSend: async (f, push, z, reply) => {
            const send = () => reply({ type: 'contacts', machine: 'desk', list: contacts, me: mine });
            const set = (address, change) => { contacts = contacts.map((c) => (c.address === address ? { ...c, ...change } : c)); };
            if (f.type === 'auth') await reply({ type: 'people', machine: 'desk', list: [], chats: kept });
            if (f.type === 'auth') await send();
            if (f.type === 'accounts') await reply({ type: 'accounts', list: accounts, current: 'main' });
            if (f.type === 'federation') await reply({ type: 'federation', ...relay });
            if (f.type === 'federation_set') {
                if (f.domain === 'nowhere.example') { await reply({ type: 'federation', ...relay, error: 'domain_unverified' }); return; }
                const { type: _type, ...change } = f;
                relay = { ...relay, ...change };
                await reply({ ...relay, type: 'federation' });
            }
            if (f.type === 'contact_policy') { mine = { ...mine, policy: f.policy }; await send(); }
            if (f.type === 'contact_add' && f.address === 'nobody@d.example') await reply({ type: 'contact_added', machine: 'desk', address: f.address, error: 'unknown' });
            if (f.type === 'contact_add' && f.address === 'lisa@d.example') {
                contacts = [...contacts, contact('lisa@d.example', 'Lisa', 'asked')];
                await send();
                await reply({ type: 'contact_added', machine: 'desk', address: f.address });
            }
            if (f.type === 'contact_reply') {
                if (f.action === 'accept') set(f.address, { state: 'accepted' });
                if (f.action === 'decline') contacts = contacts.filter((c) => c.address !== f.address);
                if (f.action === 'verify') set(f.address, { verified: true });
                if (f.action === 'trust_key') set(f.address, { keyChanged: false, verified: false });
                if (f.action === 'remove') {
                    kept = [{ id: f.address, updatedAt: '2026-12-27T10:00:00Z' }];
                    await reply({ type: 'people', machine: 'desk', list: [], chats: kept });
                    contacts = contacts.filter((c) => c.address !== f.address);
                }
                await send();
            }
            if (f.type === 'person_block') { set(f.account, { state: f.on ? 'blocked' : 'accepted' }); await send(); }
            if (f.type === 'send' && f.chatId.startsWith('p:')) {
                await push({ type: 'user', machine: 'desk', chatId: f.chatId, entry: { id: 'out' + h.sent.filter((x) => x.type === 'send').length, role: 'user', from: 'me', text: f.text, ts: new Date().toISOString(), delivery: 'pending' } });
                const c = contacts.find((x) => 'p:' + x.address === f.chatId);
                if (c?.state === 'asked') { set(c.address, { requestSent: true }); await send(); }
            }
        },
    });
    const p = h.page;
    await onDialog(p, (d) => d.accept());
    const rows = () => p.evaluate(() => [...document.querySelectorAll('#chat-list li[data-chat]')].map((l) => l.dataset.chat));
    const composer = () => p.evaluate(() => {
        const pane = document.querySelector('.pane:not([hidden])');
        return { placeholder: pane.querySelector('[data-el=text]').placeholder, closed: pane.querySelector('[data-el=btn-send]').disabled, request: !pane.querySelector('[data-el=contact-request]').hidden };
    });
    const type = async (text) => {
        await p.fill('.pane:not([hidden]) [data-el=text]', text);
        await p.evaluate(() => document.querySelector('.pane:not([hidden]) [data-el=composer]').requestSubmit());
        await h.wait(200);
    };
    const sends = () => h.sent.filter((f) => f.type === 'send').length;

    // ---------------------------------------------------------------- The list
    check('a contact on another relay stands in the chat list', (await rows()).includes('p:felix@b.example'), await rows());
    const badge = await p.evaluate(() => document.querySelector('#chat-list li[data-chat="p:felix@b.example"] .name small')?.textContent || '');
    check('… with the relay it lives on as its badge', badge.includes('b.example'), badge);
    check('a request is not among the chats', !(await rows()).includes('p:eve@c.example'));
    const request = await p.evaluate(() => {
        const li = document.querySelector('#chat-list li.contact-request[data-request="eve@c.example"]');
        return li ? { text: li.textContent, buttons: [...li.querySelectorAll('button[data-action]')].map((b) => b.dataset.action).join() } : null;
    });
    check('… but on top of the list: who, the whole address, the text', !!request && request.text.includes('Eve') && request.text.includes('eve@c.example') && request.text.includes('Hi, Eve here'), request);
    check('… with accept, decline and block', request?.buttons === 'accept,decline,block', request?.buttons);
    check('… and does not count as unread', !(await p.evaluate(() => allChats().includes('p:eve@c.example'))));

    // ---------------------------------------------------------------- A request opened from its notification
    await p.evaluate(() => openChat('p:eve@c.example'));
    await h.wait(200);
    check('a request opened: its answers above the closed composer', JSON.stringify(await composer()) === JSON.stringify({ placeholder: 'Accept the request to answer Eve', closed: true, request: true }), await composer());
    await p.click('.pane:not([hidden]) [data-el=contact-request] [data-action=accept]');
    await h.wait(200);
    check('accepting goes to the backend', h.sent.some((f) => f.type === 'contact_reply' && f.address === 'eve@c.example' && f.action === 'accept'));
    check('… and the composer opens', JSON.stringify(await composer()) === JSON.stringify({ placeholder: 'Message to Eve', closed: false, request: false }), await composer());
    await p.click('[data-el=btn-back]');
    await h.wait(300);
    check('… the request is a chat of the list now', (await rows()).includes('p:eve@c.example') && await p.locator('#chat-list li.contact-request').count() === 1, await rows());
    await p.click('#chat-list li.contact-request[data-request="mallory@c.example"] button[data-action=decline]');
    await h.wait(200);
    check('a declined request is gone', h.sent.some((f) => f.type === 'contact_reply' && f.address === 'mallory@c.example' && f.action === 'decline') && await p.locator('#chat-list li.contact-request').count() === 0 && !(await rows()).includes('p:mallory@c.example'));

    // ---------------------------------------------------------------- Adding by address
    await p.click('#new-bar [data-new="menu"]');
    check('"Person" is offered also without people on this relay, once there is an address', (await p.locator('#new-menu [data-new]').allTextContents()).includes('Person'));
    await p.click('#new-menu [data-new="person"]');
    const own = await p.locator('#new-menu [data-el="my-address"]').textContent();
    check('the menu shows the own address to pass on', own.includes('marco@a.example'), own);
    check('… and the contacts to write to', (await p.locator('#new-menu [data-new="person_with"]').allTextContents()).join() === 'Felix · b.example,Eve · c.example', await p.locator('#new-menu [data-new="person_with"]').allTextContents());
    await p.click('#new-menu [data-el="contact-address"]');
    check('a tap into the field keeps the menu', await p.isVisible('#new-menu'));
    await p.fill('#new-menu [data-el="contact-address"]', 'nobody@d.example');
    await p.press('#new-menu [data-el="contact-address"]', 'Enter');
    await h.wait(300);
    check('an unknown address: said on top, no chat', (await p.textContent('#top-notice')).includes('Nobody was found under nobody@d.example') && !(await rows()).includes('p:nobody@d.example'));
    await p.evaluate(() => document.getElementById('top-notice')?.remove());
    await p.click('#new-bar [data-new="menu"]');
    await p.click('#new-menu [data-new="person"]');
    await p.fill('#new-menu [data-el="contact-address"]', ' lisa@d.example ');
    await p.click('#new-menu .menu-address button');
    await h.wait(400);
    check('an address typed in goes to the backend', h.sent.some((f) => f.type === 'contact_add' && f.address === 'lisa@d.example'));
    check('… and the chat opens as a contact request', (await composer()).placeholder === 'Contact request to Lisa (text only)' && !(await composer()).closed, await composer());

    // The same choice from the logo's menu
    await p.click('[data-el=btn-back]');
    await h.wait(300);
    await p.click('#brand');
    await p.click('#account-menu [data-new="person"]');
    const [head, choice] = [await p.locator('#brand').boundingBox(), await p.locator('#new-menu').boundingBox()];
    check('the logo\'s menu: "Add person" opens the choice below the logo', await p.isHidden('#account-menu') && await p.isVisible('#new-menu [data-el="contact-address"]') && !!choice && choice.y >= head.y + head.height, { head, choice });
    await p.click('#new-menu [data-new="person_with"][data-person="lisa@d.example"]');
    await h.wait(300);
    check('… and a tap on a contact opens the chat', (await composer()).placeholder === 'Contact request to Lisa (text only)', await composer());

    // The request: one short text without files; what does not fit stays in the field
    const before = sends();
    await type('x'.repeat(1001));
    check('a request too long is not sent, the text stays', sends() === before && await p.evaluate(() => document.querySelector('.pane:not([hidden]) [data-el=text]').value.length) === 1001);
    await p.evaluate(() => { activePane().uploads = [{ name: 'a.txt', type: 'text/plain', data: 'YQ==' }]; });
    await type('With a file');
    check('… nor one with a file', sends() === before);
    await p.evaluate(() => { activePane().uploads = []; });
    await type('Hi Lisa, Marco here');
    check('the request goes out', sends() === before + 1);
    check('… then the composer waits for the answer', (await composer()).closed && (await composer()).placeholder.startsWith('Request sent.'), await composer());
    await p.click('[data-el=btn-back]');
    await h.wait(300);

    // ---------------------------------------------------------------- Messages on their way
    await h.openChat('Felix');
    await type('Bist du da?');
    const id = 'out' + sends();
    const mark = () => p.evaluate((x) => {
        const b = document.querySelector(`.pane:not([hidden]) .bubble[data-id="${x}"]`);
        return b?.querySelector('[data-el=delivery]')?.dataset.state || (b?.querySelector('.read-ticks.read') ? 'read' : b?.querySelector('.read-ticks') ? 'ticks' : 'none');
    }, id);
    check('a message to another relay shows that it is on its way', await mark() === 'pending', await mark());
    await h.push({ type: 'delivery', machine: 'desk', chatId: 'p:felix@b.example', id, state: 'failed' });
    await h.wait(100);
    check('… that it was given up', await mark() === 'failed' && await p.locator('.pane:not([hidden]) .delivery.failed').textContent() === 'Not delivered', await mark());
    await h.push({ type: 'delivery', machine: 'desk', chatId: 'p:felix@b.example', id, state: 'sent' });
    await h.wait(100);
    check('… and the tick once it arrived', await mark() === 'ticks', await mark());
    await h.push({ type: 'read', machine: 'desk', chatId: 'p:felix@b.example', id, ts: new Date().toISOString() });
    await h.wait(100);
    check('… read over there: both ticks', await mark() === 'read', await mark());

    // ---------------------------------------------------------------- The panel
    const panel = () => p.evaluate(() => ({
        role: document.getElementById('person-role').textContent, facts: document.getElementById('person-facts').textContent,
        actions: [...document.querySelectorAll('#person-actions [data-action]')].map((b) => b.dataset.action),
        danger: [...document.querySelectorAll('#person-danger [data-action]')].map((b) => b.dataset.action).join(),
        account: !document.getElementById('person-account-block').hidden,
    }));
    await p.evaluate(() => document.querySelector('.pane:not([hidden]) [data-el=chat-menu]').click());
    await h.wait(300);
    let side = await panel();
    check('the panel of a contact: where it lives instead of a role on this relay', side.role === 'On another relay: b.example', side.role);
    check('… its address and the safety number', side.facts.includes('felix@b.example') && side.facts.includes('11111 22222 33333 44444'), side.facts);
    check('… compare on top; remove, block and delete apart; no account settings', side.actions.includes('contact_verify') && side.danger === 'contact_remove,person_block,person_delete' && !side.account, side);
    await p.click('#person-actions [data-action=contact_verify]');
    await h.wait(200);
    side = await panel();
    check('"compared" goes to the backend and shows', h.sent.some((f) => f.type === 'contact_reply' && f.address === 'felix@b.example' && f.action === 'verify') && side.facts.includes('Yes: the keys') && side.actions.includes('contact_unverify'), side);
    contacts = contacts.map((c) => (c.address === 'felix@b.example' ? { ...c, keyChanged: true, verified: false } : c));
    await h.push({ type: 'contacts', machine: 'desk', list: contacts, me: mine });
    await h.wait(200);
    side = await panel();
    check('a changed key: the composer closes, the panel offers to accept it', (await composer()).closed && (await composer()).placeholder.startsWith('The key of Felix has changed') && side.actions.includes('contact_trust_key') && !side.actions.includes('contact_verify'), side);
    await p.click('#person-actions [data-action=contact_trust_key]');
    await h.wait(200);
    check('… accepted after a question, the composer opens again', h.sent.some((f) => f.type === 'contact_reply' && f.action === 'trust_key') && !(await composer()).closed);
    await p.click('#person-danger [data-action=person_block]');
    await h.wait(200);
    check('blocking sends the address and closes the composer', h.sent.some((f) => f.type === 'person_block' && f.account === 'felix@b.example' && f.on === true) && (await composer()).placeholder === 'You blocked Felix', await composer());
    await p.click('#person-danger [data-action=person_block]');
    await h.wait(200);
    check('… and unblocking opens it', !(await composer()).closed);
    await p.click('#person-danger [data-action=contact_remove]');
    await h.wait(200);
    check('a contact removed: no more writing, the chat stays to read or delete', (await composer()).closed && (await rows()).includes('p:felix@b.example') && (await panel()).danger === 'person_block,person_delete', { rows: await rows(), side: await panel() });
    await p.evaluate(() => document.querySelector('.pane:not([hidden]) [data-el=chat-menu]').click());
    await p.click('[data-el=btn-back]');
    await h.wait(300);

    // ---------------------------------------------------------------- Setup
    await p.evaluate(() => openAccounts());
    await h.wait(300);
    const block = () => p.evaluate(() => ({ shown: !document.getElementById('settings-relay-chats').hidden, text: document.getElementById('relay-chats-card').textContent }));
    check('Setup: the block with the own address and the relay\'s name', (await block()).shown && (await block()).text.includes('marco@a.example') && (await block()).text.includes('Public name') && await p.locator('#relay-chats-card input[readonly]').inputValue() === 'a.example', await block());
    await p.selectOption('#contact-policy', 'contacts');
    await h.wait(100);
    check('who may write goes to the backend', h.sent.some((f) => f.type === 'contact_policy' && f.policy === 'contacts') && await p.inputValue('#contact-policy') === 'contacts');
    await p.fill('#federation-domain', 'Nowhere.example');
    await p.press('#federation-domain', 'Enter');
    await h.wait(200);
    check('a domain that does not point here: what its file has to say, the entry stays', (await block()).text.includes('{"relay":"a.example"}') && await p.inputValue('#federation-domain') === 'nowhere.example', await block());
    await p.fill('#federation-domain', 'a-company.example');
    await p.press('#federation-domain', 'Enter');
    await h.wait(200);
    check('… one that does is taken', h.sent.some((f) => f.type === 'federation_set' && f.domain === 'a-company.example') && !(await block()).text.includes('{"relay"') && await p.inputValue('#federation-domain') === 'a-company.example');
    await p.fill('#federation-block-add', 'spam.example');
    await p.press('#federation-block-add', 'Enter');
    await h.wait(200);
    check('a relay is blocked', JSON.stringify(h.sent.findLast((f) => f.type === 'federation_set').blocked) === '["spam.example"]' && await p.locator('#federation-blocked li').count() === 1);
    await p.click('#federation-blocked button');
    await h.wait(200);
    check('… and allowed again', h.sent.findLast((f) => f.type === 'federation_set').blocked.length === 0 && await p.locator('#federation-blocked li').count() === 0);
    await p.click('#federation-enabled');
    await h.wait(200);
    check('the switch turns it off for the relay', h.sent.findLast((f) => f.type === 'federation_set').enabled === false && await p.locator('#federation-domain').count() === 0);

    // The own user name
    await p.locator('#accounts-list li', { hasText: 'Marco' }).locator('button', { hasText: 'Edit' }).click();
    await h.wait(200);
    check('the own account: its user name and the address it makes', await p.inputValue('#accounts-own-handle') === 'marco' && (await p.textContent('#accounts-handle-hint')).includes('marco@a.example'));
    await p.fill('#accounts-own-handle', 'Not a name!');
    await p.press('#accounts-own-handle', 'Enter');
    await h.wait(100);
    check('… one that is none is not sent', !h.sent.some((f) => f.type === 'account_update'));
    await p.fill('#accounts-own-handle', 'Marco.B');
    await p.press('#accounts-own-handle', 'Enter');
    await h.wait(100);
    check('… a new one goes to the relay', h.sent.some((f) => f.type === 'account_update' && f.id === 'main' && f.handle === 'marco.b' && !('name' in f)));
    await p.keyboard.press('Escape');
    await h.wait(100);
    await p.locator('#accounts-list li', { hasText: 'Kim' }).locator('button', { hasText: 'Edit' }).click();
    await h.wait(200);
    await p.fill('#setup-box [data-el=account-handle]', 'kim-2');
    await p.press('#setup-box [data-el=account-handle]', 'Enter');
    await h.wait(100);
    check('an admin changes another account\'s user name', h.sent.some((f) => f.type === 'account_update' && f.id === 'kim' && f.handle === 'kim-2'));
    await p.keyboard.press('Escape');

    // ---------------------------------------------------------------- Without an address
    await h.push({ type: 'federation', enabled: false, host: null, domain: null, blocked: [] });
    await h.push({ type: 'contacts', machine: 'desk', list: [], me: { ...me, address: null, link: null } });
    await h.wait(200);
    check('no public name yet: the block tells an admin why', (await block()).text.includes('is not known yet') && !(await block()).text.includes('marco@a.example'), await block());
    await p.keyboard.press('Escape');
    await p.evaluate(() => document.getElementById('brand').click());
    await p.click('#account-menu [data-new="person"]');
    check('… and "Person" says that there is nobody and no address', (await p.textContent('#new-menu')).includes('no address for people on other relays') && await p.locator('#new-menu input').count() === 0, await p.textContent('#new-menu'));
    check('no page errors', h.errors.length === 0, h.errors);
    await h.close();
}
