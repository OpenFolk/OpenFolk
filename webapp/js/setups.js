/* OpenFolk web app: setting a person up (setup links). An admin chooses for an account its bots (each with a repository,
   a token and how far it may go), whom the person can write to and whom the bots hand over to; the backend keeps that
   and sends it to the person's computer, which joins with the setup link and makes the bots from it. The page a setup
   link opens in a browser only points to the desktop app: a setup needs a computer that runs the bots. */
import { addressWith, handleTyped } from './accounts.js';
import { locale, t } from './i18n.js';
import { el, node, startParams, state, toast } from './core.js';
import { accountFoldersPart } from './account-folders.js';
import { fillAvatar, send } from './e2e.js';
import { shrinkImage } from './voice.js';
import { closeSettingsDialog, openSettingsDialog } from './menus.js';
import { alertDialog, confirmDialog } from './dialogs.js';
import { isNative, parsePairingLink, platformKind } from './platform.js';
import { approvalLink } from './qr-login.js';

/** @typedef {{ key: string, name: string, role: string, tone: string, approval: string, repo: string, gitUser: string, model?: string, avatarFrom?: string, token: boolean | string }} SetupBotRow */
/** @typedef {{ account: string, bots: SetupBotRow[], handover: string, updatedAt?: string }} SetupView */
/** @typedef {{ id: string, name: string, admin: boolean, reach?: string, contacts?: string[], setupBy?: string, machines?: string[], manageBots?: boolean, avatar?: string, handle?: string }} AccountRow */
/** @typedef {{ name: string, account?: string }} RelayMachine */

/** The machines the relay knows ("accounts" for an admin); empty for a relay from before the choice. @type {RelayMachine[]} */
let relayMachines = [];

/** What the backend last sent ("setups"). @type {SetupView[]} */
let setups = [];
/** The account whose setup is open and the accounts of the relay as the dialog was opened. */
let open = /** @type {{ account: AccountRow, accounts: AccountRow[], me: string, forget?: () => void, deleting?: () => void } | null} */ (null);
/** The account whose invitation (its setup link) is being made, with its name for the dialog. */
let inviting = /** @type {{ id: string, name: string } | null} */ (null);
/** The bots as edited in the dialog (rendered from this, so adding and removing keep what was typed). @type {SetupBotRow[]} */
let rows = [];
/** Keys of the bots whose card is open; the others show only their head. @type {Set<string>} */
let expanded = new Set();
/**
 * The hand-over chosen in the open dialog, kept over a redraw such as "Remove bot" (#109) until the backend's answer
 * shows it; null: nothing chosen, the stored value holds. '' is "nobody".
 */
let pickedHandover = /** @type {string | null} */ (null);
/** Why the bots were not saved, shown until the next save; it stays when the dialog is drawn anew on the backend's answer. */
let problemShown = '';

const APPROVALS = ['read', 'risky', 'write', 'never'];

/**
 * The setup dialog for an account of this relay (admins only): the account itself (name, admin, reach, delete) and,
 * for an account that is no admin, its bots on the person's own computer.
 * @param {AccountRow} account
 * @param {AccountRow[]} accounts everyone the relay listed
 * @param {string} me the admin's own account
 * @param {{ forget?: () => void, deleting?: () => void }} [hooks] `forget`: the account is signed in on this device, removing it from here;
 *   `deleting`: told once the deletion is sent, so the list shows it until the relay confirms it
 */
export function openSetup(account, accounts, me, hooks = {}) {
    const known = setups.find((s) => s.account === account.id);
    open = { account, accounts, me, forget: hooks.forget, deleting: hooks.deleting };
    // no bot until the admin adds one (#109): whom the person can write to is saved without any
    rows = known ? known.bots.map((b) => ({ ...b, token: '' })) : [];
    expanded = new Set();
    pickedHandover = null;
    problemShown = '';
    render();
    openSettingsDialog(t('setup.title', { name: account.name }), el.setupBox, true);
    send({ type: 'setups' });
}

/** The machines of the relay's answer "accounts". @param {RelayMachine[] | undefined} list */
export function setRelayMachines(list) {
    relayMachines = Array.isArray(list) ? list : [];
}

