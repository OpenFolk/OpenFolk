// The user's own OpenAI-compatible endpoint in Setup › AI (wish of the user, 2026-12-23): address, models and key in the
// engine's dialog, its state in the row; a backend from before it does not show it.
import { bot } from './harness.mjs';

const OFF = ['codex', 'cursor', 'copilot', 'antigravity', 'opencode', 'hermes', 'langdock'];

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('anna', 'Anna', { machine: 'desk' })] });
    const p = h.page;
    const machine = (settings, more = {}) => h.push({
        type: 'machine_settings', machine: 'desk', anthropicKey: false, engineKeys: {}, shutdownMethod: null,
        settings: { claudeAuth: 'subscription', engineAuth: {}, disabledEngines: OFF, shutdown: true, shutdownDelaySeconds: 60, afterWake: 'ifIdle', afterWakeSeconds: 300, afterWakeWaitMinutes: 60, idleMinutes: 15,
            handoverIde: true, handoverTerminal: true, voiceModel: '', voiceDevice: 'auto', voicePreload: true, gitPushUser: '', gitPushHost: '', endpointUrl: '', endpointModels: '', ...settings },
        ...more,
    });
    const status = (endpoint) => h.push({ type: 'setup_status', machine: 'desk', relay: 'embedded', container: false, engines: { claude: 'ready', ...(endpoint ? { endpoint } : {}) } });
    const line = () => p.evaluate(() => document.querySelector('#settings-agents li[data-engine="endpoint"] .settings-engine-line')?.textContent ?? null);
    const saved = () => h.sent.findLast((f) => f.type === 'machine_settings_save');
    await machine({ endpointUrl: undefined });
    await status('');
    await p.evaluate(() => openSettings());
    await h.wait(200);
    check('a backend that does not know it: no row', await line() === null);
    await machine({});
    await h.wait(100);
    check('on without an address: says so', await line() === 'address missing', await line());

    await p.evaluate(() => document.querySelector('#settings-agents li[data-engine="endpoint"] .settings-engine-change').click());
    await h.wait(150);
    const field = (n) => `#settings-dialog .settings-engine[data-engine="endpoint"] input >> nth=${n}`;
    check('its dialog: the name, address, models, key', (await p.textContent('#settings-dialog-title')) === 'Own endpoint' && (await p.locator('#settings-dialog .settings-engine[data-engine="endpoint"] input').count()) === 3);
    await p.fill(field(0), 'http://localhost:11434');
    await p.press(field(0), 'Tab');
    await h.wait(50);
    check('the address saves itself on leaving the field', saved()?.settings.endpointUrl === 'http://localhost:11434' && saved().machine === 'desk', saved());
    // the machine's answer and its new state come while the next field is being typed in
    await p.type(field(1), 'qwen3');
    await machine({ endpointUrl: 'http://localhost:11434' });
    await status('ready');
    await h.wait(100);
    await p.type(field(1), ':8b');
    check('what is being typed survives the machine\'s answers', (await p.inputValue(field(1))) === 'qwen3:8b' && (await p.inputValue(field(0))) === 'http://localhost:11434', await p.inputValue(field(1)));
    await p.press(field(1), 'Tab');
    await h.wait(50);
    check('the models save the same way', saved()?.settings.endpointModels === 'qwen3:8b', saved());
    await p.fill(field(2), 'sk-own');
    await p.click('#settings-dialog .settings-engine[data-engine="endpoint"] .settings-key button');
    await h.wait(50);
    check('the key alone, without a mode', saved()?.engineKeys?.endpoint === 'sk-own' && !saved().settings.engineAuth, saved());
    check('the row: where it is and how it stands', await line() === 'localhost:11434 · ready', await line());
    await status('missing');
    await h.wait(100);
    check('a server that is off is not "not installed"', await line() === 'localhost:11434 · not reachable or without models', await line());
    if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/endpoint.png` });

    check('no page errors', h.errors.length === 0, h.errors);
    await h.close();
}
