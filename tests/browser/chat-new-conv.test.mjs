// The tabs above a bot's chat are always there, with the main chat alone too, and their "+" starts a new conversation
// of that bot on its machine; the head has no "+" of its own. A team chat has no tabs; "+" is disabled while the bot's
// machine sleeps.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        online: ['desk'],
        bots: [bot('pdf', 'PDF-Reader', { machine: 'desk' }), bot('anna', 'Anna', { machine: 'desk' })],
        groups: [{ id: 'team', name: 'Team', avatar: '', members: ['pdf', 'anna'], createdAt: '', updatedAt: '' }],
    });
    const p = h.page;
    // one pane, the one in front
    await p.setViewportSize({ width: 390, height: 844 });
    const plus = '.pane:not([hidden]) .conv-tab.conv-new';
    await h.openChat('PDF');
    check('a bot without conversations: the tabs with the main chat and "+", none in the head', await p.isVisible(plus) && (await p.getAttribute(plus, 'aria-label')) === (await p.evaluate(() => t('conversation.new')))
        && (await p.locator('.pane:not([hidden]) .conv-tab[data-chat]').count()) === 1 && (await p.locator('.pane:not([hidden]) header.bar [data-el=chat-new-conv]').count()) === 0);
    await p.click(plus);
    await h.wait(150);
    const made = h.sent.findLast((f) => f.type === 'conversation_new');
    check('a tap asks the bot\'s machine for a new conversation', made?.botId === 'pdf' && made.machine === 'desk', made);
    await p.evaluate(() => openChat('g:team'));
    await h.wait(150);
    check('a team chat: no tabs, no "+"', !(await p.isVisible(plus)) && await p.isHidden('.pane:not([hidden]) [data-el=conv-tabs]'));
    await h.push({ type: 'agents', online: [] });
    await h.wait(150);
    await p.evaluate(() => openChat('pdf'));
    await h.wait(150);
    check('machine asleep: disabled', await p.isDisabled(plus));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
