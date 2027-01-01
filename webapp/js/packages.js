// "Install from a package" (local/src/package-*.ts): a page with the repository address, then the preview of what the
// package brings and may do, then the installation. The package's texts are shown as plain text (textContent), never
// as HTML or Markdown: they come from elsewhere. Secrets are typed into password fields and go to the installing
// machine only, which puts them into its vault; the fields are emptied as soon as the frame is sent.
import { closest, node, sortMachines, state, toast } from './core.js';
import { focusFirst } from './platform.js';
import { t } from './i18n.js';
import { responsibleMachine, send } from './e2e.js';
import { alertDialog, confirmDialog } from './dialogs.js';
import { showCatalogSkills } from './skill-offers.js';
import { openChat } from './chat.js';

const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const input = (id) => /** @type {HTMLInputElement} */ (document.getElementById(id));

const RANK = { never: 0, risky: 1, write: 2, read: 3 };
export const ENGINE_NAMES = { claude: 'Claude', codex: 'Codex', cursor: 'Cursor', copilot: 'Copilot', antigravity: 'Antigravity', opencode: 'OpenCode', hermes: 'Hermes', qwen: 'Qwen Code', goose: 'Goose', langdock: 'Langdock', get endpoint() { return t('ai.endpointName'); } };

/** The preview shown, and the machine that fetched it. */
let shown = null;
let machine = '';
/** The address asked for last: the answer of an older request is not shown. */
let asked = '';
/** Consent to the measurement per machine (package_telemetry_state). */
const consent = new Map();

function awakeMachines() {
    return sortMachines(state.online);
}

export function openPackagePage() {
    shown = null;
    const page = $('package');
    const select = /** @type {HTMLSelectElement} */ ($('package-machine'));
    select.replaceChildren(...awakeMachines().map((m) => {
        const o = document.createElement('option');
        o.value = m;
        o.textContent = m.toUpperCase();
        return o;
    }));
    $('package-machine-field').hidden = select.options.length < 2;
    $('package-source').hidden = false;
    $('package-preview').hidden = true;
    $('package-error').hidden = true;
    $('package-errors').replaceChildren();
    input('package-token').value = '';
    page.hidden = false;
    // the checked agents of the catalog, from the machine that would install (catalog_listed)
    $('package-catalog').hidden = $('package-skills').hidden = $('package-or').hidden = true;
    const from = select.value || awakeMachines()[0] || '';
    if (from) send({ type: 'catalog' }, from);
    focusFirst(input('package-url'));
}

/** The catalog's agents above the address field; nothing when the machine has none or it cannot be had. */
export function receiveCatalog(f) {
    const list = $('package-catalog-list');
    const entries = f.ok ? f.entries || [] : [];
    $('package-catalog').hidden = $('package').hidden || !entries.length;
    // the skills ship with the machine's OpenFolk: there without the catalog's file too
    showCatalogSkills(f.machine || awakeMachines()[0] || '', f.skills);
    $('package-or').hidden = $('package-catalog').hidden && $('package-skills').hidden;
    list.replaceChildren(...entries.map((e) => {
        const k = node('button', 'pkg-entry');
        k.type = 'button';
        k.dataset.catalog = e.id;
        const avatar = node('div', 'avatar', (e.name[0] || '?').toUpperCase());
        const text = node('div', 'pkg-entry-text');
        text.append(node('strong', '', e.name + (e.area ? ` · ${e.area}` : '')), node('span', '', e.role), node('span', 'hint', e.summary));
        k.append(avatar, text);
        k.addEventListener('click', () => {
            machine = /** @type {HTMLSelectElement} */ ($('package-machine')).value || awakeMachines()[0] || '';
            if (!machine) return error(t('package.noMachine'));
            error('');
            setBusy(true);
            asked = e.url;
            send({ type: 'package_preview', url: e.url, catalogId: e.id }, machine);
        });
        return k;
    }));
}

/** The preview of a copy from the workshop (workshop.js) or an agent of the marketplace (market-live.js): the same page, without the address before it. */
export function showStagedPreview(preview, from) {
    machine = from;
    shown = preview;
    error('');
    renderPreview(preview);
    $('package').hidden = false;
}

const fromWorkshop = (p) => p.url.startsWith('workshop:');
const fromMarket = (p) => p.url.startsWith('market:');

function closePackagePage(cancel = true) {
    if (cancel && shown) send({ type: 'package_cancel', stagingId: shown.stagingId }, machine);
    shown = null;
    input('package-token').value = '';
    for (const f of document.querySelectorAll('#package-secrets input')) /** @type {HTMLInputElement} */ (f).value = '';
    $('package').hidden = true;
}

