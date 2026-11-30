// The gate's rules per provider (plan §2 and Carlo's analysis §3a): which request reads, changes, orders something that
// costs, or deletes. A path the table does not know: GET reads, DELETE deletes, anything else is "unknown" and always
// asks. Paths are relative to the target's API address (Hetzner: https://api.hetzner.cloud/v1 + /servers).

import type { HostingProvider } from '../../shared/protocol.ts';

export type RequestClass = 'read' | 'change' | 'paid' | 'delete' | 'unknown';

/** What a paid request orders, for the order log; `create` false for actions on something that exists. */
export interface PaidWhat {
    resource: string;
    create: boolean;
}

const HETZNER_CREATE: Record<string, string> = {
    servers: 'server', volumes: 'volume', primary_ips: 'primary_ip', floating_ips: 'floating_ip', load_balancers: 'load_balancer',
};
const HETZNER_PAID_ACTIONS = new Set(['change_type', 'create_image', 'enable_backup', 'resize']);
const HETZNER_DELETE_ACTIONS = new Set(['rebuild', 'disable_backup', 'change_protection']);
const HETZNER_FREE = new Set(['ssh_keys', 'firewalls', 'networks', 'placement_groups', 'certificates']);

export function classify(provider: HostingProvider, method: string, path: string, body?: string): { cls: RequestClass; paid?: PaidWhat } {
    const m = method.toUpperCase();
    const parts = path.split('?')[0].split('/').filter(Boolean);
    if (m === 'GET' || m === 'HEAD') return { cls: 'read' };
    if (m === 'DELETE') return { cls: 'delete' };
    switch (provider) {
        case 'hetzner': {
            const [kind, , sub, action] = parts;
            if (parts.length === 1 && HETZNER_CREATE[kind]) return { cls: 'paid', paid: { resource: HETZNER_CREATE[kind], create: true } };
            if (sub === 'actions' && action) {
                if (HETZNER_PAID_ACTIONS.has(action)) return { cls: 'paid', paid: { resource: `${HETZNER_CREATE[kind] ?? kind}:${action}`, create: false } };
                if (HETZNER_DELETE_ACTIONS.has(action)) return { cls: 'delete' };
                return { cls: 'change' };
            }
            if (HETZNER_FREE.has(kind)) return { cls: 'change' };
            return { cls: 'unknown' };
        }
        case 'github':
        case 'forgejo':
        case 'hetzner-dns':
        case 'cloudflare':
            return { cls: 'change' };
        case 'coolify':
            // removing storage means rm -rf on the host: a delete whatever the method
            if (/storages?|delete_volumes/i.test(path) && m !== 'POST') return { cls: 'delete' };
            return { cls: 'change' };
        case 'allinkl': {
            const action = /kas_action["':\s]*["']?([a-z_]+)/i.exec(body ?? '')?.[1] ?? '';
            if (action.startsWith('delete_')) return { cls: 'delete' };
            if (action === 'add_domain') return { cls: 'paid', paid: { resource: 'domain', create: true } };
            if (action.startsWith('get_')) return { cls: 'read' };
            return action ? { cls: 'change' } : { cls: 'unknown' };
        }
        default:
            return { cls: 'unknown' };
    }
}

/** The resource a Hetzner request names (`/servers/123`, `/servers/123/actions/x`), to end an order on delete. */
export function resourceOf(path: string): { resource: string; id: string } | null {
    const [kind, id] = path.split('?')[0].split('/').filter(Boolean);
    return HETZNER_CREATE[kind] && id ? { resource: HETZNER_CREATE[kind], id } : null;
}

type Get = (path: string) => Promise<unknown>;

const gross = (prices: unknown, location: string): number | undefined => {
    const list = Array.isArray(prices) ? prices as { location?: string; price_monthly?: { gross?: string } }[] : [];
    const hit = list.find((p) => p.location === location) ?? (location ? undefined : list[0]);
    const v = Number(hit?.price_monthly?.gross);
    return Number.isFinite(v) ? Math.round(v * 100) / 100 : undefined;
};

/**
 * The monthly price of a Hetzner order in EUR (gross), worked out by the gate itself, not by the bot; undefined when
 * it cannot tell (the card then says so, and "free up to the budget" still asks).
 */
export async function hetznerPrice(what: PaidWhat, body: Record<string, unknown>, get: Get): Promise<{ monthlyEur?: number; type?: string; location?: string }> {
    const location = typeof body.location === 'string' ? body.location : typeof body.datacenter === 'string' ? body.datacenter.split('-')[0] : '';
    try {
        if (what.resource === 'server') {
            const type = typeof body.server_type === 'string' ? body.server_type : '';
            const j = await get(`/server_types?name=${encodeURIComponent(type)}`) as { server_types?: { name: string; prices?: unknown }[] };
            const st = j.server_types?.find((x) => x.name === type);
            return { type, location, monthlyEur: st ? gross(st.prices, location) : undefined };
        }
        if (what.resource === 'volume') {
            const size = Number(body.size);
            const j = await get('/pricing') as { pricing?: { volume?: { price_per_gb_month?: { gross?: string } } } };
            const per = Number(j.pricing?.volume?.price_per_gb_month?.gross);
            return { type: `${size} GB`, location, monthlyEur: Number.isFinite(per) && size > 0 ? Math.round(per * size * 100) / 100 : undefined };
        }
    } catch {
        // the price stays unknown
    }
    return { location };
}

/** The id of what a create returned (`{ server: { id } }`), for the order log. */
export function createdId(resource: string, answer: unknown): string | undefined {
    const o = (answer && typeof answer === 'object' ? answer : {}) as Record<string, { id?: unknown } | undefined>;
    const id = o[resource]?.id;
    return id === undefined ? undefined : String(id);
}
