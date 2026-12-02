// The line under a bot's name in the chat's head: while it works what it does, once done "Done" with the time of its
// last message and the last thing it did.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('anna', 'Anna')], context: { isMobile: false, hasTouch: false } });
    const p = h.page;
    await p.setViewportSize({ width: 1300, height: 700 });
    await h.openChat('Anna');
    await h.wait(200);
    const sub = () => p.textContent('.pane:not([hidden]) [data-el=chat-sub]');
    check('no message yet: no line', (await sub()) === '', await sub());
    await h.push({ type: 'state', machine: 'desk', botId: 'anna', state: 'thinking', chatId: 'anna', activity: 'Running npm test' });
    await h.wait(200);
    check('working: what it does', (await sub()) === 'Running npm test', await sub());
    await h.push({ type: 'done', machine: 'desk', chatId: 'anna', botId: 'anna', entry: { id: 'e1', role: 'assistant', botId: 'anna', text: 'All green', ts: new Date().toISOString() } });
    await h.push({ type: 'state', machine: 'desk', botId: 'anna', state: 'idle', chatId: 'anna' });
    await h.wait(200);
    check('done: the time and the last thing it did', /^Done \S.* · last: Running npm test$/.test(await sub()), await sub());
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
