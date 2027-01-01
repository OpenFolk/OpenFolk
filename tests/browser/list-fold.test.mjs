// Folding the chat list (wish of the user, 2026-12-30): the built-in headings ("Running now", "Flagged" …) fold like
// the sections, and the button in the list's head folds every heading together with the bots' further chats.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const conv = [{ id: 'aa11', title: 'Login', createdAt: '2026-12-01T00:00:00Z' }];
    const h = await start({
        bots: [bot('run', 'Runner'), bot('flag', 'Flagged Fay'), bot('pdf', 'PDF-Reader', { category: 'kunden', conversations: conv }), bot('cloud', 'Cloud Carlo')],
        categories: [{ id: 'kunden', name: 'Kunden', createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z' }],
    });
    const p = h.page;
    const list = () => p.evaluate(() => [...document.querySelectorAll('#chat-list > li.section, #chat-list > li[data-chat]')]
        .map((li) => (li.classList.contains('section') ? `[${li.textContent}]` : /** @type {HTMLElement} */ (li).dataset.chat)).join(' '));
    const tap = async (sel) => { await p.click(sel); await h.wait(150); };
    await h.push({ type: 'state', machine: 'desk', botId: 'run', state: 'thinking', chatId: 'run', activity: 'Working' });
    await h.push({ type: 'seen', state: { flag: { flagged: true, updatedAt: '2099-01-01T00:00:00.000Z' } } });
    await h.wait(700);
    const open = '[Running now] run [Flagged] flag [Kunden] pdf pdf~aa11 [No section] cloud';
    check('all headings open', (await list()) === open, await list());

    await tap('#chat-list li[data-fold="s:running"]');
    check('"Running now" folds, with its count and the dot of a working bot', (await list()).startsWith('[Running now1] [Flagged] flag')
        && await p.isVisible('#chat-list li[data-fold="s:running"] .dot.thinking'), await list());
    await tap('#chat-list li[data-fold="s:flagged"]');
    check('"Flagged" folds, its flagged chat hidden too', (await list()).startsWith('[Running now1] [Flagged1] [Kunden]'), await list());
    await p.click('#chat-list li[data-fold="s:flagged"]', { button: 'right' });
    check('a built-in heading has no menu', await p.isHidden('#row-menu'));

    await tap('#btn-fold');
    const folded = '[Running now1] [Flagged1] [Kunden1] [No section1]';
    check('the button folds every heading', (await list()) === folded, await list());
    check('… and offers to unfold', (await p.getAttribute('#btn-fold', 'title')) === 'Expand all');
    await p.reload();
    await h.wait(900);
    check('still folded after a reload', !/ (pdf|cloud|flag|run)\b/.test(await list()), await list());
    await tap('#btn-fold');
    check('one tap unfolds everything, the further chats too', (await list()).includes('[Kunden] pdf pdf~aa11 [No section]') && !/\d\]/.test(await list()), await list());

    // every heading folded by hand: what is open inside them does not make the button fold once more
    for (const li of await p.$$eval('#chat-list li.section', (n) => n.map((x) => /** @type {HTMLElement} */ (x).dataset.fold || 'c:' + /** @type {HTMLElement} */ (x).dataset.category))) {
        await tap(li.startsWith('c:') ? `#chat-list li[data-category="${li.slice(2)}"]` : `#chat-list li[data-fold="${li}"]`);
    }
    check('all folded by hand: the button unfolds', (await p.getAttribute('#btn-fold', 'title')) === 'Expand all');
    await tap('#btn-fold');
    check('… with one tap', !/\d\]/.test(await list()), await list());
    check('no errors', h.errors.length === 0, h.errors);
}
