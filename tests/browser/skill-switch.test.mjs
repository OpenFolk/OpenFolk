// A switch on each skill card of a Claude bot's page (wish of the user, 2026-12-19): off instead of deleting, sent as
// bot_skill by the skill's option name (a plugin's too); the card greys, the answer redraws it. Each card names the
// tokens its line weighed at the last fresh session. With "all skills" the switch shows greyed; Codex skills get none.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    let off = new Set();
    const list = () => [
        { name: 'deploy', description: 'Puts it online', source: 'folder', key: 'deploy', option: 'deploy', tokens: 42 },
        { name: 'stripe-docs', description: '', source: 'plugin', from: 'stripe', engine: 'claude', option: 'stripe:stripe-docs' },
        { name: 'codex-only', description: '', source: 'user', engine: 'codex', key: 'codex-only' },
    ].map((s) => (s.option && off.has(s.option) ? { ...s, off: true } : s));
    const info = () => ({ skills: [], skillList: list(), connectors: [], claudeMd: '', knowledge: [], routines: [], messages: 2 });
    const h = await start({
        context: { isMobile: false, hasTouch: false },
        bots: [bot('hugo', 'Hugo', { machine: 'desk' }), bot('alle', 'Alle', { machine: 'desk', allSkills: true })],
        onSend: async (f, push) => {
            if (f.type === 'bot_info') await push({ type: 'bot_info', machine: 'desk', botId: f.botId, info: info() });
            if (f.type === 'bot_skill') {
                if (f.on) off.delete(f.name); else off.add(f.name);
                await push({ type: 'bot_info', machine: 'desk', botId: f.botId, info: info() });
            }
        },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1400, height: 1000 });
    await p.evaluate(() => openInfo('hugo'));
    await h.wait(400);
    const card = (name) => p.locator('#info-skill-list li').filter({ has: p.locator('strong', { hasText: name }) });
    const switches = () => p.$$eval('#info-skill-list li', (l) => l.map((li) => `${li.querySelector('strong').textContent}:${li.querySelector('.skill-switch') ? (li.querySelector('.skill-switch').checked ? 'on' : 'off') : '-'}`).join());
    check('a switch on each Claude skill, on; none for a Codex skill', await switches() === 'deploy:on,stripe-docs:on,codex-only:-', await switches());
    const sub = await card('deploy').locator('.r-text span').textContent();
    check('the card names the tokens of its line', sub.includes('42 tokens per session'), sub);

    await card('stripe-docs').locator('.skill-switch').click();
    await h.wait(300);
    const sent = h.sent.findLast((f) => f.type === 'bot_skill');
    check('off: bot_skill with the plugin\'s option name', sent?.name === 'stripe:stripe-docs' && sent.on === false && sent.botId === 'hugo', sent);
    check('the switch did not open the skill\'s page', !(await p.isVisible('#detail-dialog')));
    check('the answer redraws it off and greyed', await switches() === 'deploy:on,stripe-docs:off,codex-only:-' && (await card('stripe-docs').getAttribute('class')).includes('off'), await switches());
    await card('stripe-docs').locator('.skill-switch').click();
    await h.wait(300);
    check('on again', h.sent.findLast((f) => f.type === 'bot_skill')?.on === true && await switches() === 'deploy:on,stripe-docs:on,codex-only:-', await switches());
    check('the trash and the switch side by side', (await card('deploy').locator('.card-tools .skill-trash, .card-tools .skill-switch').count()) === 2);

    // a bot that gets all skills: the switch shows, greyed, and says why
    await p.evaluate(() => openInfo('alle'));
    await h.wait(400);
    const greyed = await card('deploy').locator('.skill-switch').evaluate((x) => ({ disabled: x.disabled, title: x.title }));
    check('with all skills: greyed, the tooltip says why', greyed.disabled && greyed.title.includes('all skills'), greyed);
    check('no page errors', h.errors.length === 0, h.errors);
}
