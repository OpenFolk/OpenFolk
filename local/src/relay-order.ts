// Booking a relay from the app: the backend orders at the relay shop (RELAY_SHOP_URL, by default the one of
// openfolk.app), the user pays in the shop's checkout in a browser, and the backend picks up address and setup code
// itself and claims the relay (claimRelay). The pickup secret and the setup code never reach a client; the shop
// learns the secret's hash with the order and the secret only when it hands the code out. The order lives in a file
// of the data folder, so a restart while the user pays does not lose it.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { RelayOrderView } from '../../shared/protocol.ts';
import { config } from './config.ts';
import { t } from './i18n.ts';
import { claimRelay } from './relay-switch.ts';
import { accountIds, DEFAULT_ACCOUNT } from './store.ts';

/** RELAY_SHOP_URL, without a trailing slash; '' when switched off (`off`). */
export function relayShopUrl(): string {
    const raw = (process.env.RELAY_SHOP_URL ?? '').trim();
    if (raw === 'off') return '';
    return (raw || 'https://relay.openfolk.app').replace(/\/+$/, '');
}

/**
 * The shop's page to manage the subscription when the relay in use was booked there: a claimed relay whose host is a
 * name under the shop's host (`<name>.relay.openfolk.app` under `relay.openfolk.app`). '' otherwise.
 */
export function bookedRelayAccount(): string {
    const shop = relayShopUrl();
    if (!shop || config.relay.mode !== 'remote' || process.env.RELAY_CLAIMED !== '1') return '';
    try {
        const relayHost = new URL(config.relay.url).hostname;
        const shopHost = new URL(shop).hostname;
        return relayHost.endsWith(`.${shopHost}`) ? `${shop}/account` : '';
    } catch {
        return '';
    }
}

/**
 * The account page of a booked relay this backend went back from: the subscription runs on until it is cancelled, so
 * "Manage subscription" stays on offer at the embedded relay until the user hides it. A file in the data folder.
 */
const keptFile = () => path.join(config.dataDir, 'relay-booked.json');

export function keepRelayAccount(account: string): void {
    fs.writeFileSync(keptFile(), JSON.stringify({ account }), { mode: 0o600 });
}

export function keptRelayAccount(): string {
    try {
        const { account } = JSON.parse(fs.readFileSync(keptFile(), 'utf8')) as { account?: unknown };
        return typeof account === 'string' && account.startsWith('https://') ? account : '';
    } catch {
        return '';
    }
}

export function forgetRelayAccount(): void {
    fs.rmSync(keptFile(), { force: true });
}

interface StoredOrder extends RelayOrderView {
    order: string;
    secret: string;
    shop: string;
    createdAt: number;
    claimTries?: number;
}

/** Waiting for the payment longer than this: the shop has let the order expire anyway (checkout 1 h, order 2 h). */
const MAX_PENDING_MS = 2 * 60 * 60_000;
/** A paid order whose relay does not come (the shop's pool is empty and stays so): give up after a day. */
const MAX_PAID_MS = 24 * 60 * 60_000;
const CLAIM_TRIES = 3;

export interface RelayOrderOptions {
    file: string;
    /** claimRelay, or a stand-in in the tests */
    claim: (address: string, code: string) => Promise<{ url: string }>;
    pollMs?: number;
    now?: () => number;
}

export class RelayOrders {
    private stored: StoredOrder | null = null;
    private timer: NodeJS.Timeout | null = null;
    private polling = false;
    private readonly pollMs: number;
    private readonly now: () => number;
    /** Every change of the order; `claimed` carries the pairing link at the booked relay once it is claimed. */
    onChange: (view: RelayOrderView | null, claimed?: { url: string; address: string }) => void = () => undefined;

    private readonly opts: RelayOrderOptions;

    constructor(opts: RelayOrderOptions) {
        this.opts = opts;
        this.pollMs = opts.pollMs ?? 5000;
        this.now = opts.now ?? Date.now;
        try {
            const s = JSON.parse(fs.readFileSync(opts.file, 'utf8')) as StoredOrder;
            if (typeof s.order === 'string' && typeof s.secret === 'string' && typeof s.shop === 'string') this.stored = s;
        } catch {
            // no order
        }
    }

