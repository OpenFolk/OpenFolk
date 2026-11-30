// The notes of the explain mode (explain.js): in the chat a small line each, the notes themselves in a panel of their
// own; the button in the chat's head and the column's tab only for a chat that has some; on a wide screen the fifth
// part of the pinned column, on the phone a page with back. The tool row "explain" is not shown among the tools.
import { bot } from './harness.mjs';

const BOTS = [bot('pdf', 'PDF-Reader'), bot('anna', 'Anna')];
const HISTORY = {
    pdf: [
        { id: 'u1', role: 'user', from: 'me', text: 'Add a save button', ts: '2026-11-29T10:00:00Z' },
        { id: 'x1', role: 'event', text: 'I add a **button** that saves the form, because nothing is kept now.', ts: '2026-11-29T10:00:05Z', botId: 'pdf', explain: 'before' },
        { id: 'a1', role: 'assistant', botId: 'pdf', text: 'Done.', ts: '2026-11-29T10:01:00Z',
            tools: [{ id: 't1', name: 'mcp__openfolk__explain', summary: 'note', ok: true }, { id: 't2', name: 'Edit', summary: 'form.js', ok: true }] },
        { id: 'x2', role: 'event', text: 'The button is there; reload the form to check.', ts: '2026-11-29T10:01:01Z', botId: 'pdf', explain: 'after' },
    ],
};
const button = (p) => p.evaluate(() => { const b = document.querySelector('.pane:not([hidden]) [data-el=chat-explain]'); return { shown: !b.hidden, pressed: b.getAttribute('aria-pressed') }; });

