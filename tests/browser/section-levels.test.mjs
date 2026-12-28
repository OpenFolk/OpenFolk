// Sections inside sections (#139): the list shows them below the one they are part of, indented, and folds them with it;
// the team map draws them as levels (lines on a wide screen, boxes in the box on a phone); the menu puts a section into
// another, makes a new one inside, and a deleted one hands its sections up.
import { bot, onDialog } from './harness.mjs';

export default async function ({ start, check }) {
    const T = '2026-12-01T00:00:00Z';
    const cat = (id, name, more = {}) => ({ id, name, createdAt: T, updatedAt: T, ...more });
    let old = false;
    const h = await start({
        bots: [
            bot('ceo', 'Cleo', { category: 'holding' }), bot('hr', 'Hanna', { category: 'staff' }), bot('md', 'Mia', { category: 'north' }),
            bot('dev', 'Dev', { category: 'team' }), bot('lone', 'Lone'),
        ],
        // "south" names a section that is gone, "x" and "y" a circle: all three count as the top level
        categories: [
            cat('team', 'Team', { parent: 'north' }), cat('north', 'North', { parent: 'holding', lead: 'md' }), cat('staff', 'Staff', { parent: 'holding', order: 0 }),
            cat('holding', 'Holding', { lead: 'ceo' }), cat('south', 'South', { parent: 'gone' }), cat('x', 'X', { parent: 'y' }), cat('y', 'Y', { parent: 'x' }),
        ],
        async onSend(f, push, state) {
            if (f.type === 'category_save') {
                const c = state.categories.find((x) => x.id === f.category.id);
                if (!c) state.categories.push(cat(f.category.name.toLowerCase(), f.category.name, { parent: f.category.parent }));
                else if (f.category.parent !== undefined && !old) c.parent = f.category.parent || undefined;
            }
            if (f.type === 'category_delete') {
                const gone = state.categories.find((c) => c.id === f.categoryId);
                state.categories = state.categories.filter((c) => c !== gone);
                for (const c of state.categories) if (c.parent === gone.id) c.parent = gone.parent;
                for (const b of state.bots) if (b.category === gone.id) delete b.category;
            }
            if (f.type.startsWith('category_')) await h.sendBots();
        },
    });
    const p = h.page;
    const sent = (type) => h.sent.filter((f) => f.type === type);
    await p.setViewportSize({ width: 1280, height: 800 });
    const list = () => p.evaluate(() => [...document.querySelectorAll('#chat-list li.section[data-category], #chat-list li[data-chat]')].map((li) => (li.dataset.chat
        ? li.dataset.chat : `[${'>'.repeat(Number(li.style.getPropertyValue('--depth') || 0))}${li.querySelector('.name').textContent}${li.querySelector('.count')?.textContent || ''}]`)).join(' '));
    const heading = (id) => p.locator(`#chat-list li.section[data-category="${id}"]`);
    const all = '[Holding] ceo [>Staff] hr [>North] md [>>Team] dev [South] [X] [Y] [No section] lone';
    check('the list: every section after the one it is part of, indented; a gone one or a circle at the top', (await list()) === all, await list());
    const left = await p.evaluate(() => ['holding', 'north', 'team'].map((id) => parseFloat(getComputedStyle(document.querySelector(`#chat-list li.section[data-category="${id}"]`)).paddingLeft)));
    check('… each level further in', left[0] < left[1] && left[1] < left[2], left);
    await heading('north').click();
    check('folded: the sections inside go too, its count has their chats', (await list()) === '[Holding] ceo [>Staff] hr [>North2] [South] [X] [Y] [No section] lone', await list());
    await heading('holding').click();
    check('… over all levels', (await list()) === '[Holding4] [South] [X] [Y] [No section] lone', await list());
    await heading('holding').click();
    await heading('north').click();
    check('unfolded: as before', (await list()) === all, await list());

    // the menu: up and down on its own level, "Part of" without itself and what is inside it
    await heading('north').click({ button: 'right' });
    check('the last one of its level has no "Move down"', await p.evaluate(() => Boolean(document.querySelector('#row-menu [data-action="up"]')) && !document.querySelector('#row-menu [data-action="down"]')));
    await p.click('#row-menu [data-action="up"]');
    await h.wait(100);
    const order = sent('category_order').at(-1)?.ids || [];
    check('up: before its neighbour of the same level', order.indexOf('north') < order.indexOf('staff') && order.indexOf('holding') < order.indexOf('north'), order);
    await heading('north').click({ button: 'right' });
    await p.click('#row-menu [data-action="parent"]');
    await h.wait(100);
    const targets = await p.evaluate(() => [...document.querySelectorAll('#row-menu button[data-action]')].map((b) => b.textContent.trim() + (b.classList.contains('on') ? '*' : '')));
    check('"Part of": the top level and the others with their path, not itself nor what is inside it', targets.join('|').startsWith('Top level|') && targets.includes('Holding*') && targets.includes('Holding › Staff') && !targets.some((x) => x.includes('North') || x.includes('Team')), targets);
    await p.click('#row-menu [data-action="in:"]');
    await h.wait(700);
    check('to the top level: sent as "", its sections come along', sent('category_save').at(-1)?.category.parent === '' && (await list()).includes('[North] md [>Team] dev'), await list());
    await heading('north').click({ button: 'right' });
    await p.click('#row-menu [data-action="parent"]');
    await p.click('#row-menu [data-action="in:holding"]');
    await h.wait(700);
    check('and back into Holding', sent('category_save').at(-1)?.category.parent === 'holding' && (await list()).includes('[>North] md [>>Team] dev'), await list());
    await heading('south').click({ button: 'right' });
    await p.click('#row-menu [data-action="new-sub"]');
    await p.fill('#text-dialog input', 'Sales');
    await p.keyboard.press('Enter');
    await h.wait(700);
    check('"New section inside": sent with its parent, shown there', sent('category_save').at(-1)?.category.parent === 'south' && (await list()).includes('[South] [>Sales]'), await list());

    // the team map on a wide screen: levels with lines
    await p.click('[data-tab=team]');
    await h.wait(200);
    const under = () => p.evaluate(() => { const top = (id) => { const r = document.querySelector(`.team-group[data-category="${id}"]`).getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; }; return { holding: top('holding'), staff: top('staff'), north: top('north'), team: top('team') }; });
    let m = await under();
    check('the map: each level below the one it is part of', m.holding.bottom < m.staff.top && Math.abs(m.staff.top - m.north.top) < 1 && m.north.bottom < m.team.top, m);
    const lines = await p.evaluate(() => [document.querySelectorAll('#team-canvas .team-lines path').length, document.querySelectorAll('#team-canvas .team-group[data-category]').length]);
    check('… a line to every section, one to the lead', lines[0] === lines[1] + 1, lines);
    if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}-wide.png` });
    // … and on a phone inside the box
    await p.setViewportSize({ width: 390, height: 800 });
    await h.wait(250);
    m = await under();
    const inside = (a, b) => a.top > b.top && a.bottom < b.bottom && a.left > b.left && a.right < b.right;
    check('a phone: the sections inside stand in its box', inside(m.staff, m.holding) && inside(m.north, m.holding) && inside(m.team, m.north), m);
    if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}-phone.png` });
    await p.setViewportSize({ width: 1280, height: 800 });
    await h.wait(200);

    // deleted: what is inside moves up, and the question says so
    let question = '';
    await onDialog(p, (d) => { question = d.message(); d.accept(); });
    await p.locator('.team-group[data-category="north"] .team-group-name').click({ button: 'right' });
    await p.click('#row-menu [data-action="delete"]');
    await h.wait(300);
    check('deleted: the question names the sections inside, they move up one level', question.includes('move up') && (await list()).includes('[>Team] dev') && !(await list()).includes('North'), [question, await list()]);

    // a backend without the field sends the section back without it: said, not silently undone
    old = true;
    await p.evaluate(() => setCategoryParent('team', ''));
    await h.wait(200);
    check('an older backend: the app says why it springs back', await p.evaluate(() => document.body.textContent.includes('until then the setting springs back')));
    check('no page errors', h.errors.length === 0, h.errors);
}
