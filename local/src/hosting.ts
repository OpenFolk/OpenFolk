// Hosting targets (plan 2026-11-27-hosting-ziele.md): where bots may put things online and with which limits. Per
// account in hosting.json, synced like the other account data; the token of a target is a vault entry marked `gate`
// that no bot gets as a variable: only the gate (hosting-gate.ts) puts it into the requests. The orders made through
// the gate are kept in hosting-orders.json, so the budget counts only what OpenFolk ordered (E5).

import { randomBytes } from 'node:crypto';
import { readJson, setTombstone, writeJson } from './store.ts';
import type { HostingOrder, HostingProvider, HostingTarget, HostingTargetInput } from '../../shared/protocol.ts';

const FILE = 'hosting.json';
const ORDERS = 'hosting-orders.json';
/** Ended orders stay this long for the list on the target's page, then go. */
const ORDER_KEEP_MS = 90 * 24 * 3600_000;

/** What each provider is, where its API is and how its token goes in. */
export const PROVIDERS: Record<HostingProvider, { kind: HostingTarget['kind']; api?: string; site: string; auth: (token: string) => Record<string, string> }> = {
    hetzner: { kind: 'server', api: 'https://api.hetzner.cloud/v1', site: 'https://console.hetzner.cloud', auth: (k) => ({ authorization: `Bearer ${k}` }) },
    coolify: { kind: 'paas', site: 'https://coolify.io', auth: (k) => ({ authorization: `Bearer ${k}` }) },
    allinkl: { kind: 'webspace', site: 'https://kas.all-inkl.com', auth: () => ({}) },
    github: { kind: 'git', api: 'https://api.github.com', site: 'https://github.com/settings/personal-access-tokens', auth: (k) => ({ authorization: `Bearer ${k}`, 'x-github-api-version': '2022-11-28' }) },
    forgejo: { kind: 'git', site: 'https://forgejo.org', auth: (k) => ({ authorization: `token ${k}` }) },
    'hetzner-dns': { kind: 'dns', api: 'https://dns.hetzner.com/api/v1', site: 'https://dns.hetzner.com', auth: (k) => ({ 'auth-api-token': k }) },
    cloudflare: { kind: 'dns', api: 'https://api.cloudflare.com/client/v4', site: 'https://dash.cloudflare.com/profile/api-tokens', auth: (k) => ({ authorization: `Bearer ${k}` }) },
    other: { kind: 'paas', site: '', auth: (k) => ({ authorization: `Bearer ${k}` }) },
};

export const isProvider = (p: unknown): p is HostingProvider => typeof p === 'string' && Object.hasOwn(PROVIDERS, p);

export function loadTargets(): HostingTarget[] {
    return readJson<HostingTarget[]>(FILE, []);
}

export function saveTargets(list: HostingTarget[]): void {
    writeJson(FILE, list);
}

export function findTarget(id: string): HostingTarget | undefined {
    return loadTargets().find((x) => x.id === id);
}

export class HostingError extends Error {}

/** The API address of a target: its own, else the provider's; without one nothing can be reached. */
export function apiOf(t: Pick<HostingTarget, 'provider' | 'apiUrl'>): string {
    return (t.apiUrl || PROVIDERS[t.provider].api || '').replace(/\/+$/, '');
}

/** Creates or changes a target; checks what the app sent. */
export function saveTarget(input: HostingTargetInput): HostingTarget {
    if (!isProvider(input.provider)) throw new HostingError('unknown provider');
    const label = input.label.replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!label) throw new HostingError('label');
    let apiUrl = (input.apiUrl ?? '').trim();
    if (apiUrl) {
        let u: URL;
        try { u = new URL(apiUrl); } catch { throw new HostingError('apiUrl'); }
        if (u.protocol !== 'https:' && !(u.protocol === 'http:' && /^(localhost|127\.0\.0\.1)$/.test(u.hostname))) throw new HostingError('apiUrl');
        apiUrl = u.href.replace(/\/+$/, '');
    }
    if (!apiUrl && !PROVIDERS[input.provider].api && input.provider !== 'allinkl') throw new HostingError('apiUrl');
    const list = loadTargets();
    const at = input.id ? list.findIndex((x) => x.id === input.id) : -1;
    if (input.id && at < 0) throw new HostingError('missing');
    const old = at < 0 ? undefined : list[at];
    const budget = input.limits?.monthlyBudgetEur;
    const target: HostingTarget = {
        id: old?.id ?? `h${randomBytes(3).toString('hex')}`,
        kind: PROVIDERS[input.provider].kind, provider: input.provider, label,
        ...(apiUrl ? { apiUrl } : {}),
        ...(old?.vaultEntryId ? { vaultEntryId: old.vaultEntryId } : {}),
        bots: input.bots === null ? null : [...new Set((input.bots ?? []).filter((b) => typeof b === 'string' && b))],
        ...(input.domain?.trim() ? { domain: input.domain.trim().toLowerCase().slice(0, 253) } : {}),
        ...(input.parentId ? { parentId: input.parentId } : old?.parentId ? { parentId: old.parentId } : {}),
        limits: {
            paidOrders: input.limits?.paidOrders === 'allow' || input.limits?.paidOrders === 'never' ? input.limits.paidOrders : 'ask',
            ...(typeof budget === 'number' && budget > 0 ? { monthlyBudgetEur: Math.round(budget * 100) / 100 } : {}),
            deleteNeedsApproval: input.limits?.deleteNeedsApproval !== false,
        },
        ...(old?.check ? { check: old.check } : {}),
        updatedAt: new Date().toISOString(),
    };
    if (at < 0) list.push(target);
    else list[at] = target;
    saveTargets(list);
    return target;
}

