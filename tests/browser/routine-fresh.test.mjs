// Every routine runs in an empty session of its own (decided by the user, 2026-12-17): the editor has no switch for
// it any more, and a save sends no `fresh` field.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('anna', 'Anna')] });
    const p = h.page;
    const sent = (type) => h.sent.filter((f) => f.type === type);

    await p.evaluate(() => { window.state.infoBot = 'anna'; openRoutineEditor(null); });
    await h.wait(150);
    check('a new routine: no switch, no hint', (await p.$('#routine-fresh')) === null && !(await p.textContent('#routine-form')).includes('saves tokens'));
    await p.keyboard.press('Escape');
    await h.wait(100);

    await p.evaluate(() => openRoutineEditor({ id: 'r1', botId: 'anna', name: 'Old', cron: '30 7 * * 1-5', prompt: 'Report', enabled: true, fresh: true }));
    await h.wait(150);
    await p.uncheck('#routine-enabled');
    await h.wait(200);
    const last = sent('routine_save').at(-1)?.routine;
    check('a change saves without the field', !!last && !('fresh' in last) && last.enabled === false, last);
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
