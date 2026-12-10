// The accent of a bot (#62): a line in its color on its answers and its approval cards, per device and switched off in
// the settings ("A line in each bot's color on its answers").
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('pdf', 'PDF-Reader', { machine: 'desk' }), bot('anna', 'Anna', { machine: 'desk' })], history: { pdf: [{ role: 'user', text: 'Hi', ts: '2026-12-08T10:00:00Z' }, { role: 'assistant', text: 'Hello, how can I help?', ts: '2026-12-08T10:00:05Z', botId: 'pdf' }] } });
    const p = h.page;
    await p.setViewportSize({ width: 1100, height: 700 });
    await h.openChat('PDF');
    await h.wait(300);
    const line = () => p.evaluate(() => {
        const b = document.querySelector('.pane:not([hidden]) .answer .bubble.bot');
        return b ? getComputedStyle(b).boxShadow : null;
    });
    const accent = await p.evaluate(() => document.querySelector('.pane:not([hidden]) .answer')?.style.getPropertyValue('--bot-accent'));
    check('the answer carries the bot\'s accent', Boolean(accent), accent);
    check('… as a line on the left of the bubble', /inset/.test(String(await line())) || /3px 0px 0px/.test(String(await line())), await line());
    await h.push({ type: 'approval', machine: 'desk', approval: { id: 'a1', chatId: 'pdf', botId: 'pdf', kind: 'tool', tool: 'Bash', summary: 'Run', detail: 'ls', ts: new Date().toISOString() } });
    await h.wait(200);
    check('the approval card too, a wider line on its left', await p.evaluate(() => getComputedStyle(document.querySelector('.approval[data-approval=a1]')).borderLeftWidth) === '5px');
    await p.screenshot({ path: 'bot-accent-shot.png' });

    await p.click('[data-tab=settings]');
    await h.wait(200);
    check('the switch in the settings, on by default', await p.isChecked('#settings-bot-accent'));
    await p.uncheck('#settings-bot-accent');
    await h.wait(100);
    check('switched off: kept on this device', await p.evaluate(() => localStorage.getItem('openfolk-bot-accent') === 'off' && document.documentElement.dataset.botAccent === 'off'));
    await p.click('#settings .settings-bar .pane-close').catch(() => undefined);
    await h.openChat('PDF');
    await h.wait(200);
    check('… no line any more', String(await line()) === 'none', await line());
    await p.reload();
    await h.wait(500);
    check('… still off after a reload, before the first paint', await p.evaluate(() => document.documentElement.dataset.botAccent === 'off'));
    check('no errors', h.errors.length === 0, h.errors);
}
