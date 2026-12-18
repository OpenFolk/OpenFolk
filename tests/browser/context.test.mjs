// Context size: in the ring next to the composer's plus, its menu with the figures, a hint from 300k, "Compact" and
// "Clear context" (wish of the user, 2026-12-02); the bot's page no longer shows it. Update via frame, separate per
// conversation.
import { bot, onDialog } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('pdf', 'PDF-Reader', { conversations: [{ id: 'aa11', title: 'On the side', createdAt: '' }] })] });
    const p = h.page;
    await onDialog(p, (d) => d.accept());
    const ring = '.pane:not([hidden]) [data-el=context-ring]';
    const menu = '.pane:not([hidden]) [data-el=header-menu]';
    // the ring's tooltip names the figure; '' while it is hidden
    const sub = () => p.evaluate((sel) => { const r = document.querySelector(sel); return r && !r.hidden ? r.getAttribute('title') || '' : ''; }, ring);
    // the ring's menu: opened with a tap, read, closed with a second tap
    const info = async (sel = '.menu-info :is(strong, span)') => {
        await p.click(ring);
        await h.wait(100);
        const t = await p.locator(`${menu} ${sel}`).allTextContents();
        await p.click(ring);
        await h.wait(100);
        return t.join('');
    };
    const page = async () => {
        await p.evaluate(() => openTitlePage());
        await h.wait(100);
        const t = (await p.locator('#info-switches').textContent()) || '';
        await p.click('#info [data-page-back]');
        await h.wait(100);
        return t;
    };
    await h.openChat('PDF');
    check('without a measurement no ring', (await sub()) === '' && (await p.locator(ring).isHidden()));
    await h.push({ type: 'context', botId: 'pdf', tokens: 42000 });
    await h.wait(100);
    check('the ring names the size', (await sub()) === 'context 42k', await sub());
    check('its menu shows the exact number without hint', (await info()) === 'Context: 42,000 tokens', await info());
    check('the bot\'s page no longer shows the context', !(await page()).includes('Context'));
    await h.push({ type: 'context', botId: 'pdf', tokens: 595697 });
    await h.wait(100);
    check('large context in the ring', (await sub()) === 'context 596k', await sub());
    check('from 300k with a recommendation', (await info()).startsWith('Context: 595,697 tokensLarge:'), await info());
    check('hint colored', (await info('.menu-info.large strong')) !== '');
    // "Compact" sends Claude's /compact into the chat
    await p.click(ring);
    await h.wait(100);
    const chips = await p.locator(`${menu} .context-actions button`).allTextContents();
    check('one word each, "Details" last: "Compact", "Handover", "Clear", "Details"', chips.join('|') === 'Compact|Handover|Clear|Details', chips);
    await p.click(`${menu} [data-action=compact]`);
    await h.wait(100);
    check('"Compact" sends /compact and closes the menu', h.sent.some((f) => f.type === 'send' && f.chatId === 'pdf' && f.text === '/compact')
        && (await p.locator(menu).isHidden()));
    // "New session with handover": the bot writes a note, the next message starts afresh with it (every engine)
    await p.click(ring);
    await h.wait(100);
    await p.click(`${menu} [data-action=handover]`);
    await h.wait(100);
    check('"New session with handover" sends handover', h.sent.some((f) => f.type === 'handover' && f.chatId === 'pdf') && (await p.locator(menu).isHidden()));
    // "Clear context": the figure goes at once, before the machine's frame
    await p.click(ring);
    await h.wait(100);
    check('"Clear" says what it costs', ((await p.getAttribute(`${menu} [data-action=restart]`, 'title')) || '').includes('base load again'));
    await p.click(`${menu} [data-action=restart]`);
    await h.wait(200);
    check('after "Clear context" a new session and no ring, at once', h.sent.some((f) => f.type === 'restart' && f.chatId === 'pdf') && (await sub()) === '', await sub());
    await h.push({ type: 'context', botId: 'pdf', tokens: 0 });
    await h.wait(100);
    check('the machine\'s frame confirms it', (await sub()) === '', await sub());
    await h.push({ type: 'context', botId: 'pdf', tokens: 9000 });
    await h.wait(100);
    check('a new figure shows again', (await sub()) === 'context 9k', await sub());
    await p.click('[data-el=btn-back]');
    await p.locator('#chat-list li.sub').click();
    await h.wait(200);
    await h.push({ type: 'context', botId: 'pdf~aa11', tokens: 1250000 });
    await h.wait(100);
    check('the conversation has its own size (millions)', (await sub()) === 'context 1.3M', await sub());
    check('its menu: its own size', (await info()) === 'Context: 1,250,000 tokensLarge: every message sends all of it along. For a new topic better start a new chat.', await info());
}
