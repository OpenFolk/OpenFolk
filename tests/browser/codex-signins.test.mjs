// Setup › AI services › Codex › Change: the ChatGPT sign-ins (codex-signins.js, 2026-12-21; in Codex's dialog since
// 2026-12-22, no block of their own): the own Codex login and further ChatGPT plans
// of the same person per machine, added by Codex's device code (a name here, the link and the code from the machine,
// nothing to paste), whose each is, the switch at a limit (off by default, only with a second sign-in) with the note
// that every sign-in must be one's own, removing one, the hint when Codex runs on the key. The status page names the
// sign-in the Codex bars show.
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
    check('Setup asks the machine for the Codex sign-ins', sent('codex_signins').length > 0);
    const push = (state) => h.push({ type: 'codex_signins', machine: 'desk', state });
    const later = Math.floor(Date.now() / 1000) + 3600;
    await p.click('#settings-agents li[data-engine="codex"] .settings-engine-change');
    await h.wait(100);
    check('no answer yet: nothing of it in Codex\'s dialog', await p.isHidden('#settings-engine-form .codex-signins'));
    await push({ rotate: false, signIns: [{ id: 'main', label: '', active: true }] });
    await h.wait(100);
    const view = () => p.evaluate(() => {
        const root = document.querySelector('#settings-engine-form .codex-signins');
        return {
            hidden: root.hidden,
            title: root.querySelector('h4')?.textContent || '',
            rows: [...root.querySelectorAll('.signin-row')].map((r) => r.textContent),
            rotateOn: root.querySelector('.codex-signin-rotate')?.checked,
            rotateDisabled: root.querySelector('.codex-signin-rotate')?.disabled,
            note: root.querySelector('.signin-own-only')?.textContent || '',
            onKey: Boolean(root.querySelector('.codex-signin-onkey')),
            pending: root.querySelector('.codex-signin-pending')?.textContent || '',
        };
    });
    let v = await view();
    check('the own login alone: the switch off and not to be had', !v.hidden && v.title.includes('ChatGPT') && v.rows.length === 1 && v.rows[0].includes('Own sign-in') && v.rotateOn === false && v.rotateDisabled === true, v);
    check('the note: every sign-in must be one\'s own', v.note.includes('must be your own') && v.note.includes('ChatGPT plan'), v.note);
    check('on the subscription: no hint about the key', !v.onKey);

    await p.click('#settings-engine-form .codex-signins .codex-signin-add-open');
    await h.wait(100);
    check('the form says how the device code works, no field to paste into', (await p.textContent('#settings-engine-form .codex-signins .codex-signin-add')).includes('a link and a code')
        && (await p.locator('#settings-engine-form .codex-signins .codex-signin-add input[type=password]').count()) === 0);
    await p.fill('#settings-engine-form .codex-signins .codex-signin-add input[type=text]', 'Team seat');
    await p.click('#settings-engine-form .codex-signins .codex-signin-start');
    await h.wait(100);
    check('signing in sends the name only', JSON.stringify(sent('codex_signins_save').at(-1)?.change) === JSON.stringify({ add: { label: 'Team seat' } }), sent('codex_signins_save').at(-1));

    await push({ rotate: false, signIns: [{ id: 'main', label: '', active: true }], adding: { label: 'Team seat', state: 'starting' } });
    await h.wait(100);
    check('on its way: the form gives way to a line that Codex starts', (await view()).pending.includes('starting') && (await p.locator('#settings-engine-form .codex-signins .codex-signin-add').count()) === 0);
    await push({ rotate: false, signIns: [{ id: 'main', label: '', active: true }], adding: { label: 'Team seat', state: 'code', url: 'https://auth.example.test/codex/device', code: 'AB12-CD34' } });
    await h.wait(100);
    v = await view();
    check('the link and the code to enter there', v.pending.includes('AB12-CD34') && await p.getAttribute('#settings-engine-form .codex-signins .codex-signin-pending a', 'href') === 'https://auth.example.test/codex/device', v.pending);
    await p.click('#settings-engine-form .codex-signins .codex-signin-cancel');
    await h.wait(100);
    check('cancel ends the sign-in on the machine', sent('codex_signins_save').at(-1)?.change.cancelAdd === true);
    await push({ rotate: false, signIns: [{ id: 'main', label: '', active: true }], adding: { label: 'Team seat', state: 'failed', message: 'This sign-in is there already.' } });
    await h.wait(100);
    check('a failure says why, with a way to close it', (await view()).pending.includes('there already') && (await p.textContent('#settings-engine-form .codex-signins .codex-signin-cancel')) === 'Close');

    await push({ rotate: false, signIns: [
        { id: 'main', label: '', active: true, usage: { status: 'allowed', fiveHour: { utilization: 0.4 }, sevenDay: { utilization: 0.2 }, updatedAt: '' } },
        { id: 'c2', label: 'Team seat', active: false, who: 'someone@example.test · Work', plan: 'team' },
    ] });
    await h.wait(100);
    v = await view();
    check('two sign-ins: both listed, whose the further one is, its plan', v.rows.length === 2 && v.rows[0].includes('40 %') && v.rows[1].includes('someone@example.test · Work') && v.rows[1].includes('Team') && v.rotateDisabled === false, v.rows);
    await p.check('#settings-engine-form .codex-signins .codex-signin-rotate');
    await h.wait(100);
    check('switching it on saves at once', sent('codex_signins_save').at(-1)?.change.rotate === true);
    await push({ rotate: true, signIns: [{ id: 'main', label: '', active: false, limitedUntil: later }, { id: 'c2', label: 'Team seat', active: true }] });
    await h.wait(100);
    v = await view();
    check('at its limit: until when; the other runs', v.rows[0].includes('limit until') && v.rows[1].includes('running now'), v.rows);
    await p.click('#settings-engine-form .codex-signins [data-signin="c2"] .signin-remove');
    await h.wait(100);
    check('removing a further one', sent('codex_signins_save').at(-1)?.change.remove === 'c2');
    await push({ rotate: false, onKey: true, signIns: [{ id: 'main', label: '', active: true }] });
    await h.wait(100);
    check('Codex on the key: the hint that the sign-ins wait for the subscription', (await view()).onKey);

    // the status page names the sign-in the Codex bars show
    await p.click('#settings-dialog-actions [data-close]');
    await p.click('[data-tab=machines]');
    await h.push({ type: 'usage', engine: 'codex', usage: { status: 'allowed', fiveHour: { utilization: 0.1, resetsAt: later }, sevenDay: { utilization: 0.3, resetsAt: later }, signIn: 'Team seat',
        signIns: [{ id: 'main', label: '', active: false, limitedUntil: later }, { id: 'c2', label: 'Team seat', active: true }], updatedAt: new Date().toISOString() } });
    await h.wait(100);
    check('the status page: which sign-in Codex runs on', (await p.textContent('#usage')).includes('Running on the sign-in "Team seat"'));
    check('no errors', h.errors.length === 0, h.errors);
}
