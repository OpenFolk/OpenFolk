// The package entries on a bot's page: a bot not from a package can be written as one (the machine lists the files
// first, personal facts and secret names are named, nothing is written before the user confirms; findings of the
// secret search stop it), and a bot from a package shows its version and takes over a newer one only after the
// user saw what it changes; a blocked update says why and sends nothing.
import { bot, onDialog } from './harness.mjs';

export default async function ({ start, check }) {
    let exportAnswer = { ok: true, files: ['knowledge/sources.md', 'openfolk-agent.json'], facts: [{ name: 'owner', description: 'x', personal: true }], secrets: ['SEARCH_API_KEY'] };
    let updateAnswer = { ok: true, from: 'v1.0.0', to: 'v1.1.0', changes: ['new routine: Daily (0 8 * * *)'] };
    const h = await start({
        online: ['desk'],
        bots: [
            bot('scout', 'Scout', { machine: 'desk' }),
            bot('susanne', 'Susanne', { machine: 'desk', package: { id: 'flowdesk/support', source: 'https://x/y.git', ref: 'v1.0.0', commit: 'abc', installedAt: '', publisher: { name: 'Flowdesk GmbH' }, license: 'MIT', update: 'v1.1.0' } }),
        ],
        async onSend(f, push) {
            if (f.type === 'package_export') await push({ type: 'package_exported', machine: 'desk', botId: f.botId, ...(f.dryRun ? { dryRun: true } : {}), ...exportAnswer });
            if (f.type === 'package_update') await push({ type: 'package_updated', machine: 'desk', botId: f.botId, ...(f.dryRun ? { dryRun: true } : {}), ...updateAnswer });
        },
    });
    const p = h.page;
    const dialogs = [];
    await onDialog(p, (d) => { dialogs.push(d.message()); d.accept(); });

    await p.evaluate(() => openInfo('scout'));
    await h.wait(200);
    check('a bot not from a package: "Write as package"', await p.isVisible('#info-actions [data-action="package_export"]'));
    await p.click('#info-actions [data-action="package_export"]');
    await h.wait(300);
    const exports = h.sent.filter((f) => f.type === 'package_export');
    check('first a dry run, then the export after the confirmation', exports.length === 2 && exports[0].dryRun === true && !exports[1].dryRun, exports);
    check('the confirmation names files, secret names and the personal facts left out', dialogs.some((m) => m.includes('openfolk-agent.json') && m.includes('SEARCH_API_KEY') && m.includes('owner')), dialogs);

    exportAnswer = { ok: false, files: [], facts: [], secrets: [], findings: ['.mcp.json: value of SEARCH_API_KEY from the vault'], message: 'x' };
    dialogs.length = 0;
    await p.click('#info-actions [data-action="package_export"]');
    await h.wait(300);
    check('a finding of the secret search stops it, named', h.sent.filter((f) => f.type === 'package_export').length === 3 && dialogs.some((m) => m.includes('.mcp.json: value of SEARCH_API_KEY')), dialogs);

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
