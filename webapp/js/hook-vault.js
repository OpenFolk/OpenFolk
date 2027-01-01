/* OpenFolk web app: "Put into the vault" beside a routine's webhook. The backend copies the address and the key itself
   (hookToVault in local/src/agent.ts); this page only says into which entry and which bots may use it, and shows how it went. */
import { t } from './i18n.js';
import { node, state } from './core.js';
import { send } from './e2e.js';
import { focusFirst } from './platform.js';
import { hiddenTicks } from './presentation.js';

const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
/** How long a backend may take; one from before this frame never answers. */
const ANSWER_MS = 15_000;

/** The request on its way. @type {{ id: string, bots: string, timer: ReturnType<typeof setTimeout> } | null} */
let asked = null;
/** What "Save" sends; null while there is nothing to save. @type {(() => Record<string, unknown> | string) | null} */
let collect = null;

/** The field of an entry meant for the address or the key: by its variable, else by its label. */
function fieldFor(e, name, label) {
    const fields = e.fields || [];
    return fields.find((f) => !f.otp && name.test(f.name)) || fields.find((f) => !f.otp && label.test(f.label || ''));
}

/**
 * The entries the webhook fits into: both fields there and about a webhook or prepared without a value. The best first: one
 * the routine's bot prepared, still empty.
 */
function fitting(r) {
    return (state.vault || []).filter((e) => !e.gate).map((e) => {
        const url = fieldFor(e, /(^|_)(URL|ADDRESS|ADRESSE)$/, /adresse|address|url/i);
        const key = r.hook.payload ? fieldFor(e, /(^|_)(KEY|SECRET)$/, /schlüssel|key|secret/i) : undefined;
        const about = /hook/i.test([e.title, e.name, url?.name, key?.name].join(' '));
        const empty = Boolean(url?.missing && (!r.hook.payload || key?.missing));
        const mine = e.by === r.botId;
        return { e, url, key, fits: Boolean(url && (!r.hook.payload || (key && key !== url)) && (about || empty)), good: about && empty && mine, score: (empty ? 4 : 0) + (mine ? 2 : 0) + (about ? 1 : 0) };
    }).filter((x) => x.fits).sort((a, b) => b.score - a.score);
}

const variable = (text) => {
    const name = text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 50).replace(/_+$/, '');
    return /^[A-Z]/.test(name) ? name : `HOOK${name ? '_' + name : ''}`;
};

