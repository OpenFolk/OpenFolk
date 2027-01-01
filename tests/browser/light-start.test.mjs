// What the app no longer does over and over (2027-01-01): a row with a profile picture stays the same element when the
// list is drawn again, the previews of all chats after connecting end up in the list, the notes of all releases are
// loaded when someone opens them and not with the app, and a draft is written after a pause in the typing, at once
// when the page is hidden.
import { bot } from './harness.mjs';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const OTHER = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

export default async function ({ start, check }) {
    const bots = [bot('anna', 'Anna', { avatar: PNG, machine: 'desk' }), bot('ben', 'Ben', { avatar: PNG, machine: 'desk' }), bot('pdf', 'PDF-Reader', { machine: 'desk' })];
    const ts = new Date().toISOString();
    const h = await start({ bots, history: { anna: [{ id: 'a1', role: 'assistant', botId: 'anna', text: 'Report is ready', ts }], ben: [{ id: 'b1', role: 'assistant', botId: 'ben', text: 'Invoice sent', ts }] } });
    const p = h.page;
    await h.waitList();

    check('the previews of the chats are in the list after connecting', (await p.textContent('#chat-list li[data-chat="anna"]')).includes('Report is ready')
        && (await p.textContent('#chat-list li[data-chat="ben"]')).includes('Invoice sent'));
    const shows = (id) => p.evaluate((id) => {
        const a = document.querySelector(`#chat-list li[data-chat="${id}"] .avatar`);
        return a ? (a.querySelector('img') ? a.querySelector('img').src.slice(0, 14) : a.querySelector('svg') ? 'figure' : a.textContent.trim()) : '';
    }, id);
    check('the pictures show', (await shows('anna')) === 'data:image/png' && (await shows('ben')) === 'data:image/png', [await shows('anna'), await shows('ben')]);

    // the same list again, and one bot working: the rows with a picture that did not change stay the elements they were
    await p.evaluate(() => { for (const li of document.querySelectorAll('#chat-list li[data-chat]')) li.__mine = true; });
    const mine = (id) => p.evaluate((id) => document.querySelector(`#chat-list li[data-chat="${id}"]`)?.__mine === true, id);
    await h.sendBots();
    await h.waitList();
    check('the list drawn again: the rows with a picture stay', (await mine('anna')) && (await mine('ben')) && (await mine('pdf')), [await mine('anna'), await mine('ben'), await mine('pdf')]);
    await h.push({ type: 'history', machine: 'desk', chatId: 'ben', entries: [{ id: 'b2', role: 'assistant', botId: 'ben', text: 'Paid', ts: new Date().toISOString() }], live: [] });
    await h.waitList();
    check('a new last message: its row is new, the other picture row stays', (await p.textContent('#chat-list li[data-chat="ben"]')).includes('Paid') && !(await mine('ben')) && (await mine('anna')), [await mine('ben'), await mine('anna')]);

    // another picture: the row changes and shows it
    h.state.bots = [{ ...bots[0], avatar: OTHER }, bots[1], bots[2]];
    await h.sendBots();
    await h.waitList();
    check('a new picture arrives in its row', (await shows('anna')) === 'data:image/gif', await shows('anna'));

    // the notes of all releases: not loaded with the app, loaded when opened
    const notesLoaded = () => p.evaluate(() => performance.getEntriesByType('resource').some((r) => r.name.endsWith('/js/release-notes.js')));
    check('the release notes are not loaded with the app', !(await notesLoaded()));
    await p.evaluate(() => document.getElementById('brand-version').click());
    await h.wait(600);
    check('… but when someone opens them', (await notesLoaded()) && (await p.isVisible('#settings-dialog .release-hero-version')));
    await p.keyboard.press('Escape');
    await p.evaluate(() => window.closeSettingsDialog?.(document.getElementById('release-notes')));
    await h.wait(200);

    // a draft: written after a pause, not with every key; a page that is hidden writes it at once
    await h.openChat('PDF-Reader');
    const stored = () => p.evaluate(() => JSON.parse(localStorage.getItem('openfolk.drafts') || '{}').pdf ?? '');
    const box = p.locator('.composer textarea[data-el=text]:visible');
    await box.pressSequentially('Hi', { delay: 0 });
    check('a draft begun is on the device at once', (await stored()) !== '', await stored());
    await box.pressSequentially(' there', { delay: 0 });
    const early = await stored();
    await h.wait(500);
    check('typing on: written after a pause', early !== 'Hi there' && (await stored()) === 'Hi there', { early, late: await stored() });
    await box.pressSequentially('!', { delay: 0 });
    await p.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    check('leaving the page writes it now', (await stored()) === 'Hi there!', await stored());
    check('no errors', h.errors.length === 0, h.errors);
}
