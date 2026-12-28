// The workshop in the marketplace tab (webapp/js/workshop.js): only where the machine announces one; the agents above
// the examples, the one waiting for the user first; its page tests, approves with the fingerprint shown and sends back
// with a note; the texts of a package are text, never HTML.
import { bot } from './harness.mjs';

const agent = (id, stage, more = {}) => ({ id, stage, name: id, role: `Does ${id}`, steps: [], tests: [], errors: [], findings: [], fingerprint: 'f1', ...more });
const preview = {
    stagingId: '0123456789abcdef', id: 'openfolk/research', url: 'workshop:research', ref: '', commit: 'abcdef1234567', tags: [], name: 'Rudolf', role: 'Researches', tone: '', avatar: '',
    publisher: { name: 'OpenFolk' }, license: 'X', engines: { recommended: 'claude', supported: ['claude'] }, approval: 'write', approvalDefault: 'write', foreign: true,
    knowledge: [], routines: [], secrets: [], skills: [], mcp: [], permissions: {}, activeConfig: [], installScripts: [], folder: 'C:/agents/.test/research',
};

export default async function ({ start, check }) {
    let agents = [agent('office', 'building', { errors: ['no openfolk-agent.json'] }),
        agent('research', 'review', { name: 'Rudolf', steps: [{ title: 'Content', done: true }, { title: 'Self test', done: false }], tests: ['Compare <img src=x onerror="window.__pwned=1">'] })];
    const listed = () => ({ type: 'workshop_listed', machine: 'desk', ok: true, folder: 'C:/agents', agents });
    const h = await start({
        bots: [bot('sara', 'Sara', { machine: 'desk' })], online: ['desk'],
        async onSend(f, push) {
            if (f.type === 'workshop') await push(listed());
            if (f.type === 'workshop_test') await push({ type: 'workshop_staged', machine: 'desk', agent: f.agent, ok: true, preview });
            if (f.type === 'workshop_decide') {
                agents = agents.map((a) => (a.id !== f.agent ? a : f.decision === 'approve' ? { ...a, stage: 'approved', approvedAt: new Date().toISOString() }
                    : { ...a, stage: 'building', feedback: { text: f.note, at: new Date().toISOString() } }));
                await push(listed());
            }
        },
    });
    const p = h.page;
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', updatedAt: new Date().toISOString() } });
    const market = async () => {
        await p.click('[data-tab=team]');
        await p.click('#agents-tabs [data-agents=market]');
        await h.wait(250);
    };
    await market();
    check('no workshop announced: only the examples, nothing asked', !(await p.$('.workshop')) && !h.sent.some((f) => f.type === 'workshop'));

    await h.push({ type: 'backend_status', machine: 'desk', since: new Date().toISOString(), changed: [], protocol: 2, minClientProtocol: 2, workshop: true });
    await market();
    check('the workshop above the examples, the one waiting first', await p.isVisible('.workshop') && (await p.locator('[data-workshop]').first().getAttribute('data-workshop')) === 'research'
        && (await p.textContent('.workshop')).includes('1 of 2 steps') && (await p.textContent('.workshop')).includes('Waiting for you: 1') && await p.locator('.market-card[data-agent]').count() === 9);

    await p.click('[data-workshop=office]');
    await h.wait(200);
    check('in progress: no approval, what is wrong is named', await p.isDisabled('[data-act=approve]') && await p.isDisabled('[data-act=test]') && (await p.textContent('#market-page')).includes('no openfolk-agent.json'));
    await p.click('#git-back');
    await h.wait(150);
    check('back: the overview', await p.isVisible('.workshop') && await p.isVisible('.market-grid'));

    await p.click('[data-workshop=research]');
    await h.wait(200);
    check('the page: progress and what to try, as text', (await p.textContent('#git-title')) === 'Rudolf' && (await p.textContent('#market-page')).includes('Compare <img') && !(await p.evaluate(() => window.__pwned)));
    await p.click('[data-act=test]');
    await h.wait(300);
    check('test: the preview, from the workshop', await p.isVisible('#package-preview') && (await p.textContent('#package-curated')).includes('From your workshop') && !(await p.isVisible('#package-foreign'))
        && (await p.inputValue('#package-folder')) === 'C:/agents/.test/research');
    await p.click('#package-back');
    await h.wait(200);
    check('back from the preview: the copy is dropped, the agent is there again', h.sent.some((f) => f.type === 'package_cancel') && !(await p.isVisible('#package')) && await p.isVisible('[data-act=test]'));

    check('sending back needs a note', await p.isDisabled('[data-act=return]'));
    await p.fill('.workshop-return textarea', 'Fewer questions');
    await p.click('[data-act=return]');
    await h.wait(200);
    const back = h.sent.findLast((f) => f.type === 'workshop_decide');
    check('sent back with the note', back.decision === 'return' && back.note === 'Fewer questions' && (await p.textContent('#market-page')).includes('Fewer questions') && await p.isDisabled('[data-act=approve]'));

    agents = agents.map((a) => (a.id === 'research' ? { ...a, stage: 'review', fingerprint: 'f2' } : a));
    await h.push(listed());
    await p.click('[data-act=approve]');
    await h.wait(200);
    const ok = h.sent.findLast((f) => f.type === 'workshop_decide');
    check('approved, for the state shown', ok.decision === 'approve' && ok.fingerprint === 'f2' && (await p.textContent('#market-page')).includes('Approved on'));
}
