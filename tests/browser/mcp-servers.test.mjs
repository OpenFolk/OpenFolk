// Setup › AI › Claude › Change: the MCP servers of a machine (mcp-servers.js, #122): asked for when the dialog opens,
// their state, adding by name and address, signing in with the page and the pasted address, signing out, removing.
import { onDialog } from './harness.mjs';

const SETTINGS = {
    claudeAuth: 'subscription', claudeFallback: 'limit', claudeKeyBudgetUsd: 0, engineAuth: {}, disabledEngines: [], shutdown: true, shutdownDelaySeconds: 60, afterWake: 'ifIdle', afterWakeSeconds: 300,
    afterWakeWaitMinutes: 60, idleMinutes: 15, handoverIde: true, handoverTerminal: true, voiceModel: '', voiceDevice: 'auto', voicePreload: true, gitPushUser: '', gitPushHost: '',
};
const FAKE = 'https://mcp.example.com/mcp';

export default async function ({ start, check }) {
    const h = await start({ online: ['desk'] });
    const p = h.page;
    const sent = () => h.sent.filter((f) => f.type === 'mcp_servers');
    const settings = () => h.push({
        type: 'machine_settings', machine: 'desk', anthropicKey: false, gitPushToken: false, engineKeys: { codex: false, cursor: false, copilot: false, antigravity: false }, shutdownMethod: 'script',
        offers: { shutdown: true, ide: true, terminal: true, voice: true }, settings: SETTINGS,
    });
    const push = async (state) => { await h.push({ type: 'mcp_servers', machine: 'desk', state }); await h.wait(60); };
    await settings();
    await h.push({ type: 'setup_status', machine: 'desk', relay: 'embedded', container: false, engines: { claude: 'ready', codex: 'ready', cursor: 'missing', copilot: 'ready', antigravity: 'ready', opencode: 'ready' } });
    await p.click('[data-tab=settings]');
    await h.wait(150);
    check('opening Setup alone asks no machine (each question starts a Claude Code)', sent().length === 0);
    await p.click('#settings-agents li[data-engine="claude"] .settings-engine-change');
    await h.wait(100);
    const box = '#settings-engine-form .mcp-servers';
    check('Claude\'s dialog asks once; hidden until the answer', sent().length === 1 && sent()[0].action === 'list' && await p.isHidden(box), sent());
    await h.push({ type: 'error', machine: 'desk', request: 'mcp_servers', message: 'unknown frame' });
    await h.wait(60);
    check('a backend that does not know it: still hidden, no message', await p.isHidden(box) && !(await p.$('.overlay.ask')));

    await push({ servers: [] });
    check('none yet: said so, with the button to add one', await p.isVisible(`${box} .mcp-none`) && await p.isVisible(`${box} .mcp-add-open`));
    await p.click(`${box} .mcp-add-open`);
    await p.fill(`${box} .mcp-name`, 'notion');
    await p.fill(`${box} .mcp-url`, FAKE);
    await settings();
    await h.wait(80);
    check('what was typed stays when the machine sends its settings again', (await p.inputValue(`${box} .mcp-name`)) === 'notion' && (await p.inputValue(`${box} .mcp-url`)) === FAKE);
    await p.click(`${box} .mcp-add-ok`);
    check('adding sends name and address', JSON.stringify(sent().at(-1)) === JSON.stringify({ ...sent().at(-1), action: 'add', name: 'notion', url: FAKE }), sent().at(-1));
    await push({ servers: [], busy: true });
    check('while it works: said so, the button rests', await p.isVisible(`${box} .mcp-busy`) && await p.isDisabled(`${box} .mcp-add-ok`));
    await push({ servers: [], error: 'The address has to start with https://' });
    check('refused: the reason, the form keeps what was typed', (await p.textContent(`${box} .mcp-error`)).includes('https://') && (await p.inputValue(`${box} .mcp-name`)) === 'notion');
    await push({ servers: [{ name: 'notion', status: 'needs-auth', url: FAKE }, { name: 'local', status: 'failed', error: '<b>refused</b>' }] });
    check('added: the form is gone, the server listed as not signed in', !(await p.$(`${box} .mcp-add`)) && (await p.textContent(`${box} [data-server=notion]`)).includes('Not signed in'));
    check('an error of a server is shown as text', (await p.textContent(`${box} [data-server=local]`)).includes('<b>refused</b>'));

    // ---- signing in
    await p.click(`${box} [data-server=notion] .mcp-sign-in`);
    check('signing in names the server', sent().at(-1).action === 'sign_in' && sent().at(-1).name === 'notion', sent().at(-1));
    const servers = [{ name: 'notion', status: 'needs-auth', url: FAKE }];
    await push({ servers, signIn: { name: 'notion', url: 'https://example.com/authorize?state=s' } });
    check('the page of the service as a link in a new tab', await p.$eval(`${box} .mcp-signin-link`, (a) => a.href === 'https://example.com/authorize?state=s' && a.target === '_blank' && a.rel.includes('noreferrer')));
    const back = 'http://localhost:4321/callback?code=c&state=s';
    await p.fill(`${box} .mcp-callback`, ` ${back} `);
    await p.click(`${box} .mcp-signin-finish`);
    check('the pasted address goes to the machine', sent().at(-1).action === 'callback' && sent().at(-1).callback === back, sent().at(-1));
    await push({ servers, signIn: { name: 'notion', url: 'javascript:alert(1)' } });
    check('an address that is no web page gets no link', !(await p.$(`${box} .mcp-signin-link`)));
    check('nothing runs over the edge on a phone', (await p.$$eval(`${box} button, ${box} input`, (n) => n.filter((x) => x.getBoundingClientRect().right > window.innerWidth).length)) === 0);

    await push({ servers: [{ name: 'notion', status: 'connected', url: FAKE, tools: 12 }] });
    check('signed in: connected with its tools, no form left', (await p.textContent(`${box} [data-server=notion] .mcp-status`)) === 'Connected · 12 tools' && !(await p.$(`${box} .mcp-signin`)));
    await p.click(`${box} [data-server=notion] .mcp-sign-out`);
    check('signing out names the server', sent().at(-1).action === 'sign_out' && sent().at(-1).name === 'notion');

    // ---- removing asks first
    let yes = false;
    await onDialog(p, (d) => (yes ? d.accept() : d.dismiss()));
    const before = sent().length;
    await p.click(`${box} [data-server=notion] .mcp-remove`);
    await h.wait(150);
    check('removing asks; "Cancel" keeps it', sent().length === before);
    yes = true;
    await p.click(`${box} [data-server=notion] .mcp-remove`);
    await h.wait(150);
    check('confirmed: removed', sent().at(-1).action === 'remove' && sent().at(-1).name === 'notion', sent().at(-1));
    check('no page errors', h.errors.length === 0, h.errors);
    await h.close();
}
