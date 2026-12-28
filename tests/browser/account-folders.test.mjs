// The folders another account may use on a machine (#132): in the account's dialog, per machine it runs on, "All allowed
// folders" or only some; the machine stores it and answers with what is in force. Every change saves at once.

import { onDialog } from './harness.mjs';

const MACHINES = [{ name: 'desk' }, { name: 'cloud' }, { name: 'laptop', account: 'kunde' }];
const PEOPLE = [{ id: 'main', name: 'Alex', admin: true, reach: 'all', created: '' }, { id: 'erik', name: 'Erik', admin: false, reach: 'all', created: '2026-11-15T08:00:00Z', machines: ['desk'] }];

export default async function ({ start, check }) {
    let stored = null;
    let refuse = false;
    const h = await start({
        machines: ['desk', 'cloud'],
        auth: () => ({ type: 'auth', ok: true, account: { id: 'main', name: 'Alex', admin: true } }),
        onSend: async (f, push) => {
            if (f.type === 'accounts') await push({ type: 'accounts', list: PEOPLE, current: 'main', machines: MACHINES });
            if (f.type === 'setups') await push({ type: 'setups', machine: 'desk', list: [] });
            if (f.type === 'account_folders_save') {
                if (refuse) await push({ type: 'error', machine: 'desk', request: 'account_folders_save', message: 'Folder is not under D:/work' });
                else stored = f.folders;
            }
            if (f.type.startsWith('account_folders')) await push({ type: 'account_folders', machine: 'desk', account: f.account, folders: stored });
            if (f.type === 'folder_list') await push({ type: 'folder_listed', machine: 'desk', asked: f.folder, ok: true, folder: 'D:/work/team', folders: [] });
        },
    });
    const p = h.page;
    await p.evaluate(() => openAccounts());
    await h.wait(200);
    await p.locator('#accounts-list li').filter({ hasText: 'Erik' }).locator('button', { hasText: 'Edit' }).click();
    await h.wait(250);
    const box = '#settings-dialog .account-folders';
    const saves = () => h.sent.filter((f) => f.type === 'account_folders_save');
    const hosts = await p.$$eval(`${box} .account-folders-machine`, (n) => n.map((x) => x.dataset.host).join());
    check('only the machines the account runs on are asked and shown', hosts === 'desk' && h.sent.filter((f) => f.type === 'account_folders').length >= 1, hosts);
    check('without a limit: all allowed folders', (await p.$eval(`${box} select`, (n) => n.value)) === 'all' && !(await p.$(`${box} .account-folders-add`)));

    await p.selectOption(`${box} select`, 'some');
    await h.wait(150);
    check('"Only these folders" is saved at once, none yet, and says what that means', JSON.stringify(saves().at(-1)?.folders) === '[]' && await p.isVisible(`${box} .account-folders-none`), saves().at(-1));
    await p.click(`${box} .account-folders-add`);
    await h.wait(200);
    await p.click('#picker-choose');
    await h.wait(200);
    check('a folder from the picker is saved and listed', JSON.stringify(saves().at(-1)?.folders) === '["D:/work/team"]' && (await p.textContent(`${box} .account-folders-list`)).includes('D:/work/team'), saves().at(-1));
    const cut = await p.$$eval(`${box} button, ${box} select`, (n) => n.filter((x) => x.getBoundingClientRect().right > window.innerWidth).length);
    check('nothing runs over the edge on a phone', cut === 0, cut);

    refuse = true;
    let said = '';
    await onDialog(p, (d) => { said = d.message(); return d.accept(); });
    await p.selectOption(`${box} select`, 'all');
    await h.wait(250);
    check('refused: the message, and the choice stays what the machine has', (await p.$eval(`${box} select`, (n) => n.value)) === 'some' && said === 'Folder is not under D:/work', said);
    refuse = false;
    await p.click(`${box} .account-folders-list button`);
    await h.wait(150);
    check('removing the last folder leaves none, not all', JSON.stringify(saves().at(-1)?.folders) === '[]' && (await p.$eval(`${box} select`, (n) => n.value)) === 'some');
    await p.selectOption(`${box} select`, 'all');
    await h.wait(150);
    check('all again: null', saves().at(-1)?.folders === null, saves().at(-1));

    // ---- the account's MCP servers, folded per machine (#122): asked for when opened
    const mcp = `${box} .account-mcp[data-host=desk]`;
    const asks = () => h.sent.filter((f) => f.type === 'mcp_servers');
    check('its MCP servers are folded, no machine is asked yet', await p.isVisible(`${mcp} > summary`) && asks().length === 0);
    await p.click(`${mcp} > summary`);
    await h.wait(100);
    check('opened: the machine is asked for this account\'s', asks().length === 1 && asks()[0].account === 'erik' && asks()[0].action === 'list', asks());
    await h.push({ type: 'mcp_servers', machine: 'desk', state: { servers: [{ name: 'mine', status: 'connected', url: 'https://a.example/mcp', tools: 1 }] } });
    await h.wait(60);
    check('the own servers do not appear there', !(await p.$(`${mcp} .mcp-server`)));
    await h.push({ type: 'mcp_servers', machine: 'desk', account: 'erik', state: { servers: [{ name: 'jira', status: 'needs-auth', url: 'https://b.example/mcp' }] } });
    await h.wait(60);
    await p.click(`${mcp} [data-server=jira] .mcp-sign-in`);
    check('signing in goes to this account', asks().at(-1).account === 'erik' && asks().at(-1).action === 'sign_in' && asks().at(-1).name === 'jira', asks().at(-1));
    await p.click(`${mcp} .mcp-add-open`);
    await p.fill(`${mcp} .mcp-name`, 'notion');
    await p.selectOption(`${box} select`, 'some');
    await h.wait(150);
    check('a change of the folders keeps it open with what was typed', (await p.inputValue(`${mcp} .mcp-name`)) === 'notion');
    check('no page errors', h.errors.length === 0, h.errors);
    await h.close();
}
