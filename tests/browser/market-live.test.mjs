// The open marketplace (webapp/js/market-live.js): the service's agents in place of the examples, a code, hiring with
// the package preview, booking with the checkout as a link and a new look on coming back; closed or out of reach the
// examples as before; in the iOS and Android apps no price, no booking and no link to one.
import { bot } from './harness.mjs';

const text = (role) => ({ category: 'Research', role, headline: 'I find it.', letter: ['Hello <img src=x onerror="window.__pwned=1">'], tasks: ['Search'], needs: [['A question', 'to start']], tools: ['Browser'] });
const agent = (slug, name, more = {}) => ({
    slug, id: `openfolk/${slug}`, name, version: '1.0.0', avatar: '', publisher: 'OpenFolk', license: 'X', engines: ['claude'], price: null,
    de: text(`${name} auf Deutsch`), en: text(`${name} in English`), access: { granted: false }, ...more,
});
const preview = {
    stagingId: '0123456789abcdef', id: 'openfolk/research', url: 'market:research', ref: '1.0.0', commit: 'abcdef1234567', tags: [], name: 'Rudolf', role: 'Researches', tone: '', avatar: '',
    publisher: { name: 'OpenFolk' }, license: 'X', engines: { recommended: 'claude', supported: ['claude'] }, approval: 'write', approvalDefault: 'write', foreign: true,
    knowledge: [], routines: [], secrets: [], skills: [], mcp: [], permissions: {}, activeConfig: [], installScripts: [], folder: 'C:/bots/research',
};

