/* OpenFolk web app: tokens and cost per bot this month (local/src/usage.ts). Every machine counts its own turns; the
   settings ask every machine awake and add their answers. Admins only, like the vault. */
import { el, node, state } from './core.js';
import { t, tn } from './i18n.js';
import { send } from './e2e.js';
import { botHintBlock } from './model-hint.js';

/** machine -> its usage of the month asked for */
const perMachine = new Map();
let month = '';

const k = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n || 0));

/** "12.3k in / 1.2k out" @param {{ inputTokens?: number, outputTokens?: number, cacheReadTokens?: number }} u */
export function tokensText(u) {
    return t('usage.tokens', { in: k((u.inputTokens || 0) + (u.cacheReadTokens || 0)), out: k(u.outputTokens || 0) });
}

/** Jobs, tokens and cost of one bot, as far as known. */
export function usageText(u) {
    const parts = [tn('usage.turns', u.turns || 0)];
    if (u.inputTokens || u.outputTokens) parts.push(tokensText(u));
    if (u.costUsd) parts.push(`US$ ${u.costUsd.toFixed(2)}`);
    return parts.join(' · ');
}

/** Asks every machine awake for this month. */
export function loadUsage() {
    const admin = !state.account || state.account.admin;
    el.usageBlock.hidden = !admin;
    if (!admin) return;
    perMachine.clear();
    month = new Date().toISOString().slice(0, 7);
    for (const m of state.online) send({ type: 'usage_summary', month }, m);
    renderUsage();
}

export function receiveUsage(machine, m, usage) {
    if (m !== month || !usage) return;
    perMachine.set(machine || '?', usage);
    renderUsage();
}

function renderUsage() {
    const sum = {};
    for (const u of perMachine.values()) {
        for (const [botId, b] of Object.entries(u.bots || {})) {
            const s = (sum[botId] = sum[botId] || { turns: 0 });
            for (const key of ['inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens', 'costUsd', 'turns']) if (b[key]) s[key] = (s[key] || 0) + b[key];
            for (const [model, x] of Object.entries(b.models || {})) {
                const m = ((s.models ||= {})[model] ||= { turns: 0, light: 0 });
                m.turns += x.turns || 0;
                m.light += x.light || 0;
            }
        }
    }
    el.usageList.replaceChildren();
    const rows = Object.entries(sum).sort((a, b) => (b[1].costUsd || 0) - (a[1].costUsd || 0) || (b[1].outputTokens || 0) - (a[1].outputTokens || 0));
    if (!rows.length) el.usageList.appendChild(node('li', 'empty-small', t('usage.none')));
    for (const [botId, u] of rows) {
        const li = node('li');
        li.dataset.bot = botId;
        const text = node('div', 'd-text');
        const b = state.bots.find((x) => x.id === botId);
        text.append(node('strong', '', (b || {}).name || botId), node('span', '', usageText(u)));
        const hint = b ? botHintBlock(b, u) : null;
        if (hint) text.append(hint);
        li.appendChild(text);
        el.usageList.appendChild(li);
    }
}
