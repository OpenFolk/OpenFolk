// Tasks: the list icon in a chat header counts the open points of the chat's bot (a group: its members), the tab "Tasks"
// counts every bot's; the icon opens the panel with them: a page on the phone, a panel over the chat on a tablet, a
// column of its own on a wide screen that takes turns with the bot's page and the folder tree. An open point also shows
// as a card above the bot's chat; done sends the answer, drop needs none; answered points go away, the
// icons stay without a badge.
import { bot } from './harness.mjs';

const todo = (id, title, extra = {}) => ({ id, botId: 'hub', chatId: 'hub', title, steps: '1. Open **chrome://extensions**', state: 'open', createdAt: '2026-11-27T10:00:00Z', updatedAt: '2026-11-27T10:00:00Z', ...extra });

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('hub', 'Hugo', { machine: 'desk' }), bot('cloud', 'Carlo')], groups: [{ id: 'g:team', name: 'Team', members: ['hub', 'cloud'] }] });
    const p = h.page;
    const head = '#tab-tasks';
    const icon = '.pane:not([hidden]) [data-el="chat-todos"]';
    const bar = '.pane:not([hidden]) [data-el="todo-bar"]';
    const hidden = (id) => p.evaluate((id) => document.getElementById(id).hidden, id);
    const docked = () => p.evaluate(() => document.getElementById('app').classList.contains('todos-docked'));
    /** The badge's number, or null while it is hidden. */
    const badge = (sel) => p.evaluate((sel) => { const b = document.querySelector(`${sel} .badge, ${sel} .tab-badge`); return b.hidden ? null : b.textContent; }, sel);
    const pressed = async (sel) => (await p.getAttribute(sel, 'aria-pressed')) === 'true';
    const titles = () => p.evaluate(() => [...document.querySelectorAll('#todo-list .task-item')].map((c) => c.querySelector('.question-text').textContent));
    // the points in the panel are a list to tick off (2026-12-02): a row unfolds a task's steps and answer
    const item = (id) => `#todo-list .task-item[data-todo="${id}"]`;

    // ---- Phone: the icon in the list's head and in every header; the panel is a page
    check('phone: the tab "Tasks" in the tab bar, no badge without points, no strip', await p.isVisible(head) && (await badge(head)) === null && !(await p.$('#todo-strip')));
    await h.push({ type: 'todos', machine: 'desk', list: [todo('todo-a', 'Load the hub extension', { blocks: true, link: 'https://hub.example.com/ext' }), todo('todo-b', 'Enter the token'), todo('todo-c', 'Old one', { state: 'done' }), todo('todo-x', 'Carlo\'s', { botId: 'cloud', chatId: 'cloud' })] });
    await h.wait(100);
    check('the tab "Tasks" counts the open points (its page lists them)', (await badge(head)) === '3', await badge(head));
    await h.openChat('Carlo');
    // the phone shows the count on the menu button for the column
    const menu = '.pane:not([hidden]) [data-el="chat-menu"]';
    check('phone: a bot\'s header counts only its own points', await p.isVisible(menu) && (await badge(icon)) === '1' && (await badge(menu)) === '1', [await badge(icon), await badge(menu)]);
    await p.click('.pane:not([hidden]) [data-el="btn-back"]');
    await h.wait(300);
    await h.openChat('Team');
    check('phone: a group\'s header counts its members\' points', await p.isVisible(menu) && (await badge(icon)) === '3' && (await badge(menu)) === '3', [await badge(icon), await badge(menu)]);
    await p.$eval(icon, (b) => b.click());
    await h.wait(300);
    check('phone: the panel opens as a page, the icon shows it pressed, the tab not', !(await hidden('todos')) && (await p.locator('#todos-panel').boundingBox()).width >= 399 && await pressed(icon) && !(await pressed(head)));
    check('the panel lists the members\' open ones', JSON.stringify(await titles()) === '["Load the hub extension","Enter the token","Carlo\'s"]', await titles());
    await p.click(`${item('todo-a')} .ask-menu`);
    await p.click(`${item('todo-a')} [data-tool=card]`);
    await h.wait(300);
    check('phone: a tap on the chat icon closes the panel and opens the bot\'s chat', (await hidden('todos')) && ((await p.textContent('.pane:not([hidden]) [data-el="chat-name"]')) || '').startsWith('Hugo') && !(await pressed(icon)));
    check('no cards above the chat: the points are in the panel', await p.isHidden(bar) && !(await p.$(`${bar} .todo-card`)));
    await p.$eval(icon, (b) => b.click());
    await h.wait(300);
    const list = '#todo-list';
    check('a card per point', (await p.$$(`${list} .task-item .approval`)).length === 2);
    const card = await p.evaluate((sel) => {
        const c = document.querySelector(sel);
        return c && { blocks: c.querySelector('.approval-late')?.textContent, steps: c.querySelector('.todo-steps strong')?.textContent, link: c.querySelector('.todo-link')?.getAttribute('href') };
    }, item('todo-a'));
    check('a task unfolded in the panel: steps as Markdown, the link, "the job waits for it"', !!card && card.blocks === 'Hugo waits for this.' && card.steps === 'chrome://extensions' && card.link === 'https://hub.example.com/ext', card);
    await h.push({ type: 'todos', machine: 'desk', list: [todo('todo-a', 'Load the hub extension', { blocks: true, link: 'https://hub.example.com/ext' }), todo('todo-b', 'Enter the token'), todo('todo-d', 'Not needed'), todo('todo-x', 'Carlo\'s', { botId: 'cloud', chatId: 'cloud' })] });
    await h.wait(100);
    await p.click(`${item('todo-d')} .ask-menu`);
    await p.click(`${item('todo-d')} [data-tool=drop]`);
    await h.wait(100);
    const dropped = h.sent.find((f) => f.type === 'todo_resolve');
    check('drop without a reason: sent at once, the card goes', dropped && dropped.id === 'todo-d' && dropped.state === 'dropped' && dropped.answer === undefined && !(await p.$(item('todo-d'))), dropped);
    const main = () => p.$$eval(`${item('todo-a')} .todo-actions .primary`, (l) => l.map((x) => x.textContent).join());
    const before = await main();
    await p.fill(`${item('todo-a')} textarea`, 'Loaded, old one removed');
    check('one main button: "Done", with words in the field "Answer"', before === 'Done' && (await main()) === 'Answer', [before, await main()]);
    await p.click(`${item('todo-a')} .todo-actions button.primary`);
    await h.wait(100);
    const sent = h.sent.find((f) => f.type === 'todo_resolve' && f.state === 'done');
    check('done: the answer to the bot\'s machine', sent && sent.id === 'todo-a' && sent.state === 'done' && sent.answer === 'Loaded, old one removed', sent);
    check('the card goes, Hugo\'s icon counts one', !(await p.$(item('todo-a'))) && (await badge(icon)) === '1');
    check('phone: the answer leads to the chat', await hidden('todos'));
    await p.$eval(icon, (b) => b.click());
    await h.wait(300);
    await p.click('#todos [data-page-back]');
    await h.wait(300);
    check('phone: back closes the page', await hidden('todos'));

    // ---- Tablet: a panel at the right edge over the chat
    await p.setViewportSize({ width: 1100, height: 900 });
    await h.wait(300);
    await p.$eval(icon, (b) => b.click());
    await h.wait(300);
    const panel = await p.locator('#todos-panel').boundingBox();
    check('tablet: the panel at the right edge, not docked', panel && Math.round(panel.x + panel.width) === 1100 && panel.width <= 440 && !(await docked()), panel);
    const text = await p.locator('.pane:not([hidden]) [data-el="text"]').boundingBox();
    check('tablet: the chat stays visible on the left', text && text.x < panel.x, text);
    await p.keyboard.press('Escape');
    await h.wait(300);
    check('tablet: Escape closes the panel', (await hidden('todos')) && !(await pressed(head)));

    // ---- Desktop: a column of its own; the bot's page, the tree and the points take turns
    await p.setViewportSize({ width: 1900, height: 900 });
    await h.wait(300);
    await p.$eval(icon, (b) => b.click());
    await h.wait(300);
    // pinned, the points are a column of their own (side.js); unpinned a panel over the chat as on a tablet
    await p.click('#todos .side-pin');
    await h.wait(300);
    const column = await p.locator('#todos-panel').boundingBox();
    const messages = await p.locator('.pane:not([hidden]) [data-el="messages"]').first().boundingBox();
    check('desktop: the chat\'s icon docks its bot\'s points as a column right of the chat', await docked() && column && messages && messages.x + messages.width <= column.x + 2
        && await pressed(icon) && JSON.stringify(await titles()) === '["Enter the token"]', { column, messages });
    await p.focus('.pane:not([hidden]) [data-el="text"]');
    await p.keyboard.press('Escape');
    await h.wait(200);
    check('desktop: Escape from the chat leaves the column', !(await hidden('todos')));
    await p.$eval(icon, (b) => b.click());
    await h.wait(300);
    check('desktop: a second tap on the icon closes the column', (await hidden('todos')) && !(await docked()) && !(await pressed(icon)));
    await p.$eval(icon, (b) => b.click());
    await h.wait(300);
    await p.evaluate(() => openTitlePage());
    await h.wait(300);
    check('desktop: the bot\'s page takes the column, the points leave', (await hidden('todos')) && !(await hidden('info')));
    await p.$eval(icon, (b) => b.click());
    await h.wait(300);
    check('desktop: the points take the column back, the page leaves', !(await hidden('todos')) && (await hidden('info')));
    await p.$eval('.pane:not([hidden]) [data-el="chat-files"]', (b) => b.click());
    await h.wait(300);
    check('desktop: the tree takes the column, the points leave', (await hidden('todos')) && !(await hidden('files')));
    await p.$eval(icon, (b) => b.click());
    await h.wait(300);
    check('desktop: the points take the column back, the tree leaves', !(await hidden('todos')) && (await hidden('files')));
    await h.push({ type: 'todos', machine: 'desk', list: [] });
    await h.wait(100);
    check('nothing open: the icons stay without a badge, the panel says so, no cards', await p.isVisible(head) && (await badge(head)) === null && !(await p.$eval(icon, (b) => b.hidden)) && (await badge(icon)) === null
        && ((await p.textContent('#todo-list')) || '').includes('No open tasks.') && await p.isHidden(bar));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