/**
 * The choice of the relay's machines an account runs on: "all of them, also new ones" or ticked one by one, and the
 * computers bound to the account (setup link) as a line, they serve it anyway. `change` gets null for all or the names.
 * Null when the relay names no machines (too old for the choice).
 * @param {string[] | undefined} chosen the account's `machines`, undefined = all
 * @param {(machines: string[] | null) => void} change
 * @param {string} [account] the account, for the computers bound to it
 * @returns {{ box: HTMLElement, value: () => string[] | null } | null}
 */
export function machinePicker(chosen, change, account) {
    const own = relayMachines.filter((m) => !m.account).map((m) => m.name);
    if (!relayMachines.length) return null;
    const box = node('div', 'machine-picker');
    const tick = (label, checked, cls = 'check') => {
        const l = node('label', cls);
        const c = /** @type {HTMLInputElement} */ (node('input'));
        c.type = 'checkbox';
        c.checked = checked;
        l.append(c, node('span', '', ` ${label}`));
        return { l, c };
    };
    const all = tick(t('machines.pickAll'), !chosen);
    const list = node('div', 'machine-picker-list');
    // Names the relay knows no more stay ticked, so a save does not drop them unseen
    const names = [...new Set([...own, ...(chosen || []).filter((m) => !relayMachines.some((x) => x.name === m))])];
    const ticks = names.map((m) => {
        const x = tick(m.toUpperCase(), !chosen || chosen.includes(m));
        x.c.value = m;
        list.appendChild(x.l);
        return x.c;
    });
    if (!names.length) list.appendChild(node('p', 'hint', t('machines.pickNone')));
    const value = () => (all.c.checked ? null : ticks.filter((c) => c.checked).map((c) => c.value));
    const show = () => { list.hidden = all.c.checked; };
    all.c.addEventListener('change', () => { show(); change(value()); });
    for (const c of ticks) c.addEventListener('change', () => change(value()));
    show();
    box.append(all.l, list);
    const bound = account ? relayMachines.filter((m) => m.account === account).map((m) => m.name.toUpperCase()) : [];
    if (bound.length) box.appendChild(node('p', 'hint', t('machines.pickBound', { machines: bound.join(', ') })));
    return { box, value };
}

/** "setups" from the backend. @param {SetupView[]} list */
export function receiveSetups(list) {
    const before = open && setups.find((s) => s.account === open.account.id);
    setups = Array.isArray(list) ? list : [];
    // A setup that arrives for the open dialog fills it, unless the admin typed into it already
    const now = open && setups.find((s) => s.account === open.account.id);
    if (open && now && !before && rows.length === 0) {
        rows = now.bots.map((b) => ({ ...b, token: '' }));
        expanded = new Set();
    }
    if (open && !el.setupBox.hidden) render();
}

/**
 * "accounts" from the relay while the dialog is open: a renamed or changed account shows so, a deleted one closes it.
 * @param {AccountRow[]} list
 */
export function setupAccountsChanged(list) {
    // Closed by the back arrow, Escape or the backdrop: forget it, so a new list does not open it again
    if (open && el.setupBox.hidden) open = null;
    if (!open) return;
    const now = list.find((a) => a.id === open.account.id);
    if (!now) {
        closeSetup();
        return;
    }
    const keys = ['name', 'admin', 'reach', 'setupBy'];
    const changed = keys.some((k) => now[k] !== open.account[k]) || JSON.stringify(now.contacts || []) !== JSON.stringify(open.account.contacts || [])
        || JSON.stringify(now.machines ?? null) !== JSON.stringify(open.account.machines ?? null);
    open.accounts = list;
    // The picture field shows a new picture itself; the form is not drawn anew for it
    open.account.avatar = now.avatar;
    if (!changed) return;
    open.account = { ...now };
    render();
    openSettingsDialog(t('setup.title', { name: now.name }), el.setupBox, true);
}

function closeSetup() {
    open = null;
    closeSettingsDialog(el.setupBox);
}

/** Whether the account has a stored setup: its invitation is then the setup link. @param {string} id */
export function hasSetup(id) {
    return setups.some((s) => s.account === id);
}

/**
 * An account no machine serves: neither one of the relay's nor a computer of its own. A pairing link would lead to an
 * app without a machine, so its invitation is a setup link too, for the person's own computer. Not with the relay inside
 * a backend, whose links nobody else could open.
 * @param {AccountRow} account
 */
export function needsSetup(account) {
    return !account.admin && Boolean(account.reach) && account.machines?.length === 0 && !relayMachines.some((m) => m.account === account.id)
        && !Object.values(state.setupPerMachine).some((s) => s.relay === 'embedded');
}

