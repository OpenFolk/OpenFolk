// Store screenshots of the web app on the demo relay, signed in with a reviewer account (never real people or data).
// The password comes from 1Password (op, vault Dev, item "OpenFolk Demo (App-Prüfung)") and is never printed.
// Uses Playwright from the repository root (npm install there once).
//
//   node mobile/store/screenshots.mjs [--only=iphone,ipad,play] [--lang=en,de]
//
// Output: mobile/store/screenshots/<device>/<lang>/NN-<name>.png
//   iphone  1206×2622 (App Store 6.3", required)
//   ipad    2064×2752 (App Store 13", because the app supports iPad)
//   play    1080×2160 (Google Play phone, aspect ratio at most 2:1)

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'screenshots');
const RELAY = 'https://demo.openfolk.app';
const ACCOUNT = 'Apple Review';
const DEVICES = {
    iphone: { viewport: { width: 402, height: 874 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
    ipad: { viewport: { width: 1032, height: 1376 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
    play: { viewport: { width: 360, height: 720 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
};
const LOCALES = { en: 'en-US', de: 'de-DE' };
/** What the demo bot is asked per language, so the chat shows a real answer. */
const PROMPT = {
    en: 'What can you do for me, in three short points?',
    de: 'Was kannst du für mich tun, in drei kurzen Punkten?',
};

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const only = (args.only || Object.keys(DEVICES).join(',')).split(',');
const langs = (args.lang || 'en,de').split(',');

function password() {
    const item = JSON.parse(execFileSync('op', ['item', 'get', 'OpenFolk Demo (App-Prüfung)', '--vault', 'Dev', '--format', 'json'], { encoding: 'utf8' }));
    const field = item.fields.find((f) => f.label === 'Passwort');
    if (!field?.value) throw new Error('no password in the 1Password item');
    return field.value;
}

async function signIn(page, secret) {
    await page.goto(RELAY);
    await page.waitForSelector('#login:not([hidden]), #app:not([hidden])', { timeout: 30000 });
    if (await page.locator('#login').isVisible()) {
        const method = page.locator('#login-method');
        if (await method.isVisible()) await method.selectOption('password').catch(() => {});
        await page.click('#login-other-account');
        await page.fill('#login-account', ACCOUNT);
        await page.fill('#login-token', secret);
        await page.fill('#login-name', 'Store screenshots');
        await page.click('#login-form button[type=submit]');
        await page.waitForSelector('#login', { state: 'hidden', timeout: 30000 });
    }
    await page.waitForTimeout(2500);
}

const shot = async (page, dir, name) => {
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${name}.png`);
    await page.screenshot({ path: file });
    console.log(path.relative(HERE, file));
};

const secret = password();
const asked = new Set();
const browser = await chromium.launch();
try {
    for (const lang of langs) {
        for (const device of only) {
            const context = await browser.newContext({ ...DEVICES[device], locale: LOCALES[lang], colorScheme: 'light' });
            const page = await context.newPage();
            const dir = path.join(OUT, device, lang);
            await signIn(page, secret);
            await shot(page, dir, '01-chats');
            // Open the first bot chat and ask the demo bot something
            await page.locator('#chat-list li[data-chat]').first().click();
            await page.waitForTimeout(1500);
            // Ask once per language (first device); the other devices show the same exchange
            if (!asked.has(lang)) {
                asked.add(lang);
                await page.locator('textarea[data-el=text]:visible').first().fill(PROMPT[lang]);
                await page.locator('button[data-el=btn-send]:visible').first().click();
                await page.waitForTimeout(25000);
            }
            await shot(page, dir, '02-chat');
            await context.close();
        }
    }
} finally {
    await browser.close();
}
