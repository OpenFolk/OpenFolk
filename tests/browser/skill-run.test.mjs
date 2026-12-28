// Commands beside the skills on the bot's page and a button to run either (wish of the user, 2026-12-10): a command
// shows with its slash and the word "Command"; the button starts a new chat with the bot whose first message is the
// entry's run text, and a command is deleted as one (kind 'command').
import { bot } from './harness.mjs';

/** Taps a skill's card (closing the page of another): its page opens. */
async function openSkill(p, name) {
    if (await p.isVisible('#detail-dialog')) await p.click('#detail-dialog [data-close]');
    await p.locator('#info-skill-list li strong').getByText(name, { exact: true }).click();
    await p.waitForSelector('#detail-dialog:not([hidden])');
}

export default async function ({ start, check }) {
    let skillList = [
        { name: 'deploy', description: 'Puts it online', source: 'folder', key: 'deploy', run: '/deploy' },
        { name: 'review', description: 'Reviews the diff', source: 'folder', key: 'git/review.md', kind: 'command', run: '/review' },
        { name: 'old', description: '', source: 'folder', key: 'old' },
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
    const rows = await p.$$eval('#info-skill-list li', (l) => l.map((x) => ({ name: x.querySelector('strong').textContent, line: x.querySelector('.r-text span').textContent })));
    check('the command with its slash and the word for it', rows[1]?.name === '/review' && rows[1].line.startsWith('Command · '), rows);
    const runs = [];
    for (const r of rows) {
        await openSkill(p, r.name);
        runs.push(await p.isVisible('#detail-dialog .actions button[data-action=run]'));
    }
    check('its page: a run button where there is a run text', runs.join() === 'true,true,false', runs);
    await openSkill(p, '/review');
    check('its page: the name, where it comes from, what it is for', (await p.textContent('#detail-title')) === '/review' && (await p.textContent('#detail-sub')).startsWith('Command · ')
        && (await p.textContent('#detail-body .r-prompt')) === 'Reviews the diff');
    // Run sits in the bar at the bottom (wish of the user, 2026-12-22), which stays at the dialog's bottom edge
    const bar = await p.$eval('#detail-dialog .actions', (a) => {
        const d = /** @type {HTMLElement} */ (a.closest('.dialog')).getBoundingClientRect(), r = a.getBoundingClientRect();
        return { sticky: getComputedStyle(a).position === 'sticky', gap: Math.round(d.bottom - r.bottom), order: [...a.children].filter((b) => !b.hidden).map((b) => b.dataset.action || (b.hasAttribute('data-close') ? 'close' : b.id)) };
    });
    check('… in the bar at the bottom edge, after Delete and Close', bar.sticky && Math.abs(bar.gap) <= 1 && bar.order.join() === 'detail-delete,close,run', bar);
    check('the heading names the commands', (await p.textContent('#info-skills-block h3, h3[data-i18n="info.skills"]'))?.includes('commands'));

    await p.click('#detail-dialog button[data-action=run]');
    await h.wait(400);
    const made = h.sent.find((f) => f.type === 'conversation_new');
    const sent = h.sent.find((f) => f.type === 'send');
    check('a new chat with the bot', made && made.botId === 'hugo', made);
    check('… whose first message is the command', sent && sent.chatId === `hugo~${made?.id}` && sent.text === '/review', sent);
    check('… and it is open, the pages gone', await p.evaluate(() => activePane().chatId) === `hugo~${made?.id}` && await p.isHidden('#detail-dialog'));

    await p.evaluate(() => openInfo('hugo'));
    await h.wait(400);
    await openSkill(p, '/review');
    check('a command\'s Delete says so in its tooltip', (await p.getAttribute('#detail-delete', 'title')).includes('command\'s file'));
    await p.click('#detail-delete');
    await h.wait(200);
    check('deleting a command asks about the command', (await p.textContent('.overlay.ask')).includes('Delete command "/review"?'));
    await p.locator('.overlay.ask button[type=submit]').last().click();
    await h.wait(300);
    const del = h.sent.find((f) => f.type === 'skill_delete');
    check('… and sends it as one', del && del.kind === 'command' && del.key === 'git/review.md' && del.source === 'folder', del);
    check('no errors', h.errors.length === 0, h.errors);
}
