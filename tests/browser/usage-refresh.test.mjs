// The quota on the status page after a reset: a window whose reset time has passed shows 0 % and "reset" instead of the
// old figure, and a reached limit whose time is over no longer shows; "Refresh" asks the backend (frame usage_refresh),
// waits for its "usage" and takes it, a failure comes back as a toast and frees the button; the line says when the
// figures are from.
export default async function ({ start, check }) {
    const h = await start({
        online: ['desk'],
        onSend: async (f, push) => {
            if (f.type !== 'usage_refresh') return;
            if (h.failRefresh) await push({ type: 'usage_refresh_failed', message: 'Cannot ask here.' });
            else await push({ type: 'usage', usage: { status: 'allowed', fiveHour: { utilization: 0.07, resetsAt: Math.floor(Date.now() / 1000) + 5 * 3600 }, sevenDay: { utilization: 0.3, resetsAt: Math.floor(Date.now() / 1000) + 86400 }, updatedAt: new Date().toISOString() } });
        },
    });
    const p = h.page;
    await p.click('[data-tab=machines]');
    const past = Math.floor(Date.now() / 1000) - 600;
    const later = Math.floor(Date.now() / 1000) + 86400;
    await h.push({ type: 'usage', usage: { status: 'rejected', fiveHour: { utilization: 1, resetsAt: past }, sevenDay: { utilization: 0.25, resetsAt: later }, resetsAt: past, updatedAt: '2026-12-04T13:00:00Z' } });
    await h.wait(100);
    const rows = () => p.evaluate(() => [...document.querySelectorAll('#usage .usage-bar')].map((r) => [r.querySelector('.value').textContent, (r.querySelector('.usage-reset') || {}).textContent || '']));
    const r1 = await rows();
    check('a window past its reset shows 0 % and "reset"', r1[0][0] === '0 %' && r1[0][1].startsWith('reset'), r1);
    check('a window still running keeps its figure', r1[1][0] === '25 %' && r1[1][1].startsWith('resets '), r1);
    check('a limit whose time is over no longer shows', (await p.locator('#usage .limit').count()) === 0);
    check('the line says when the figures are from', (await p.textContent('#usage-stand')).startsWith('As of '), await p.textContent('#usage-stand'));

    await p.click('#usage-refresh-btn');
    await h.wait(200);
    check('"Refresh" asks the backend', h.sent.some((f) => f.type === 'usage_refresh'));
    const r2 = await rows();
    check('the answer replaces the figures', r2[0][0] === '7 %' && r2[1][0] === '30 %', r2);
    check('the button is free again', await p.evaluate(() => !document.getElementById('usage-refresh-btn').disabled && document.getElementById('usage-refresh-btn').textContent === 'Refresh'));

    h.failRefresh = true;
    await p.click('#usage-refresh-btn');
    await h.wait(200);
    const toastText = await p.evaluate(() => [...document.querySelectorAll('.toast')].map((x) => x.textContent).join('|'));
    check('a failure comes back as a toast', toastText.includes('Cannot ask here.'), toastText);
    check('… and frees the button', await p.evaluate(() => !document.getElementById('usage-refresh-btn').disabled));
}
