// A bot that needs the user in its browser writes [Open the browser](#browser): a tap opens the chat menu on that bot's
// browser instead of a new tab. An approval card of the browser tool has "Show the browser" next to its buttons
// (wishes of the user, 2026-12-06). In the desktop app on the bot's own computer the link brings the bot's browser to
// the front as a window instead (2026-12-08).
import { bot } from './harness.mjs';

const ELECTRON = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) OpenFolk/1.2.0 Chrome/140.0.0.0 Electron/44.7.0 Safari/537.36';
const desktop = (names) => `Object.defineProperty(navigator, 'userAgent', { get: () => '${ELECTRON}' });
    window.openfolkDesktop = { machineNames: async () => ${JSON.stringify(names)} };`;
const LINK = '.pane:not([hidden]) .bubble.bot a[href="#browser"]';

export default async function ({ start, check }) {
    const h = await start({
        online: ['desk'],
        bots: [bot('skool', 'Skool Sven', { machine: 'desk' })],
        history: { skool: [{ id: 'm1', role: 'assistant', botId: 'skool', text: 'Please sign in to GitHub: [Open the browser](#browser)', ts: new Date().toISOString() }] },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1440, height: 900 });
    await h.openChat('Skool');
    await h.wait(300);
    const link = '.pane:not([hidden]) .bubble.bot a[href="#browser"]';
    check('the link shows in the message, marked with its bot', (await p.getAttribute(link, 'data-browser-bot')) === 'skool');

    const pages = p.context().pages().length;
    await p.click(link);
    await h.wait(200);
    check('a tap opens the chat menu on the bot\'s browser', !(await p.$eval('#browser', (n) => n.hidden)));
    check('… and asks the bot\'s machine for the view', h.sent.some((f) => f.type === 'browser_view_open' && f.botId === 'skool' && f.machine === 'desk'));
    check('no new tab opened', p.context().pages().length === pages);
    check('the tab "Tools" and in it "Browser" are marked', (await p.$$eval('#side-tabs [data-side][aria-pressed=true], #side-tools [aria-pressed=true]', (n) => n.map((b) => b.dataset.side || b.dataset.tool))).join() === 'tools,browser');

    // an approval card of the browser tool
    await p.keyboard.press('Escape');
    await h.wait(150);
    check('Escape closes the panel', await p.$eval('#browser', (n) => n.hidden));
    await h.push({ type: 'approval', machine: 'desk', approval: { id: 'ap1', chatId: 'skool', botId: 'skool', kind: 'tool', tool: 'mcp__playwright__browser_click', summary: 'playwright › browser_click – Sign in', detail: '', ts: new Date().toISOString(), rememberable: true } });
    await h.wait(150);
    check('the browser tool\'s card offers "Show the browser"', await p.isVisible('.approval .approval-browser'));
    await p.click('.approval .approval-browser');
    await h.wait(150);
    check('… which opens the browser, the card stays unanswered', !(await p.$eval('#browser', (n) => n.hidden)) && !h.sent.some((f) => f.type === 'approval_reply'));

    await h.push({ type: 'approval', machine: 'desk', approval: { id: 'ap2', chatId: 'skool', botId: 'skool', kind: 'tool', tool: 'Bash', summary: 'Run npm test', detail: '', ts: new Date().toISOString() } });
    await h.wait(150);
    check('another tool\'s card has no such button', !(await p.$('.approval[data-approval="ap2"] .approval-browser')));

    // ---- The desktop app on the bot's computer: a window in front
    const history = { skool: [{ id: 'm1', role: 'assistant', botId: 'skool', text: '[Open the browser](#browser)', ts: new Date().toISOString() }], cloud: [{ id: 'm2', role: 'assistant', botId: 'cloud', text: '[Open the browser](#browser)', ts: new Date().toISOString() }] };
    const d = await start({ online: ['desk', 'laptop'], bots: [bot('skool', 'Skool Sven', { machine: 'desk' }), bot('cloud', 'Cloud Carlo', { machine: 'laptop' })], history, before: desktop(['desk']) });
    const q = d.page;
    await q.setViewportSize({ width: 1440, height: 900 });
    await q.evaluate(() => openChat('skool'));
    await d.wait(300);
    d.sent.length = 0;
    await q.click(LINK);
    await d.wait(200);
    check('desktop app here: the machine is asked for the window', d.sent.some((f) => f.type === 'browser_show' && f.botId === 'skool' && f.machine === 'desk'), d.sent);
    check('… no view in the chat menu', await q.$eval('#browser', (n) => n.hidden) && !d.sent.some((f) => f.type === 'browser_view_open'));
    await d.push({ type: 'browser_shown', machine: 'desk', botId: 'skool', window: true });
    await d.wait(200);
    check('in front: says so', (await q.textContent('#toast')).includes('in front'), await q.textContent('#toast'));
    await q.click(LINK);
    await d.wait(200);
    await d.push({ type: 'browser_shown', machine: 'desk', botId: 'skool', window: false });
    await d.wait(300);
    check('no window possible: the view instead', !(await q.$eval('#browser', (n) => n.hidden)) && d.sent.some((f) => f.type === 'browser_view_open' && f.botId === 'skool'));
    await q.keyboard.press('Escape');
    await d.wait(150);
    await q.click(LINK);
    await d.wait(200);
    await d.push({ type: 'error', machine: 'desk', request: 'browser_show', message: 'The bots’ browser is off on this machine.' });
    await d.wait(200);
    check('refused: the reason, no view', (await q.textContent('#toast')).includes('is off') && await q.$eval('#browser', (n) => n.hidden));
    await q.evaluate(() => openChat('cloud'));
    await d.wait(300);
    d.sent.length = 0;
    await q.click(LINK);
    await d.wait(200);
    check('a bot on another computer: the view as before', d.sent.some((f) => f.type === 'browser_view_open' && f.botId === 'cloud') && !d.sent.some((f) => f.type === 'browser_show'));
    check('no script errors', d.errors.length === 0, d.errors);
    await d.close();
}
