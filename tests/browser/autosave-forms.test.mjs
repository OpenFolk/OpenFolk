// No Save button in OpenFolk: editing a group or a routine saves every change by itself (typing after a pause, a choice
// at once, a change still waiting when the dialog closes); creating a new one keeps its "Create" button.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('anna', 'Anna'), bot('bert', 'Bert')],
        groups: [{ id: 'team', name: 'Team', avatar: '', members: ['anna', 'bert'], createdAt: '', updatedAt: '' }],
    });
    const p = h.page;
    const sent = (type) => h.sent.filter((f) => f.type === type);

    // ---- a group
    await p.evaluate(() => openGroupEditor(group('g:team')));
    await h.wait(150);
    check('group: no Save button, "Close"', !(await p.isVisible('#group-form button[type=submit]')) && (await p.textContent('#group-form .actions [data-close]')) === 'Close');
    await p.fill('#group-name', 'Core team');
    await h.wait(300);
    check('group: typing not at once', sent('group_save').length === 0);
    await h.wait(900);
    check('group: saved after a pause, the editor stays', sent('group_save').at(-1)?.group.name === 'Core team' && await p.isVisible('#group-form') && (await p.textContent('#group-form .autosave-line')) === 'Saved');
    await p.uncheck('#group-members input[value=bert]');
    await h.wait(200);
    check('group: fewer than two bots is not saved, the reason shows', sent('group_save').length === 1 && await p.isVisible('#group-error'));
    await p.check('#group-members input[value=bert]');
    await p.fill('#group-name', 'Core');
    await p.keyboard.press('Escape');
    await h.wait(150);
    check('group: closing right after typing saves it', sent('group_save').at(-1)?.group.name === 'Core' && await p.isHidden('#group-form'));
    await p.evaluate(() => openGroupEditor(null));
    await h.wait(150);
    check('a new group keeps its "Create" button', (await p.textContent('#group-form button[type=submit]')) === 'Create' && await p.isVisible('#group-form button[type=submit]'));
    await p.keyboard.press('Escape');

    // ---- a routine
    await p.evaluate(() => { window.state.infoBot = 'anna'; openRoutineEditor({ id: 'r1', botId: 'anna', name: 'Morning', cron: '30 7 * * 1-5', prompt: 'Report', enabled: true }); });
    await h.wait(150);
    check('routine: no Save button', !(await p.isVisible('#routine-form button[type=submit]')));
    await p.uncheck('#routine-enabled');
    await h.wait(200);
    const r = sent('routine_save').at(-1);
    check('routine: a switch saves at once, as it is', r?.routine.id === 'r1' && r.routine.enabled === false && r.routine.cron === '30 7 * * 1-5' && r.routine.prompt === 'Report', r?.routine);
    await p.fill('#routine-prompt', 'Report, short');
    await p.keyboard.press('Escape');
    await h.wait(150);
    check('routine: closing saves the text typed', sent('routine_save').at(-1)?.routine.prompt === 'Report, short' && sent('routine_save').length === 2);
    await p.evaluate(() => openRoutineEditor(null));
    await h.wait(150);
    check('a new routine keeps "Create"', await p.isVisible('#routine-form button[type=submit]'));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
