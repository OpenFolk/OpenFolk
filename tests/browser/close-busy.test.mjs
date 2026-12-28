// Closing a chat that still works asks first (wish of the user, 2026-12-28): "Cancel" keeps it open, a finished chat
// closes without a question, and closing several asks once.
import { bot, onDialog } from './harness.mjs';

export default async function ({ start, check }) {
    const conversations = ['aa11', 'bb22', 'cc33'].map((id) => ({ id, title: `Chat ${id}`, createdAt: '' }));
    const h = await start({ bots: [bot('skool', 'Skool Sven', { conversations })] });
    const p = h.page;
    await p.setViewportSize({ width: 1440, height: 800 });
    await h.openChat('Skool');
    await h.wait(300);
    const asked = [];
    let accept = false;
    await onDialog(p, (d) => { asked.push(d.message()); return accept ? d.accept() : d.dismiss(); });
    const closed = () => h.sent.filter((f) => f.type === 'conversation_archive' && f.on).map((f) => f.chatId);
    const tab = (id) => `.pane:not([hidden]) .conv-tab[data-chat="${id}"]`;
    const close = async (id) => { await p.hover(tab(id)); await p.click(`${tab(id)} .conv-close`); await h.wait(300); };
    const work = (id) => p.evaluate((c) => { state.states[c] = 'thinking'; state.activeChats[c] = c; renderChatList(); }, id);

    await work('skool~aa11');
    await close('skool~aa11');
    check('a working chat: asked, with its name', asked.length === 1 && asked[0].includes('Chat aa11'), asked);
    check('"Cancel" keeps it open', closed().length === 0 && await p.isVisible(tab('skool~aa11')), closed());
    accept = true;
    await close('skool~aa11');
    check('confirmed: closed', asked.length === 2 && closed().join() === 'skool~aa11', [asked, closed()]);
    await close('skool~bb22');
    check('a finished chat closes without a question', asked.length === 2 && closed().at(-1) === 'skool~bb22', [asked, closed()]);

    await work('skool~cc33');
    accept = false;
    await p.click(tab('skool'), { button: 'right' });
    await p.click('#row-menu [data-action="close-all"]');
    await h.wait(300);
    check('"Close all" asks once too, "Cancel" closes none', asked.length === 3 && closed().length === 2, [asked, closed()]);
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
