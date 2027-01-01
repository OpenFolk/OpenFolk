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
    // the claude.ai connectors, a switch each (Bot.connectors, 2026-12-27)
    let has = ['Spotify'];
    let waiting = {};
    const mona = () => ({ skills: [], skillList: [], claudeMd: '', knowledge: [], routines: [], messages: 2, connectorList: [{ name: 'OpenFolk', source: 'openfolk' }, ...['Gmail', 'Spotify'].map((name) => ({ name, source: 'claudeAi', on: has.includes(name), ...waiting }))] });
    const h = await start({
        bots: [bot('hugo', 'Hugo'), bot('olga', 'Olga'), bot('nina', 'Nina'), bot('mona', 'Mona')],
        onSend: async (f, push) => {
            if (f.type === 'bot_connectors') has = f.names;
            if (f.botId === 'mona' && (f.type === 'bot_info' || f.type === 'bot_connectors')) { await push({ type: 'bot_info', machine: 'desk', botId: 'mona', info: mona() }); return; }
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
    await p.evaluate(() => openInfo('mona'));
    await h.wait(400);
    const switches = () => p.$$eval('#info-connector-list li', (l) => l.map((li) => `${li.querySelector('strong').textContent}:${li.querySelector('.switch') ? (li.querySelector('.switch').checked ? 'on' : 'off') : '-'}`).join());
    check('a switch on each claude.ai connector, none on the others', await switches() === 'OpenFolk:-,Gmail:off,Spotify:on', await switches());
    await p.locator('#info-connector-list li', { hasText: 'Gmail' }).locator('.switch').click();
    await h.wait(300);
    check('on: the whole list goes to the backend', JSON.stringify(h.sent.findLast((f) => f.type === 'bot_connectors')) === JSON.stringify({ type: 'bot_connectors', botId: 'mona', names: ['Gmail', 'Spotify'] })
        || JSON.stringify(h.sent.findLast((f) => f.type === 'bot_connectors')?.names) === '["Gmail","Spotify"]', h.sent.findLast((f) => f.type === 'bot_connectors'));
    check('… and the answer redraws the block', await switches() === 'OpenFolk:-,Gmail:on,Spotify:on', await switches());
    has = ['Spotify'];
    waiting = { waiting: true };
    await h.push({ type: 'bot_info', machine: 'desk', botId: 'mona', info: mona() });
    await h.wait(200);
    check('the machine switch off: a chosen one says it waits', (await connectorRows()).join('|').includes('Spotifyclaude.ai account · waits for the switch in the setup') && !(await connectorRows()).join('|').includes('Gmailclaude.ai account · waits'), await connectorRows());

    // ---- a server of the bot's folder is signed in to on its card (2026-12-30)
    const asked = () => h.sent.filter((f) => f.type === 'mcp_servers');
    const answer = async (state) => { await h.push({ type: 'mcp_servers', machine: 'desk', botId: 'hugo', state }); await h.wait(80); };
    const card = '#detail-dialog .mcp-servers';
    const shop = { name: 'skool', status: 'needs-auth', url: 'https://mcp.example.com/mcp' };
    await p.evaluate(() => openInfo('hugo'));
    await h.wait(400);
    check('the page alone asks no machine', asked().length === 0, asked());
    await p.click('#info-connector-list li:nth-child(2) .r-text');
    await h.wait(100);
    check('the card of a folder\'s server asks for its state, hidden until the answer', asked().length === 1 && asked()[0].botId === 'hugo' && asked()[0].action === 'list' && await p.isHidden(card), asked());
    await answer({ servers: [shop, { name: 'other', status: 'connected' }] });
    check('this server alone, not signed in, nothing to add or remove', (await p.locator(`${card} [data-server]`).count()) === 1 && (await p.textContent(`${card} .mcp-status`)) === 'Not signed in'
        && (await p.locator(`${card} .mcp-remove, ${card} .mcp-add-open`).count()) === 0);
    await p.click(`${card} .mcp-sign-in`);
    check('signing in names bot and server', asked().at(-1).action === 'sign_in' && asked().at(-1).name === 'skool' && asked().at(-1).botId === 'hugo', asked().at(-1));
    await answer({ servers: [shop], signIn: { name: 'skool', url: 'https://example.com/authorize?state=s' } });
    check('the page of the service as a link', (await p.getAttribute(`${card} .mcp-signin-link`, 'href')) === 'https://example.com/authorize?state=s');
    await p.fill(`${card} .mcp-callback`, 'http://localhost:4321/callback?code=c&state=s');
    await p.setViewportSize({ width: 390, height: 844 });
    await h.wait(150);
    check('on a phone nothing runs over the edge', (await p.$$eval(`${card} button, ${card} input, ${card} a`, (n) => n.filter((x) => x.getBoundingClientRect().right > window.innerWidth).length)) === 0);
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
    await p.click(`${card} .mcp-signin-finish`);
    check('the pasted address goes to the machine', asked().at(-1).action === 'callback' && asked().at(-1).callback === 'http://localhost:4321/callback?code=c&state=s' && asked().at(-1).botId === 'hugo', asked().at(-1));
    await answer({ servers: [{ ...shop, status: 'connected', tools: 9 }] });
    check('signed in: connected, with "Sign out"', (await p.textContent(`${card} .mcp-status`)) === 'Connected · 9 tools' && await p.isVisible(`${card} .mcp-sign-out`) && !(await p.$(`${card} .mcp-signin`)));
    check('no errors', h.errors.length === 0, h.errors);
}
