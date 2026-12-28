// The coding agents of each machine on top of the settings, first in "AI services", as a list like the API keys (since
// 2026-12-10): a row per engine switched on with its sign-in and state, "Change" opens its settings in the settings
// dialog, "Remove" switches it off, "Add" switches on another. Per engine subscription or key, the key field only
// for the key; switching to a key without one stored sends key and choice together. A backend before the choice
// shows Claude alone. Claude can also run on both by rules (switch at the limit, a daily cap for the key). The image
// model's provider decides what the AI services list says a key is used for.
import { onDialog } from './harness.mjs';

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
    const machineSettings = (settings, more = {}) => h.push({
        type: 'machine_settings', machine: 'desk', anthropicKey: false, gitPushToken: false, engineKeys: NO_KEYS, shutdownMethod: 'script', offers: OFFERS,
        settings: { ...SETTINGS, ...settings }, ...more,
    });
    await h.push({ type: 'setup_status', machine: 'desk', relay: 'embedded', container: false, engines: { claude: 'ready', codex: 'sign_in', cursor: 'missing', copilot: 'ready', antigravity: 'ready', opencode: 'ready' } });
    await p.click('[data-tab=settings]');
    await machineSettings({});
    await h.wait(100);
    // "Settings of this machine" in the settings dialog: a new state from the backend keeps it open and drawn anew
    await p.click('#settings-machines .settings-machine-open');
    await h.wait(100);
    await p.evaluate(() => window.renderSettings());
    check('machine settings in the dialog, still open after a render', await p.isVisible('#settings-dialog #settings-machine-form .settings-machine'));
    await p.click('#settings-dialog-actions [data-close]');
    await h.wait(100);
    const top = await p.evaluate(() => ({
        first: document.querySelector('#settings .dialog h3')?.textContent,
        agentsFirst: document.querySelector('#settings-ai > .info-card > h4:first-child')?.textContent,
        inMachine: Boolean(document.querySelector('#settings-machines .settings-engine, #settings-machines [data-engine]')),
        name: Boolean(document.querySelector('#settings-agents .settings-agents-name')),
    }));
    check('"AI services" first, the coding agents first in it, no longer in the settings of the machine, no name with one machine',
        top.first === 'AI services' && top.agentsFirst === 'Coding agents' && !top.inMachine && !top.name, top);
    /** The rows of the list: engine → its second line, and whether it has "Remove". */
    const rows = () => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#settings-agents li[data-engine]')]
        .map((li) => [li.dataset.engine, { line: li.querySelector('.d-text span').textContent, remove: Boolean(li.querySelector('.settings-engine-remove')) }])));
    /** Opens the settings of one engine in the dialog. */
    const open = async (e) => {
        // a long list shows three rows (2026-12-11): open it first when the engine is folded away
        const more = p.locator('#settings-agents .list-more[aria-expanded="false"]');
        if (await p.locator(`#settings-agents li.clamp-out[data-engine="${e}"]`).count() && await more.count()) await more.first().click();
        await p.click(`#settings-agents li[data-engine="${e}"] .settings-engine-change`);
        await h.wait(100);
    };
    const part = (e) => p.evaluate((e) => {
        const x = document.querySelector(`#settings-dialog:not([hidden]) .settings-engine[data-engine="${e}"]`);
        return x && { auth: x.querySelector('select')?.value || '', key: Boolean(x.querySelector('.settings-key')), text: x.textContent, hint: x.querySelector('.hint')?.textContent || '' };
    }, e);
    const close = async () => { await p.click('#settings-dialog-actions [data-close]'); await h.wait(100); };
    let r = await rows();
    check('a row per engine, all on, each with "Remove"', Object.keys(r).join() === 'claude,codex,cursor,copilot,antigravity,opencode,hermes,langdock' && Object.values(r).every((x) => x.remove), r);
    check('the row says sign-in and state', r.claude.line === 'Subscription · ready' && r.codex.line === 'Subscription · not signed in' && r.opencode.line === 'free · ready' && r.langdock.line === 'API key · key missing', r);
    check('no settings of an engine in the list itself', !(await p.isVisible('#settings-agents .settings-engine')));
    await open('codex');
    let c = await part('codex');
    check('"Change": its settings in the dialog; subscription: no key field, how to sign in', c && c.auth === 'subscription' && !c.key
        && c.text.includes('not signed in') && c.text.includes('codex login') && (await p.textContent('#settings-dialog-title')) === 'Codex', c);
    await close();
    check('closed: the dialog gone', !(await p.isVisible('#settings-dialog')));
    await open('claude');
    check('Claude on the subscription: no key field', !(await part('claude')).key);
    c = await part('claude');
    check('signed in, no e-mail known, no sign-in here: the command for another account', c.text.includes('claude auth login') && !c.text.includes('Signed in as'), c);
    await close();
    // the backend knows the account and can sign in here: the e-mail and the button
    await h.push({ type: 'setup_status', machine: 'desk', relay: 'embedded', container: false, claudeEmail: 'one@example.com', claudeTerminal: true, engines: { claude: 'ready', codex: 'sign_in', cursor: 'missing', copilot: 'ready', antigravity: 'ready', opencode: 'ready' } });
    await open('claude');
    c = await part('claude');
    check('the account Claude runs on, and "Sign in with another account"', c.text.includes('Signed in as one@example.com') && await p.isVisible('#settings-dialog .settings-claude-switch'), c);
    h.sent.length = 0;
    await p.click('#settings-dialog .settings-claude-switch');
    await h.wait(100);
    check('… starts the sign-in on that machine', h.sent.some((x) => x.type === 'claude_sign_in' && x.machine === 'desk'), h.sent);
    await h.push({ type: 'claude_sign_in', machine: 'desk', via: 'browser' });
    c = await part('claude');
    check('… says the browser there shows it', c.text.includes('The browser on DESK shows the Claude sign-in'), c);
    await h.push({ type: 'setup_status', machine: 'desk', relay: 'embedded', container: false, claudeEmail: 'two@example.com', claudeTerminal: true, engines: { claude: 'ready', codex: 'sign_in', cursor: 'missing', copilot: 'ready', antigravity: 'ready', opencode: 'ready' } });
    c = await part('claude');
    check('… signed in with the other one: its e-mail, the note gone', c.text.includes('Signed in as two@example.com') && !c.text.includes('shows the Claude sign-in'), c);
    // a server in a container: the steps for its terminal instead of the button
    await h.push({ type: 'setup_status', machine: 'desk', relay: 'remote', container: true, claudeEmail: 'two@example.com', claudeTerminal: true, claudeLogin: 'openfolk-login', engines: { claude: 'ready', codex: 'sign_in', cursor: 'missing', copilot: 'ready', antigravity: 'ready', opencode: 'ready' } });
    c = await part('claude');
    check('server: the steps with the command, no button', c.text.includes('openfolk-login') && c.text.includes('Coolify') && !(await p.isVisible('#settings-dialog .settings-claude-switch')), c);
    await close();
    await open('opencode');
    c = await part('opencode');
    check('OpenCode: no choice of a key, hint about training', c && !c.auth && c.hint.includes('training'), c);
    await close();
    await open('langdock');
    const langdock = await p.evaluate(() => {
        const part = document.querySelector('#settings-dialog .settings-engine[data-engine="langdock"]');
        return { select: Boolean(part?.querySelector('select')), key: Boolean(part?.querySelector('.settings-key input')), hint: part?.querySelector('.hint')?.textContent || '' };
    });
    check('Langdock: no subscription to choose, the key field at once', !langdock.select && langdock.key && langdock.hint.includes('Claude Code'), langdock);
    await p.fill('.settings-engine[data-engine="langdock"] .settings-key input', 'ld-key');
    await p.click('.settings-engine[data-engine="langdock"] .settings-key button');
    await h.wait(100);
    const ld = h.sent.findLast((x) => x.type === 'machine_settings_save');
    check('… key and key mode in one frame', ld && ld.settings.engineAuth?.langdock === 'apikey' && ld.engineKeys?.langdock === 'ld-key', ld);
    h.sent.length = 0;
    await close();

    await open('codex');
    await p.selectOption('.settings-engine[data-engine="codex"] select', 'apikey');
    await h.wait(100);
    c = await part('codex');
    check('key picked without a stored one: the field shows in the open dialog, nothing sent yet', c && c.auth === 'apikey' && c.key && !h.sent.some((x) => x.type === 'machine_settings_save'), c);
    await p.fill('.settings-engine[data-engine="codex"] .settings-key input', 'sk-openai');
    await p.click('.settings-engine[data-engine="codex"] .settings-key button');
    await h.wait(100);
    let save = h.sent.findLast((x) => x.type === 'machine_settings_save');
    check('key and choice in one frame to that machine', save && save.machine === 'desk' && save.settings.engineAuth?.codex === 'apikey' && save.engineKeys?.codex === 'sk-openai', save);

    await machineSettings({ engineAuth: { codex: 'apikey' } }, { engineKeys: { ...NO_KEYS, codex: true } });
    await h.wait(100);
    check('the row follows: API key', (await rows()).codex.line === 'API key · not signed in', await rows());
    await onDialog(p, (d) => d.accept());
    await p.click('.settings-engine[data-engine="codex"] .settings-key .danger');
    await h.wait(100);
    save = h.sent.findLast((x) => x.type === 'machine_settings_save');
    check('removing the key goes back to the subscription', save.settings.engineAuth?.codex === 'subscription' && save.engineKeys?.codex === '', save);
    await close();

    await p.click('#settings-agents li[data-engine="cursor"] .settings-engine-remove');
    await h.wait(100);
    save = h.sent.findLast((x) => x.type === 'machine_settings_save');
    check('"Remove" switches an engine off', JSON.stringify(save.settings.disabledEngines) === '["cursor"]', save);
    await machineSettings({ disabledEngines: ['codex', 'cursor', 'copilot', 'antigravity', 'opencode', 'hermes', 'langdock'] });
    await h.wait(100);
    r = await rows();
    check('switched off: no row; the last engine may go too', Object.keys(r).join() === 'claude' && r.claude.remove, r);
    // "Add": the engines off to choose from, then the settings of the one added in the same dialog
    await p.click('#settings-agents .settings-engine-add');
    await h.wait(100);
    const offered = await p.evaluate(() => [...document.querySelectorAll('#settings-dialog .settings-engine-pick option')].map((o) => o.value).join());
    check('"Add": the engines switched off to choose from', offered === 'codex,cursor,copilot,antigravity,opencode,hermes,langdock', offered);
    await p.selectOption('#settings-dialog .settings-engine-pick', 'copilot');
    await p.click('#settings-dialog .settings-engine-confirm');
    await h.wait(100);
    save = h.sent.findLast((x) => x.type === 'machine_settings_save');
    check('… switches it on and shows its settings', !save.settings.disabledEngines.includes('copilot') && save.settings.disabledEngines.length === 6
        && Boolean(await part('copilot')) && (await p.textContent('#settings-dialog-title')) === 'Copilot', save);
    await close();
    await p.click('#settings-agents li[data-engine="claude"] .settings-engine-remove');
    await h.wait(100);
    save = h.sent.findLast((x) => x.type === 'machine_settings_save');
    check('removing the last engine', save.settings.disabledEngines?.length === 8, save);
    await machineSettings({ disabledEngines: ['claude', 'codex', 'cursor', 'copilot', 'antigravity', 'opencode', 'hermes', 'langdock'] });
    await h.wait(100);
    r = await rows();
    check('none on: no row, the list says so', !Object.keys(r).length && (await p.textContent('#settings-agents .empty-small')).includes('cannot run bots'), r);

    // Claude on subscription and key by rules
    await machineSettings({});
    await h.wait(100);
    await open('claude');
    const options = (e) => p.evaluate((e) => [...document.querySelectorAll(`.settings-engine[data-engine="${e}"] select option`)].map((o) => o.value).join(), e);
    const claudeOptions = await options('claude');
    await close();
    await open('codex');
    check('subscription and key by rules: offered for Claude only', claudeOptions === 'subscription,apikey,both' && (await options('codex')) === 'subscription,apikey');
    await close();
    await open('claude');
    const sentBefore = h.sent.length;
    await p.selectOption('.settings-engine[data-engine="claude"] select', 'both');
    await h.wait(100);
    check('both without a stored key: the key field first, nothing sent', await p.isVisible('.settings-engine[data-engine="claude"] .settings-key')
        && !h.sent.slice(sentBefore).some((x) => x.type === 'machine_settings_save'));
    await p.fill('.settings-engine[data-engine="claude"] .settings-key input', 'sk-ant');
    await p.click('.settings-engine[data-engine="claude"] .settings-key button');
    await h.wait(100);
    save = h.sent.findLast((x) => x.type === 'machine_settings_save');
    check('key and "both" in one frame', save.settings.claudeAuth === 'both' && save.anthropicKey === 'sk-ant', save);
    await machineSettings({ claudeAuth: 'both' }, { anthropicKey: true, keyFallback: { active: true, until: Math.round(Date.now() / 1000) + 3600, spentUsd: 1.5, budgetReached: false } });
    await h.wait(100);
    const rules = await p.evaluate(() => {
        const box = document.querySelector('.settings-engine[data-engine="claude"] .settings-fallback');
        return box && { when: box.querySelector('select').value, budget: box.querySelector('input').value, now: box.querySelector('.settings-fallback-now').textContent };
    });
    check('the rules and where Claude runs now', rules && rules.when === 'limit' && rules.budget === '0' && rules.now.includes('API key') && rules.now.includes('1.50'), rules);
    await p.selectOption('.settings-fallback select', 'warning');
    await h.wait(100);
    save = h.sent.findLast((x) => x.type === 'machine_settings_save');
    check('rule: switch already at the warning', save.settings.claudeFallback === 'warning', save);
    await p.fill('.settings-fallback input', '5');
    await p.press('.settings-fallback input', 'Tab');
    await h.wait(100);
    save = h.sent.findLast((x) => x.type === 'machine_settings_save');
    check('rule: a daily cap for the key', save.settings.claudeKeyBudgetUsd === 5, save);
    await close();

    // a backend before the choice: Claude alone, as before
    await h.push({ type: 'machine_settings', machine: 'desk', anthropicKey: false, gitPushToken: false, shutdownMethod: 'script', offers: OFFERS,
        settings: { ...SETTINGS, engineAuth: undefined, disabledEngines: undefined, claudeFallback: undefined, claudeKeyBudgetUsd: undefined } });
    await h.wait(100);
    r = await rows();
    check('older backend: Claude alone, no "Remove", no "Add"', Object.keys(r).join() === 'claude' && !r.claude.remove && !(await p.isVisible('#settings-agents .settings-engine-add')), r);
    await open('claude');
    check('older backend: no subscription and key by rules', (await options('claude')) === 'subscription,apikey');
    await close();

    // the stored keys decide who makes the pictures, there is no choice of the model in Setup
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', apiKeys: { gemini: true, openai: true }, updatedAt: '2026-10-18T10:00:00Z' } });
    await h.wait(100);
    const uses = () => p.evaluate(() => [...document.querySelectorAll('#settings-tools-list li[data-provider]')].map((li) => li.dataset.provider + ': ' + li.querySelector('span').textContent.split(' · ')[1]).join('|'));
    check('image model from Google: Gemini for pictures and the voice, OpenAI for nothing', (await uses()) === 'openai: not used right now|gemini: profile pictures, reading aloud', await uses());
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', apiKeys: { gemini: false, openai: true }, updatedAt: '2026-10-18T10:01:00Z' } });
    await h.wait(100);
    check('only the key of OpenAI: it makes the pictures', (await uses()) === 'openai: profile pictures' && !(await p.$('#settings-avatar-model')), await uses());
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
