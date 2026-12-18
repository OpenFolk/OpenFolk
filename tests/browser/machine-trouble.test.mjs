// Two ways a machine stays away that a sign-in does not fix (2026-12-17):
// - OpenFolk's own Claude Code is missing there (npm left the optional package out): the status page says so with the
//   command, instead of "Sign in on … again", and no sign-in button;
// - another computer signs in under the name of a connected machine (a .env copied with MACHINE_NAME): the relay turns
//   it away, and the status page and Setup › Machines name it under its own name with the way out, instead of "asleep".
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('anna', 'Anna', { machine: 'desk' }), bot('willi', 'Willi', { machine: 'office' })],
        online: ['desk', 'office'],
    });
    const p = h.page;
    const card = () => p.evaluate(() => {
        const c = document.querySelector('#machines-signin:not([hidden]) .welcome-body');
        return c ? { title: c.querySelector('strong').textContent, text: c.textContent, code: c.querySelector('code')?.textContent ?? '', buttons: c.querySelectorAll('button').length } : null;
    });

    await h.push({ type: 'setup_status', machine: 'desk', relay: 'remote', container: false, engines: { claude: 'ready' } });
    await h.push({ type: 'setup_status', machine: 'office', relay: 'remote', container: false, engines: { claude: 'missing' }, claudeRepair: 'npm install --include=optional', claudeTerminal: true });
    await h.wait(150);
    await p.click('[data-tab=machines]');
    await h.wait(200);
    const missing = await card();
    check('Claude Code missing on OFFICE: the card says so, not "sign in again"', missing?.title === 'Claude Code is missing on OFFICE' && missing.text.includes('Willi') && !missing.text.includes('Anna'), missing);
    check('… with the command, and no sign-in button', missing?.code === 'npm install --include=optional' && missing.buttons === 0, missing);

    await h.push({ type: 'setup_status', machine: 'office', relay: 'remote', container: false, engines: { claude: 'missing' }, claudeRepair: '' });
    await h.wait(150);
    const app = await card();
    check('… in the desktop app: install anew, no command', app?.title === 'Claude Code is missing on OFFICE' && app.code === '' && app.text.includes('anew'), app);

    await h.push({ type: 'setup_status', machine: 'office', relay: 'remote', container: false, engines: { claude: 'ready' } });
    await h.wait(150);
    check('installed: the card goes', (await card()) === null);

    // LAPTOP signs in as DESK and is turned away: named under its own name, with the line to remove
    await h.push({ type: 'agents', online: ['desk', 'office'], clashes: [{ machine: 'desk', host: 'laptop', at: new Date().toISOString() }] });
    await h.wait(200);
    const row = await p.evaluate(() => document.querySelector('#machines .machine-clash')?.textContent ?? '');
    check('the status page names the computer turned away and the way out', row.startsWith('LAPTOP signs in as DESK') && row.includes('MACHINE_NAME=desk'), row);
    await p.evaluate(() => openSettings());
    await h.wait(200);
    const hint = await p.evaluate(() => document.querySelector('li.machine-clash .settings-hint')?.textContent ?? '');
    check('… Setup › Machines too, instead of "asleep"', hint.startsWith('LAPTOP signs in as DESK'), hint);

    await h.push({ type: 'agents', online: ['desk', 'office', 'laptop'] });
    await h.wait(200);
    check('in under its own name: the notices go', await p.evaluate(() => !document.querySelector('.machine-clash')));
    check('no page errors', h.errors.length === 0, h.errors);
}
