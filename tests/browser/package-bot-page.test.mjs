// The package entries on a bot's page: writing a bot as a package is no menu entry any more, its settings show "Offer in
// the agent marketplace" greyed out as coming soon (wish of the user, 2026-12-10); a bot from a package shows its version and takes over a newer one only after the
// user saw what it changes; a blocked update says why and sends nothing.
import { bot, onDialog } from './harness.mjs';

export default async function ({ start, check }) {
        let updateAnswer = { ok: true, from: 'v1.0.0', to: 'v1.1.0', changes: ['new routine: Daily (0 8 * * *)'] };
    const h = await start({
        online: ['desk'],
        bots: [
            bot('scout', 'Scout', { machine: 'desk' }),
            bot('susanne', 'Susanne', { machine: 'desk', package: { id: 'flowdesk/support', source: 'https://x/y.git', ref: 'v1.0.0', commit: 'abc', installedAt: '', publisher: { name: 'Flowdesk GmbH' }, license: 'MIT', update: 'v1.1.0' } }),
        ],
        async onSend(f, push) {
            if (f.type === 'package_update') await push({ type: 'package_updated', machine: 'desk', botId: f.botId, ...(f.dryRun ? { dryRun: true } : {}), ...updateAnswer });
        },
    });
    const p = h.page;
    const dialogs = [];
    await onDialog(p, (d) => { dialogs.push(d.message()); d.accept(); });

    await p.evaluate(() => openInfo('scout'));
    await h.wait(200);
    const actions = await p.$$eval('#info-actions [data-action]', (l) => l.map((x) => x.dataset.action));
    check('a bot not from a package: no "Write as package" in its menu', !actions.includes('package_export'), actions);
    const market = await p.$eval('#editor-market-publish', (b) => ({ disabled: b.disabled, text: b.textContent, soon: b.parentElement.querySelector('.market-soon')?.textContent }));
    check('its settings offer the agent marketplace, greyed out and marked as coming soon', market.disabled && market.text === 'Offer in the agent marketplace' && market.soon === 'Coming soon', market);
    await p.click('#editor-market-publish', { force: true });
    await h.wait(200);
    check('… a click sends nothing', !h.sent.some((f) => f.type === 'package_export'));

    await p.evaluate(() => openInfo('susanne'));
    await h.wait(200);
    check('a package bot shows the newer version', (await p.textContent('#info-actions [data-action="package_update"]')).includes('v1.1.0')
        && !(await p.isVisible('#info-actions [data-action="package_export"]')));
    dialogs.length = 0;
    await p.click('#info-actions [data-action="package_update"]');
    await h.wait(300);
    const updates = h.sent.filter((f) => f.type === 'package_update');
    check('the changes are shown before, then it is taken over', updates.length === 2 && updates[0].dryRun === true && !updates[1].dryRun && dialogs.some((m) => m.includes('new routine: Daily')), { updates, dialogs });

    updateAnswer = { ok: false, from: 'v1.0.0', to: 'v1.1.0', changes: [], blocked: 'the folder has changes of its own' };
    dialogs.length = 0;
    await p.click('#info-actions [data-action="package_update"]');
    await h.wait(300);
    check('a blocked update says why and takes nothing over', h.sent.filter((f) => f.type === 'package_update').length === 3 && dialogs.some((m) => m.includes('changes of its own')), dialogs);
    await h.close();
}
