// What the relay told this backend about itself in relay_hello, for the status the web app shows (backend_status).

/** The relay's version as its last relay_hello said; '' before the first one and for a relay before 1.1.0. */
export const relayInfo = { version: '', /** It passes calls of voice assistants on (remote-mcp.ts). */ assistants: false };

/** A version of the form `1.2.3` (optionally with `-beta.1` and the like) from a frame, or '' for anything else. */
export function cleanRelayVersion(v: unknown): string {
    return typeof v === 'string' && v.length <= 40 && /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(v) ? v : '';
}

/**
 * The version a relay should be updated to: the newest of `wanted` if the relay is older by major.minor (a patch behind
 * is no reason, as on the status page), otherwise ''. A relay without a version is from before 1.1.0.
 */
export function relayUpdateTo(relay: string, wanted: string[]): string {
    const rank = (v: string) => { const m = /^(\d+)\.(\d+)/.exec(v); return m ? Number(m[1]) * 1e6 + Number(m[2]) : -1; };
    const newest = wanted.reduce((a, b) => (rank(b) > rank(a) ? b : a), '');
    return rank(newest) > rank(relay || '1.0.0') ? newest : '';
}
