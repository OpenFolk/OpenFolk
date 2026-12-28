// The settings show an expired Claude sign-in (wish of the user, 2026-12-17): the backend reports Claude as not signed
// in with `claudeExpired`, its row in the coding agents says so and has "Sign in again", the engine's dialog the same
// with a line why.
export default async function ({ start, check }) {
    const h = await start({ online: ['desk'] });
    const p = h.page;
    await h.push({ type: 'setup_status', machine: 'desk', relay: 'embedded', container: false, claudeTerminal: true, claudeExpired: true, engines: { claude: 'sign_in', codex: 'ready' } });
    await p.click('[data-tab=settings]');
    await h.push({
        type: 'machine_settings', machine: 'desk', anthropicKey: false, gitPushToken: false, engineKeys: { codex: false, cursor: false, copilot: false, antigravity: false },
        shutdownMethod: 'script', offers: { shutdown: true, ide: true, terminal: true, voice: true },
        settings: {
            claudeAuth: 'subscription', claudeFallback: 'limit', claudeKeyBudgetUsd: 0, engineAuth: {}, disabledEngines: ['cursor', 'copilot', 'antigravity', 'opencode', 'hermes', 'langdock'],
            shutdown: true, shutdownDelaySeconds: 60, afterWake: 'ifIdle', afterWakeSeconds: 300, afterWakeWaitMinutes: 60, idleMinutes: 15, handoverIde: true,
            handoverTerminal: true, voiceModel: '', voiceDevice: 'auto', voicePreload: true, gitPushUser: '', gitPushHost: '',
        },
    });
    await h.wait(150);
    const row = '#settings-agents li[data-engine="claude"]';
    check('Claude\'s row: "sign-in expired" and "Sign in again"', ((await p.textContent(`${row} .d-text`)) || '').includes('sign-in expired')
        && (await p.textContent(`${row} .settings-engine-sign-in`)) === 'Sign in again', await p.textContent(row));
    check('… not for Codex, which is ready', (await p.$$('#settings-agents li[data-engine="codex"] .settings-engine-sign-in')).length === 0);
    await p.click(`${row} .settings-engine-sign-in`);
    await h.wait(100);
    const asked = h.sent.find((f) => f.type === 'claude_sign_in');
    check('… the tap asks the machine for the sign-in', asked && asked.machine === 'desk', asked);
    await h.push({ type: 'claude_sign_in', machine: 'desk', via: 'browser' });
    await h.wait(150);
    check('… and the row says where it is open', ((await p.textContent(row)) || '').includes('The browser on DESK shows the Claude sign-in'), await p.textContent(row));
    await p.click(`${row} .settings-engine-change`);
    await h.wait(100);
    const dialog = (await p.textContent('#settings-dialog:not([hidden]) .settings-engine[data-engine="claude"]')) || '';
    check('the engine\'s dialog: why, and "Sign in again"', dialog.includes('The stored sign-in no longer works') && dialog.includes('Sign in again'), dialog);

    // its last week (#131): the row counts the days and offers to sign in again; before that it says nothing
    const ends = async (days) => {
        await h.push({ type: 'setup_status', machine: 'desk', relay: 'embedded', container: false, claudeTerminal: true, engines: { claude: 'ready', codex: 'ready' }, claudeExpires: new Date(Date.now() + days * 86400000 - 60000).toISOString() });
        await h.wait(150);
        return { text: (await p.textContent(`${row} .d-text`)) || '', button: (await p.$$(`${row} .settings-engine-sign-in`)).length };
    };
    const late = await ends(20);
    check('20 days left: ready, nothing to do', !late.text.includes('ends') && late.button === 0, late);
    const soon = await ends(5);
    check('5 days left: the row says so and has "Sign in again"', soon.text.includes('sign-in ends in 5 days') && soon.button === 1, soon);
    const last = await ends(1);
    check('the last day', last.text.includes('sign-in ends within a day') && last.button === 1, last);
}
