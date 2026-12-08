// The result card (send_result): title, links, checks with their evidence and source, cost, the full answer folded;
// an entry without a card stays a text bubble, and a card's text is the plain fallback older apps show.
import { bot } from './harness.mjs';

const card = {
    title: 'Booking form live', links: [{ label: 'Test system', url: 'https://test.example.org/form' }, { label: 'evil', url: 'javascript:alert(1)' }],
    checks: [
        { name: 'Home page', command: 'curl -s https://test.example.org', output: '200', ok: true, ran: true },
        { name: 'Tests', command: 'npm test', output: 'fail 1', ok: false, ran: true },
        { name: 'Lint', output: '', ok: true, ran: false },
    ],
    costUsd: 0.42, durationMs: 61_000, text: 'Done, **the form** sends to the CRM.',
};
const fallback = '**Booking form live**\n- Test system: https://test.example.org/form\n\n- ✓ Home page → 200\n\nDone, the form sends to the CRM.';

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('hub', 'Hugo')],
        history: { hub: [
            { id: 'a1', role: 'assistant', botId: 'hub', text: fallback, result: card, ts: '2026-11-27T10:00:00Z' },
            { id: 'a2', role: 'assistant', botId: 'hub', text: 'A plain answer.', ts: '2026-11-27T10:01:00Z' },
        ] },
    });
    const p = h.page;
    await h.openChat('Hugo');
    const c = await p.evaluate(() => {
        const b = document.querySelector('[data-eid="a1"]');
        const q = (s) => b && b.querySelector(s);
        return {
            title: q('.result-title')?.textContent, links: [...b.querySelectorAll('.result-links a')].map((a) => `${a.textContent}=${a.getAttribute('href')}`),
            checks: [...b.querySelectorAll('.result-checks li')].map((li) => `${li.className}|${li.querySelector('.result-check-name')?.textContent}|${li.querySelector('.result-output')?.textContent ?? ''}`),
            facts: q('.result-facts')?.textContent, shown: !!q('.result-text') && !q('.result-text summary') && q('.result-text').getClientRects().length > 0, fallbackShown: b.textContent.includes('→ 200'),
        };
    });
    check('title and the safe link only', c.title === 'Booking form live' && c.links.length === 1 && c.links[0] === 'Test system=https://test.example.org/form', c);
    check('checks with mark, source and evidence', c.checks[0] === 'ok|Home pagerun in this job|200' && c.checks[1].startsWith('failed|Tests') && c.checks[1].endsWith('fail 1') && c.checks[2] === 'ok|Lintonly stated|', c.checks);
    check('cost and duration, the full answer shown at once, not the fallback', c.facts.includes('US$ 0.42') && c.shown && !c.fallbackShown, c);
    check('the full answer as Markdown, without unfolding', await p.evaluate(() => document.querySelector('[data-eid="a1"] .result-text strong')?.textContent === 'the form'));
    check('an answer without a card: a text bubble as before', await p.evaluate(() => { const b = document.querySelector('[data-eid="a2"]'); return !b.querySelector('.result-card') && b.textContent.includes('A plain answer.'); }));
}
