// Qwen Code and Goose in Setup › AI: programs the user installs and sets up on the machine, so their dialog has no key
// and no subscription, only what to do there; a backend from before them does not show them.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('anna', 'Anna', { machine: 'desk' })] });
    const p = h.page;
    const machine = (settings) => h.push({
        type: 'machine_settings', machine: 'desk', anthropicKey: false, engineKeys: {}, shutdownMethod: null, offers: { shutdown: false, ide: true, terminal: true, voice: true, desktop: true },
        settings: { claudeAuth: 'subscription', engineAuth: {}, disabledEngines: ['codex', 'cursor', 'copilot', 'antigravity', 'opencode', 'hermes', 'langdock'], shutdown: true, shutdownDelaySeconds: 60, afterWake: 'ifIdle',
            afterWakeSeconds: 300, afterWakeWaitMinutes: 60, idleMinutes: 15, handoverIde: true, handoverTerminal: true, voiceModel: '', voiceDevice: 'auto', voicePreload: true, gitPushUser: '', gitPushHost: '', ...settings },
    });
    const line = (e) => p.evaluate((e) => document.querySelector(`#settings-agents li[data-engine="${e}"] .settings-engine-line`)?.textContent ?? null, e);
    const dialog = async (e) => {
        await p.evaluate((e) => document.querySelector(`#settings-agents li[data-engine="${e}"] .settings-engine-change`).click(), e);
        await h.wait(150);
        const r = await p.evaluate((e) => {
            const x = document.querySelector(`#settings-dialog .settings-engine[data-engine="${e}"]`);
            return { code: [...x.querySelectorAll('code')].map((c) => c.textContent), fields: x.querySelectorAll('input, select').length, title: document.getElementById('settings-dialog-title').textContent };
        }, e);
        await p.click('#settings-dialog-actions [data-close]');
        await h.wait(100);
        return r;
    };

    await machine({});
    await h.push({ type: 'setup_status', machine: 'desk', relay: 'embedded', container: false, engines: { claude: 'ready' } });
    await p.evaluate(() => openSettings());
    await h.wait(200);
    check('a backend that does not know them: no rows', await line('qwen') === null && await line('goose') === null);

    await machine({ handoverDesktop: true });
    await h.push({ type: 'setup_status', machine: 'desk', relay: 'embedded', container: false, engines: { claude: 'ready', qwen: 'missing', goose: 'sign_in' } });
    await h.wait(150);
    check('both with their state', (await line('qwen'))?.startsWith('own setup') && (await line('goose'))?.startsWith('own setup') && await line('qwen') !== await line('goose'), [await line('qwen'), await line('goose')]);
    const loaded = await p.evaluate(async () => {
        const imgs = ['qwen', 'goose'].map((e) => document.querySelector(`#settings-agents li[data-engine="${e}"] img`));
        await Promise.all(imgs.map((i) => i.decode().catch(() => null)));
        return imgs.map((i) => i.naturalWidth > 0);
    });
    check('their logos load', loaded.join() === 'true,true', loaded);
    const qwen = await dialog('qwen');
    check('Qwen Code missing: install and start it, no key field', qwen.title === 'Qwen Code' && qwen.code.join('|') === 'npm install -g @qwen-code/qwen-code|qwen' && qwen.fields === 0, qwen);
    const goose = await dialog('goose');
    check('Goose not set up: only its setup', goose.title === 'Goose' && goose.code.join('|') === 'goose configure' && goose.fields === 0, goose);
    if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/own-setup.png` });

    check('no page errors', h.errors.length === 0, h.errors);
    await h.close();
}
