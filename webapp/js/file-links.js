/* OpenFolk web app: paths of files in a bot's answer become links (wish of the user, 2026-11-30). A click opens the
   bot's folder tree in the column with that file open (files.js openFileOf). Only paths inside the bot's folder count:
   relative ones (webapp/js/chats.js) and absolute ones below the folder (C:/www/app/src/a.ts); a line number after a
   colon (:120) is kept in the link's text and left out of the path. A bare name without a folder (chats.js) is not
   linked, it would rarely sit at the folder's root. */
import { botAt, chatAt, guestPlaces } from './e2e.js';
import { node, state } from './core.js';
import { t } from './i18n.js';
import { openFileOf } from './files.js';
import { isHtml, showHtmlOf } from './media.js';

/** The file types worth a link: code, text, data and images a bot writes about. */
const EXT = 'ts|tsx|js|mjs|cjs|jsx|json|jsonc|md|mdx|css|scss|less|html|htm|php|phtml|py|go|rs|java|kt|kts|swift|rb|cs|c|h|cc|cpp|hpp|dart|vue|svelte|'
    + 'sh|bash|ps1|psm1|bat|cmd|sql|xml|yml|yaml|toml|ini|conf|cfg|env\\.sample|txt|csv|tsv|log|lock|svg|png|jpe?g|gif|webp|ico|pdf|tpl|twig|blade\\.php|gradle|plist|dockerfile';
/**
 * A path with at least one folder: an optional drive or leading slash, segments of word characters, dots and dashes,
 * a known extension, an optional line (and column). The look-behind keeps URLs, mail addresses and words out.
 */
const PATH = new RegExp(`(?<![\\w@:/\\\\.-])((?:[A-Za-z]:)?[\\\\/]?(?:[\\w.~-]+[\\\\/])+[\\w.-]*\\.(?:${EXT}))(:\\d+(?::\\d+)?)?(?![\\w/\\\\])`, 'gi');

/** The path relative to the bot's folder, or null when it lies outside or climbs out of it. */
export function relativeToFolder(path, folder) {
    const p = path.replace(/\\/g, '/');
    const root = folder.replace(/\\/g, '/').replace(/\/+$/, '');
    let rel = p;
    if (/^[A-Za-z]:\//.test(p) || p.startsWith('/')) {
        if (!root || !p.toLowerCase().startsWith(root.toLowerCase() + '/')) return null;
        rel = p.slice(root.length + 1);
    }
    rel = rel.replace(/^(\.\/)+/, '');
    if (!rel || rel.split('/').some((s) => s === '..' || s === '')) return null;
    return rel;
}

/**
 * The bot whose folder holds the file at absolute `path` (the innermost folder wins) and the path inside it, or null:
 * for "Open in files" above a file shown large (view-bar.js).
 * @param {string} path
 * @returns {{ botId: string, rel: string } | null}
 */
export function locateFile(path) {
    let best = null;
    for (const place of (state.bots || []).flatMap((b) => [b.id, ...guestPlaces(b)])) {
        const b = botAt(place);
        if (!b.folder || !/^([A-Za-z]:)?[\\/]/.test(path)) continue;
        const rel = relativeToFolder(path, b.folder);
        if (rel && (!best || b.folder.length > best.len)) best = { botId: chatAt(place), rel, len: b.folder.length };
    }
    return best && { botId: best.botId, rel: best.rel };
}

function link(text, rel, chatId) {
    const a = /** @type {HTMLAnchorElement} */ (node('a', 'file-link', text));
    a.href = '#';
    a.title = t('files.openInTree', { path: rel });
    a.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        // an HTML page shows as a page in the view (wish of the user, 2026-12-21)
        if (isHtml({ name: rel })) showHtmlOf(chatId, rel);
        else openFileOf(chatId, rel);
    });
    return a;
}

/** Replaces the paths in one text node by links; returns whether it found one. */
function linkText(textNode, folder, chatId) {
    const text = textNode.data;
    PATH.lastIndex = 0;
    const parts = [];
    let last = 0;
    for (const m of text.matchAll(PATH)) {
        const rel = relativeToFolder(m[1], folder);
        if (!rel) continue;
        parts.push(text.slice(last, m.index), link(m[0], rel, chatId));
        last = m.index + m[0].length;
    }
    if (!parts.length) return false;
    parts.push(text.slice(last));
    textNode.replaceWith(...parts.filter((x) => x !== ''));
    return true;
}

/**
 * Links the file paths in a rendered answer of the chat (in a group of the bot) `chatId`: in its text and in inline code; code blocks, links and
 * headings of code stay as they are.
 * @param {HTMLElement} content
 * @param {string | null | undefined} chatId
 */
export function fileLinks(content, chatId) {
    const b = chatId ? botAt(chatId) : null;
    if (!b || !b.folder) return;
    const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT, {
        acceptNode: (n) => (n.parentElement?.closest('pre, a, button') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    const nodes = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(/** @type {Text} */ (n));
    for (const n of nodes) linkText(n, b.folder, chatId);
}
