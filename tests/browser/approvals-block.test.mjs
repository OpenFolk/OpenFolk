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
        bots: [bot('sara', 'Sara', { machine: 'desk', conversations: [{ id: 'aa11', title: 'Shop launch', createdAt: now }] }), bot('max', 'Max', { machine: 'desk' })], online: ['desk'],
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
    const rows = await p.evaluate(() => [...document.querySelectorAll('#approval-block .approval')].map((k) => k.dataset.approval + ':' + k.querySelector('.approval-head strong').textContent + ':' + (k.querySelector('.approval-late:not([hidden])')?.textContent ?? '') + ':' + k.querySelector('.approval-what').textContent));
    check('the block "Approvals" lists the mission\'s and the bot\'s approval', (await p.textContent('#approval-block .task-block-name')) === 'Approvals'
        && JSON.stringify(rows) === JSON.stringify(['a1:Sara asks:Shop launch:Send the newsletter', 'ap1:Sara wants to::npm publish']), rows);
    // the same card as in the chat (wish of the user, 2026-12-30): the whole step, the answers as a list, each explained
    const own = p.locator('#approval-block [data-approval="ap1"]');
    check('the whole step and every answer with what it leads to', (await own.locator('pre').textContent()) === 'npm publish --access public'
        && (await own.locator('.option strong').allTextContents()).join('|') === 'Allow|Always allow|Deny' && (await own.locator('.option .option-hint').count()) === 3, await own.textContent());
    check('the step in the color of text, not of the muted list around it', await own.locator('pre').evaluate((e) => getComputedStyle(e).color === getComputedStyle(document.body).color));
    check('a security prompt: nothing recommended, no "Later", no "Pass on"', (await own.locator('.option-recommended, .ask-tool').count()) === 0);
    await own.locator('input.free').fill('not today');
    await h.push({ type: 'approval', machine: 'desk', approval: { id: 'ap9', chatId: 'max', botId: 'max', kind: 'tool', tool: 'Bash', summary: 'npm test', detail: '', ts: new Date().toISOString() } });
    await h.wait(150);
    check('another approval arrives: the note stays, with its focus', await own.locator('input.free').evaluate((f) => f.value === 'not today' && f === document.activeElement) && (await p.locator('#approval-block .approval').count()) === 3);
    await h.push({ type: 'approval_done', machine: 'desk', id: 'ap9', chatId: 'max', result: 'approved' });
    await h.wait(150);
    await p.click('#approval-block [data-approval="ap1"] button:has-text("Deny")');
    await h.wait(150);
    check('"Deny" answers the bot\'s approval on its machine', h.sent.some((f) => f.type === 'approval_reply' && f.id === 'ap1' && f.allow === false && f.message === 'not today' && f.machine === 'desk'));
    await p.click('#approval-block [data-approval="a1"] .task-work');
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

    // The same approvals as cards of the supervisor in the mission's chat (wish of the user, 2026-12-26)
    const change = { id: 'a2', kind: 'change', title: 'The team proposes a change', detail: 'Too few buyers\n\nGoal: 10 → 3', requestedBy: 'sara', createdAt: now };
    const tools = { id: 'a3', kind: 'tools', title: 'Add the tool server "shop"', detail: '', requestedBy: 'max', createdAt: now };
    mission.approvals = [change, tools];
    await h.push({ type: 'missions', machine: 'desk', missions: [mission] });
    await p.evaluate(async () => (await import('/js/chat.js')).openChat('sara~aa11'));
    await h.wait(300);
    const card = (id) => p.locator(`.messages .approval[data-approval="${id}"]`);
    const text = await card('a2').textContent();
    check('the mission\'s chat shows the change as a card of the supervisor', text.includes('Sara') && text.includes('The team proposes a change') && text.includes('Goal: 10 → 3'), text);
    check('it waits for the user, but no turn runs: no "Stop"', (await p.locator('[data-el=working]:visible').textContent()).includes('Waiting for you') && (await p.locator('[data-el=btn-stop]:visible').count()) === 0);
    check('allow and deny, nothing to allow for good', (await card('a2').locator('.option').count()) === 2);
    check('a member\'s request comes from the supervisor and names the member', (await card('a3').locator('.approval-head').textContent()).includes('Sara') && (await card('a3').textContent()).includes('Asked for by Max'));
    await card('a2').locator('input.free').fill('Three is fine');
    await h.push({ type: 'missions', machine: 'desk', missions: [mission] });
    await h.wait(100);
    check('another list of missions keeps the typed note', (await card('a2').locator('input.free').inputValue()) === 'Three is fine');
    await card('a2').locator('.option').first().click();
    await h.wait(100);
    const reply = h.sent.findLast((f) => f.type === 'mission_approval_reply');
    check('"Allow" on the card answers the mission with the note', reply.id === 'a2' && reply.missionId === 'm1' && reply.allow === true && reply.message === 'Three is fine' && reply.machine === 'desk', reply);
    check('the card says it is being sent', (await card('a2').getAttribute('class')).includes('sent'));
    mission.approvals = [tools];
    await h.push({ type: 'missions', machine: 'desk', missions: [mission] });
    await h.wait(150);
    check('answered: the card is gone, the other stays', (await card('a2').count()) === 0 && (await card('a3').count()) === 1);
    await card('a3').scrollIntoViewIfNeeded();
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
