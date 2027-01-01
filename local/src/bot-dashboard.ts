// A bot's dashboard (wish of the user, 2026-12-30): a page on the net the app shows in a frame of its own, the part
// "Dashboard" of the tab "Tools". The bot only names the address (Bot.dashboard); the page comes straight from its
// server to the app, never through the backend or the relay. Where the folder's vault holds the secret of the
// dashboard's one-time sign-in (AUTH_SSO_SECRET, the same line the dashboard itself reads from that .env), the link
// carries a token that signs the user in: docs/internals/dashboard.md.

import crypto from 'node:crypto';

/** The variable of the folder's vault with the shared secret; the dashboard reads the same name. */
export const DASHBOARD_SECRET = 'AUTH_SSO_SECRET';
/** A token is made per opening and used at once; the dashboard takes none that lives longer than two minutes. */
export const DASHBOARD_TOKEN_SECONDS = 60;
const SECRET_MIN = 32;

/** The address as it is kept: https only (the app frames nothing else), without user info or fragment; '' for anything else. */
export function cleanDashboard(input: string): string {
    let url: URL;
    try {
        url = new URL(input.trim());
    } catch {
        return '';
    }
    if (url.protocol !== 'https:' || url.username || url.password || !url.hostname) return '';
    url.hash = '';
    return url.href;
}

/** `<payload>.<signature>`, both base64url: HMAC-SHA256 over "sso1." and the payload with the shared secret. */
export function dashboardToken(host: string, secret: string, now: number, jti = crypto.randomBytes(16).toString('hex')): string {
    const payload = Buffer.from(JSON.stringify({ aud: host, exp: Math.floor(now / 1000) + DASHBOARD_TOKEN_SECONDS, jti })).toString('base64url');
    return `${payload}.${crypto.createHmac('sha256', secret).update(`sso1.${payload}`).digest('base64url')}`;
}

/**
 * The address the app opens. With a secret it leads through the dashboard's sign-in and on to the page; `frame` asks
 * the dashboard for the cookie that works inside the app's frame, left out for the device's own browser.
 */
export function dashboardLink(dashboard: string, secret: string | undefined, opts: { frame: boolean; now?: number; jti?: string }): { url: string; signedIn: boolean } | null {
    const clean = cleanDashboard(dashboard);
    if (!clean) return null;
    if (!secret || secret.length < SECRET_MIN) return { url: clean, signedIn: false };
    const at = new URL(clean);
    const link = new URL('/login/sso', at.origin);
    link.searchParams.set('token', dashboardToken(at.host, secret, opts.now ?? Date.now(), opts.jti));
    if (at.pathname !== '/' || at.search) link.searchParams.set('to', at.pathname + at.search);
    if (opts.frame) link.searchParams.set('frame', '1');
    return { url: link.href, signedIn: true };
}
