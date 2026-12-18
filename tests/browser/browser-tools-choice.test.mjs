// The browser tools per bot (plan 2026-12-10-token-management.md, B2): a choice on the bot's page, saved by itself;
// in the usage, a bot of enough turns that used no browser tool gets the hint to turn them off, one that used only
// Playwright the hint to keep that alone. The hint sends its own frame, the bot stays as it is otherwise.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const web = bot('web', 'Webby', { machine: 'desk', browserTools: 'playwright' });
    const quiet = bot('quiet', 'Quinn', { machine: 'desk' });
    const pw = bot('pw', 'Paula', { machine: 'desk' });
    const used = bot('used', 'Uwe', { machine: 'desk' });
    const base = { engine: 'claude', servers: ['openfolk', 'playwright', 'chrome-devtools'], parts: { openfolk: 3000 } };
    const h = await start({
        online: ['desk'], bots: [web, quiet, pw, used],
        onSend: async (f, push) => {
            if (f.type !== 'usage_summary') return;
            await push({ type: 'usage_summary', machine: 'desk', month: f.month, usage: { bots: {
                quiet: { inputTokens: 100, turns: 25, by: { user: { turns: 25 } }, servers: { openfolk: 3 } },
                pw: { inputTokens: 90, turns: 30, by: { user: { turns: 30 } }, servers: { playwright: 4 } },
                used: { inputTokens: 80, turns: 30, by: { user: { turns: 30 } }, servers: { playwright: 4, 'chrome-devtools': 1 } },
                web: { inputTokens: 70, turns: 5, by: { user: { turns: 5 } } },
            } }, base: { quiet: base, pw: base, used: base, web: base } });
        },
    });
    const p = h.page;

    // the choice on the bot's page
    await p.evaluate(() => openEditor(bot('web')));
    await h.wait(200);
    check('the choice shows the bot\'s', (await p.inputValue('#editor-browser-tools')) === 'playwright');
    await p.selectOption('#editor-browser-tools', 'none');
    await h.wait(300);
    const saved = h.sent.findLast((f) => f.type === 'bot_save');
    check('a choice saves at once', saved?.bot.browserTools === 'none' && saved.bot.name === 'Webby', saved?.bot);
    await p.selectOption('#editor-browser-tools', '');
    await h.wait(300);
    check('"as the machine" saves an empty choice', h.sent.findLast((f) => f.type === 'bot_save')?.bot.browserTools === '');
    // all of Claude's skills instead of the bot's own only (Bot.allSkills): a switch, off for a bot without the field
    check('the skills switch is off', await p.$eval('#editor-all-skills', (x) => !x.checked && x.closest('label').textContent.includes('Load all of Claude')));
    await p.click('#editor-all-skills');
    await h.wait(300);
    check('switched on: saved by itself', h.sent.findLast((f) => f.type === 'bot_save')?.bot.allSkills === true, h.sent.findLast((f) => f.type === 'bot_save')?.bot);
    await p.click('#editor-all-skills');
    await h.wait(300);
    check('… and off again', h.sent.findLast((f) => f.type === 'bot_save')?.bot.allSkills === false);
    await p.keyboard.press('Escape');
    await h.wait(200);

    // the hints in the usage
    await p.click('[data-tab=settings]');
    await h.wait(400);
    const hints = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#settings-usage-list > li')].map((li) => [li.dataset.bot, li.querySelector('.usage-browser-hint')?.textContent.replace(/\s+/g, ' ') ?? ''])));
    check('no browser tool used: the hint to turn them off', hints.quiet.includes('No browser tool used this month, in 25 jobs') && hints.quiet.includes('Turn the browser tools off'), hints.quiet);
    check('only Playwright used: the hint to keep it alone', hints.pw.includes('Only Playwright used') && hints.pw.includes('Keep Playwright only'), hints.pw);
    check('both used: no hint', hints.used === '', hints.used);
    check('too few turns: no hint', hints.web === '', hints.web);
    await p.evaluate(() => document.querySelector('#settings-usage-list > li[data-bot="quiet"] .usage-browser-hint button').click());
    await h.wait(200);
    const off = h.sent.filter((f) => f.type === 'bot_browser_tools');
    check('the hint sends its own frame to the bot\'s machine', off.length === 1 && off[0].botId === 'quiet' && off[0].tools === 'none' && !h.sent.some((f) => f.type === 'bot_save' && f.bot.id === 'quiet'), off);
}
