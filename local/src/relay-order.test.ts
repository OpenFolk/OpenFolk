// Booking a relay from the app (relay-order.ts) against a stand-in of the relay shop: the order sends only the hash of
// the pickup secret, the checkout comes back, the order survives a restart, the backend picks the relay up with the
// secret once it is paid and claims it, and every way of ending says why.
//   node local/src/relay-order.test.ts
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { removeTree } from './remove-tree.ts';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-relay-order-'));
process.env.DATA_DIR = path.join(home, 'data');
process.env.ROUTINES_FILE ??= 'off';
process.env.OPENFOLK_ENV_FILE = path.join(home, '.env');
fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
fs.writeFileSync(process.env.OPENFOLK_ENV_FILE, 'MACHINE_NAME=order-test\n');
for (const k of ['RELAY_URL', 'RELAY_SHOP_URL', 'AGENT_TOKEN', 'CLIENT_TOKEN']) delete process.env[k];

// ---- The shop: answers as told, records what it got
const ORDER = 'a1b2c3d4e5f6a1b2c3d4e5f6';
let orderAnswer: { status: number; body: unknown } = { status: 201, body: { ok: true, order: ORDER, checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_test_1' } };
let statusAnswer: { status: number; body: unknown } = { status: 200, body: { ok: true, state: 'pending' } };
let cancelAnswer: { status: number; body: unknown } = { status: 200, body: { ok: true, state: 'expired' } };
const got: { orders: unknown[]; bearer: string[]; cancels: string[] } = { orders: [], bearer: [], cancels: [] };
const shop = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
        const answer = (a: { status: number; body: unknown }) => { res.writeHead(a.status, { 'content-type': 'application/json' }); res.end(JSON.stringify(a.body)); };
        if (req.method === 'POST' && req.url === '/orders') {
            got.orders.push(JSON.parse(body));
            return answer(orderAnswer);
        }
        if (req.method === 'GET' && req.url === `/orders/${ORDER}`) {
            got.bearer.push(String(req.headers.authorization ?? ''));
            return answer(statusAnswer);
        }
        if (req.method === 'DELETE' && req.url === `/orders/${ORDER}`) {
            got.cancels.push(String(req.headers.authorization ?? ''));
            return answer(cancelAnswer);
        }
        answer({ status: 404, body: { ok: false } });
    });
});
await new Promise<void>((r) => shop.listen(0, '127.0.0.1', () => r()));
const shopUrl = `http://127.0.0.1:${(shop.address() as { port: number }).port}`;

const { RelayOrders, relayShopUrl, bookedRelayAccount, forgetRelayAccount, keepRelayAccount, keptRelayAccount } = await import('./relay-order.ts');
const { config } = await import('./config.ts');

let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || detail === undefined ? '' : ` (${JSON.stringify(detail)})`}`);
    if (!ok) failures++;
};
const fails = async (p: Promise<unknown> | (() => unknown)) => Promise.resolve().then(typeof p === 'function' ? p : () => p).then(() => '', (e: Error) => e.message);

let now = Date.now();
const claims: { address: string; code: string }[] = [];
let claimError = '';
const file = path.join(home, 'data', 'relay-order.json');
const make = () => new RelayOrders({
    file, pollMs: 60_000, now: () => now,
    claim: async (address, code) => {
        claims.push({ address, code });
        if (claimError) throw new Error(claimError);
        return { url: `${address}/#pair=p1&e2e=k1` };
    },
});
const events: { view: unknown; claimed?: { url: string; address: string } }[] = [];
const watch = (o: InstanceType<typeof RelayOrders>) => { o.onChange = (view, claimed) => events.push({ view, claimed }); return o; };

