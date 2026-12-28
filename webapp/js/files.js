/* OpenFolk web app: the folder tree of a bot and the file page. The tree (#files) is an overlay like the bot's page
   (#info) and the points "for you to do" (#todos): a page on the phone, a side panel over the chat on a tablet, a column
   of its own on wide screens (.app.files-docked); no two of the three are open at once. A file opens as a tab of its
   bot's chats and stands in the pane under the tabs instead of the messages (#file-page, see "Files as tabs"): the text in a field that saves by itself (autosave.js), Markdown rendered first, images
   shown, the rest offered as a download. Paths are relative to the bot's folder with '/', '' is the root; the backend
   confines them (local/src/file-tree.ts). */
import { t, tn } from './i18n.js';
import { FILE_TABS_KEY, el, md, node, state, storage, toast } from './core.js';
import { canShareFiles, canShowPdf, shareFileData } from './platform.js';
import { codeBlocks } from './code-blocks.js';
import { jsonView } from './json-view.js';
import { activePane, canSplit, layoutPanes, panes, setActivePane } from './panes.js';
import { botIdOf, fileSize, responsibleMachine, send, botAt, botPlace } from './e2e.js';
import { fileUrl, isHtml, showHtmlOf } from './media.js';
import { readFile } from './voice.js';
import { showEvent } from './queue.js';
import { askText, menuButton } from './menus.js';
import { assignTab, endSplit, openChat, openEmptySide, paneBot, renderConversationTabs } from './chat.js';
import { rowMenu, showRowMenu } from './list.js';
import { alertDialog, confirmDialog, dangerDialog } from './dialogs.js';
import { autosave } from './autosave.js';
import { closeSideExcept, noteSide, setPanelFoot } from './side.js';
import { foldPanelFind } from './side-search.js';
import { openSettingsAt } from './settings.js';
import { mayManageVault, openVaultSide } from './vault.js';
import { openHtmlInBrowser, opensInBrowser } from './browser-view.js';

const UPLOAD_MAX = 20 * 1024 * 1024;
const UPLOADS_MAX = 20;
const LONG_PRESS_MS = 500;

