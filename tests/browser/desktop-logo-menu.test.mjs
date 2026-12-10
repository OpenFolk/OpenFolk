// The logo's menu in the desktop app: below a line "New window" and the app's update ("Check for updates", once a
// version is downloaded "Restart and update"). The bridge (desktop/preload.js) is a stub here; the browser shows
// neither entry nor the line.

export default async function ({ start, check }) {
    const desk = await start({
        before: () => {
            Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 OpenFolk/1.2.0 Electron/44' });
            window.__calls = [];
            let state = { supported: true, auto: true, forced: false, current: '1.2.0', phase: 'idle', version: '', message: '' };
            const listeners = [];
            window.__push = (s) => { state = s; for (const h of listeners) h(s); };
            window.openfolkDesktop = {
                updateState: async () => state,
                updateCheck: async () => {
                    window.__calls.push(['check']);
                    state = { ...state, phase: 'none' };
                    return state;
                },
                updateAuto: async () => state,
                updateRestart: async () => { window.__calls.push(['restart']); },
                onUpdateState: (h) => { listeners.push(h); },
                newWindow: async () => { window.__calls.push(['window']); },
            };
        },
    });
    const p = desk.page;
    const menu = '#account-menu';
    const labels = () => p.$$eval(`${menu} button span`, (s) => s.map((x) => x.textContent));
    await p.click('#brand');
    await desk.wait(100);
    check('desktop: the logo menu has a line, then "New window" and "Check for updates"', await p.isVisible(`${menu} .menu-sep`)
        && (await labels()).slice(-2).join('|') === 'New window|Check for updates', await labels());
    await p.click(`${menu} [data-account-action=window]`);
    await desk.wait(50);
    check('… "New window" goes to the app and closes the menu', (await p.evaluate(() => window.__calls)).some((c) => c[0] === 'window') && await p.isHidden(menu));

    await p.click('#brand');
    await p.click(`${menu} [data-account-action=update-check]`);
    await desk.wait(100);
    check('… "Check for updates" asks the app and says the answer', (await p.evaluate(() => window.__calls)).some((c) => c[0] === 'check')
        && (await p.textContent('#toast')).includes('1.2.0 is the latest version'), await p.textContent('#toast'));

    // A version downloaded: the app sends the state by itself, the menu offers the restart
    await p.evaluate(() => window.__push({ supported: true, auto: true, forced: false, current: '1.2.0', phase: 'ready', version: '1.3.0', message: '' }));
    await p.click('#brand');
    await desk.wait(100);
    check('… a version ready: "Restart and update to 1.3.0"', (await labels()).at(-1) === 'Restart and update to 1.3.0', await labels());
    await p.click(`${menu} [data-account-action=update-restart]`);
    await desk.wait(50);
    check('… which restarts the app', (await p.evaluate(() => window.__calls)).some((c) => c[0] === 'restart'));

    // A build that does not update itself: only "New window"
    await p.evaluate(() => window.__push({ supported: false, auto: false, forced: false, current: '1.2.0', phase: 'idle', version: '', message: '' }));
    await p.click('#brand');
    await desk.wait(100);
    check('… a build without updates: "New window" only', (await labels()).at(-1) === 'New window' && !(await p.$(`${menu} [data-account-action^=update]`)), await labels());
    check('no page errors', desk.errors.length === 0, desk.errors);
    await desk.close();

    const web = await start({});
    await web.page.click('#brand');
    await web.wait(100);
    check('browser: neither the line nor the desktop entries', !(await web.page.$(`${menu} .menu-sep`)) && !(await web.page.$(`${menu} [data-account-action=window]`)));
    await web.close();
}
