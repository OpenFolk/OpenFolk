// Routines of the quiet hours in the panel at the top (2026-12-27): stays until closed, a row leads to the report, read on
// another device it goes. Also its hours in the settings, "own chat" in the routine editor and a run without news.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const now = new Date().toISOString();
    const routines = [{ id: 'r1', botId: 'anna', name: 'Report', cron: '0 8 * * *', prompt: 'Go.', enabled: true, updatedAt: now, lastRun: now, lastStatus: 'ok',
        runs: [{ start: now, end: now, status: 'ok', quiet: true, note: '12 mails, all newsletters' }] }];
    const h = await start({ bots: [bot('anna', 'Anna', { conversations: [{ id: '0a0a0a0a', title: 'Applications', createdAt: now }, { id: '0b0b0b0b', title: 'Voice', talk: true, createdAt: now }, { id: '0c0c0c0c', title: 'Report', routine: 'r1', createdAt: now }] }), bot('bert', 'Bert')],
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
    const lastSave = () => h.sent.findLast((f) => f.type === 'routine_save')?.routine;
    check('reports in the main chat by default, no link', await p.inputValue('#routine-chat') === 'main' && await p.isHidden('#routine-chat-open'));
    const offered = await p.$$eval('#routine-chat option', (o) => o.map((x) => x.textContent));
    check('offered: main chat, its own by name, the existing ones that are free', offered.length === 3 && offered[1].includes('Report') && offered[2] === 'Applications', offered);
    await p.selectOption('#routine-chat', 'own');
    await h.wait(1000);
    check('its own chat: saved, and the link leads there', lastSave()?.ownChat === true && lastSave()?.chat === '' && (await p.textContent('#routine-chat-open')).includes('Report'), lastSave());
    await p.selectOption('#routine-chat', 'anna~0a0a0a0a');
    await h.wait(1000);
    check('an existing chat is saved with the routine', lastSave()?.ownChat === true && lastSave()?.chat === 'anna~0a0a0a0a', lastSave());
    if (process.env.SHOT) { await p.locator('#routine-chat-open').scrollIntoViewIfNeeded(); await p.screenshot({ path: process.env.SHOT }); }
    Object.assign(routines[0], { ownChat: true, chat: 'anna~0a0a0a0a' });
    await h.push({ type: 'routines', machine: 'desk', routines });
    await p.click('#routine-chat-open');
    await h.wait(300);
    check('the link opens it', await p.evaluate(() => document.getElementById('routine-editor').hidden) && (await p.locator('[data-el=messages]').count()) > 0);
    await p.evaluate(() => openInfo('anna'));
    await h.wait(300);
    await p.locator('#info-routines li.routine .r-text').first().click();
    await p.waitForSelector('#detail-dialog:not([hidden])');
    check('the routine\'s page names the chat', (await p.textContent('[data-action=routine-chat]')) === 'Applications');
}
