// The plan of all routines (routine-plan.js): a tab of "Agents" between the team map and the marketplace. A phone shows
// an agenda of the next seven days, a wide screen the timetable of the week; routines that run many times a day stand
// once under "Throughout the day", those without a schedule under "On demand"; a tap opens the routine's editor; the
// clock at a bot of the team map opens the plan with that bot's routines only.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const T = '2026-12-01T00:00:00Z';
    const soon = (minutes) => new Date(Date.now() + minutes * 60000).toISOString();
    const routine = (id, botId, name, cron, extra = {}) => ({ id, botId, name, cron, prompt: 'Do it.', enabled: true, updatedAt: T, ...extra });
    const routines = [
        routine('r1', 'cloud', 'Morning report', '30 7 * * *', { lastStatus: 'ok', lastRun: T, nextRun: soon(5) }),
        routine('r2', 'mail', 'Inbox', '*/5 * * * *', { lastStatus: 'ok', lastRun: T, nextRun: soon(2) }),
        routine('r3', 'mail', 'Weekly', '0 9 * * 1', { lastStatus: 'error', lastRun: T, nextRun: soon(900) }),
        routine('r4', 'cloud', 'Deploy hook', '', { hook: { payload: false } }),
        routine('r5', 'cloud', 'Night shift', '0 22 * * *', { enabled: false }),
    ];
    const h = await start({
        bots: [bot('cloud', 'Carlo'), bot('mail', 'Marie'), bot('fred', 'Fred')],
        async onSend(f, push) {
            if (f.type === 'bot_info') await push({ type: 'bot_info', machine: 'desk', botId: f.botId, info: { skills: [], claudeMd: '', knowledge: [], routines: [], messages: 1 } });
        },
    });
    const p = h.page;
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', updatedAt: T } });
    await h.push({ type: 'routines', machine: 'desk', routines });

    const times = await p.evaluate(async () => {
        const { cronTimes } = await import(new URL('js/routine-plan.js', document.baseURI).href);
        const monday = new Date(2026, 11, 21), tuesday = new Date(2026, 11, 22);
        return [cronTimes('0 9 * * 1', monday), cronTimes('0 9 * * 1', tuesday), cronTimes('*/15 8-9 * * *', tuesday).length, cronTimes('30 7,19 * * 1-5', tuesday), cronTimes('0 0 22 * 1', tuesday), cronTimes('nonsense', tuesday), cronTimes('0 6 * * 7', new Date(2026, 11, 27))];
    });
    check('the times of a day from a cron expression: weekday, steps, lists, day or weekday, 7 = Sunday, not valid', JSON.stringify(times) === JSON.stringify([[540], [], 8, [450, 1170], [0], null, [360]]), times);

    await p.click('[data-tab=team]');
    await h.wait(200);
    check('the clock at a bot of the team map counts its routines; a bot without routines has none', await p.evaluate(() => {
        const clock = (id) => document.querySelector(`.team-node[data-bot="${id}"] .team-routines`)?.textContent || '';
        return clock('cloud') === '3' && clock('mail') === '2' && clock('fred') === '';
    }));
    await p.click('#agents-tabs [data-agents=routines]');
    await h.wait(200);
    check('the tab "Routines" between "Team" and "Marketplace"; "Agents" stays marked', await p.isVisible('#routines-page') && !(await p.isVisible('#team-page'))
        && await p.evaluate(() => [...document.querySelectorAll('#agents-tabs .conv-tab')].map((b) => b.dataset.agents).join() === 'team,routines,market'
            && document.querySelector('#agents-tabs .conv-tab.on')?.dataset.agents === 'routines' && document.querySelector('#tab-bar .tab.on')?.dataset.tab === 'team'));
    const sum = () => p.evaluate(() => document.querySelector('.rp-sum')?.textContent);
    check('the numbers on top: all routines, the errors, the paused ones', await sum() === '5 routines1 error1 paused', await sum());
    const names = (sel) => p.evaluate((s) => [...document.querySelectorAll(s)].map((b) => b.querySelector('strong, .rp-name')?.textContent), sel);
    check('"Up next": the backend\'s next runs, soonest first, without the paused one', JSON.stringify(await names('.rp-section.next .rp-row')) === JSON.stringify(['Inbox', 'Morning report', 'Weekly']), await names('.rp-section.next .rp-row'));

    // a phone: the agenda
    const days = await p.evaluate(() => [...document.querySelectorAll('.rp-section.day')].map((s) => ({ title: s.querySelector('h3').textContent, rows: [...s.querySelectorAll('.rp-row strong')].map((x) => x.textContent) })));
    check('the agenda: seven days from today, the daily routines on each', days.length === 7 && days[0].title.startsWith('Today') && days[1].title.startsWith('Tomorrow')
        && days.every((d) => d.rows.includes('Morning report') && d.rows.includes('Night shift')), days);
    check('a weekly routine on one day only', days.filter((d) => d.rows.includes('Weekly')).length === 1);
    check('a routine every five minutes stands once, under "Throughout the day", in words', JSON.stringify(await names('.rp-section.frequent .rp-row')) === JSON.stringify(['Inbox'])
        && (await p.textContent('.rp-section.frequent .rp-sub')) === 'Marie · every 5 minutes' && !days.some((d) => d.rows.includes('Inbox')), await p.textContent('.rp-section.frequent'));
    check('a routine without a schedule under "On demand"', JSON.stringify(await names('.rp-section.demand .rp-row')) === JSON.stringify(['Deploy hook'])
        && (await p.textContent('.rp-section.demand .rp-sub')) === 'Carlo · Only by webhook', await p.textContent('.rp-section.demand'));
    check('the state of a routine on its line: error, paused', await p.evaluate(() => {
        const cls = (name) => [...document.querySelectorAll('.rp-section.day .rp-row')].find((b) => b.querySelector('strong').textContent === name)?.className || '';
        return cls('Weekly').includes('error') && cls('Night shift').includes('paused') && cls('Morning report').includes('ok');
    }));
    if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}-phone.png` });

    // one bot's routines
    await p.selectOption('#routines-filter', 'mail');
    await h.wait(100);
    check('the choice of a bot: its routines only', await sum() === '2 routines1 error' && !(await p.textContent('#routines-page')).includes('Morning report'), await sum());
    await p.selectOption('#routines-filter', '');
    await h.wait(100);

    // a tap opens the routine
    await p.click('.rp-section.day .rp-row:has-text("Morning report")');
    await h.wait(300);
    check('a tap opens the routine\'s editor', await p.isVisible('#routine-editor') && await p.inputValue('#routine-name') === 'Morning report');
    await p.keyboard.press('Escape');
    await h.wait(200);
    // the editor lies on the bot's page, which leads back to the plan
    await p.click('#info [data-page-back]');
    await h.wait(200);
    check('back from the bot\'s page: the plan again', await p.isVisible('#routines-page') && !(await p.isVisible('#info')));

    // a wide screen: the timetable
    await p.setViewportSize({ width: 1400, height: 900 });
    await p.click('[data-tab=team]');
    await h.wait(200);
    await p.click('.team-node[data-bot="cloud"] .team-routines');
    await h.wait(200);
    check('the clock on the team map opens the plan with that bot\'s routines', await p.isVisible('#routines-page') && await p.inputValue('#routines-filter') === 'cloud' && await sum() === '3 routines1 paused', await sum());
    await p.selectOption('#routines-filter', '');
    await h.wait(100);
    const grid = await p.evaluate(() => {
        const cells = [...document.querySelectorAll('.rp-week > .rp-cell')];
        const col = (c) => cells.filter((x) => x.classList.contains('band') === c.classList.contains('band') && x.previousElementSibling && cells.indexOf(x) <= cells.indexOf(c)).length;
        const chips = (name) => [...document.querySelectorAll('.rp-week .rp-chip')].filter((b) => b.querySelector('.rp-name').textContent === name);
        const weekly = chips('Weekly')[0];
        return {
            days: [...document.querySelectorAll('.rp-week > .rp-day strong')].map((d) => d.textContent).join(), today: document.querySelectorAll('.rp-week > .rp-day.today').length,
            morning: chips('Morning report').length, inbox: chips('Inbox').length, inboxBand: chips('Inbox').every((b) => b.parentElement.classList.contains('band')),
            weekly: chips('Weekly').length, weeklyDay: weekly ? [...weekly.parentElement.parentElement.children].indexOf(weekly.parentElement) % 8 : -1, weeklyTime: weekly?.querySelector('.rp-time').textContent,
            hours: [...document.querySelectorAll('.rp-week > .rp-hour:not(.band)')].map((x) => x.textContent), now: document.querySelectorAll('.rp-week > .rp-now').length, col: col(cells[0]),
        };
    });
    check('the timetable: Monday to Sunday, today marked', grid.days === 'Mon,Tue,Wed,Thu,Fri,Sat,Sun' && grid.today === 1, grid);
    check('a daily routine on each day, the frequent one in the band of each day', grid.morning === 7 && grid.inbox === 7 && grid.inboxBand, grid);
    check('a row per hour in use only, the weekly routine on Monday at its time', grid.hours.length === 3 && grid.weekly === 1 && grid.weeklyTime.startsWith('09:00'), grid);
    check('one line of "now"', grid.now === 1 && (await p.textContent('.rp-now')).startsWith('Now '), grid);
    check('the timetable does not scroll sideways', await p.evaluate(() => { const w = document.querySelector('.rp-week'); return w.scrollWidth <= w.clientWidth + 1 && document.getElementById('routines-page').scrollWidth <= document.getElementById('routines-page').clientWidth + 1; }));
    if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}-pc.png` });

    // a run that fails: the plan follows
    routines[0] = { ...routines[0], lastStatus: 'error' };
    await h.push({ type: 'routines', machine: 'desk', routines });
    await h.wait(200);
    check('a new state arrives: the plan follows', await sum() === '5 routines2 errors1 paused' && await p.evaluate(() => document.querySelector('.rp-week .rp-chip[data-routine=r1]').classList.contains('error')), await sum());
}
