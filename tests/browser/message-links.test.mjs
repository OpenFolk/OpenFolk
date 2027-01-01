// Links and times in messages: a link shows its target on hover (#114), the browser link says whose browser it opens;
// a right click on a link offers to copy that one link, all of them below it (#119); a message's time says "today"
// or the date (with the year when it is another), its tooltip the weekday and full date (#116).
import { bot } from './harness.mjs';

const now = new Date();
const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 5).toISOString();
const lastYear = new Date(now.getFullYear() - 1, 2, 4, 18, 30).toISOString();
const entries = [
    { id: 'old', role: 'assistant', botId: 'sara', text: 'Last year', ts: lastYear },
    { id: 'links', role: 'assistant', botId: 'sara', ts: today,
        text: 'See [the docs](https://docs.example.com/a "Another target") and [the repo](https://git.example.com/b), or [open the browser](#browser).' },
    { id: 'mine', role: 'user', from: 'me', ts: today, text: 'here: https://test.example.com/v1/invite/80ee?ct=LG&p=ios.\n**not bold** (see www.example.org/a_(b)) <b>x</b> me@www.example.net https:// javascript:alert(1)' },
    { id: 'spoken', role: 'user', from: 'me', voice: true, ts: today, text: 'Look at https://voice.example.com, please' },
];

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('sara', 'Sara')], history: { sara: entries } });
    const p = h.page;
    await p.setViewportSize({ width: 1200, height: 800 });
    await p.evaluate(() => {
        window.copied = [];
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (x) => { window.copied.push(x); } } });
    });
    await h.openChat('Sara');
    await h.wait(300);
    const bubble = '.pane:not([hidden]) .bubble[data-eid="links"]';

    const titles = await p.locator(`${bubble} .content a`).evaluateAll((l) => l.map((a) => a.title));
    check('a link shows its full address on hover, not a title of the bot\'s own', titles[0] === 'https://docs.example.com/a' && titles[1] === 'https://git.example.com/b', titles);
    check('the browser link says whose browser it opens', titles[2] === 'Opens the browser of Sara', titles[2]);

    await p.locator(`${bubble} .content a`).nth(1).click({ button: 'right' });
    await h.wait(150);
    const items = await p.locator('#message-menu button').allTextContents();
    check('right click on a link: "Copy link" for it, "Copy links" for all', items.includes('Copy link') && items.includes('Copy links') && items.indexOf('Copy link') < items.indexOf('Copy links'), items);
    await p.locator('#message-menu button', { hasText: /^Copy link$/ }).click();
    await h.wait(100);
    check('… copies only that link', JSON.stringify(await p.evaluate(() => window.copied)) === '["https://git.example.com/b"]', await p.evaluate(() => window.copied));
    await p.locator(`${bubble} .content`).click({ button: 'right', position: { x: 2, y: 2 } });
    await h.wait(150);
    const plain = await p.locator('#message-menu button').allTextContents();
    check('right click beside the links: only "Copy links"', plain.includes('Copy links') && !plain.includes('Copy link'), plain);
    await p.keyboard.press('Escape');

    // the user's own message to a bot: typed text, no Markdown, but its addresses are links (report of the user, 2027-01-01)
    const own = '.pane:not([hidden]) .bubble[data-eid="mine"]';
    const mine = await p.$eval(`${own} .text`, (x) => ({ text: x.textContent, html: x.querySelectorAll('b, strong').length, links: [...x.querySelectorAll('a')].map((a) => [a.textContent, a.href, a.target, a.rel]) }));
    check('own message: its addresses are links, without the end of the sentence', JSON.stringify(mine.links) === JSON.stringify([
        ['https://test.example.com/v1/invite/80ee?ct=LG&p=ios', 'https://test.example.com/v1/invite/80ee?ct=LG&p=ios', '_blank', 'noopener noreferrer'],
        ['www.example.org/a_(b)', 'https://www.example.org/a_(b)', '_blank', 'noopener noreferrer']]), mine.links);
    check('… the text stays as typed', mine.text === entries[2].text && mine.html === 0, mine);
    check('… a link looks like one', await p.$eval(`${own} .text a`, (a) => getComputedStyle(a).textDecorationLine === 'underline' && getComputedStyle(a).color !== getComputedStyle(a.parentElement).color));
    check('a voice message too', await p.$eval('.pane:not([hidden]) .bubble[data-eid="spoken"] .transcript a', (a) => a.href) === 'https://voice.example.com/');
    await p.locator(`${own} .text a`).first().click({ button: 'right' });
    await h.wait(150);
    check('… and the menu copies it', (await p.locator('#message-menu button').allTextContents()).includes('Copy link'));
    await p.keyboard.press('Escape');
    if (process.env.SHOT_DIR) await p.screenshot({ path: `${process.env.SHOT_DIR}/links.png` });

    const stamp = (id) => p.locator(`.pane:not([hidden]) .bubble[data-eid="${id}"] .time .stamp`).evaluate((s) => ({ text: s.textContent, title: s.title }));
    const t1 = await stamp('links');
    check('today: "today" with the time', /^today \d\d:\d\d/.test(t1.text), t1);
    const weekday = new Date(today).toLocaleDateString('en-US', { weekday: 'long' });
    check('… its tooltip: weekday and full date', t1.title.startsWith(weekday) && t1.title.includes(String(now.getFullYear())), t1);
    const t2 = await stamp('old');
    check('another year: the date with the year', t2.text.includes(String(now.getFullYear() - 1)) && t2.text.includes('06:30'), t2);
    check('no page errors', h.errors.length === 0, h.errors);
    await h.close();
}
