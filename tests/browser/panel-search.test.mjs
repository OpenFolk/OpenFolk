// The search first in the panels of the chat menu (wishes of the user, 2026-12-10): the bot's page has one at its top
// that finds headings, fields, facts and routines like the search of Setup; the panel "Tasks" filters its tasks as one
// types, the done block unfolded when it has a hit; Setup there looks like the other panels (head, search field).
import { bot } from './harness.mjs';

const blocks = [
    { name: 'High', done: false, tasks: [{ key: '#65', line: 17, checked: false, num: 65, title: 'Parallel work in one folder' }] },
    { name: 'Medium', done: false, tasks: [{ key: '#26', line: 22, checked: false, num: 26, title: 'Thin profiles' }] },
    { name: 'Done', done: true, tasks: [{ key: '#3', line: 30, checked: true, num: 3, title: 'Dark mode' }] },
];

export default async function ({ start, check }) {
    const h = await start({ context: { isMobile: false, hasTouch: false }, online: ['desk'], bots: [bot('anna', 'Anna', { machine: 'desk' })] });
    const p = h.page;
    await p.setViewportSize({ width: 1440, height: 900 });
    await h.openChat('Anna');
    await h.wait(300);
    await p.click('.pane:not([hidden]) [data-el=chat-menu]');
    await h.wait(300);

    // the bot's page: the search above the picture, a hit scrolls to its place
    await p.click('#side-tabs [data-side=info]');
    await h.wait(300);
    const order = await p.evaluate(() => {
        const f = document.getElementById('info-find').getBoundingClientRect();
        const a = document.getElementById('info-avatar').getBoundingClientRect();
        return f.height > 0 && f.bottom <= a.top;
    });
    check('the bot\'s page: the search above the picture', order);
    await p.fill('#info-find', 'routines');
    await h.wait(200);
    const hits = await p.locator('#info-find-hits .settings-hit:not(.none)').allTextContents();
    check('… finds the block of the routines', hits.some((x) => x.startsWith('Routines')), hits);
    await p.keyboard.press('Enter');
    await h.wait(300);
    check('… Enter goes there and lights it up, the field empties', await p.evaluate(() => document.querySelector('#info .settings-found')?.textContent === 'Routines' && document.getElementById('info-find').value === ''));

    // the panel "Tasks": the search filters
    await p.click('#side-tabs [data-side=todos]');
    await h.wait(300);
    await h.push({ type: 'tasks', machine: 'desk', botId: 'anna', file: 'tasks.md', mtime: '2026-11-29T08:00:00Z', blocks, pending: [] });
    await h.wait(200);
    const shown = () => p.evaluate(() => [...document.querySelectorAll('#todo-list .task-block')].map((b) => `${b.querySelector('.task-block-name').textContent}:${b.querySelectorAll('.task-item').length}`).join());
    check('Tasks: all blocks without a search', await shown() === 'High:1,Medium:1,Done:0', await shown());
    check('… the search first, right below the tabs', await p.evaluate(() => {
        const s = document.getElementById('todos-search').getBoundingClientRect();
        const l = document.getElementById('todo-list').getBoundingClientRect();
        return s.height > 0 && s.bottom <= l.top;
    }));
    await p.fill('#todos-search', 'profiles');
    await h.wait(200);
    check('… a word shows only the block with the hit', await shown() === 'Medium:1', await shown());
    await p.fill('#todos-search', 'dark');
    await h.wait(200);
    check('… a done task is found, its block unfolded', await shown() === 'Done:1', await shown());
    await p.fill('#todos-search', 'nothing like it');
    await h.wait(200);
    check('… no hit: a line says so', (await p.textContent('#todo-list')).includes('Nothing found.'));
    await p.fill('#todos-search', '');
    await h.wait(200);
    check('… emptied: everything again', await shown() === 'High:1,Medium:1,Done:0', await shown());

    // Setup there: the same width, head and search field as the other panels
    const look = async (view, sel) => {
        await p.click(`#side-tabs [data-side=${view}]`);
        await h.wait(300);
        return p.evaluate((sel) => {
            const head = [...document.querySelectorAll('#side-tabs .side-head')].find((x) => x.getBoundingClientRect().width)?.getBoundingClientRect();
            const inp = document.querySelector(sel);
            const r = inp.getBoundingClientRect();
            const cs = getComputedStyle(inp);
            return { headW: Math.round(head?.width || 0), y: Math.round(r.y), h: Math.round(r.height), bg: cs.backgroundColor, radius: cs.borderRadius };
        }, sel);
    };
    const files = await look('files', '#files-search');
    const setup = await look('setup', '#settings-search');
    check('Setup: head and search field like the other panels', Math.abs(files.headW - setup.headW) <= 1 && Math.abs(files.y - setup.y) <= 1 && files.h === setup.h && files.bg === setup.bg && files.radius === setup.radius, { files, setup });
    check('no errors', h.errors.length === 0, h.errors);
}
