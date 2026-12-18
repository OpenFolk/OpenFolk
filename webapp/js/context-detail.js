/* OpenFolk web app: a chat's context by category and its MCP servers, switched off and on per chat (Claude only). */
import { t } from './i18n.js';
import { node } from './core.js';
import { bot, botIdOf, responsibleMachine, send } from './e2e.js';
import { panelDialog } from './dialogs.js';

/** The open view: which chat, and the element the machine's figures fill; null while closed. */
let shown = null;

/** The states of an MCP server the CLI reports (McpServerStatus), each with a text; another one shows as it comes. */
const STATUSES = ['connected', 'failed', 'needs-auth', 'pending', 'disabled'];

const k = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n || 0));

function ask(frame) {
    send(frame, responsibleMachine(bot(botIdOf(frame.chatId))) || undefined);
}

/**
 * What the buttons of the context menu do, below the figures (wish of the user, 2026-12-14: the buttons have one word
 * each, the explanation is here). "Compact" only where the engine has it.
 */
function help(claude) {
    const box = node('div', 'context-help');
    box.append(node('h4', '', t('context.helpTitle')));
    for (const key of [...(claude ? ['helpCompact'] : []), 'helpHandover', 'helpClear', 'helpDetails']) {
        const [name, ...rest] = t(`context.${key}`).split(': ');
        const p = node('p', '');
        p.append(node('b', '', name), document.createTextNode(`: ${rest.join(': ')}`));
        box.append(p);
    }
    box.append(node('p', 'muted', t('context.helpVisible')));
    return box;
}

/**
 * Opens the view; with Claude it asks the bot's machine for the figures (context_detail), the other engines have none.
 * @param {string} chatId @param {boolean} claude
 */
export function openContextDetail(chatId, claude = true) {
    const view = { chatId, body: /** @type {HTMLElement|null} */ (null) };
    shown = claude ? view : null;
    void panelDialog((body) => {
        const figures = node('div', 'context-figures');
        view.body = figures;
        if (claude) figures.append(node('p', 'muted', t('context.loading')));
        body.replaceChildren(node('h3', '', t('context.title')), figures, help(claude));
    }).then(() => { if (shown === view) shown = null; });
    if (claude) ask({ type: 'context_detail', chatId });
}

/** The machine's answer (also after a switch or a reconnect). */
export function receiveContextDetail(f) {
    if (!shown || shown.chatId !== f.chatId || !shown.body) return;
    const body = shown.body;
    const d = f.detail;
    body.replaceChildren();
    if (f.error) body.append(node('p', 'context-error', f.error));
    if (!d) {
        if (!f.error) body.append(node('p', 'muted', t('context.noProcess')));
        return;
    }
    body.append(node('p', '', t('context.total', { tokens: k(d.totalTokens), max: k(d.maxTokens), percent: d.maxTokens ? Math.round((d.totalTokens / d.maxTokens) * 100) : 0 })));
    const rows = node('ul', 'context-rows');
    for (const c of d.categories) {
        const li = node('li', 'context-row ' + c.kind);
        const bar = node('span', 'context-bar');
        const fill = node('span', '');
        fill.style.width = `${d.maxTokens ? Math.max(1, Math.round((c.tokens / d.maxTokens) * 100)) : 0}%`;
        bar.append(fill);
        li.append(node('span', 'context-name', c.name), node('span', 'context-tokens', k(c.tokens)), bar);
        rows.append(li);
    }
    body.append(rows);
    if (!d.mcp.length) return;
    body.append(node('h4', '', t('context.mcpTitle')), node('p', 'muted', t('context.mcpHint')));
    const list = node('ul', 'context-mcp');
    for (const s of d.mcp) {
        const li = node('li', 'context-server');
        const on = /** @type {HTMLInputElement} */ (node('input', 'switch'));
        on.type = 'checkbox';
        on.checked = !s.off && s.status !== 'disabled';
        on.title = t(on.checked ? 'context.mcpOff' : 'context.mcpOn');
        on.setAttribute('aria-label', `${s.name}: ${on.title}`);
        on.addEventListener('change', () => {
            on.disabled = true;
            ask({ type: 'mcp_toggle', chatId: f.chatId, server: s.name, on: on.checked });
        });
        const what = node('span', 'context-server-what');
        what.append(node('b', '', s.name), node('span', 'muted', [STATUSES.includes(s.status) ? t(`context.status.${s.status}`) : s.status, s.tokens ? t('context.mcpTokens', { tokens: k(s.tokens) }) : ''].filter(Boolean).join(' · ')));
        if (s.error) what.append(node('span', 'context-error', s.error));
        li.append(what);
        if (s.status === 'failed' || s.status === 'needs-auth') {
            const again = node('button', 'chip', t('context.reconnect'));
            again.type = 'button';
            again.addEventListener('click', () => {
                again.setAttribute('disabled', '');
                ask({ type: 'mcp_reconnect', chatId: f.chatId, server: s.name });
            });
            li.append(again);
        }
        li.append(on);
        list.append(li);
    }
    body.append(list);
}
