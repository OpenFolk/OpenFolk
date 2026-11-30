// A bot's machine without voice messages (#75): the microphone says so before anyone speaks, and a tap leads to the
// machine's voice setup instead of recording. Ready again, it records as before; without machine settings (an older
// backend, another account) nothing changes.
import { bot } from './harness.mjs';

const SETTINGS = {
    claudeAuth: 'subscription', claudeFallback: 'limit', claudeKeyBudgetUsd: 0, engineAuth: {}, disabledEngines: [], shutdown: true, shutdownDelaySeconds: 60, afterWake: 'ifIdle', afterWakeSeconds: 300,
    afterWakeWaitMinutes: 60, idleMinutes: 15, handoverIde: true, handoverTerminal: true, voiceModel: '', voiceDevice: 'auto', voicePreload: true, gitPushUser: '', gitPushHost: '',
};
const machineSettings = (voice) => ({ type: 'machine_settings', machine: 'desk', anthropicKey: false, gitPushToken: false, engineKeys: {}, shutdownMethod: 'script',
    offers: { shutdown: true, ide: true, terminal: true, voice: true }, settings: SETTINGS, voice });

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('anna', 'Anna')],
        before: () => {
            Object.defineProperty(window, 'isSecureContext', { get: () => true });
            Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => {
                const ctx = new AudioContext();
                const tone = ctx.createOscillator();
                const target = ctx.createMediaStreamDestination();
                tone.connect(target);
                tone.start();
                return target.stream;
            } } });
        },
    });
    const p = h.page;
    await h.openChat('Anna');
    const mic = p.locator('.pane [data-el=btn-mic]').first();

    check('without machine settings: the microphone as before', !(await mic.evaluate((b) => b.classList.contains('unready'))) && (await mic.getAttribute('title')) === 'Record voice message');

    await h.push(machineSettings({ state: 'missing' }));
    await h.wait(200);
    check('not set up: the microphone is greyed and says where', await mic.evaluate((b) => b.classList.contains('unready'))
        && (await mic.getAttribute('title')).includes('not set up on DESK'), await mic.getAttribute('title'));
    await mic.click();
    await h.wait(300);
    check('a tap records nothing', await p.locator('.pane [data-el=recording]').first().isHidden());
    check('a tap opens the machine\'s settings at its voice setup', await p.isVisible('#settings')
        && await p.evaluate(() => Boolean(document.querySelector('#settings-machines details.settings-machine[data-host="desk"]')?.open))
        && await p.isVisible('#settings-machines details[data-host="desk"] .settings-voice-setup'));
    await p.evaluate(() => { document.getElementById('settings').hidden = true; });

    await h.push(machineSettings({ state: 'installing' }));
    await h.wait(200);
    check('being set up: says so', (await mic.getAttribute('title')).includes('being set up on DESK'), await mic.getAttribute('title'));

    await h.push(machineSettings({ state: 'ready', speech: true }));
    await h.wait(200);
    check('ready: the microphone as before', !(await mic.evaluate((b) => b.classList.contains('unready'))) && (await mic.getAttribute('title')) === 'Record voice message');
    // the narrow page's tab bar still lies over the composer after the settings were hidden by hand
    await mic.evaluate((b) => b.click());
    await h.wait(300);
    check('ready: a tap records', await p.locator('.pane [data-el=recording]').first().isVisible());
    check('no page errors', h.errors.length === 0, h.errors);
    await h.close();
}
