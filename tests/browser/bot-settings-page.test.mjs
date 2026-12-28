// A bot's settings are part of its page (no "Edit bot" of their own): the page shows the editor's fields below the
// facts, on a computer in the side panel, on the phone as the page; every change saves by itself and the page's head
// follows once the bot list comes. "Edit bot" in a menu opens the page at the settings. A new bot keeps its window.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const pdf = bot('pdf', 'PDF-Reader', { machine: 'desk' });
    const anna = bot('anna', 'Anna', { machine: 'desk' });
    const h = await start({
        bots: [pdf, anna],
        async onSend(f, push) {
            if (f.type === 'folder_check') await push({ type: 'folder_checked', asked: f.folder, ok: true, folder: f.folder });
        },
    });
    const p = h.page;
    const inPage = () => p.evaluate(() => {
        const e = document.getElementById('editor');
        return document.getElementById('info-edit').contains(e) && !e.hidden && e.classList.contains('inline');
    });
    const botList = (list) => h.push({ type: 'bots', machine: 'desk', bots: list, groups: [], states: {}, activity: {}, activeChats: {}, approvals: [] });

    await p.setViewportSize({ width: 1900, height: 900 });
    await h.wait(200);
    await h.openChat('PDF');
    await p.evaluate(() => openTitlePage());
    await h.wait(300);
    check('the page holds the settings, no button to edit', (await inPage()) && (await p.isHidden('#info-edit-top')) && (await p.inputValue('#editor-name')) === 'PDF-Reader');
    check('no field takes the focus, no title, X or Save of a dialog', await p.evaluate(() => !document.getElementById('editor').contains(document.activeElement))
        && (await p.isHidden('#editor-title')) && (await p.isHidden('#editor .editor-close')) && (await p.isHidden('#editor-form .actions')));
    // routines first, the knowledge below them (back on the page since 2026-12-10), the settings below, the profile last (order of the user, 2026-12-05) (the start block went 2026-12-14; the connectors a block of their own since 2026-12-16)
    const heads = (await p.locator('#info-panel .info-block > h3').allTextContents()).map((x) => x.trim().split(' ')[0]);
    // the instructions right below the skills (wish of the user, 2026-12-17), no longer inside "Way of working"
    check('order of the blocks: the CV first, routines up, the instructions below the skills, profile at the end of the settings', heads.join('|') === 'CV|Routines|Knowledge|Skills|Instructions|Connectors|Way|Profile|Actions', heads);
    // fewer blocks (wish of the user, 2026-12-17): the facts a line below the head, whom the bot may give jobs to in "Way
    // of working", the voice in the profile, what is rarely changed behind "More"
    const merged = await p.evaluate(() => {
        const blockOf = (id) => document.getElementById(id)?.closest('.info-block')?.querySelector(':scope > h3')?.textContent;
        const more = document.querySelector('#editor-form details.settings-more');
        return {
            facts: document.getElementById('info-facts').previousElementSibling?.classList.contains('info-head') && !document.getElementById('info-facts').closest('.info-block'),
            team: blockOf('editor-can-message'), voice: blockOf('editor-voice'),
            more: more?.querySelector('summary')?.textContent, open: more?.open, moreIn: more?.closest('.info-block')?.querySelector(':scope > h3')?.textContent,
            folded: ['editor-website', 'editor-browser-tools', 'editor-all-skills', 'editor-user-chrome', 'editor-branches'].every((id) => more?.contains(document.getElementById(id))),
            kept: ['editor-approval', 'editor-folder', 'editor-repo', 'editor-own-folder'].every((id) => !more?.contains(document.getElementById(id))),
        };
    });
    check('the facts are a line below the head, no block', merged.facts === true, merged);
    check('"Can give jobs to" in "Way of working", the voice in the profile', merged.team === 'Way of working' && merged.voice === 'Profile', merged);
    check('"More" at the end of "Way of working", folded, holds what is rarely changed', merged.more === 'More' && merged.open === false && merged.moreIn === 'Way of working' && merged.folded && merged.kept && await p.isHidden('#editor-website'), merged);
    await p.click('#editor-form details.settings-more > summary');
    check('… a tap unfolds it', await p.isVisible('#editor-website') && await p.isVisible('#editor-browser-tools'));
    const menu = await p.locator('#info-actions button').allTextContents();
    check('the page\'s menu has no "Edit bot"', !menu.some((x) => x.includes('Edit bot')), menu);
    // installing from a package makes a new bot: only in the dialog of a new one (2026-12-15)
    check('no "Install from a package" in a bot\'s settings', await p.isHidden('#editor-from-package'));
    await p.fill('[data-el=text]', 'Still here');
    await p.press('[data-el=text]', 'Enter');
    await h.wait(200);
    check('docked: the chat stays usable next to it', h.sent.some((f) => f.type === 'send' && f.chatId === 'pdf' && f.text === 'Still here'));

    // A change saves by itself; the head follows with the bot list, the typing stays
    await p.fill('#editor-name', 'PDF-Writer');
    await h.wait(1200);
    const saved = h.sent.findLast((f) => f.type === 'bot_save');
    check('a change saves by itself, the page stays', saved?.bot.name === 'PDF-Writer' && (await inPage()), saved?.bot);
    await p.fill('#editor-role', 'Typing');
    await botList([{ ...pdf, name: 'PDF-Writer' }, anna]);
    await h.wait(300);
    check('the bot list redraws the head, the field being typed in stays', (await p.textContent('#info-name')) === 'PDF-Writer' && (await p.inputValue('#editor-role')) === 'Typing' && (await inPage()));
    await p.keyboard.press('Escape');
    await h.wait(200);

    // Another bot's page: its own settings
    await p.evaluate(() => openInfo('anna'));
    await h.wait(300);
    check('another bot: its values', (await inPage()) && (await p.inputValue('#editor-name')) === 'Anna');

    // The machine is a fact on the page, switched at the chip in the composer
    check('the machine stands in the facts, no machine field on the page', ((await p.textContent('#info-facts')) || '').includes('DESK') && await p.isHidden('#editor-machine'));

    // A new bot: the window; closed, the settings are back on the page
    await p.evaluate(() => openEditor(null));
    await h.wait(200);
    check('a new bot opens the window', await p.evaluate(() => !document.getElementById('editor').classList.contains('inline') && !document.getElementById('info-edit').contains(document.getElementById('editor'))));
    await p.keyboard.press('Escape');
    await h.wait(200);
    check('closed: the settings are back on the page', (await inPage()) && (await p.inputValue('#editor-name')) === 'Anna');

    // Closing the page takes the settings with it
    await p.keyboard.press('Escape');
    await h.wait(200);
    check('the page closes with its settings', await p.evaluate(() => document.getElementById('info').hidden && document.getElementById('editor').hidden));

    // "Edit bot" of the chat's menu: the page, scrolled to the settings
    await p.evaluate(() => chatMenuAction('pdf', 'edit'));
    await h.wait(300);
    const at = await p.evaluate(() => {
        const panel = document.getElementById('info-panel');
        const head = panel.querySelector('.panel-top');
        return document.getElementById('info-edit').getBoundingClientRect().top - panel.getBoundingClientRect().top - head.offsetHeight;
    });
    check('"Edit bot" opens the page at the settings', (await inPage()) && Math.abs(at) < 30, at);
    await p.keyboard.press('Escape');
    await h.wait(150);

    // Phone: the settings in the page, back closes it
    await p.setViewportSize({ width: 400, height: 860 });
    await h.wait(200);
    await p.evaluate(() => openTitlePage());
    await h.wait(300);
    const form = await p.locator('#editor-form').boundingBox();
    check('phone: the settings within the page', (await inPage()) && form && form.width > 300, form);
    await p.click('#info [data-page-back]');
    await h.wait(300);
    check('phone: back leaves the page with its settings', await p.evaluate(() => document.getElementById('info').hidden));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
