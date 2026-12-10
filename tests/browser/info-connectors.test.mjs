// The bot's page lists its skills one per row with where each comes from, and its connectors (MCP servers) below them
// (wishes of the user, 2026-12-10); a backend from before shows the line of skill names alone, as before.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    let connectors = ['OpenFolk', 'skool (project)', 'github'];
    const skillList = [
        { name: 'deploy', description: 'Puts it online', source: 'folder' },
        { name: 'release', description: '', source: 'parent', from: 'C:/www' },
        { name: 'brainstorming', description: 'Ideas first', source: 'user', engine: 'claude' },
        { name: 'stripe-docs', description: '', source: 'plugin', from: 'stripe', engine: 'claude' },
    ];
    const h = await start({
        bots: [bot('hugo', 'Hugo'), bot('olga', 'Olga')],
        onSend: async (f, push) => {
            if (f.type !== 'bot_info') return;
            const info = { skills: ['deploy (project)'], claudeMd: '', knowledge: [], routines: [], messages: 2, ...(f.botId === 'hugo' ? { connectors, skillList } : {}) };
            await push({ type: 'bot_info', machine: 'desk', botId: f.botId, info });
        },
    });
    const p = h.page;
    await p.evaluate(() => openInfo('hugo'));
    await h.wait(400);
    const shown = () => p.evaluate(() => ({ title: document.querySelector('#info-skills')?.closest('.info-block')?.querySelector('h3')?.textContent, skills: document.getElementById('info-skills').textContent, connectors: document.getElementById('info-connectors').hidden ? null : document.getElementById('info-connectors').textContent }));
    const a = await shown();
    const rows = await p.$$eval('#info-skill-list li', (n) => n.map((x) => x.textContent));
    check('one row per skill with its source', JSON.stringify(rows) === JSON.stringify(["deployIn the bot's folder · Puts it online", 'releaseFrom the folder above, C:/www', "brainstormingFrom Claude (the machine's user skills) · Ideas first", 'stripe-docsPlugin stripe of Claude']), rows);
    check('… instead of the line of names', await p.isHidden('#info-skills'));
    check('the block "Skills, commands & connectors": the skills, then the connectors', a.title === 'Skills, commands & connectors' && a.connectors === 'Connectors: OpenFolk · skool (project) · github', a);
    await p.evaluate(() => openInfo('olga'));
    await h.wait(400);
    const b = await shown();
    check('a backend from before: the line of names, no rows, no connectors line', b.connectors === null && b.skills === 'deploy (project)' && await p.isVisible('#info-skills') && await p.isHidden('#info-skill-list'), b);
    check('no errors', h.errors.length === 0, h.errors);
}