/**
 * The invitation of an account with a setup: its setup link, which sets the bots up on the person's computer. A
 * pairing link would not help there, as none of the relay's own machines serves such an account.
 * @param {{ id: string, name: string }} account
 */
export function inviteWithSetup(account) {
    inviting = { id: account.id, name: account.name };
    if (!hasSetup(account.id)) send({ type: 'setup_save', setup: { account: account.id, handover: state.account?.id || 'main', bots: [] } });
    send({ type: 'setup_link', account: account.id });
}

/** "setup_link": the invitation to send, or none after revoking. @param {{ account: string, url?: string, expiresAt?: string }} f */
export function receiveSetupLink(f) {
    // Asked for by a scanned code of the person's desktop app: sealed for that computer instead of shown
    if (approvalLink(f)) return;
    if (!inviting || f.account !== inviting.id) return;
    const { id, name } = inviting;
    const box = el.inviteBox;
    if (!f.url || !f.expiresAt) {
        inviting = null;
        toast(t('setup.revoked'));
        closeSettingsDialog(box);
        return;
    }
    const link = f.url;
    const url = /** @type {HTMLInputElement} */ (node('input'));
    url.type = 'text';
    url.readOnly = true;
    url.value = link;
    url.addEventListener('focus', () => url.select());
    const copy = button(t('pair.copy'), ' small', () => {
        if (navigator.clipboard) navigator.clipboard.writeText(link).then(() => { copy.textContent = t('pair.copied'); }, () => undefined);
    });
    const row = node('div', 'pair-url');
    row.append(url, copy);
    const until = new Date(f.expiresAt).toLocaleDateString(locale(), { day: 'numeric', month: 'long' });
    const actions = node('div', 'actions left');
    actions.appendChild(button(t('setup.revoke'), ' small danger', () => send({ type: 'setup_link', account: id, revoke: true })));
    box.replaceChildren(row, node('p', 'hint', t('setup.linkHint', { name, until })), actions);
    box.hidden = false;
    openSettingsDialog(t('accounts.inviteTitle', { name }), box);
}

/** @param {string} label @param {HTMLElement} field */
/** Edge of an account's picture: the list and the person chats show it small, so it stays a few KB on the relay. */
const ACCOUNT_AVATAR_EDGE = 256;

/**
 * An account's picture with "Choose picture" and, when there is one, "Remove". The change goes to the relay at once,
 * which allows it for one's own account and, for an admin, for every other one.
 * @param {{ id: string, name: string, avatar?: string }} account
 */
export function accountAvatarField(account) {
    const box = node('div', 'account-avatar');
    const circle = node('div', 'avatar large');
    const file = /** @type {HTMLInputElement} */ (node('input'));
    file.type = 'file';
    file.accept = 'image/png,image/jpeg,image/webp';
    file.hidden = true;
    const choose = node('button', 'btn small', t('accounts.pictureChoose'));
    choose.type = 'button';
    const remove = node('button', 'btn small danger', t('accounts.pictureRemove'));
    remove.type = 'button';
    const show = () => {
        fillAvatar(circle, account, account.id);
        remove.hidden = !account.avatar;
    };
    const change = (avatar) => {
        send({ type: 'account_update', id: account.id, avatar });
        account.avatar = avatar || undefined;
        show();
    };
    choose.addEventListener('click', (ev) => { ev.preventDefault(); file.click(); });
    remove.addEventListener('click', (ev) => { ev.preventDefault(); change(null); });
    file.addEventListener('change', async () => {
        const picked = file.files && file.files[0];
        file.value = '';
        if (!picked) return;
        try {
            change(await shrinkImage(picked, ACCOUNT_AVATAR_EDGE, true));
        } catch (e) {
            toast(/** @type {Error} */ (e).message, 5000);
        }
    });
    show();
    box.append(circle, file, choose, remove);
    return box;
}

/**
 * Which of the admin's own bots this bot takes its picture from; a new picture there reaches the account by itself.
 * @param {SetupBotRow} r
 */
