// How full the context is: in the header's name line right after the role (the line below stays free for what the bot
// is doing), with the model's window a bar with the percentage (green, amber from 40 %, red from 80 %), the exact
// figures in its tooltip and on the bot's page, a mark in the list from 80 %. Without a window the figure.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('pdf', 'PDF-Reader')] });
    const p = h.page;
    const gauge = () => p.evaluate(() => {
        const g = document.querySelector('[data-el=chat-name] .context-gauge');
        const fill = g?.querySelector('.fill');
        return g ? { level: g.classList[1], value: g.querySelector('.value')?.textContent, title: g.getAttribute('title'), width: fill?.style.width, color: getComputedStyle(fill).backgroundColor } : null;
    });
    const mark = () => p.locator('#chat-list .context-full').count();
    await h.openChat('PDF');
    await h.push({ type: 'context', botId: 'pdf', tokens: 42000 });
    await h.wait(100);
    check('without a window no bar, the figure after the role', (await gauge()) === null && (await p.locator('[data-el=chat-name] .context-figure').textContent()) === 'context 42k' && (await p.locator('[data-el=chat-sub]').textContent()) === '');

    await h.push({ type: 'context', botId: 'pdf', tokens: 300000, max: 1000000 });
    await h.wait(100);
    const green = await gauge();
    check('the bar right after the role in the name line, the line below free', await p.evaluate(() => document.querySelector('[data-el=chat-name]').lastElementChild?.classList.contains('context-gauge')
        && document.querySelector('[data-el=chat-sub]').textContent === ''));
    check('the bar with its percentage alone, the figures in its tooltip', green?.value === '30%' && green.width === '30%' && green.title.includes('300,000'), green);
    check('green up to 40 %', green?.level === 'ok', green);

    await h.push({ type: 'context', botId: 'pdf', tokens: 588000, max: 1000000 });
    await h.wait(100);
    const amber = await gauge();
    check('amber from 40 %, not the accent', amber?.level === 'warning' && amber.color === 'rgb(202, 138, 4)', amber);
    check('the exact figures in the tooltip', amber?.title === '588,000 of 1,000,000 tokens (59%)', amber?.title);
    check('no mark in the list below 80 %', (await mark()) === 0);
    await p.evaluate(() => openTitlePage());
    await h.wait(100);
    const page = (await p.locator('#info-switches .menu-info strong').allTextContents()).join('');
    check('the bot\'s page: the figures with the window', page === 'Context: 588,000 of 1,000,000 tokens (59%)', page);
    await p.click('#info [data-page-back]');
    await h.wait(100);

    await h.push({ type: 'context', botId: 'pdf', tokens: 170000, max: 200000 });
    await h.wait(100);
    const red = await gauge();
    check('red from 80 %', red?.level === 'critical' && red.value === '85%', red);
    check('a mark in the list from 80 %, with the figures', (await mark()) === 1
        && (await p.locator('#chat-list .context-full').getAttribute('title')) === 'Context almost full: 170,000 of 200,000 tokens (85%)');

    await h.push({ type: 'context', botId: 'pdf', tokens: 0 });
    await h.wait(100);
    check('a new session: bar and mark gone', (await gauge()) === null && (await mark()) === 0);
    await h.push({ type: 'context', botId: 'pdf', tokens: 9000 });
    await h.wait(100);
    check('the next figure without a window: no bar', (await gauge()) === null);
}
