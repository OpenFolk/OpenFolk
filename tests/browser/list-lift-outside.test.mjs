// The list holds its drawing while a press on it runs. On Linux and macOS the right-click menu opens on pressing, so the
// button is lifted on the menu and not on the list: the list goes on after that all the same, not only after five seconds.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('anna', 'Anna')] });
    const p = h.page;
    await p.setViewportSize({ width: 1280, height: 800 });
    const names = () => p.evaluate(() => [...document.querySelectorAll('#chat-list li[data-chat]')].map((li) => li.dataset.chat).join());
    const row = await p.locator('#chat-list li[data-chat="anna"]').boundingBox();
    await p.mouse.move(row.x + 80, row.y + row.height / 2);
    await p.mouse.down({ button: 'right' });
    h.state.bots.push(bot('bert', 'Bert'));
    await h.sendBots();
    await h.wait(700);
    check('while pressed the list stays as it is', (await names()) === 'anna', await names());
    await p.mouse.move(900, 500);
    await p.mouse.up({ button: 'right' });
    await h.waitList();
    check('lifted beside the list: the list is up to date', (await names()).split(',').sort().join() === 'anna,bert', await names());
    check('no page errors', h.errors.length === 0, h.errors);
}
