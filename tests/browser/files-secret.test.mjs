// Credentials in a bot's folder: the tree shows a .env and a key file by their names, marked as credentials, and reads
// neither. The .env of the folder opens the folder's vault (vault-folder.test.mjs); a key file points to the vault, and
// "To the vault" opens the settings there.
import { bot, onDialog } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('anna', 'Anna', { machine: 'desk', folder: 'C:/www/anna' })],
        async onSend(f, push) {
            if (f.type === 'files_list') await push({ type: 'files_listed', botId: f.botId, path: f.path, entries: [{ name: '.env', kind: 'file', secret: true }, { name: 'deploy.pem', kind: 'file', secret: true }, { name: 'README.md', kind: 'file', size: 24, mtime: 1000 }] });
            if (f.type === 'vault_folder') await push({ type: 'vault_folder', machine: 'desk', botId: f.botId, folder: 'C:/www/anna', exists: true, vars: [] });
        },
    });
    const p = h.page;
    let asked = '';
    await onDialog(p, (d) => { asked = d.message(); d.accept(); });
    await h.openChat('Anna');
    await p.$eval('[data-el=chat-files]', (b) => b.click());
    await h.wait(300);
    const env = '#files-tree li[data-path=".env"] > .tree-line > .tree-row';
    check('the .env is listed, marked as credentials', await p.isVisible(env) && (await p.textContent(env)).includes('credentials'), await p.textContent(env).catch(() => ''));
    await p.click(env);
    await h.wait(300);
    check('a tap on the .env reads nothing and opens the folder\'s vault', !h.sent.some((f) => f.type === 'file_read') && h.sent.some((f) => f.type === 'vault_folder' && f.botId === 'anna') && await p.isVisible('#vault-folder-page') && !asked);
    // the vault took the tree's place in the column: back to the files
    await p.keyboard.press('Escape');
    await h.wait(150);
    await p.$eval('[data-el=chat-files]', (b) => b.click());
    await h.wait(300);
    await p.click('#files-tree li[data-path="deploy.pem"] > .tree-line > .tree-row');
    await h.wait(300);
    check('a key file reads nothing but names the vault', !h.sent.some((f) => f.type === 'file_read') && asked.includes('deploy.pem holds credentials') && asked.includes('Settings › Vault'), asked);
    check('"To the vault" opens the settings', await p.evaluate(() => !document.getElementById('settings').hidden));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
