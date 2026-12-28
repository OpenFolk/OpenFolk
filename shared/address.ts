// Addresses of people for chats across relays: handle@domain. The domain is the public host name of the person's
// relay, or a domain that points to it (https://<domain>/.well-known/openfolk). The handle is unique on its relay.
// No IP addresses: an address is something to pass on, and a relay behind an IP has no certificate to prove itself.

export interface Address {
    handle: string;
    /** Lower case, with the port if the relay has one. */
    domain: string;
}

const HANDLE = /^[a-z0-9](?:[a-z0-9._-]{0,30}[a-z0-9])?$/;
const LABEL = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const DOMAIN = new RegExp(`^(?:${LABEL}\\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?(?::\\d{1,5})?$`);
const LOOSE = /^[a-z0-9.-]{1,253}(?::\d{1,5})?$/;
/** Names that never leave a network of one's own. */
const LOCAL_ENDINGS = ['.local', '.internal', '.lan', '.home', '.localhost', '.test', '.invalid'];

export const isHandle = (x: unknown): x is string => typeof x === 'string' && HANDLE.test(x);

/** A host name others can reach: a domain with a dot, no IP address, no name of a local network. */
export function isPublicHost(host: string): boolean {
    const h = host.toLowerCase();
    return h.length <= 259 && DOMAIN.test(h) && !LOCAL_ENDINGS.some((e) => h.split(':')[0].endsWith(e));
}

/** `loose` (tests): any host with a port, also 127.0.0.1. */
export function parseAddress(text: string, loose = false): Address | null {
    const parts = text.trim().toLowerCase().split('@');
    if (parts.length !== 2) return null;
    const [handle, domain] = parts;
    if (!isHandle(handle)) return null;
    if (loose ? !LOOSE.test(domain) : !isPublicHost(domain)) return null;
    return { handle, domain };
}

export const formatAddress = (a: Address): string => `${a.handle}@${a.domain}`;

/** A handle out of a name: umlauts spelled out, everything else that is no letter or digit becomes a hyphen. */
export function handleFrom(name: string): string {
    return name.toLowerCase()
        .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 32).replace(/-+$/, '') || 'user';
}

/** A person chat with someone on another relay: 'p:<handle>@<domain>'. Account ids never contain an '@'. */
export const isRemotePerson = (chatId: string): boolean => chatId.startsWith('p:') && chatId.includes('@');

/**
 * What someone pastes to add a contact: an address, or the link of a relay's contact page
 * (https://<host>/u/<handle>#k=<fingerprint>). The fingerprint travels in the fragment, which the relay never sees; a
 * damaged one makes the link invalid, or a contact would pass as added by link without having been checked.
 */
export function parseContactLink(text: string, loose = false): { address: string; fingerprint?: string } | null {
    const t = text.trim();
    if (!/^https?:\/\//i.test(t)) {
        const a = parseAddress(t, loose);
        return a ? { address: formatAddress(a) } : null;
    }
    let url: URL;
    let handle: string;
    try {
        url = new URL(t);
        handle = decodeURIComponent(/^\/u\/([^/]+)\/?$/.exec(url.pathname)?.[1] ?? '');
    } catch {
        return null;
    }
    if (url.protocol !== 'https:' && !loose) return null;
    const a = parseAddress(`${handle}@${url.host}`, loose);
    if (!a) return null;
    if (!url.hash) return { address: formatAddress(a) };
    const k = /^#k=([A-Za-z0-9_-]{16,64})$/.exec(url.hash);
    return k ? { address: formatAddress(a), fingerprint: k[1] } : null;
}
