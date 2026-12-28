// The team map (team-map.js): opened from the chat list as a page with a way back; the user on top, the lead of all
// bots and a mission's lead side by side below, the sections with their lead under the first, the mission's team under
// its lead; the ring follows a bot's state without the map being drawn anew; a tap opens the chat; a section's lead is
// chosen in the map and in the list's section menu, the lead of all bots in the settings.
import { bot, onDialog } from './harness.mjs';

export default async function ({ start, check }) {
    const T = '2026-12-01T00:00:00Z';
    const h = await start({
        bots: [
            bot('chief', 'Charlotte', { category: 'lead', area: 'Chief' }),
            bot('cloud', 'Carlo', { category: 'agents', area: 'Cloud' }), bot('mail', 'Marie', { category: 'agents' }), bot('fred', 'Fred'),
            bot('thomas', 'Thomas', { category: 'trading' }), bot('julia', 'Julia', { category: 'trading' }),
        ],
        categories: [
            { id: 'lead', name: 'Leads', createdAt: T, updatedAt: T }, { id: 'agents', name: 'Agents', createdAt: T, updatedAt: T, lead: 'cloud' },
            { id: 'trading', name: 'Trading', createdAt: T, updatedAt: T },
        ],
        async onSend(f, push, state) {
            if (f.type === 'category_assign') {
                state.bots.find((b) => b.id === f.chatId).category = f.categoryId || undefined;
                await push({ type: 'bots', machine: 'desk', bots: state.bots, groups: [], categories: state.categories, states: state.states, activity: {}, activeChats: {}, approvals: [] });
            }
            if (f.type === 'category_save') {
                const c = state.categories.find((x) => x.id === f.category.id);
                if (c) c.lead = f.category.lead || undefined;
                await push({ type: 'bots', machine: 'desk', bots: state.bots, groups: [], categories: state.categories, states: state.states, activity: {}, activeChats: {}, approvals: [] });
            }
            if (f.type === 'category_delete') {
                state.categories = state.categories.filter((c) => c.id !== f.categoryId);
                for (const b of state.bots) if (b.category === f.categoryId) delete b.category;
                await push({ type: 'bots', machine: 'desk', bots: state.bots, groups: [], categories: state.categories, states: state.states, activity: {}, activeChats: {}, approvals: [] });
            }
            if (f.type === 'job_stats') await push({ type: 'job_stats', machine: 'desk', days: f.days, counts: f.days === 7 ? { 'chief>cloud': 1 } : { 'chief>cloud': 5, 'cloud>mail': 1, 'chief>chief': 3, 'chief>ghost': 2 } });
            if (f.type === 'settings_save') await push({ type: 'settings', machine: 'desk', settings: { language: 'en', updatedAt: new Date().toISOString(), ...f.settings } });
        },
    });
    const p = h.page;
    const sent = (type) => h.sent.filter((f) => f.type === type);
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', lead: 'chief', updatedAt: T } });
    await h.push({ type: 'missions', machine: 'desk', missions: [{ id: 'm1', name: 'Daytrading', status: 'running', supervisor: 'thomas', team: [{ botId: 'thomas', role: 'Lead' }, { botId: 'julia', role: 'Strategy' }], machine: 'desk', description: '', type: '', goal: 'Profit', successCriteria: [], abortCriteria: [], risks: [], priority: 'normal', progress: 0, autonomy: 1,
        approvalRules: [], budget: { costUsd: 10, turns: 10 }, spent: { costUsd: 0, turns: 0, day: '', turnsToday: 0 }, cadence: '', guardrails: {}, killSwitch: false, folder: 'C:/www/t',
        chatId: 'thomas~x', milestones: [], tasks: [], approvals: [], results: [], loop: { ticks: 0, errors: 0, lastTick: '', pending: [] }, createdAt: T, updatedAt: T }] });

    await p.click('[data-tab=team]');
    await h.wait(200);
    check('the tab "Agents" opens the map and is marked', await p.evaluate(() => !document.getElementById('team-page').hidden && document.getElementById('git-title').textContent === 'Agents'
        && document.querySelector('#tab-bar .tab.on')?.dataset.tab === 'team'));

    const map = () => p.evaluate(() => [...document.querySelectorAll('#team-canvas .team-branch')].map((b) => ({
        head: b.querySelector(':scope > .team-node strong')?.textContent,
        boxes: [...b.querySelectorAll('.team-group:not(.team-add-section)')].map((g) => `${g.querySelector('.team-group-name').textContent}: ${[...g.querySelectorAll('.team-node strong')].map((s) => s.textContent).join(',')}`),
    })));
    const m = await map();
    check('the lead of all bots and the mission\'s lead side by side', m.length === 2 && m[0].head === 'Charlotte' && m[1].head === 'Thomas', m);
    // "Trading" has only the mission's bots: no empty box for it (#107); "Leads" holds the lead of all, drawn on top
    check('the sections under the lead of all bots: their lead first, the lead of all not again, the mission\'s bots and their section not here',
        JSON.stringify(m[0].boxes) === JSON.stringify(['Agents: Carlo,Marie', 'Leads: ', 'No section: Fred']), m[0].boxes);
    check('the mission\'s team under its lead, the box marked "Mission"', JSON.stringify(m[1].boxes) === JSON.stringify(['MissionDaytrading: Julia']), m[1].boxes);
    check('the mission\'s lead named as such', await p.evaluate(() => document.querySelector('.team-branch.mission > .team-node .sub.lead')?.textContent) === 'Mission lead');
    await p.click('.team-group.mission .team-group-name');
    await h.wait(200);
    check('a tap on the mission\'s name opens it in Mission Control', await p.isVisible('#missions-page') && (await p.textContent('#git-title')) === 'Daytrading');
    await p.click('[data-tab=team]');
    await h.wait(200);
    check('the user on top', await p.evaluate(() => document.querySelector('#team-canvas .team-top .team-node strong').textContent) === 'You');
    check('a line from the user to each lead and from each lead to its boxes', await p.evaluate(() => document.querySelectorAll('#team-canvas .team-lines path').length) === 2 + 3 + 1);
    // editing the map: an empty section shows the dashed place of its lead and "New bot", which opens the bot's page
    // with the section chosen; "New section" asks for a name
    check('a section without a lead: the dashed place, "New bot" at the end', await p.evaluate(() => {
        const box = document.querySelector('.team-group[data-category="lead"]');
        return box?.querySelector('.team-node.lead.empty')?.textContent === 'Choose a lead' && box.querySelector('.team-members > .team-add') !== null;
    }));
    check('a mission\'s box has no "New bot"', await p.evaluate(() => !document.querySelector('.team-group.mission .team-add')));
    await p.click('.team-group[data-category="lead"] .team-add');
    await h.wait(300);
    check('"New bot": the bot\'s page, the section chosen', await p.evaluate(() => !document.getElementById('editor').hidden && document.getElementById('editor-category').value === 'lead'));
    await p.evaluate(() => closeDialog(document.getElementById('editor')));
    await h.wait(200);
    await p.click('[data-tab=team]');
    await h.wait(200);
    await p.click('.team-add-section');
    await h.wait(200);
    check('"New section": asks for the name', await p.evaluate(() => !document.getElementById('text-dialog').hidden));
    await p.keyboard.press('Escape');
    await h.wait(150);

    // the state: the ring changes, the map is not drawn anew
    const marked = await p.evaluate(() => { const n = document.querySelector('.team-node[data-bot="mail"]'); n.dataset.mark = '1'; return true; });
    h.state.states = { mail: 'thinking' };
    await h.sendBots();
    await h.wait(150);
    check('a working bot: its ring pulses, the same node', marked && await p.evaluate(() => { const n = document.querySelector('.team-node[data-bot="mail"]'); return n.classList.contains('thinking') && n.dataset.mark === '1'; }));
    h.state.states = {};
    await h.sendBots();
    await h.wait(150);
    check('done: no ring', await p.evaluate(() => !document.querySelector('.team-node[data-bot="mail"]').classList.contains('thinking')));

    // the job lines: 30 days by default, one line per pair whose bots are on the map, thicker the more jobs
    const jobLines = () => p.evaluate(() => [...document.querySelectorAll('#team-canvas .team-jobs path[data-pair]')].map((x) => ({ pair: x.dataset.pair, w: Number(x.getAttribute('stroke-width')), live: x.classList.contains('running') })));
    check('asked for 30 days', sent('job_stats').at(-1)?.days === 30);
    let lines = await jobLines();
    check('job lines: one per pair on the map, thicker the more', lines.length === 2 && lines.find((l) => l.pair === 'chief>cloud').w > lines.find((l) => l.pair === 'cloud>mail').w, lines);
    // a running job: the line solid with a dot on its way, gone with the job
    await h.push({ type: 'jobs', machine: 'desk', jobs: [{ id: 'j', from: { id: 'j', machine: 'desk', botId: 'mail', chatId: 'mail', chain: [], chats: [] }, to: { machine: 'desk', botId: 'fred', chatId: 'fred' }, text: 'x', ts: '', state: 'running' }] });
    await h.wait(100);
    lines = await jobLines();
    check('a running job: its line solid, a dot travels', lines.some((l) => l.pair === 'mail>fred' && l.live) && await p.evaluate(() => document.querySelectorAll('#team-canvas .team-jobs circle animateMotion').length) === 1, lines);
    await h.push({ type: 'jobs', machine: 'desk', jobs: [] });
    await h.wait(100);
    check('the job done: no dot, no line', !(await jobLines()).some((l) => l.pair === 'mail>fred') && await p.evaluate(() => document.querySelectorAll('#team-canvas .team-jobs circle').length) === 0);
    await p.click('#team-jobs-span [data-span="7"]');
    await h.wait(150);
    check('7 days: asked again, the lines of that span', sent('job_stats').at(-1)?.days === 7 && JSON.stringify((await jobLines()).map((l) => l.pair)) === '["chief>cloud"]');
    await p.click('#team-jobs-span [data-span="0"]');
    await h.wait(150);
    check('off: no lines, kept on the device', (await jobLines()).length === 0 && await p.evaluate(() => localStorage.getItem('openfolk-team-jobs')) === '0');
    await p.click('#team-jobs-span [data-span="30"]');
    await h.wait(150);

    // a section's lead from the map: a tap on its name, a bot of it
    await p.click('.team-group[data-category="agents"] .team-group-name');
    await h.wait(150);
    const choices = (await p.locator('#row-menu button[data-action]').allTextContents()).filter(Boolean);
    check('the choice: the section\'s bots and "No lead"', JSON.stringify(choices) === JSON.stringify(['Carlo – Cloud', 'Marie', 'No lead']), choices);
    await p.click('#row-menu button[data-action="bot:mail"]');
    await h.wait(200);
    check('sent and drawn: Marie leads Agents', sent('category_save').at(-1)?.category.lead === 'mail'
        && await p.evaluate(() => document.querySelector('.team-group[data-category="agents"] > .team-node.lead')?.dataset.bot) === 'mail');

    // a tap on a bot opens its chat
    await p.click('.team-node[data-bot="fred"]');
    await h.wait(300);
    check('a tap opens the chat', await p.evaluate(() => activePane().chatId === 'fred' && document.getElementById('git-page').hidden));
    await p.evaluate(() => closeChat());
    await h.wait(200);

    // the section's menu in the list: "Lead …" leads to the same choice
    await p.locator('#chat-list li.section[data-category="agents"]').click({ button: 'right' });
    await h.wait(100);
    await p.click('#row-menu button[data-action="lead"]');
    await h.wait(150);
    await p.click('#row-menu button[data-action="bot:"]');
    await h.wait(200);
    check('"No lead" from the list\'s menu: sent as ""', sent('category_save').at(-1)?.category.lead === '');

    // the lead of all bots in the settings
    await p.evaluate(() => renderSharedSettings());
    const options = await p.evaluate(() => [...document.getElementById('settings-lead').options].map((o) => o.value));
    check('settings: "No lead" and every bot, the lead chosen', options[0] === '' && options.length === 7 && await p.evaluate(() => document.getElementById('settings-lead').value) === 'chief', options);
    await p.evaluate(() => { const s = document.getElementById('settings-lead'); s.value = 'fred'; s.dispatchEvent(new Event('change')); });
    await h.wait(200);
    check('settings: a new lead is sent', sent('settings_save').at(-1)?.settings.lead === 'fred');
    await p.click('[data-tab=team]');
    await h.wait(200);
    check('the map follows: Fred leads all bots, Charlotte in her section', (await map())[0].head === 'Fred'
        && (await map())[0].boxes.includes('Leads: Charlotte'), await map());

    // the own picture stands on top like a bot's (wish of the user, 2026-12-06), and follows when it changes
    const PIC = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const you = () => p.evaluate(() => { const a = document.querySelector('#team-canvas .team-node.you .avatar'); return { img: a?.querySelector('img')?.getAttribute('src') || '', svg: !!a?.querySelector('svg') }; });
    check('without a picture: the sign of a person', (await you()).svg, await you());
    await h.push({ type: 'accounts', list: [{ id: 'main', name: 'Marco', admin: true, created: '', avatar: PIC }], current: 'main' });
    await h.wait(200);
    check('with a picture: the own picture on top', (await you()).img === PIC, await you());
    // 'auth' carries no picture: the app asks for it after every sign-in, without the settings being opened
    const asked = sent('accounts').length;
    await h.push({ type: 'auth', ok: true, account: { id: 'main', name: 'Marco', admin: true } });
    await h.wait(200);
    check('signed in again: the account is asked for', sent('accounts').length === asked + 1, sent('accounts').length);
    await p.click('[data-tab=bots]');
    await p.click('[data-tab=team]');
    await h.wait(200);
    check('… and the picture stays meanwhile', (await you()).img === PIC, await you());
    await h.push({ type: 'accounts', list: [{ id: 'main', name: 'Marco', admin: true, created: '' }], current: 'main' });
    await h.wait(200);
    check('removed: the sign again', (await you()).svg && !(await you()).img, await you());

    // moving a bot into another section: dragging it onto the section's box (a mouse), or "Move to …" in its menu
    const sectionOf = (id) => p.evaluate((id) => document.querySelector(`.team-node[data-bot="${id}"]`)?.closest('.team-group')?.dataset.category, id);
    await p.evaluate(() => {
        const dt = new DataTransfer();
        const from = document.querySelector('.team-node[data-bot="chief"]');
        const to = document.querySelector('.team-group[data-category="agents"]');
        from.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
        to.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
        to.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
        from.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
    });
    await h.wait(200);
    check('dragged onto "Agents": sent, and the map shows Charlotte there', sent('category_assign').at(-1)?.chatId === 'chief' && sent('category_assign').at(-1)?.categoryId === 'agents'
        && await sectionOf('chief') === 'agents');
    await p.locator('.team-node[data-bot="chief"]').click({ button: 'right' });
    await h.wait(150);
    await p.click('#row-menu button[data-action="move"]');
    await h.wait(150);
    const targets = (await p.locator('#row-menu button[data-action]').allTextContents()).filter(Boolean);
    check('"Move to …": the sections and "No section"', targets.includes('Agents') && targets.at(-1) === 'No section', targets);
    await p.click('#row-menu button[data-action="to:"]');
    await h.wait(200);
    check('back to "No section"', sent('category_assign').at(-1)?.categoryId === '' && await sectionOf('chief') === '');
    await p.locator('.team-node[data-bot="julia"]').click({ button: 'right' });
    await h.wait(150);
    check('a mission\'s bot cannot move', !(await p.$('#row-menu button[data-action="move"]')));
    await p.keyboard.press('Escape');
    await p.mouse.click(5, 300);

    // a section's box has the section's menu of the list (#138): right click or long press beside its bots
    const menuOpen = () => p.evaluate(() => !document.getElementById('row-menu').hidden);
    const actions = () => p.evaluate(() => [...document.querySelectorAll('#row-menu button[data-action]')].map((b) => b.dataset.action));
    await p.locator('.team-group[data-category=""] .team-group-name').click({ button: 'right' });
    await h.wait(100);
    check('"No section" has no menu in the map', !(await menuOpen()));
    await p.locator('.team-group.mission .team-group-name').click({ button: 'right' });
    await h.wait(100);
    check('a mission\'s box neither', !(await menuOpen()));
    const touch = (type) => p.evaluate((type) => {
        const n = document.querySelector('.team-group[data-category="lead"] .team-group-name');
        const r = n.getBoundingClientRect();
        const at = new Touch({ identifier: 1, target: n, clientX: r.left + 5, clientY: r.top + 5 });
        return !n.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [at], changedTouches: [at] }));
    }, type);
    await touch('touchstart');
    await h.wait(650);
    const held = await actions();
    check('a long press on an empty section: its menu', await menuOpen() && held.includes('rename') && held.includes('lead') && held.includes('delete'), held);
    check('… and no tap follows', await touch('touchend'));
    await p.mouse.click(5, 300);
    await h.wait(100);
    await p.locator('.team-group[data-category="lead"] .team-group-name').click({ button: 'right' });
    await h.wait(100);
    let question = '';
    await onDialog(p, (d) => { question = d.message(); d.accept(); });
    await p.click('#row-menu button[data-action="delete"]');
    await h.wait(300);
    check('"Delete section" asks first, by its name', question.includes('Leads'), question);
    check('confirmed: sent, the box gone from the map', sent('category_delete').at(-1)?.categoryId === 'lead' && !(await p.$('.team-group[data-category="lead"]')));
    check('no page errors', h.errors.length === 0, h.errors);
}
