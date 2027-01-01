// A bot's dashboard in the column next to the chat (dashboard.js): the third part of the tab "Tools", only for a bot
// that names one; the machine hands out the address, the frame loads it once and keeps it, "Reload" asks anew.
import { bot } from './harness.mjs';

// .invalid never resolves: the frame may fail to load, the test looks at what the app asked for and set
const LINK = 'https://dashboard.invalid/login/sso?token=abc.def&frame=1';

export default async function ({ start, check }) {
    const h = await start({ online: ['desk'], bots: [bot('nick', 'Dashboard Nick', { machine: 'desk', dashboard: 'https://dashboard.invalid/' }), bot('plain', 'Plain Paul', { machine: 'desk' })] });
    const p = h.page;
    await p.setViewportSize({ width: 1440, height: 900 });
    const asked = () => h.sent.filter((f) => f.type === 'dashboard_open');
    const tools = () => p.$$eval('#side-tools [data-tool]:not([hidden])', (n) => n.map((b) => b.dataset.tool));

    await h.openChat('Plain');
    await h.wait(200);
    await p.$eval('.pane:not([hidden]) [data-el=chat-settings]', (b) => b.click());
    await h.wait(200);
    await p.click('#side-tabs [data-side=tools]');
    await h.wait(200);
    check('a bot without a dashboard: terminal and browser only', (await tools()).join() === 'terminal,browser', await tools());
    // pinned, the column stays next to the chat and follows the chat that opens
    await p.click('#side-tabs [data-side-pin]');
    await h.wait(200);

    await h.openChat('Dashboard Nick');
    await h.wait(300);
    check('a bot with a dashboard: a third part', (await tools()).join() === 'terminal,browser,dashboard', await tools());
    await p.click('#side-tools [data-tool=dashboard]');
    await h.wait(200);
    check('the address is asked from the bot\'s machine, for the frame', asked().length === 1 && asked()[0].botId === 'nick' && asked()[0].machine === 'desk' && !asked()[0].external, asked());
    check('until it answers: a note, no frame', await p.isVisible('#dashboard-hint') && await p.isHidden('#dashboard-frame'));
    check('the bar names the host', (await p.textContent('#dashboard-host')) === 'dashboard.invalid');

    await h.push({ type: 'dashboard_link', machine: 'desk', botId: 'nick', url: LINK, signedIn: true });
    await h.wait(200);
    check('the frame loads the address', await p.isVisible('#dashboard-frame') && (await p.getAttribute('#dashboard-frame', 'src')) === LINK);
    check('signed in: no note', await p.isHidden('#dashboard-hint'));
    const sandbox = (await p.getAttribute('#dashboard-frame', 'sandbox')) || '';
    check('the page cannot navigate the app away and sends no referrer', sandbox.includes('allow-scripts') && !sandbox.includes('allow-top-navigation') && (await p.getAttribute('#dashboard-frame', 'referrerpolicy')) === 'no-referrer', sandbox);
    check('the row marks the part', (await p.$$eval('#side-tools .on', (n) => n.map((b) => b.dataset.tool))).join() === 'dashboard');

    // the link works once: another look must not load it again
    await p.click('#side-tools [data-tool=terminal]');
    await h.wait(200);
    await p.click('#side-tools [data-tool=dashboard]');
    await h.wait(200);
    check('coming back shows the page that is loaded, nothing is asked again', asked().length === 1 && await p.isVisible('#dashboard-frame') && (await p.getAttribute('#dashboard-frame', 'src')) === LINK, asked().length);

    await p.click('#dashboard-reload');
    await h.wait(200);
    check('"Reload" asks for a new address and empties the frame', asked().length === 2 && await p.isHidden('#dashboard-frame') && !(await p.getAttribute('#dashboard-frame', 'src')));
    await h.push({ type: 'dashboard_link', machine: 'desk', botId: 'nick', url: 'https://dashboard.invalid/', signedIn: false });
    await h.wait(200);
    check('without the secret: the page loads, a note says why nobody is signed in', await p.isVisible('#dashboard-frame') && (await p.textContent('#dashboard-hint')).includes('AUTH_SSO_SECRET'));

    // the device's own browser: a link without the frame's cookie, opened as a window
    await p.evaluate(() => { window.__opened = []; window.open = (url) => { window.__opened.push(url); return {}; }; });
    await p.click('#dashboard-external');
    await h.wait(200);
    check('"Open in the browser" asks for a link of its own', asked().length === 3 && asked()[2].external === true, asked()[2]);
    await h.push({ type: 'dashboard_link', machine: 'desk', botId: 'nick', url: 'https://dashboard.invalid/login/sso?token=x.y', signedIn: true, external: true });
    await h.wait(200);
    check('… which opens as a window, the frame stays', (await p.evaluate(() => window.__opened)).join() === 'https://dashboard.invalid/login/sso?token=x.y' && (await p.getAttribute('#dashboard-frame', 'src')) === 'https://dashboard.invalid/');
    await p.evaluate(() => { window.open = () => null; });
    await h.push({ type: 'dashboard_link', machine: 'desk', botId: 'nick', url: 'https://dashboard.invalid/login/sso?token=x.z', signedIn: true, external: true });
    await h.wait(200);
    check('a refused window: the link to tap', (await p.getAttribute('#dashboard-hint a', 'href')) === 'https://dashboard.invalid/login/sso?token=x.z');
    await h.push({ type: 'dashboard_link', machine: 'desk', botId: 'nick', url: 'javascript:alert(1)', signedIn: true });
    await h.wait(100);
    check('nothing but https reaches the frame', (await p.getAttribute('#dashboard-frame', 'src')) === 'https://dashboard.invalid/');

    await p.click('#dashboard-reload');
    await h.wait(100);
    await h.push({ type: 'error', machine: 'desk', request: 'dashboard_open', message: 'Only an admin opens a bot\'s dashboard.' });
    await h.wait(200);
    check('a refusal shows in place of the page', (await p.textContent('#dashboard-hint')).includes('Only an admin') && await p.isHidden('#dashboard-frame'));

    // the pinned column follows the chat: a bot without a dashboard shows its page, and the dashboard comes back with its bot
    await h.openChat('Plain');
    await h.wait(300);
    check('another bot\'s chat: no dashboard, the bot\'s page instead', await p.isHidden('#dashboard') && await p.isVisible('#info'));
    await h.openChat('Dashboard Nick');
    await h.wait(300);
    check('back at its bot the dashboard shows again', await p.isVisible('#dashboard') && (await tools()).join() === 'terminal,browser,dashboard', await tools());
}
