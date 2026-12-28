// A bot's CV and the team's review (webapp/js/career.js, recap.js): the block on the bot's page, the levels in the team
// map, the card for a milestone; the review adds up what the machines answer, draws a picture and shares that.
import { bot } from './harness.mjs';

const career = { since: '2026-10-05T08:00:00Z', level: 3, progress: 42, counts: { tasks: 112, routinesOk: 1, facts: 14, workMs: 7_300_000 }, bestStreak: 12, milestones: [{ id: 'tasks1' }, { id: 'tasks100', at: '2026-12-10' }], next: { id: 'streak30', value: 12, goal: 30 }, machines: ['desk', 'laptop'] };
const recap = (machine, period) => ({
    period, from: '2026-12-14', to: '2026-12-20',
    // each machine knows its own numbers now and the other's as of the last exchange
    machines: machine === 'desk' ? { desk: { anna: { tasks: 10, routinesOk: 1200 }, gone: { tasks: 3 } }, laptop: { bert: { tasks: 1 } }, attic: { bert: { missions: 1 } } } : { laptop: { bert: { tasks: 4 } }, desk: { anna: { tasks: 2 } } },
    reached: { anna: ['tasks10'], gone: ['tasks1'] }, streaks: { anna: 40 },
});

// days relative to today, as the calendar ends with it
const ago = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return d.toLocaleDateString('sv'); };
career.days = [{ day: ago(100), points: 900, counts: { tasks: 180 } }, { day: ago(9), points: 40, counts: { tasks: 7, routinesOk: 5 } }, { day: ago(3), points: 10, counts: { tasks: 1, facts: 1 } }, { day: ago(0), points: 1, counts: { routinesOk: 1 } }];

