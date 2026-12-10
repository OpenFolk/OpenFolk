// A routine in an empty session of its own (token management, 2026-12-10): the editor has the switch, on for a new
// routine, off for one from before the field (it keeps the main chat), and a change saves at once.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('anna', 'Anna')] });
    const p = h.page;
    const sent = (type) => h.sent.filter((f) => f.type === type);

    await p.evaluate(() => { window.state.infoBot = 'anna'; openRoutineEditor(null); });
    await h.wait(150);
    check('a new routine: on, with the hint', await p.isChecked('#routine-fresh') && (await p.textContent('#routine-form')).includes('saves tokens'));
    await p.keyboard.press('Escape');
    await h.wait(100);

    await p.evaluate(() => openRoutineEditor({ id: 'r1', botId: 'anna', name: 'Old', cron: '30 7 * * 1-5', prompt: 'Report', enabled: true }));
    await h.wait(150);
    check('a routine from before the field: off (the main chat)', !(await p.isChecked('#routine-fresh')));
    await p.check('#routine-fresh');
    await h.wait(200);
    check('switched on: saved at once with fresh', sent('routine_save').at(-1)?.routine.fresh === true, sent('routine_save').at(-1)?.routine);
    await p.keyboard.press('Escape');
    await h.wait(100);

    await p.evaluate(() => openRoutineEditor({ id: 'r2', botId: 'anna', name: 'New', cron: '0 8 * * *', prompt: 'Check', enabled: true, fresh: true }));
    await h.wait(150);
    check('one with fresh: on', await p.isChecked('#routine-fresh'));
    await p.uncheck('#routine-fresh');
    await h.wait(200);
    check('switched off: saved with fresh false', sent('routine_save').at(-1)?.routine.fresh === false);
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
