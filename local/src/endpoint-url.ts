// The address of an OpenAI-compatible endpoint of the user's own (machine setting `endpointUrl`), checked where it is
// saved. Apart from endpoint.ts, because machine-settings.ts cleans its fields with it.

/** Names and addresses inside the machine, the home network, a container network or a tailnet. */
const PRIVATE_HOST = /^(localhost|[^.:]+|.+\.(localhost|local|lan|internal|home\.arpa|ts\.net)|127(\.\d+){3}|10(\.\d+){3}|192\.168(\.\d+){2}|172\.(1[6-9]|2\d|3[01])(\.\d+){2}|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])(\.\d+){2}|\[::1\]|\[f[cd][0-9a-f:]+\])$/i;

/**
 * The base address as it is stored, '' for one that cannot be used. The key and every message go there, so plain http
 * only reaches a private host. What people paste is often the address of one call: its path goes.
 */
export function cleanEndpointUrl(given: string): string {
    let u: URL;
    try {
        u = new URL(given.trim());
    } catch {
        return '';
    }
    if (u.username || u.password || u.search || u.hash) return '';
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && PRIVATE_HOST.test(u.hostname))) return '';
    return u.origin + u.pathname.replace(/\/+$/, '').replace(/\/(chat\/completions|completions|models|responses)$/i, '').replace(/\/+$/, '');
}

/** Whether two addresses are the same server: a stored key stays only with its own. */
export function sameServer(a: string, b: string): boolean {
    try {
        return new URL(a).origin === new URL(b).origin;
    } catch {
        return a === b;
    }
}