const ICON = {
    chevron: '<path d="M9 6l6 6-6 6"/>',
    folder: '<path d="M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
    file: '<path d="M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5"/>',
    more: '<circle cx="6" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="18" cy="12" r="1.5"/>',
};
const svg = (icon, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[icon]}</svg>`;

/**
 * The tree: whose folder, from which chat, what is unfolded and what the backend sent for each path. The lists stay
 * when the tree closes, so it opens where it was; another bot starts afresh.
 * @type {{ botId: string | null, chatId: string | null, folder: string, machine: string | undefined, expanded: Set<string>,
 *   lists: Map<string, { entries: Array<{ name: string, kind: 'dir' | 'file', size?: number, mtime?: number, secret?: boolean }>, truncated: number }>,
 *   pending: Set<string>, selected: string, error: string }}
 */
const tree = { botId: null, chatId: null, folder: '', machine: undefined, expanded: new Set(), lists: new Map(), pending: new Set(), selected: '', error: '' };

/**
 * The file on the page, or null: what the backend sent plus the editor's state. `text` is the text as saved (read or
 * written last), `saving` the text on its way to the machine, `mode` whether Markdown is rendered or edited.
 * @type {null | { path: string, mime?: string, size?: number, mtime?: number, kind?: 'text' | 'binary', text: string,
 *   truncated: boolean, mode: 'view' | 'edit', loading: boolean, saving: string | null, force: boolean }}
 */
let file = null;
/** The autosave of the text field (setupFilesPage). */
let saver = null;
/** The folder the next chosen uploads go to (pickUploads). */
let uploadDir = '';

const baseName = (p) => p.slice(p.lastIndexOf('/') + 1);
const parentOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const join = (dir, name) => (dir ? `${dir}/${name}` : name);
const isMarkdownPath = (p) => /\.(md|markdown)$/i.test(p);
const isJsonPath = (p) => /\.(json|jsonc|webmanifest)$/i.test(p);
/** Files the page shows rendered first, with "Edit" to change them: Markdown, and JSON indented and in colour. */
const isViewPath = (p) => isMarkdownPath(p) || isJsonPath(p);
const folderSlashes = () => tree.folder.replace(/\\/g, '/').replace(/\/+$/, '');
/** The absolute path on the machine, for file_get (images, downloads). */
const absPath = (rel) => folderSlashes() + (rel ? `/${rel}` : '');
const validName = (name) => name.length > 0 && name.length <= 255 && !/[\\/]/.test(name) && name !== '.' && name !== '..';
/** Whether `dir` (as loaded) holds `name`; Windows does not mind the case, so neither does this. */
const exists = (dir, name) => (tree.lists.get(dir)?.entries || []).some((e) => e.name.toLowerCase() === name.toLowerCase());
const isDirty = () => file !== null && file.kind === 'text' && !file.loading && el.fileEditor.value !== file.text;

// ---------------------------------------------------------------- The tree

/** Where the tree's folder is (e2e.js botPlace): the bot's, or the machine of a chat moved on its own. */
const treePlace = () => (tree.chatId ? botPlace(tree.chatId) : tree.botId);
/** Whether an answer belongs to the tree: its bot, on its machine. */
const forTree = (f) => f.botId === tree.botId && (!f.machine || !tree.machine || f.machine === tree.machine);

/** Whether the tree of this chat's bot is open. */
export function filesOpenFor(chatId) {
    return !el.files.hidden && tree.botId !== null && Boolean(chatId) && treePlace() === botPlace(chatId);
}

/** The header buttons of all panes show whether their bot's tree is open. */
function markButtons() {
    for (const p of panes) p.el.chatFiles.setAttribute('aria-pressed', String(filesOpenFor(p.chatId)));
}

/** Opens the tree of the chat's bot; another bot's tree starts at its root. */
export function openFiles(chatId) {
    const b = botAt(chatId);
    if (!b) return;
    useBot(b, chatId);
    closeSideExcept('files');
    el.filesFolder.textContent = b.folder;
    el.files.hidden = false;
    setPanelFoot(el.files, [el.filesNewFile, el.filesNewFolder, el.filesUploadButton, el.filesRefresh, el.filesUpload]);
    layoutPanes();
    markButtons();
    // docked now, the file page needs no folder button
    if (file) renderFilePage();
    refreshTree();
}

/** The tree belongs to this bot from now on (opened, or a file tab of it shown); another bot starts at its root. */
function useBot(b, chatId) {
    if (tree.botId !== b.id || treePlace() !== botPlace(chatId)) {
        // the open file belongs to the tree's bot (reads and writes go by tree.botId): another bot's tree leaves it
        if (file) leaveFilePage();
        el.filesSearch.value = '';
        find.text = '';
        find.hits = null;
        tree.expanded.clear();
        tree.lists.clear();
        tree.pending.clear();
        tree.selected = '';
    }
    tree.botId = b.id;
    tree.chatId = chatId;
    tree.folder = b.folder;
    tree.machine = responsibleMachine(b) || undefined;
}

/** Closes the tree (closeDialog(el.files) lands here); the lists stay for the next opening. */
export function closeFiles() {
    el.files.hidden = true;
    layoutPanes();
    markButtons();
    if (file) renderFilePage();
}

/** The header button: opens the tree of the chat's bot, or closes it when it is this bot's. */
export function toggleFiles(chatId) {
    if (filesOpenFor(chatId)) closeFiles();
    else openFiles(chatId);
}

/** Whatever shows a file leaves the tree on the phone and on a tablet; docked it stays. */
export function leaveFiles() {
    if (!el.files.hidden && !el.app.classList.contains('files-docked')) closeFiles();
}

/** The folder button of the file page: the tree of its bot. */
export function showTreeFromPage() {
    if (tree.chatId) openFiles(tree.chatId);
}

/** Loads the root and every unfolded folder anew (opening, the button, a bot's turn done). */
export function refreshTree() {
    if (!tree.botId) return;
    tree.error = tree.machine ? '' : t('files.asleep');
    if (tree.machine) for (const path of ['', ...tree.expanded]) requestList(path);
    renderTree();
}

function requestList(path) {
    tree.pending.add(path);
    send({ type: 'files_list', botId: tree.botId, path }, tree.machine);
}

/** connection.js: one level of the folder; also the check whether the open file is still there. */
export function receiveFilesListed(f) {
    if (!forTree(f)) return;
    tree.pending.delete(f.path);
    tree.lists.set(f.path, { entries: f.entries || [], truncated: f.truncated || 0 });
    tree.error = '';
    if (!el.files.hidden) renderTree();
    checkOpenFile(f.path);
}

/** connection.js: the backend refused one of the tree's requests (also an older backend that does not know them). */
export function filesError(request, message) {
    if (request === 'files_list') {
        tree.pending.clear();
        tree.error = message;
        renderTree();
    } else if (request === 'file_read') {
        if (file) {
            file.loading = false;
            renderFilePage();
            showNotice(message, true);
        }
    } else if (request === 'file_write') {
        if (file) {
            file.saving = null;
            showStatus(message, 'error');
        }
    } else void alertDialog(message);
}

/** connection.js, the bot list: the bot's machine or folder changed while the tree is open. */
export function filesBotsChanged() {
    if (!tree.botId) return;
    const b = botAt(tree.chatId || tree.botId);
    if (!b) {
        if (!el.files.hidden) closeFiles();
        return;
    }
    const machine = responsibleMachine(b) || undefined;
    if (machine === tree.machine && b.folder === tree.folder) return;
    tree.machine = machine;
    tree.folder = b.folder;
    el.filesFolder.textContent = b.folder;
    if (!el.files.hidden) refreshTree();
}

/**
 * The search above the tree (wish of the user, 2026-12-01): by name in the whole folder, which only the backend can
 * walk; while it has text its hits stand in place of the tree, a tap opens the file or unfolds the tree to the folder.
 */
const find = { text: '', /** @type {{ path: string, kind: 'dir' | 'file', secret?: boolean }[] | null} */ hits: null, truncated: false, timer: /** @type {any} */ (null) };

function onFindInput() {
    clearTimeout(find.timer);
    find.text = el.filesSearch.value.trim();
    find.hits = null;
    if (!find.text) { renderTree(); return; }
    renderTree();
    find.timer = setTimeout(() => {
        if (!tree.botId || !tree.machine) { find.hits = []; renderTree(); return; }
        send({ type: 'files_find', botId: tree.botId, text: find.text }, tree.machine);
    }, 250);
}

/** connection.js: the backend's hits, if they still answer the text in the field. */
export function receiveFilesFound(f) {
    if (!forTree(f) || f.text !== find.text) return;
    find.hits = f.hits;
    find.truncated = Boolean(f.truncated);
    if (!el.files.hidden) renderTree();
}

function renderHits() {
    if (!find.hits) return [note(t('files.searching'))];
    if (!find.hits.length) return [note(t('files.searchNone'))];
    const ul = node('ul', '');
    for (const h of find.hits) {
        const li = node('li', '');
        li.dataset.path = h.path;
        li.dataset.kind = h.kind;
        li.dataset.hit = '1';
        if (h.secret) li.dataset.secret = '1';
        const row = line(h.path, h.kind, baseName(h.path), h.secret ? { name: baseName(h.path), kind: 'file', secret: true } : undefined);
        const where = parentOf(h.path);
        if (where) row.querySelector('.tree-row')?.appendChild(node('span', 'tree-where', where));
        li.appendChild(row);
        ul.appendChild(li);
    }
    return find.truncated ? [ul, note(t('files.searchMore'))] : [ul];
}

/** A hit tapped: the search ends, the tree unfolds to it; a file opens, a folder is selected and unfolded. */
function openHit(path, kind) {
    el.filesSearch.value = '';
    find.text = '';
    find.hits = null;
    foldPanelFind(el.filesSearch);
    if (kind === 'file') {
        if (isHtml({ name: path })) showHtmlOf(tree.chatId || tree.botId, path);
        else openFileOf(tree.botId, path);
        return;
    }
    for (const d of path.split('/').map((_, i, all) => all.slice(0, i + 1).join('/'))) {
        if (tree.expanded.has(d)) continue;
        tree.expanded.add(d);
        if (tree.machine) requestList(d);
    }
    tree.selected = path;
    renderTree();
}

/** The tree starts with the folder's entries: no row of the root, its path is the panel's head (wish of the user, 2026-11-29). */
function renderTree() {
    if (find.text) {
        el.filesTree.replaceChildren(...renderHits());
        return;
    }
    if (tree.error) {
        el.filesTree.replaceChildren(note(tree.error, true));
        return;
    }
    el.filesTree.replaceChildren(...level('').childNodes);
}

/** The row of an entry: chevron (folders), icon, name, size, and the ⋯ for the row menu (not for the root). */
function line(path, kind, name, entry) {
    const wrap = node('div', 'tree-line');
    const row = node('button', 'tree-row');
    row.type = 'button';
    row.dataset.kind = kind;
    row.innerHTML = svg('chevron', 'tree-chevron') + svg(kind === 'dir' ? 'folder' : 'file');
    row.appendChild(node('span', 'tree-name', name));
    if (entry && typeof entry.size === 'number') row.appendChild(node('span', 'tree-size', fileSize(entry.size)));
    if (entry && entry.secret) {
        row.classList.add('secret');
        row.appendChild(node('span', 'tree-size', t('files.secretTag')));
    }
    wrap.appendChild(row);
    if (path) {
        const more = node('button', 'round tree-more');
        more.type = 'button';
        more.title = t('files.more');
        more.setAttribute('aria-label', t('files.more'));
        more.innerHTML = svg('more');
        wrap.appendChild(more);
    }
    return wrap;
}

const note = (text, error = false) => node('p', error ? 'tree-note error' : 'tree-note', text);

/** The entries of an unfolded folder; a folder that is unfolded gets its level below its row. */
function level(path) {
    const ul = node('ul', '');
    ul.setAttribute('role', 'group');
    const list = tree.lists.get(path);
    if (!list) {
        if (tree.pending.has(path)) ul.appendChild(note(t('files.loading')));
        return ul;
    }
    if (!list.entries.length) ul.appendChild(note(t('files.empty')));
    for (const e of list.entries) {
        const p = join(path, e.name);
        const li = node('li', '');
        li.dataset.path = p;
        li.dataset.kind = e.kind;
        if (e.secret) li.dataset.secret = '1';
        li.setAttribute('role', 'treeitem');
        if (e.kind === 'dir') {
            const open = tree.expanded.has(p);
            li.setAttribute('aria-expanded', String(open));
            li.classList.toggle('selected', tree.selected === p);
            li.appendChild(line(p, 'dir', e.name, e));
            if (open) li.appendChild(level(p));
        } else {
            li.classList.toggle('open', file !== null && file.path === p);
            li.appendChild(line(p, 'file', e.name, e));
        }
        ul.appendChild(li);
    }
    if (list.truncated) ul.appendChild(note(tn('files.truncated', list.truncated)));
    return ul;
}

/** start.js, a click in the tree: a folder unfolds and becomes the selected one, a file opens, ⋯ opens the row menu. */
export function treeClick(ev) {
    const target = /** @type {HTMLElement} */ (ev.target);
    const li = /** @type {HTMLElement | null} */ (target.closest('li[data-path]'));
    if (!li || !el.filesTree.contains(li)) return;
    const path = li.dataset.path || '';
    const kind = li.dataset.kind;
    const more = target.closest('.tree-more');
    if (li.dataset.secret) {
        ev.stopPropagation();
        void secretHint(path);
        return;
    }
    if (more) {
        // the document's click would close the menu again
        ev.stopPropagation();
        const r = more.getBoundingClientRect();
        openEntryMenu(path, kind, r.left, r.bottom);
        return;
    }
    if (!target.closest('.tree-row')) return;
    if (li.dataset.hit) { openHit(path, kind); return; }
    if (kind === 'dir') {
        // folding a folder leaves the new files to its parent (the root has no row to select any more)
        tree.selected = tree.expanded.has(path) ? parentOf(path) : path;
        toggleFolder(path);
    } else if (isHtml({ name: path })) showHtmlOf(tree.chatId || tree.botId, path);
    else openFile(path);
}

/**
 * A .env or key file: not opened as a file. The .env of the bot's folder is the folder's vault and opens as that page
 * in the column's tab "Vault" (for those who manage the vault); any other is a hint that credentials belong into the vault.
 */
async function secretHint(path) {
    if (path === '.env' && tree.botId && mayManageVault()) {
        // the tab "Vault" next to "Files": what the pinned column keeps from now on
        openVaultSide(tree.chatId || tree.botId);
        noteSide();
        return;
    }
    if (!(await confirmDialog(t('files.secretHint', { name: baseName(path) }), { ok: t('files.toVault') }))) return;
    openSettingsAt(el.vaultBlock);
}

function toggleFolder(path) {
    if (tree.expanded.has(path)) tree.expanded.delete(path);
    else {
        tree.expanded.add(path);
        if (!tree.lists.has(path)) requestList(path);
    }
    renderTree();
}

/** start.js: a long press on a row (touch) or a right click (mouse) opens its row menu, like in the chat list. */
export function setupTreeGestures() {
    let g = null;
    const rowOf = (ev) => /** @type {HTMLElement | null} */ (ev.target instanceof Element ? ev.target.closest('li[data-path]') : null);
    const open = (li, x, y) => { if (li.dataset.path) openEntryMenu(li.dataset.path, li.dataset.kind, x, y); };
    el.filesTree.addEventListener('touchstart', (ev) => {
        if (g) clearTimeout(g.timer);
        g = null;
        const li = rowOf(ev);
        if (!li || ev.touches.length !== 1) return;
        const touch = ev.touches[0];
        g = { x: touch.clientX, y: touch.clientY, open: false, timer: 0 };
        g.timer = setTimeout(() => {
            g.open = true;
            if (navigator.vibrate) navigator.vibrate(15);
            open(li, g.x, g.y);
        }, LONG_PRESS_MS);
    }, { passive: true });
    el.filesTree.addEventListener('touchmove', (ev) => {
        if (!g || g.open) return;
        const touch = ev.touches[0];
        if (Math.abs(touch.clientX - g.x) > 10 || Math.abs(touch.clientY - g.y) > 10) { clearTimeout(g.timer); g = null; }
    }, { passive: true });
    const end = (ev) => {
        if (!g) return;
        clearTimeout(g.timer);
        // no click afterwards: it would open the file and close the menu right away
        if (g.open && ev.cancelable) ev.preventDefault();
        g = null;
    };
    el.filesTree.addEventListener('touchend', end);
    el.filesTree.addEventListener('touchcancel', end);
    let pointer = 'mouse';
    el.filesTree.addEventListener('pointerdown', (ev) => { pointer = ev.pointerType; }, true);
    // Android also reports the long press as contextmenu; there the own menu comes from the timer
    el.filesTree.addEventListener('contextmenu', (ev) => {
        const li = rowOf(ev);
        if (!li) return;
        ev.preventDefault();
        if (pointer !== 'touch') open(li, ev.clientX, ev.clientY);
    });
}

/**
 * The row menu of an entry: open, download, rename, delete for a file (an HTML file: shown as a page, in the bot's
 * browser for admins, or its source as text); new file, new folder, upload here, rename, delete for a folder.
 */
function openEntryMenu(path, kind, x, y) {
    const name = baseName(path);
    const html = kind !== 'dir' && isHtml({ name: path });
    const entries = kind === 'dir'
        ? [['new-file', 'file', t('files.newFile')], ['new-dir', 'folder', t('files.newFolder')], ['upload', 'upload', t('files.uploadHere')], ['rename', 'pencil', t('files.rename')], ['delete', 'delete', t('files.delete')]]
        : [...(html ? [['page', 'file', t('files.showPage')]] : []), ...(html && opensInBrowser(path) ? [['browser', 'monitor', t('files.openInBrowser')]] : []), ['open', 'file', t(html ? 'files.openSource' : 'files.open')], ['download', 'down', t('files.download')], ['rename', 'pencil', t('files.rename')], ['delete', 'delete', t('files.delete')]];
    const buttons = entries.map(([action, icon, text]) => {
        const b = menuButton(icon, text, action === 'delete' ? 'danger' : '');
        b.dataset.action = action;
        return b;
    });
    // on the phone the menu is a page: back, icon, name and folder on top
    const head = () => {
        const h = node('div', 'menu-head');
        const back = node('button', 'menu-back');
        back.type = 'button';
        back.title = t('common.back');
        back.setAttribute('aria-label', t('common.back'));
        back.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
        back.addEventListener('click', (ev) => { ev.stopPropagation(); rowMenu.hidden = true; });
        const icon = node('div', 'avatar category-avatar');
        icon.innerHTML = svg(kind === 'dir' ? 'folder' : 'file');
        const title = node('div', 'title');
        title.append(node('strong', '', name), node('span', '', parentOf(path) ? `${folderSlashes()}/${parentOf(path)}` : folderSlashes()));
        h.append(back, icon, title);
        return h;
    };
    showRowMenu(head, x, y, buttons, (action) => entryAction(action, path, kind));
}

function entryAction(action, path, kind) {
    if (action === 'open') openFile(path);
    else if (action === 'browser') openHtmlInBrowser(tree.chatId || tree.botId, path);
    else if (action === 'page') showHtmlOf(tree.chatId || tree.botId, path);
    else if (action === 'download') downloadFile(path);
    else if (action === 'rename') renameEntry(path);
    else if (action === 'delete') void deleteEntry(path, kind);
    else if (action === 'new-file') newEntry('file', path);
    else if (action === 'new-dir') newEntry('dir', path);
    else if (action === 'upload') pickUploads(path);
}

// ---------------------------------------------------------------- Actions

/** Forgets the loaded lists and the unfolded state under a path that is gone or renamed. */
function forgetUnder(path) {
    // deleting the entry being visited is safe for Map and Set
    for (const key of tree.lists.keys()) if (key === path || key.startsWith(`${path}/`)) tree.lists.delete(key);
    for (const key of tree.expanded) if (key === path || key.startsWith(`${path}/`)) tree.expanded.delete(key);
}

/** "New file"/"New folder" of the tools (the selected folder) or of a folder's row menu. */
export function newEntry(kind, dir = tree.selected) {
    if (!tree.botId) return;
    const folder = dir ? baseName(dir) : baseName(folderSlashes()) || tree.folder;
    askText({
        title: t(kind === 'dir' ? 'files.newFolderTitle' : 'files.newFileTitle', { folder }), hint: t('files.nameHint'), submit: t('editor.create'), maxLength: 255,
        done: (name) => {
            if (!validName(name)) { void alertDialog(t('files.badName')); return; }
            if (exists(dir, name)) { void alertDialog(t('files.exists', { name })); return; }
            // the folder shows what was created
            if (dir) tree.expanded.add(dir);
            send({ type: 'file_create', botId: tree.botId, path: join(dir, name), kind }, tree.machine);
        },
    });
}

/** The row menu's "Rename": a button, not a name that saves while typing (every keystroke would rename the file). */
function renameEntry(path) {
    const old = baseName(path);
    askText({
        title: t('files.rename'), value: old, submit: t('files.rename'), hint: t('files.nameHint'), maxLength: 255,
        done: (name) => {
            if (name === old) return;
            if (!validName(name)) { void alertDialog(t('files.badName')); return; }
            if (name.toLowerCase() !== old.toLowerCase() && exists(parentOf(path), name)) { void alertDialog(t('files.exists', { name })); return; }
            send({ type: 'file_rename', botId: tree.botId, path, name }, tree.machine);
            // the page and the unfolded state follow the new name before the backend answers
            const to = join(parentOf(path), name);
            if (file && file.path === path) {
                file.path = to;
                renderFileHead();
            }
            const open = tree.expanded.has(path);
            forgetUnder(path);
            if (open) tree.expanded.add(to);
            if (tree.selected === path) tree.selected = to;
        },
    });
}

/** The row menu's "Delete": a question first, then for good. */
async function deleteEntry(path, kind) {
    const name = baseName(path);
    const ok = await dangerDialog({ title: t('files.deleteTitle', { name }), items: [kind === 'dir' ? t('files.withContents', { name }) : name], action: t('files.delete') });
    if (!ok || !tree.botId) return;
    // the page of the file (or of a file inside the folder) goes; without the file, nothing is saved on the way out
    if (file && (file.path === path || file.path.startsWith(`${path}/`))) {
        file = null;
        hideStatus();
        closeFilePage();
    }
    forgetUnder(path);
    if (tree.selected === path || tree.selected.startsWith(`${path}/`)) tree.selected = parentOf(path);
    send({ type: 'file_delete', botId: tree.botId, path }, tree.machine);
}

/** "Upload" of the tools (the selected folder) or "Upload here" of a folder: the file chooser opens. */
export function pickUploads(dir = tree.selected) {
    uploadDir = dir;
    el.filesUpload.value = '';
    el.filesUpload.click();
}

/** start.js: the chooser's files go to the folder picked; names that exist there ask first. */
export async function uploadChosen(list) {
    const files = [...list];
    if (!files.length || !tree.botId) return;
    if (files.length > UPLOADS_MAX) { void alertDialog(t('files.tooMany')); return; }
    const big = files.find((d) => d.size > UPLOAD_MAX);
    if (big) { void alertDialog(t('file.tooLarge', { name: big.name })); return; }
    const dir = uploadDir;
    const taken = files.filter((d) => exists(dir, d.name)).length;
    if (taken && !(await confirmDialog(tn('files.replaceAsk', taken), { ok: t('files.overwrite') }))) return;
    const uploads = [];
    for (const d of files) uploads.push({ name: d.name, type: d.type || 'application/octet-stream', data: await readFile(d) });
    if (dir) tree.expanded.add(dir);
    send({ type: 'file_upload', botId: tree.botId, path: dir, files: uploads, ...(taken ? { overwrite: true } : {}) }, tree.machine);
}

function downloadFile(path) {
    if (!tree.machine) { showEvent(t('files.asleep'), true, tree.chatId); return; }
    send({ type: 'file_get', path: absPath(path) }, tree.machine);
}

/** The download button of the file page. */
export function downloadOpenFile() {
    if (file) downloadFile(file.path);
}

/** Absolute paths asked for with file_get to be shared, not saved. */
const shareRequested = new Set();

/** The file manager of the tree's machine for "Show in Explorer" (backend_status); null where it has none. */
const revealTarget = () => (tree.machine && state.backendPerMachine[tree.machine]?.reveal) || null;
const REVEAL_LABEL = { explorer: 'files.revealExplorer', finder: 'files.revealFinder', files: 'files.revealFiles' };

/** The text of the open file as it stands in the field (also an edit not saved yet); null for anything else. */
function openText(path) {
    return file && file.path === path && file.kind === 'text' && !file.loading ? el.fileEditor.value : null;
}

/** Copies the contents of the open text file (wish of the user, 2026-12-16). */
export function copyOpenFile() {
    const text = file ? openText(file.path) : null;
    if (text === null) return;
    navigator.clipboard?.writeText(text).then(() => toast(t('files.copied')), (e) => showEvent(e.message, true, tree.chatId));
}

/**
 * Hands a file to the share sheet: a loaded text file at once (the click still counts for the browser), anything else
 * after file_get, where fileForShare takes it.
 */
function shareFile(path) {
    const text = openText(path);
    const name = path.split('/').pop() || 'file';
    if (text !== null) {
        const bytes = new TextEncoder().encode(text);
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        void shareFileData({ name, mime: file?.mime || 'text/plain', data: btoa(bin) }).catch((e) => showEvent(e.message, true, tree.chatId));
        return;
    }
    if (!tree.machine) { showEvent(t('files.asleep'), true, tree.chatId); return; }
    shareRequested.add(absPath(path));
    send({ type: 'file_get', path: absPath(path) }, tree.machine);
}

export function shareOpenFile() {
    if (file) shareFile(file.path);
}

/** connection.js: a file arrived; true when it was asked for to be shared. */
export function fileForShare(f) {
    if (!shareRequested.delete(f.path)) return false;
    void shareFileData(f).catch((e) => showEvent(e.message, true, tree.chatId));
    return true;
}

/** Shows the file in Explorer or Finder on its machine; an error comes back to filesError. */
function revealFile(path) {
    if (!tree.machine) { showEvent(t('files.asleep'), true, tree.chatId); return; }
    send({ type: 'file_reveal', botId: tree.botId, path }, tree.machine);
}

export function revealOpenFile() {
    if (file) revealFile(file.path);
}

// ---------------------------------------------------------------- The file page

/**
 * A file named in a chat (file-links.js): the bot's tree with the file's folders unfolded and its folder selected,
 * and the file on its page.
 */
export function openFileOf(chatId, rel) {
    openFiles(chatId);
    if (treePlace() !== botPlace(chatId)) return;
    const dirs = rel.split('/').slice(0, -1).map((_, i, all) => all.slice(0, i + 1).join('/'));
    for (const d of dirs) {
        if (tree.expanded.has(d)) continue;
        tree.expanded.add(d);
        if (tree.machine) requestList(d);
    }
    tree.selected = dirs.at(-1) || '';
    renderTree();
    openFile(rel);
}

// ---------------------------------------------------------------- Files as tabs of the chat (wish of the user, 2026-12-14)
// A file opens as a tab in its bot's tab row, after the chats and before "+": the tab shows it in the pane under the
// head and the tabs instead of the messages, a chat's tab leads back, its x closes it. The open files stay per bot on
// this device. There is one editor, so one pane shows a file at a time; the file page moves into that pane.

/** @type {Record<string, string[]>} the open file tabs per bot id, in the order they opened */
const fileTabs = (() => {
    try {
        const v = JSON.parse(storage.get(FILE_TABS_KEY) || '{}');
        return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch {
        return {};
    }
})();
const saveFileTabs = () => storage.set(FILE_TABS_KEY, JSON.stringify(fileTabs));
/** The pane the file page stands in, or null. @type {import('./panes.js').Pane | null} */
let host = null;

/** chat.js: the files a bot has open as tabs. */
export function fileTabsOf(botId) {
    return fileTabs[botId] || [];
}

/** chat.js: the file a pane shows instead of its chat, or null. */
export function fileShownIn(p) {
    return host === p && file ? file.path : null;
}

/** The tabs of every pane that shows this bot's chats. */
function renderTabsOf(botId) {
    for (const p of panes) if (paneBot(p)?.id === botId) renderConversationTabs(p);
}

/** The file page into the pane, under its tabs; the messages and the composer give way to it (chat.css .file-open). */
function mountFile(p) {
    if (host && host !== p) unmountFile();
    host = p;
    p.root.classList.add('file-open');
    if (el.filePage.parentElement !== p.root) p.el.convTabs.after(el.filePage);
    el.filePage.hidden = false;
}

/** The file page back to where it waits, the pane shows its chat again. */
function unmountFile() {
    const p = host;
    host = null;
    el.filePage.hidden = true;
    el.fileVideo.pause();
    el.fileAudio.pause();
    if (el.filePage.parentElement !== el.gitPage) el.gitPage.appendChild(el.filePage);
    if (p) p.root.classList.remove('file-open');
}

/** The tab of a file in a pane: the file there, the tree takes its bot. */
export function showFileTab(p, path) {
    // an empty side of a split (chat.js openEmptySide) shows files of the bot it waits for
    const b = paneBot(p);
    if (!b) return;
    const chatId = p.chatId || b.id;
    if ((tree.botId !== b.id || treePlace() !== botPlace(chatId)) && !el.files.hidden) openFiles(chatId);
    else useBot(botAt(chatId) || b, chatId);
    openFile(path, p);
}

/** The x of a file's tab: the tab goes, a pane that showed it shows its chat. */
export function closeFileTab(botId, path) {
    const list = fileTabsOf(botId).filter((x) => x !== path);
    if (list.length) fileTabs[botId] = list;
    else delete fileTabs[botId];
    saveFileTabs();
    if (file && host && file.path === path && paneBot(host)?.id === botId) leaveFilePage();
    renderTabsOf(botId);
}

/**
 * The menu of a file's tab (right click; wish of the user, 2026-12-15): close it, the others, those right of it or all,
 * and copy its path. A small menu at the pointer, as the menu of a chat's tab.
 */
export function openFileTabMenu(p, path, x, y) {
    const botId = paneBot(p)?.id || '';
    if (!botId) return;
    const open = fileTabsOf(botId);
    const right = open.slice(open.indexOf(path) + 1);
    const entries = /** @type {[string, string, string][]} */ ([
        // side by side as a chat's tab (wish of the user, 2026-12-21): into the other side, made empty where there is none
        canSplit() && ['split', 'split', t(panes.length > 1 ? 'conversation.toOtherSide' : 'conversation.split')],
        panes.length > 1 && ['unsplit', 'close', t('conversation.closeSplit')],
        ['close', 'close', t('files.closeTab')],
        open.length > 1 && ['close-others', 'close', t('files.closeOthers')],
        right.length && ['close-right', 'close', t('files.closeRight')],
        open.length > 1 && ['close-all', 'close', t('files.closeAll')],
        ['copy-path', 'copy', t('files.copyPath')],
        // what the head of the file page offers, for the tree's bot (its machine and folder are known)
        ...(botId === tree.botId ? [
            openText(path) !== null && ['copy', 'copy', t('files.copy')],
            canShareFiles() && ['share', 'share', t('files.share')],
            revealTarget() && ['reveal', 'reveal', t(REVEAL_LABEL[revealTarget()])],
            ['download', 'download', t('files.download')],
        ] : []),
    ].filter(Boolean));
    const buttons = entries.map(([action, icon, text]) => {
        const b = menuButton(icon, text);
        b.dataset.action = action;
        return b;
    });
    showRowMenu(() => node('div'), x, y, buttons, (action) => {
        if (action === 'split') { fileToOtherSide(p, path); return; }
        if (action === 'unsplit') { endSplit(p); return; }
        if (action === 'copy-path') { navigator.clipboard?.writeText(path).then(() => toast(t('files.pathCopied')), () => undefined); return; }
        if (action === 'copy') { if (file?.path === path) copyOpenFile(); return; }
        if (action === 'share') { shareFile(path); return; }
        if (action === 'reveal') { revealFile(path); return; }
        if (action === 'download') { downloadFile(path); return; }
        const gone = action === 'close' ? [path] : action === 'close-right' ? right : action === 'close-others' ? open.filter((x2) => x2 !== path) : open;
        for (const f of gone) closeFileTab(botId, f);
    }, true);
}

/** "Split right" / "To the other side" of a file's tab: the file shows in the other side, which opens empty where there is none. */
function fileToOtherSide(p, path) {
    const b = paneBot(p);
    const other = openEmptySide(p);
    if (!b || !other) return;
    if (tree.botId !== b.id) useBot(b, p.chatId || b.id);
    openFile(path, other);
}

/**
 * Opens a file of the tree's bot as a tab of its chat: in `target`, else in the pane that shows one of the bot's chats
 * (the active one first), else the chat the tree came from opens. The tree leaves unless it is docked.
 * @param {string} path
 * @param {import('./panes.js').Pane} [target]
 */
export function openFile(path, target) {
    if (!tree.botId) return;
    const botId = tree.botId;
    if (file && file.path !== path) saver?.flush();
    const mine = (p) => Boolean(p) && paneBot(p)?.id === botId;
    const a = activePane();
    const p = mine(target) ? target : mine(a) ? a : panes.find(mine);
    // an empty side of a split takes the file as it is; else the chat comes to the front and closes a page or the
    // settings over it
    if (p && !p.chatId) {
        setActivePane(p);
        el.gitPage.hidden = true;
    } else openChat(p?.chatId || tree.chatId || botId, undefined, undefined, p);
    const pane = activePane();
    if (!mine(pane)) return;
    if (!fileTabsOf(botId).includes(path)) {
        fileTabs[botId] = [...fileTabsOf(botId), path];
        saveFileTabs();
    }
    file = { path, text: '', truncated: false, mode: isViewPath(path) ? 'view' : 'edit', loading: true, saving: null, force: false };
    el.fileEditor.value = '';
    mountFile(pane);
    // in a split the file's tab stands on the side it opened in (chat.js)
    assignTab(`file:${path}`, pane);
    leaveFiles();
    renderFileHead();
    renderFilePage();
    renderTabsOf(botId);
    if (!el.files.hidden) renderTree();
    if (!tree.machine) {
        file.loading = false;
        showNotice(t('files.asleep'), true);
        return;
    }
    send({ type: 'file_read', botId, path }, tree.machine);
}

/** The name large, the folder it lies in beneath (the bot's folder for a file at its root). */
function renderFileHead() {
    const cut = file.path.lastIndexOf('/');
    el.fileName.textContent = file.path.slice(cut + 1);
    el.fileDir.textContent = cut > 0 ? `${file.path.slice(0, cut)}/` : '';
    el.filePath.title = `${folderSlashes()}/${file.path}`;
}

/** Draws the page from what `file` holds: loading, the text (edited or rendered), an image, or a notice. */
function renderFilePage() {
    const f = file;
    if (!f) return;
    el.fileTreeButton.hidden = el.app.classList.contains('files-docked');
    el.fileEditor.hidden = el.fileRenderedWrap.hidden = el.fileImage.hidden = el.fileNotice.hidden = true;
    el.fileFrame.hidden = el.fileVideo.hidden = el.fileAudio.hidden = true;
    for (const m of [el.fileVideo, el.fileAudio]) if (m.src) { m.pause(); m.removeAttribute('src'); }
    el.fileFrame.removeAttribute('src');
    el.fileEdit.hidden = true;
    el.fileDownload.disabled = f.loading;
    // a picture or a PDF comes from the cache of the media, which a new read would not renew
    el.fileReload.hidden = f.kind === 'binary' || !tree.machine;
    el.fileReload.disabled = f.loading;
    el.fileCopy.hidden = f.kind === 'binary';
    el.fileCopy.disabled = f.loading;
    el.fileShare.hidden = !canShareFiles();
    el.fileShare.disabled = f.loading;
    const reveal = revealTarget();
    el.fileReveal.hidden = !reveal;
    if (reveal) el.fileReveal.title = el.fileReveal.ariaLabel = t(REVEAL_LABEL[reveal]);
    if (f.loading) {
        hideStatus();
        showNotice(t('files.loading'));
        return;
    }
    if (f.kind === 'binary') {
        // a picture, a PDF (where the device has a viewer), a video or a recording shows here; anything else is a notice
        const mime = f.mime || '';
        const view = mime.startsWith('image/') ? el.fileImage
            : mime === 'application/pdf' && canShowPdf ? el.fileFrame
                : mime.startsWith('video/') ? el.fileVideo
                    : mime.startsWith('audio/') ? el.fileAudio : null;
        if (!view) { showNotice(t('files.binary')); return; }
        view.removeAttribute('src');
        view.hidden = false;
        fileUrl({ path: absPath(f.path), machine: tree.machine, type: mime }).then(
            (url) => { if (file === f) view.src = url; },
            (e) => { if (file === f) { view.hidden = true; showNotice(e.message, true); } },
        );
        return;
    }
    const markdown = isMarkdownPath(f.path);
    // the field holds the current text, also an edit not yet saved; JSON that does not parse is shown as it is
    const json = !markdown && isJsonPath(f.path) && !f.truncated ? jsonView(el.fileEditor.value) : null;
    el.fileEdit.hidden = !(markdown || json) || f.truncated;
    el.fileEdit.textContent = t(f.mode === 'view' ? 'files.edit' : 'files.view');
    if ((markdown || json) && f.mode === 'view') {
        if (json) el.fileRendered.replaceChildren(json);
        else {
            el.fileRendered.innerHTML = md(el.fileEditor.value);
            codeBlocks(el.fileRendered);
        }
        el.fileRenderedWrap.hidden = false;
        el.fileRenderedWrap.scrollTop = 0;
    } else {
        el.fileEditor.readOnly = f.truncated;
        el.fileEditor.hidden = false;
    }
    if (f.truncated) showStatus(t('files.readOnlyLarge'), '');
}

/** connection.js: the file asked for; a read after a bot's turn or "Reload" lands here too. */
export function receiveFileContent(f) {
    if (!file || !forTree(f) || f.path !== file.path) return;
    // read anew while it shows: the place in the text stays
    const at = file.loading ? null : [el.fileRenderedWrap.scrollTop, el.fileEditor.scrollTop];
    Object.assign(file, { mime: f.mime, size: f.size, mtime: f.mtime, kind: f.kind, text: f.text ?? '', truncated: Boolean(f.truncated), loading: false, saving: null, force: false });
    el.fileEditor.value = f.kind === 'text' ? f.text ?? '' : '';
    hideStatus();
    renderFilePage();
    if (at) [el.fileRenderedWrap.scrollTop, el.fileEditor.scrollTop] = at;
    saver?.reset();
}

/**
 * start.js: "Reload" in the head of the open file. An edit not saved yet goes out instead of being thrown away; if the
 * file changed on the machine meanwhile, the line at the bottom asks which one counts.
 */
export function reloadOpenFile() {
    if (!file || file.loading || !tree.machine) return;
    if (isDirty() || file.saving !== null) { saver?.flush(); return; }
    send({ type: 'file_read', botId: tree.botId, path: file.path }, tree.machine);
}

/** autosave.js: sends the field's text; the backend answers with file_written. */
function saveFile() {
    const f = file;
    if (!f || f.kind !== 'text' || f.truncated || f.loading || !tree.machine) return false;
    f.saving = el.fileEditor.value;
    send({ type: 'file_write', botId: tree.botId, path: f.path, text: f.saving, mtime: f.mtime, ...(f.force ? { force: true } : {}) }, tree.machine);
    f.force = false;
    return true;
}

/** connection.js: the write went through, or the file changed on the machine meanwhile. */
export function receiveFileWritten(f) {
    if (!file || !forTree(f) || f.path !== file.path) return;
    if (f.ok) {
        file.mtime = f.mtime;
        file.size = f.size;
        if (file.saving !== null) file.text = file.saving;
        file.saving = null;
        saver?.saved();
        if (!file.truncated) hideStatus();
        return;
    }
    file.saving = null;
    if (f.conflict) showConflict(t('files.changedOnMachine'), false);
}

/** files_listed of the open file's folder: is it still there? Gone and clean, the page closes; gone and edited, it says so. */
function checkOpenFile(listedPath) {
    if (!file || file.loading || parentOf(file.path) !== listedPath) return;
    const list = tree.lists.get(listedPath);
    if (!list || list.truncated || list.entries.some((e) => e.name === baseName(file.path) && e.kind === 'file')) return;
    if (isDirty() || file.saving !== null) showConflict(t('files.goneOnMachine'), true);
    else closeFilePage();
}

/**
 * The line at the bottom when the machine and the field disagree. Changed there: "Reload" reads the file anew,
 * "Overwrite" writes with force. Gone there: "Overwrite" writes it anew, "Close" leaves the page.
 */
function showConflict(text, gone) {
    const button = (label, onClick) => {
        const b = node('button', 'btn', label);
        b.type = 'button';
        b.addEventListener('click', onClick);
        return b;
    };
    const overwrite = button(t('files.overwrite'), () => {
        if (!file) return;
        file.force = true;
        saveFile();
    });
    const other = gone
        ? button(t('common.close'), () => { file = null; hideStatus(); closeFilePage(); })
        : button(t('files.reload'), () => {
            if (!file || !tree.machine) return;
            file.loading = true;
            renderFilePage();
            send({ type: 'file_read', botId: tree.botId, path: file.path }, tree.machine);
        });
    el.fileStatus.replaceChildren(node('span', '', text), other, overwrite);
    el.fileStatus.className = 'file-foot conflict';
    el.fileStatus.hidden = false;
}

function showStatus(text, cls) {
    el.fileStatus.replaceChildren(node('span', '', text));
    el.fileStatus.className = `file-foot ${cls}`.trim();
    el.fileStatus.hidden = false;
}

function hideStatus() {
    el.fileStatus.hidden = true;
    el.fileStatus.replaceChildren();
}

function showNotice(text, error = false) {
    el.fileNotice.textContent = text;
    el.fileNotice.classList.toggle('error', error);
    el.fileNotice.hidden = false;
}

/** start.js: "Edit"/"View" of a Markdown file. */
export function toggleFileMode() {
    if (!file || file.kind !== 'text') return;
    file.mode = file.mode === 'view' ? 'edit' : 'view';
    renderFilePage();
    if (file.mode === 'edit') el.fileEditor.focus();
}

/** chat.js (openChat, a chat's tab) and the x of a file's tab: the pane shows its chat again; a change still in its pause goes out. */
export function leaveFilePage() {
    const p = host;
    if (file) saver?.flush();
    file = null;
    hideStatus();
    unmountFile();
    if (p && paneBot(p)) renderConversationTabs(p);
    if (!el.files.hidden) renderTree();
}

/** The open file is gone (deleted, gone on the machine): its tab closes, the chat comes back. */
export function closeFilePage() {
    if (!file || !tree.botId) return leaveFilePage();
    closeFileTab(tree.botId, file.path);
}

/** connection.js, a "done" of a bot: its tree and its open file are read anew; an edit in progress stays. */
export function filesAfterTurn(botId) {
    if (!tree.botId || botIdOf(botId) !== tree.botId) return;
    if (!el.files.hidden) refreshTree();
    if (file && !file.loading && file.kind === 'text' && !isDirty() && file.saving === null && tree.machine) {
        send({ type: 'file_read', botId: tree.botId, path: file.path }, tree.machine);
    }
}

/** start.js: the autosave of the text field, once. */
export function setupFilesPage() {
    el.filesSearch.addEventListener('input', onFindInput);
    saver = autosave(el.fileBody, {
        enabled: () => file !== null && file.kind === 'text' && !file.truncated && !file.loading,
        snapshot: () => el.fileEditor.value,
        save: saveFile,
        closer: el.filePage,
    });
}
