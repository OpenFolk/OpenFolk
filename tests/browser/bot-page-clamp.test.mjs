// Long lists on the bot page fold like those in Setup (wish of the user, 2026-12-12): routines show three and "Show N
// more"; the knowledge folds each group on its own with the button as a row of its group, the heads always show; a
// search shows every hit; another bot's page folds again.
import { bot } from './harness.mjs';

const T = '2026-10-12T08:00:00.000Z';

export default async function ({ start, check }) {
    const fact = (name) => ({ name, description: `About ${name}`, type: 'note', text: '.', updatedAt: T, links: [], backlinks: [] });
    const knowledge = [
        { location: { scope: 'bot', key: 'anna' }, title: 'Own knowledge', facts: ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7'].map(fact) },
        { location: { scope: 'all', key: '' }, title: 'All bots', facts: ['b1', 'b2'].map(fact) },
    ];
    const routine = (id, botId) => ({ id, botId, name: `Routine ${id}`, cron: '0 8 * * *', prompt: '.', enabled: true, updatedAt: T });
    const routines = [...['r1', 'r2', 'r3', 'r4', 'r5', 'r6'].map((id) => routine(id, 'anna')), routine('x1', 'bert')];
    const h = await start({
        bots: [bot('anna', 'Anna'), bot('bert', 'Bert')],
        onSend: async (f, push) => {
            if (f.type === 'bot_info') await push({ type: 'bot_info', machine: 'desk', botId: f.botId, info: { skills: [], claudeMd: '', knowledge: f.botId === 'anna' ? knowledge : [], routines: [], messages: 1 } });
            if (f.type === 'routines') await push({ type: 'routines', machine: 'desk', routines });
        },
    });
    const p = h.page;
    const shown = (sel) => p.evaluate((s) => [...document.querySelectorAll(s)].filter((r) => getComputedStyle(r).display !== 'none').length, sel);
    const routinesState = () => p.evaluate(() => {
        const list = document.querySelector('#info-routines');
        const more = list.nextElementSibling?.matches('.list-more') ? list.nextElementSibling.textContent : null;
        return { shown: [...list.children].filter((r) => getComputedStyle(r).display !== 'none').length, more };
    });

    await p.evaluate(() => { openChat('anna'); openInfo('anna'); });
    await h.wait(300);
    let r = await routinesState();
    check('six routines: three shown, "Show 3 more"', r.shown === 3 && r.more === 'Show 3 more', r);
    await p.click('#info-routines + .list-more');
    await h.wait(100);
    r = await routinesState();
    check('… a tap shows all six', r.shown === 6 && r.more === 'Show less', r);

    // knowledge: the group of seven folds, the group of two stays whole, both heads show
    const facts = '#knowledge-list > li:not(.k-section):not(.list-more-row)';
    check('knowledge: 3 of 7 plus 2 of 2 shown', await shown(facts) === 5, await shown(facts));
    check('… both heads show', await shown('#knowledge-list > li.k-section') === 2);
    const btns = await p.evaluate(() => [...document.querySelectorAll('#knowledge-list > li.list-more-row')].map((l) => ({ text: l.textContent, after: l.previousElementSibling?.textContent.includes('a7') })));
    check('… one button row, at the end of its group', btns.length === 1 && btns[0].text === 'Show 4 more' && btns[0].after, btns);
    await p.click('#knowledge-list .list-more');
    await h.wait(100);
    check('… a tap opens the group', await shown(facts) === 9 && (await p.textContent('#knowledge-list .list-more')) === 'Show less');
    await p.click('#knowledge-list .list-more');
    await h.wait(100);
    check('… and folds it again', await shown(facts) === 5);

    // a search shows every hit
    await p.click('#knowledge-search-button');
    await p.fill('#knowledge-search', 'a');
    await h.wait(400);
    check('a search shows all hits, no button', await shown(facts) === 9 && (await p.locator('#knowledge-list .list-more').count()) === 0, await shown(facts));
    await p.fill('#knowledge-search', '');
    await h.wait(400);
    check('… cleared: folded again', await shown(facts) === 5, await shown(facts));

    // another bot and back: the routines fold again
    await p.evaluate(() => { openChat('bert'); openInfo('bert'); });
    await h.wait(200);
    await p.evaluate(() => { openChat('anna'); openInfo('anna'); });
    await h.wait(300);
    check('another bot\'s page and back: folded again', (await routinesState()).shown === 3, await routinesState());
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
