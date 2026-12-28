/* OpenFolk web app: which folders of a machine another account may use (#132). In the account's dialog, below its
   machines: per machine "All allowed folders" or only some, chosen with the folder picker. The machine keeps the choice
   itself (local/src/account-folders.ts), so it has to be awake; every change saves at once. */
import { alertDialog } from './dialogs.js';
import { node, state } from './core.js';
import { send, upper } from './e2e.js';
import { pickFolderOn } from './editors.js';
import { accountMcpPart } from './mcp-servers.js';
import { t } from './i18n.js';

/** host → account → its folders there, null for all; missing until the machine answered. @type {Record<string, Record<string, string[] | null>>} */
const limits = Object.create(null);

/** The frame from a backend. @param {string} host @param {string} account @param {string[] | null} folders */
export function takeAccountFolders(host, account, folders) {
    (limits[host] ??= Object.create(null))[account] = folders;
    for (const box of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('.account-folders'))) if (box.dataset.account === account) fill(box);
}

/** Saving was refused; the machine sends what is stored right after it. @param {string} message */
export const accountFoldersFailed = (message) => void alertDialog(message);

/** @param {string} host @param {string} account @param {string[] | null} folders */
const save = (host, account, folders) => send({ type: 'account_folders_save', account, folders }, host);

/** One machine: the choice, and with "only some" the folders. @param {string} host @param {string} account @param {string[] | null} own */
function machineRow(host, account, own) {
    const row = node('div', 'account-folders-machine');
    row.dataset.host = host;
    const select = /** @type {HTMLSelectElement} */ (node('select'));
    for (const [value, key] of [['all', 'accountFolders.all'], ['some', 'accountFolders.some']]) {
        const o = /** @type {HTMLOptionElement} */ (node('option', '', t(key)));
        o.value = value;
        select.appendChild(o);
    }
    select.value = own ? 'some' : 'all';
    select.addEventListener('change', () => save(host, account, select.value === 'all' ? null : []));
    const label = node('label', '');
    label.append(node('span', '', upper(host)), select);
    row.appendChild(label);
    if (!own) return row;
    const list = node('ul', 'device-list account-folders-list');
    for (const f of own) {
        const li = node('li', '');
        const remove = /** @type {HTMLButtonElement} */ (node('button', 'btn small', t('accountFolders.remove')));
        remove.type = 'button';
        remove.addEventListener('click', () => save(host, account, own.filter((x) => x !== f)));
        li.append(node('code', '', f), remove);
        list.appendChild(li);
    }
    if (own.length) row.appendChild(list);
    else row.appendChild(node('p', 'hint account-folders-none', t('accountFolders.none')));
    const add = /** @type {HTMLButtonElement} */ (node('button', 'btn small account-folders-add', t('accountFolders.add')));
    add.type = 'button';
    add.addEventListener('click', () => pickFolderOn(host, own.at(-1) || '', (folder) => { if (!own.includes(folder)) save(host, account, [...own, folder]); }));
    const actions = node('div', 'actions left');
    actions.appendChild(add);
    row.appendChild(actions);
    return row;
}

/** @param {HTMLElement} box */
function fill(box) {
    const account = box.dataset.account || '';
    const hosts = (box.dataset.hosts || '').split(' ').filter((h) => h && state.online.includes(h) && limits[h] && account in limits[h]);
    const rows = hosts.map((h) => machineRow(h, account, limits[h][account]));
    box.hidden = !rows.length;
    box.replaceChildren(node('h4', '', t('accountFolders.title')), node('p', 'hint explain', t('accountFolders.hint')), ...rows,
        // a machine that knows the limits knows the servers of other accounts too (#122)
        node('h4', '', t('mcpServers.title')), node('p', 'hint explain', t('mcpServers.accountHint')), ...hosts.map((h) => accountMcpPart(h, account)));
}

/**
 * The part of an account's dialog for these machines; hidden until one of them answers (asleep, or from before this).
 * @param {string} account @param {string[]} hosts
 */
export function accountFoldersPart(account, hosts) {
    const box = node('div', 'account-folders');
    box.dataset.account = account;
    box.dataset.hosts = hosts.join(' ');
    for (const h of hosts) if (state.online.includes(h)) send({ type: 'account_folders', account }, h);
    fill(box);
    return box;
}
