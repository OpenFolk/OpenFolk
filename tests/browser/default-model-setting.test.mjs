// The engine's default model in its settings (decided by the user, 2026-12-10): Claude and Codex get a "Default model"
// choice that the backend writes into the engine's own settings (Claude's settings.json, Codex's config.toml). Claude
// offers only names without a version and, without one in its settings, shows the one Claude Code runs; Codex keeps
// "As Codex". Beside it the default thinking effort, its first entry naming the level that runs without one. Other
// engines and backends before it show no such choice.
const SETTINGS = {
    claudeAuth: 'subscription', claudeFallback: 'limit', claudeKeyBudgetUsd: 0, engineAuth: {}, disabledEngines: [], shutdown: true, shutdownDelaySeconds: 60, afterWake: 'ifIdle', afterWakeSeconds: 300,
    afterWakeWaitMinutes: 60, idleMinutes: 15, handoverIde: true, handoverTerminal: true, voiceModel: '', voiceDevice: 'auto', voicePreload: true,
    gitPushUser: '', gitPushHost: '',
};
const OFFERS = { shutdown: true, ide: true, terminal: true, voice: true };
const NO_KEYS = { codex: false, cursor: false, copilot: false, antigravity: false };
const MODELS = [
    { value: 'default', resolvedModel: 'claude-fable-5-2', displayName: 'Default (recommended)', efforts: ['low', 'medium', 'high', 'max'], effort: 'medium', effortOwn: 'medium' },
    { value: 'opus', resolvedModel: 'claude-opus-5-5', displayName: 'Opus 5.5', efforts: ['low', 'medium', 'high', 'xhigh', 'max'], effort: 'high', effortOwn: 'high' },
    { value: 'fable', resolvedModel: 'claude-fable-5-2', displayName: 'Fable 5.2', efforts: ['low', 'medium', 'high', 'max'], effort: 'medium', effortOwn: 'medium' },
    { value: 'codex', resolvedModel: 'codex:gpt-6', displayName: 'Codex', efforts: ['low', 'medium', 'high'], effort: 'medium', effortOwn: 'medium' },
    { value: 'codex:gpt-6', resolvedModel: 'gpt-6', displayName: 'GPT-6 (Codex)' },
    { value: 'codex:gpt-6-mini', resolvedModel: 'gpt-6-mini', displayName: 'GPT-6 mini (Codex)' },
];

