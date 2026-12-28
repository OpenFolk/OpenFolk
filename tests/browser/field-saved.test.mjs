// "Saved" right at the field, everywhere in the app (wish of the user, 2026-12-28): a green frame and a check once the
// answer is there, also when the list is drawn anew with it; red with "Not saved" when refused or without a connection.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const routine = (o = {}) => ({ id: 'r1', botId: 'anna', name: 'Morning', cron: '30 7 * * 1-5', prompt: 'Report', enabled: true, ...o });
    let answer = true;
    const h = await start({
        bots: [bot('anna', 'Anna', { machine: 'desk' }), bot('bert', 'Bert', { machine: 'desk' })],
        groups: [{ id: 'team', name: 'Team', avatar: '', members: ['anna', 'bert'], createdAt: '', updatedAt: '' }],
        onSend: async (f, push, state) => {
            if (!answer) return;
            if (f.type === 'routine_save') await push({ type: 'routines', machine: 'desk', routines: [routine(f.routine)] });
            if (f.type === 'group_save' || f.type === 'bot_save') await push({ type: 'bots', machine: 'desk', bots: state.bots, groups: state.groups, categories: [], states: {}, activity: {}, activeChats: {}, approvals: [] });
            if (f.type === 'push_settings') await push({ type: 'push_settings', machine: 'desk', settings: { kinds: f.kinds } });
        },
    });
    const p = h.page;
    /** What shows where: the fields framed, the texts beside labels, the checks on corners. */
    const marks = () => p.evaluate(() => ({
        ok: [...document.querySelectorAll('.is-saved')].map((x) => x.id || x.getAttribute('aria-label') || x.className),
        bad: [...document.querySelectorAll('.is-not-saved')].map((x) => x.id || x.getAttribute('aria-label') || x.className),
        text: [...document.querySelectorAll('.field-saved')].map((x) => x.textContent || x.getAttribute('aria-label')),
    }));
    const is = (m, ok, bad, text) => JSON.stringify(m) === JSON.stringify({ ok, bad, text });

    // ---- a routine's editor
    await p.evaluate((r) => { window.state.infoBot = 'anna'; window.state.routines = [r]; openRoutineEditor(r); }, routine());
    await h.wait(150);
    answer = false;
    await p.uncheck('#routine-enabled');
    await h.wait(200);
    check('routine: nothing at the field before the answer', is(await marks(), [], [], []), await marks());
    await h.push({ type: 'routines', machine: 'desk', routines: [routine({ enabled: false })] });
    await h.wait(100);
    check('routine: the answer frames the switch and says "Saved"', is(await marks(), ['routine-enabled'], [], ['Saved']), await marks());
    answer = true;
    await p.fill('#routine-name', 'Early');
    await h.wait(1000);
    check('routine: the name typed, one mark at a time', is(await marks(), ['routine-name'], [], ['Saved']), await marks());
    const frame = await p.evaluate(() => { const x = document.getElementById('routine-name'); const probe = document.body.appendChild(document.createElement('i')); probe.style.color = 'var(--ok)'; const ok = getComputedStyle(probe).color; probe.remove(); return { focused: document.activeElement === x, green: getComputedStyle(x).outlineColor === ok }; });
    check('… its frame is green though the cursor is still in it', frame.focused && frame.green, frame);
    await h.wait(2400);
    check('… gone after two seconds', is(await marks(), [], [], []), await marks());
    // refused
    answer = false;
    await p.fill('#routine-name', 'Early bird');
    await h.wait(1000);
    await h.push({ type: 'error', machine: 'desk', request: 'routine_save', message: 'No' });
    await h.wait(100);
    check('refused: the field in red, "Not saved"', is(await marks(), [], ['routine-name'], ['Not saved']), await marks());
    check('… and the line of the form says it too', (await p.textContent('#routine-form .autosave-line')) === 'Not saved');
    const sentBefore = h.sent.filter((f) => f.type === 'routine_save').length;
    await p.evaluate(() => document.getElementById('routine-name').dispatchEvent(new Event('change', { bubbles: true })));
    await h.wait(150);
    check('… leaving the field sends the refused text no second time and does not call it saved', h.sent.filter((f) => f.type === 'routine_save').length === sentBefore && (await p.textContent('#routine-form .autosave-line')) === 'Not saved');
    await p.evaluate(() => document.querySelectorAll('.dialog-ok, #dialog-ok').forEach((x) => /** @type {HTMLElement} */ (x).click()));
    answer = true;
    await p.keyboard.press('Escape');
    await h.wait(200);

    // ---- the switch of a routine on the bot's page: its list is drawn anew by the answer
    await p.evaluate(() => openInfo('anna'));
    await h.wait(300);
    await h.push({ type: 'routines', machine: 'desk', routines: [routine()] });
    await h.wait(200);
    await p.evaluate(() => document.querySelector('#info-routines input.switch')?.setAttribute('data-old', '1'));
    await p.locator('#info-routines input.switch').click();
    await h.wait(150);
    const sw = await p.evaluate(() => { const x = document.querySelector('#info-routines input.switch'); return { fresh: !x?.hasAttribute('data-old'), saved: x?.classList.contains('is-saved') }; });
    check('the switch in the list: drawn anew, and marked', sw.fresh && sw.saved, sw);
    check('… with the check on its corner', (await p.locator('.field-saved.at-corner').count()) === 1);
    const lines = await p.evaluate(() => { const a = document.querySelector('.field-saved.at-corner').getBoundingClientRect(); const b = document.querySelector('#info-routines input.switch').getBoundingClientRect(); return Math.abs(a.x + a.width / 2 - b.right) < 3 && Math.abs(a.y + a.height / 2 - b.top) < 3; });
    check('… exactly there', lines);

    // ---- a group
    await p.evaluate(() => openGroupEditor(group('g:team')));
    await h.wait(150);
    await p.fill('#group-name', 'Core');
    // a tap beside the field during the pause does not take the mark away
    await p.evaluate(() => document.getElementById('group-form').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
    await h.wait(1000);
    check('group: the name is marked', is(await marks(), ['group-name'], [], ['Saved']), await marks());
    await p.keyboard.press('Escape');

    // ---- push: the select's label stands beside it
    await p.evaluate(() => { openSettings(); window.state.pushSettings = { kinds: {} }; });
    await h.push({ type: 'push_settings', machine: 'desk', settings: { kinds: { answer: 'normal' } } });
    await h.wait(200);
    const kind = await p.evaluate(() => { const s = /** @type {HTMLSelectElement} */ (document.querySelector('#push-kinds select, [id^=push-kind-]')); s.value = s.options[0].value; s.dispatchEvent(new Event('change', { bubbles: true })); return s.id; });
    await h.wait(100);
    const at = await p.evaluate((id) => document.getElementById(id)?.classList.contains('is-saved'), kind);
    const shown = await p.evaluate((id) => document.getElementById(id)?.getClientRects().length, kind);
    check('push: the choice is marked where it is in sight', shown ? at === true : at === false, { shown, at });

    // ---- something this device keeps itself, and no connection
    await p.selectOption('#settings-theme', 'dark');
    await h.wait(100);
    check('colour scheme: framed at once', is(await marks(), ['settings-theme'], [], ['Saved']), await marks());
    await p.evaluate(() => closeDialog(document.getElementById('settings')));
    await p.evaluate(() => openGroupEditor(group('g:team')));
    await h.wait(150);
    await p.evaluate(() => { window.__realWs = window.state.ws; window.state.ws = null; });
    await p.fill('#group-name', 'Offline');
    await h.wait(1000);
    check('without a connection: "Not saved" at the field', is(await marks(), [], ['group-name'], ['Not saved']), await marks());
    check('… and in the line of the form', (await p.textContent('#group-form .autosave-line')) === 'Not saved');
    await p.evaluate(() => { window.state.ws = window.__realWs; });
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