    /** What the app shows: the state, the checkout to open again while waiting, why it failed. */
    view(): RelayOrderView | null {
        const s = this.stored;
        if (!s) return null;
        return { state: s.state, ...(s.state === 'pending' && s.checkoutUrl ? { checkoutUrl: s.checkoutUrl } : {}), ...(s.message ? { message: s.message } : {}) };
    }

    /** Orders a relay and answers with the checkout; an order still running is answered as it stands. */
    async start(locale: string): Promise<RelayOrderView> {
        const running = this.view();
        if (running && (running.state === 'pending' || running.state === 'paid' || running.state === 'claiming')) return running;
        if (config.relay.mode !== 'embedded') throw new Error(t('relayClaim.notEmbedded'));
        // Checked before anyone pays: claimRelay refuses a backend with further accounts
        if (accountIds().some((a) => a !== DEFAULT_ACCOUNT)) throw new Error(t('relayClaim.accounts'));
        const shop = relayShopUrl();
        if (!shop) throw new Error(t('relayOrder.off'));
        const secret = crypto.randomBytes(32).toString('hex');
        let r: Response;
        try {
            r = await fetch(`${shop}/orders`, {
                method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(15_000),
                body: JSON.stringify({ pickupHash: crypto.createHash('sha256').update(secret).digest('hex'), locale: locale === 'de' ? 'de' : 'en' }),
            });
        } catch (e) {
            throw new Error(t('relayOrder.unreachable', { address: shop, error: String((e as { cause?: { code?: string } }).cause?.code ?? (e as Error).message) }), { cause: e });
        }
        const j = (await r.json().catch(() => ({}))) as { order?: unknown; checkoutUrl?: unknown; error?: unknown };
        if (r.status === 503) throw new Error(t('relayOrder.soldOut'));
        if (r.status === 429) throw new Error(t('relayOrder.tooMany'));
        if (!r.ok || typeof j.order !== 'string' || typeof j.checkoutUrl !== 'string' || !/^[0-9a-f]{24}$/.test(j.order) || !j.checkoutUrl.startsWith('https://')) {
            throw new Error(t('relayOrder.failed', { error: typeof j.error === 'string' ? j.error : `status ${r.status}` }));
        }
        this.save({ order: j.order, secret, shop, createdAt: this.now(), state: 'pending', checkoutUrl: j.checkoutUrl });
        console.log(`relay order: ${j.order} at ${shop}, waiting for the payment`);
        this.schedule();
        return this.view()!;
    }

    /**
     * Drops an order that is not paid (or has ended); a paid one goes on, the relay is the user's. An unpaid one is
     * given up at the shop first, which closes its checkout: a payment window left open cannot buy a relay nobody
     * picks up. Paid meanwhile, the order goes on and the error says so.
     */
    async cancel(): Promise<void> {
        const s = this.stored;
        if (!s) return;
        if (s.state === 'paid' || s.state === 'claiming') throw new Error(t('relayOrder.paidNoCancel'));
        if (s.state === 'pending') {
            let state: unknown;
            try {
                const r = await fetch(`${s.shop}/orders/${s.order}`, { method: 'DELETE', headers: { authorization: `Bearer ${s.secret}` }, signal: AbortSignal.timeout(15_000) });
                // 404: the shop has forgotten it, nothing left to pay
                state = r.status === 404 ? 'expired' : r.ok ? ((await r.json().catch(() => ({}))) as { state?: unknown }).state : undefined;
            } catch {
                state = undefined;
            }
            if (state === undefined) throw new Error(t('relayOrder.cancelUnreachable', { address: s.shop }));
            if (state === 'paid' || state === 'ready') {
                this.save({ ...s, state: 'paid' });
                this.schedule(0);
                throw new Error(t('relayOrder.paidNoCancel'));
            }
        }
        console.log(`relay order: ${s.order} cancelled`);
        this.clear();
    }

    /** After a start of the backend: goes on asking for an order that was running. */
    resume(): void {
        if (this.stored && (this.stored.state === 'pending' || this.stored.state === 'paid')) this.schedule(0);
    }

