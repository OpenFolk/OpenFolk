/* OpenFolk web app: the page for people under 18 where the law makes the app ask for the age (platform.js ageSignal).
   Only in the mobile apps, and only where the system reports that duty; everyone else never notices. Whatever is not a
   clear "under 18" leaves the app usable, and the next start asks again. */
import { $, state, toast } from './core.js';
import { t } from './i18n.js';
import { ageSignal, platformKind, secureStore } from './platform.js';

/** Only "under 18" is kept, with its day, and only on this device: an offline start then shows the page as well. */
const KEY = 'age';
let blocked = false;

/** The app stays closed: connection.js opens no connection. */
export const ageBlocked = () => blocked;

function showPage() {
    const page = $('age-page');
    $('age-fix').textContent = t(platformKind === 'ios' ? 'age.fixIos' : 'age.fixAndroid');
    for (const n of document.body.children) if (n !== page) /** @type {HTMLElement} */ (n).inert = true;
    page.hidden = false;
}

function block() {
    blocked = true;
    showPage();
    if (state.ws) state.ws.close();
}

/** Asks the system and acts on a clear answer. */
async function ask() {
    const signal = await ageSignal();
    if (!signal) return;
    if (signal.required && signal.bracket === 'minor') {
        block();
        await secureStore?.set(KEY, JSON.stringify({ bracket: 'minor', date: new Date().toISOString().slice(0, 10) })).catch(() => undefined);
        return;
    }
    // of age by now, corrected, or no duty here any more: the page goes with a fresh start of the app
    if (blocked && (!signal.required || signal.bracket === 'adult')) {
        await secureStore?.set(KEY, '');
        location.reload();
        return;
    }
    if (signal.required && signal.verify && !blocked) toast(t('age.verify'), 8000);
}

/**
 * At the start, before the first connection: resolves as soon as it is known whether the page shows from last time. The
 * system is asked beside that, so no answer, or a dialog of the system left open, holds the app up. Never rejects.
 */
export async function startAgeGate() {
    if (!secureStore) return;
    $('age-again').addEventListener('click', async () => {
        const button = /** @type {HTMLButtonElement} */ ($('age-again'));
        button.disabled = true;
        await ask();
        button.disabled = false;
    });
    if (await secureStore.get(KEY)) block();
    void ask();
}
