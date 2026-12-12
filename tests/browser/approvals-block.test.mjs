// The block "Approvals" on top of the tab "Tasks" (wish of the user, 2026-12-12): a mission's approval and a bot's
// approval in its chat, each with allow and deny, counted on "Tasks", none on "Setup". A tap on a mission's approval leads
// to it on the mission's page (scrolled to the card, which lights up), not into the mission's chat.
import { bot } from './harness.mjs';

const now = new Date().toISOString();
const mission = {
    id: 'm1', name: 'Shop launch', description: '', type: 'SaaS', goal: 'First 10 paying customers', successCriteria: [], abortCriteria: [], risks: [],
    priority: 'normal', status: 'waiting_approval', progress: 40, autonomy: 2, approvalRules: [], budget: { costUsd: 20, turns: 100 },
    spent: { costUsd: 1, turns: 2, day: '', turnsToday: 0 }, cadence: '', guardrails: {}, killSwitch: false, folder: 'C:/www/shop', machine: 'desk',
    supervisor: 'sara', chatId: 'sara~aa11', team: [{ botId: 'sara', role: 'Lead' }], milestones: [],
    tasks: Array.from({ length: 12 }, (_, i) => ({ id: `t${i}`, title: `Task ${i}`, detail: '', assignee: 'sara', dependsOn: [], status: 'open', createdBy: 'supervisor', createdAt: now, updatedAt: now })),
    approvals: [{ id: 'a1', kind: 'external', title: 'Send the newsletter', detail: '', requestedBy: 'sara', createdAt: now }],
    results: [], loop: { ticks: 1, errors: 0, lastTick: now, pending: [] }, createdAt: now, updatedAt: now,
};

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('sara', 'Sara', { machine: 'desk', conversations: [{ id: 'aa11', title: 'Shop launch', createdAt: now }] })], online: ['desk'],
        onSend: (f, push) => {
            if (f.type === 'missions') push({ type: 'missions', machine: 'desk', missions: [mission] });
            if (f.type === 'mission_open') push({ type: 'mission_detail', machine: 'desk', id: 'm1', events: [] });
        },
    });
    const p = h.page;
    await h.push({ type: 'missions', machine: 'desk', missions: [mission] });
    await h.push({ type: 'approval', machine: 'desk', approval: { id: 'ap1', chatId: 'sara', botId: 'sara', kind: 'tool', tool: 'Bash', summary: 'npm publish', detail: 'npm publish --access public', ts: now } });
    await h.wait(150);
    const badge = (id) => p.evaluate((id) => { const b = document.getElementById(id); return !b || b.hidden ? null : b.textContent; }, id);
    check('no badge on "Setup"', !(await p.$('#tab-missions-badge')) && !(await p.$('[data-tab=settings] .tab-badge')));
    check('"Tasks" counts both approvals', (await badge('tab-tasks-badge')) === '2', await badge('tab-tasks-badge'));
    await p.click('#tab-tasks');
    await h.wait(300);
    const rows = await p.evaluate(() => [...document.querySelectorAll('#approval-block .approval-item')].map((li) => li.dataset.approval + ':' + li.querySelector('.task-tag').textContent + ':' + li.querySelector('.task-title').textContent));
    check('the block "Approvals" lists the mission\'s and the bot\'s approval', (await p.textContent('#approval-block .task-block-name')) === 'Approvals'
        && JSON.stringify(rows) === JSON.stringify(['a1:Shop launch · Sara:Send the newsletter', 'ap1:Sara:Bash: npm publish']), rows);
    await p.click('#approval-block [data-approval="ap1"] button:has-text("Deny")');
    await h.wait(150);
    check('"Deny" answers the bot\'s approval on its machine', h.sent.some((f) => f.type === 'approval_reply' && f.id === 'ap1' && f.allow === false && f.machine === 'desk'));
    await p.click('#approval-block [data-approval="a1"] .task-row');
    await h.wait(600);
    const at = await p.evaluate(() => {
        const g = document.getElementById('git-page');
        const card = document.querySelector('#missions-page [data-approval="a1"]');
        const box = document.getElementById('missions-page').getBoundingClientRect();
        const r = card && card.getBoundingClientRect();
        return { page: g.hidden ? '' : g.dataset.page, title: document.getElementById('git-title').textContent, card: !!card, lit: !!card && card.classList.contains('highlighted'), inView: !!r && r.top >= box.top - 2 && r.top < box.bottom };
    });
    check('a tap on the mission\'s approval opens the mission\'s page at the approval, not its chat', at.page === 'missions' && at.title === 'Shop launch' && at.card && at.lit && at.inView, at);
    // "Allow" on the mission's approval goes to the mission's machine
    await p.click('#tab-tasks');
    await h.wait(300);
    await p.click('#approval-block [data-approval="a1"] button:has-text("Allow")');
    await h.wait(150);
    check('"Allow" answers the mission\'s approval on its machine', h.sent.some((f) => f.type === 'mission_approval_reply' && f.missionId === 'm1' && f.id === 'a1' && f.allow === true && f.machine === 'desk'));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
