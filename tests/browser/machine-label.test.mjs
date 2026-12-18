// A machine gets a name of the user's choice, first in "Settings of this machine" (wish of the user, 2026-12-15). It is
// only a label: a shared setting (machineLabels) by relay name, saved to every machine awake; the app shows it wherever
// it showed the relay name in capitals (settings, status page, dialog title), also when another device set it. An
// empty field goes back to the relay name.

const SETTINGS = {
    claudeAuth: 'subscription', claudeFallback: 'limit', claudeKeyBudgetUsd: 0, engineAuth: {}, disabledEngines: [], shutdown: true, shutdownDelaySeconds: 60, afterWake: 'ifIdle', afterWakeSeconds: 300,
    afterWakeWaitMinutes: 60, idleMinutes: 15, handoverIde: true, handoverTerminal: true, voiceModel: '', voiceDevice: 'auto', voicePreload: true,
    gitPushUser: '', gitPushHost: '',
};
const OFFERS = { shutdown: true, ide: true, terminal: true, voice: true };

export default async function ({ start, check }) {
    const h = await start({ online: ['desk', 'workstation'] });
    const p = h.page;
    await h.push({ type: 'machine_status', configured: true, hosts: { desk: { active: true }, workstation: { active: true } } });
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', updatedAt: '2026-12-01T00:00:00Z' } });
    await h.push({ type: 'machine_settings', machine: 'desk', anthropicKey: false, gitPushToken: false, engineKeys: {}, shutdownMethod: 'script', offers: OFFERS, settings: SETTINGS });
    await p.click('[data-tab=settings]');
    await h.wait(100);
    await p.click('#settings-machines .settings-machine-open[data-host="desk"]');
    await h.wait(100);

    const field = p.locator('#settings-machine-form .settings-machine-label input');
    const firstHead = await p.locator('#settings-machine-form h4').first().textContent();
    check('the name comes first in the machine\'s settings', firstHead?.trim() === 'Name', firstHead);
    check('empty, with the relay name as placeholder', (await field.inputValue()) === '' && (await field.getAttribute('placeholder')) === 'DESK');

    const shown = () => p.evaluate(() => ({
        settings: document.querySelector('#settings-machines li[data-host="desk"] strong')?.textContent,
        status: [...document.querySelectorAll('#machines .machine-row strong')].map((s) => s.textContent).join(),
        title: document.querySelector('#settings-dialog-title')?.textContent,
    }));
    const saved = () => h.sent.filter((f) => f.type === 'settings_save' && f.settings.machineLabels);

    await field.fill('  Office   PC ');
    await field.press('Tab');
    await h.wait(200);
    let s = await shown();
    check('saved as a shared setting, tidied, to every machine awake', saved().length === 2 && saved().at(-1).settings.machineLabels.desk === 'Office PC', saved().map((f) => f.settings));
    check('shown in the list of machines, on the status page and in the dialog title', s.settings === 'Office PC' && s.status.includes('Office PC') && s.status.includes('WORKSTATION') && Boolean(s.title?.endsWith('Office PC')), s);

    const again = p.locator('#settings-machine-form .settings-machine-label input');
    await again.fill('');
    await again.press('Tab');
    await h.wait(200);
    s = await shown();
    check('emptied: back to the relay name', !('desk' in saved().at(-1).settings.machineLabels) && s.settings === 'DESK', [saved().at(-1).settings, s]);

    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', machineLabels: { workstation: 'Studio' }, updatedAt: '2099-01-01T00:00:00Z' } });
    await h.wait(200);
    s = await shown();
    check('a name set on another device shows here too', s.status.includes('Studio') && !s.status.includes('WORKSTATION'), s);
    check('no errors on the page', h.errors.length === 0, h.errors);
}
