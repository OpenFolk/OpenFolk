// Routines of the quiet hours in the panel at the top (2026-12-27): stays until closed, a row leads to the report, read on
// another device it goes. Also its hours in the settings, "own chat" in the routine editor and a run without news.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const now = new Date().toISOString();
    const routines = [{ id: 'r1', botId: 'anna', name: 'Report', cron: '0 8 * * *', prompt: 'Go.', enabled: true, updatedAt: now, lastRun: now, lastStatus: 'ok',
        runs: [{ start: now, end: now, status: 'ok', quiet: true, note: '12 mails, all newsletters' }] }];
    const h = await start({ bots: [bot('anna', 'Anna'), bot('bert', 'Bert')],
        onSend: async (f, push) => {
            if (f.type === 'bot_info') await push({ type: 'bot_info', machine: 'desk', botId: f.botId, info: { skills: [], claudeMd: '', knowledge: [], routines } });
            if (f.type === 'routines') await push({ type: 'routines', machine: 'desk', routines });
        },
        history: { bert: [{ id: 'e1', role: 'assistant', botId: 'bert', text: 'The prices failed.', ts: now }] } });
    const p = h.page;
    const digest = (id, extra = {}) => ({ id, kind: 'routine', title: 'Routines: 1 ran, 1 failed', body: '', url: '/', ts: now, updatedAt: now,
        digest: { quiet: 2, items: [{ routineId: 'x', botId: 'bert', name: 'Prices', status: 'error', error: 'timeout', chatId: 'bert', entryId: 'e1' }, { routineId: 'r1', botId: 'anna', name: 'Report', status: 'ok', chatId: 'anna' }] }, ...extra });
    const list = (...l) => h.push({ type: 'notifications', machine: 'desk', list: l });
    const panel = p.locator('#top-notice');

    await list(digest('d1'));
    await h.wait(200);
    const text = await panel.textContent();
    check('the panel names what ran and failed', text.includes('1 ran, 1 failed') && text.includes('Bert · Prices') && text.includes('timeout') && text.includes('2 without news'), text);
    await list(digest('d1', { readAt: now }));
    await h.wait(200);
    check('read on another device: it goes', (await panel.count()) === 0);
    await list(digest('d2'));
    await h.wait(200);
    await panel.locator('.top-notice-row', { hasText: 'Prices' }).click();
    await h.wait(300);
    check('a row opens the report and puts the panel away', (await panel.count()) === 0 && (await p.locator('[data-el=messages]').first().textContent()).includes('The prices failed.'));
    check('… and marks it read', h.sent.some((f) => f.type === 'notification_read' && f.ids.includes('d2')));
    await list(digest('d2'));
    await h.wait(200);
    check('it does not come back', (await panel.count()) === 0);

    // the hours in the settings
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', apiKeys: {}, updatedAt: '2026-12-27T08:00:00Z' } });
    await h.wait(100);
    const saved = () => h.sent.findLast((f) => f.type === 'settings_save')?.settings.routineDigest;
    const set = async (id, change) => { await setNow(id, change); await h.wait(100); };
    const setNow = (id, change) => p.evaluate(([i, c]) => {
        const x = /** @type {HTMLInputElement} */ (document.getElementById(i));
        if (typeof c === 'boolean') x.checked = c; else x.value = c;
        x.dispatchEvent(new Event('change', { bubbles: true }));
    }, [id, change]);
    check('off by default, the times hidden', await p.evaluate(() => !document.getElementById('settings-digest').checked && document.getElementById('settings-digest-times').hidden));
    await set('settings-digest', true);
    check('switched on: 22:00 to 07:00', saved()?.from === '22:00' && saved()?.to === '07:00', saved());
    await set('settings-digest-to', '06:30');
    check('another time is saved', saved()?.to === '06:30', saved());
    await set('settings-digest', false);
    check('switched off: null', saved() === null, saved());

    // the routine: a run without news, a chat of its own
    await p.evaluate(() => openInfo('anna'));
    await h.wait(300);
    await p.locator('#info-routines li.routine .r-text').first().click();
    await p.waitForSelector('#detail-dialog:not([hidden])');
    const page = await p.textContent('#detail-body');
    check('the run says "nothing new" with the bot\'s note', page.includes('nothing new') && page.includes('12 mails, all newsletters'), page);
    await p.locator('[data-action=edit]').click();
    await h.wait(200);
    check('own chat: off by default', !(await p.isChecked('#routine-own-chat')));
    await p.check('#routine-own-chat');
    await h.wait(1000);
    check('… saved with the routine', h.sent.findLast((f) => f.type === 'routine_save')?.routine.ownChat === true);
}
