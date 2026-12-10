// What the bot gets at the start (wish of the user, 2026-12-10): a folded block of the bot's page; unfolding asks the
// bot's machine (bot_prompt) and shows each part folded with its length, OpenFolk's open. Another bot's page folds it.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const parts = [
        { part: 'openfolk', text: 'You are "Hugo" (Hub). Answer in German.' },
        { part: 'instructions', text: 'Content of C:/www/CLAUDE.md:\n\nUse PHP 8.5.' },
        { part: 'memory', text: '- [Answers in German](a.md)' },
    ];
    const h = await start({
        context: { isMobile: false, hasTouch: false }, bots: [bot('hugo', 'Hugo', { machine: 'desk' }), bot('anna', 'Anna', { machine: 'desk' })],
        onSend: async (f, push) => {
            if (f.type === 'bot_prompt') await push({ type: 'bot_prompt', machine: 'desk', botId: f.botId, engine: 'claude', parts });
        },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1400, height: 1000 });
    await p.evaluate(() => openInfo('hugo'));
    await h.wait(300);
    check('folded, nothing asked yet', !(await p.$eval('#info-prompt', (d) => d.open)) && !h.sent.some((f) => f.type === 'bot_prompt'));
    await p.click('#info-prompt > summary');
    await h.wait(300);
    const asked = h.sent.find((f) => f.type === 'bot_prompt');
    check('unfolded: asks the bot\'s machine', asked && asked.botId === 'hugo', asked);
    const shown = await p.$$eval('#info-prompt-parts .prompt-part', (l) => l.map((d) => ({ part: d.dataset.part, open: d.open, head: d.querySelector('summary').textContent, text: d.querySelector('pre').textContent })));
    check('three parts, OpenFolk\'s open, each with its length', shown.length === 3 && shown[0].open && !shown[1].open && shown[0].head.includes('From OpenFolk') && shown[1].head.includes('CLAUDE.md') && /\d+ characters/.test(shown[2].head), shown);
    check('the text as it is', shown[1].text.includes('Use PHP 8.5.'), shown[1].text);
    await p.evaluate(() => openInfo('anna'));
    await h.wait(200);
    check('another bot\'s page: folded again', !(await p.$eval('#info-prompt', (d) => d.open)));
    check('no errors', h.errors.length === 0, h.errors);
}
