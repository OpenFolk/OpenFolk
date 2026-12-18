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
