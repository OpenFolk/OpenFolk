// A second device opens a chat whose answers were marked elsewhere (#136): it reads the chat before the machines' read
// state has come, so it must not report the chat without the marks and the flag, nor lose them itself. A mark set by
// hand meanwhile, and a state older than what the device knows, do not get overwritten.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const ts = (m) => `2026-12-21T10:${String(m).padStart(2, '0')}:00.000Z`;
    const marks = { p1: { state: 'open', ts: ts(2), text: 'First answer' }, p2: { state: 'done', ts: ts(3) } };
    const h = await start({
        bots: [bot('pdf', 'PDF-Reader'), bot('anna', 'Anna')],
        history: {
            pdf: [
                { id: 'p1', role: 'assistant', botId: 'pdf', text: 'First answer', ts: ts(2) },
                { id: 'p2', role: 'assistant', botId: 'pdf', text: 'Second answer', ts: ts(3) },
            ],
            anna: [{ id: 'a1', role: 'assistant', botId: 'anna', text: 'Hello', ts: ts(4) }],
        },
        context: { isMobile: false, hasTouch: false },
        seenLater: true,
    });
    const p = h.page;
    await p.setViewportSize({ width: 1440, height: 800 });
    const reported = (id) => h.sent.filter((f) => f.type === 'seen' && f.state[id]);
    const bubble = (id) => p.locator(`.pane:not([hidden]) .bubble[data-eid="${id}"]`).getAttribute('class');

    await h.openChat('PDF-Reader');
    await h.wait(1200);
    check('nothing is reported before the machines\' state has come', reported('pdf').length === 0, reported('pdf'));

    await h.push({ type: 'seen', machine: 'desk', all: true, state: { pdf: { until: ts(5), flagged: true, marks, updatedAt: ts(5) } } });
    await h.wait(900);
    check('the marks set elsewhere show here', (await bubble('p1')).includes('marked-open') && (await bubble('p2')).includes('marked-done'), [await bubble('p1'), await bubble('p2')]);
    const e = reported('pdf').at(-1)?.state.pdf;
    check('the read time goes out with the marks and the flag', e && e.until > ts(5) && e.updatedAt > ts(5) && e.flagged === true && e.marks?.p1?.state === 'open' && e.marks?.p2?.state === 'done', e);
    check('what only this device needs is not sent', e && !('marksAt' in e), e);

    // a machine that slept knows an older state without marks
    await h.push({ type: 'seen', machine: 'nas', all: true, state: { pdf: { until: ts(1), updatedAt: ts(1) } } });
    await h.wait(500);
    check('an older state takes no marks away', (await bubble('p1')).includes('marked-open'), await bubble('p1'));

    // the mark is taken away by hand here; the state from before does not bring it back
    await p.locator('.pane:not([hidden]) .bubble[data-eid="p2"] .mark-btn').click();
    await h.push({ type: 'seen', machine: 'nas', all: true, state: { pdf: { until: ts(5), marks, updatedAt: ts(5) } } });
    await h.wait(1100);
    check('a mark taken away here stays away', !(await bubble('p2')).includes('marked') && !reported('pdf').at(-1).state.pdf.marks.p2, reported('pdf').at(-1));
    check('no errors', h.errors.length === 0, h.errors);
}
