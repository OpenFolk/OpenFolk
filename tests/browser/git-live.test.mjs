// The open changes follow at once (wish of the user, 2026-12-17): an open list of a bot asks for its changes again when
// the machine's git_status shows that bot's repos changed, not when nothing of it changed or the list is closed.
import { bot } from './harness.mjs';

const A = { name: 'skool', path: '', branch: 'main', ahead: 0, behind: 0, files: [{ path: 'a.txt', status: ' M' }], more: 0 };
const B = { ...A, files: [...A.files, { path: 'b.txt', status: '??' }] };

export default async function ({ start, check }) {
    let repos = [A];
    const h = await start({
        online: ['desk'],
        bots: [bot('skool', 'Skool Sven', { machine: 'desk' }), bot('mail', 'Mail Mia', { machine: 'desk' })],
        async onSend(f, push) {
            if (f.type === 'git_changes') await push({ type: 'git_changes', machine: 'desk', botId: f.botId, repos });
        },
    });
    const p = h.page;
    const asked = () => h.sent.filter((f) => f.type === 'git_changes').length;
    const rows = () => p.$$eval('#changes-list .git-file', (n) => n.length);

    await h.push({ type: 'git_status', machine: 'desk', status: { skool: [A] } });
    await p.setViewportSize({ width: 1200, height: 860 });
    await p.click('#chat-list li[data-chat="skool"]');
    await h.wait(300);
    await p.$eval('.pane:not([hidden]) [data-el=chat-git]', (b) => b.click());
    await h.wait(200);
    const first = asked();
    check('opened: asked once', first === 1, first);

    await h.push({ type: 'git_status', machine: 'desk', status: { skool: [A] } });
    await h.wait(100);
    check('the same status: not asked again', asked() === first, asked());

    await h.push({ type: 'git_status', machine: 'desk', status: { skool: [A], mail: [A] } });
    await h.wait(100);
    check('another bot changed: not asked again', asked() === first, asked());

    repos = [B];
    const before = await rows();
    await h.push({ type: 'git_status', machine: 'desk', status: { skool: [B], mail: [A] } });
    await h.wait(200);
    check('its repos changed: asked again, the list follows', asked() === first + 1 && (await rows()) > before, { asked: asked(), before, after: await rows() });

    await p.keyboard.press('Escape');
    await h.wait(100);
    await h.push({ type: 'git_status', machine: 'desk', status: { skool: [A], mail: [A] } });
    await h.wait(100);
    check('list closed: not asked', asked() === first + 1, asked());
}
