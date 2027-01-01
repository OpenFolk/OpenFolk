/* OpenFolk web app: Setup › AI › Claude › Change: the MCP servers of Claude Code on this machine (#122, wish from
   GitHub), and those of another account in its dialog: their state, a new one by name and address, signing in, signing out, removing (local/src/mcp-servers.ts).
   Signing in opens the service's page; it ends at an address on the machine. In a browser on the machine itself that is
   all, on another device the page does not load there and its address is pasted here. A server of a bot's folder
   (.mcp.json) is signed in to on the card of that connector on the bot's page (botMcpPart). */
import { confirmDialog } from './dialogs.js';
import { node, state } from './core.js';
import { send, upper } from './e2e.js';
import { t, tn } from './i18n.js';

/** @typedef {{ name: string, status: string, url?: string, error?: string, tools?: number }} Server */
/** @typedef {{ servers: Server[], busy?: boolean, error?: string, signIn?: { name: string, url: string } }} McpState */

/** place → what the machine said last. @type {Record<string, McpState>} */
const states = Object.create(null);
/** place → when it was asked last: every question starts a Claude Code there. @type {Record<string, number>} */
const asked = Object.create(null);
/** place → the open form for a new server with what was typed. @type {Record<string, { name: string, url: string } | undefined>} */
const adding = Object.create(null);
/** place → the pasted address, kept while the part is drawn anew. @type {Record<string, string>} */
const pasted = Object.create(null);
const ASK_AGAIN_MS = 60_000;

/**
 * Whose servers: "host" for the own ones, "host account" for another account's (the machine's owner only), "host bot id"
 * for those of a bot's folder. @param {string} host @param {string} [account] @param {string} [botId]
 */
const placeOf = (host, account, botId) => (botId ? `${host} bot ${botId}` : account ? `${host} ${account}` : host);
/** @param {string} place */
const awake = (place) => state.online.includes(place.split(' ')[0]);

/** @param {string} place @param {Record<string, string>} change */
function act(place, change) {
    const [host, account, botId] = place.split(' ');
    send({ type: 'mcp_servers', ...(botId ? { botId } : account ? { account } : {}), ...change }, host);
}

/** The frame from a backend. @param {string} host @param {McpState} s @param {string} [account] whose, when not the own ones @param {string} [botId] of whose folder */
export function takeMcpServers(host, s, account, botId) {
    const place = placeOf(host, account, botId);
    if (!s.signIn) delete pasted[place];
    states[place] = s;
    const form = adding[place];
    if (form && s.servers.some((x) => x.name === form.name.trim())) delete adding[place];
    render(place);
}

/** @param {string} text @param {string} cls @param {() => void} run @param {boolean} [off] */
function button(text, cls, run, off = false) {
    const k = /** @type {HTMLButtonElement} */ (node('button', cls, text));
    k.type = 'button';
    k.disabled = off;
    k.addEventListener('click', run);
    return k;
}

/** @param {string} label @param {string} value @param {string} placeholder @param {(v: string) => void} change @param {string} cls */
function field(label, value, placeholder, change, cls) {
    const input = /** @type {HTMLInputElement} */ (node('input', cls));
    input.type = 'text';
    input.value = value;
    input.placeholder = placeholder;
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('autocapitalize', 'off');
    input.addEventListener('input', () => change(input.value));
    const l = node('label', '');
    l.append(node('span', '', label), input);
    return l;
}

