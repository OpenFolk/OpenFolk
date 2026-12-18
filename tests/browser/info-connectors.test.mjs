// The bot's page lists its skills one per row with where each comes from (wish of the user, 2026-12-10), and its
// connectors (MCP servers) in a block of their own, a card each with its source (2026-12-16); each block has a search
// behind a magnifier. A backend from before shows the line of skill names alone; one before 2026-12-16 the names only.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const connectorList = [{ name: 'OpenFolk', source: 'openfolk' }, { name: 'skool', source: 'folder' }, { name: 'github', source: 'user' }];
    const skillList = [
        { name: 'deploy', description: 'Puts it online', source: 'folder' },
        { name: 'release', description: '', source: 'parent', from: 'C:/www' },
        { name: 'brainstorming', description: 'Ideas first', source: 'user', engine: 'claude' },
        { name: 'stripe-docs', description: '', source: 'plugin', from: 'stripe', engine: 'claude' },
    ];
    const h = await start({
        bots: [bot('hugo', 'Hugo'), bot('olga', 'Olga'), bot('nina', 'Nina')],
        onSend: async (f, push) => {
            if (f.type !== 'bot_info') return;
            const info = { skills: ['deploy (project)'], claudeMd: '', knowledge: [], routines: [], messages: 2, ...(f.botId === 'hugo' ? { connectors: ['OpenFolk', 'skool (project)', 'github'], connectorList, skillList } : {}), ...(f.botId === 'nina' ? { connectors: ['OpenFolk', 'hub'] } : {}) };
            await push({ type: 'bot_info', machine: 'desk', botId: f.botId, info });
        },
    });
    const p = h.page;
    await p.evaluate(() => openInfo('hugo'));
    await h.wait(400);
    const title = () => p.evaluate(() => document.querySelector('#info-skills')?.closest('.info-block')?.querySelector('h3')?.textContent);
    const skillRows = () => p.$$eval('#info-skill-list li', (n) => n.map((x) => x.textContent));
    const connectorRows = () => p.$$eval('#info-connectors-block:not([hidden]) #info-connector-list li', (n) => n.map((x) => x.textContent));
    check('one row per skill with its source', JSON.stringify(await skillRows()) === JSON.stringify(["deployIn the bot's folder · Puts it online", 'releaseFrom the folder above, C:/www', "brainstormingFrom Claude (the machine's user skills) · Ideas first", 'stripe-docsPlugin stripe of Claude']), await skillRows());
    check('… instead of the line of names', await p.isHidden('#info-skills'));
    check('the block is "Skills & commands", the connectors have a block of their own', (await title()) === 'Skills & commands'
        && (await p.textContent('#info-connectors-block > h3')) === 'Connectors', await title());
    check('a card per connector with where it comes from', JSON.stringify(await connectorRows()) === JSON.stringify(["OpenFolkOpenFolk · the app's tools", 'skoolIn the bot\'s folder', 'githubClaude Code · every folder']), await connectorRows());
    await p.click('#info-connector-list li:nth-child(3) .r-text');
    await h.wait(300);
    check('a tap on a connector explains its source', (await p.locator('.r-prompt', { hasText: "Claude Code's user config" }).count()) > 0);
    await p.keyboard.press('Escape');
    await h.wait(200);

    // each block has its search behind a magnifier (2026-12-16)
    check('the searches hide behind their magnifiers', await p.isHidden('#skill-search') && await p.isHidden('#connector-search') && await p.isVisible('#skill-search-button') && await p.isVisible('#connector-search-button'));
    await p.click('#skill-search-button');
    await p.fill('#skill-search', 'ideas');
    await h.wait(100);
    check('the skills search finds what a skill is for', (await skillRows()).length === 1 && (await skillRows())[0].startsWith('brainstorming'), await skillRows());
    await p.fill('#skill-search', 'github');
    await h.wait(100);
    check('… and leaves the connectors alone', JSON.stringify(await skillRows()) === '["Nothing found."]' && (await connectorRows()).length === 3, await skillRows());
    await p.click('#connector-search-button');
    await p.fill('#connector-search', 'claude code');
    await h.wait(100);
    check('the connectors search finds by source too', JSON.stringify(await connectorRows()) === JSON.stringify(['githubClaude Code · every folder']), await connectorRows());

    await p.evaluate(() => openInfo('nina'));
    await h.wait(400);
    check('another bot\'s page starts without the searches', await p.isHidden('#skill-search') && await p.isHidden('#connector-search') && (await p.inputValue('#connector-search')) === '');
    check('a backend before 2026-12-16: the names as cards, no source', JSON.stringify(await connectorRows()) === '["OpenFolk","hub"]', await connectorRows());
    await p.evaluate(() => openInfo('olga'));
    await h.wait(400);
    check('a backend before 2026-12-10: the line of names, no rows, no connectors block', await p.isHidden('#info-connectors-block')
        && (await p.textContent('#info-skills')) === 'deploy (project)' && await p.isVisible('#info-skills') && await p.isHidden('#info-skill-list'));
    check('no errors', h.errors.length === 0, h.errors);
}
