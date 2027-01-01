// Mission Control (webapp/js/missions.js): the tab with the overview, one mission with its team, tasks, approvals, the
// project's figures and the log, the controls that go to the mission's machine, and the builder from a goal in plain
// words to a started mission. Back goes from a mission to the overview, then out of the page.
import { bot } from './harness.mjs';

const now = new Date().toISOString();
const mission = (extra = {}) => ({
    id: 'm1', name: 'Shop launch', description: '', type: 'SaaS', goal: 'First 10 paying customers', successCriteria: ['10 customers'], abortCriteria: ['Budget used up'],
    risks: [{ text: 'No demand', level: 'high', mitigation: 'Interviews first' }], priority: 'normal', status: 'waiting_approval', progress: 40, autonomy: 2,
    approvalRules: [{ kind: 'delegate', label: 'Delegating', upTo: 1 }, { kind: 'external', label: 'Outside effects', upTo: 2 }],
    budget: { costUsd: 20, turns: 100, money: { amount: 500, currency: 'EUR' } }, spent: { costUsd: 18.5, turns: 12, day: '', turnsToday: 0 },
    cadence: '0 9 * * 1-5', guardrails: { live_payments: false, max_ad_eur: 20 }, killSwitch: false, folder: 'C:/www/shop', machine: 'desk',
    supervisor: 'sara', chatId: 'sara~aa11', team: [{ botId: 'sara', role: 'Lead' }, { botId: 'max', role: 'Research' }],
    milestones: [{ id: 'ms1', title: 'Landing page', status: 'done', doneAt: now }, { id: 'ms2', title: 'First customer', status: 'open' }],
    tasks: [
        { id: 't1', title: 'Interview ten shop owners', detail: '', assignee: 'max', dependsOn: [], status: 'delegated', chatId: 'max~bb22', createdBy: 'supervisor', createdAt: now, updatedAt: now },
        { id: 't2', title: 'Write the offer', detail: '', assignee: 'max', dependsOn: ['t1'], status: 'done', result: 'Offer is in offer.md', createdBy: 'supervisor', createdAt: now, updatedAt: now },
    ],
    approvals: [{ id: 'a1', kind: 'external', title: 'Send the newsletter to 200 contacts', detail: 'Costs nothing, reaches people', requestedBy: 'sara', createdAt: now }],
    results: [], loop: { ticks: 3, errors: 0, lastTick: now, pending: [] }, createdAt: now, updatedAt: now, ...extra,
});
const detail = {
    type: 'mission_detail', id: 'm1', events: [
        { id: 'e1', ts: now, kind: 'decision', by: 'sara', text: 'Start with interviews', data: 'Reason: no data on demand' },
        { id: 'e2', ts: now, kind: 'error', by: 'system', text: 'A source failed', critical: true },
        { id: 'e3', ts: now, kind: 'delegation', by: 'sara', text: '"Interview ten shop owners" delegated to Max' },
    ],
    metrics: {
        kpis: { revenue: { label: 'Revenue', value: 120, unit: 'EUR', target: 1000 }, money_spent: { label: 'Spent', value: 125, unit: 'EUR' } },
        series: { equity: { label: 'Equity', points: [['2026-11-01', 100], ['2026-11-02', 98], ['2026-11-03', 104]] } },
        tables: { orders: { label: 'Orders', columns: ['Id', 'Sum'], rows: [['o1', 49], ['o2', 71]] } },
    },
};

