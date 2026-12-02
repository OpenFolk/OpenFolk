// The badge of a bot's open changes (its head, the tab "Open" of the chat menu, its row in the list) counts the changed
// files, and one more when the backend of its machine runs from its repo and waits for a restart.
import { bot } from './harness.mjs';

const REPO = { name: 'web', path: '', branch: 'main', ahead: 0, behind: 0, files: [{ status: ' M', path: 'a.ts' }, { status: '??', path: 'b.ts' }, { status: ' M', path: 'c.ts' }], more: 0 };

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('skool', 'Skool Sven')], context: { isMobile: false, hasTouch: false } });
    const p = h.page;
    await p.setViewportSize({ width: 1300, height: 800 });
    await h.openChat('Skool');
    await h.push({ type: 'git_status', machine: 'desk', status: { skool: [REPO] } });
    await h.wait(200);
    const head = () => p.$eval('.pane:not([hidden]) [data-el=chat-git] .badge', (b) => (b.hidden ? '' : b.textContent));
    const row = () => p.$eval('#chat-list li[data-chat="skool"] .git-badge span', (s) => s.textContent);
    check('three changed files: 3 in the head and in the list', (await head()) === '3' && (await row()) === '3', [await head(), await row()]);
    check('… and named so', (await p.$eval('.pane:not([hidden]) [data-el=chat-git]', (b) => b.dataset.tipText || b.title)) === '3 files');
    await h.push({ type: 'git_status', machine: 'desk', status: { skool: [{ ...REPO, backend: true }] } });
    await h.push({ type: 'backend_status', machine: 'desk', since: new Date().toISOString(), changed: ['local/src/agent.ts'] });
    await h.wait(200);
    check('its backend waits for a restart: one more', (await head()) === '4', await head());
    await p.click('.pane:not([hidden]) [data-el=chat-menu]');
    await h.wait(200);
    check('the tab "Open" of the chat menu shows the same', (await p.$eval('#side-tabs [data-side=changes] > .badge', (b) => b.textContent)) === '4');
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
