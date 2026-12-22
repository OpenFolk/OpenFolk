// The bot's page is the same whichever of its chats it is opened from, the main chat or a further one (wish of the
// user, 2026-12-10): the same entries, the same danger zone. Deleting a further chat is no longer in its tab's menu (wish of the user,
// 2026-12-20); a closed one is deleted on the bot's page.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('skool', 'Skool Sven', { machine: 'desk', conversations: [{ id: 'aa11', title: 'Release', createdAt: '' }] })],
        context: { isMobile: false, hasTouch: false },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1440, height: 900 });
    const page = async (chatId) => {
        await p.evaluate((id) => { closeDialog(el.info); openInfo(id); }, chatId);
        await h.wait(300);
        return p.evaluate(() => [...document.querySelectorAll('#info-actions [data-action], #info-danger [data-action]')].map((k) => k.dataset.action).join(' '));
    };
    const main = await page('skool');
    const further = await page('skool~aa11');
    check('the same entries from the main chat and from a further chat', main === further && main.includes('delete') && !further.includes('conversation_delete'), { main, further });

    await p.evaluate(() => { closeDialog(el.info); openChat('skool~aa11'); });
    await h.wait(300);
    await p.locator('.pane:not([hidden]) .conv-tab[data-chat="skool~aa11"]').click({ button: 'right' });
    await h.wait(150);
    check('the tab of a further chat offers no deleting', await p.locator('#row-menu [data-action="close"]').count() === 1 && await p.locator('#row-menu [data-action="delete"]').count() === 0);
    await p.keyboard.press('Escape');
    await p.mouse.click(700, 500);
    await h.wait(100);
    await p.locator('.pane:not([hidden]) .conv-tab[data-chat="skool"]').click({ button: 'right' });
    await h.wait(150);
    check('… nor does the main chat\'s tab', await p.locator('#row-menu [data-action="delete"]').count() === 0);
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
