// The desktop app: a double click on a conversation's tab makes its name a field in the tab, no dialog; Enter saves,
// Escape keeps the old name. Since 2026-12-10 the browser with a mouse too (wish of the user); a touch screen keeps the
// long press and the menu.
import { bot } from './harness.mjs';

/** Runs in the page before the app: the user agent of the Electron shell. */
function electronAgent() {
    Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) OpenFolk/0.9.0 Chrome/140.0.0.0 Electron/44.7.0 Safari/537.36' });
}

const BOTS = () => [bot('skool', 'Skool Sven', { conversations: [{ id: 'aa11', title: 'Webstore release', createdAt: '' }] })];
const TAB = '.pane:not([hidden]) .conv-tab[data-chat="skool~aa11"]';

export default async function ({ start, check }) {
    const h = await start({ bots: BOTS(), before: electronAgent, context: { isMobile: false, hasTouch: false } });
    const p = h.page;
    await p.setViewportSize({ width: 1440, height: 800 });
    await h.wait(200);
    await h.openChat('Skool');
    await p.dblclick(TAB);
    await h.wait(100);
    check('desktop: a double click turns the name into a field in the tab, no dialog', await p.isVisible(`${TAB} input.conv-rename`)
        && (await p.inputValue(`${TAB} input.conv-rename`)) === 'Webstore release' && await p.isHidden('#text-dialog'));
    const w = await p.$eval(`${TAB} input.conv-rename`, (f) => ({ field: f.getBoundingClientRect().width, text: f.scrollWidth }));
    check('the field shows the whole name', w.field >= w.text - 2 && w.field > 100, w);
    await p.keyboard.press('Escape');
    await h.wait(100);
    check('Escape keeps the old name, nothing sent', (await p.textContent(TAB)).startsWith('Webstore release') && !h.sent.some((f) => f.type === 'conversation_rename'));
    await p.dblclick(TAB);
    await h.wait(100);
    await p.keyboard.press('Control+A');
    await p.keyboard.type('Release 3.2');
    await p.keyboard.press('Enter');
    await h.wait(200);
    const sent = h.sent.find((f) => f.type === 'conversation_rename');
    check('Enter saves: the tab shows it, the bot\'s machine gets it', sent && sent.chatId === 'skool~aa11' && sent.title === 'Release 3.2'
        && (await p.textContent(TAB)).startsWith('Release 3.2') && !(await p.$(`${TAB} input`)), sent);
    await p.dblclick('.pane:not([hidden]) .conv-tab[data-chat="skool"]');
    await h.wait(100);
    check('the main chat\'s tab has no name to change', !(await p.$('.pane:not([hidden]) .conv-tab input')));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();

    const web = await start({ bots: BOTS(), context: { isMobile: false, hasTouch: false } });
    await web.page.setViewportSize({ width: 1440, height: 800 });
    await web.wait(200);
    await web.openChat('Skool');
    await web.page.dblclick(TAB);
    await web.wait(100);
    check('browser with a mouse: a double click renames too', Boolean(await web.page.$(`${TAB} input`)));
    await web.close();
}