function error(message, list = []) {
    $('package-error').textContent = message;
    $('package-error').hidden = !message;
    $('package-errors').replaceChildren(...list.map((e) => node('li', '', e)));
    setBusy(false);
}

function setBusy(on) {
    for (const id of ['package-fetch', 'package-install']) /** @type {HTMLButtonElement} */ ($(id)).disabled = on;
}

function fetchPreview() {
    const url = input('package-url').value.trim();
    machine = /** @type {HTMLSelectElement} */ ($('package-machine')).value || awakeMachines()[0] || '';
    if (!/^https:\/\/[^\s@]+$/.test(url)) return error(t('package.urlInvalid'));
    if (!machine) return error(t('package.noMachine'));
    error('');
    setBusy(true);
    const token = input('package-token').value;
    const ref = input('package-ref').value.trim();
    asked = url;
    send({ type: 'package_preview', url, ...(ref ? { ref } : {}), ...(token ? { token, user: input('package-user').value.trim() } : {}) }, machine);
    input('package-token').value = '';
}

export function receivePackagePreviewed(f) {
    if ($('package').hidden || $('package-source').hidden || f.url !== asked) return;
    if (!f.ok) {
        if (f.credentials) $('package-private').setAttribute('open', '');
        return error(f.credentials ? t('package.needsToken') : f.message || t('editor.noAnswer'), f.errors || []);
    }
    setBusy(false);
    shown = f.preview;
    renderPreview(shown);
}

/** One section of the preview: a heading and its rows, left out when there is nothing to show. */
function section(title, rows) {
    if (!rows.length) return [];
    const s = node('section', 'pkg-section');
    s.append(node('h3', '', title), ...rows);
    return [s];
}

function textBlock(text) {
    const p = node('p', 'pkg-text');
    p.textContent = text;
    return p;
}

function hostOf(url) {
    try {
        return new URL(url).host;
    } catch {
        return url;
    }
}

function link(label, url) {
    if (!url) return node('span', '', label);
    const a = /** @type {HTMLAnchorElement} */ (node('a', '', label));
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a;
}

function renderPreview(p) {
    $('package-source').hidden = true;
    $('package-preview').hidden = false;
    const head = $('package-head');
    const avatar = node('div', 'avatar large');
    if (p.avatar && /^data:image\/(png|jpeg|webp);base64,/.test(p.avatar)) {
        const img = document.createElement('img');
        img.src = p.avatar;
        img.alt = '';
        avatar.appendChild(img);
    } else avatar.textContent = (p.name[0] || '?').toUpperCase();
    const who = node('div', 'pkg-who');
    const by = node('p', 'hint');
    by.append(t('package.by') + ' ', link(p.publisher.name, p.publisher.url));
    if (p.author && p.author.name !== p.publisher.name) by.append(' · ' + t('package.builtBy') + ' ', link(p.author.name, p.author.url));
    who.append(node('strong', '', p.name), node('span', '', [p.area, p.role].filter(Boolean).join(' – ')), by,
        node('p', 'hint', `${p.id} · ${p.ref || t('package.unreleased', { commit: p.commit.slice(0, 7) })} · ${t('package.license', { license: p.license })}`));
    if (p.homepage) who.appendChild(link(t('package.homepage'), p.homepage));
    head.replaceChildren(avatar, who);
    // checked at this commit for the catalog, or a free address nobody checked
    const badge = $('package-curated');
    badge.hidden = false;
    badge.classList.toggle('curated', !!p.curated || fromMarket(p));
    badge.textContent = p.curated ? t('catalog.curated', { host: hostOf(p.curated.catalog) }) : fromMarket(p) ? t('market.source') : fromWorkshop(p) ? t('workshop.source') : t('catalog.notCurated');
    $('package-foreign').hidden = !p.foreign || fromWorkshop(p) || fromMarket(p);

    const perm = p.permissions || {};
    const body = [
        ...section(t('package.tone'), p.tone ? [textBlock(p.tone)] : [node('p', 'hint', t('package.none'))]),
        ...section(t('package.setup'), p.setup ? [textBlock(p.setup)] : []),
        ...section(t('package.permissions'), [
            node('p', '', perm.shell ? t('package.shell') : t('package.noShell')),
            ...(perm.network?.length ? [node('p', '', t('package.network', { hosts: perm.network.join(', ') }))] : []),
            ...(perm.writesOutsideFolder ? [node('p', '', t('package.outside'))] : []),
            node('p', 'hint', t('package.notEnforced')),
        ]),
        ...section(t('package.disabled'), [...p.activeConfig, ...p.installScripts].map((x) => node('p', 'mono', x))),
        ...section(t('package.knowledge'), p.knowledge.map((k) => {
            const d = node('details', '');
            d.append(node('summary', '', `${k.name}: ${k.description}`), textBlock(k.text));
            return d;
        })),
        ...section(t('package.routines'), p.routines.map((r) => {
            const d = node('details', '');
            d.append(node('summary', '', `${r.name} (${r.cron}) · ${t('package.paused')}`), textBlock(r.prompt));
            return d;
        })),
        ...section(t('package.skills'), p.skills.map((s) => {
            const d = node('details', '');
            d.append(node('summary', '', `${s.name}${s.description ? `: ${s.description}` : ''}${s.declared ? '' : ` · ${t('package.undeclared')}`}`), node('p', 'mono', s.files.join(', ')));
            return d;
        })),
        ...section(t('package.mcp'), p.mcp.length ? [node('p', 'hint explain', t('package.mcpClaude')), ...p.mcp.map((m) => {
            const l = node('label', 'check');
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.value = m.name;
            cb.dataset.mcp = '';
            l.append(cb, node('span', '', `${m.name}: `), node('code', '', m.summary));
            return l;
        })] : []),
    ];
    $('package-body').replaceChildren(...body);
    renderSecrets(p);

    const approval = /** @type {HTMLSelectElement} */ ($('package-approval'));
    approval.replaceChildren(...['risky', 'write', 'read'].filter((a) => RANK[a] >= RANK[p.approval]).map((a) => {
        const o = document.createElement('option');
        o.value = a;
        o.textContent = t(`approval.policy.${a}`);
        return o;
    }));
    approval.value = p.approvalDefault;
    const engine = /** @type {HTMLSelectElement} */ ($('package-engine'));
    engine.replaceChildren(...p.engines.supported.map((e) => {
        const o = document.createElement('option');
        o.value = e === 'claude' ? (p.engines.recommended === 'claude' && p.engines.model) || 'default' : e;
        o.textContent = ENGINE_NAMES[e] || e;
        if (e === p.engines.recommended) o.selected = true;
        return o;
    }));
    $('package-engine-field').hidden = p.engines.supported.length < 2;
    input('package-folder').value = p.folder || '';
    input('package-measure').checked = Boolean(consent.get(machine));
    setBusy(false);
}

