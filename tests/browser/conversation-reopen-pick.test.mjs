// With a mouse, hovering the "+" above a bot's chat shows its closed chats below it; one click brings one back, a click
// on "+" itself still starts a new chat at once (wish of the user, 2026-12-11). Without closed chats nothing shows.
import { bot } from './harness.mjs';
export default async function ({ start, check }) {
    const h = await start({
        bots: [
            bot('skool', 'Skool Sven', { conversations: [
                { id: 'aa11', title: 'Webstore release', createdAt: '' },
                { id: 'cc33', title: 'Old invoice run', createdAt: '', archived: '2026-12-01T10:00:00Z' },
                { id: 'dd44', title: 'Older import', createdAt: '', archived: '2026-11-20T10:00:00Z' },
            ] }),
            bot('mail', 'Mail Mia'),
        ],
        context: { isMobile: false, hasTouch: false },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1440, height: 800 });
    await h.wait(300);
    await h.openChat('Skool');
    await h.wait(300);
    const plus = '.pane:not([hidden]) .conv-tab.conv-new';
    const shown = () => p.evaluate(() => { const m = document.querySelector('.reopen-menu'); return !!m && !m.hidden; });
    check('no quick pick before hovering', !(await shown()));
    await p.hover(plus);
    await h.wait(100);
    check('hovering "+" shows the quick pick', await shown());
    const titles = await p.$$eval('.reopen-menu .reopen-title', (n) => n.map((x) => x.textContent));
    check('the closed chats, the most recently closed first', JSON.stringify(titles) === JSON.stringify(['Old invoice run', 'Older import']), titles);
    const pos = await p.evaluate((s) => {
        const a = document.querySelector(s).getBoundingClientRect(), m = document.querySelector('.reopen-menu').getBoundingClientRect();
        return { below: m.top >= a.bottom - 1 };
    }, plus);
    check('the quick pick lies below "+"', pos.below, pos);
    await p.click('.reopen-menu .reopen-item');
    await h.wait(200);
    const a = h.sent.findLast((f) => f.type === 'conversation_archive');
    check('a click brings the closed chat back', a && a.chatId === 'skool~cc33' && a.on === false, a);
    check('the quick pick closes after the choice', !(await shown()));
    await h.wait(200);
    // a click on "+" itself starts a new chat at once
    await p.hover(plus);
    await h.wait(100);
    await p.click(plus);
    await h.wait(200);
    check('a click on "+" starts a new chat', h.sent.some((f) => f.type === 'conversation_new' && f.botId === 'skool'));
    check('and the quick pick gives way', !(await shown()));
    // moving away closes it
    await p.hover(plus);
    await h.wait(100);
    await p.mouse.move(700, 700);
    await h.wait(400);
    check('leaving "+" closes the quick pick', !(await shown()));
    // a bot without closed chats: nothing
    await h.openChat('Mail');
    await h.wait(300);
    await p.hover(plus);
    await h.wait(100);
    check('no quick pick without closed chats', !(await shown()));
    await h.close();
}
