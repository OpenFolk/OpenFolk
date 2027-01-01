// Under 18 where the law makes the app ask for the age (California, AB 1043): a page instead of the app. Only in the
// mobile apps and only on a clear answer of the system; anything else leaves the app usable. The Capacitor bridge is a
// stand-in whose answer the test chooses; its key store survives a reload, as the phone's does.
function fakePhone({ platform, answer, stored }) {
    const read = () => JSON.parse(localStorage.getItem('fake-secure') || '{}');
    if (!localStorage.getItem('fake-secure')) localStorage.setItem('fake-secure', JSON.stringify(stored ? { age: stored } : {}));
    if (!localStorage.getItem('fake-answer')) localStorage.setItem('fake-answer', JSON.stringify(answer));
    localStorage.setItem('openfolk-relay', 'https://relay.example.com');
    window.__asked = 0;
    window.__log = [];
    for (const k of ['log', 'info', 'warn', 'error']) {
        const real = console[k].bind(console);
        console[k] = (...a) => { window.__log.push(a.map(String).join(' ')); real(...a); };
    }
    const own = {
        secureGet: async ({ key }) => ({ value: read()[key] || '' }),
        secureSet: async ({ key, value }) => localStorage.setItem('fake-secure', JSON.stringify({ ...read(), [key]: value })),
        secureRemove: async ({ key }) => { const s = read(); delete s[key]; localStorage.setItem('fake-secure', JSON.stringify(s)); },
        setBadge: async () => undefined,
        keepScreenOn: async () => undefined,
        ageSignal: async () => {
            window.__asked++;
            const a = JSON.parse(localStorage.getItem('fake-answer') || 'null');
            if (a === 'reject') throw new Error('age signal not available');
            if (a === 'never') return new Promise(() => undefined);
            return a;
        },
    };
    // an app from before this method
    if (answer === 'old') delete own.ageSignal;
    window.Capacitor = {
        isNativePlatform: () => true,
        getPlatform: () => platform,
        isPluginAvailable: (name) => name === 'OpenFolk',
        registerPlugin: () => own,
    };
}

const MINOR = { required: true, bracket: 'minor' };
const ADULT = { required: true, bracket: 'adult' };
const KEPT = '{"bracket":"minor","date":"2027-01-01"}';

export default async function ({ start, check }) {
    const phone = async (answer, { platform = 'ios', stored = '', ...o } = {}) => {
        const h = await start({ secure: true, ...o, before: { content: `(${fakePhone})(${JSON.stringify({ platform, answer, stored })})` } });
        await h.wait(400);
        return h;
    };
    const kept = (h) => h.page.evaluate(() => JSON.parse(localStorage.getItem('fake-secure') || '{}').age || '');
    const shown = (h) => h.page.isVisible('#age-page');
    const connected = (h) => h.sent.some((f) => f.type === 'auth');

    // ---- the app stays usable
    for (const [name, answer] of /** @type {[string, any][]} */ ([
        ['no duty', { required: false, bracket: 'unknown' }],
        // the plugin never answers so; the web app holds to the duty all the same
        ['no duty, an age all the same', { required: false, bracket: 'minor' }],
        ['18 or older', ADULT],
        ['declined or no account', { required: true, bracket: 'unknown' }],
        ['an error, no network, no Play Store', 'reject'],
        ['a dialog of the system nobody answers', 'never'],
        ['an app without the method', 'old'],
    ])) {
        const h = await phone(answer);
        check(`${name}: the app opens, nothing is kept`, !(await shown(h)) && connected(h) && (await kept(h)) === '', { shown: await shown(h), connected: connected(h), kept: await kept(h) });
        await h.close();
    }

    // ---- under 18
    const h = await phone(MINOR);
    const p = h.page;
    check('under 18: the page instead of the app', await shown(h) && (await p.textContent('#age-title')) === 'OpenFolk is for adults');
    check('… on top of everything, the app behind it out of reach', await p.evaluate(() => document.getElementById('age-page').contains(document.elementFromPoint(200, 400)) && document.getElementById('app').closest('[inert]') !== null));
    check('… names the account of this system only', (await p.textContent('#age-page')).includes('Apple Account') && !/Google|Play/.test(await p.textContent('#age-page')));
    const entry = JSON.parse(await kept(h) || '{}');
    check('… kept on the device: the bracket and the day, nothing else', entry.bracket === 'minor' && /^\d{4}-\d\d-\d\d$/.test(entry.date) && Object.keys(entry).length === 2, entry);
    const before = h.sent.length;
    await p.evaluate(async () => (await import('/js/connection.js')).connect());
    await h.wait(200);
    check('… no new connection', h.sent.length === before, h.sent.slice(before));
    check('… nothing about it in a frame or in the log', !/minor|bracket|ageSignal/i.test(JSON.stringify(h.sent) + (await p.evaluate(() => window.__log.join('\n')))));

    // the next start without network: still the page, and not connected at all
    await p.evaluate(() => localStorage.setItem('fake-answer', '"reject"'));
    h.sent.length = 0;
    await p.reload();
    await h.wait(400);
    check('next start, no answer: the page stays, no connection', await shown(h) && !connected(h) && (await p.evaluate(() => window.__asked)) === 1);
    await p.click('#age-again');
    await h.wait(200);
    check('"Check again" asks once more', (await p.evaluate(() => window.__asked)) === 2 && await shown(h) && await p.isEnabled('#age-again'));
    await p.evaluate((a) => localStorage.setItem('fake-answer', JSON.stringify(a)), ADULT);
    await p.click('#age-again');
    await h.wait(900);
    check('of age after all: the app opens and the note is gone', !(await shown(h)) && connected(h) && (await kept(h)) === '');
    await h.close();

    const moved = await phone({ required: false, bracket: 'unknown' }, { stored: KEPT });
    await moved.wait(500);
    check('the duty no longer applies: the app opens again', !(await shown(moved)) && connected(moved) && (await kept(moved)) === '');
    await moved.close();

    // ---- Android
    const android = await phone(MINOR, { platform: 'android', language: 'de' });
    const text = await android.page.textContent('#age-page');
    check('Android, German: the page names Google, not Apple', await shown(android) && text.includes('OpenFolk ist für Erwachsene') && text.includes('Google-Konto') && !text.includes('Apple'), text);
    await android.close();
    const verify = await phone({ required: true, bracket: 'unknown', verify: true }, { platform: 'android' });
    check('the age not confirmed in the Play Store: a note, the app stays usable', !(await shown(verify)) && connected(verify) && (await verify.page.textContent('#toast')).includes('Play Store'));
    await verify.close();

    // ---- the browser asks nobody
    const web = await start({});
    await web.wait(300);
    check('browser: never the page', !(await shown(web)) && connected(web));
    await web.close();
}
