// Claude's guess at the next message stands greyed in the empty box: Tab or the arrow puts it into the box (not sent),
// typing hides it, sending uses it up, '' from the backend takes it away, and the history brings it along.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('pdf', 'PDF-Reader')] });
    const p = h.page;
    await h.openChat('PDF');
    const box = '[data-el=text]';
    const arrow = '[data-el=btn-suggest]';
    const plain = await p.getAttribute(box, 'placeholder');
    check('no guess: no arrow', await p.isHidden(arrow));

    await h.push({ type: 'suggestion', machine: 'desk', chatId: 'pdf', text: 'Run the tests' });
    await h.wait(100);
    check('guess as placeholder, arrow shown', (await p.getAttribute(box, 'placeholder')) === 'Run the tests' && await p.isVisible(arrow));

    await p.fill(box, 'x');
    await h.wait(50);
    check('typing: arrow gone, own placeholder back', await p.isHidden(arrow) && (await p.getAttribute(box, 'placeholder')) === plain);
    await p.fill(box, '');
    await h.wait(50);
    check('box empty again: guess back', await p.isVisible(arrow));

    await p.focus(box);
    await p.keyboard.press('Tab');
    await h.wait(50);
    const sentBefore = h.sent.filter((f) => f.type === 'send').length;
    check('Tab: guess in the box, focus stays, nothing sent', (await p.inputValue(box)) === 'Run the tests'
        && await p.evaluate(() => document.activeElement?.getAttribute('data-el') === 'text') && sentBefore === 0);

    await p.click('[data-el=btn-send]');
    await h.wait(100);
    await p.fill(box, '');
    await h.wait(50);
    check('sent: guess used up', await p.isHidden(arrow) && (await p.getAttribute(box, 'placeholder')) === plain);

    await h.push({ type: 'suggestion', machine: 'desk', chatId: 'pdf', text: 'Deploy it' });
    await h.wait(100);
    await p.click(arrow);
    await h.wait(50);
    check('arrow: guess in the box', (await p.inputValue(box)) === 'Deploy it');
    await p.fill(box, '');

    await h.push({ type: 'suggestion', machine: 'desk', chatId: 'pdf', text: '' });
    await h.wait(100);
    check("'' from the backend: gone", await p.isHidden(arrow));

    await h.push({ type: 'history', machine: 'desk', chatId: 'pdf', entries: [{ role: 'user', text: 'a', ts: new Date().toISOString() }, { role: 'assistant', text: 'b', ts: new Date().toISOString() }], live: [], suggestion: 'Commit it' });
    await h.wait(100);
    check('history brings the guess along', (await p.getAttribute(box, 'placeholder')) === 'Commit it');
}