/** @param {any} r the routine, with its hook */
export function openHookVault(r) {
    const body = $('hook-vault-body');
    const payload = Boolean(r.hook.payload);
    const choices = fitting(r);
    const entry = document.createElement('select');
    entry.id = 'hook-vault-entry';
    for (const [value, text] of [...choices.map((x) => [x.e.id, x.e.title || x.e.name]), ['', t('routine.hookVaultNew')]]) {
        const o = document.createElement('option');
        o.value = value;
        o.textContent = text;
        entry.append(o);
    }
    entry.value = choices[0]?.good ? choices[0].e.id : '';
    const title = document.createElement('input');
    title.id = 'hook-vault-name';
    title.maxLength = 80;
    title.value = r.name;
    const field = (key, input) => {
        const l = node('label', '');
        l.append(node('span', '', t(key)), input);
        return l;
    };
    const titleField = field('vault.entryTitle', title);
    const names = node('p', 'hint hook-vault-names');
    const warn = node('p', 'hint warn', t('routine.hookVaultReplace'));
    const who = document.createElement('select');
    who.id = 'hook-vault-who';
    for (const [value, key] of [['some', 'vault.botsSome'], ['all', 'vault.botsAll']]) {
        const o = document.createElement('option');
        o.value = value;
        o.textContent = t(key);
        who.append(o);
    }
    const list = node('fieldset', 'choice');
    list.id = 'hook-vault-bots';

    const chosen = () => choices.find((x) => x.e.id === entry.value);
    const target = () => {
        const x = chosen();
        const base = `${variable(title.value)}${/HOOK/.test(variable(title.value)) ? '' : '_WEBHOOK'}`;
        return { url: x ? x.url.name : `${base}_URL`, key: !payload ? '' : x ? x.key.name : `${base}_KEY` };
    };
    const redraw = () => {
        const x = chosen();
        titleField.hidden = Boolean(x);
        warn.hidden = !x || Boolean(x.url.missing && (!payload || x.key.missing));
        const n = target();
        names.textContent = [`${t('routine.hookVaultAddress')} → ${n.url}`, ...(n.key ? [`${t('routine.hookVaultKey')} → ${n.key}`] : [])].join('\n');
    };
    // the routine's bot and those of the entry ticked and on top, so nobody has to look for them
    const drawBots = () => {
        const bots = chosen() ? chosen().e.bots : [r.botId];
        who.value = bots ? 'some' : 'all';
        const on = new Set([r.botId, ...(bots || [])]);
        list.replaceChildren(node('legend', '', t('vault.botsPick')));
        for (const b of [...state.bots].sort((a, c) => Number(on.has(c.id)) - Number(on.has(a.id)) || a.name.localeCompare(c.name))) {
            const l = node('label', 'check');
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.value = b.id;
            cb.checked = on.has(b.id);
            l.append(cb, document.createTextNode(` ${b.name}${b.area || b.role ? ' – ' + (b.area || b.role) : ''}`));
            list.append(l);
        }
        list.append(...hiddenTicks([...on]));
        list.hidden = who.value !== 'some';
    };
    entry.addEventListener('change', () => { redraw(); drawBots(); });
    title.addEventListener('input', redraw);
    who.addEventListener('change', () => { list.hidden = who.value !== 'some'; });
    redraw();
    drawBots();
    body.replaceChildren(node('p', '', t(payload ? 'routine.hookVaultIntro' : 'routine.hookVaultIntroUrl', { name: r.name })),
        field('routine.hookVaultEntry', entry), titleField, names, warn, field('vault.bots', who), list);

    collect = () => {
        const bots = who.value === 'all' ? null : [...list.querySelectorAll('input:checked')].map((cb) => /** @type {HTMLInputElement} */ (cb).value);
        if (!entry.value && !title.value.trim()) return t('vault.titleMissing');
        if (bots && !bots.length) return t('routine.hookVaultNoBot');
        const n = target();
        return { routineId: r.id, entryId: entry.value, ...(entry.value ? {} : { title: title.value.trim() }), urlName: n.url, ...(n.key ? { keyName: n.key } : {}), bots, ...(warn.hidden ? {} : { replace: true }) };
    };
    settle('');
    $('hook-vault-save').hidden = false;
    $('hook-vault').hidden = false;
    focusFirst(entry);
}

/** Ends the wait; `message`: what went wrong, '' = nothing. */
function settle(message) {
    if (asked) clearTimeout(asked.timer);
    asked = null;
    const save = /** @type {HTMLButtonElement} */ ($('hook-vault-save'));
    save.disabled = false;
    save.textContent = t('routine.hookVaultSave');
    $('hook-vault-error').textContent = message;
    $('hook-vault-error').hidden = !message;
}

export function saveHookVault() {
    if (asked || !collect) return;
    const what = collect();
    if (typeof what === 'string') { settle(what); return; }
    settle('');
    const id = Math.random().toString(36).slice(2, 12);
    const names = /** @type {string[] | null} */ (what.bots);
    asked = {
        id, bots: names ? names.map((b) => state.bots.find((x) => x.id === b)?.name || b).join(', ') : t('vault.allBots'),
        timer: setTimeout(() => settle(t('routine.hookVaultNoAnswer')), ANSWER_MS),
    };
    const save = /** @type {HTMLButtonElement} */ ($('hook-vault-save'));
    save.disabled = true;
    save.textContent = t('routine.hookVaultSaving');
    send({ type: 'routine_hook_vault', id, ...what });
}

/** The backend's answer: the page says it is saved and for whom, and stays until the user closes it. */
export function hookVaultDone(f) {
    if (!asked || f.id !== asked.id) return;
    const { bots } = asked;
    settle(f.ok ? '' : f.message || '');
    if (!f.ok) return;
    collect = null;
    $('hook-vault-save').hidden = true;
    const done = node('p', 'hook-vault-done', `✓ ${t('routine.hookVaultDone', { entry: f.entry })}`);
    done.setAttribute('role', 'status');
    $('hook-vault-body').replaceChildren(done, node('p', '', t('routine.hookVaultFor', { bots })));
}
