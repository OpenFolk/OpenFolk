// Moments of success (webapp/js/celebrate.js): a card that gets done while the app looks lights up, "Review" emptied says
// so, a mission that ends shows its result once. The first lists after a (re)connect celebrate nothing, nor does anything
// with the switch in Setup off; the effects end by themselves.
import { bot } from './harness.mjs';

const at = '2026-12-04T09:00:00Z';
const blocks = (done) => [
    { name: 'High', done: false, prio: 2, tasks: [
        { key: '#1', line: 5, checked: done.includes('#1'), num: 1, title: 'Backup' },
        { key: '#2', line: 6, checked: done.includes('#2'), num: 2, title: 'Newsletter' },
        { key: '#3', line: 7, checked: done.includes('#3'), num: 3, title: 'Sign the contract', you: true },
    ] },
    { name: 'Done', done: true, tasks: [{ key: '#9', line: 20, checked: true, num: 9, title: 'Login' }] },
];
const mission = (id, status, extra = {}) => ({
    id, name: `Mission ${id}`, description: '', type: '', goal: 'Goal', successCriteria: [], abortCriteria: [], risks: [], priority: 'normal', status, progress: 40, autonomy: 2,
    approvalRules: [], budget: {}, spent: { costUsd: 0, turns: 0, day: '', turnsToday: 0 }, cadence: '', guardrails: {}, killSwitch: false, folder: 'C:/www/x', machine: 'desk',
    supervisor: 'hub', chatId: 'hub~aa', team: [], milestones: [], tasks: [], approvals: [], results: [], loop: { ticks: 1, errors: 0, pending: [] }, createdAt: at, updatedAt: at, ...extra,
});

export default async function ({ start, check }) {
    let done = [];
    const h = await start({
        bots: [bot('hub', 'Hugo', { machine: 'desk' })], online: ['desk'],
        onSend: (f, _push, _state, reply) => {
            if (f.type === 'tasks_get') reply({ type: 'tasks', machine: 'desk', botId: 'hub', file: 'tasks.md', blocks: blocks(done), pending: [], work: {} });
        },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1400, height: 900 });
    // the board draws in the next frame
    const tasks = async (list) => {
        done = list;
        await h.push({ type: 'tasks', machine: 'desk', botId: 'hub', file: 'tasks.md', blocks: blocks(done), pending: [], work: {} });
        await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    };
    const lit = () => p.locator('.board-card.just-done').evaluateAll((l) => l.map((x) => x.dataset.task));
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', updatedAt: at } });
    await p.click('#tab-tasks');
    await p.waitForSelector('.board-card[data-task="#1"]');
    check('the first list lights up nothing, though it holds a done task', (await lit()).length === 0 && await p.isVisible('.board-card[data-task="#9"]'), await lit());

    await tasks(['#1']);
    check('a task that gets done lights up', JSON.stringify(await lit()) === '["#1"]', await lit());
    await tasks(['#1']);
    check('drawn anew it goes on, not from the start', await p.evaluate(() => parseInt(document.querySelector('.board-card.just-done').style.getPropertyValue('--since'), 10)) < 0);
    await h.wait(1900);
    await tasks(['#1']);
    check('and ends by itself', (await lit()).length === 0, await lit());

    check('Review with a task for the user: no word of being cleared', !(await p.$('.board-cleared')));
    await tasks(['#1', '#3']);
    check('Review emptied: says so', /nothing waits/.test(await p.textContent('.col-review .board-cleared')));

    await h.push({ type: 'missions', machine: 'desk', missions: [mission('m1', 'running'), mission('m2', 'completed'), mission('m3', 'running')] });
    check('missions that ended before: no card', !(await p.$('#top-notice')));
    await h.push({ type: 'missions', machine: 'desk', missions: [mission('m1', 'completed', { results: [{ ts: at, botId: 'hub', text: 'First' }, { ts: at, botId: 'hub', text: 'Ten customers won\nmore' }] }), mission('m2', 'completed'), mission('m3', 'cancelled')] });
    const text = await p.textContent('#top-notice');
    check('a mission that ends shows its last result, a cancelled one nothing', /Mission m1/.test(text) && /Ten customers won/.test(text) && !/more/.test(text) && !/m3/.test(text), text);
    if (process.env.SHOT) { await h.wait(500); await p.screenshot({ path: `${process.env.SHOT}-pc.png` }); }
    const at0 = await p.evaluate(() => { const r = document.getElementById('top-notice').getBoundingClientRect(); return [r.top, r.bottom, innerHeight]; });
    check('it stands at the top edge, away from the composer', at0[0] < 30 && at0[1] < at0[2] / 4, at0);
    await p.click('.top-notice-close');
    check('× puts it away', !(await p.$('#top-notice')));
    await h.push({ type: 'missions', machine: 'desk', missions: [mission('m1', 'running')] });
    await h.push({ type: 'missions', machine: 'desk', missions: [mission('m1', 'completed')] });
    check('reported again by a machine that was behind: not twice', !(await p.$('#top-notice')));
    await h.push({ type: 'missions', machine: 'desk', missions: [mission('m4', 'running')] });
    await h.push({ type: 'missions', machine: 'desk', missions: [mission('m4', 'completed')] });
    await p.click('#top-notice .btn');
    check('"View" opens the mission', await p.isVisible('#missions-page') && /Mission m4/.test(await p.textContent('#missions-page')) && !(await p.$('#top-notice')));

    // Phone: the card is out of sight, the tab "Done" shows it
    await p.setViewportSize({ width: 400, height: 860 });
    await p.click('[data-tab=tasks]');
    await tasks([]);
    await tasks(['#2']);
    check('phone: the tab "Done" lights up', await p.isVisible('.board-tabs .conv-tab.just-done[data-col=done]'));
    if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}-phone.png` });

    await h.push({ type: 'missions', machine: 'desk', missions: [mission('m6', 'running')] });
    await h.push({ type: 'missions', machine: 'desk', missions: [mission('m6', 'completed', { results: [{ ts: at, botId: 'hub', text: 'Ten customers won, two of them for a whole year' }] })] });
    await h.wait(1500);
    const box = await p.locator('#top-notice').boundingBox();
    check('phone: the panel fits the width, at the top', box.x >= 0 && box.x + box.width <= 400 && box.y < 30, box);
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '-notice-phone.png' });
    await p.mouse.move(box.x + 120, box.y + box.height - 8);
    await p.mouse.down();
    await p.mouse.move(box.x + 120, box.y - 0 + 4, { steps: 4 });
    await p.mouse.up();
    check('pushed up it goes', !(await p.$('#top-notice')));

    // The switch
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', celebrate: false, updatedAt: at } });
    await h.wait(1900);
    await tasks([]);
    await tasks(['#1', '#3']);
    await h.push({ type: 'missions', machine: 'desk', missions: [mission('m5', 'running')] });
    await h.push({ type: 'missions', machine: 'desk', missions: [mission('m5', 'completed')] });
    check('switched off: no light, no word, no card', (await lit()).length === 0 && !(await p.$('.board-cleared')) && !(await p.$('#top-notice')));
    check('the switch in Setup shows it off', !(await p.isChecked('#settings-celebrate')));
    await p.evaluate(() => document.getElementById('settings-celebrate').click());
    check('switching it on saves it', h.sent.some((f) => f.type === 'settings_save' && f.settings.celebrate === true));
}
