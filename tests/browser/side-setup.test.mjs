// Setup has a second way in: a tab in the chat menu, last in the row (wish of the user, 2026-12-10; the bot's settings lead it since 2026-12-14). Opened
// there, Setup is a panel of the chat menu: over the chat, pinned a column next to it, on the phone a page; the chat
// stays, the chat menu's tabs stay on top. From the tab bar it is its own page as before. The icon is the same in both.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    for (const [name, width] of [['wide', 1440], ['phone', 390]]) {
        const h = await start({ context: { isMobile: false, hasTouch: false }, online: ['desk'], bots: [bot('anna', 'Anna', { machine: 'desk' })] });
        const p = h.page;
        await p.setViewportSize({ width, height: 900 });
        await h.openChat('Anna');
        await h.wait(300);
        await p.click('.pane:not([hidden]) [data-el=chat-menu]');
        await h.wait(300);
        const order = await p.evaluate(() => { const v = [...document.querySelectorAll('#side-tabs .side-tab-row .tab')].filter((b) => !b.hidden).map((b) => b.dataset.side); return `${v[0]}…${v[v.length - 1]}`; });
        check(`${name}: the bot's settings first, "Setup" last`, order === 'info…setup', order);
        check(`${name}: the same icon as the tab bar's`, await p.evaluate(() => document.querySelector('#side-tabs [data-side=setup] svg').innerHTML === document.querySelector('.tab-bar [data-tab=settings] svg').innerHTML));
        await p.click('#side-tabs [data-side=setup]');
        await h.wait(400);
        const s = await p.evaluate((name) => {
            const set = document.getElementById('settings');
            // the column itself: the element covers the window, its padding is the dimmed backdrop (2026-12-12)
            const r = set.querySelector('.settings-panel-top').getBoundingClientRect();
            return {
                dimmed: name === 'phone' || getComputedStyle(set).backgroundImage.includes('rgba(0, 0, 0, 0.45)'),
                inSide: set.classList.contains('in-side') && !set.hidden,
                tabs: Boolean(set.querySelector('.settings-panel-top > #side-tabs:not([hidden])')),
                setupOn: document.querySelector('#side-tabs [data-side=setup]').classList.contains('on'),
                chat: !document.querySelector('.pane').hidden,
                right: Math.round(r.right) === window.innerWidth,
                width: Math.round(r.width),
                tabBarSetup: document.querySelector('.tab-bar [data-tab=settings]').classList.contains('on'),
            };
        }, name);
        check(`${name}: Setup opens in the chat menu, its tabs on top, "Setup" marked`, s.inSide && s.tabs && s.setupOn, s);
        check(`${name}: the chat beside it dimmed like under the other panels`, s.dimmed, s);
        check(`${name}: at the right edge, the chat stays underneath; the tab bar keeps the chat`, s.right && s.chat && !s.tabBarSetup && (name === 'phone' ? s.width === width : s.width <= 460), s);
        // no head of its own; the tabs of its blocks right below the chat menu's tabs (2026-12-15), the search fixed below them
        check(`${name}: no search until the magnifier in the head is pressed`, await p.isHidden('#settings-search'));
        await p.click('#side-find');
        const head = await p.evaluate(() => {
            const top = document.querySelector('#settings .settings-panel-top').getBoundingClientRect();
            const blocks = document.querySelector('#settings .settings-tabs').getBoundingClientRect();
            const search = document.querySelector('#settings .settings-search');
            const r = search.getBoundingClientRect();
            const box = document.querySelector('#settings > .dialog');
            box.scrollTop = 600;
            return { bar: document.querySelector('#settings .settings-bar').getBoundingClientRect().height, blocks: Math.round(blocks.top - top.bottom), below: Math.round(r.top - blocks.bottom), shown: r.height > 0,
                fixed: Math.round(search.getBoundingClientRect().top) === Math.round(r.top), close: document.getElementById('settings-search-close').getBoundingClientRect().height };
        });
        check(`${name}: no button bar, the block tabs right below the tabs, the search below them and fixed`, head.bar === 0 && head.shown && Math.abs(head.blocks) <= 1 && head.below <= 2 && head.fixed && head.close === 0, head);
        await p.fill('#settings-search', 'keyboard');
        await h.wait(100);
        check(`${name}: the search finds`, (await p.locator('#settings-search-hits .settings-hit').first().textContent()).startsWith('Keyboard shortcuts'));
        await p.fill('#settings-search', '');
        if (name === 'phone') check('phone: a way back', await p.isVisible('#settings .settings-panel-top > .page-back'));
        // another tab of the chat menu: Setup gives way
        await p.click('#side-tabs [data-side=info]');
        await h.wait(300);
        check(`${name}: another tab closes Setup`, await p.isHidden('#settings') && await p.isVisible('#info'));
        if (name === 'wide') {
            // a click on the dimmed chat closes it, as with the other panels
            await p.click('#side-tabs [data-side=setup]');
            await h.wait(300);
            await p.mouse.click(200, 450);
            await h.wait(300);
            check('wide: a click on the backdrop closes Setup', await p.isHidden('#settings'));
            await p.click('.pane:not([hidden]) [data-el=chat-menu]');
            await h.wait(300);
            // pinned: a column of its own next to the chat
            await p.click('#side-tabs [data-side=setup]');
            await h.wait(300);
            await p.click('#side-tabs [data-side-pin]');
            await h.wait(400);
            const d = await p.evaluate(() => ({
                docked: document.querySelector('.app').classList.contains('setup-docked'),
                chatRight: Math.round(document.querySelector('.pane').getBoundingClientRect().right),
                setupLeft: Math.round(document.getElementById('settings').getBoundingClientRect().left),
            }));
            check('wide, pinned: a column next to the chat', d.docked && Math.abs(d.chatRight - d.setupLeft) <= 2, d);
            // the tab bar opens Setup's own page again
            await p.click('.tab-bar [data-tab=settings]');
            await h.wait(300);
            check('wide: the tab bar opens Setup as its own page', await p.evaluate(() => !document.getElementById('settings').classList.contains('in-side') && !document.getElementById('settings').hidden));
        }
        check(`${name}: no errors`, h.errors.length === 0, h.errors);
        await h.close();
    }
}