export default async function ({ start, check }) {
    const view = { state: 'closed', can: { redeem: true, buy: true }, groups: [], agents: [], web: 'https://market.example' };
    let up = true;
    const listed = () => (up ? { type: 'market_listed', machine: 'desk', ok: true, view } : { type: 'market_listed', machine: 'desk', ok: false, message: 'down' });
    const onSend = async (f, push) => {
        if (f.type === 'market') await push(listed());
        if (f.type === 'market_redeem') {
            if (f.code !== 'OF-GOOD') return push({ type: 'market_redeemed', machine: 'desk', ok: false, message: 'There is no such code.' });
            view.groups = ['Masterclass'];
            view.agents[0].access = { granted: true, source: 'code', group: 'Masterclass', until: '2027-06-30T00:00:00Z' };
            await push({ type: 'market_redeemed', machine: 'desk', ok: true, group: 'Masterclass' });
            await push(listed());
        }
        if (f.type === 'market_preview') await push({ type: 'market_staged', machine: 'desk', agent: f.agent, ok: true, preview });
        if (f.type === 'market_checkout') await push({ type: 'market_checkout_ready', machine: 'desk', agent: f.agent, ok: true, url: 'https://checkout.example/pay' });
    };
    const open = async (o = {}) => {
        const h = await start({ bots: [bot('sara', 'Sara', { machine: 'desk' })], online: ['desk'], onSend, ...o });
        if (o.before) {
            await h.page.selectOption('#login-method', 'password');
            await h.page.fill('#login-relay', 'relay.example.com');
            await h.page.fill('#login-token', 'secret');
            await h.page.click('#login-form button[type="submit"]');
            await h.wait(400);
        }
        await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', updatedAt: new Date().toISOString() } });
        await h.push({ type: 'backend_status', machine: 'desk', since: new Date().toISOString(), changed: [], protocol: 2, minClientProtocol: 2, market: true });
        await h.page.click('[data-tab=team]');
        await h.page.click('#agents-tabs [data-agents=market]');
        await h.wait(250);
        return h;
    };
    const h = await open();
    const p = h.page;
    const page = () => p.textContent('#market-page');
    const again = async () => { await h.push(listed()); await h.wait(150); };

    check('closed: the examples as before, but the field for a code', await p.locator('.market-card').count() === 9 && (await page()).includes('Coming soon') && await p.isVisible('#market-code'));
    view.can.redeem = false;
    await again();
    check('no codes taken: no field', !(await p.$('#market-code')));
    Object.assign(view, { state: 'open', can: { redeem: true, buy: true }, agents: [agent('research', 'Rudolf'), agent('office', 'Clara', { price: { amount: 1900, currency: 'eur' } })] });
    await again();
    check('open: the agents of the service with how to get them', await p.locator('.market-card').count() === 2 && !(await page()).includes('Coming soon')
        && (await p.textContent('[data-agent=research]')).includes('With a code only') && (await p.textContent('[data-agent=office]')).includes('€19 a month plus VAT'));

    await p.fill('#market-code', 'OF-WRONG');
    await p.press('#market-code', 'Enter');
    await h.wait(200);
    check('a wrong code: said there, the code stays to correct', (await page()).includes('There is no such code.') && (await p.inputValue('#market-code')) === 'OF-WRONG');
    await p.fill('#market-code', ' OF-GOOD ');
    await p.click('.market-code button');
    await h.wait(200);
    check('a good code: the access and until when', (await p.textContent('[data-agent=research]')).includes('Open to you through Masterclass') && (await p.textContent('[data-agent=research]')).includes('until') && (await p.inputValue('#market-code')) === '');

    await p.click('[data-agent=research]');
    await h.wait(150);
    check('the CV: texts as text, no strengths', (await page()).includes('Hello <img') && !(await p.evaluate(() => window.__pwned)) && !(await page()).includes('Strengths'));
    await p.click('[data-act=hire]');
    await h.wait(300);
    check('hire: the preview, from the marketplace', await p.isVisible('#package-preview') && (await p.textContent('#package-curated')).includes('From the marketplace') && !(await p.isVisible('#package-foreign')));
    await p.click('#package-back');
    await h.wait(150);
    check('back from the preview: dropped, the CV again', h.sent.some((f) => f.type === 'package_cancel') && await p.isVisible('[data-act=hire]'));
    view.needsVersion = '9.0.0';
    await again();
    check('a machine too old for it: said, not hired', await p.isDisabled('[data-act=hire]') && (await page()).includes('Needs OpenFolk 9.0.0'));
    delete view.needsVersion;

    await p.click('#git-back');
    await p.click('[data-agent=office]');
    await h.wait(150);
    await p.click('[data-act=buy]');
    await h.wait(200);
    const link = p.locator('[data-act=pay]');
    check('booking: the checkout as a link of its own', h.sent.some((f) => f.type === 'market_checkout' && f.agent === 'office' && f.locale === 'en') && await link.getAttribute('href') === 'https://checkout.example/pay' && await link.getAttribute('rel') === 'noopener noreferrer');
    await p.evaluate(() => {
        const a = document.querySelector('[data-act=pay]');
        a.addEventListener('click', (ev) => ev.preventDefault());
        /** @type {HTMLElement} */ (a).click();
    });
    view.agents[1].access = { granted: true, source: 'subscription', until: '2027-02-01T00:00:00Z', ending: true };
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await h.wait(250);
    check('back from the checkout: asked anew, now to hire', h.sent.some((f) => f.type === 'market' && f.refresh) && await p.isVisible('[data-act=hire]') && (await page()).includes('cancelled, runs until')
        && await p.locator('a[href="https://market.example/account"]').count() === 1);

    await p.click('#git-back');
    up = false;
    await again();
    check('out of reach: the examples as before', await p.locator('.market-card').count() === 9 && (await page()).includes('Coming soon'));

    up = true;
    view.agents = [agent('office', 'Clara', { price: { amount: 1900, currency: 'eur' } })];
    const app = await open({
        secure: true,
        before: () => {
            const plugin = { secureGet: async () => ({ value: '' }), secureSet: async () => ({}), secureRemove: async () => ({}), setBadge: async () => ({}), addListener: async () => ({ remove() {} }) };
            /** @type {any} */ (window).Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', isPluginAvailable: (name) => name === 'OpenFolk', registerPlugin: () => plugin };
        },
    });
    const list = await app.page.textContent('#market-page');
    await app.page.click('[data-agent=office]');
    await app.wait(150);
    const cv = await app.page.textContent('#market-page');
    check('in the store apps: no price, no booking, no link, only where it is done', !list.includes('19') && !cv.includes('19') && cv.includes('on the PC') && !(await app.page.$('[data-act=buy]')) && await app.page.locator('#market-page a').count() === 0);
}
