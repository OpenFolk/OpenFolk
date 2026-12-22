// Setup › AI services › Claude › Change: the sign-ins (claude-signins.js, 2026-12-17; in Claude's dialog since
// 2026-12-22, no block of their own, the row counts them): the own login and further sign-ins of the
// same person per machine, the switch at a limit (off by default, only with a second sign-in) with the note that every
// sign-in must be one's own, adding one by its token (sent once, the field emptied), removing one; for an account that
// is not the machine's owner its own key with fallback and caps. The status page names the sign-in the bars show.
const PLACEHOLDER = 'sk-ant-oat01-test-only-not-a-real-token-xxxxxxxx';
const SETTINGS = {
    claudeAuth: 'subscription', claudeFallback: 'limit', claudeKeyBudgetUsd: 0, engineAuth: {}, disabledEngines: [], shutdown: true, shutdownDelaySeconds: 60, afterWake: 'ifIdle', afterWakeSeconds: 300,
    afterWakeWaitMinutes: 60, idleMinutes: 15, handoverIde: true, handoverTerminal: true, voiceModel: '', voiceDevice: 'auto', voicePreload: true,
    gitPushUser: '', gitPushHost: '',
};
const OFFERS = { shutdown: true, ide: true, terminal: true, voice: true };
const NO_KEYS = { codex: false, cursor: false, copilot: false, antigravity: false };