function avatarChoice(r) {
    const select = /** @type {HTMLSelectElement} */ (node('select'));
    const none = /** @type {HTMLOptionElement} */ (node('option', '', t('setup.avatarNone')));
    none.value = '';
    select.appendChild(none);
    for (const b of state.bots) {
        const o = /** @type {HTMLOptionElement} */ (node('option', '', t('setup.avatarLike', { name: b.name })));
        o.value = b.id;
        select.appendChild(o);
    }
    select.value = r.avatarFrom && state.bots.some((b) => b.id === r.avatarFrom) ? r.avatarFrom : '';
    select.addEventListener('change', () => {
        if (select.value) r.avatarFrom = select.value;
        else delete r.avatarFrom;
    });
    return select;
}

function labelled(label, field) {
    const l = node('label');
    l.append(node('span', '', label), field);
    return l;
}

/** @param {string} value @param {(v: string) => void} change @param {Partial<HTMLInputElement>} [props] */
function input(value, change, props = {}) {
    const i = /** @type {HTMLInputElement} */ (node('input'));
    Object.assign(i, { autocomplete: 'off', spellcheck: false, ...props });
    i.value = value;
    i.addEventListener('input', () => change(i.value));
    return i;
}

/** @param {string} label @param {string} cls @param {() => void} run */
function button(label, cls, run) {
    const b = node('button', `btn${cls}`, label);
    b.type = 'button';
    b.addEventListener('click', run);
    return b;
}

