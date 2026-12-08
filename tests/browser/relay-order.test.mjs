// Booking a relay in the settings (devices block): the offer while a machine runs the relay itself, the order sent
// to that machine, the payment page as a link, cancelling, the states while it is set up and when it ended, following
// the pairing link of the booked relay, and the way back from a claimed relay with its confirmation.
const SETTINGS = {
    type: 'machine_settings', machine: 'desk', anthropicKey: false, gitPushToken: false, shutdownMethod: 'script',
    offers: { shutdown: true, ide: true, terminal: true, voice: true }, settings: {},
};
const base = { type: 'setup_status', machine: 'desk', container: false, engines: { claude: 'ready' } };
const BOX = '#relay-order-box';
const LEAVE = '#relay-leave-box';

export default async function ({ start, check }) {
    const h = await start({ bots: [], online: ['desk'], device: 'test' });
    const p = h.page;
    await h.push({ ...base, relay: 'embedded' });
    await h.push(SETTINGS);
    await h.wait(200);
    await p.evaluate(() => openSettings());
    await h.wait(300);
    check('no shop offered: no booking', !(await p.isVisible(BOX)));

    await h.push({ ...base, relay: 'embedded', relayShop: true });
    await h.wait(200);
    check('offered: the booking with price and what the relay sees', await p.isVisible(`${BOX} .relay-order`)
        && (await p.textContent(`${BOX} .relay-order`)).includes('€9') && (await p.textContent(`${BOX} .relay-order`)).includes('cannot read your chats'));
    const offer = await p.textContent(`${BOX} .relay-order`);
    check('offered: provider, VAT, EU and age before the order', ['incl. VAT', 'Flowdesk GmbH', 'EU only', '18 or older'].every((x) => offer.includes(x)), offer);
    check('offered without the shop address: no legal links', (await p.$$(`${BOX} .relay-order a[target="_blank"]`)).length === 0);
    await h.push({ ...base, relay: 'embedded', relayShop: true, relayShopUrl: 'https://relay.openfolk.app' });
    await h.wait(200);
    const legal = await p.evaluate((sel) => [...document.querySelectorAll(`${sel} .relay-order a`)].map((a) => `${a.textContent}=${a.getAttribute('href')}|${a.getAttribute('target')}`), BOX);
    check('offered: terms, cancellation policy and privacy from the shop, in a new window', legal.join(',') === 'Terms=https://relay.openfolk.app/terms?lang=en|_blank,Cancellation policy=https://relay.openfolk.app/withdrawal?lang=en|_blank,Privacy=https://relay.openfolk.app/privacy?lang=en|_blank', legal);
    await h.push({ ...base, relay: 'embedded', relayShop: true, relayShopUrl: 'http://evil.example' });
    await h.wait(200);
    check('a shop address that is no https: no links', (await p.$$(`${BOX} .relay-order a`)).length === 0);
    await h.push({ ...base, relay: 'embedded', relayShop: true });
    await h.wait(200);

    h.sent.length = 0;
    await p.click(`${BOX} .relay-order button`);
    await h.wait(300);
    const sent = h.sent.find((x) => x.type === 'relay_order');
    check('book: the order goes to that machine, in the page language', sent?.machine === 'desk' && sent.action === 'start' && sent.locale === 'en', sent);
    check('book: the button waits', await p.isDisabled(`${BOX} .relay-order button`));

    await h.push({ type: 'error', machine: 'desk', request: 'relay_order', message: 'No relay can be booked right now: all are taken.' });
    await h.wait(200);
    check('refused: the reason, the button free again', (await p.textContent(`${BOX} .relay-order .error`)).includes('all are taken')
        && !(await p.isDisabled(`${BOX} .relay-order button`)));

    await h.push({ ...base, relay: 'embedded', relayShop: true, relayOrder: { state: 'pending', checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_test_1' } });
    await h.wait(200);
    const pay = await p.$(`${BOX} a.btn`);
    check('waiting: the payment page as a link to a new window', (await pay?.getAttribute('href')) === 'https://checkout.stripe.com/c/pay/cs_test_1'
        && (await pay?.getAttribute('target')) === '_blank' && (await p.textContent(`${BOX} .relay-order`)).includes('Waiting for the payment'));
    check('waiting: the error of before is gone', !(await p.isVisible(`${BOX} .relay-order .error`)));
    h.sent.length = 0;
    await p.click(`${BOX} .relay-order button:has-text("Cancel order")`);
    await h.wait(300);
    check('cancel: sent to the machine', h.sent.some((x) => x.type === 'relay_order' && x.action === 'cancel' && x.machine === 'desk'));

    await h.push({ ...base, relay: 'embedded', relayShop: true, relayOrder: { state: 'paid' } });
    await h.wait(200);
    check('paid: being set up, nothing to click', (await p.textContent(`${BOX} .relay-order`)).includes('being set up') && !(await p.$(`${BOX} .relay-order button`)));

    // The booked relay is claimed: only an https link is followed
    await h.push({ type: 'relay_claimed', machine: 'desk', url: 'javascript:alert(1)' });
    await h.wait(1500);
    check('claimed: a link that is no https is not followed', !p.url().startsWith('javascript'));

    await h.push({ ...base, relay: 'embedded', relayShop: true, relayOrder: { state: 'expired' } });
    await h.wait(200);
    check('expired: says so, order again or close', (await p.textContent(`${BOX} .relay-order .error`)).includes('expired')
        && (await p.evaluate((sel) => [...document.querySelectorAll(`${sel} button`)].map((b) => b.textContent).join('|'), BOX)) === 'Order again|Close');

    await h.push({ ...base, relay: 'embedded', relayShop: true, relayOrder: { state: 'failed', message: 'The relay shop does not know this order (any more).' } });
    await h.wait(200);
    check('failed: the reason from the machine', (await p.textContent(`${BOX} .relay-order .error`)).includes('does not know'));

    // ---- The way back
    check('embedded relay: no way back offered', !(await p.isVisible(LEAVE)));
    await h.push({ ...base, relay: 'remote', relayLeave: true });
    await h.wait(200);
    check('a claimed relay: the way back offered, no booking', await p.isVisible(`${LEAVE} .relay-leave`) && !(await p.isVisible(BOX)));
    h.sent.length = 0;
    await p.click(`${LEAVE} .relay-leave button`);
    await h.wait(300);
    check('way back: asks first, saying what is lost', (await p.textContent('body')).includes('lose the connection'));
    await p.click('.modal button[data-cancel], dialog button[data-cancel], button[data-cancel]');
    await h.wait(300);
    check('way back: cancelled, nothing sent', !h.sent.some((x) => x.type === 'relay_leave'));
    await p.click(`${LEAVE} .relay-leave button`);
    await h.wait(300);
    await p.click('button[type="submit"]:has-text("Back to the built-in relay")');
    await h.wait(300);
    check('way back: sent to that machine', h.sent.some((x) => x.type === 'relay_leave' && x.machine === 'desk'));
    await h.push({ type: 'relay_left', machine: 'desk', url: 'https://elsewhere.example/#pair=x' });
    await h.wait(1500);
    check('way back: a link elsewhere than this computer is not followed', !p.url().includes('elsewhere.example'));
    await h.push({ type: 'error', machine: 'desk', request: 'relay_leave', message: 'The embedded relay did not start: port taken' });
    await h.wait(200);
    check('way back refused: the reason', (await p.textContent(`${LEAVE} .relay-leave .error`)).includes('port taken'));
    check('a claimed relay of its own: no subscription links', (await p.$$(`${LEAVE} .relay-leave a`)).length === 0);
    await h.push({ ...base, relay: 'remote', relayLeave: true, relayAccount: 'https://relay.openfolk.app/account' });
    await h.wait(200);
    const sub = await p.evaluate((sel) => [...document.querySelectorAll(`${sel} .relay-leave a`)].map((a) => `${a.textContent}=${a.getAttribute('href')}`), LEAVE);
    check('a booked relay: manage the subscription and cancel, at the shop', sub.join(',') === 'Manage subscription=https://relay.openfolk.app/account,Cancel=https://relay.openfolk.app/cancel?lang=en', sub);
    check('no script errors', h.errors.length === 0, h.errors);

    // The backend sends the link of the booked relay and the state without the booking right after each other: the page
    // follows the link even when the booking is gone already
    const f = await start({ bots: [], online: ['desk'], device: 'test' });
    await f.push({ ...base, relay: 'embedded', relayShop: true, relayOrder: { state: 'claiming' } });
    await f.wait(200);
    await f.push({ ...base, relay: 'remote', relayLeave: true });
    await f.push({ type: 'relay_claimed', machine: 'desk', url: 'http://booked.local/#pair=one-time' });
    await f.wait(1600);
    check('booked: an http link is not followed', !f.page.url().includes('booked.local'));
    await f.push({ ...base, relay: 'embedded', relayShop: true, relayOrder: { state: 'claiming' } });
    await f.push({ ...base, relay: 'remote', relayLeave: true });
    await f.push({ type: 'relay_claimed', machine: 'desk', url: 'https://booked.local/#pair=one-time' });
    // an https host the test cannot serve: the request for it is the proof
    const followed = await f.page.waitForRequest((r) => new URL(r.url()).host === 'booked.local' && r.isNavigationRequest(), { timeout: 5000 }).then(() => true, () => false);
    check('booked: the page follows the link of the booked relay, after the booking is gone', followed, f.page.url());
    await f.close();

    // Back from a booked relay: the subscription runs on, managing it stays on offer until hidden
    const k = await start({ bots: [], online: ['desk'], device: 'test' });
    await k.push({ ...base, relay: 'embedded', relayShop: true, relayShopUrl: 'https://relay.openfolk.app', relayAccount: 'https://relay.openfolk.app/account', relayAccountKept: true });
    await k.push(SETTINGS);
    await k.wait(200);
    await k.page.evaluate(() => openSettings());
    await k.wait(300);
    const hrefs = await k.page.evaluate((sel) => [...document.querySelectorAll(`${sel} a`)].map((a) => a.getAttribute('href')), BOX);
    check('kept: manage and cancel links next to the offer', hrefs.includes('https://relay.openfolk.app/account') && hrefs.includes('https://relay.openfolk.app/cancel?lang=en')
        && (await k.page.textContent(`${BOX} .relay-order`)).includes('keeps running'), hrefs);
    k.sent.length = 0;
    await k.page.click(`${BOX} .relay-order button:has-text("Hide")`);
    await k.wait(300);
    check('kept: "Hide" asks the machine to forget it', k.sent.some((x) => x.type === 'relay_order' && x.action === 'forget' && x.machine === 'desk'));
    await k.push({ ...base, relay: 'embedded', relayShop: true, relayShopUrl: 'https://relay.openfolk.app' });
    await k.wait(200);
    check('kept: gone once hidden, the offer stays', !(await k.page.textContent(`${BOX} .relay-order`)).includes('keeps running')
        && await k.page.isVisible(`${BOX} .relay-order button:has-text("Book a relay")`));
    await k.push({ ...base, relay: 'embedded', relayAccount: 'javascript:alert(1)/account', relayAccountKept: true });
    await k.wait(200);
    check('kept: no link from an address that is no https', !(await k.page.$(`${BOX} a[href^="javascript"]`)));
    await k.close();

    // German
    const d = await start({ bots: [], online: ['desk'], device: 'test', language: 'de' });
    await d.push({ ...base, relay: 'embedded', relayShop: true });
    await d.push(SETTINGS);
    await d.wait(200);
    await d.page.evaluate(() => openSettings());
    await d.wait(300);
    check('German: the offer', (await d.page.textContent(`${BOX} .relay-order`)).includes('9 €') && (await d.page.textContent(`${BOX} h4`)) === 'Relay buchen');
    await d.close();
}