function renderSecrets(p) {
    const rows = p.secrets.map((s) => {
        const row = node('div', 'pkg-secret');
        const l = node('label', '');
        const title = [s.title, s.label].filter(Boolean).join(': ') || s.name;
        l.appendChild(node('span', '', `${title}${s.required ? '' : ` (${t('package.optional')})`}`));
        const f = document.createElement('input');
        f.type = s.secret ? 'password' : 'text';
        f.autocomplete = 'off';
        f.spellcheck = false;
        f.dataset.secret = s.name;
        f.placeholder = s.name;
        l.appendChild(f);
        row.appendChild(l);
        if (s.help || s.url) {
            const h = node('p', 'hint', s.help || '');
            if (s.url) h.append(' ', link(t('package.where'), s.url));
            row.appendChild(h);
        }
        if (s.exists) {
            const share = node('label', 'check');
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.dataset.share = s.name;
            cb.addEventListener('change', () => { f.disabled = cb.checked; if (cb.checked) f.value = ''; });
            share.append(cb, node('span', '', t('package.share', { name: s.name })));
            row.appendChild(share);
        }
        return row;
    });
    $('package-secrets-field').hidden = !rows.length;
    $('package-secrets').replaceChildren(...rows);
}

function install() {
    if (!shown) return;
    const secrets = {};
    for (const f of /** @type {NodeListOf<HTMLInputElement>} */ (document.querySelectorAll('#package-secrets input[data-secret]'))) if (f.value && !f.disabled) secrets[f.dataset.secret] = f.value;
    const share = [...document.querySelectorAll('#package-secrets input[data-share]:checked')].map((x) => /** @type {HTMLElement} */ (x).dataset.share);
    const mcp = [...document.querySelectorAll('#package-body input[data-mcp]:checked')].map((x) => /** @type {HTMLInputElement} */ (x).value);
    const folder = input('package-folder').value.trim();
    const measure = input('package-measure').checked;
    if (measure !== Boolean(consent.get(machine))) send({ type: 'package_telemetry', consent: measure }, machine);
    send({
        type: 'package_install',
        install: {
            stagingId: shown.stagingId, approval: /** @type {HTMLSelectElement} */ ($('package-approval')).value, model: /** @type {HTMLSelectElement} */ ($('package-engine')).value,
            ...(folder ? { folder } : {}), ...(Object.keys(secrets).length ? { secrets } : {}), ...(share.length ? { share } : {}), ...(mcp.length ? { mcp } : {}),
        },
    }, machine);
    for (const f of document.querySelectorAll('#package-secrets input[data-secret]')) /** @type {HTMLInputElement} */ (f).value = '';
    setBusy(true);
}

