// The notification settings: kinds grouped by people, bots and machines, three levels, one row for everything a bot
// needs the user for, and the muted chats with their way back.
import { bot } from './harness.mjs';

const KINDS = { done: 'normal', routine: 'quiet', approval: 'high', awake: 'off', limit: 'normal', message: 'normal', handover: 'off' };

export default async function ({ start, check }) {
    const h = await start({
        bots: [{ ...bot('anna', 'Anna'), muted: true }, bot('ben', 'Ben')],
        onSend: async (f, _push, _z, reply) => {
            if (f.type === 'auth' || f.type === 'people') await reply({ type: 'people', machine: 'desk', list: [{ id: 'lisa', name: 'Lisa', admin: false }], chats: [{ id: 'lisa', muted: true, updatedAt: '2026-12-01T00:00:00Z' }] });
        },
    });
    const p = h.page;
    const read = () => p.evaluate(() => ({
        groups: [...document.querySelectorAll('#push-kinds .push-group')].map((g) => g.textContent),
        rows: Object.fromEntries([...document.querySelectorAll('#push-kinds select')].map((s) => [s.id.replace('push-kind-', ''), /** @type {HTMLSelectElement} */ (s).value])),
        levels: [.../** @type {HTMLSelectElement} */ (document.querySelector('#push-kinds select')).options].map((o) => o.value),
    }));
    await p.evaluate(() => window.openSettings());
    await h.push({ type: 'push_settings', machine: 'desk', settings: { kinds: KINDS, updatedAt: '2026-12-01T00:00:00Z' } });
    await h.wait(200);

    const all = await read();
    check('people, bots and machines apart, people first', all.groups.join() === 'People,Bots,Machines and plan', all.groups);
    check('three levels', all.levels.join() === 'off,quiet,on', all.levels);
    check('normal and high are "On"; kinds set apart show the louder one', JSON.stringify(all.rows) === JSON.stringify({ message: 'on', approval: 'on', done: 'on', routine: 'quiet', awake: 'off', limit: 'on' }), all.rows);

    const sent = () => h.sent.findLast((f) => f.type === 'push_settings')?.kinds;
    await p.selectOption('#push-kind-approval', 'quiet');
    check('a bot needs you: approval and hand-over together', JSON.stringify(sent()) === JSON.stringify({ approval: 'quiet', handover: 'quiet' }), sent());
    await p.selectOption('#push-kind-approval', 'on');
    check('… and "On" keeps them urgent', JSON.stringify(sent()) === JSON.stringify({ approval: 'high', handover: 'high' }), sent());
    await p.selectOption('#push-kind-message', 'off');
    check('messages from people on their own', JSON.stringify(sent()) === JSON.stringify({ message: 'off' }), sent());

    const muted = () => p.evaluate(() => [...document.querySelectorAll('#push-muted li')].map((l) => l.querySelector('span')?.textContent));
    check('the muted chats, with people too', (await muted()).join() === 'Lisa,Anna', await muted());
    await p.click('#push-muted [data-chat="p:lisa"]');
    const unmute = h.sent.findLast((f) => f.type === 'mute');
    check('one tap notifies again', unmute?.chatId === 'p:lisa' && unmute.on === false && (await muted()).join() === 'Anna', [unmute, await muted()]);
    await p.click('#push-muted [data-chat="anna"]');
    check('none muted: the row is gone', await p.evaluate(() => document.getElementById('push-muted-row')?.hidden));

    // A backend from before chats with people reports neither kind
    const { message: _m, handover: _h, ...older } = KINDS;
    await h.push({ type: 'push_settings', machine: 'desk', settings: { kinds: older, updatedAt: '2027-12-01T00:00:00Z' } });
    await h.wait(100);
    await p.selectOption('#push-kind-approval', 'off');
    check('an older backend: no row for people, only kinds it knows', !('message' in (await read()).rows) && JSON.stringify(sent()) === '{"approval":"off"}', [await read(), sent()]);
}
