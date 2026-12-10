// The sign-in a real Claude Code CLI reports for the environment and settings the backend gives it, on the machine
// owner's API key; for 'main' and for a demo account of the stores' reviewers (its own Claude folder):
//   node local/src/auth-cli.test.ts
// Starts the CLI of the installed SDK up to its init message, with a dummy key; nothing reaches the API.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { query } from '@anthropic-ai/claude-agent-sdk';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-auth-cli-'));
process.env.DATA_DIR = dir;
process.env.ROUTINES_FILE ??= 'off';
process.env.ALLOWED_ROOTS = dir;
fs.writeFileSync(path.join(dir, 'machine-settings.json'), JSON.stringify({ claudeAuth: 'apikey' }));
fs.writeFileSync(path.join(dir, 'anthropic-key'), 'sk-ant-api03-openfolk-test-dummy');
// A key in the backend's environment must neither count nor change what the CLI reports
process.env.ANTHROPIC_API_KEY = 'sk-from-env';
delete process.env.CLAUDE_CONFIG_DIR;
delete process.env.ELECTRON_RUN_AS_NODE;

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ' ' + JSON.stringify(info)}`); if (!ok) failures++; };

const { inAccount } = await import('./store.ts');
const { setPeople } = await import('./people.ts');
const { checkSignIn } = await import('./auth.ts');
const home = await import('./engine-home.ts');

/** apiKeySource of the CLI's init message for the account. */
async function reportedSource(account: string): Promise<string> {
    const { env, settings, auth } = inAccount(account, () => ({ env: home.claudeEnv(), settings: home.claudeSettings(), auth: home.accountAuth() }));
    if (auth !== 'apikey') return `auth=${auth}`;
    const q = query({ prompt: 'hi', options: { env, settings, settingSources: [], cwd: dir, maxTurns: 1, model: 'haiku' } });
    try {
        for await (const m of q) if (m.type === 'system' && m.subtype === 'init') return m.apiKeySource;
        return 'no init';
    } finally { q.close(); }
}

setPeople([{ id: 'apple-review', name: 'Apple Review', admin: false, reach: 'admins', demo: true }]);
inAccount('main', () => {}); // main exists before the demo account, as on a machine
const main = await reportedSource('main');
check('main on the API key: the CLI reports the helper', main === 'apiKeyHelper' && checkSignIn('apikey', main) === null, main);
const demo = await reportedSource('apple-review');
check('demo account on the owner\'s key: the CLI reports the helper', demo === 'apiKeyHelper' && checkSignIn('apikey', demo) === null, demo);

setPeople([]);
// the CLI may still hold its working folder for a moment (Windows)
try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* left to the temp folder */ }
if (failures) { console.log(`\n${failures} failed`); process.exit(1); }
console.log('\nall passed');
process.exit(0);