export default async function ({ start, check }) {
    let withCareer = true;
    const h = await start({
        bots: [bot('anna', 'Anna', { machine: 'desk', area: 'Development' }), bot('bert', 'Bert', { machine: 'laptop', area: 'Support' })], online: ['desk', 'laptop'],
        before: () => { Object.defineProperty(navigator, 'canShare', { value: () => true }); navigator.share = async (d) => { window.__shared = { name: d.files[0].name, type: d.files[0].type, size: d.files[0].size }; }; },
        async onSend(f, push) {
            if (f.type === 'bot_info') await push({ type: 'bot_info', machine: 'desk', botId: f.botId, info: { skills: [], claudeMd: '', knowledge: [], routines: [], messages: 1489, sessionId: '2921e3e5-aaaa', usage: { turns: 1464, inputTokens: 3_604_101_700, outputTokens: 14_347_800 }, ...(withCareer ? { career } : {}) } });
            if (f.type === 'careers_get') { await push({ type: 'careers', machine: 'desk', levels: { anna: 3, bert: 1 } }); await push({ type: 'careers', machine: 'laptop', levels: { anna: 2, bert: 2 } }); }
            if (f.type === 'recap_get' && f.period !== 'last_year') for (const m of ['desk', 'laptop']) await push({ type: 'recap', machine: m, recap: recap(m, f.period) });
            if (f.type === 'recap_get' && f.period === 'last_year') await push({ type: 'recap', machine: 'desk', recap: { ...recap('desk', f.period), machines: {}, reached: {}, streaks: {} } });
        },
    });
    const p = h.page;
    p.setDefaultTimeout(5000);
    const shot = async (n) => { if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}-${n}.png` }); };
    await p.setViewportSize({ width: 1400, height: 950 });

    // The frame of the pictures: asked once per machine as its bots come, the highest level any machine knows
    const frame = (id, at = '.chat-list') => p.locator(`${at} .avatar[data-level-of=${id}]`).first().getAttribute('data-level');
    await p.waitForFunction(() => document.querySelector('.chat-list .avatar[data-level-of=anna]')?.dataset.level === '3');
    check('the pictures in the list wear their level, without the team map', await frame('bert') === '2' && h.sent.filter((f) => f.type === 'careers_get').length === 2, h.sent.filter((f) => f.type === 'careers_get').length);
    check('… as a ring inside the circle', await p.evaluate(() => getComputedStyle(document.querySelector('.chat-list .avatar[data-level-of=anna]'), '::after').backgroundImage.includes('radial-gradient')));
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', celebrate: false, updatedAt: '2026-12-04T09:00:00Z' } });
    check('switched off in Setup: no frame', await frame('anna') === null);
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', updatedAt: '2026-12-04T09:00:01Z' } });
    check('and on again', await frame('anna') === '3');
    if (process.env.SHOT) {
        await p.evaluate(() => { document.querySelector('.chat-list .avatar[data-level-of=bert]').dataset.level = '5'; });
        await p.locator('.chat-list').screenshot({ path: process.env.SHOT + '-frames.png' });
        await p.evaluate(() => { document.querySelector('.chat-list .avatar[data-level-of=bert]').dataset.level = '4'; });
        await p.locator('.chat-list').screenshot({ path: process.env.SHOT + '-frames4.png' });
        await p.evaluate(() => { document.querySelector('.chat-list .avatar[data-level-of=bert]').dataset.level = '2'; });
    }

    // The bot's page
    await p.evaluate(() => openInfo('anna'));
    await p.waitForSelector('#info-career:not([hidden])');
    const text = await p.textContent('#info-career');
    check('CV: level, since, way to the next, numbers with one and many', /Experienced/.test(text) && /October 5, 2026/.test(text) && /42 % of the way to “Senior”/.test(text) && /112tasks/.test(text) && /1routine run(?!s)/.test(text) && /2hours/.test(text), text);
    check('… nothing for what it never did', !/mission/i.test(text), text);
    check('… milestones, the dated one first, and the next one', (await p.locator('.career-milestones li').first().textContent()).startsWith('100 tasks done') && /Next: 30 routine runs in a row without an error \(12 of 30\)/.test(text));
    check('… three of five dots', await p.locator('.career-head .level-dots i.on').count() === 3);
    check('… all its machines awake: no word of sleep', !/asleep/.test(text));
    check('… the level as a number in a ring, filled as far as the way to the next', (await p.textContent('.career-ring')) === '3' && (await p.getAttribute('.career-ring', 'title')).startsWith('Level 3. From “Settled in” on the picture wears a frame') && (await p.getAttribute('.career-ring', 'style')).includes('42'));
    const cells = await p.locator('.career-days i').evaluateAll((l) => l.map((x) => [x.dataset.day, x.dataset.much || '']));
    const much = Object.fromEntries(cells);
    check('the calendar: nine weeks from a Monday to today', cells.length > 56 && cells.length <= 63 && new Date(cells[0][0] + 'T12:00:00').getDay() === 1 && cells.at(-1)[0] === ago(0), [cells.length, cells[0], cells.at(-1)]);
    check('… darker by what got done, an older day does not count', much[ago(9)] === '4' && much[ago(3)] === '1' && much[ago(0)] === '1' && much[ago(1)] === '' && /on 3 days in the last 9 weeks/.test(text), much);
    check('… the best day in words', /Best day/.test(await p.textContent('.career-day')) && /7 tasks, 5 routine runs/.test(await p.textContent('.career-day')), await p.textContent('.career-day'));
    await p.click(`.career-days i[data-day="${ago(3)}"]`);
    check('… a tap tells the day', /1 task, 1 fact learned/.test(await p.textContent('.career-day')) && await p.locator('.career-days i.on').count() === 1);
    await p.click(`.career-days i[data-day="${ago(1)}"]`);
    check('… also an empty one', /Nothing finished/.test(await p.textContent('.career-day')) && await p.locator('.career-days i.on').count() === 1);
    check('the CV is the first block of the page', await p.evaluate(() => [...document.querySelectorAll('#info-panel .info-block')].find((b) => b.getClientRects().length)?.id) === 'info-career');
    const tiles = await p.locator('.career-figures > div').evaluateAll((l) => l.map((x) => Math.round(x.getBoundingClientRect().top)));
    check('the numbers stand in one row', tiles.length === 4 && new Set(tiles).size === 1, tiles);
    // Machine, session, messages and usage: at the end of the CV, a row each, also on a phone
    const rows = () => p.evaluate(() => { const dl = document.querySelector('#info-facts'); return { inCv: !!dl.closest('#info-career-card') && dl === dl.parentElement.lastElementChild, wide: dl.scrollWidth > dl.clientWidth, rows: [...dl.querySelectorAll('dt')].map((dt) => { const a = dt.getBoundingClientRect(), b = dt.nextElementSibling.getBoundingClientRect(); return { text: `${dt.textContent}: ${dt.nextElementSibling.textContent}`, top: Math.round(a.top), beside: Math.abs(a.top - b.top) < 3 && b.left >= a.right }; }) }; });
    await p.setViewportSize({ width: 390, height: 844 });
    await h.wait(300);
    const facts = await rows();
    check('phone: the facts close the CV, each on a row of its own beside its label', facts.inCv && !facts.wide && facts.rows.length === 4 && facts.rows.every((r, i) => r.beside && (!i || r.top > facts.rows[i - 1].top)), facts);
    check('… large sums of tokens short', facts.rows[3].text.includes('1464 jobs · 3.6B in / 14.3M out'), facts.rows[3]);
    if (process.env.SHOT) await p.locator('#info-facts').scrollIntoViewIfNeeded();
    await shot('facts-phone');
    await p.setViewportSize({ width: 1400, height: 950 });
    await h.wait(300);
    if (process.env.SHOT) { await p.setViewportSize({ width: 400, height: 860 }); await h.wait(300); await shot('cv-phone'); await p.setViewportSize({ width: 1400, height: 950 }); await h.wait(300); }
    await p.locator('#info-career').scrollIntoViewIfNeeded();
    await shot('cv');
    withCareer = false;
    await p.evaluate(() => openInfo('bert'));
    await h.wait(200);
    check('a backend before it: no block, the facts below the head', !(await p.isVisible('#info-career')) && await p.isVisible('#info-facts') && !(await rows()).inCv && (await rows()).rows.length === 4);

    // The moment
    await h.push({ type: 'career_news', machine: 'desk', botId: 'bert', level: 3, milestones: ['facts10'] });
    const card = await p.textContent('#top-notice');
    check('a new level shows its card with the milestone', /Bert is now “Experienced”/.test(card) && /10 facts learned/.test(card), card);
    check('… and its picture changes its frame at once', await frame('bert') === '3' && await frame('bert', '#info-panel') === '3');
    await h.push({ type: 'career_news', machine: 'desk', botId: 'anna', milestones: ['tasks10'] });
    check('a milestone alone names the bot; one card at a time', /Anna: 10 tasks done/.test(await p.textContent('#top-notice')) && await p.locator('.top-notice').count() === 1);
    withCareer = true;
    await p.click('#top-notice .btn');
    check('it leads to the CV', await p.isVisible('#info') && (await p.textContent('#info-name')) === 'Anna');

    // The team map
    await p.evaluate(() => { document.getElementById('info').hidden = true; openTeamPage(); });
    await h.wait(300);
    const dots = (id) => p.locator(`.team-node[data-bot=${id}] .level-dots i.on`).count();
    check('team map: the level as dots, the highest any machine knows', await dots('anna') === 3 && await dots('bert') === 3, [await dots('anna'), await dots('bert')]);
    check('no dot on "Recap" before the first look', !(await p.locator('#team-recap.new').count()));
    await p.click('#team-recap');
    await p.waitForFunction(() => document.querySelector('.recap-picture')?.src.startsWith('data:image/png'));
    const alt = await p.getAttribute('.recap-picture', 'alt');
    // tasks 10 + 3 (deleted bot) + 4; the mission of the sleeping machine; 1200 runs
    check('each machine\'s own numbers added up, those of one asleep as last heard', /17 tasks · 1,200 routine runs · 1 mission/.test(alt), alt);
    check('the bots by what they got done, a deleted one not named', alt.indexOf('Anna: 10 tasks') > 0 && alt.indexOf('Anna: 10') < alt.indexOf('Bert: 4 tasks') && !/gone/.test(alt), alt);
    check('streak and milestones', /Anna: 40 routine runs in a row/.test(alt) && /Anna: 10 tasks done/.test(alt), alt);
    check('the sleeping machine is named', /ATTIC asleep/.test(await p.textContent('#detail-dialog')));
    const size = await p.evaluate(() => { const i = document.querySelector('.recap-picture'); return [i.naturalWidth, i.naturalHeight]; });
    check('a picture of 1080 × 1350', size.join() === '1080,1350', size);
    await shot('recap-pc');
    if (process.env.SHOT) {
        const src = await p.getAttribute('.recap-picture', 'src');
        (await import('node:fs')).writeFileSync(`${process.env.SHOT}-card.png`, Buffer.from(src.split(',')[1], 'base64'));
    }
    await p.click('#detail-dialog [data-action=share]');
    await p.waitForFunction(() => window.__shared);
    const shared = await p.evaluate(() => window.__shared);
    check('"Share" hands the picture on', shared.name === 'openfolk-2026-12-14-2026-12-20.png' && shared.type === 'image/png' && shared.size > 5000, shared);
    await p.click('.recap-periods [data-period=last_year]');
    await h.wait(200);
    check('a period without numbers says so and has nothing to share', /Nothing counted/.test(await p.textContent('#detail-dialog')) && !(await p.$('#detail-dialog [data-action=share]')) && h.sent.some((f) => f.type === 'recap_get' && f.period === 'last_year'));
    await h.push({ type: 'recap', machine: 'laptop', recap: recap('laptop', 'week') });
    check('a late answer for another period is dropped', /Nothing counted/.test(await p.textContent('#detail-dialog')));
    await p.click('#detail-dialog [data-close]');
    await p.evaluate(() => { localStorage.setItem('openfolk.recapSeen', '2026-01-05'); openTeamPage(); });
    check('a week ended since: a dot on the button', await p.locator('#team-recap.new').count() === 1);
    await p.setViewportSize({ width: 400, height: 860 });
    await h.wait(200);
    await shot('team-phone');
    await p.click('#team-recap');
    await h.wait(400);
    check('it opens with last week, the dot goes', (await p.getAttribute('.recap-periods [aria-checked=true]', 'data-period')) === 'last_week' && !(await p.locator('#team-recap.new').count()));
    await shot('recap-phone');
}
