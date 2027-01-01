// A running answer is rendered in pieces (2027-01-01): what stands before the last block that began after an empty
// line never changes again and keeps its elements, only the rest is rendered anew with every chunk. A list or a code
// block with empty lines in it stays one; the finished text is rendered in one piece once more.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('pdf', 'PDF-Reader', { machine: 'desk' })] });
    const p = h.page;

    const cut = (text, from) => p.evaluate(([text, from]) => window.stableCut(text, from), [text, from]);
    const at = async (text, from) => text.slice(await cut(text, from));
    check('cut: nothing to cut in one paragraph', (await cut('One line\nand another\n')) === 0);
    check('cut: before the last block after an empty line', (await at('First.\n\nSecond.\n\n## Third\n\nFour')) === '## Third\n\nFour' && (await at('First.\n\n## Head\nmore')) === '## Head\nmore');
    check('cut: the line still being written decides nothing yet', (await at('First.\n\nSec')) === 'First.\n\nSec' && (await at('First.\n\nSecond\n')) === 'Second\n');
    check('cut: not inside a code block with empty lines', (await at('Text.\n\n```js\na\n\nb\n')) === '```js\na\n\nb\n' && (await at('Text.\n\n```js\na\n\nb\n```\n\nAfter\n')) === 'After\n');
    // a line that may go on with a list does not start a piece: whether it does is not known from here
    check('cut: a list with empty lines between its items stays whole, so does what is indented', (await cut('Intro.\n\n1. one\n\n2. two\n\n   more\n\n- x\n')) === 0
        && (await at('Intro.\n\n- a\n\n- b\n\nDone\n')) === 'Done\n' && (await at('A.\n\nB.\n\n- a\n\n- b\n')) === 'B.\n\n- a\n\n- b\n');
    check('cut: from an earlier cut on, the same', (await cut('A.\n\nB.\n\nC.\n', 4)) === 8 && (await cut('A.\n\nB.\n\nC.\n', 8)) === 8);

    await h.openChat('PDF-Reader');
    const delta = async (text) => { await h.push({ type: 'delta', machine: 'desk', chatId: 'pdf', botId: 'pdf', text }); };
    const shape = () => p.evaluate(() => {
        const c = document.querySelector('.answer.live .bubble .content');
        return c ? [...c.children].map((n) => n.tagName.toLowerCase() + (n.className ? `.${n.className}` : '')).join(' ') : '';
    });
    await delta('First paragraph.\n\n');
    await delta('## Head\n\nSecond ');
    await h.wait(400);
    check('the answer shows as it comes', (await shape()) === 'p h2 p', await shape());
    await p.evaluate(() => { document.querySelector('.answer.live .content p').__mine = true; });
    await delta('paragraph goes on.\n\n1. one\n\n2. two\n\n```js\nconst a = 1;\n\nconst b = 2;\n```\n\nLast ');
    await h.wait(500);
    await delta('words.');
    await h.wait(500);
    const state = await p.evaluate(() => {
        const c = document.querySelector('.answer.live .content');
        return { kept: c.querySelector('p')?.__mine === true, lists: c.querySelectorAll('ol').length, items: c.querySelectorAll('ol > li').length,
            code: c.querySelectorAll('pre').length, codeText: c.querySelector('pre code')?.textContent, bars: c.querySelectorAll('.code-block .code-bar').length,
            second: c.querySelectorAll('p')[1]?.textContent, last: c.lastElementChild?.textContent };
    });
    check('what was finished keeps its elements', state.kept, state);
    check('… a paragraph that went on is rendered anew, whole', state.second === 'Second paragraph goes on.', state.second);
    check('… the list is one list, the code block one block with its empty line and one bar', state.lists === 1 && state.items === 2 && state.code === 1 && state.codeText === 'const a = 1;\n\nconst b = 2;\n' && state.bars === 1, state);
    check('… the end of the text is there', state.last === 'Last words.', state.last);
    const pieces = await shape();

    // a tool: the text so far is finished and rendered in one piece, the same as in pieces
    await h.push({ type: 'tool', machine: 'desk', chatId: 'pdf', botId: 'pdf', tool: { id: 't1', name: 'Bash', summary: 'ls' } });
    await h.wait(300);
    const whole = await p.evaluate(() => {
        const c = document.querySelector('.answer.live .bubble .content');
        const one = document.createElement('div');
        one.innerHTML = window.md('First paragraph.\n\n## Head\n\nSecond paragraph goes on.\n\n1. one\n\n2. two\n\n```js\nconst a = 1;\n\nconst b = 2;\n```\n\nLast words.');
        // without the bar above the code block, which the chat adds
        const shown = c.cloneNode(true);
        for (const bar of shown.querySelectorAll('.code-bar')) bar.remove();
        return { same: shown.textContent.replace(/\s+/g, ' ') === one.textContent.replace(/\s+/g, ' '), streaming: c.parentElement.classList.contains('streaming') };
    });
    check('finished: rendered in one piece, with the same content and shape', whole.same && !whole.streaming && (await shape()) === pieces, { whole, shape: await shape(), pieces });
    check('no errors', h.errors.length === 0, h.errors);
}
