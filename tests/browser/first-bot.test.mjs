// The first start after the setup: a machine is ready but there is no bot yet. The chat list says in plain words what a
// bot is and opens the editor for a new one; with a bot it is gone.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    let h = await start({ online: ['desk'], bots: [] });
    let p = h.page;
    await h.wait(300);
    check('no bot yet: a card for the first bot in the list', await p.isVisible('#chat-list .first-bot')
        && (await p.textContent('#chat-list .first-bot h2')) === 'Your first bot', await p.locator('#chat-list').innerText());
    await p.click('#chat-list .first-bot button');
    await h.wait(200);
    check('… its button opens the editor for a new bot', await p.isVisible('#editor-form'));
    await h.close?.();

    h = await start({ online: ['desk'], bots: [bot('anna', 'Anna')] });
    p = h.page;
    await h.wait(300);
    check('with a bot: no card for the first bot', !(await p.isVisible('#chat-list .first-bot')));
}
