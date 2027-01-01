/* OpenFolk web app: voice assistants outside OpenFolk (Claude, ChatGPT) that talk to the lead of all bots
   (local/src/remote-mcp.ts; wish of the user, 2026-12-29). Setup › App › "OpenFolk as an MCP server": the connector's switch and
   address, who is connected. And the question whether an assistant may in: its sign-in leads the browser here with
   ?assistant=<id>&machine=<machine>. */
import { locale, t } from './i18n.js';
import { el, node, state, toast } from './core.js';
import { responsibleMachine, send } from './e2e.js';
import { confirmDialog } from './dialogs.js';
import { copyRow } from './editors.js';
import { rowTrash } from './menus.js';

/** The backend's last report. @type {{ url?: string, reach: 'ok' | 'local' | 'old', list: { id: string, name: string, host: string, createdAt: string, lastUsed?: string, approvals?: boolean }[] } | null} */
let view = null;

const lead = () => state.bots.find((b) => b.id === state.settings?.lead);
/** The lead's machine answers the assistants, so it knows best; any other one keeps the same list. */
const machine = () => (lead() && responsibleMachine(lead())) || state.online[0];

/** The settings opened: what is connected now, and when it was last used. */
export function askAssistants() {
    if (machine()) send({ type: 'assistants' }, machine());
}

/** connection.js: a machine reports the connector. */
export function receiveAssistants(f) {
    view = f.view;
    renderAssistants();
}

/** What the assistant's maker reads always stands there, not only in the explain mode. */
const privacy = () => node('p', 'hint', t('assistants.privacy'));

export function renderAssistants() {
    const card = el.assistantsCard;
    if (!view) {
        card.replaceChildren(node('p', 'hint', t('settings.botsAsleep')));
        return;
    }
    const v = view;
    const asleep = !state.online.length;
    const box = /** @type {HTMLInputElement} */ (node('input'));
    box.type = 'checkbox';
    box.id = 'assistants-on';
    box.checked = !!v.url;
    // off always works, on only where an assistant could reach it
    box.disabled = asleep || (!v.url && v.reach !== 'ok');
    box.addEventListener('change', async () => {
        if (!box.checked && v.list.length && !await confirmDialog(t('assistants.offAsk'), { ok: t('assistants.off') })) {
            box.checked = true;
            return;
        }
        send({ type: 'assistant_connector', on: box.checked }, machine());
    });
    const label = node('label', 'check');
    label.append(box, ' ', node('span', '', t('assistants.allow')));
    const row = node('div', 'field-row');
    const body = node('div', 'field-row-body');
    body.append(label);
    row.append(node('span', 'field-row-label', t('assistants.access')), body);
    const out = [row];
    if (v.reach !== 'ok') out.push(node('p', 'hint', t(`assistants.reach.${v.reach}`)));
    if (!v.url) {
        card.replaceChildren(...out, privacy());
        return;
    }
    if (!lead()) out.push(node('p', 'error', t('assistants.noLead')));
    out.push(copyRow(v.url, 'assistants.copy'), privacy());
    if (v.list.length) {
        const list = node('ul', 'device-list');
        list.id = 'assistants-list';
        for (const a of v.list) {
            const li = node('li');
            const text = node('div', 'd-text');
            const used = a.lastUsed ? t('assistants.lastUsed', { when: new Date(a.lastUsed).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }) }) : t('assistants.neverUsed');
            text.append(node('strong', '', a.name), node('span', '', a.name === a.host ? used : `${a.host} · ${used}`));
            // a backend from before the switch sends nothing: it cannot answer cards either
            if (a.approvals !== undefined) {
                const may = /** @type {HTMLInputElement} */ (node('input'));
                may.type = 'checkbox';
                may.checked = a.approvals;
                may.disabled = asleep;
                may.addEventListener('change', () => send({ type: 'assistant_approvals', id: a.id, on: may.checked }, machine()));
                const by = node('label', 'check');
                by.append(may, ' ', node('span', '', t('assistants.approvals')));
                text.append(by);
            }
            const off = rowTrash(t('assistants.disconnect'));
            /** @type {HTMLButtonElement} */ (off).disabled = asleep;
            off.addEventListener('click', async () => {
                if (await confirmDialog(t('assistants.disconnectAsk', { name: a.name }), { ok: t('assistants.disconnect') })) send({ type: 'assistant_remove', id: a.id }, machine());
            });
            li.append(text, off);
            list.append(li);
        }
        out.push(list);
    }
    card.replaceChildren(...out);
}

/** After the first bot list: the page was opened by an assistant's sign-in. The machine named there knows who asks. */
export function takeAssistantLink() {
    const params = new URLSearchParams(location.search);
    const id = params.get('assistant');
    if (!id) return;
    const from = params.get('machine') || '';
    params.delete('assistant');
    params.delete('machine');
    // gone from the address: a reload must not ask again
    try { history.replaceState(null, '', location.pathname + (params.size ? `?${params}` : '') + location.hash); } catch { /* ignore */ }
    if (state.online.includes(from)) send({ type: 'assistant_request', id }, from);
    else toast(t('assistants.requestGone'), 6000);
}

/** connection.js: who asks. The host is where the sign-in goes back to; the name is only what the assistant calls itself. */
export async function assistantAsks(f) {
    if (!f.asks) {
        toast(t('assistants.requestGone'), 6000);
        return;
    }
    const allow = await confirmDialog(t('assistants.ask', { name: f.asks.name, host: f.asks.host }), { ok: t('approval.allow'), cancel: t('approval.deny') });
    send({ type: 'assistant_decide', id: f.id, allow }, f.machine);
}

/** connection.js: decided; back to the assistant, which waits for it in this very tab. */
export function assistantDecided(f) {
    if (!f.url) toast(t('assistants.requestGone'), 6000);
    else if (/^https?:\/\//.test(f.url)) location.href = f.url;
}
