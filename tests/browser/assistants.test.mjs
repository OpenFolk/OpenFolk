// Voice assistants outside OpenFolk (assistants.js, 2026-12-29): Setup › App shows the connector and who is connected,
// and the page an assistant's sign-in opens (?assistant=…) asks whether it may in and goes back with the answer.
import { bot, onDialog } from './harness.mjs';

const URL_ = 'https://bot.example.org/mcp/abcdefghijklmnopqrstuvwxyz012345';

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('anna', 'Anna')] });
    const p = h.page;
    const settings = (more) => h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', apiKeys: {}, updatedAt: '2026-12-29T08:00:00Z', ...more } });
    const view = async (v) => { await h.push({ type: 'assistants', machine: 'desk', view: v }); await h.wait(50); };
    const card = () => p.$eval('#assistants-card', (x) => x.textContent || '');
    const on = () => p.$eval('#assistants-on', (x) => ({ checked: /** @type {HTMLInputElement} */ (x).checked, disabled: /** @type {HTMLInputElement} */ (x).disabled }));
    await settings({ lead: 'anna' });
    await p.evaluate(() => openSettings());
    await h.wait(100);
    check('opening the settings asks for the state', h.sent.some((f) => f.type === 'assistants'));

    await view({ reach: 'local', list: [] });
    check('a relay on this computer: off, and it says why', (await on()).disabled && (await card()).includes('reached from the internet'), await card());
    await view({ reach: 'ok', list: [] });
    check('off by default, with what the maker of the assistant reads', !(await on()).checked && !(await on()).disabled && (await card()).includes('Anthropic, OpenAI') && !(await card()).includes('claude.ai'), await card());
    await p.evaluate(() => /** @type {HTMLInputElement} */ (document.getElementById('assistants-on')).click());
    await h.wait(50);
    check('the switch asks for the address at once', h.sent.findLast((f) => f.type === 'assistant_connector')?.on === true);

    const list = [{ id: 'aaaaaaaaaaaa', name: 'Claude', host: 'claude.ai', createdAt: '2026-12-29T08:00:00Z', approvals: true }];
    await view({ url: URL_, reach: 'ok', list });
    check('on: the address to copy and who is connected', await p.$eval('#assistants-card .pair-url input', (x) => /** @type {HTMLInputElement} */ (x).value) === URL_ && (await p.$eval('#assistants-list', (x) => x.textContent || '')).includes('Claude'), await card());
    await p.evaluate(() => /** @type {HTMLInputElement} */ (document.querySelector('#assistants-list input')).click());
    await h.wait(50);
    const off = h.sent.findLast((f) => f.type === 'assistant_approvals');
    check('approvals by voice are on, and switched off for this one at once', off?.id === 'aaaaaaaaaaaa' && off.on === false, off);
    await view({ url: URL_, reach: 'ok', list: [{ ...list[0], approvals: undefined }] });
    check('a backend from before that switch: no switch', await p.$$eval('#assistants-list input', (x) => x.length) === 0);
    await view({ url: URL_, reach: 'ok', list });
    await onDialog(p, (d) => d.accept(), true);
    await p.evaluate(() => /** @type {HTMLElement} */ (document.querySelector('#assistants-list .row-trash')).click());
    await h.wait(150);
    check('"Disconnect" signs that one out after a question', h.sent.findLast((f) => f.type === 'assistant_remove')?.id === 'aaaaaaaaaaaa');
    await settings({ lead: '' });
    await view({ url: URL_, reach: 'ok', list: [] });
    const visible = await p.$eval('#assistants-card', (x) => /** @type {HTMLElement} */ (x).innerText);
    check('nobody connected yet: who reads along in plain sight, and no manual for the assistants (wish of the user, 2027-01-01)', visible.includes('Anthropic, OpenAI') && !/claude\.ai|chatgpt\.com/i.test(visible), visible);
    check('without a lead it says so', (await card()).includes('No lead of all bots'), await card());

    // the sign-in: the machine named in the address is asked who it is
    const open = () => p.evaluate(() => { history.replaceState(null, '', '/?assistant=request-0123456789&machine=desk'); window.takeAssistantLink(); return location.search; });
    check('the address is clean at once, so a reload does not ask again', await open() === '');
    await h.wait(50);
    check('the machine is asked who wants in', h.sent.findLast((f) => f.type === 'assistant_request')?.id === 'request-0123456789');
    let asked = '';
    await onDialog(p, (d) => { asked = d.message(); d.dismiss(); }, true);
    await h.push({ type: 'assistant_request', machine: 'desk', id: 'request-0123456789', asks: { name: 'Claude', host: 'claude.ai' } });
    await h.wait(200);
    check('the question names the assistant and where the sign-in goes back to', asked.includes('Claude') && asked.includes('claude.ai') && asked.includes('approvals'), asked);
    check('declined: said to the machine', h.sent.findLast((f) => f.type === 'assistant_decide')?.allow === false);
    await onDialog(p, (d) => d.accept(), true);
    await h.push({ type: 'assistant_request', machine: 'desk', id: 'request-0123456789', asks: { name: 'Claude', host: 'claude.ai' } });
    await h.wait(200);
    check('allowed: said to the machine', h.sent.findLast((f) => f.type === 'assistant_decide')?.allow === true);
    await h.push({ type: 'assistant_request', machine: 'desk', id: 'request-0123456789' });
    await h.wait(100);
    check('a request that is gone: a notice, no question', await p.$$eval('.overlay.ask', (x) => x.length) === 0 && (await p.evaluate(() => document.body.innerText)).includes('no longer valid'));

    // a message that came through an assistant
    await p.evaluate(() => { closeSettings(); openChat('anna'); });
    await h.wait(150);
    await h.push({ type: 'user', machine: 'desk', chatId: 'anna', entry: { id: 'e1', role: 'user', from: 'me', via: 'Claude', text: 'Tell Fred', ts: '2026-12-29T08:00:00Z' } });
    await h.wait(150);
    check('the message says through whom it came', await p.evaluate(() => document.querySelector('[data-eid="e1"] .sender')?.textContent) === 'through Claude');

    await p.route('https://claude.ai/**', (r) => r.fulfill({ contentType: 'text/html', body: 'back' }));
    await h.push({ type: 'assistant_decided', machine: 'desk', id: 'request-0123456789', url: 'https://claude.ai/callback?code=x' });
    await p.waitForURL('https://claude.ai/callback?code=x', { timeout: 5000 }).catch(() => undefined);
    check('back to the assistant', p.url() === 'https://claude.ai/callback?code=x', p.url());
    check('no page errors', h.errors.length === 0, h.errors);
    await h.close();
}
