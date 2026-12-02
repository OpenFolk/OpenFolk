// The column next to the settings: with room and pinned it shows by itself with the tab "Info", what each block means,
// the block in view marked; the "i" in the head folds it away and back, the pin unpins it. Narrow it opens over the
// settings with the "i" and closes with its x.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ context: { isMobile: false, hasTouch: false }, bots: [bot('anna', 'Anna')] });
    const p = h.page;
    await p.setViewportSize({ width: 1600, height: 900 });
    await h.wait(200);
    await p.evaluate(() => openSettings());
    await h.wait(400);
    const docked = () => p.evaluate(() => document.getElementById('settings').classList.contains('side-docked') && !document.getElementById('settings-side').hidden);
    check('wide: the column shows by itself, pinned', await docked() && (await p.getAttribute('#settings-side-pin', 'aria-pressed')) === 'true');
    const titles = await p.$$eval('#settings-info .settings-info-block h4', (x) => x.map((k) => k.textContent));
    check('an explanation per block, under its heading', titles[0] === 'AI services' && titles.includes('Appearance') && titles.includes('Machines') && titles.includes('Vault'), titles);
    check('the block at the top marked', (await p.$eval('#settings-info .settings-info-block.on h4', (k) => k.textContent)) === 'AI services');
    await p.click('#settings-tabs .conv-tab:has-text("Notifications")');
    await h.wait(300);
    check('a block chosen: its explanation marked', (await p.$eval('#settings-info .settings-info-block.on h4', (k) => k.textContent)) === 'Notifications');
    await p.click('#settings-side-toggle');
    await h.wait(200);
    check('the "i": folded away', !(await docked()) && await p.isHidden('#settings-side'));
    await p.click('#settings-side-toggle');
    await h.wait(200);
    check('… and back', await docked());
    await p.click('#settings-side-pin');
    await h.wait(200);
    check('unpinned: gone', await p.isHidden('#settings-side'));
    await p.click('#settings-side-toggle');
    await h.wait(200);
    await p.click('#settings-side-pin');
    await h.wait(200);
    check('pinned again: a column', await docked());

    await p.setViewportSize({ width: 390, height: 800 });
    await h.wait(400);
    check('narrow: not shown by itself', await p.isHidden('#settings-side'));
    await p.click('#settings-side-toggle');
    await h.wait(200);
    check('the "i": over the settings', await p.isVisible('#settings-side') && await p.evaluate(() => document.getElementById('settings').classList.contains('side-over')));
    await p.click('#settings-side-close');
    await h.wait(200);
    check('its x closes it', await p.isHidden('#settings-side'));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
