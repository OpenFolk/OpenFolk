// The relay's security headers: the web app under its strict policy, which frames only its own files and blob:; the
// frame of a bot's HTML page (webapp/html-frame.html) under its own looser policy, framable by the app only.
//   node relay/src/security-headers.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startRelay } from './relay.ts';
import { parseWakeConfig } from './wakeup.ts';

let failed = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`);
    if (!ok) failed++;
};

const relay = await startRelay({
    port: 0, host: '127.0.0.1', clientToken: 'client-token-0123456789', agentToken: 'agent-token-0123456789ab',
    dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-headers-')), wake: parseWakeConfig({}), log: () => undefined,
});
const base = `http://127.0.0.1:${relay.port}`;

const app = await fetch(`${base}/`);
const appCsp = app.headers.get('content-security-policy') ?? '';
check('the app frames its own files, blob: and pages over https (a bot\'s dashboard), no plain http', appCsp.includes("frame-src 'self' blob: https:;") && appCsp.includes("script-src 'self';"), appCsp);
check('the app itself may not be framed', appCsp.includes("frame-ancestors 'none'") && app.headers.get('x-frame-options') === 'DENY');

const frame = await fetch(`${base}/html-frame.html`);
const frameCsp = frame.headers.get('content-security-policy') ?? '';
const framePage = await frame.text();
check('the frame page is served', frame.status === 200 && framePage.includes('openfolk-html-frame-ready'), frame.status);
check('… with its own policy: inline scripts and styles run', frameCsp.includes("script-src 'unsafe-inline'") && frameCsp.includes("style-src 'unsafe-inline'"), frameCsp);
check('… framable by the app only, no X-Frame-Options against it', frameCsp.includes("frame-ancestors 'self'") && frame.headers.get('x-frame-options') === null);
check('… no connections of its own to the relay', !frameCsp.includes('connect-src') && frameCsp.startsWith("default-src 'none'"), frameCsp);
// the mobile apps serve the web app without headers: the page carries the same policy itself (frame-ancestors is the headers')
const meta = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(framePage)?.[1] ?? '';
check('… and the page says the same policy itself', meta !== '' && meta === frameCsp.replace(" frame-ancestors 'self';", ''), meta);

await relay.close();
if (failed) process.exit(1);
console.log('all tests passed');
