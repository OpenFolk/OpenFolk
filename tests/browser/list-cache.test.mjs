// A restart draws the chat list at once from what this device saw last (list-cache.js), before the machines answer;
// their bot list then replaces it, and a preview from the cache is asked for once more. Forgetting the account on this
// device takes its cached list along. The plans' quota in the head comes from the cache too. A picture too large for
// the cache shows the circle with the initials until the bot list brings it, not the drawn figure of a bot without one.
import { bot } from './harness.mjs';

// a picture well above the cache's 60 KB, still a valid image
const BIG = 'data:image/svg+xml;base64,' + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><!--${'x'.repeat(70000)}--><rect width="8" height="8" fill="red"/></svg>`).toString('base64');

export default async function ({ start, check }) {
    const h = await start({
        botsLater: true,
        bots: [bot('pdf', 'PDF-Reader'), bot('anna', 'Anna', { avatar: BIG })],
        history: { anna: [{ id: 'a1', role: 'assistant', botId: 'anna', text: 'Report is ready', ts: '2026-11-28T10:00:00.000Z' }] },
    });
    const p = h.page;
    const names = () => p.evaluate(() => [...document.querySelectorAll('#chat-list li[data-chat]')].map((l) => l.dataset.chat).sort().join());
    check('before the first bot list: nothing cached, nothing listed', (await names()) === '');
    await h.sendBots();
    await h.push({ type: 'usage', usage: { status: 'allowed', fiveHour: { utilization: 0.2 }, sevenDay: { utilization: 0.64 }, models: [{ name: 'Fable', utilization: 0.81 }], updatedAt: '' } });
    await h.push({ type: 'account', subscription: 'max', model: 'x', version: '1', apiKeySource: 'none' });
    await h.wait(2600);
    const stored = await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('openfolk-list')));
    check('the list is kept on this device, under a name without the device key', stored.length === 1 && !stored[0].includes('test'), stored);

    // A restart: no bot list comes this time until the test sends it
    const asked = h.sent.length;
    await p.reload();
    await h.wait(300);
    check('after the restart: the chats at once, from the cache', (await names()) === 'anna,pdf', await names());
    const meter = await p.evaluate(() => (document.getElementById('plan-meter').hidden ? '' : document.getElementById('plan-meter').textContent));
    check('… the quota in the head too, with the bars of the subscription', meter === 'Wk64%Fable81%', meter);
    check('… with the last message', (await p.textContent('#chat-list li[data-chat="anna"]')).includes('Report is ready'));
    const avatar = (id) => p.evaluate((id) => {
        const a = document.querySelector(`#chat-list li[data-chat="${id}"] .avatar`);
        return a ? (a.querySelector('img') ? 'img' : a.querySelector('svg') ? 'figure' : a.textContent.trim()) : '';
    }, id);
    check('… the too large picture as the circle with the initial, not the figure', (await avatar('anna')) === 'A', await avatar('anna'));
    check('… a bot without a picture keeps its figure', (await avatar('pdf')) === 'figure', await avatar('pdf'));
    h.state.bots = [bot('pdf', 'PDF-Reader'), bot('anna', 'Anna', { avatar: BIG }), bot('carl', 'Carl')];
    await h.sendBots();
    await h.wait(300);
    check('the bot list brings the picture', (await avatar('anna')) === 'img', await avatar('anna'));
    check('the bot list replaces it', (await names()) === 'anna,carl,pdf', await names());
    const again = h.sent.slice(asked).filter((f) => f.type === 'history' && f.limit === 1).map((f) => f.chatId);
    check('a cached preview is asked for once more', again.includes('anna'), again);
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
