// The column next to the chat on a wide screen (side.js): the icons in the chat's head open a panel over the chat that
// a click beside it closes; the pin on its top pins it as a column of its own, which stays, follows the chat that
// opens and is switched by its tabs; × folds it away, a reload keeps chat, part, pin and fold. One chat at a time:
// Ctrl-click opens like a click. Narrower: overlays without the pin.
import { bot } from './harness.mjs';

const BOTS = [bot('pdf', 'PDF-Reader'), bot('anna', 'Anna')];
const columns = (page) => page.evaluate(() => getComputedStyle(document.querySelector('.app')).gridTemplateColumns.split(' ').length);
const open = (page) => page.evaluate(() => ['info', 'files', 'todos'].filter((id) => !document.getElementById(id).hidden));
const tabs = (page) => page.evaluate(() => {
    const n = document.getElementById('side-tabs');
    if (n.hidden) return '';
    return [...n.querySelectorAll('[data-side]:not([hidden])')].map((b) => (b.classList.contains('on') ? '*' : '') + b.dataset.side).join(',') + '@' + n.closest('.overlay')?.id;
});

export default async function ({ start, check }) {
    const h = await start({ bots: BOTS });
    const p = h.page;
    await p.setViewportSize({ width: 1440, height: 900 });
    await h.wait(200);
    check('no chat: no column', (await open(p)).length === 0 && (await columns(p)) === 2);
    await h.openChat('PDF');
    await h.wait(200);
    check('a chat opens without the column', (await open(p)).length === 0 && (await columns(p)) === 2);

    // ---- unpinned: a panel over the chat, a click beside it closes it
    await p.$eval('.pane:not([hidden]) [data-el=chat-settings]', (b) => b.click());
    await h.wait(200);
    check('the gear opens the bot\'s page over the chat', (await open(p)).join() === 'info' && (await columns(p)) === 2 && await p.evaluate(() => getComputedStyle(document.getElementById('info')).position === 'fixed'));
    const pin = await p.locator('#info .side-pin').boundingBox();
    const panelBox = await p.locator('#info-panel').boundingBox();
    const title = await p.locator('#info .side-title').boundingBox();
    const row = await p.locator('#info .side-tab-row').boundingBox();
    check('the pin left of the label of the panel in one row, the label "Bot", a line below', pin && title && pin.x + pin.width <= title.x + 1 && Math.abs((pin.y + pin.height / 2) - (title.y + title.height / 2)) < 4
        && (await p.textContent('#info .side-title')) === 'Bot' && await p.evaluate(() => getComputedStyle(document.querySelector('#info .side-head')).borderBottomStyle === 'solid'), { pin, title });
    check('no line below the tabs, only the one of the head', await p.evaluate(() => getComputedStyle(document.querySelector('#info .panel-top')).borderBottomStyle === 'none'));
    check('the tabs take the full width of the panel', row && panelBox && row.width > panelBox.width - 60, { row, panelBox });
    check('with the pin, not pressed, and the tabs', await p.isVisible('#info .side-pin') && (await p.getAttribute('#info .side-pin', 'aria-pressed')) === 'false' && (await tabs(p)) === 'chats,files,vault,todos,knowledge,changes,terminal,browser,*info@info', await tabs(p));
    await p.mouse.click(500, 450);
    await h.wait(200);
    check('a click beside it closes it', (await open(p)).length === 0);

    // ---- pinned: a column of its own that stays
    await p.$eval('.pane:not([hidden]) [data-el=chat-settings]', (b) => b.click());
    await h.wait(200);
    await p.click('#info .side-pin');
    await h.wait(200);
    check('the pin pins it as a third column', (await open(p)).join() === 'info' && (await columns(p)) === 3 && (await p.getAttribute('#info .side-pin', 'aria-pressed')) === 'true');
    check('no backdrop', await p.evaluate(() => getComputedStyle(document.getElementById('info')).position === 'static'));
    const box = await p.locator('#info-panel').boundingBox();
    check('the panel stands at the right edge', box && Math.round(box.x + box.width) === 1440 && box.width >= 398 && box.width <= 400, box);

    await p.fill('[data-el=text]', 'Still typing');
    await p.press('[data-el=text]', 'Enter');
    await h.wait(200);
    check('a click in the chat leaves it, the chat stays usable', (await open(p)).join() === 'info' && h.sent.some((f) => f.type === 'send' && f.chatId === 'pdf' && f.text === 'Still typing'));
    await p.press('[data-el=text]', 'Escape');
    await h.wait(100);
    check('Escape does not close the column', (await open(p)).join() === 'info');

    // ---- the tabs switch, the choice follows the chat
    await p.click('#side-tabs [data-side=files]');
    await h.wait(200);
    const tools = await p.locator('#files .panel-foot').boundingBox();
    const filesBox = await p.locator('#files-panel').boundingBox();
    check('the tools of the tree stand at the bottom of the panel', tools && filesBox && Math.abs(tools.y + tools.height - (filesBox.y + filesBox.height)) < 2, { tools, filesBox });
    const footRows = await p.evaluate(() => new Set([...document.querySelectorAll('#files .panel-foot > .btn')].map((b) => Math.round(b.getBoundingClientRect().top))).size);
    check('the bar at the bottom is one row', footRows === 1, footRows);
    check('the path in the size of a label', await p.evaluate(() => getComputedStyle(document.getElementById('files-folder')).fontSize) === '13px');
    check('the tab "Files" shows the tree in the column', (await open(p)).join() === 'files' && (await tabs(p)) === 'chats,*files,vault,todos,knowledge,changes,terminal,browser,info@files', await tabs(p));
    await h.openChat('Anna');
    await h.wait(200);
    check('another chat: the column shows its tree', (await open(p)).join() === 'files' && await p.evaluate(() => document.getElementById('files-folder').textContent === window.bot('anna').folder));
    check('one chat at a time', await p.evaluate(() => window.panes.length === 1 && document.querySelectorAll('.pane:not([hidden])').length === 1));
    await p.$eval('.pane:not([hidden]) [data-el=chat-todos]', (b) => b.click());
    await h.wait(200);
    const tabsAt = async (id) => { await p.click(`#side-tabs [data-side=${id}]`); await h.wait(200); return Math.round((await p.locator('#side-tabs').boundingBox()).y); };
    const at = [await tabsAt('info'), await tabsAt('files'), await tabsAt('changes'), await tabsAt('todos')];
    check('the tabs stand at the same height in every panel', new Set(at).size === 1, at);
    check('the list icon in the head switches to the points', (await open(p)).join() === 'todos' && (await tabs(p)) === 'chats,files,vault,*todos,knowledge,changes,terminal,browser,info@todos', await tabs(p));

    // ---- a second tap on the icon folds it away (no ×), an icon brings it back pinned
    check('no × in the heads of the panels', (await p.locator('#info .panel-head [data-close], #files .panel-head [data-close], #todos .panel-head [data-close]').count()) === 0);
    await p.$eval('.pane:not([hidden]) [data-el=chat-todos]', (b) => b.click());
    await h.wait(200);
    check('a second tap on the icon folds the column away and gives the width back', (await open(p)).length === 0 && (await columns(p)) === 2);
    await h.openChat('PDF');
    await h.wait(200);
    check('folded it stays folded in another chat', (await open(p)).length === 0);
    await p.$eval('.pane:not([hidden]) [data-el=chat-settings]', (b) => b.click());
    await h.wait(200);
    check('the gear unfolds it with the bot\'s page, still pinned', (await open(p)).join() === 'info' && (await columns(p)) === 3 && (await tabs(p)).includes('*info'));

    // ---- reload: chat and part again
    await p.click('#side-tabs [data-side=files]');
    await h.wait(200);
    await p.reload();
    await h.wait(900);
    check('after a reload the chat and its tree are back', await p.evaluate(() => window.activePane().chatId === 'pdf') && (await open(p)).join() === 'files', await open(p));

    // ---- a page takes the whole width, the column comes back after it
    await p.click('.tab-bar [data-tab="settings"]');
    await h.wait(300);
    const settings = await p.locator('#settings').boundingBox();
    check('the settings take the whole width, the column gives way', (await open(p)).length === 0 && settings && Math.round(settings.x + settings.width) === 1440, settings);
    await h.openChat('PDF');
    await h.wait(300);
    check('back in the chat the column is there again', (await open(p)).join() === 'files', await open(p));

    // ---- Ctrl-click is a click now
    await p.locator('#chat-list li', { hasText: 'Anna' }).first().click({ modifiers: ['Control'] });
    await h.wait(300);
    check('Ctrl-click opens the chat in the one pane', await p.evaluate(() => window.panes.length === 1 && window.activePane().chatId === 'anna'));

    // ---- unpinning: a panel over the chat again, which stays open
    await p.$eval('.pane:not([hidden]) [data-el=chat-settings]', (b) => b.click());
    await h.wait(200);
    await p.click('#info .side-pin');
    await h.wait(200);
    check('the pin unpins it and closes it', (await open(p)).length === 0 && (await columns(p)) === 2);
    await h.openChat('PDF');
    await h.wait(200);
    check('another chat: unpinned it does not come back by itself', (await open(p)).length === 0);

    // ---- narrower: overlays as on a tablet
    await p.setViewportSize({ width: 1100, height: 900 });
    await h.wait(300);
    check('narrower than chat and column: the column goes', (await open(p)).length === 0 && (await columns(p)) === 2);
    await p.evaluate(() => openTitlePage());
    await h.wait(200);
    check('the page of the bot is an overlay as before, with head and tabs but without the pin', await p.isVisible('#info-panel') && await p.evaluate(() => !document.querySelector('.app').classList.contains('info-docked') && getComputedStyle(document.getElementById('info')).position === 'fixed') && (await tabs(p)).includes('*info') && (await p.textContent('#info .side-title')) === 'Bot' && await p.isHidden('#info .side-pin'));
    await p.keyboard.press('Escape');
    await h.wait(100);
    check('Escape closes the overlay', !(await p.isVisible('#info-panel')));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
