// The logo of a website for a vault entry (vault.ts): the page's own icon (apple-touch-icon first, it is the largest,
// then the icons its head names, then /favicon.ico), fetched by the backend and kept as a small data URL, so the app
// shows it without asking the website or a favicon service each time.

const TIMEOUT_MS = 6000;
const PAGE_MAX = 512 * 1024;
const ICON_MAX = 96 * 1024;
const IMAGE = /^image\/(png|x-icon|vnd\.microsoft\.icon|svg\+xml|jpeg|gif|webp)$/;

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

/** The body of a response up to `max` bytes; null beyond that. */
async function limited(r: Response, max: number): Promise<Buffer | null> {
    const length = Number(r.headers.get('content-length') ?? 0);
    if (length > max) return null;
    const data = Buffer.from(await r.arrayBuffer());
    return data.length > max ? null : data;
}

/** The icons a page's head names, the most suitable first: apple-touch-icon, then the largest by `sizes`, svg last. */
export function iconLinks(html: string, base: string): string[] {
    const found: { href: string; rank: number }[] = [];
    for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
        const attr = (n: string) => new RegExp(`\\b${n}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag)?.slice(2).find((x) => x !== undefined) ?? '';
        const rel = attr('rel').toLowerCase();
        if (!/\bicon\b|apple-touch-icon/.test(rel) || /mask-icon/.test(rel)) continue;
        const href = attr('href');
        if (!href || href.startsWith('data:')) continue;
        const size = Math.max(0, ...attr('sizes').split(/\s+/).map((s) => Number(s.split('x')[0]) || 0));
        const svg = /\.svg(\?|$)/i.test(href) || /svg/i.test(attr('type'));
        const rank = rel.includes('apple-touch-icon') ? 1000 : svg ? 10 : 100 + Math.min(size, 512);
        try {
            found.push({ href: new URL(href, base).toString(), rank });
        } catch { /* no address */ }
    }
    return found.sort((a, b) => b.rank - a.rank).map((x) => x.href);
}

/** The type of an icon by its bytes, where the server says nothing useful. */
function sniff(data: Buffer): string {
    if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
    if (data.subarray(0, 4).equals(Buffer.from([0, 0, 1, 0]))) return 'image/x-icon';
    if (data[0] === 0xff && data[1] === 0xd8) return 'image/jpeg';
    if (data.subarray(0, 4).toString('latin1') === 'GIF8') return 'image/gif';
    if (data.subarray(0, 4).toString('latin1') === 'RIFF' && data.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
    if (/^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(data.subarray(0, 300).toString('utf8'))) return 'image/svg+xml';
    return '';
}

async function image(url: string, get: Fetcher): Promise<string | null> {
    try {
        const r = await get(url, { redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (!r.ok) return null;
        const data = await limited(r, ICON_MAX);
        if (!data?.length) return null;
        const said = (r.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
        const type = IMAGE.test(said) ? said : sniff(data);
        if (!IMAGE.test(type)) return null;
        // an SVG with a script stays out (shown as an <img> it would not run, but it is kept and synced)
        if (type === 'image/svg+xml' && /<script|\son[a-z]+\s*=|javascript:/i.test(data.toString('utf8'))) return null;
        return `data:${type === 'image/vnd.microsoft.icon' ? 'image/x-icon' : type};base64,${data.toString('base64')}`;
    } catch {
        return null;
    }
}

/** The website's logo as a data URL, or null when it has none the backend can fetch. */
export async function fetchFavicon(site: string, get: Fetcher = fetch): Promise<string | null> {
    let page: URL;
    try {
        page = new URL(site);
    } catch {
        return null;
    }
    if (!/^https?:$/.test(page.protocol)) return null;
    const tried = new Set<string>();
    const attempt = async (url: string) => {
        if (tried.has(url)) return null;
        tried.add(url);
        return image(url, get);
    };
    try {
        const r = await get(page.toString(), { redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: 'text/html' } });
        const html = r.ok ? (await limited(r, PAGE_MAX))?.toString('utf8') ?? '' : '';
        for (const href of iconLinks(html, r.url || page.toString()).slice(0, 4)) {
            const icon = await attempt(href);
            if (icon) return icon;
        }
    } catch { /* no page: the usual places below */ }
    for (const p of ['/apple-touch-icon.png', '/favicon.ico']) {
        const icon = await attempt(new URL(p, page.origin).toString());
        if (icon) return icon;
    }
    return null;
}
