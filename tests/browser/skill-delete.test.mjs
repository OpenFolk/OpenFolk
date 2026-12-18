// A trash can on a skill's row of the bot's page (wish of the user, 2026-12-10): it asks first (a skill shared from a
// folder above or the engine's user skills says the other bots lose it too), then sends skill_delete; the answer redraws
// the list. A plugin's skill has none.
import { bot } from './harness.mjs';

/** Taps a skill's card (closing the page of another): its page opens. */
async function openSkill(p, name) {
    if (await p.isVisible('#detail-dialog')) await p.click('#detail-dialog [data-close]');
    await p.locator('#info-skill-list li strong').getByText(name, { exact: true }).click();
    await p.waitForSelector('#detail-dialog:not([hidden])');
}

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
    const names = () => p.$$eval('#info-skill-list li strong', (l) => l.map((x) => x.textContent).join());
    const cans = [];
    for (const name of ['deploy', 'release', 'stripe-docs']) {
        await openSkill(p, name);
        cans.push(`${name}:${await p.isVisible('#detail-delete') ? 'x' : '-'}`);
    }
    check('Delete on the page of each skill but the plugin\'s', cans.join() === 'deploy:x,release:x,stripe-docs:-', cans);
    await openSkill(p, 'release');
    const tip = await p.getAttribute('#detail-delete', 'title');
    check('its tooltip says what deleting means, for a shared one that the other bots lose it', tip.includes('can no longer use it') && tip.includes('every other bot'), tip);

    // the parent's skill: the dialog warns about the other bots; cancel sends nothing
    await p.click('#detail-delete');
    await h.wait(200);
    check('it asks first, naming the other bots for a shared one', (await p.textContent('.overlay.ask')).includes('other bots'));
    await p.locator('.overlay.ask [data-cancel]').last().click();
    await h.wait(200);
    check('cancelled: nothing sent', !h.sent.some((f) => f.type === 'skill_delete'));

    await openSkill(p, 'deploy');
    check('the bot\'s own skill: the tooltip names no other bots', !(await p.getAttribute('#detail-delete', 'title')).includes('every other bot'));
    await p.click('#detail-delete');
    await h.wait(200);
    check('the bot\'s own skill: no word about other bots', !(await p.textContent('.overlay.ask')).includes('other bots'));
    await p.locator('.overlay.ask button[type=submit]').last().click();
    await h.wait(300);
    const sent = h.sent.find((f) => f.type === 'skill_delete');
    check('confirmed: skill_delete with source and key', sent && sent.botId === 'hugo' && sent.source === 'folder' && sent.key === 'deploy' && !sent.from, sent);
    check('the page closes, the answer redraws the list without it', await p.isHidden('#detail-dialog') && await names() === 'release,stripe-docs', await names());

    // straight from the card (wish of the user, 2026-12-17): a trash can on hover, none on the plugin's card
    const trashes = await p.$$eval('#info-skill-list li', (l) => l.map((li) => `${li.querySelector('strong')?.textContent}:${li.querySelector('.skill-trash') ? 'x' : '-'}`).join());
    check('a trash can on each card but the plugin\'s', trashes === 'release:x,stripe-docs:-', trashes);
    const card = p.locator('#info-skill-list li', { hasText: 'release' });
    await card.hover();
    await card.locator('.skill-trash').click();
    await h.wait(200);
    check('the card\'s trash asks first, without opening the page', await p.isHidden('#detail-dialog') && (await p.textContent('.overlay.ask')).includes('other bots'));
    await p.locator('.overlay.ask button[type=submit]').last().click();
    await h.wait(300);
    const fromCard = h.sent.findLast((f) => f.type === 'skill_delete');
    check('confirmed on the card: skill_delete of that skill', fromCard?.key === 'release' && fromCard.source === 'parent' && fromCard.from === 'C:/www', fromCard);
    check('the list redraws without it', await names() === 'stripe-docs', await names());
    check('no errors', h.errors.length === 0, h.errors);
}