/** Sets fields only the backend sets (the vault entry, the last check). */
export function patchTarget(id: string, patch: Partial<Pick<HostingTarget, 'vaultEntryId' | 'check'>>): HostingTarget | undefined {
    const list = loadTargets();
    const at = list.findIndex((x) => x.id === id);
    if (at < 0) return undefined;
    list[at] = { ...list[at], ...patch, updatedAt: new Date().toISOString() };
    saveTargets(list);
    return list[at];
}

export function deleteTarget(id: string): HostingTarget | undefined {
    const list = loadTargets();
    const t = list.find((x) => x.id === id);
    if (!t) return undefined;
    setTombstone(`hosting:${id}`);
    saveTargets(list.filter((x) => x.id !== id));
    return t;
}

/** Whether a bot may use a target. */
export const mayUse = (t: HostingTarget, botId: string): boolean => t.bots === null || t.bots.includes(botId);

/** The name of a target's variable: OPENFOLK_HOSTING_<LABEL>_URL, the label in capitals, other characters as _. */
export function variableOf(t: Pick<HostingTarget, 'label' | 'id'>): string {
    const part = t.label.normalize('NFKD').replace(/[^\w]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '').toUpperCase() || t.id.toUpperCase();
    return `OPENFOLK_HOSTING_${part}_URL`;
}

// ---- Orders through the gate (E5)

export function loadOrders(now = Date.now()): HostingOrder[] {
    return readJson<HostingOrder[]>(ORDERS, []).filter((o) => !o.deletedAt || now - Date.parse(o.deletedAt) < ORDER_KEEP_MS);
}

export function saveOrders(list: HostingOrder[]): void {
    writeJson(ORDERS, list);
}

export function addOrder(o: Omit<HostingOrder, 'id' | 'updatedAt'>): HostingOrder {
    const order: HostingOrder = { ...o, id: `o${randomBytes(4).toString('hex')}`, updatedAt: new Date().toISOString() };
    saveOrders([...loadOrders(), order]);
    return order;
}

/** Ended: deleted through the gate or gone at the provider. True if one changed. */
export function endOrders(targetId: string, match: (o: HostingOrder) => boolean): boolean {
    const now = new Date().toISOString();
    let changed = false;
    const list = loadOrders().map((o) => {
        if (o.targetId !== targetId || o.deletedAt || !match(o)) return o;
        changed = true;
        return { ...o, deletedAt: now, updatedAt: now };
    });
    if (changed) saveOrders(list);
    return changed;
}

/** What the running orders of a target cost per month (EUR); unknown prices count as 0 and are named. */
export function runningCost(targetId: string): { eur: number; unknown: number; count: number } {
    let eur = 0;
    let unknown = 0;
    let count = 0;
    for (const o of loadOrders()) {
        if (o.targetId !== targetId || o.deletedAt) continue;
        count++;
        if (typeof o.monthlyEur === 'number') eur += o.monthlyEur;
        else unknown++;
    }
    return { eur: Math.round(eur * 100) / 100, unknown, count };
}

// ---- "Check connection"

type Fetch = (url: string, init: { headers: Record<string, string>; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

/** Asks the provider one harmless thing with the token; the answer for the target's page. */
export async function checkTarget(t: HostingTarget, token: string, fetcher: Fetch = fetch as unknown as Fetch): Promise<{ ok: boolean; detail: string }> {
    const p = PROVIDERS[t.provider];
    const api = apiOf(t);
    if (t.provider === 'allinkl' || t.provider === 'other') return { ok: true, detail: 'not checkable' };
    if (!api) return { ok: false, detail: 'no API address' };
    if (!token) return { ok: false, detail: 'no token' };
    const path = { hetzner: '/locations', github: '/user', coolify: '/version', forgejo: '/user', 'hetzner-dns': '/zones', cloudflare: '/user/tokens/verify' }[t.provider];
    try {
        const r = await fetcher(api + path, { headers: { accept: 'application/json', ...p.auth(token) }, signal: AbortSignal.timeout(15_000) });
        if (!r.ok) return { ok: false, detail: `HTTP ${r.status}` };
        const j = await r.json().catch(() => null) as Record<string, unknown> | string | null;
        const o = (j && typeof j === 'object' ? j : {}) as Record<string, unknown>;
        const detail = t.provider === 'hetzner' ? `${(o.locations as unknown[] | undefined)?.length ?? 0} locations`
            : t.provider === 'github' || t.provider === 'forgejo' ? String(o.login ?? 'ok')
                : t.provider === 'coolify' ? `Coolify ${typeof j === 'string' ? j : String(o.version ?? 'ok')}`
                    : t.provider === 'hetzner-dns' ? `${(o.zones as unknown[] | undefined)?.length ?? 0} zones`
                        : String((o.result as { status?: string } | undefined)?.status ?? 'ok');
        return { ok: true, detail };
    } catch (e) {
        return { ok: false, detail: (e as Error).message };
    }
}
