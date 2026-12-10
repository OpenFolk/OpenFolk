// A chat into the IDE of its machine (wish of the user, 2026-12-10): an entry in the tab's menu and in the list's menu,
// no button on the row (removed again the same day), only when the machine has an IDE set up (its backend offers 'ide') and the
// chat runs on Claude. Each asks first, then sends vscode_show.
import { bot } from './harness.mjs';

const BOTS = () => [
    bot('skool', 'Skool Sven', { conversations: [{ id: 'aa11', title: 'Release', createdAt: '' }] }),
    bot('codex', 'Codex Carl', { model: 'codex:gpt-5.5', conversations: [{ id: 'cc33', title: 'Port', createdAt: '' }] }),
];

export default async function ({ start, check }) {
    const h = await start({ context: { isMobile: false, hasTouch: false }, bots: BOTS() });
    const p = h.page;
    await p.setViewportSize({ width: 1400, height: 800 });
    await h.openChat('Skool');
    await h.wait(300);
    const closeMenu = async () => { await p.evaluate(() => { document.getElementById('row-menu').hidden = true; }); await h.wait(100); };
    const confirm = async () => { await p.locator('.overlay.ask button[type=submit]').last().click(); await h.wait(200); };
    const tabMenu = async (chat) => {
        await p.locator(`.conv-tab[data-chat="${chat}"]`).first().click({ button: 'right' });
        await h.wait(150);
        const items = await p.locator('#row-menu button').allTextContents();
        await closeMenu();
        return items;
    };
    const rowButtons = (chat) => p.locator(`.chat-list li.sub[data-chat="${chat}"] .row-ide`).count();

    // no IDE set up: nothing offered
    check('without an IDE: not in the tab menu', !(await tabMenu('skool~aa11')).some((x) => x.includes('IDE')));
    

    await h.push({ type: 'backend_status', machine: 'desk', handover: ['ide', 'terminal'], ide: 'Cursor' });
    await h.wait(300);
    const items = await tabMenu('skool~aa11');
    check('with an IDE: "Open this chat in Cursor" in the tab menu', items.includes('Open this chat in Cursor'), items);
    check('… also for the main chat', (await tabMenu('skool')).includes('Open this chat in Cursor'));
    check('no button on the row for it', await rowButtons('skool~aa11') === 0);

    // the row's menu (right click in the list)
    await p.locator('.chat-list li.sub[data-chat="skool~aa11"]').click({ button: 'right' });
    await h.wait(150);
    const rowItems = await p.locator('#row-menu button').allTextContents();
    check('the list menu has it too', rowItems.includes('Open this chat in Cursor'), rowItems);
    await p.locator('#row-menu [data-action=ide]').click();
    await h.wait(200);
    await confirm();
    const fromMenu = h.sent.filter((f) => f.type === 'vscode_show');
    check('the list menu asks, then sends vscode_show', fromMenu.length === 1 && fromMenu[0].chatId === 'skool~aa11' && fromMenu[0].target === 'ide', fromMenu);
}
