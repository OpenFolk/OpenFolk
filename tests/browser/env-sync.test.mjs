// Setup › Vault › "Sync between machines" (env-sync.js): hidden with one machine, per machine the mode, the machines and
// folders, a conflict decided for either side (the frame goes to the machine that takes the value), undo, and the
// question after a secret was replaced that stands in other folders too.
import { bot, onDialog } from './harness.mjs';

export default async function ({ start, check }) {
    const view = (machine, more = {}) => ({ machine, mode: 'off', peers: [], off: [], folders: ['www/blog', 'www/shop'], issues: [], compared: {}, taken: [], encrypted: true, ...more });
    const views = { desk: view('desk'), laptop: view('laptop', { mode: 'on', peers: ['desk'] }) };
    const h = await start({
        bots: [bot('anna', 'Anna', { machine: 'desk', folder: 'C:/www/shop' })],
        async onSend(f, push) {
            if (f.type === 'env_sync') for (const m of ['desk', 'laptop']) await push({ type: 'env_sync', machine: m, view: views[m] });
            if (f.type === 'env_sync_save') { const { type: _t, ...s } = f; Object.assign(views.desk, s); await push({ type: 'env_sync', machine: 'desk', view: views.desk }); }
        },
    });
    const p = h.page;
    onDialog(p, (d) => d.accept());
    await h.push({ type: 'vault', entries: [] });
    await h.push({ type: 'agents', online: ['desk'] });
    await p.click('[data-tab=settings]');
    await h.wait(200);
    check('hidden with one machine', await p.isHidden('#settings-env-sync'));
    await h.push({ type: 'agents', online: ['desk', 'laptop'] });
    await h.wait(300);
    check('shown with two, off at first', await p.isVisible('#settings-env-sync') && await p.inputValue('#settings-env-sync-mode') === 'off' && await p.isHidden('#settings-env-sync-details'));

    const sent = (type) => h.sent.filter((f) => f.type === type);
    await p.selectOption('#settings-env-sync-mode', 'on');
    await h.wait(150);
    check('the mode saves itself', sent('env_sync_save').at(-1)?.mode === 'on' && await p.isVisible('#settings-env-sync-details'));
    await p.check('#settings-env-sync-peers input[value=laptop]');
    await h.wait(150);
    check('… the machine as well', JSON.stringify(sent('env_sync_save').at(-1).peers) === '["laptop"]');
    await p.click('#settings-env-sync-folders-title');
    await p.uncheck('#settings-env-sync-folders input[value="www/blog"]');
    await h.wait(150);
    check('… and a folder left out', JSON.stringify(sent('env_sync_save').at(-1).off) === '["www/blog"]' && (await p.textContent('#settings-env-sync-folders-title')).includes('1 of 2'));

    Object.assign(views.desk, {
        issues: [{ kind: 'missing', machine: 'laptop', folder: 'www/shop', name: 'EXTRA' }, { kind: 'conflict', machine: 'laptop', folder: 'www/shop', name: 'DB_PASS' }],
        taken: [{ id: 'u1', folder: 'www/shop', name: 'API_KEY', from: 'laptop', at: new Date().toISOString(), undo: true }],
    });
    await h.push({ type: 'env_sync', machine: 'desk', view: views.desk });
    await h.wait(150);
    const rows = await p.$$eval('#settings-env-sync-issues li', (l) => l.map((x) => ({ text: x.textContent, buttons: x.querySelectorAll('button').length })));
    check('conflicts first, with a choice of two; a missing one can be taken', rows.length === 2 && rows[0].text.includes('DB_PASS') && rows[0].buttons === 2 && rows[1].text.includes('EXTRA') && rows[1].buttons === 1, rows);
    await p.click('#settings-env-sync-issues li:first-child button:nth-child(1)');
    await p.click('#settings-env-sync-issues li:first-child button:nth-child(2)');
    await h.wait(150);
    check('each choice names the machine the value comes from', sent('env_sync_take').map((f) => f.from).join() === 'desk,laptop' && sent('env_sync_take').every((f) => f.name === 'DB_PASS' && f.folder === 'www/shop'), sent('env_sync_take'));
    await p.click('#settings-env-sync-taken button');
    await h.wait(250);
    check('undo, after a question', sent('env_sync_undo').at(-1)?.id === 'u1');
    if (process.env.SHOT) await p.locator('#settings-env-sync').screenshot({ path: process.env.SHOT });

    await h.push({ type: 'env_same', machine: 'desk', id: 's1', name: 'DB_PASS', places: [{ folder: 'C:/www/blog', name: 'DB_PASSWORD' }] });
    await h.wait(300);
    check('the same old value elsewhere: replaced there after a question', sent('env_same_apply').at(-1)?.id === 's1');
    await h.push({ type: 'error', request: 'env_sync_take', message: 'No longer current.' });
    check('a refusal is shown in the block', (await p.textContent('#settings-env-sync-error')) === 'No longer current.');
}
