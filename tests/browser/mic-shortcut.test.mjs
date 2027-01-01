// Keyboard shortcuts in the settings: the microphone has no key at first; one recorded there starts the recording, a
// second press sends it. A key another command had moves over, the system's keys are refused, the choice stays.
export default async function ({ start, check }) {
    const h = await start({
        context: { isMobile: false, hasTouch: false },
        // test.local is no secure context: replace the microphone with a silent tone from the AudioContext
        before: () => {
            Object.defineProperty(window, 'isSecureContext', { get: () => true });
            Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => {
                const ctx = new AudioContext();
                const tone = ctx.createOscillator();
                const target = ctx.createMediaStreamDestination();
                tone.connect(target);
                tone.start();
                return target.stream;
            } } });
        },
    });
    const p = h.page;
    const recording = () => p.evaluate(() => !document.querySelector('[data-el=rec-send]').closest('[hidden]'));
    const chip = (id) => p.evaluate((x) => document.querySelector(`[data-key-edit="${x}"]`).textContent, id);
    await h.openChat('PDF');
    await p.locator('body').click({ position: { x: 5, y: 5 } });
    await p.keyboard.press('Alt+m');
    await h.wait(500);
    check('without a key of its own the microphone stays off', !(await recording()));

    await p.keyboard.press('Control+,');
    await h.wait(300);
    // one entry in the settings, its page in the settings dialog (2026-12-10)
    check('the settings show one entry with the count', !(await p.isVisible('#settings-keys-list')) && /\d+ of \d+ commands have a key/.test(await p.textContent('#settings-keys-sum')), await p.textContent('#settings-keys-sum'));
    await p.click('#settings-keys-open');
    await h.wait(200);
    check('a tap opens the list in the dialog', await p.isVisible('#settings-dialog #settings-keys-list'));
    check('the settings list every command, the new ones without a key', (await chip('mic')) === 'Not set' && (await chip('palette')).replace(/\s/g, '') === 'Ctrl+K', [await chip('mic'), await chip('palette')]);
    await p.click('[data-key-edit="mic"]');
    await p.keyboard.press('Control+c');
    await h.wait(100);
    check('Ctrl+C stays the system\'s', (await chip('mic')).startsWith('Press'), await chip('mic'));
    await p.keyboard.press('Alt+m');
    await h.wait(100);
    check('a recorded key is shown', (await chip('mic')).replace(/\s/g, '') === 'Alt+M', await chip('mic'));
    await p.click('[data-key-edit="talk"]');
    await p.keyboard.press('Control+k');
    await h.wait(100);
    check('a key of another command moves over', (await chip('talk')).replace(/\s/g, '') === 'Ctrl+K' && (await chip('palette')) === 'Not set', [await chip('talk'), await chip('palette')]);
    await p.click('#settings-keys-reset');
    await h.wait(100);
    check('"Reset all" brings the defaults back', (await chip('palette')).replace(/\s/g, '') === 'Ctrl+K' && (await chip('mic')) === 'Not set');
    await p.click('[data-key-edit="mic"]');
    await p.keyboard.press('Alt+m');
    await h.wait(100);
    check('… and the choice is kept on the device', await p.evaluate(() => JSON.parse(localStorage.getItem('openfolk-shortcuts')).mic.join(' ')) === 'alt m');
    await p.click('#settings-dialog-actions [data-close]');
    await h.wait(100);
    check('closed: the entry counts the change', (await p.textContent('#settings-keys-sum')).includes('1 changed'), await p.textContent('#settings-keys-sum'));
    await p.evaluate(() => /** @type {HTMLElement} */ (document.querySelector('#settings [data-close], #settings .page-back')).click());
    await h.wait(300);
    await p.locator('body').click({ position: { x: 5, y: 5 } });
    await p.keyboard.press('Alt+m');
    await h.wait(1500);
    check('the key starts the recording, also without the focus in the field', await recording());
    await p.keyboard.press('Alt+m');
    await h.wait(800);
    const sent = h.sent.find((f) => f.type === 'send');
    check('the second press sends the voice message', !!sent && sent.attachments.some((a) => a.type.startsWith('audio/')), sent && sent.attachments.map((a) => a.name));
    check('… and the microphone is off again', !(await recording()));

    // Enter sends, Escape discards while recording (wish of the user, 2026-12-30)
    const audio = () => h.sent.filter((f) => f.type === 'send' && f.attachments?.some((a) => a.type.startsWith('audio/'))).length;
    const start_ = async () => { await p.click('.pane:not([hidden]) [data-el=btn-mic]'); await h.wait(1200); };
    let before = audio();
    await start_();
    check('the button starts it', await recording());
    await p.keyboard.press('Enter');
    await h.wait(800);
    check('Enter sends the voice message', !(await recording()) && audio() === before + 1, audio() - before);
    before = audio();
    await start_();
    await p.click('.pane:not([hidden]) [data-el=rec-pause]');
    await p.keyboard.press('Enter');
    await h.wait(800);
    check('… also after a click on pause', !(await recording()) && audio() === before + 1, audio() - before);
    before = audio();
    await start_();
    await p.keyboard.press('Escape');
    await h.wait(500);
    check('Escape discards it, the chat stays open', !(await recording()) && audio() === before && await p.isVisible('.pane:not([hidden]) [data-el=text]'));
    await start_();
    await p.keyboard.press('Control+/');
    await h.wait(200);
    await p.keyboard.press('Escape');
    await h.wait(200);
    check('with a dialog open Escape closes that one only', await recording() && !(await p.isVisible('#shortcuts')));
    await p.keyboard.press('Control+f');
    await h.wait(200);
    check('the search of the chat has the focus', await p.evaluate(() => document.activeElement?.matches('[data-el=cs-text]')));
    await p.keyboard.press('Enter');
    await h.wait(200);
    check('Enter in another field sends nothing', await recording() && audio() === before);
    await p.focus('.pane:not([hidden]) [data-el=rec-discard]');
    await p.keyboard.press('Enter');
    await h.wait(500);
    check('Enter on the bin reached by keyboard discards', !(await recording()) && audio() === before);

    await p.keyboard.press('Control+/');
    await h.wait(200);
    const listed = await p.evaluate(() => document.getElementById('shortcuts-list')?.textContent || '');
    check('the overview lists it with the defaults', /Alt\s*\+\s*M\s*Microphone on/.test(listed) && listed.includes('Command palette') && /Enter\s*While recording/.test(listed), listed);
}
