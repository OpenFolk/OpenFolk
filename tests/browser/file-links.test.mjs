// Paths of files in a bot's answer are links: inside its folder (relative or absolute, with or without a line), not
// URLs, paths outside the folder, bare names or code blocks. A click opens the bot's tree with the file's folders
// unfolded and the file on its page.
import { bot } from './harness.mjs';

const TEXT = 'Changed `webapp/js/chats.js` and C:/www/skool/local/src/files.ts:12.\n\n'
    + 'Not: https://example.com/a/b.js, C:/other/x.ts, Node.js, `chats.js`, ../up/x.ts\n\n```\nsrc/in-block.ts\n```';

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('skool', 'Skool Sven', { folder: 'C:/www/skool' })],
        history: { skool: [{ id: 'a1', role: 'assistant', botId: 'skool', text: TEXT, ts: new Date().toISOString() }] },
        context: { isMobile: false, hasTouch: false },
        onSend: async (f, push) => {
            if (f.type === 'files_list') await push({ type: 'files_listed', botId: f.botId, path: f.path, entries: [] });
        },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1440, height: 800 });
    await h.wait(200);
    await h.openChat('Skool');
    await h.wait(300);
    const links = await p.$$eval('.pane:not([hidden]) .bubble .content a.file-link', (a) => a.map((x) => x.textContent));
    check('only the two paths inside the folder are links', JSON.stringify(links) === JSON.stringify(['webapp/js/chats.js', 'C:/www/skool/local/src/files.ts:12']), links);
    await p.click('.pane:not([hidden]) a.file-link >> nth=1');
    await h.wait(300);
    const lists = h.sent.filter((f) => f.type === 'files_list').map((f) => f.path).sort();
    const read = h.sent.find((f) => f.type === 'file_read');
    check('a click: the tree unfolds the file\'s folders', ['', 'local', 'local/src'].every((d) => lists.includes(d)), lists);
    check('… and the file opens (without the line)', read && read.botId === 'skool' && read.path === 'local/src/files.ts', read);
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