export function receivePackageInstalled(f) {
    if (!shown || f.stagingId !== shown.stagingId) return;
    if (!f.ok) return error(f.message || t('editor.noAnswer'));
    closePackagePage(false);
    toast(f.todo?.length ? t('package.installedTodo', { names: f.todo.join(', ') }) : t('package.installed'), 5000);
    if (f.botId) openChat(f.botId);
}

export function receivePackageTelemetry(f) {
    if (f.machine) consent.set(f.machine, f.consent);
}

// ---------------------------------------------------------------- Export and update from the bot's page

/** Bots waiting for the dry run of an export or an update, by id. */
const asking = new Set();

/** "Write as package": the machine lists what it would write first; the user confirms, then it writes. */
export function exportPackage(b) {
    const m = responsibleMachine(b);
    if (!m) return;
    asking.add(`export:${b.id}`);
    send({ type: 'package_export', botId: b.id, dryRun: true }, m);
}

export async function receivePackageExported(f) {
    const b = state.bots.find((x) => x.id === f.botId);
    if (!f.dryRun) {
        if (f.ok) toast(t('package.exported', { name: b?.name || f.botId }), 5000);
        else void alertDialog(f.message || t('editor.noAnswer'));
        return;
    }
    if (!asking.delete(`export:${f.botId}`) || !b) return;
    if (f.findings?.length) return void alertDialog(`${t('package.findings')}\n\n${f.findings.join('\n')}`);
    if (!f.ok) return void alertDialog(f.message || t('editor.noAnswer'));
    const personal = (f.facts || []).filter((x) => x.personal).map((x) => x.name);
    const lines = [
        t('package.exportFiles', { files: (f.files || []).join(', ') }),
        t('package.exportSecrets', { names: (f.secrets || []).join(', ') || t('package.none') }),
        ...(personal.length ? [t('package.exportPersonal', { names: personal.join(', ') })] : []),
        t('package.exportAfter'),
    ];
    if (!(await confirmDialog(lines.join('\n\n'), { ok: t('package.exportButton') }))) return;
    const m = responsibleMachine(b);
    if (m) send({ type: 'package_export', botId: b.id }, m);
}

/** The package entry of a package bot: the machine fetches the tags and names what a newer version changes. */
export function checkPackageUpdate(b) {
    const m = responsibleMachine(b);
    if (!m) return;
    asking.add(`update:${b.id}`);
    send({ type: 'package_update', botId: b.id, dryRun: true }, m);
}

export async function receivePackageUpdated(f) {
    const b = state.bots.find((x) => x.id === f.botId);
    if (!f.dryRun) {
        if (f.ok) toast(t('package.updated', { name: b?.name || f.botId, version: f.to }), 5000);
        else void alertDialog(f.message || f.blocked || t('editor.noAnswer'));
        return;
    }
    if (!asking.delete(`update:${f.botId}`) || !b) return;
    if (!f.ok && !f.blocked) return void alertDialog(f.message || t('editor.noAnswer'));
    if (!f.to) return toast(t('package.current', { version: f.from || '–' }), 4000);
    const changes = (f.changes || []).map((c) => `• ${c}`).join('\n') || t('package.noChanges');
    if (f.blocked) return void alertDialog(`${t('package.updateHead', { from: f.from || '–', to: f.to })}\n\n${changes}\n\n${t('package.blocked', { why: f.blocked })}`);
    if (!(await confirmDialog(`${t('package.updateHead', { from: f.from || '–', to: f.to })}\n\n${changes}`, { ok: t('package.updateButton') }))) return;
    const m = responsibleMachine(b);
    if (m) send({ type: 'package_update', botId: b.id }, m);
}

export function setupPackagePage() {
    $('package-fetch').addEventListener('click', fetchPreview);
    $('package-install').addEventListener('click', install);
    $('package-back').addEventListener('click', () => {
        if (shown && (fromWorkshop(shown) || fromMarket(shown))) return closePackagePage();
        if (shown) send({ type: 'package_cancel', stagingId: shown.stagingId }, machine);
        shown = null;
        $('package-preview').hidden = true;
        $('package-source').hidden = false;
    });
    $('package').addEventListener('click', (ev) => {
        if (closest(ev, '[data-close]')) closePackagePage();
    });
    $('package').querySelector('[data-page-back]')?.addEventListener('click', () => {
        if (shown) send({ type: 'package_cancel', stagingId: shown.stagingId }, machine);
        shown = null;
    });
}
