// A bot's dashboard: which addresses count, and the link the app opens, with and without the one-time sign-in.
//   node local/src/bot-dashboard.test.ts
import crypto from 'node:crypto';
import { DASHBOARD_TOKEN_SECONDS, cleanDashboard, dashboardLink, dashboardToken } from './bot-dashboard.ts';

let failed = 0;
const check = (name: string, ok: boolean, detail: unknown = '') => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || !detail ? '' : `: ${JSON.stringify(detail)}`}`); if (!ok) failed++; };

// ------------------------------------------------------------------ The address
check('an https address stays', cleanDashboard(' https://cockpit.example.org/reports?year=2026 ') === 'https://cockpit.example.org/reports?year=2026');
check('a bare host gets its slash', cleanDashboard('https://cockpit.example.org') === 'https://cockpit.example.org/');
check('the fragment goes', cleanDashboard('https://cockpit.example.org/#top') === 'https://cockpit.example.org/');
for (const bad of ['', 'cockpit.example.org', 'http://cockpit.example.org/', 'http://demo.localhost/', 'javascript:alert(1)', 'file:///c:/x.html', 'https://user:pw@cockpit.example.org/', 'dist'])
    check(`refused: ${bad || '(empty)'}`, cleanDashboard(bad) === '');

// ------------------------------------------------------------------ The link
const secret = 'k'.repeat(40);
const now = Date.UTC(2027, 0, 15, 12, 0, 0);
const jti = 'ab'.repeat(16);

const plain = dashboardLink('https://cockpit.example.org/reports', undefined, { frame: true, now });
check('without a secret: the address as it is, not signed in', plain?.url === 'https://cockpit.example.org/reports' && plain.signedIn === false, plain);
check('a secret under 32 characters counts as none', dashboardLink('https://cockpit.example.org/', 'short', { frame: true, now })?.signedIn === false);
check('no address, no link', dashboardLink('http://cockpit.example.org/', secret, { frame: true, now }) === null);

const signed = dashboardLink('https://cockpit.example.org:8443/reports?year=2026', secret, { frame: true, now, jti });
const url = new URL(signed?.url ?? 'https://x.invalid/');
check('with a secret: through the sign-in of the dashboard', signed?.signedIn === true && url.origin === 'https://cockpit.example.org:8443' && url.pathname === '/login/sso', signed?.url);
check('… on to the page that was named', url.searchParams.get('to') === '/reports?year=2026', url.searchParams.get('to'));
check('… with the cookie for the app\'s frame', url.searchParams.get('frame') === '1');

const token = url.searchParams.get('token') ?? '';
const [payload, signature] = token.split('.');
const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { aud: string; exp: number; jti: string };
check('the token names the host with its port', claims.aud === 'cockpit.example.org:8443', claims);
check('… lives a minute', claims.exp === Math.floor(now / 1000) + DASHBOARD_TOKEN_SECONDS && DASHBOARD_TOKEN_SECONDS <= 120, claims);
check('… and carries an id of 32 hex characters', claims.jti === jti && /^[a-f0-9]{32}$/.test(claims.jti));
check('signed with HMAC-SHA256 over "sso1." and the payload', signature === crypto.createHmac('sha256', secret).update(`sso1.${payload}`).digest('base64url'));
check('only base64url in the token', /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token), token);
check('the secret is not in the link', !(signed?.url ?? '').includes(secret));

const start = new URL(dashboardLink('https://cockpit.example.org/', secret, { frame: false, now })?.url ?? 'https://x.invalid/');
check('the start page needs no target', !start.searchParams.has('to'));
check('for the device\'s own browser: no frame cookie', !start.searchParams.has('frame'));

const a = dashboardToken('cockpit.example.org', secret, now);
const b = dashboardToken('cockpit.example.org', secret, now);
check('every token has an id of its own', a !== b);

process.exit(failed ? 1 : 0);