/** @param {string} place @param {Server} x @param {boolean} busy @param {boolean} [fixed] stands in a folder's file: not removed here */
function row(place, x, busy, fixed = false) {
    const li = node('li', 'signin-row mcp-server');
    li.dataset.server = x.name;
    const known = ['connected', 'needs-auth', 'failed', 'pending', 'disabled'].includes(x.status);
    const text = node('span', 'd-text');
    text.append(node('strong', '', x.name));
    if (x.url) text.append(node('span', 'settings-hint', x.url));
    text.append(node('span', 'settings-hint mcp-status', x.status === 'connected' ? tn('mcpServers.connected', x.tools || 0) : known ? t(`mcpServers.status.${x.status}`) : x.status));
    if (x.error) text.append(node('span', 'settings-hint error', x.error));
    li.appendChild(text);
    if (x.status === 'needs-auth') li.appendChild(button(t('mcpServers.signIn'), 'btn small mcp-sign-in', () => act(place, { action: 'sign_in', name: x.name }), busy));
    if (x.status === 'connected' && x.url) li.appendChild(button(t('mcpServers.signOut'), 'btn small mcp-sign-out', () => act(place, { action: 'sign_out', name: x.name }), busy));
    if (!fixed) li.appendChild(button(t('mcpServers.remove'), 'btn small mcp-remove', async () => {
        if (await confirmDialog(t('mcpServers.removeConfirm', { name: x.name }))) act(place, { action: 'remove', name: x.name });
    }, busy));
    return li;
}

/** A sign-in on its way: the page to open and the field for the address it ends at. @param {string} place @param {{ name: string, url: string }} s */
function signInBox(place, s) {
    const box = node('div', 'settings-form mcp-signin');
    box.appendChild(node('p', '', t('mcpServers.signInOpen', { name: s.name })));
    if (/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(s.url)) {
        const link = /** @type {HTMLAnchorElement} */ (node('a', 'btn mcp-signin-link', t('mcpServers.signInPage')));
        link.href = s.url;
        link.target = '_blank';
        link.rel = 'noreferrer';
        const first = node('div', 'actions left');
        first.appendChild(link);
        box.appendChild(first);
    }
    box.append(node('p', 'hint', t('mcpServers.signInPaste')), field(t('mcpServers.callback'), pasted[place] || '', 'http://localhost:…/callback?code=…', (v) => { pasted[place] = v; }, 'mcp-callback'));
    const actions = node('div', 'actions left');
    actions.append(button(t('common.cancel'), 'btn mcp-signin-cancel', () => act(place, { action: 'cancel' })),
        button(t('mcpServers.finish'), 'primary mcp-signin-finish', () => { if ((pasted[place] || '').trim()) act(place, { action: 'callback', callback: (pasted[place] || '').trim() }); }));
    box.appendChild(actions);
    return box;
}

/** @param {string} place @param {{ name: string, url: string }} form @param {boolean} busy */
function addForm(place, form, busy) {
    const box = node('div', 'settings-form signin-add mcp-add');
    const actions = node('div', 'actions left');
    actions.append(button(t('common.cancel'), 'btn', () => { delete adding[place]; render(place); }),
        button(t('mcpServers.add'), 'primary mcp-add-ok', () => { if (form.name.trim() && form.url.trim()) act(place, { action: 'add', name: form.name.trim(), url: form.url.trim() }); }, busy));
    box.append(field(t('mcpServers.name'), form.name, 'notion', (v) => { form.name = v; }, 'mcp-name'), field(t('mcpServers.url'), form.url, 'https://mcp.example.com/mcp', (v) => { form.url = v; }, 'mcp-url'),
        node('p', 'hint explain', t('mcpServers.addHint')), actions);
    return box;
}

/**
 * The MCP servers of one machine as a part of Claude's dialog; hidden until the machine answered (a backend from before
 * this, or an account that is no admin, never does).
 * @param {string} host
 */
export const mcpServersPart = (host) => partOf(host);

/**
 * One server of a bot's folder, for the card of that connector on the bot's page: its state, signing in and out. Hidden
 * like the others until the machine answered. @param {string} host @param {string} botId @param {string} name
 */
export const botMcpPart = (host, botId, name) => partOf(placeOf(host, undefined, botId), name);

