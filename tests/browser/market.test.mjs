// The marketplace (webapp/js/market.js): a tab of "Agents" next to the team map, marked "coming soon"; the overview of
// the example agents, a card opens the agent's CV, whose buttons cannot hire yet. Back
// goes from the CV to the overview, which is a tab's page.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('sara', 'Sara', { machine: 'desk' })], online: ['desk'] });
    const p = h.page;
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', updatedAt: new Date().toISOString() } });
    const tabOn = () => p.evaluate(() => document.querySelector('#tab-bar .tab.on')?.dataset.tab);
    const subOn = () => p.evaluate(() => document.querySelector('#agents-tabs .conv-tab.on')?.dataset.agents);

    await p.click('[data-tab=team]');
    await h.wait(200);
    check('the tab "Agents" opens the team map, with the tabs "Team" and "Marketplace"', (await p.textContent('[data-tab=team]')).trim() === 'Agents'
        && await p.isVisible('#team-page') && await p.isVisible('#agents-tabs') && await subOn() === 'team' && (await p.textContent('#agents-tabs')).includes('Marketplace'));
    await p.click('#agents-tabs [data-agents=market]');
    await h.wait(200);
    check('the tab "Marketplace": the overview, "Agents" stays marked', await p.isVisible('#market-page') && !(await p.isVisible('#team-page')) && await subOn() === 'market'
        && await tabOn() === 'team' && (await p.textContent('#market-page')).includes('Coming soon'));
    const cards = p.locator('.market-card');
    check('the example agents with picture, name and role', await cards.count() === 9 && (await p.textContent('.market-card[data-agent=clara]')).includes('Executive assistant')
        && await p.locator('.market-card[data-agent=clara] img').getAttribute('src') === 'market/clara.jpg');
    check('every picture loads', await p.evaluate(() => Promise.all([...document.querySelectorAll('.market-card img')].map((i) => i.decode().then(() => true, () => false))).then((r) => r.every(Boolean))));

    await p.click('.market-card[data-agent=clara]');
    await h.wait(200);
    const cv = await p.textContent('#market-page');
    check('the CV: name as title, letter, tasks, what she needs', (await p.textContent('#git-title')) === 'Clara' && cv.includes('Dear management') && cv.includes('What I take over')
        && cv.includes('What I need to start') && cv.includes('Kind regards, Clara'));
    check('hiring is not possible yet', await p.isDisabled('.market-actions button:has-text("Hire Clara")') && await p.isDisabled('.market-actions button:has-text("job interview")')
        && cv.includes('Coming soon'));

    // the language is the device's own choice in the settings, which stay closed meanwhile
    await p.evaluate(() => {
        const s = /** @type {HTMLSelectElement} */ (document.getElementById('settings-language'));
        s.value = 'de';
        s.dispatchEvent(new Event('change'));
    });
    await h.wait(200);
    check('in German: the same CV', (await p.textContent('#market-page')).includes('Sehr geehrte Geschäftsführung') && (await p.textContent('#git-sub')) === 'Assistenz der Geschäftsführung');

    await p.click('#git-back');
    await h.wait(200);
    check('back: the overview, without a way back of its own', await p.isVisible('.market-grid') && (await p.textContent('#git-title')) === 'Agenten' && !(await p.isVisible('#git-back')));
    await p.click('.market-card[data-agent=kai]');
    await h.wait(200);
    await h.swipe(60, 400, 360, 400);
    await h.wait(300);
    check('a swipe to the right from a CV: the overview, not the chat list', await p.isVisible('.market-grid') && await p.isVisible('#git-page') && await subOn() === 'market');
    check('"Agents" is the second tab, after "Chats"', await p.evaluate(() => [...document.querySelectorAll('#tab-bar .tab')].map((t) => t.dataset.tab).slice(0, 2).join()) === 'bots,team');

    await p.click('#agents-tabs [data-agents=team]');
    await h.wait(200);
    check('the tab "Team": the map again', await p.isVisible('#team-page') && await subOn() === 'team');

    await p.click('[data-tab=settings]');
    await h.wait(100);
    check('the settings have no entry of the marketplace', !(await p.$('#settings-market-open')) && !(await p.textContent('#settings')).includes('Marktplatz'));
}
