// The things to start are the last entry of the chat list, a bar of buttons with an icon and a short label each (one
// row, as the bars at the bottom of the side panels); "Chat" asks for the bot in a menu above its button (below while a
// short list leaves no room). An empty list has it too.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('pdf', 'PDF-Reader'), bot('anna', 'Anna')] });
    const p = h.page;
    await p.setViewportSize({ width: 390, height: 844 });
    await h.wait(200);
    const last = () => p.evaluate(() => document.querySelector('#chat-list').lastElementChild?.id);
    const bar = () => p.evaluate(() => [...document.querySelectorAll('#new-bar .btn:not([hidden])')].map((b) => `${b.querySelector('svg') ? '+' : ''}${b.textContent.trim()}`));
    check('the last entry of the list: one "+ New" button', (await last()) === 'list-new' && JSON.stringify(await bar()) === '["+New"]', await bar());
    await p.click('#new-bar [data-new="menu"]');
    const items = await p.locator('#new-menu [data-new]').allTextContents();
    check('a tap: a small menu with the full names', items.join('|') === 'New chat|New bot|New group chat|New section|Machine sessions|Person', items);
    await p.click('#new-bar [data-new="menu"]');
    check('a second tap closes it', await p.isHidden('#new-menu'));
    await h.push({ type: 'state', machine: 'desk', botId: 'anna', state: 'thinking' });
    await h.wait(200);
    check('stays last when the list is drawn anew', (await last()) === 'list-new');

    const chat = '#new-bar [data-new="menu"]';
    const pick = async () => { await p.click(chat); await p.click('#new-menu [data-new="conversation"]'); await h.wait(150); };
    await pick();
    const box = await p.locator('#new-menu').boundingBox();
    const button = await p.locator(chat).boundingBox();
    // above the button where there is room, else below it: either way whole on the screen and not over the button
    const clear = box.y >= button.y + button.height || box.y + box.height <= button.y;
    check('a short list: the choice opens beside the button, on the screen', await p.isVisible('#new-menu') && clear && box.y >= 0 && box.y + box.height <= 844, { box, button });
    await p.click(chat);
    await h.wait(100);
    check('a tap on "+" closes the choice', await p.isHidden('#new-menu'));
    // a long list: the bar far down, the choice above it
    await p.evaluate(() => { document.getElementById('list-new').style.marginTop = '500px'; });
    await pick();
    const up = await p.locator('#new-menu').boundingBox();
    const down = await p.locator(chat).boundingBox();
    check('a long list: the choice opens above the button', up.y >= 0 && up.y + up.height <= down.y + 1, { up, down });
    await p.click(chat);
    await p.click('#new-bar [data-new="menu"]');
    await p.click('#new-menu [data-new="bot"]');
    await h.wait(150);
    check('"Bot" opens the editor', await p.evaluate(() => !document.getElementById('editor').hidden));
    await p.keyboard.press('Escape');
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();

    // A long list: "New" is not pinned, it comes only at the very end, above the tab pill (wish of the user, 2026-12-10)
    const many = await start({ bots: Array.from({ length: 30 }, (_, i) => bot('b' + i, 'Bot ' + i)) });
    const q = many.page;
    await q.setViewportSize({ width: 390, height: 844 });
    await many.wait(300);
    const where = () => q.evaluate(() => {
        const list = document.getElementById('chat-list');
        const n = document.getElementById('list-new').getBoundingClientRect();
        const tabs = document.getElementById('tab-bar')?.getBoundingClientRect();
        return { long: list.scrollHeight > list.clientHeight + 200, inView: n.top >= 0 && n.bottom <= window.innerHeight && (!tabs || !tabs.height || n.bottom <= tabs.top + 1) };
    });
    const top = await where();
    check('a long list: "New" not in sight at the top', top.long && !top.inView, top);
    await q.evaluate(() => { const l = document.getElementById('chat-list'); l.scrollTop = l.scrollHeight; });
    await many.wait(200);
    const end = await where();
    check('scrolled to the end: "New" in sight above the tab pill', end.inView, end);
    check('its tooltip names the shortcut for a new bot', (await q.getAttribute('#new-bar [data-new="menu"]', 'title') || '').endsWith('(Bot: Ctrl + N)'), await q.getAttribute('#new-bar [data-new="menu"]', 'title'));
    await many.close();
}
