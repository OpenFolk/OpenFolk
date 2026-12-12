// The extension's service worker: opens the side panel (the web app it brings along, app/index.html) on a click on
// its icon, and offers "Send to OpenFolk" in the context menu of a page, a selection, a link and an image. What is sent
// waits in chrome.storage.session until the web app takes it (webapp/js/platform.js extension.takeShare) and puts it
// into the open chat's message box; sending stays with the user. No host permissions: the context menu and the icon
// grant access to the one tab they were used on (activeTab), nothing else.

const SHARE_KEY = 'openfolk-share';
/** storage.session holds 10 MB; a larger image goes as its address. */
const MAX_IMAGE = 7 * 1024 * 1024;
/** The page as text, as much as a message's attachment reasonably takes. */
const MAX_TEXT = 200000;

const MENUS = [
    { id: 'page', contexts: ['page'], title: 'sendPage' },
    { id: 'selection', contexts: ['selection'], title: 'sendSelection' },
    { id: 'link', contexts: ['link'], title: 'sendLink' },
    { id: 'image', contexts: ['image'], title: 'sendImage' },
];

chrome.runtime.onInstalled.addListener(() => {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => undefined);
    chrome.contextMenus.removeAll(() => {
        for (const m of MENUS) chrome.contextMenus.create({ id: m.id, contexts: m.contexts, title: chrome.i18n.getMessage(m.title) });
    });
});

/** Base64 of a blob, for storage.session (JSON only). */
async function base64(blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
}

/** A file name from a page title: no characters a file system refuses. */
const fileName = (title, ext) => `${(title || 'page').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'page'}.${ext}`;

/** The readable text of the tab the context menu was used on (activeTab allows this once). */
async function pageText(tabId) {
    try {
        const [r] = await chrome.scripting.executeScript({
            target: { tabId },
            func: (max) => (document.body?.innerText || '').slice(0, max),
            args: [MAX_TEXT],
        });
        return String(r?.result || '');
    } catch {
        return '';
    }
}

/** What goes into the message box for each kind of context menu. */
async function shareOf(info, tab) {
    const title = tab?.title || '';
    const page = info.pageUrl || tab?.url || '';
    const source = [title, page].filter(Boolean).join('\n');
    if (info.menuItemId === 'selection') return { text: `> ${String(info.selectionText || '').replace(/\n/g, '\n> ')}\n\n${source}`, files: [] };
    if (info.menuItemId === 'link') return { text: [info.linkUrl, '', source].join('\n').trim(), files: [] };
    if (info.menuItemId === 'image') {
        try {
            const res = await fetch(info.srcUrl);
            const blob = await res.blob();
            if (res.ok && blob.size <= MAX_IMAGE && blob.type.startsWith('image/')) {
                const ext = blob.type.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'png';
                return { text: source, files: [{ name: fileName(title, ext), type: blob.type, data: await base64(blob) }] };
            }
        } catch { /* a foreign server without CORS: the address instead */ }
        return { text: [info.srcUrl, '', source].join('\n').trim(), files: [] };
    }
    // the page: its address and title in the box, its text as an attachment
    const text = tab?.id !== undefined ? await pageText(tab.id) : '';
    const files = text ? [{ name: fileName(title, 'txt'), type: 'text/plain', data: await base64(new Blob([`${source}\n\n${text}`], { type: 'text/plain' })) }] : [];
    return { text: source, files };
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
    // first, while the click still counts as the user's gesture: sidePanel.open refuses after an await
    if (tab?.windowId !== undefined) chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => undefined);
    void shareOf(info, tab).then((share) => chrome.storage.session.set({ [SHARE_KEY]: { ...share, at: Date.now() } })).catch(() => undefined);
});