export default async function ({ start, check }) {
    const h = await start({ online: ['desk'] });
    const p = h.page;
    const machineSettings = (more = {}) => h.push({
        type: 'machine_settings', machine: 'desk', anthropicKey: false, gitPushToken: false, engineKeys: NO_KEYS, shutdownMethod: 'script', offers: OFFERS,
        settings: SETTINGS, ...more,
    });
    await h.push({ type: 'setup_status', machine: 'desk', relay: 'embedded', container: false, engines: { claude: 'ready', codex: 'ready', cursor: 'missing', copilot: 'ready', antigravity: 'ready', opencode: 'ready' } });
    await h.push({ type: 'models', machine: 'desk', models: MODELS });
    await p.click('[data-tab=settings]');
    const open = async (e) => {
        // a list of more than four rows shows three and "Show N more" (clamp-list.js)
        if (await p.locator(`#settings-agents li.clamp-out[data-engine="${e}"]`).count()) await p.click('#settings-agents .list-more');
        await p.click(`#settings-agents li[data-engine="${e}"] .settings-engine-change`);
        await h.wait(100);
    };
    const close = async () => { await p.click('#settings-dialog-actions [data-close]'); await h.wait(100); };
    const field = () => p.evaluate(() => {
        const s = /** @type {HTMLSelectElement|null} */ (document.querySelector('#settings-dialog:not([hidden]) .settings-default-model select'));
        return s && { value: s.value, options: [...s.options].map((o) => `${o.value}=${o.textContent}`) };
    });
    const effortField = () => p.evaluate(() => {
        const s = /** @type {HTMLSelectElement|null} */ (document.querySelector('#settings-dialog:not([hidden]) .settings-default-effort select'));
        return s && { value: s.value, options: [...s.options].map((o) => `${o.value}=${o.textContent}`) };
    });

    // a backend before it: no choice
    await machineSettings();
    await h.wait(100);
    await open('claude');
    check('a backend before it: no default model choice', (await field()) === null && (await effortField()) === null);
    await close();

    // nothing in Claude's settings: the name its own default runs on, no "engine's own" entry
    await machineSettings({ engineDefaults: {}, engineEfforts: {} });
    await h.wait(100);
    await open('claude');
    let f = await field();
    check('Claude without a model in its settings: the one Claude Code runs, only names without a version', f?.value === 'fable' && f.options.join() === 'opus=Opus 5.5,fable=Fable 5.2', f);
    let e = await effortField();
    check('the default effort: the level it runs at chosen, no "As Claude Code"', e?.value === 'medium' && e.options.join() === 'low=low,medium=medium,high=high,max=max', e);
    let sentAt = h.sent.length;
    await p.selectOption('#settings-dialog .settings-default-effort select', 'high');
    await h.wait(100);
    check('choosing a level sends it for Claude', h.sent.slice(sentAt).some((x) => x.type === 'engine_default_effort' && x.engine === 'claude' && x.effort === 'high'), h.sent.slice(sentAt));
    await close();

    await machineSettings({ engineDefaults: { claude: 'opus', codex: '' }, engineEfforts: { claude: 'xhigh' } });
    await h.wait(100);
    await open('claude');
    e = await effortField();
    check('the effort of the settings chosen, the levels of the model the default points at', e?.value === 'xhigh' && e.options.join() === 'low=low,medium=medium,high=high,xhigh=very high,max=max', e);
    await close();

    await machineSettings({ engineDefaults: { claude: 'fable', codex: '' }, engineEfforts: {} });
    await h.wait(100);
    await open('claude');
    f = await field();
    check('Claude: the model of its settings chosen', f?.value === 'fable' && f.options.join() === 'opus=Opus 5.5,fable=Fable 5.2', f);
    const sent = h.sent.length;
    await p.selectOption('#settings-dialog .settings-default-model select', 'opus');
    await h.wait(100);
    check('choosing one sends it for Claude', h.sent.slice(sent).some((x) => x.type === 'engine_default_model' && x.engine === 'claude' && x.model === 'opus'), h.sent.slice(sent));
    await close();

    await open('codex');
    f = await field();
    check('Codex: "As Codex (now …)" chosen, its models without "(Codex)"', f?.value === '' && f.options.join() === '=As Codex (now GPT-6),gpt-6=GPT-6,gpt-6-mini=GPT-6 mini', f);
    e = await effortField();
    check('Codex: the level it runs at chosen', e?.value === 'medium' && e.options.join() === 'low=low,medium=medium,high=high', e);
    await p.selectOption('#settings-dialog .settings-default-model select', 'gpt-6-mini');
    await h.wait(100);
    check('choosing one sends it for Codex without the prefix', h.sent.some((x) => x.type === 'engine_default_model' && x.engine === 'codex' && x.model === 'gpt-6-mini'));
    await close();

    // a model of the settings the list does not know still shows
    await machineSettings({ engineDefaults: { claude: 'claude-opus-4-1', codex: '' } });
    await h.wait(100);
    await open('claude');
    f = await field();
    check('an unknown model of the settings stays visible and chosen', f?.value === 'claude-opus-4-1' && f.options.includes('claude-opus-4-1=claude-opus-4-1'), f);
    await close();

    // the Pro plan: Fable named, not to be chosen
    await h.push({ type: 'models', machine: 'desk', models: MODELS.map((m) => (m.value === 'fable' ? { ...m, locked: 'pro' } : m)) });
    await machineSettings({ engineDefaults: { claude: 'opus', codex: '' } });
    await h.wait(100);
    await open('claude');
    const off = await p.evaluate(() => [...document.querySelectorAll('#settings-dialog .settings-default-model option')].map((o) => o.textContent + (/** @type {HTMLOptionElement} */ (o).disabled ? ' off' : '')));
    check('Pro: Fable cannot be the default model', off.join() === 'Opus 5.5,Fable 5.2 (not in the Pro plan) off', off);
    await close();

    await open('copilot');
    check('other engines: no choice', (await field()) === null);
}
