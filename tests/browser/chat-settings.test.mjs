// Only the menu button of a chat's head opens something (wish of the user, 2026-12-01): a tap on the title does
// nothing; the button opens the chat menu with the bot's page, for a team chat with its tasks and a tab "Group chat"
// that opens its editor.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('skool', 'Skool Sven'), bot('cloud', 'Cloud Carlo')],
        groups: [{ id: 'team', name: 'Team', avatar: '', members: ['skool', 'cloud'], createdAt: '', updatedAt: '' }],
        context: { isMobile: false, hasTouch: false },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1200, height: 800 });
    const title = '.pane:not([hidden]) [data-el=chat-title]';
    const menu = '.pane:not([hidden]) [data-el=chat-menu]';

    await h.openChat('Skool Sven');
    await h.wait(200);
    await p.click(title);
    await h.wait(200);
    check('a click on the title opens nothing', await p.isHidden('#info') && await p.isHidden('#side-tabs'));
    check('no gear in the head', await p.isHidden('.pane:not([hidden]) [data-el=chat-settings]'));
    await p.click(menu);
    await h.wait(200);
    check('the menu button opens the bot\'s page', await p.isVisible('#info') && (await p.evaluate(() => state.infoChat)) === 'skool');
    await p.keyboard.press('Escape');
    await h.wait(100);

    await h.openChat('Team');
    await h.wait(200);
    await p.click(title);
    await h.wait(200);
    check('group: the title opens nothing either', await p.isHidden('#group-editor'));
    await p.click(menu);
    await h.wait(200);
    check('group: the menu with its tasks and a tab "Group chat"', await p.isVisible('#side-tabs') && (await p.textContent('#side-tabs [data-side=info]')) === 'Group chat');
    await p.click('#side-tabs [data-side=info]');
    await h.wait(200);
    check('group: that tab opens its editor', await p.isVisible('#group-editor'));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
