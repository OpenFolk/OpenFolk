// The open chat's tab is in sight however the chat was opened: straight from the list, a second time after leaving it, back
// from a group, and when further tabs arrive after it was opened (report of the user, 2026-12-29). Where the user
// scrolled the row it stays while the same chat is open.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const chats = (n) => Array.from({ length: n }, (_, i) => ({ id: `c${i}0`, title: `Topic number ${i}`, createdAt: '' }));
    const last = 'anna~c70';
    for (const wide of [false, true]) {
        const at = wide ? 'desktop' : 'phone';
        const h = await start({
            bots: [bot('anna', 'Anna', { conversations: chats(8) }), bot('otto', 'Otto')],
            groups: [{ id: 'team', name: 'Team', members: ['anna', 'otto'], createdAt: '', updatedAt: '' }],
            ...(wide ? { context: { isMobile: false, hasTouch: false } } : {}),
        });
        const p = h.page;
        if (wide) await p.setViewportSize({ width: 1100, height: 800 });
        const where = () => p.evaluate(() => {
            const nav = activePane().el.convTabs, on = nav.querySelector('.on');
            if (!on) return { ok: false, on: null };
            const a = nav.getBoundingClientRect(), b = on.getBoundingClientRect();
            return { ok: a.width > 0 && b.left >= a.left - 1 && b.right <= a.right + 1, chat: on.dataset.chat, left: Math.round(nav.scrollLeft), max: nav.scrollWidth - nav.clientWidth };
        });
        const jump = async (id) => { await p.evaluate((x) => openChat(x), id); await h.wait(350); };
        const leave = async () => { await p.evaluate(() => closeChat()); await h.wait(400); };

        await jump(last);
        let w = await where();
        check(`${at}: opened directly, its tab is in sight`, w.ok && w.chat === last && w.max > 0, w);
        await leave();
        check(`${at}: the chat is left`, await p.evaluate(() => !activePane().chatId));
        await jump(last);
        w = await where();
        check(`${at}: left and opened again`, w.ok && w.chat === last, w);
        await jump('g:team');
        await jump(last);
        w = await where();
        check(`${at}: back from a group`, w.ok && w.chat === last, w);
        await p.evaluate(() => { activePane().el.convTabs.scrollLeft = 0; });
        await h.push({ type: 'state', machine: 'desk', botId: 'anna~c20', state: 'thinking', chatId: 'anna~c20' });
        await h.wait(150);
        w = await where();
        check(`${at}: scrolled away by hand, a status frame leaves it there`, w.left === 0, w);
        check(`${at}: no page errors`, h.errors.length === 0, h.errors);
        await h.close();
    }

    // the list from memory or a first frame knew fewer chats: the tabs that come later push the open one out
    const h = await start({ bots: [bot('anna', 'Anna', { conversations: chats(8).slice(7) }), bot('otto', 'Otto')] });
    const p = h.page;
    await p.evaluate((x) => openChat(x), last);
    await h.wait(300);
    await p.evaluate((all) => { state.bots.find((b) => b.id === 'anna').conversations = all; renderConversationTabs(activePane()); }, chats(8));
    await h.wait(150);
    const late = await p.evaluate(() => { const nav = activePane().el.convTabs, a = nav.getBoundingClientRect(), b = nav.querySelector('.on').getBoundingClientRect(); return { ok: b.left >= a.left - 1 && b.right <= a.right + 1, left: nav.scrollLeft }; });
    check('tabs that arrive later: the open one stays in sight', late.ok, late);
    await h.close();
}