    close(): void {
        if (this.timer) clearTimeout(this.timer);
        this.timer = null;
    }

    private schedule(ms = this.pollMs): void {
        if (this.timer) clearTimeout(this.timer);
        this.timer = setTimeout(() => { this.timer = null; void this.poll(); }, ms);
        this.timer.unref();
    }

    /** One question to the shop; schedules the next while the order runs. */
    async poll(): Promise<void> {
        const s = this.stored;
        if (!s || this.polling || (s.state !== 'pending' && s.state !== 'paid')) return;
        this.polling = true;
        try {
            await this.step(s);
        } finally {
            this.polling = false;
        }
        if (this.stored && (this.stored.state === 'pending' || this.stored.state === 'paid')) this.schedule();
    }

    private async step(s: StoredOrder): Promise<void> {
        const age = this.now() - s.createdAt;
        if (s.state === 'pending' && age > MAX_PENDING_MS) return this.end('expired');
        if (age > MAX_PAID_MS) return this.end('failed', t('relayOrder.noRelay'));
        let r: Response;
        try {
            r = await fetch(`${s.shop}/orders/${s.order}`, { headers: { authorization: `Bearer ${s.secret}` }, signal: AbortSignal.timeout(15_000) });
        } catch {
            return; // offline for a moment: the next question
        }
        if (r.status === 404) return this.end('failed', t('relayOrder.unknown'));
        if (!r.ok) return;
        const j = (await r.json().catch(() => ({}))) as { state?: unknown; address?: unknown; setupCode?: unknown; message?: unknown };
        if (j.state === 'pending') return;
        if (j.state === 'expired') return this.end('expired');
        // the shop says why (a billing address outside the countries it sells to), in the language of the order
        if (j.state === 'failed') return this.end('failed', typeof j.message === 'string' && j.message ? j.message.slice(0, 300) : t('relayOrder.failed', { error: 'failed' }));
        if (j.state === 'paid') {
            if (s.state !== 'paid') this.save({ ...s, state: 'paid' });
            return;
        }
        if (j.state !== 'ready' || typeof j.address !== 'string' || !j.address.startsWith('https://')) return;
        // The shop hands the code out for ten minutes after the first pickup; later only the address
        if (typeof j.setupCode !== 'string' || !j.setupCode) return this.end('failed', t('relayOrder.codeGone', { address: j.address }));
        this.save({ ...s, state: 'claiming' });
        try {
            const { url } = await this.opts.claim(j.address, j.setupCode);
            console.log(`relay order: ${s.order} claimed ${j.address}`);
            this.clear({ url, address: j.address });
        } catch (e) {
            const tries = (s.claimTries ?? 0) + 1;
            console.log(`relay order: claiming ${j.address} failed (${tries}/${CLAIM_TRIES}): ${(e as Error).message}`);
            if (tries >= CLAIM_TRIES) return this.end('failed', t('relayOrder.claimFailed', { address: j.address, error: (e as Error).message }));
            this.save({ ...s, state: 'paid', claimTries: tries });
        }
    }

    private end(state: 'expired' | 'failed', message?: string): void {
        const s = this.stored;
        if (!s) return;
        console.log(`relay order: ${s.order} ${state}${message ? ` (${message})` : ''}`);
        const { checkoutUrl: _gone, ...rest } = s;
        this.save({ ...rest, state, ...(message ? { message } : {}) });
    }

    private save(s: StoredOrder): void {
        this.stored = s;
        fs.writeFileSync(this.opts.file, JSON.stringify(s), { mode: 0o600 });
        this.onChange(this.view());
    }

    private clear(claimed?: { url: string; address: string }): void {
        this.close();
        this.stored = null;
        fs.rmSync(this.opts.file, { force: true });
        this.onChange(null, claimed);
    }
}

let shared: RelayOrders | null = null;
/** The order of this backend (one per process, for the main account). */
export function relayOrders(): RelayOrders {
    if (!shared) {
        shared = new RelayOrders({ file: path.join(config.dataDir, 'relay-order.json'), claim: (address, code) => claimRelay(address, code) });
    }
    return shared;
}