function render() {
    if (!open) return;
    const { account, accounts, me } = open;
    const stored = setups.find((s) => s.account === account.id);
    const box = el.setupBox;
    box.replaceChildren();
    box.appendChild(accountPart(account));
    // Bots on the person's own computer only for an account that is no admin, on a relay that knows reaches
    if (account.admin || !account.reach) {
        box.appendChild(removePart(account));
        return;
    }
    box.appendChild(node('h4', '', t('setup.ownComputer')));
    box.appendChild(node('p', 'hint', t(account.setupBy ? 'setup.introSetUp' : 'setup.intro', { name: account.name })));

    // Whom the person can write to; the admin who sets up is ticked from the start
    const others = accounts.filter((a) => a.id !== account.id);
    const chosen = new Set(account.reach === 'listed' ? account.contacts || [] : [me]);
    box.appendChild(node('h4', '', t('setup.contacts', { name: account.name })));
    const contacts = node('div', 'setup-contacts');
    const tickedContacts = () => [...contacts.querySelectorAll('input:checked')].map((x) => /** @type {HTMLInputElement} */ (x).value);
    for (const a of others) {
        const l = node('label', 'check');
        const c = /** @type {HTMLInputElement} */ (node('input'));
        c.type = 'checkbox';
        c.value = a.id;
        c.checked = chosen.has(a.id);
        c.addEventListener('change', () => {
            // saved at once, like the machines above (#134); the relay keeps whom the person reaches
            account.reach = 'listed';
            account.contacts = tickedContacts();
            send({ type: 'account_update', id: account.id, reach: 'listed', contacts: account.contacts });
            const before = handover.value;
            fillHandover();
            // whom the bots handed over to can no longer be written to
            if (handover.value !== before) {
                pickedHandover = handover.value;
                if (stored) saveHandover();
            }
        });
        l.append(c, node('span', '', ` ${a.name}`));
        contacts.appendChild(l);
    }
    box.appendChild(contacts);
    const handover = /** @type {HTMLSelectElement} */ (node('select'));
    const fillHandover = () => {
        const ticked = tickedContacts();
        // "nobody" is a choice: only a value never chosen nor stored falls back to the admin
        const was = handover.options.length ? handover.value : pickedHandover ?? stored?.handover ?? me;
        handover.replaceChildren(node('option', '', t('setup.handoverNone')));
        /** @type {HTMLOptionElement} */ (handover.firstChild).value = '';
        for (const a of others.filter((x) => ticked.includes(x.id))) {
            const o = /** @type {HTMLOptionElement} */ (node('option', '', a.name));
            o.value = a.id;
            handover.appendChild(o);
        }
        handover.value = ticked.includes(was) ? was : '';
    };
    fillHandover();
    /** The hand-over alone: the bots go along as they are stored, not as they stand in the cards. */
    const saveHandover = () => send({ type: 'setup_save', setup: { account: account.id, handover: handover.value, bots: (stored?.bots || []).map((b) => ({ ...b, token: '' })) } });
    handover.addEventListener('change', () => {
        pickedHandover = handover.value;
        saveHandover();
    });
    box.appendChild(labelled(t('setup.handover'), handover));

    // Only the bots wait for a button of their own: a card half filled in must not reach the person's computer
    const botBox = node('div', 'setup-bots');
    botBox.appendChild(node('h4', '', t('setup.bots')));
    box.appendChild(botBox);
    /** The card of each bot by key: closed, with name, repository and level in its head (a failed save opens it). */
    const cards = new Map();
    rows.forEach((r, i) => {
        const card = /** @type {HTMLDetailsElement} */ (node('details', 'setup-bot'));
        card.open = expanded.has(r.key);
        card.addEventListener('toggle', () => { if (card.open) expanded.add(r.key); else expanded.delete(r.key); });
        const head = node('summary');
        const title = node('strong');
        const sub = node('span', 'setup-bot-sub');
        head.append(title, sub);
        const fillHead = () => {
            title.textContent = r.name.trim() || t('setup.unnamed');
            sub.textContent = [repoName(r.repo), t(`approval.policy.${r.approval}`)].filter(Boolean).join(' · ');
        };
        fillHead();
        const level = /** @type {HTMLSelectElement} */ (node('select'));
        for (const a of APPROVALS) {
            const o = /** @type {HTMLOptionElement} */ (node('option', '', t(`approval.policy.${a}`)));
            o.value = a;
            level.appendChild(o);
        }
        level.value = r.approval;
        level.addEventListener('change', () => { r.approval = level.value; fillHead(); });
        const hasToken = stored?.bots.some((b) => b.key === r.key && b.token === true);
        const fields = node('div', 'setup-bot-fields');
        fields.append(
            labelled(t('setup.botName'), input(r.name, (v) => { r.name = v; fillHead(); }, { maxLength: 60 })),
            labelled(t('setup.botRole'), input(r.role, (v) => { r.role = v; }, { maxLength: 200 })),
            labelled(t('setup.repo'), input(r.repo, (v) => { r.repo = v; fillHead(); }, { placeholder: 'https://git.example.com/team/dashboard.git', type: 'url' })),
            labelled(t('setup.gitUser'), input(r.gitUser, (v) => { r.gitUser = v; }, { maxLength: 200 })),
            labelled(t('setup.token'), input(String(r.token || ''), (v) => { r.token = v; }, { type: 'password', autocomplete: 'new-password', placeholder: hasToken ? t('setup.tokenStored') : '' })),
            labelled(t('setup.approval'), level),
            labelled(t('setup.avatarFrom'), avatarChoice(r)),
        );
        fields.appendChild(button(t('setup.removeBot'), ' small danger', () => { rows.splice(i, 1); expanded.delete(r.key); render(); }));
        card.append(head, fields);
        cards.set(r.key, card);
        botBox.appendChild(card);
    });
    if (rows.length < 10) botBox.appendChild(button(t('setup.addBot'), ' small', () => {
        let n = rows.length + 1;
        while (rows.some((x) => x.key === `bot-${n}`)) n++;
        rows.push({ key: `bot-${n}`, name: '', role: '', tone: '', approval: 'read', repo: '', gitUser: '', token: '' });
        // A new bot is to be filled in: open
        expanded.add(`bot-${n}`);
        render();
    }));

    const error = node('p', 'error');
    error.textContent = problemShown;
    error.hidden = !problemShown;
    const actions = node('div', 'actions left');
    actions.append(
        button(t('setup.save'), '', () => {
            const { problem, key } = check(stored);
            problemShown = problem ? `${problem} ${t('setup.botsNotSaved')}` : '';
            error.textContent = problemShown;
            error.hidden = !problem;
            if (problem) {
                // The bot with what is missing opens
                const card = cards.get(key);
                if (card) card.open = true;
                return;
            }
            // The admin is ticked from the start; with the first bots that becomes the choice
            if (account.reach !== 'listed') {
                account.reach = 'listed';
                account.contacts = tickedContacts();
                send({ type: 'account_update', id: account.id, reach: 'listed', contacts: account.contacts });
            }
            const bots = rows.map((r) => ({ ...r, name: r.name.trim(), repo: r.repo.trim(), token: String(r.token || '') }));
            send({ type: 'setup_save', setup: { account: account.id, handover: handover.value, bots } });
            toast(t('setup.saved'));
        }),
    );
    // without a bot there is nothing to save, unless the last one was just removed
    if (rows.length || stored?.bots.length) botBox.append(error, actions);
    box.appendChild(removePart(account));
}

