// A trash can on a skill's row of the bot's page (wish of the user, 2026-12-10): it asks first (a skill shared from a
// folder above or the engine's user skills says the other bots lose it too), then sends skill_delete; the answer redraws
// the list. A plugin's skill has none.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    let skillList = [
        { name: 'deploy', description: 'Puts it online', source: 'folder', key: 'deploy' },
        { name: 'release', description: '', source: 'parent', from: 'C:/www', key: 'release' },
        { name: 'stripe-docs', description: '', source: 'plugin', from: 'stripe', engine: 'claude' },
    ];
    const info = () => ({ skills: [], skillList, connectors: [], claudeMd: '', knowledge: [], routines: [], messages: 2 });
    const h = await start({
        context: { isMobile: false, hasTouch: false }, bots: [bot('hugo', 'Hugo', { machine: 'desk' })],
        onSend: async (f, push) => {
            if (f.type === 'bot_info') await push({ type: 'bot_info', machine: 'desk', botId: f.botId, info: info() });
            if (f.type === 'skill_delete') {
                skillList = skillList.filter((s) => s.key !== f.key);
                await push({ type: 'bot_info', machine: 'desk', botId: f.botId, info: info() });
            }
        },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1400, height: 1000 });
    await p.evaluate(() => openInfo('hugo'));
    await h.wait(400);
    const cans = () => p.$$eval('#info-skill-list li', (l) => l.map((x) => `${x.querySelector('strong').textContent}:${x.querySelector('.skill-delete') ? 'x' : '-'}`).join());
    check('a trash can on each skill but the plugin\'s', await cans() === 'deploy:x,release:x,stripe-docs:-', await cans());

    // the parent's skill: the dialog warns about the other bots; cancel sends nothing
    await p.locator('#info-skill-list li', { hasText: 'release' }).locator('.skill-delete').click();
    await h.wait(200);
    check('it asks first, naming the other bots for a shared one', (await p.textContent('.overlay.ask')).includes('other bots'));
    await p.locator('.overlay.ask [data-cancel]').last().click();
    await h.wait(200);
    check('cancelled: nothing sent', !h.sent.some((f) => f.type === 'skill_delete'));

    await p.locator('#info-skill-list li', { hasText: 'deploy' }).locator('.skill-delete').click();
    await h.wait(200);
    check('the bot\'s own skill: no word about other bots', !(await p.textContent('.overlay.ask')).includes('other bots'));
    await p.locator('.overlay.ask button[type=submit]').last().click();
    await h.wait(300);
    const sent = h.sent.find((f) => f.type === 'skill_delete');
    check('confirmed: skill_delete with source and key', sent && sent.botId === 'hugo' && sent.source === 'folder' && sent.key === 'deploy' && !sent.from, sent);
    check('the answer redraws the list without it', await cans() === 'release:x,stripe-docs:-', await cans());
    check('no errors', h.errors.length === 0, h.errors);
}