try {
    // ---- The shop's address
    delete process.env.RELAY_SHOP_URL;
    check('shop: openfolk.app by default', relayShopUrl() === 'https://relay.openfolk.app');
    process.env.RELAY_SHOP_URL = 'off';
    check('shop: off switches the booking off', relayShopUrl() === '' && (await fails(make().start('de'))).includes('RELAY_SHOP_URL'));
    process.env.RELAY_SHOP_URL = `${shopUrl}/`;
    check('shop: own address without the trailing slash', relayShopUrl() === shopUrl);

    // ---- "Manage subscription" only for a relay booked at this shop
    const relayBefore = config.relay;
    process.env.RELAY_SHOP_URL = 'https://relay.openfolk.app';
    process.env.RELAY_CLAIMED = '1';
    config.relay = { mode: 'remote', url: 'wss://abcd2345.relay.openfolk.app/ws/agent', port: 0 };
    check('booked relay: the account page of the shop', bookedRelayAccount() === 'https://relay.openfolk.app/account');
    config.relay = { mode: 'remote', url: 'wss://bot.example.org/ws/agent', port: 0 };
    check('a relay of its own, claimed: no account page', bookedRelayAccount() === '');
    config.relay = { mode: 'remote', url: 'wss://evilrelay.openfolk.app/ws/agent', port: 0 };
    check('a host that only ends like the shop: no account page', bookedRelayAccount() === '');
    delete process.env.RELAY_CLAIMED;
    config.relay = { mode: 'remote', url: 'wss://abcd2345.relay.openfolk.app/ws/agent', port: 0 };
    check('not claimed from the app: no account page', bookedRelayAccount() === '');
    config.relay = relayBefore;
    process.env.RELAY_SHOP_URL = `${shopUrl}/`;

    // ---- Back from a booked relay: its account page is kept until hidden
    check('kept account: none at first', keptRelayAccount() === '');
    keepRelayAccount('https://relay.openfolk.app/account');
    check('kept account: survives in the data folder', keptRelayAccount() === 'https://relay.openfolk.app/account'
        && fs.existsSync(path.join(process.env.DATA_DIR!, 'relay-booked.json')));
    forgetRelayAccount();
    check('kept account: hidden', keptRelayAccount() === '');
    keepRelayAccount('javascript:alert(1)');
    check('kept account: only an https address', keptRelayAccount() === '');
    forgetRelayAccount();

    // ---- Refusals of the shop
    orderAnswer = { status: 503, body: { ok: false, error: 'voll' } };
    check('sold out: says so', (await fails(make().start('de'))).includes('taken'));
    orderAnswer = { status: 429, body: { ok: false } };
    check('too many orders: says so', (await fails(make().start('de'))).includes('Too many'));
    check('nothing stored after a refusal', !fs.existsSync(file));

    // ---- Ordering
    orderAnswer = { status: 201, body: { ok: true, order: ORDER, checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_test_1' } };
    got.orders = [];
    let o = watch(make());
    const view = await o.start('de');
    const sent = got.orders[0] as { pickupHash?: string; locale?: string };
    check('order: waits for the payment with the checkout', view.state === 'pending' && view.checkoutUrl === 'https://checkout.stripe.com/c/pay/cs_test_1', view);
    check('order: only a hash of the secret goes to the shop', /^[0-9a-f]{64}$/.test(sent.pickupHash ?? '') && sent.locale === 'de' && Object.keys(sent).length === 2, sent);
    const stored = JSON.parse(fs.readFileSync(file, 'utf8')) as { secret: string };
    check('order: the secret is kept in the data folder, its hash is what the shop got',
        crypto.createHash('sha256').update(stored.secret).digest('hex') === sent.pickupHash);
    check('order: a second start answers the running order without a new one', (await o.start('de')).state === 'pending' && got.orders.length === 1);

    // ---- A restart while the user pays
    o.close();
    o = watch(make());
    check('restart: the order is still there', o.view()?.state === 'pending');

    await o.poll();
    check('pickup: asks with the secret', got.bearer.at(-1) === `Bearer ${stored.secret}`);
    check('pickup: still waiting while unpaid', o.view()?.state === 'pending');

    statusAnswer = { status: 200, body: { ok: true, state: 'paid' } };
    await o.poll();
    check('paid: waiting for the relay, no checkout any more', o.view()?.state === 'paid' && !o.view()?.checkoutUrl, o.view());
    check('paid: cannot be cancelled here', (await fails(o.cancel())).includes('portal') && o.view()?.state === 'paid');

    statusAnswer = { status: 503, body: {} };
    await o.poll();
    check('the shop down for a moment: the order goes on', o.view()?.state === 'paid');

    statusAnswer = { status: 200, body: { ok: true, state: 'ready', address: 'https://abcd2345.relay.openfolk.app', setupCode: 'ABCDE-FGHJK' } };
    events.length = 0;
    await o.poll();
    check('ready: the relay is claimed with its code', claims.at(-1)?.address === 'https://abcd2345.relay.openfolk.app' && claims.at(-1)?.code === 'ABCDE-FGHJK');
    check('ready: the link at the relay goes out, the order is gone', events.at(-1)?.claimed?.url === 'https://abcd2345.relay.openfolk.app/#pair=p1&e2e=k1'
        && events.at(-1)?.view === null && o.view() === null && !fs.existsSync(file), events);
    check('ready: the code is in no view', !JSON.stringify(events).includes('ABCDE-FGHJK'));

    // ---- Claiming fails: tried again, then given up with the address
    statusAnswer = { status: 200, body: { ok: true, state: 'pending' } };
    o = watch(make());
    await o.start('en');
    statusAnswer = { status: 200, body: { ok: true, state: 'ready', address: 'https://wxyz2345.relay.openfolk.app', setupCode: 'ABCDE-FGHJK' } };
    claimError = 'The relay refused: busy';
    claims.length = 0;
    await o.poll();
    check('claim failed once: tried again later', o.view()?.state === 'paid' && claims.length === 1);
    await o.poll();
    await o.poll();
    check('claim failed three times: failed with the address', o.view()?.state === 'failed' && (o.view()?.message ?? '').includes('wxyz2345') && claims.length === 3, o.view());
    await o.poll();
    check('failed: no more questions to the shop', claims.length === 3);
    await o.cancel();
    check('failed: dismissed', o.view() === null && !fs.existsSync(file));
    claimError = '';

    // ---- The code was picked up already
    statusAnswer = { status: 200, body: { ok: true, state: 'pending' } };
    o = watch(make());
    await o.start('en');
    statusAnswer = { status: 200, body: { ok: true, state: 'ready', address: 'https://wxyz2345.relay.openfolk.app' } };
    await o.poll();
    check('code gone: failed, names the relay', o.view()?.state === 'failed' && (o.view()?.message ?? '').includes('wxyz2345'));
    await o.cancel();

    // ---- Unknown order, expired in the shop, too old here
    statusAnswer = { status: 200, body: { ok: true, state: 'pending' } };
    o = watch(make());
    await o.start('en');
    statusAnswer = { status: 404, body: { ok: false } };
    await o.poll();
    check('unknown to the shop: failed', o.view()?.state === 'failed' && (o.view()?.message ?? '').includes('does not know'));
    await o.cancel();

    statusAnswer = { status: 200, body: { ok: true, state: 'pending' } };
    o = watch(make());
    await o.start('en');
    statusAnswer = { status: 200, body: { ok: true, state: 'failed', message: 'For now the relay can be booked with a billing address in the EU only. The payment was refunded in full.' } };
    await o.poll();
    check('refused by the shop: failed with its reason', o.view()?.state === 'failed' && (o.view()?.message ?? '').includes('EU only'), o.view());
    await o.cancel();

    statusAnswer = { status: 200, body: { ok: true, state: 'pending' } };
    o = watch(make());
    await o.start('en');
    statusAnswer = { status: 200, body: { ok: true, state: 'expired' } };
    await o.poll();
    check('expired in the shop: expired', o.view()?.state === 'expired');
    await o.cancel();

    statusAnswer = { status: 200, body: { ok: true, state: 'pending' } };
    o = watch(make());
    await o.start('en');
    now += 3 * 60 * 60_000;
    await o.poll();
    check('unpaid for hours: expired without asking', o.view()?.state === 'expired');
    got.cancels = [];
    await o.cancel();
    check('cancel an order: no question to the shop once it ended there', got.cancels.length === 0 && o.view() === null);

    // ---- Giving an unpaid order up closes its checkout at the shop
    statusAnswer = { status: 200, body: { ok: true, state: 'pending' } };
    o = watch(make());
    await o.start('en');
    cancelAnswer = { status: 502, body: {} };
    check('cancel, the shop does not answer: refused, the order stays', (await fails(o.cancel())).includes('could not be closed') && o.view()?.state === 'pending');
    cancelAnswer = { status: 200, body: { ok: true, state: 'paid' } };
    check('cancel, paid meanwhile: refused, the order goes on as paid', (await fails(o.cancel())).includes('portal') && o.view()?.state === 'paid');
    o.close();
    fs.rmSync(file);
    o = watch(make());
    await o.start('en');
    const secretLast = (JSON.parse(fs.readFileSync(file, 'utf8')) as { secret: string }).secret;
    cancelAnswer = { status: 200, body: { ok: true, state: 'expired' } };
    got.cancels = [];
    await o.cancel();
    check('cancel an unpaid order: the shop closes the checkout with the secret, the order is gone',
        got.cancels.length === 1 && got.cancels[0] === `Bearer ${secretLast}` && o.view() === null && !fs.existsSync(file));

    // ---- Only from the embedded relay
    config.relay = { mode: 'remote', url: 'wss://relay.example.com/ws/agent', port: 0 };
    check('on a relay of its own: refused', (await fails(make().start('en'))).includes('already'));
} finally {
    shop.close();
    removeTree(home);
}

console.log(failures ? `\n${failures} FAILED` : '\nall ok');
process.exitCode = failures ? 1 : 0;
