// The presentation mode: sections (with those inside them), single bots, groups with a hidden member and the people
// are gone from the list, the agents view, the board's choice and what arrives later; off again, everything is back.
// A bot saved meanwhile keeps the hidden ones it may give jobs to.
import { bot } from './harness.mjs';

const at = '2026-12-01T10:00:00Z';
const group = (id, name, members) => ({ id, name, avatar: '', members, createdAt: at, updatedAt: at });

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('anna', 'Anna', { category: 'open', canMessage: ['ben', 'secret'] }), bot('ben', 'Ben', { category: 'open' }), bot('secret', 'Kundin Geheim', { category: 'sub' }), bot('solo', 'Solo Geheim', { category: 'open' })],
        groups: [group('mixed', 'Runde Geheim', ['anna', 'secret']), group('fine', 'Open round', ['anna', 'ben'])],
        categories: [{ id: 'open', name: 'Open', updatedAt: at }, { id: 'top', name: 'Kunden Geheim', updatedAt: at }, { id: 'sub', name: 'Unter Geheim', parent: 'top', updatedAt: at }],
        history: { anna: [{ id: 'a1', role: 'assistant', botId: 'anna', text: 'Hello', ts: at }], secret: [{ id: 's1', role: 'assistant', botId: 'secret', text: 'Geheim text', ts: at }] },
        onSend: async (f, _push, _z, reply) => {
            if (f.type === 'auth' || f.type === 'people') await reply({ type: 'people', machine: 'desk', list: [{ id: 'lisa', name: 'Lisa Geheim', admin: false }], chats: [{ id: 'lisa', favorite: true, updatedAt: at }] });
        },
    });
    const p = h.page;
    /** Whether a hidden name is anywhere in the page, drawn or not, outside of the scripts. */
    const leaks = () => p.evaluate(() => [...document.body.querySelectorAll('*:not(script, style)')].flatMap((e) => [...[...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.nodeValue || ''), ...['title', 'aria-label', 'alt', 'value'].map((a) => e.getAttribute(a) || '')])
        .filter((x) => x.includes('Geheim')));
    const logoEntry = async () => {
        await p.evaluate(() => window.closeDialog(document.getElementById('settings')));
        await p.click('#brand .logo');
        return p.evaluate(() => document.querySelector('#account-menu [data-account-action=presentation]')?.textContent || '');
    };
    await h.wait(300);
    check('before: everything there', (await leaks()).length > 0);
    check('nothing chosen: no entry in the menu behind the logo', (await logoEntry()) === '');
    await p.keyboard.press('Escape');

    await p.evaluate(() => window.openSettings());
    check('nothing chosen: cannot be switched on', await p.isDisabled('#presentation-on'));
    await p.evaluate(() => { for (const d of document.querySelectorAll('#presentation-choice, #presentation-choice details')) /** @type {HTMLDetailsElement} */ (d).open = true; });
    const tick = (text) => p.evaluate((t) => [...document.querySelectorAll('#presentation-choice label')].find((l) => l.textContent?.trim() === t)?.querySelector('input')?.click(), text);
    for (const x of ['Kunden Geheim', 'People', 'Solo Geheim']) await tick(x);
    check('chosen: it can be switched on', await p.isEnabled('#presentation-on'));
    await Promise.all([p.waitForNavigation(), p.evaluate(() => document.getElementById('presentation-on')?.click())]);
    await h.wait(800);
    await p.evaluate(() => window.openSettings?.());
    const rows = () => p.evaluate(() => [...new Set([...document.querySelectorAll('#chat-list li[data-chat]')].map((l) => /** @type {HTMLElement} */ (l).dataset.chat))].sort().join());
    check('on: only the others are in the list', (await rows()) === 'anna,ben,g:fine', await rows());
    check('… and no hidden name anywhere, in Setup neither', (await leaks()).length === 0, await leaks());

    // What arrives later
    await h.push({ type: 'routines', machine: 'desk', routines: [{ id: 'r1', botId: 'secret', name: 'Geheim routine', enabled: true }, { id: 'r2', botId: 'anna', name: 'Open routine', enabled: true }] });
    await h.push({ type: 'jobs', machine: 'desk', jobs: [{ id: 'j1', from: { machine: 'desk', botId: 'secret', chatId: 'secret' }, to: { machine: 'desk', botId: 'anna', chatId: 'anna' }, text: 'Geheim job', ts: at, state: 'running' }] });
    await h.push({ type: 'assistant', machine: 'desk', chatId: 'secret', entry: { id: 's2', role: 'assistant', botId: 'secret', text: 'Geheim news', ts: '2026-12-02T10:00:00Z' } });
    await h.wait(300);
    const kept = await p.evaluate(() => ({ routines: window.state.routines.map((r) => r.id), last: 'secret' in window.state.last, cache: Object.keys(localStorage).filter((k) => k.startsWith('openfolk-list')).length }));
    check('later frames of hidden bots do not count', kept.routines.join() === 'r2' && !kept.last && (await leaks()).length === 0, [kept, await leaks()]);

    // Saving a bot keeps what the list of ticks does not show
    await p.evaluate(() => window.openEditor(window.bot('anna')));
    await h.wait(300);
    const ticked = await p.evaluate(() => [...document.querySelectorAll('#editor-can-message-bots input:checked')].map((c) => /** @type {HTMLInputElement} */ (c).value).sort().join());
    check('the hidden bot stays among those a bot may give jobs to', ticked === 'ben,secret', ticked);
    await p.evaluate(() => window.closeDialog(document.getElementById('editor')));
    const orders = h.sent.filter((f) => f.type === 'category_order').length;
    await p.evaluate(() => window.moveCategory('open', 0));
    check('the order of the sections is left alone', h.sent.filter((f) => f.type === 'category_order').length === orders);

    // Back through the menu behind the logo
    const end = await logoEntry();
    check('the menu behind the logo ends it', end.includes('End presentation'), end);
    await Promise.all([p.waitForNavigation(), p.click('#account-menu [data-account-action=presentation]')]);
    await h.wait(800);
    check('off: everything is back', (await rows()) === 'anna,ben,g:fine,g:mixed,p:lisa,secret,solo', await rows());
    check('… and the choice is kept for the next time', (await logoEntry()).includes('Start presentation'));
}
