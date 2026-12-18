// Installing a bot from an agent package: the page asks for the address, the backend's preview shows what the
// package brings and may do (the package's texts as text, never as HTML), the secrets are password fields that are
// empty again once sent, an approval looser than the package's is not offered, MCP servers go only when ticked, and
// the installed bot's chat opens. A refused manifest names its errors.
import { bot } from './harness.mjs';

const URL = 'https://git.example.com/flowdesk/support.git';
const preview = {
    stagingId: '0123456789abcdef', id: 'flowdesk/support', url: URL, ref: 'v1.0.0', commit: 'abcdef1234567', tags: ['v1.0.0'],
    name: 'Susanne', area: 'Support', role: 'Answers tickets', tone: 'Be kind. <img src=x onerror="window.__pwned=1">', avatar: '', homepage: 'https://example.org/susanne',
    publisher: { name: 'Partner Community', url: 'https://partner.example.org' }, author: { name: 'Flowdesk GmbH' }, license: 'MIT',
    engines: { recommended: 'claude', supported: ['claude', 'codex'] }, approval: 'write', approvalDefault: 'write', foreign: true,
    knowledge: [{ name: 'eskalation', description: 'When to escalate', type: 'workstyle', text: 'After two days.' }],
    routines: [{ name: 'Morgenrunde', cron: '0 8 * * 1-5', prompt: 'Check tickets.' }],
    secrets: [{ name: 'ZAMMAD_TOKEN', title: 'Zammad', label: 'API-Token', required: true, secret: true }, { name: 'ZAMMAD_HOST', label: 'Host', required: true, secret: false, exists: true }],
    skills: [{ name: 'triage', description: 'Sorts tickets', files: ['SKILL.md'], declared: true }],
    mcp: [{ name: 'zammad', summary: 'npx -y zammad-mcp', secrets: ['ZAMMAD_TOKEN'] }, { name: 'docs', summary: 'http https://mcp.example.org', secrets: [] }],
    permissions: { shell: true, network: ['*.zammad.com'] }, activeConfig: ['.claude/settings.json'], installScripts: ['package.json: postinstall: node x.js'],
    setup: 'Ask for the ticket system.', folder: 'C:/www/support',
};

export default async function ({ start, check }) {
    let answer = { ok: false, message: 'openfolk-agent.json is not valid', errors: ['routines.0.cron: cron with 5 fields'] };
    const h = await start({
        online: ['desk'],
        bots: [bot('pdf', 'PDF-Reader', { machine: 'desk' })],
        async onSend(f, push) {
            if (f.type === 'package_preview') await push({ type: 'package_previewed', machine: 'desk', url: f.url, ...answer });
            if (f.type === 'package_install') await push({ type: 'package_installed', machine: 'desk', stagingId: f.install.stagingId, ok: true, botId: 'pdf', todo: ['ZAMMAD_HOST'] });
        },
    });
    const p = h.page;

    // no button leads here any more (wish of the user, 2026-12-15: agents come through the marketplace); the page stays for it
    await p.evaluate(() => openEditor(null));
    await h.wait(150);
    check('a new bot offers no "Install from a package"', !(await p.isVisible('#editor-from-package')));
    await p.evaluate(() => { closeDialog(document.getElementById('editor')); openPackagePage(); });
    await h.wait(150);
    check('the package page opens', await p.isVisible('#package') && !(await p.isVisible('#editor')));

    await p.fill('#package-url', 'http://insecure.example.com/x');
    await p.click('#package-fetch');
    await h.wait(100);
    check('only https addresses are fetched', !h.sent.some((f) => f.type === 'package_preview') && await p.isVisible('#package-error'));

    await p.fill('#package-url', URL);
    await p.click('#package-fetch');
    await h.wait(300);
    const asked = h.sent.find((f) => f.type === 'package_preview');
    check('the preview is asked of the machine', asked && asked.url === URL && !asked.token, asked);
    check('a refused manifest names its errors', (await p.textContent('#package-errors')).includes('routines.0.cron'));

    answer = { ok: true, preview };
    await p.click('#package-fetch');
    await h.wait(300);
    check('the preview shows name, publisher, author and version', await p.isVisible('#package-preview')
        && (await p.textContent('#package-head')).includes('Partner Community') && (await p.textContent('#package-head')).includes('Flowdesk GmbH') && (await p.textContent('#package-head')).includes('v1.0.0'));
    check('a foreign source is marked as not checked', await p.isVisible('#package-foreign'));
    const body = await p.textContent('#package-body');
    check('working instructions, routines (paused), skills, MCP, put-aside files are shown', ['Be kind.', 'Morgenrunde', 'triage', 'npx -y zammad-mcp', '.claude/settings.json', 'postinstall'].every((x) => body.includes(x)), body);
    check('the package\'s text stays text', !(await p.evaluate(() => Boolean(window.__pwned))) && (await p.locator('#package-body img').count()) === 0);
    const options = await p.$$eval('#package-approval option', (os) => os.map((o) => /** @type {HTMLOptionElement} */ (o).value));
    check('no approval looser than the package asks', options.join() === 'write,read' && (await p.inputValue('#package-approval')) === 'write', options);
    check('a secret is a password field, a user name or host is not', (await p.getAttribute('#package-secrets input[data-secret="ZAMMAD_TOKEN"]', 'type')) === 'password'
        && (await p.getAttribute('#package-secrets input[data-secret="ZAMMAD_HOST"]', 'type')) === 'text');
    check('the measurement is off by default', !(await p.isChecked('#package-measure')));

    await p.fill('#package-secrets input[data-secret="ZAMMAD_TOKEN"]', 'tok-secret-value');
    await p.check('#package-secrets input[data-share="ZAMMAD_HOST"]');
    await p.check('#package-body input[data-mcp][value="zammad"]');
    await p.click('#package-install');
    await h.wait(300);
    const install = h.sent.find((f) => f.type === 'package_install');
    check('installed with the secret, the shared entry and only the ticked server', install && install.install.stagingId === preview.stagingId && install.install.secrets.ZAMMAD_TOKEN === 'tok-secret-value'
        && install.install.share.join() === 'ZAMMAD_HOST' && install.install.mcp.join() === 'zammad' && install.install.approval === 'write', install);
    check('no measurement consent was sent', !h.sent.some((f) => f.type === 'package_telemetry'));
    check('the page closed and no secret stays in a field', !(await p.isVisible('#package'))
        && (await p.$$eval('#package input', (is) => is.every((i) => !/** @type {HTMLInputElement} */ (i).value.includes('tok-secret')))));
    check('the installed bot\'s chat opens', (await p.evaluate(() => activePane().chatId)) === 'pdf');
    await h.close();
}
