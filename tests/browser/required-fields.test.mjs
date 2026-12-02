// The bot's settings mark what saving needs: a star on the name only. Folder and repository may stay empty; on the
// bot's page without a note on it.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('pdf', 'PDF-Reader')] });
    const p = h.page;
    await h.openChat('PDF');
    await p.evaluate(() => openTitlePage());
    await h.wait(200);
    const stars = await p.evaluate(() => Object.fromEntries(['editor-name', 'editor-folder', 'editor-repo', 'editor-machine'].map((id) => {
        const span = document.getElementById(id).closest('label').querySelector(':scope > span[data-i18n]');
        return [id, getComputedStyle(span, '::after').content];
    })));
    check('a star on the name only', stars['editor-name'] === '" *"' && stars['editor-folder'] === 'none' && stars['editor-repo'] === 'none' && stars['editor-machine'] === 'none', stars);
    check('folder and repository are not aria-required', (await p.getAttribute('#editor-folder', 'aria-required')) === null && (await p.getAttribute('#editor-repo', 'aria-required')) === null);
    // the bot's page leaves the explaining note out (its blocks, wish of the user, 2026-12-01); the dialog of a move keeps it
    check('the page of the bot: no note on required fields', await p.isHidden('[data-i18n="editor.requiredNote"]'));
    await h.close();
}