export default async function ({ start, check }) {
    const h = await start({ online: ['desk'] });
    const p = h.page;
    const sent = (type) => h.sent.filter((f) => f.type === type);
    await h.push({ type: 'machine_settings', machine: 'desk', anthropicKey: false, gitPushToken: false, engineKeys: NO_KEYS, shutdownMethod: 'script', offers: OFFERS, settings: SETTINGS });
    await h.push({ type: 'setup_status', machine: 'desk', relay: 'embedded', container: false, engines: { claude: 'ready', codex: 'ready', cursor: 'missing', copilot: 'ready', antigravity: 'ready', opencode: 'ready' } });
    await p.click('[data-tab=settings]');
    await h.wait(150);
    check('Setup asks the machine for the sign-ins', sent('claude_signins').length > 0);
    const push = (state) => h.push({ type: 'claude_signins', machine: 'desk', state });
    const later = Math.floor(Date.now() / 1000) + 3600;
    check('no block of their own in the AI services', (await p.locator('#settings-ai .claude-signins').count()) === 0);
    await push({ rotate: false, signIns: [{ id: 'main', label: '', active: true }] });
    await h.wait(100);
    await p.click('#settings-agents li[data-engine="claude"] .settings-engine-change');
    await h.wait(100);
    const view = () => p.evaluate(() => {
        const root = document.querySelector('#settings-engine-form .claude-signins');
        return {
            hidden: root.hidden,
            rows: [...root.querySelectorAll('.signin-row')].map((r) => r.textContent),
            rotate: root.querySelector('.signin-rotate'),
            rotateOn: root.querySelector('.signin-rotate')?.checked,
            rotateDisabled: root.querySelector('.signin-rotate')?.disabled,
            note: root.querySelector('.signin-own-only')?.textContent || '',
            key: Boolean(root.querySelector('.signin-key')),
        };
    });
    let v = await view();
    check('one sign-in: Claude\'s row counts none', !(await p.textContent('#settings-agents li[data-engine="claude"]')).includes('sign-ins'));
    check('the own login alone: the switch off and not to be had', !v.hidden && v.rows.length === 1 && v.rows[0].includes('Own sign-in') && v.rotateOn === false && v.rotateDisabled === true, v);
    check('the note: every sign-in must be one\'s own', v.note.includes('must be your own') && v.note.includes('Team seat'), v.note);
    check('the owner has no key part here', !v.key);

    await p.click('#settings-engine-form .claude-signins .signin-add-open');
    await h.wait(100);
    await p.fill('#settings-engine-form .claude-signins .signin-add input[type=text]', 'Team seat');
    await p.fill('#settings-engine-form .claude-signins .signin-add input[type=password]', PLACEHOLDER);
    check('the form says how to get the token', (await p.textContent('#settings-engine-form .claude-signins .signin-add')).includes('claude setup-token'));
    await p.click('#settings-engine-form .claude-signins .signin-add-save');
    await h.wait(100);
    const add = sent('claude_signins_save').at(-1)?.change.add;
    check('adding sends name and token once', add?.label === 'Team seat' && add.token === PLACEHOLDER, add);
    check('… and the form closes', (await p.locator('#settings-engine-form .claude-signins .signin-add').count()) === 0);

    await push({ rotate: false, signIns: [{ id: 'main', label: '', active: true, usage: { status: 'allowed', fiveHour: { utilization: 0.4 }, sevenDay: { utilization: 0.2 }, updatedAt: '' } }, { id: 'b2', label: 'Team seat', active: false }] });
    await h.wait(100);
    v = await view();
    check('two sign-ins: both listed, each with its windows where known', v.rows.length === 2 && v.rows[0].includes('40 %') && v.rows[1].includes('Team seat') && v.rotateDisabled === false, v);
    check('two sign-ins: Claude\'s row counts them', (await p.textContent('#settings-agents li[data-engine="claude"]')).includes('2 sign-ins'));
    check('nothing of the token comes back into the page', !(await p.content()).includes(PLACEHOLDER));
    await p.check('#settings-engine-form .claude-signins .signin-rotate');
    await h.wait(100);
    check('switching it on saves at once', sent('claude_signins_save').at(-1)?.change.rotate === true);

    await push({ rotate: true, signIns: [{ id: 'main', label: '', active: false, limitedUntil: later }, { id: 'b2', label: 'Team seat', active: true }] });
    await h.wait(100);
    v = await view();
    check('at its limit: until when; the other runs', v.rows[0].includes('limit until') && v.rows[1].includes('running now'), v.rows);
    await p.click('#settings-engine-form .claude-signins [data-signin="b2"] .signin-remove');
    await h.wait(100);
    check('removing a further one', sent('claude_signins_save').at(-1)?.change.remove === 'b2');

    // another account on the machine: its own key part
    await push({ rotate: false, signIns: [{ id: 'main', label: '', active: true }], ownKey: { stored: false, fallback: false, rule: 'limit', budgetDayUsd: 0, budgetMonthUsd: 0, state: { active: false, spentUsd: 0, spentMonthUsd: 0, budgetReached: false } } });
    await h.wait(100);
    check('another account: its own key, the fallback only with a key', (await view()).key && await p.isDisabled('#settings-engine-form .claude-signins .signin-key-fallback'));
    await p.fill('#settings-engine-form .claude-signins .signin-key input[type=password]', 'sk-ant-test-only-account-key');
    await p.press('#settings-engine-form .claude-signins .signin-key input[type=password]', 'Tab');
    await h.wait(100);
    check('the key goes once, the field is emptied', sent('claude_signins_save').at(-1)?.change.key?.anthropicKey === 'sk-ant-test-only-account-key'
        && (await p.inputValue('#settings-engine-form .claude-signins .signin-key input[type=password]')) === '');
    await push({ rotate: false, signIns: [{ id: 'main', label: '', active: true }], ownKey: { stored: true, fallback: true, rule: 'limit', budgetDayUsd: 5, budgetMonthUsd: 100, state: { active: true, until: later, spentUsd: 1.25, spentMonthUsd: 40, budgetReached: false } } });
    await h.wait(100);
    check('its rule, caps and where it runs', await p.inputValue('#settings-engine-form .claude-signins .signin-budgetMonthUsd') === '100' && (await p.textContent('#settings-engine-form .claude-signins .signin-key')).includes('40.00'));
    await p.fill('#settings-engine-form .claude-signins .signin-budgetMonthUsd', '120');
    await p.press('#settings-engine-form .claude-signins .signin-budgetMonthUsd', 'Tab');
    await h.wait(100);
    check('a cap saves at once', sent('claude_signins_save').at(-1)?.change.key?.budgetMonthUsd === 120);

    // the status page names the sign-in the bars show
    await p.click('#settings-dialog-actions [data-close]');
    await p.click('[data-tab=machines]');
    await h.push({ type: 'usage', usage: { status: 'allowed', fiveHour: { utilization: 0.1, resetsAt: later }, sevenDay: { utilization: 0.3, resetsAt: later }, signIn: 'Team seat',
        signIns: [{ id: 'main', label: '', active: false, limitedUntil: later }, { id: 'b2', label: 'Team seat', active: true }], updatedAt: new Date().toISOString() } });
    await h.wait(100);
    check('the status page: which sign-in runs', (await p.textContent('#usage')).includes('Running on the sign-in "Team seat"'));
    check('no errors', h.errors.length === 0, h.errors);
}
