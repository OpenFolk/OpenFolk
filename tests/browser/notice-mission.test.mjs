// An alert of a mission's approval leads to the approval on the mission's page, not into the mission's chat: the tab
// "Missions" opens with that mission, scrolled to the card, which lights up.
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
    await h.push({ type: 'notifications', machine: 'desk', list: [{
        id: 'n-m', kind: 'approval', title: 'Shop launch · approval needed', body: 'Send the newsletter', url: '/?chat=sara~aa11&mission=m1&approval=a1',
        chatId: 'sara~aa11', botId: 'sara', ts: now, updatedAt: now,
    }] });
    await h.wait(150);
    await p.click('[data-tab=machines]');
    await h.wait(300);
    await p.click('#notice-list [data-notice="n-m"] button');
    await h.wait(600);
    const at = await p.evaluate(() => {
        const g = document.getElementById('git-page');
        const card = document.querySelector('#missions-page [data-approval="a1"]');
        const box = document.getElementById('missions-page').getBoundingClientRect();
        const r = card && card.getBoundingClientRect();
        return { page: g.hidden ? '' : g.dataset.page, title: document.getElementById('git-title').textContent, card: !!card, lit: !!card && card.classList.contains('highlighted'), inView: !!r && r.top >= box.top - 2 && r.top < box.bottom };
    });
    check('a tap on the alert opens the mission\'s page at the approval, not its chat', at.page === 'missions' && at.title === 'Shop launch' && at.card && at.lit && at.inView, at);
    check('… and reads the alert', h.sent.some((f) => f.type === 'notification_read' && f.ids.includes('n-m')));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
