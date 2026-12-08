// Voice messages are set up per machine: the machine's row on the status page has the button while they are missing
// (or failed), and its line says how far the setup is.
const machineSettings = (machine, voice) => ({
    type: 'machine_settings', machine, anthropicKey: false, gitPushToken: false, engineKeys: {}, shutdownMethod: 'script',
    offers: { shutdown: false, ide: false, terminal: false, voice: true }, voice, roots: ['C:/www'],
    settings: { claudeAuth: 'subscription', shutdownDelaySeconds: 60, shutdownAfterWake: 'off', afterWakeWaitMinutes: 60, idleMinutes: 15, handoverIde: true, handoverTerminal: true, voiceModel: '', voiceDevice: 'auto', voicePreload: true, gitPushUser: '', gitPushHost: '', claudeAiConnectors: false, botFolder: '' },
});

export default async function ({ start, check }) {
    const h = await start({ online: ['desk', 'laptop'] });
    const p = h.page;
    await h.push({ type: 'machine_status', configured: true, hosts: { desk: { active: true }, laptop: { active: true } } });
    await h.push(machineSettings('desk', { state: 'missing' }));
    await h.push(machineSettings('laptop', { state: 'ready', speech: true }));
    await p.click('#tab-bar [data-tab=machines]');
    await h.wait(150);
    const rowOf = (host) => p.evaluate((host) => {
        const rows = [...document.querySelectorAll('.machine-row')];
        const r = rows.find((e) => e.querySelector('strong').textContent.toLowerCase() === host);
        const next = r?.nextElementSibling?.classList.contains('machine-details') ? r.nextElementSibling.textContent : '';
        return r ? { buttons: [...r.querySelectorAll('button')].map((b) => b.textContent), details: next } : null;
    }, host);

    const desk = await rowOf('desk');
    check('missing: the button in the machine\'s row', desk?.buttons.includes('Set up voice messages'), desk);
    const laptop = await rowOf('laptop');
    check('ready: no button, the line says so', laptop && !laptop.buttons.some((b) => b.includes('voice')) && laptop.details.includes('voice messages set up'), laptop);

    await p.evaluate(() => {
        const r = [...document.querySelectorAll('.machine-row')].find((e) => e.querySelector('strong').textContent.toLowerCase() === 'desk');
        [...r.querySelectorAll('button')].find((b) => b.textContent === 'Set up voice messages').click();
    });
    await h.wait(100);
    const asked = h.sent.filter((f) => f.type === 'voice_setup');
    check('the setup goes to exactly that machine', asked.length === 1 && asked[0].machine === 'desk', asked);
    const after = await rowOf('desk');
    check('right away: setting up, the button gone', after && !after.buttons.includes('Set up voice messages') && after.details.includes('setting up voice messages'), after);

    await h.push(machineSettings('desk', { state: 'failed', detail: 'no_python' }));
    await h.wait(100);
    const failed = await rowOf('desk');
    check('failed: "again" and the hint', failed?.buttons.includes('Set up voice messages again') && failed.details.includes('setup failed'), failed);
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
