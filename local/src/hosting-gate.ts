// The gate (plan §2): the only way a bot reaches the API of a hosting target. It listens on 127.0.0.1 only; a bot's
// engine process gets OPENFOLK_HOSTING_<LABEL>_URL = http://127.0.0.1:<port>/s/<session token>/<target id> as the API
// address and calls it without any token: the gate puts the target's token in, classifies the request (hosting-rules.ts)
// and holds back what costs or deletes until the user allows it on a card in the chat of the running job. The token
// never reaches a bot, the answers pass the vault's redaction.

import { randomBytes } from 'node:crypto';
import http from 'node:http';
import { addOrder, apiOf, endOrders, findTarget, loadOrders, mayUse, PROVIDERS, runningCost, variableOf } from './hosting.ts';
import { classify, createdId, hetznerPrice, resourceOf, type PaidWhat, type RequestClass } from './hosting-rules.ts';
import type { HostingOrder, HostingTarget } from '../../shared/protocol.ts';

/** What the gate needs from the bot manager. */
export interface GateHost {
    /** The bot of a session and the chat of its running job; null without one. */
    session(key: string): { botId: string; chatId: string | null } | null;
    /** The target's token from the vault; '' without one. */
    token(t: HostingTarget): string;
    /** A card in the chat of the running job; resolves with the user's decision (false after 30 minutes). */
    approve(key: string, summary: string, detail: string, signal: AbortSignal): Promise<boolean>;
    /** A line in the chat for every request that is no read. */
    note(key: string, text: string): void;
    redact(text: string): string;
    ordersChanged(): void;
    fetch?: typeof fetch;
}

const MAX_BODY = 1024 * 1024;

export class HostingGate {
    private server: http.Server | null = null;
    private starting: Promise<number> | null = null;
    port = 0;
    /** token -> session key, and back */
    private keys = new Map<string, string>();
    private tokens = new Map<string, string>();
    private host: GateHost;

    constructor(host: GateHost) {
        this.host = host;
    }

    /** Starts the server once; resolves with its port. */
    start(): Promise<number> {
        this.starting ??= new Promise((resolve, reject) => {
            const server = http.createServer((req, res) => void this.handle(req, res));
            server.on('error', reject);
            server.listen(0, '127.0.0.1', () => {
                this.port = (server.address() as { port: number }).port;
                this.server = server;
                resolve(this.port);
            });
        });
        return this.starting;
    }

    close(): void {
        this.server?.close();
        this.server = null;
        this.starting = null;
        this.port = 0;
    }

    /** The token of a session (made once, kept while the process runs). */
    tokenOf(sessionKey: string): string {
        let tok = this.tokens.get(sessionKey);
        if (!tok) {
            tok = randomBytes(18).toString('base64url');
            this.tokens.set(sessionKey, tok);
            this.keys.set(tok, sessionKey);
        }
        return tok;
    }

    /** A session goes on under another key; the address its process already has keeps working. */
    rekey(from: string, to: string): void {
        const tok = this.tokens.get(from);
        if (!tok) return;
        this.tokens.delete(from);
        this.tokens.set(to, tok);
        this.keys.set(tok, to);
    }

    /** The base address of a target for a session, '' while the gate is not running. */
    urlOf(sessionKey: string, targetId: string): string {
        return this.port ? `http://127.0.0.1:${this.port}/s/${this.tokenOf(sessionKey)}/${targetId}` : '';
    }

    private async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
        const answer = (status: number, body: unknown) => {
            if (res.headersSent) return;
            res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
        };
        const refuse = (status: number, error: string) => answer(status, { error: { code: 'openfolk_gate', message: error } });
        const m = /^\/s\/([\w-]+)\/([\w-]+)(\/.*)?$/.exec((req.url ?? '/').split('?')[0]);
        const query = (req.url ?? '').includes('?') ? (req.url ?? '').slice((req.url ?? '').indexOf('?')) : '';
        const key = m ? this.keys.get(m[1]) : undefined;
        if (!m || !key) return refuse(404, 'Unknown address.');
        const s = this.host.session(key);
        const target = findTarget(m[2]);
        if (!s || !target) return refuse(404, 'This hosting target does not exist.');
        if (!mayUse(target, s.botId)) return refuse(403, `You may not use the hosting target "${target.label}"; the user allows bots on its page in the settings.`);
        const api = apiOf(target);
        // what the skills' scripts ask to find their target by the variables: the target itself, no token, no upstream
        if ((m[3] ?? '') === '/_openfolk/target') {
            return answer(200, { id: target.id, label: target.label, provider: target.provider, kind: target.kind, api, ...(target.domain ? { domain: target.domain } : {}), limits: target.limits, variable: variableOf(target) });
        }
        if (!api) return refuse(400, 'The target has no API address.');
        const token = this.host.token(target);
        if (!token) return refuse(401, `The target "${target.label}" has no token yet: ask the user with ask_user to enter it on the target's page under Setup > Hosting.`);
        const path = (m[3] ?? '/') + query;
        const method = (req.method ?? 'GET').toUpperCase();
        let body = '';
        for await (const chunk of req) {
            body += chunk;
            if (body.length > MAX_BODY) return refuse(413, 'Too large.');
        }
        const { cls, paid } = classify(target.provider, method, path, body);
        const upstream = (p: string, init: RequestInit = {}) => (this.host.fetch ?? fetch)(api + p, {
            ...init, headers: { accept: 'application/json', ...(init.body ? { 'content-type': 'application/json' } : {}), ...PROVIDERS[target.provider].auth(token) },
            signal: AbortSignal.timeout(120_000),
        });
        const getJson = async (p: string) => (await upstream(p)).json();

