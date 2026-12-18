// Claude on subscription and key by rules: besides the daily cap a monthly one for the key (e.g. a Team plan's monthly
// API credit, 2026-12-17); the line of where Claude runs now names today's and this month's spending. A backend
// before the monthly cap sends no such field: none shows.
const SETTINGS = {
    claudeAuth: 'both', claudeFallback: 'limit', claudeKeyBudgetUsd: 0, claudeKeyBudgetMonthUsd: 0, engineAuth: {}, disabledEngines: [], shutdown: true, shutdownDelaySeconds: 60,
    afterWake: 'ifIdle', afterWakeSeconds: 300, afterWakeWaitMinutes: 60, idleMinutes: 15, handoverIde: true, handoverTerminal: true, voiceModel: '', voiceDevice: 'auto',
    voicePreload: true, gitPushUser: '', gitPushHost: '',
};
const OFFERS = { shutdown: true, ide: true, terminal: true, voice: true };
const NO_KEYS = { codex: false, cursor: false, copilot: false, antigravity: false };

export default async function ({ start, check }) {
    const h = await start({ online: ['desk'] });
    const p = h.page;
    const machineSettings = (settings, more = {}) => h.push({
        type: 'machine_settings', machine: 'desk', anthropicKey: true, gitPushToken: false, engineKeys: NO_KEYS, shutdownMethod: 'script', offers: OFFERS,
        settings: { ...SETTINGS, ...settings }, ...more,
    });
    await h.push({ type: 'setup_status', machine: 'desk', relay: 'embedded', container: false, engines: { claude: 'ready', codex: 'sign_in', cursor: 'missing', copilot: 'ready', antigravity: 'ready', opencode: 'ready' } });
    await p.click('[data-tab=settings]');
    await machineSettings({}, { keyFallback: { active: false, spentUsd: 1.5, spentMonthUsd: 42.25, budgetReached: false } });
    await h.wait(100);
    const open = async () => {
        const more = p.locator('#settings-agents .list-more[aria-expanded="false"]');
        if (await p.locator('#settings-agents li.clamp-out[data-engine="claude"]').count() && await more.count()) await more.first().click();
        await p.click('#settings-agents li[data-engine="claude"] .settings-engine-change');
        await h.wait(150);
    };
    const rules = () => p.evaluate(() => {
        const box = document.querySelector('.settings-engine[data-engine="claude"] .settings-fallback');
        return box && { inputs: box.querySelectorAll('input').length, text: box.textContent, now: box.querySelector('.settings-fallback-now')?.textContent || '' };
    });
    await open();
    let r = await rules();
    check('a field for the monthly cap, below the daily one', r && r.inputs === 2 && r.text.includes('per month') && r.text.includes('monthly API credit'), r);
    check('the line names today and this month', r && r.now.includes('1.50') && r.now.includes('42.25') && r.now.includes('this month'), r);
    await p.fill('.settings-fallback input >> nth=1', '120');
    await p.press('.settings-fallback input >> nth=1', 'Tab');
    await h.wait(150);
    const save = h.sent.findLast((x) => x.type === 'machine_settings_save');
    check('the monthly cap is saved at once', save?.settings.claudeKeyBudgetMonthUsd === 120, save);
    await machineSettings({ claudeKeyBudgetMonthUsd: 120 }, { keyFallback: { active: false, spentUsd: 0, spentMonthUsd: 120, budgetReached: true } });
    await h.wait(150);
    r = await rules();
    check('cap reached: the bots wait, with the month\'s sum', r && r.now.includes('cap is reached') && r.now.includes('120.00'), r);

    // a backend before the monthly cap
    await p.click('#settings-dialog-actions [data-close]');
    await h.wait(100);
    const { claudeKeyBudgetMonthUsd: _gone, ...old } = SETTINGS;
    await h.push({ type: 'machine_settings', machine: 'desk', anthropicKey: true, gitPushToken: false, engineKeys: NO_KEYS, shutdownMethod: 'script', offers: OFFERS, settings: old,
        keyFallback: { active: false, spentUsd: 2, budgetReached: false } });
    await h.wait(100);
    await open();
    r = await rules();
    check('an older backend: only the daily cap, the line still reads', r && r.inputs === 1 && r.now.includes('2.00'), r);
    check('no errors', h.errors.length === 0, h.errors);
}
