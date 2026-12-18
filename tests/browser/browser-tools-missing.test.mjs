// Browser tools chosen, but the bot's machine has no browser automation set up (#115): the bot's settings say so,
// naming the machine; set up, or the tools switched off, the warning goes. Without machine settings nothing shows.
import { bot } from './harness.mjs';

const SETTINGS = {
    claudeAuth: 'subscription', claudeFallback: 'limit', claudeKeyBudgetUsd: 0, engineAuth: {}, disabledEngines: [], shutdown: true, shutdownDelaySeconds: 60, afterWake: 'ifIdle', afterWakeSeconds: 300,
    afterWakeWaitMinutes: 60, idleMinutes: 15, handoverIde: true, handoverTerminal: true, voiceModel: '', voiceDevice: 'auto', voicePreload: true, gitPushUser: '', gitPushHost: '', botBrowser: true,
};
const machineSettings = (browserAutomation) => ({ type: 'machine_settings', machine: 'desk', anthropicKey: false, gitPushToken: false, engineKeys: {}, shutdownMethod: 'script',
    offers: { shutdown: true, ide: true, terminal: true, voice: true, browser: true }, settings: SETTINGS, voice: { state: 'ready' }, browserAutomation });

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('pdf', 'PDF-Reader', { machine: 'desk' })] });
    const p = h.page;
    await p.setViewportSize({ width: 1900, height: 900 });
    await h.openChat('PDF');
    await p.evaluate(() => openTitlePage());
    await h.wait(300);
    const warning = () => p.evaluate(() => {
        const w = document.getElementById('editor-browser-tools-missing');
        return w && !w.hidden ? w.textContent : null;
    });

    check('without machine settings: no warning', (await warning()) === null);
    await h.push(machineSettings({ state: 'missing' }));
    await h.wait(200);
    const text = await warning();
    check('not set up: the bot\'s settings say it gets no browser tools, naming the machine', Boolean(text?.includes('not set up on DESK') && text.includes('no browser tools')), text);
    check('… visible in the block of the way of working, not folded away', await p.isVisible('#editor-browser-tools-missing'));

    // the choice of browser tools is behind "More"
    await p.evaluate(() => { const d = document.getElementById('editor-browser-tools').closest('details'); if (d) d.open = true; });
    await p.selectOption('#editor-browser-tools', 'none');
    await h.wait(100);
    check('no browser tools chosen: no warning', (await warning()) === null);
    await p.selectOption('#editor-browser-tools', '');
    await h.wait(100);
    check('chosen again: the warning again', (await warning()) !== null);

    await h.push(machineSettings({ state: 'ready', versions: { playwright: '1.0', devtools: '1.0' } }));
    await h.wait(200);
    check('set up: the warning goes', (await warning()) === null);
    check('no page errors', h.errors.length === 0, h.errors);
    await h.close();
}
