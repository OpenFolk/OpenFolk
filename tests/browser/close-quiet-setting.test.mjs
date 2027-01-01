// "Close quiet chats by themselves" in Setup (SharedSettings.closeQuietDays, 2026-12-29): never by default, saved on choosing.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('anna', 'Anna')] });
    const p = h.page;
    const settings = async (more) => {
        await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', apiKeys: {}, updatedAt: '2026-12-29T08:00:00Z', ...more } });
        await h.wait(50);
        await p.evaluate(() => renderSettings());
    };
    const shown = () => p.$eval('#settings-close-quiet', (x) => { const s = /** @type {HTMLSelectElement} */ (x); return { value: s.value, options: [...s.options].map((o) => o.textContent) }; });
    await settings({});
    await h.wait(100);
    let s = await shown();
    check('never by default, with 7, 14 and 30 days to choose', s.value === '0' && s.options.join('|') === 'Never|after 7 days|after 14 days|after 30 days', s);
    await p.evaluate(() => { const x = /** @type {HTMLSelectElement} */ (document.getElementById('settings-close-quiet')); x.value = '14'; x.dispatchEvent(new Event('change', { bubbles: true })); });
    await h.wait(100);
    const saved = h.sent.findLast((f) => f.type === 'settings_save')?.settings;
    check('choosing saves it at once', saved?.closeQuietDays === 14, saved);
    await settings({ closeQuietDays: 21 });
    await h.wait(100);
    s = await shown();
    check('another number of days, set by a bot, is shown', s.value === '21' && s.options.includes('after 21 days'), s);
    check('no page errors', h.errors.length === 0, h.errors);
    await h.close();
}