/**
 * The account's user name (none on a relay from before them) and, where the account is reachable from other relays,
 * its address. @param {AccountRow} account
 */
function handleParts(account) {
    if (!account.handle) return [];
    const field = input(account.handle, () => undefined, { maxLength: 32, autocapitalize: 'none' });
    field.dataset.el = 'account-handle';
    field.addEventListener('change', () => {
        const typed = field.value.trim();
        const handle = handleTyped(typed);
        if (!typed) field.value = account.handle || '';
        else if (!handle) toast(t('accounts.handleInvalid'), 5000);
        else if (handle !== account.handle) send({ type: 'account_update', id: account.id, handle });
    });
    field.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') field.blur(); });
    // a customer is not reachable from other relays (relay/src/accounts.ts federationUser)
    const reachable = addressWith(account.handle) && (account.id === 'main' || account.admin || account.reach === 'all');
    return [labelled(t('accounts.handle'), field), ...(reachable ? [node('p', 'hint explain', t('accounts.addressLine', { address: addressWith(account.handle) }))] : [])];
}

/**
 * The account itself: its name, admin rights, whom it reaches, and deleting it (or removing it from this device).
 * @param {AccountRow} account
 */
export function accountPart(account) {
    const part = node('div', 'setup-account');
    // Saved as the field is left, like everything else in this dialog; an empty name goes back to the old one
    const name = input(account.name, () => undefined, { maxLength: 60 });
    name.addEventListener('change', () => {
        const v = name.value.trim();
        if (!v) name.value = account.name;
        else if (v !== account.name) {
            send({ type: 'account_update', id: account.id, name: v });
        }
    });
    name.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') name.blur(); });
    const row = node('div', 'setup-name');
    row.append(name);
    part.append(node('h4', '', t('setup.account')), labelled(t('accounts.name'), row), ...handleParts(account), labelled(t('accounts.picture'), accountAvatarField(account)));
    // The relay's machines it runs on; 'main' runs on all of them
    const picker = account.id === 'main' ? null : machinePicker(account.machines, (machines) => {
        send({ type: 'account_update', id: account.id, machines });
        account.machines = machines ?? undefined;
    }, account.id);
    // An admin manages bots in any case; a relay from before the right says nothing about it
    if (!account.admin && typeof account.manageBots === 'boolean') {
        const l = node('label', 'check');
        const c = /** @type {HTMLInputElement} */ (node('input'));
        c.type = 'checkbox';
        c.name = 'manage-bots';
        c.checked = account.manageBots;
        c.addEventListener('change', () => {
            account.manageBots = c.checked;
            send({ type: 'account_update', id: account.id, manageBots: c.checked });
        });
        l.append(c, node('span', '', t('accounts.manageBots')));
        part.append(node('h4', '', t('accounts.rights')), l, node('p', 'hint explain', t('accounts.manageBotsHint', { name: account.name })));
    }
    if (picker) part.append(node('h4', '', t('machines.pickTitle')), node('p', 'hint explain', t('machines.pickHint', { name: account.name })), picker.box);
    // On these of the owner's machines: the whole of the allowed folders or only some (#132); a computer of its own is its own
    if (account.id !== 'main' && state.account?.id === 'main') {
        const on = relayMachines.filter((m) => !m.account && (!account.machines || account.machines.includes(m.name))).map((m) => m.name);
        if (on.length) part.appendChild(accountFoldersPart(account.id, on));
    }
    const actions = node('div', 'actions left');
    // An account set up runs on someone else's machine: it is no admin (the relay refuses it)
    if (!account.setupBy) {
        actions.appendChild(button(t(account.admin ? 'accounts.removeAdmin' : 'accounts.makeAdmin'), ' small', () => send({ type: 'account_update', id: account.id, admin: !account.admin })));
    }
    // Whom the person can chat with; an admin reaches everyone anyway. Missing reach: a relay from before person chats.
    // Chosen contacts ('listed') are the setup's
    if (!account.admin && account.reach && account.reach !== 'listed') {
        const customer = account.reach === 'admins';
        actions.appendChild(button(t(customer ? 'accounts.makeTeam' : 'accounts.makeCustomer'), ' small', () => send({ type: 'account_update', id: account.id, reach: customer ? 'all' : 'admins' })));
    }
    if (actions.childElementCount) part.appendChild(actions);
    return part;
}