        // ---- the limits, whatever the bot's approval level
        let order: Omit<HostingOrder, 'id' | 'updatedAt'> | null = null;
        if (cls !== 'read' && cls !== 'change') {
            if (!s.chatId) return refuse(409, 'There is no running job of yours to ask the user in.');
            const parsed = safeJson(body);
            let summary = '';
            let detail = `${method} ${path}`;
            let ask = true;
            if (cls === 'paid' && paid) {
                if (target.limits.paidOrders === 'never') return refuse(403, `Orders that cost are switched off for "${target.label}" (Setup > Hosting).`);
                if (target.provider === 'hetzner') await this.reconcile(target, getJson);
                const price = target.provider === 'hetzner' ? await hetznerPrice(paid, parsed, getJson) : {};
                const running = runningCost(target.id);
                const budget = target.limits.monthlyBudgetEur;
                const over = budget !== undefined && (price.monthlyEur === undefined || running.eur + price.monthlyEur > budget);
                ask = target.limits.paidOrders === 'ask' || price.monthlyEur === undefined || over || budget === undefined;
                summary = `${target.label}: ${describe(paid, price)}`;
                detail = [
                    `${method} ${path}`,
                    price.monthlyEur !== undefined ? `${price.monthlyEur.toFixed(2)} €/month` : 'price unknown',
                    `running through OpenFolk: ${running.eur.toFixed(2)} €/month${running.unknown ? ` (+${running.unknown} without price)` : ''}`,
                    budget !== undefined ? `budget ${budget.toFixed(2)} €/month${over ? ' – OVER BUDGET' : ''}` : 'no budget set',
                ].join('\n');
                if (paid.create) order = { targetId: target.id, resource: paid.resource, resourceId: '', ...(price.type ? { type: price.type } : {}), ...(price.location ? { location: price.location } : {}), ...(price.monthlyEur !== undefined ? { monthlyEur: price.monthlyEur } : {}), at: new Date().toISOString(), botId: s.botId };
            } else if (cls === 'delete') {
                ask = target.limits.deleteNeedsApproval;
                summary = `${target.label}: delete ${path.split('?')[0]}`;
            } else {
                summary = `${target.label}: ${method} ${path.split('?')[0]} (not known to OpenFolk)`;
            }
            if (ask) {
                const ac = new AbortController();
                res.on('close', () => { if (!res.writableEnded) ac.abort(); });
                const ok = await this.host.approve(key, this.host.redact(summary), this.host.redact(detail), ac.signal);
                if (!ok) {
                    this.host.note(key, `Hosting ${target.label}: ${method} ${path.split('?')[0]} (${cls}) – denied`);
                    return refuse(403, 'The user did not allow this request.');
                }
            }
        }

        // ---- through to the provider
        let r: Response;
        try {
            r = await upstream(path, { method, ...(body && method !== 'GET' ? { body } : {}) });
        } catch (e) {
            return refuse(502, `The provider did not answer: ${(e as Error).message}`);
        }
        const text = await r.text();
        if (cls !== 'read') this.host.note(key, `Hosting ${target.label}: ${method} ${path.split('?')[0]} (${cls}) → ${r.status}`);
        if (r.ok) this.afterSuccess(target, cls, path, order, text);
        res.writeHead(r.status, { 'content-type': r.headers.get('content-type') ?? 'application/json' }).end(this.host.redact(text));
    }

    /** The order log (E5): a create that worked is recorded, a delete ends what it names. */
    private afterSuccess(target: HostingTarget, cls: RequestClass, path: string, order: Omit<HostingOrder, 'id' | 'updatedAt'> | null, text: string): void {
        if (cls === 'paid' && order) {
            addOrder({ ...order, resourceId: createdId(order.resource, safeJson(text)) ?? '' });
            this.host.ordersChanged();
        } else if (cls === 'delete') {
            const named = resourceOf(path);
            if (named && endOrders(target.id, (o) => o.resource === named.resource && o.resourceId === named.id)) this.host.ordersChanged();
        }
    }

    /** Orders whose resource is gone at the provider (deleted by hand) end; asked before every paid request. */
    async reconcile(target: HostingTarget, getJson: (p: string) => Promise<unknown>): Promise<void> {
        const open = loadOrders().filter((o) => o.targetId === target.id && !o.deletedAt && o.resourceId);
        const gone: string[] = [];
        for (const o of open) {
            const plural = `${o.resource}s`;
            try {
                const j = await getJson(`/${plural}/${o.resourceId}`) as Record<string, unknown>;
                if (!j || !j[o.resource]) gone.push(o.id);
            } catch {
                // unreachable: keep it, it may still cost
            }
        }
        if (gone.length && endOrders(target.id, (o) => gone.includes(o.id))) this.host.ordersChanged();
    }
}

function safeJson(text: string): Record<string, unknown> {
    try {
        const j = JSON.parse(text) as unknown;
        return j && typeof j === 'object' ? j as Record<string, unknown> : {};
    } catch {
        return {};
    }
}

function describe(paid: PaidWhat, price: { type?: string; location?: string; monthlyEur?: number }): string {
    const what = paid.create ? `order ${paid.resource.replace('_', ' ')}` : paid.resource.replace(':', ' ').replace('_', ' ');
    return [what, price.type, price.location, price.monthlyEur !== undefined ? `${price.monthlyEur.toFixed(2)} €/month` : ''].filter(Boolean).join(', ');
}
