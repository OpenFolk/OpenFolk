// Commands beside the skills on the bot's page and a button to run either (wish of the user, 2026-12-10): a command
// shows with its slash and the word "Command"; the button starts a new chat with the bot whose first message is the
// entry's run text, and a command is deleted as one (kind 'command').
import { bot } from './harness.mjs';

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
    const rows = await p.$$eval('#info-skill-list li', (l) => l.map((x) => ({
        name: x.querySelector('strong').textContent, line: x.querySelector('.r-text span').textContent, run: Boolean(x.querySelector('.skill-run')),
    })));
    check('the command with its slash and the word for it', rows[1]?.name === '/review' && rows[1].line.startsWith('Command · '), rows);
    check('a run button where there is a run text', rows.map((r) => r.run).join() === 'true,true,false', rows);
    check('the heading names the commands', (await p.textContent('#info-skills-block h3, h3[data-i18n="info.skills"]'))?.includes('commands'));

    await p.locator('#info-skill-list li', { hasText: '/review' }).locator('.skill-run').click();
    await h.wait(400);
    const made = h.sent.find((f) => f.type === 'conversation_new');
    const sent = h.sent.find((f) => f.type === 'send');
    check('a new chat with the bot', made && made.botId === 'hugo', made);
    check('… whose first message is the command', sent && sent.chatId === `hugo~${made?.id}` && sent.text === '/review', sent);
    check('… and it is open', await p.evaluate(() => activePane().chatId) === `hugo~${made?.id}`);

    await p.evaluate(() => openInfo('hugo'));
    await h.wait(400);
    await p.locator('#info-skill-list li', { hasText: '/review' }).locator('.skill-delete').click();
    await h.wait(200);
    check('deleting a command asks about the command', (await p.textContent('.overlay.ask')).includes('Delete command "/review"?'));
    await p.locator('.overlay.ask button[type=submit]').last().click();
    await h.wait(300);
    const del = h.sent.find((f) => f.type === 'skill_delete');
    check('… and sends it as one', del && del.kind === 'command' && del.key === 'git/review.md' && del.source === 'folder', del);
    check('no errors', h.errors.length === 0, h.errors);
}