/** Asks the machine unless it said so lately; the part shows what is known. @param {string} place @param {string} [only] this server alone */
function partOf(place, only) {
    const part = node('div', 'signin-machine mcp-servers');
    part.dataset.place = place;
    if (only) part.dataset.only = only;
    if (awake(place) && Date.now() - (asked[place] || 0) > ASK_AGAIN_MS) {
        asked[place] = Date.now();
        act(place, { action: 'list' });
    }
    fill(part, place);
    return part;
}

/** Places whose folded part in an account's dialog is open. @type {Set<string>} */
const unfolded = new Set();

/**
 * The MCP servers of another account on a machine, in that account's dialog (account-folders.js); folded, as asking
 * starts a Claude Code on the machine. @param {string} host @param {string} account
 */
export function accountMcpPart(host, account) {
    const place = placeOf(host, account);
    const box = /** @type {HTMLDetailsElement} */ (node('details', 'account-mcp'));
    box.dataset.host = host;
    box.appendChild(node('summary', '', upper(host)));
    box.open = unfolded.has(place);
    if (box.open) box.appendChild(partOf(place));
    box.addEventListener('toggle', () => {
        if (box.open) unfolded.add(place);
        else unfolded.delete(place);
        if (box.open && !box.querySelector('.mcp-servers')) box.appendChild(partOf(place));
    });
    return box;
}

/** @param {HTMLElement} part @param {string} place */
function fill(part, place) {
    const s = awake(place) ? states[place] : null;
    part.hidden = !s;
    if (!s) return;
    const busy = Boolean(s.busy);
    const only = part.dataset.only;
    if (only) {
        const x = s.servers.find((y) => y.name === only);
        const list = node('ul', 'device-list signin-list');
        if (x) list.appendChild(row(place, x, busy || Boolean(s.signIn), true));
        part.replaceChildren(...(x ? [list] : []), ...(busy ? [node('p', 'hint mcp-busy', t('mcpServers.busy'))] : []),
            ...(s.error ? [node('p', 'error mcp-error', s.error)] : []), ...(s.signIn?.name === only ? [signInBox(place, s.signIn)] : []));
        return;
    }
    const out = [];
    // in an account's dialog the heading stands above all machines
    if (!place.includes(' ')) {
        const title = node('h4', '', t('mcpServers.title'));
        title.dataset.tip = t('mcpServers.tip');
        out.push(title);
    }
    if (s.servers.length) {
        const list = node('ul', 'device-list signin-list');
        for (const x of s.servers) list.appendChild(row(place, x, busy || Boolean(s.signIn)));
        out.push(list);
    } else if (!busy) out.push(node('p', 'hint mcp-none', t('mcpServers.none')));
    if (busy) out.push(node('p', 'hint mcp-busy', t('mcpServers.busy')));
    if (s.error) out.push(node('p', 'error mcp-error', s.error));
    const form = adding[place];
    if (s.signIn) out.push(signInBox(place, s.signIn));
    else if (form) out.push(addForm(place, form, busy));
    else {
        const actions = node('div', 'actions left');
        actions.appendChild(button(t('mcpServers.addOpen'), 'btn mcp-add-open', () => { adding[place] = { name: '', url: '' }; render(place); /** @type {HTMLElement | null} */ (document.querySelector(`.mcp-servers[data-place="${CSS.escape(place)}"] .mcp-name`))?.focus(); }, busy));
        out.push(actions);
    }
    part.replaceChildren(...out);
}

/** The part shown is drawn anew, a field in use keeps the cursor. @param {string} place */
function render(place) {
    for (const part of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('.mcp-servers[data-place]'))) {
        if (part.dataset.place !== place) continue;
        const focus = part.contains(document.activeElement) && document.activeElement instanceof HTMLInputElement ? document.activeElement : null;
        const at = focus ? focus.selectionStart : null;
        fill(part, place);
        const again = focus && /** @type {HTMLInputElement | null} */ (part.querySelector(`input.${focus.className}`));
        if (again) { again.focus(); again.setSelectionRange(at, at); }
    }
}