export default async function ({ start, check }) {
    const h = await start({ bots: BOTS, history: HISTORY });
    const p = h.page;
    await p.setViewportSize({ width: 1440, height: 900 });
    await h.openChat('PDF');
    await h.wait(300);

    const lines = await p.$$eval('.pane:not([hidden]) .event.explain-line', (l) => l.map((x) => x.textContent));
    check('in the chat: one small line per note, not the note itself', lines.join('|') === 'Information: what comes next|Information: what changed'
        && !(await p.textContent('.pane:not([hidden]) [data-el=messages]')).includes('saves the form'), lines);
    check('the tool row "explain" is not among the tools', !(await p.textContent('.pane:not([hidden]) [data-el=messages]')).includes('explain'));
    check('the head has the button, not pressed', JSON.stringify(await button(p)) === '{"shown":true,"pressed":"false"}', await button(p));

    // the button opens the panel over the chat with both notes, oldest first
    await p.$eval('.pane:not([hidden]) [data-el=chat-explain]', (b) => b.click());
    await h.wait(200);
    const shown = () => p.evaluate(() => ({
        notes: [...document.querySelectorAll('#explain .explain-note')].map((x) => x.querySelector('.explain-head b').textContent + ': ' + x.querySelector('.explain-text').textContent.trim()),
        page: document.querySelector('#explain .explain-page')?.textContent || '',
        pagerAtBottom: (() => { const b = document.querySelector('#explain .explain-pager'); const s = document.getElementById('explain-panel'); return !b || b.parentElement === s && b === s.lastElementChild; })(),
    }));
    let v = await shown();
    check('before and after that belong together: one page, the only one, no pager', await p.isVisible('#explain') && v.notes.length === 2 && v.notes[0].startsWith('Before: I add a button') && v.notes[1].startsWith('After: The button is there') && await p.isHidden('#explain .explain-pager') && v.pagerAtBottom, v);
    check('Markdown is rendered', (await p.locator('#explain .explain-note strong').count()) === 1);
    check('the button is pressed, the tab "Information" among the tabs', (await button(p)).pressed === 'true'
        && await p.evaluate(() => { const t = document.querySelector('#side-tabs [data-side=explain]'); return !t.hidden && t.classList.contains('on') && t.closest('.overlay')?.id === 'explain'; }));
    const gap = await p.evaluate(() => Math.round(document.querySelector('#explain .side-head').getBoundingClientRect().top - document.getElementById('explain-panel').getBoundingClientRect().top));
    const files = await p.evaluate(() => { document.querySelector('#side-tabs [data-side=files]').click(); return 0; });
    await h.wait(200);
    const gapFiles = await p.evaluate(() => Math.round(document.querySelector('#files .side-head').getBoundingClientRect().top - document.getElementById('files-panel').getBoundingClientRect().top));
    check('no empty line at the top: the head starts as high as in the other panels', gap === gapFiles, { gap, gapFiles, files });
    await p.evaluate(() => document.querySelector('#side-tabs [data-side=explain]').click());
    await h.wait(200);
    await p.mouse.click(500, 450);
    await h.wait(200);
    check('a click beside it closes it', await p.isHidden('#explain'));

    // a tap on a line opens the panel at that note; pinned it is a column of its own
    await p.click('.pane:not([hidden]) .event.explain-line >> nth=0');
    await h.wait(200);
    check('the line opens the panel at its note', await p.isVisible('#explain') && (await p.getAttribute('#explain .explain-note', 'data-id')) === 'x1');
    await p.click('#explain .side-pin');
    await h.wait(200);
    check('pinned: a column next to the chat', await p.evaluate(() => document.querySelector('.app').classList.contains('explain-docked') && getComputedStyle(document.getElementById('explain')).position === 'static'));
    await p.$eval('.pane:not([hidden]) [data-el=chat-explain]', (b) => b.click());
    await h.wait(200);
    check('pinned: a second tap on the button folds it away', await p.isHidden('#explain'));
    await p.$eval('.pane:not([hidden]) [data-el=chat-explain]', (b) => b.click());
    await h.wait(200);
    check('… and the button brings it back', await p.isVisible('#explain'));

    // a new note comes in: the panel lists it
    await h.push({ type: 'user', chatId: 'pdf', entry: { id: 'x3', role: 'event', text: 'Next I tidy up the styles.', ts: '2026-11-29T10:02:00Z', botId: 'pdf', explain: 'before' } });
    await h.wait(200);
    v = await shown();
    check('a new note shows itself at once as page 1 of 2, as a line in the chat too', v.notes.length === 1 && v.notes[0].includes('tidy up') && v.page === '1 / 2' && v.pagerAtBottom
        && (await p.locator('.pane:not([hidden]) .event.explain-line').count()) === 3, v);
    const bar = await p.locator('#explain .explain-pager').boundingBox();
    check('the pager is a low bar', bar && bar.height <= 34, bar);
    await p.click('#explain .explain-pager button >> nth=1');
    await h.wait(100);
    v = await shown();
    check('the arrow pages on to the earlier pair', v.notes.length === 2 && v.page === '2 / 2', v);

    // a chat without notes: no button, no tab; the pinned column shows another part
    await h.openChat('Anna');
    await h.wait(300);
    check('mode off, a chat without notes: no button, no tab, the column falls back to the bot', !(await button(p)).shown && await p.isHidden('#explain')
        && await p.evaluate(() => document.querySelector('#side-tabs [data-side=explain]').hidden) && await p.isVisible('#info'));
    // the mode on in the settings: the button stands in every bot's head, the panel says there is nothing yet
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', explain: true, updatedAt: '2026-11-29T10:05:00Z' } });
    await h.wait(200);
    check('mode on: the button in the head of a chat without notes', (await button(p)).shown);
    await p.$eval('.pane:not([hidden]) [data-el=chat-explain]', (b) => b.click());
    await h.wait(200);
    check('… it opens the panel with "none yet"', await p.isVisible('#explain') && (await p.textContent('#explain-list')).includes('No information'));
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', explain: false, updatedAt: '2026-11-29T10:06:00Z' } });
    await h.wait(200);
    check('mode off again: the button goes', !(await button(p)).shown);

    // the phone: a page with back
    await h.openChat('PDF');
    await h.wait(300);
    await p.setViewportSize({ width: 390, height: 800 });
    await h.wait(300);
    await p.$eval('.pane:not([hidden]) [data-el=chat-explain]', (b) => b.click());
    await h.wait(300);
    check('phone: the notes as a page over the whole width', await p.isVisible('#explain') && (await p.locator('#explain-panel').boundingBox()).width >= 380);
    await p.click('#explain [data-page-back]');
    await h.wait(300);
    check('phone: back leaves the page', await p.isHidden('#explain'));
}
