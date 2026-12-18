// Claude SDK features in the app: a subagent's progress line in its tool row, rewinding the files to before one of the
// user's messages (preview, question, run) and the context in detail with its MCP servers (wish of the user, 2026-12-12).
import { bot } from './harness.mjs';

const history = {
    pdf: [
        { id: 'u1', role: 'user', from: 'me', text: 'Please fix the login', ts: '2026-12-12T08:00:00Z' },
        { id: 'a1', role: 'assistant', botId: 'pdf', text: 'Fixed.', ts: '2026-12-12T08:01:00Z' },
    ],
};

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('pdf', 'PDF-Reader')], history, recordDialogs: true,
        onSend: (f, push) => {
            if (f.type === 'rewind_files') {
                push({ type: 'rewind_result', chatId: f.chatId, entryId: f.entryId, dryRun: f.dryRun, result: f.dryRun
                    ? { canRewind: true, files: ['src/login.ts', 'src/auth.ts'], insertions: 12, deletions: 4 }
                    : { canRewind: true, files: ['src/login.ts', 'src/auth.ts'] } });
            }
            if (f.type === 'context_detail' || f.type === 'mcp_toggle') {
                const off = f.type === 'mcp_toggle' && !f.on;
                push({ type: 'context_detail', chatId: f.chatId, detail: {
                    totalTokens: 30000, maxTokens: 200000,
                    categories: [{ name: 'Messages', tokens: 21000, kind: 'used' }, { name: 'MCP tools', tokens: 9000, kind: 'used' }, { name: 'Free space', tokens: 170000, kind: 'free' }],
                    mcp: [{ name: 'playwright', status: 'connected', tokens: 8000, ...(off ? { off: true } : {}) }, { name: 'hub', status: 'failed', tokens: 0, error: 'refused' }],
                } });
            }
        },
    });
    const p = h.page;
    await h.openChat('PDF');
    await h.wait(200);

    // progress: the running Agent call's row says what its subagent does now
    await h.push({ type: 'state', botId: 'pdf', chatId: 'pdf', state: 'thinking' });
    await h.push({ type: 'tool', chatId: 'pdf', botId: 'pdf', tool: { id: 't1', name: 'Agent', summary: 'Check the login' } });
    await h.push({ type: 'tool_progress', chatId: 'pdf', botId: 'pdf', id: 't1', summary: 'Reading auth.ts' });
    await h.wait(150);
    const line = await p.locator('.pane:not([hidden]) details.tool.running .progress').textContent().catch(() => '');
    check('the running tool row shows the progress line', line === 'Reading auth.ts', line);
    await h.push({ type: 'tool_result', chatId: 'pdf', botId: 'pdf', id: 't1', ok: true, result: 'done', durationMs: 3000 });
    await h.wait(150);
    check('the finished row drops it', (await p.locator('.pane:not([hidden]) details.tool .progress').count()) === 0);

    // rewind: only in the menu of the user's own message
    const menu = () => p.evaluate(() => [...document.querySelectorAll('#message-menu button')].map((b) => b.textContent).join('|'));
    await p.click('.bubble[data-eid="a1"] .more');
    check('a bot\'s answer has no rewind', !(await menu()).includes('Rewind files'), await menu());
    await p.keyboard.press('Escape');
    await p.click('.bubble[data-eid="u1"] .more');
    check('the user\'s message offers the rewind', (await menu()).includes('Rewind files to before this'), await menu());
    await p.locator('#message-menu button', { hasText: 'Rewind files' }).click();
    await h.wait(400);
    const asked = h.sent.filter((f) => f.type === 'rewind_files');
    check('first a preview, then the rewind after the question', asked.length === 2 && asked[0].dryRun === true && asked[1].dryRun === false && asked[1].entryId === 'u1', asked);
    const said = await p.evaluate(() => window.__dialogs || []);
    check('the question names the files and lines', /2 file\(s\).*\+12 \/ −4/.test(said[0] || '') && said[0].includes('src/login.ts'), said);

    // context in detail: from the ring's menu, with the MCP servers
    await h.push({ type: 'context', botId: 'pdf', tokens: 30000, max: 200000 });
    await h.wait(100);
    await p.click('.pane:not([hidden]) [data-el=context-ring]');
    await h.wait(100);
    await p.click('.pane:not([hidden]) [data-el=header-menu] [data-action=context_detail]');
    await h.wait(250);
    const rows = await p.locator('.overlay.ask .context-row .context-name').allTextContents();
    check('the categories, used first', rows.join('|') === 'Messages|MCP tools|Free space', rows);
    const servers = await p.locator('.overlay.ask .context-server b').allTextContents();
    check('the MCP servers', servers.join('|') === 'playwright|hub', servers);
    const help = await p.locator('.overlay.ask .context-help p b').allTextContents();
    check('below: what the buttons do, "Compact" included', help.join('|') === 'Compact|Handover|Clear|Details', help);
    check('a failed server offers a reconnect', (await p.locator('.overlay.ask .context-server', { hasText: 'hub' }).locator('button', { hasText: 'Reconnect' }).count()) === 1);
    await p.locator('.overlay.ask .context-server', { hasText: 'playwright' }).locator('input.switch').click();
    await h.wait(250);
    check('switching a server off sends mcp_toggle', h.sent.some((f) => f.type === 'mcp_toggle' && f.server === 'playwright' && f.on === false));
    check('… and shows it off', !(await p.locator('.overlay.ask .context-server', { hasText: 'playwright' }).locator('input.switch').isChecked()));
    check('no page errors', h.errors.length === 0, h.errors);
}