export default async function ({ start, check }) {
    let missions = [mission()];
    const h = await start({
        bots: [bot('sara', 'Sara', { machine: 'desk' }), bot('max', 'Max', { machine: 'desk' })], online: ['desk'], recordDialogs: true,
        onSend: (f, push) => {
            if (f.type === 'missions') push({ type: 'missions', machine: 'desk', missions });
            if (f.type === 'mission_open') push({ ...detail, machine: 'desk' });
            if (f.type === 'mission_propose') {
                push({
                    type: 'mission_proposal', machine: 'desk', proposal: {
                        name: 'Trading', type: 'Trading', description: '', goal: f.text, successCriteria: ['Average 1000 EUR a month'], abortCriteria: ['Loss over 10 %'],
                        risks: [{ text: 'Overfitting', level: 'high', mitigation: 'Out-of-sample tests' }], priority: 'normal', autonomy: 1,
                        approvalRules: [{ kind: 'delegate', label: 'Delegating', upTo: 1 }, { kind: 'limit', label: 'Limits', upTo: 4 }], budget: { costUsd: 10, turns: 50, turnsPerDay: 10 },
                        cadence: '0 9 * * 1-5', guardrails: { mode: 'paper', live: false }, milestones: [{ title: 'Backtests', dueAt: '2026-12-09' }],
                        team: [{ name: 'Tina', area: 'Lead', role: 'Leads', voice: 'female', supervisor: true }, { name: 'Quentin', area: 'Quant', role: 'Strategies', voice: 'male', supervisor: false }],
                    },
                });
            }
        },
    });
    const p = h.page;
    // the arrow inside a tab; a tab's own page has none (phone), the tab bar leads back to the chats
    const back = async () => p.click((await p.isVisible('#git-back')) ? '#git-back' : '[data-tab=bots]');
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', registrationProfile: { company: 'Flowdesk GmbH', city: 'Berlin' }, updatedAt: now } });
    await h.push({ type: 'missions', machine: 'desk', missions });
    await h.push({ type: 'vault', machine: 'desk', entries: [{ id: 'v1', name: 'ALPACA_KEY', note: 'paper', bots: [], missions: ['m1'], createdAt: now, updatedAt: now }, { id: 'v2', name: 'MAIL_PASSWORD', note: '', bots: [], createdAt: now, updatedAt: now }] });
    await h.wait(100);
    // the open decision counts on "Tasks", the tab "Setup" has no badge (wish of the user, 2026-12-12)
    check('the open decision counts on "Tasks", not on "Setup"', (await p.textContent('#tab-tasks-badge')) === '1' && await p.isVisible('#tab-tasks-badge') && !(await p.$('#tab-missions-badge')));

    await p.click('[data-tab=settings]'); await p.click('#settings-missions-open');
    await h.wait(200);
    check('the tab opens the overview', await p.isVisible('#missions-page') && (await p.textContent('#git-title')) === 'Missions');
    check('Mission Control lives in the settings: the entry counts the decision, the tab "Settings" stays marked', (await p.textContent('#settings-missions-badge')) === '1'
        && await p.evaluate(() => document.querySelector('#tab-bar .tab.on')?.dataset.tab) === 'settings' && !(await p.$('#tab-bar [data-tab=missions]')));
    await p.click('#git-back');
    await h.wait(200);
    check('back from the overview: the settings again', await p.evaluate(() => !document.getElementById('settings').hidden && document.getElementById('git-page').hidden));
    // On the PC the same arrow leads back (until 2026-12-08 it had none there, the way back was lost)
    const viewport = p.viewportSize();
    await p.setViewportSize({ width: 1400, height: 900 });
    await h.wait(200);
    await p.click('#settings-missions-open');
    await h.wait(200);
    check('PC: the overview has the arrow back', await p.isVisible('#missions-page') && await p.isVisible('#git-back'));
    await p.click('#git-back');
    await h.wait(200);
    check('PC: back from the overview: the settings again', await p.evaluate(() => !document.getElementById('settings').hidden && document.getElementById('git-page').hidden));
    if (viewport) await p.setViewportSize(viewport);
    await h.wait(200);
    await p.click('#settings-missions-open');
    await h.wait(200);
    check('tiles: one active mission, one decision open', (await p.locator('.mission-tile').first().textContent()).startsWith('1') && (await p.locator('.mission-tile', { hasText: 'decisions open' }).textContent()).startsWith('1'));
    const card = p.locator('.mission-card[data-mission=m1]');
    check('the mission card: name, status, progress, open decision', (await card.textContent()).includes('Shop launch') && (await card.textContent()).includes('Waiting for approval')
        && (await card.textContent()).includes('40 %') && (await card.textContent()).includes('1 decision open'));
    check('the budget near its limit is marked', await card.locator('.usage-bar.warning').count() === 1);

    await card.click();
    await h.wait(200);
    check('the mission opens with its name as title and asks for its log at its machine', (await p.textContent('#git-title')) === 'Shop launch' && h.sent.some((f) => f.type === 'mission_open' && f.id === 'm1' && f.machine === 'desk'));
    const page = await p.textContent('#missions-page');
    check('goal, milestones and risks are shown', page.includes('First 10 paying customers') && page.includes('Landing page') && page.includes('No demand'));
    check('the team at work: Max on his task', (await p.textContent('.mission-member[data-bot=max]')).includes('Interview ten shop owners'));
    check('the hand-over: supervisor to Max on the task', await p.locator('.mission-task[data-task=t1] .mission-flow .avatar').count() === 2);
    check('a finished task shows its result', (await p.textContent('.mission-task[data-task=t2]')).includes('Offer is in offer.md'));
    check('the project\'s figures: a tile, a chart, a table', await p.locator('.mission-tile[data-kpi=revenue]').count() === 1 && await p.locator('.mission-chart svg path.line').count() === 1
        && await p.locator('.mission-table tr').count() === 3);
    check('the log: decision with its basis, the critical event marked', await p.locator('.mission-log-entry[data-kind=decision] details').count() === 1 && await p.locator('.mission-log-entry.critical').count() === 1);
    await p.click('.mission-log .chip:has-text("Critical")');
    await h.wait(100);
    check('the filter shows only critical events', await p.locator('.mission-log-entry').count() === 1);
    const resources = await p.locator('.mission-section', { hasText: 'Resources' }).textContent();
    check('two budgets apart: real money with what the project spent, and the token budget', resources.includes('Real money') && resources.includes('125 / 500 EUR')
        && resources.includes('Token budget') && resources.includes('18.50 / 20 $'), resources);
    check('the mission page says the profile is not allowed', (await p.textContent('.mission-facts')).includes('Not allowed: the team registers nowhere'));
    check('credentials of the mission by name', (await p.textContent('.mission-facts')).includes('ALPACA_KEY') && !(await p.textContent('.mission-facts')).includes('MAIL_PASSWORD'));

    check('rules: what needs approval now at level 2', (await p.textContent('.mission-facts')).includes('Outside effects') && !(await p.textContent('.mission-facts')).includes('Delegating'));

    // the same card as in the chat and on "Tasks" (wish of the user, 2026-12-30)
    const ask = p.locator('#missions-page .approval[data-approval="a1"]');
    check('the approval: the whole text, the answers as a list, each explained', (await ask.locator('pre').textContent()) === 'Costs nothing, reaches people'
        && (await ask.locator('.option strong').allTextContents()).join('|') === 'Allow|Deny' && (await ask.locator('.option-hint').count()) === 2, await ask.textContent());
    await ask.locator('input.free').fill('Only to customers who agreed');
    if (process.env.SHOT) await ask.screenshot({ path: process.env.SHOT });
    await ask.locator('.option', { hasText: 'Allow' }).click();
    await h.wait(100);
    const reply = h.sent.find((f) => f.type === 'mission_approval_reply');
    check('allowing goes to the mission\'s machine with the note', reply?.allow === true && reply.id === 'a1' && reply.missionId === 'm1' && reply.message === 'Only to customers who agreed' && reply.machine === 'desk', reply);
    check('the card says it is being sent', (await ask.getAttribute('class')).includes('sent') && (await ask.locator('.approval-sending').count()) === 1);

    await p.click('.mission-actions button:has-text("Kill switch")');
    await h.wait(200);
    const kill = h.sent.find((f) => f.type === 'mission_control' && f.action === 'kill');
    check('the kill switch asks, then goes to the machine', !!kill && kill.id === 'm1' && kill.machine === 'desk' && (await p.evaluate(() => window.__dialogs || [])).some((d) => d.includes('Stop "Shop launch" at once')));
    missions = [mission({ status: 'paused', killSwitch: true, approvals: [], hold: { by: 'sara', at: now, reason: 'Drawdown limit reached' } })];
    await h.push({ type: 'missions', machine: 'desk', missions });
    await h.wait(200);
    check('killed: shown, the way back is "Release kill switch"', (await p.textContent('.mission-head')).includes('Kill switch on') && await p.isVisible('.mission-actions button:has-text("Release kill switch")')
        && !(await p.isVisible('.mission-actions button:has-text("Pause")')));
    check('no decision open: the badge on "Tasks" is gone', await p.isHidden('#tab-tasks-badge'));
    check('why it stands still: who and the reason under the status', (await p.textContent('.mission-head .mission-hold')).includes('Stopped by Sara')
        && (await p.textContent('.mission-head .mission-hold')).includes('Drawdown limit reached'));

    // Tabs over the mission: anchors to its blocks, the settings the last block of the page itself
    const tabs = async () => p.locator('#missions-tabs .conv-tab').allTextContents();
    check('tabs: one per block, "Overview" first and marked, "Settings" last', (await tabs())[0] === 'Overview' && (await tabs()).includes('Team') && (await tabs()).at(-1) === 'Settings'
        && (await p.locator('#missions-tabs .conv-tab.on').textContent()) === 'Overview', await tabs());
    check('no page of its own for the settings any more', !(await p.isVisible('.mission-actions button:has-text("Settings")')));
    await p.locator('#missions-tabs .conv-tab', { hasText: 'Settings' }).click();
    await h.wait(250);
    const pageBox = await p.locator('#missions-page').boundingBox();
    const formBox = await p.locator('.mission-form[data-mission=m1]').boundingBox();
    check('the tab "Settings" scrolls to the form at the end and is marked', !!pageBox && !!formBox && formBox.y >= pageBox.y - 1 && formBox.y < pageBox.y + pageBox.height
        && (await p.locator('#missions-tabs .conv-tab.on').textContent()) === 'Settings', { pageBox, formBox });
    // The settings of a mission save by themselves: no Save button, typing goes out after a pause, leaving saves too
    check('mission settings: no Save button', !(await p.isVisible('.mission-form button:has-text("Save")')) && !(await p.isVisible('.mission-form button:has-text("Create as draft")')));
    const saves = () => h.sent.filter((f) => f.type === 'mission_save');
    const before = saves().length;
    await p.fill('.mission-form > label [data-field=description]', 'Changed in the settings');
    await h.wait(300);
    check('… typing: not at once', saves().length === before);
    // a frame of the mission meanwhile draws the page anew: the form with the change stays
    await p.click('#git-title');
    await h.push({ type: 'missions', machine: 'desk', missions });
    await h.wait(100);
    check('… a redraw meanwhile keeps the typed change', (await p.inputValue('.mission-form > label [data-field=description]')) === 'Changed in the settings');
    await h.wait(800);
    const auto = saves().at(-1);
    check('… after a pause saved, without starting, the form stays', saves().length === before + 1 && auto.mission.id === 'm1' && auto.mission.description === 'Changed in the settings' && !auto.start
        && await p.isVisible('.mission-form') && (await p.textContent('.mission-saved')) === 'Saved', auto?.mission.description);
    await h.push({ type: 'mission_saved', machine: 'desk', id: 'm1' });
    await h.wait(150);
    check('… the confirmation does not leave the settings', await p.isVisible('.mission-form'));
    await p.fill('.mission-form > label [data-field=description]', 'Changed and left at once');
    await back();
    await h.wait(200);
    check('… leaving right after typing saves it', saves().at(-1).mission.description === 'Changed and left at once' && saves().length === before + 2);
    await p.click('.mission-card[data-mission=m1]');
    await h.wait(200);
    await back();
    await h.wait(200);
    check('back from the page of a mission: the overview, its tabs gone', await p.isVisible('.mission-card') && (await p.textContent('#git-title')) === 'Missions' && await p.isHidden('#missions-tabs'));
    await p.click('.mission-card[data-mission=m1]');
    await h.wait(200);
    await back();
    await h.wait(200);
    check('back: from the mission to the overview', await p.isVisible('.mission-card') && (await p.textContent('#git-title')) === 'Missions');

    // ---- The builder: goal → proposal → start
    await p.click('.mission-actions button:has-text("New mission")');
    await h.wait(100);
    await p.fill('[data-field=goal]', 'Average 1000 EUR a month from trading strategies');
    await p.click('.mission-actions button:has-text("Create proposal")');
    await h.wait(300);
    const asked = h.sent.find((f) => f.type === 'mission_propose');
    check('the goal goes to a machine for a proposal', asked?.text === 'Average 1000 EUR a month from trading strategies');
    check('the proposal is a form with the team to edit', await p.locator('.mission-member-edit').count() === 2 && (await p.inputValue('.mission-member-edit [data-field=name] >> nth=0')) === 'Tina');
    // Leaving the page and coming back: the unsaved proposal is still there, with what was typed into it
    await p.fill('.mission-form > label [data-field=name]', 'Trading paper');
    await p.click('[data-tab=bots]');
    await h.wait(200);
    await p.click('[data-tab=settings]'); await p.click('#settings-missions-open');
    await h.wait(200);
    check('back on the tab: the builder with the proposal and the edit', (await p.textContent('#git-title')) === 'New mission'
        && (await p.inputValue('.mission-form > label [data-field=name]')) === 'Trading paper');
    await back();
    await h.wait(200);
    check('back to the overview: the begun mission waits there', await p.isVisible('.mission-actions button:has-text("Continue the new mission")'));
    await p.click('.mission-actions button:has-text("Continue the new mission")');
    await h.wait(200);
    check('… and opens again', (await p.textContent('#git-title')) === 'New mission' && await p.locator('.mission-member-edit').count() === 2);
    // A reload (relay restart, deploy, app in the background): the unsaved proposal comes back from the device
    await p.fill('.mission-form > label [data-field=name]', 'Trading kept');
    await p.reload();
    await h.wait(800);
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', registrationProfile: { company: 'Flowdesk GmbH', city: 'Berlin' }, updatedAt: now } });
    await h.push({ type: 'missions', machine: 'desk', missions });
    await h.push({ type: 'vault', machine: 'desk', entries: [{ id: 'v1', name: 'ALPACA_KEY', note: 'paper', bots: [], missions: ['m1'], createdAt: now, updatedAt: now }, { id: 'v2', name: 'MAIL_PASSWORD', note: '', bots: [], createdAt: now, updatedAt: now }] });
    await p.click('[data-tab=settings]'); await p.click('#settings-missions-open');
    await h.wait(300);
    check('after a reload: the begun mission waits in the overview', await p.isVisible('.mission-actions button:has-text("Continue the new mission")'));
    await p.click('.mission-actions button:has-text("Continue the new mission")');
    await h.wait(200);
    check('… with the edit made before', (await p.inputValue('.mission-form > label [data-field=name]')) === 'Trading kept' && await p.locator('.mission-member-edit').count() === 2);
    check('the request carried an id, so a reloaded page can take the answer', /^[a-z0-9]+$/.test(asked?.id ?? ''), asked);
    await p.fill('.mission-form > label [data-field=name]', 'Trading');
    await p.check('.mission-vault input[value=v2]');
    check('profile off by default, no entry, fields hidden', !(await p.isChecked('.mission-form [data-field=useProfile]')) && await p.isHidden('.mission-profile-open') && await p.isHidden('.mission-profile'));
    await p.check('.mission-form [data-field=useProfile]');
    // ticked: an entry, the fields in the settings dialog (2026-12-10)
    check('… ticked: an entry saying it takes the central profile', (await p.textContent('.mission-profile-open')).includes('As the central registration profile'));
    await p.click('.mission-profile-open');
    await h.wait(100);
    const dlg = '#settings-dialog .mission-profile';
    check('… the fields in the dialog; empty ones show the central profile, which they take', (await p.inputValue(`${dlg} [data-field="profile.company"]`)) === ''
        && (await p.getAttribute(`${dlg} [data-field="profile.company"]`, 'placeholder')) === 'Flowdesk GmbH');
    await p.fill(`${dlg} [data-field="profile.contact"]`, 'Marco');
    await p.fill(`${dlg} [data-field=profilePurpose]`, 'data providers');
    check('… the entry counts the field of its own', (await p.textContent('.mission-profile-open')).includes('1 fields of its own'));
    await p.click('#settings-dialog-actions [data-close]');
    await h.wait(100);
    await p.fill('.mission-form > label [data-field=folder]', 'C:/www/missions/trading');
    await p.fill('.mission-form > label [data-field=guardrails]', 'mode = paper\nlive = false\nmax_daily_loss_eur = 50');
    await p.click('.mission-actions button:has-text("Start mission")');
    await h.wait(200);
    const save = h.sent.find((f) => f.type === 'mission_save' && f.start);
    check('start: the mission is saved and started on the machine', save?.start === true && save.machine === 'desk' && save.mission.name === 'Trading', save);
    check('… with the team, one supervisor', save?.mission.team.length === 2 && save.mission.team.filter((x) => x.supervisor).length === 1 && save.mission.team[1].voice === 'male');
    check('… the ticked vault entry goes along', JSON.stringify(save?.mission.vault) === '["v2"]', save?.mission.vault);
    check('… the registration profile allowed, with purpose and only the field set for the mission', save?.mission.useProfile === true && save.mission.profilePurpose === 'data providers'
        && JSON.stringify(save.mission.profile) === '{"contact":"Marco"}', save?.mission);
    check('… guardrails typed, milestones with dates, rules kept', save?.mission.guardrails.max_daily_loss_eur === 50 && save.mission.guardrails.live === false
        && save.mission.milestones[0].dueAt === '2026-12-09' && save.mission.approvalRules.some((r) => r.kind === 'limit' && r.upTo === 4), save?.mission);
    missions = [...missions, mission({ id: 'm2', name: 'Trading', status: 'planning', approvals: [], tasks: [] })];
    await h.push({ type: 'missions', machine: 'desk', missions });
    await h.push({ type: 'mission_saved', machine: 'desk', id: 'm2' });
    await h.wait(200);
    check('saved: the new mission opens', (await p.textContent('#git-title')) === 'Trading');
    await h.push({ type: 'error', machine: 'desk', request: 'mission_control', message: 'The mission is not running.' });
    await h.wait(100);
    check('an error of a mission frame is shown', (await p.textContent('body')).includes('The mission is not running.'));

    await back();
    await h.wait(100);
    await back();
    await h.wait(200);
    check('back twice: out of Mission Control', await p.isHidden('#missions-page') || await p.isHidden('#git-page'));
    await p.click('[data-tab=settings]');
    await h.wait(300);
    // one entry in Setup, its fields in the settings dialog (2026-12-10)
    check('settings: the registration profile as an entry with what is filled in', await p.isHidden('#settings-registration-fields')
        && (await p.textContent('#settings-registration-sum')) === 'Flowdesk GmbH · 2 of 11 fields filled in', await p.textContent('#settings-registration-sum'));
    await p.click('#settings-registration-open');
    await h.wait(100);
    check('… the fields in the dialog', await p.isVisible('#settings-dialog #settings-registration-fields') && (await p.inputValue('#settings-registration-fields [data-field=company]')) === 'Flowdesk GmbH');
    await p.fill('#settings-registration-fields [data-field=phone]', '+49 30 1234');
    await h.wait(1000);
    const shared = h.sent.findLast((f) => f.type === 'settings_save');
    check('… saves itself after a pause, all fields', JSON.stringify(shared?.settings.registrationProfile) === '{"company":"Flowdesk GmbH","phone":"+49 30 1234","city":"Berlin"}', shared?.settings);
    await h.close();

    // On a page of its own: the cadence in words, in the time zone of the mission's machine, with the next cycle (#97); only that machine sends them
    const z = await start({ bots: [bot('sara', 'Sara', { machine: 'desk' }), bot('max', 'Max', { machine: 'desk' })], online: ['desk'] });
    await z.push({ type: 'missions', machine: 'desk', missions: [mission()] });
    await z.wait(100);
    await z.page.click('[data-tab=settings]');
    await z.page.click('#settings-missions-open');
    await z.wait(200);
    await z.page.click('.mission-card[data-mission=m1]');
    await z.wait(200);
    const next = new Date(Date.now() + 86_400_000).toISOString();
    await z.push({ type: 'missions', machine: 'desk', missions: [mission({ timeZone: 'Pacific/Kiritimati', nextCycle: next })] });
    await z.wait(200);
    const schedule = await z.page.textContent('.mission-facts');
    check('the cadence in words with the cron text, the machine and its time zone', schedule.includes('(0 9 * * 1-5)') && schedule.includes('local time of the machine DESK (time zone Pacific/Kiritimati)'), schedule);
    check('the next cycle, with the time of the machine where it differs', /next cycle .+\(.+ Pacific\/Kiritimati\)/.test(schedule), schedule);
    await z.push({ type: 'missions', machine: 'other', missions: [mission()] });
    await z.wait(200);
    check('the list of another machine without the zone keeps it', (await z.page.textContent('.mission-facts')).includes('Pacific/Kiritimati'));
    check('no page errors on the schedule', z.errors.length === 0, z.errors);
}