/**
 * Removing the account from this device and deleting it, at the very bottom of the dialog.
 * @param {AccountRow} account
 */
function removePart(account) {
    const actions = node('div', 'actions left setup-remove');
    const forget = open?.forget;
    if (forget) {
        actions.appendChild(button(t('relays.remove'), ' small danger', async () => {
            if (!(await confirmDialog(t('accounts.forgetConfirm', { name: account.name })))) return;
            forget();
            closeSetup();
        }));
    }
    actions.appendChild(button(t('accounts.delete'), ' small danger', async () => {
        if (!(await confirmDialog(t('accounts.deleteConfirm', { name: account.name })))) return;
        send({ type: 'account_delete', id: account.id });
        open?.deleting?.();
        closeSetup();
    }));
    return actions;
}

/** What is missing before saving and in which bot; '' when nothing is. @param {SetupView | undefined} stored */
function check(stored) {
    for (const r of rows) {
        if (!r.name.trim() || !/^https:\/\/[^\s@]+$/.test(r.repo.trim())) return { problem: t('setup.missing'), key: r.key };
        const hasToken = stored?.bots.some((b) => b.key === r.key && b.token === true);
        if (!hasToken && !String(r.token || '').trim()) return { problem: t('setup.missingToken', { name: r.name.trim() }), key: r.key };
    }
    return { problem: '', key: '' };
}

/** "dashboard" of https://git.example.com/team/dashboard.git, for the head of a bot's card. @param {string} repo */
function repoName(repo) {
    return repo.trim().replace(/\/+$/, '').replace(/\.git$/, '').split('/').pop() || '';
}

// ---------------------------------------------------------------- The page of a setup link in a browser

/**
 * A setup link where a pairing link or an address was expected ("Add", the address field of the sign-in, the
 * scanner). It sets a computer up instead of signing a device in: the desktop app takes it over (desktop/main.js asks
 * and joins), a browser shows the link's page, a phone says where the link belongs. False when the text is none.
 * @param {string} text
 */
export function takeSetupLink(text) {
    const link = parsePairingLink(text);
    const token = link?.params.get('setup');
    if (!link || !token) return false;
    const key = link.params.get('e2e');
    const url = `${link.address}/#setup=${token}${key ? `&e2e=${key}` : ''}`;
    if (platformKind === 'desktop') location.assign(`openfolk://setup?link=${encodeURIComponent(url)}`);
    else if (isNative) void alertDialog(t('setupLanding.desktopOnly'));
    else {
        location.assign(url);
        // The same page with another '#' does not load anew, and the page reads the link when it starts
        if (link.address === location.origin) location.reload();
    }
    return true;
}

/**
 * A setup link opened in a browser: OpenFolk sets itself up in the desktop app, so this page only hands the link over
 * (openfolk://setup) or says where the app is. True when it is shown; the page then does not sign in.
 */
export function showSetupLanding() {
    const token = startParams.get('setup');
    if (!token) return false;
    const key = startParams.get('e2e');
    const link = `${location.origin}/#setup=${token}${key ? `&e2e=${key}` : ''}`;
    const page = node('div', 'start');
    const card = node('div', 'start-card');
    const icon = /** @type {HTMLImageElement} */ (node('img'));
    icon.src = 'icons/icon.svg';
    icon.alt = '';
    icon.width = icon.height = 84;
    const openApp = /** @type {HTMLAnchorElement} */ (node('a', 'primary', t('setupLanding.open')));
    openApp.href = `openfolk://setup?link=${encodeURIComponent(link)}`;
    const download = /** @type {HTMLAnchorElement} */ (node('a', 'btn', t('setupLanding.download')));
    download.href = 'https://openfolk.app';
    download.target = '_blank';
    download.rel = 'noopener';
    const copy = button(t('pair.copy'), '', () => {
        if (navigator.clipboard) navigator.clipboard.writeText(link).then(() => { copy.textContent = t('pair.copied'); }, () => undefined);
    });
    const actions = node('div', 'actions');
    actions.append(openApp, download, copy);
    card.append(icon, node('h1', '', t('setupLanding.title')), node('p', 'start-intro', t('setupLanding.text')), actions,
        node('p', 'hint', t('setupLanding.paste')));
    page.appendChild(card);
    document.body.appendChild(page);
    return true;
}
