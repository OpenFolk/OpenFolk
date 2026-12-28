// The version in every app: next to the name at the top of the sidebar and in "About" in the settings; a click shows
// the notes of that version from the CHANGELOG; a list of the versions in the title shows another one instead. webapp/js/release.js is generated
// (scripts/release-notes.mjs) and must match package.json and CHANGELOG.md.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bot } from './harness.mjs';
import { parseChangelog, parseHighlights, unwrap, withGerman, withHighlights } from '../../scripts/release-notes.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;

/** The section headings of a version, in English and German: which of them a version has depends on what it brought. */
const EN = ['License', 'Added', 'Changed', 'Removed', 'Fixed', 'Security'];
const DE = ['Lizenz', 'Neu', 'Geändert', 'Entfernt', 'Behoben', 'Sicherheit'];

/** The title of the notes: its text and the version chosen in the list next to it. */
const titleOf = (p) => p.evaluate(() => {
    const title = document.getElementById('settings-dialog-title');
    return `${title.firstChild?.textContent ?? ''}${title.querySelector('select.release-pick')?.value ?? ''}`;
});

export default async function ({ start, check }) {
    let upToDate = true;
    try { execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'release-notes.mjs'), '--check'], { stdio: 'pipe' }); } catch { upToDate = false; }
    check('release.js matches package.json and CHANGELOG.md (npm run release-notes)', upToDate);

    const parsed = parseChangelog('# Changelog\n\n## [Unreleased]\n\n### Added\n- soon\n\n## [1.1.0] - 2026-12-01\n\n### Fixed\n- a\n  b\n\n## [1.0.0] - 2026-11-01\n\n- first\n\n[Unreleased]: https://x/compare\n[1.1.0]: https://x/1.1.0\n');
    check('changelog: released versions only, newest first, without the link lines', JSON.stringify(parsed) === JSON.stringify([
        { version: '1.1.0', date: '2026-12-01', notes: '### Fixed\n- a b' },
        { version: '1.0.0', date: '2026-11-01', notes: '- first' },
    ]), parsed);
    // The web app renders line breaks: wrapped lines are joined, headings, code blocks and new items stay as they are
    const fence = '```';
    for (const [text, want] of [
        ['### X\nText under it\n- a\n  b\n\n- c', '### X\nText under it\n- a b\n\n- c'],
        [`${fence}sh\nnpm a\nnpm b\n${fence}\nafter`, `${fence}sh\nnpm a\nnpm b\n${fence}\nafter`],
        ['para one\ngoes on\n\n1. x\n   y', 'para one goes on\n\n1. x y'],
    ]) check(`changelog: unwrapped ${JSON.stringify(text)}`, unwrap(text) === want, unwrap(text));

    // German notes next to the English ones, by version; a version without them keeps only the English
    const both = withGerman(parsed, [{ version: '1.1.0', date: '2026-12-01', notes: '### Behoben\n- a' }]);
    // The highlights: "- **Title**: text" per line, anything else left out
    const hl = parseHighlights('- **Board**: Tasks as cards.\n  More.\n- **Rules.** A file.\n\nIntro\n- plain item');
    check('highlights: title and text per item, wrapped lines joined, other lines left out', JSON.stringify(hl) === JSON.stringify([{ title: 'Board', text: 'Tasks as cards. More.' }, { title: 'Rules', text: 'A file.' }]), hl);
    check('german notes join their version only', both[0].notesDe === '### Behoben\n- a' && !('notesDe' in both[1]), both);
    const english = parseChangelog(fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8')).map((r) => r.version);
    const germanVersions = parseChangelog(fs.readFileSync(path.join(ROOT, 'docs', 'CHANGELOG.de.md'), 'utf8')).map((r) => r.version);
    check('every released version has its German notes (docs/CHANGELOG.de.md)', english.every((v) => germanVersions.includes(v)), english.filter((v) => !germanVersions.includes(v)));
    // Each English entry has its German one: "Unreleased" and the newest release count the same items per section
    const counts = (file, names) => {
        const text = fs.readFileSync(path.join(ROOT, ...file), 'utf8');
        return Object.fromEntries(['Unreleased', english[0]].map((version) => {
            const part = text.split(/^## \[/m).find((p) => p.startsWith(`${version}]`)) ?? '';
            const per = {};
            let section = '';
            for (const line of part.split('\n')) {
                if (line.startsWith('### ')) section = EN[names.indexOf(line.slice(4).trim())] ?? line.slice(4).trim();
                else if (line.startsWith('- ')) per[section] = (per[section] ?? 0) + 1;
            }
            return [version, per];
        }));
    };
    const enCount = counts(['CHANGELOG.md'], EN);
    const deCount = counts(['docs', 'CHANGELOG.de.md'], DE);
    check('the German changelog has an entry for each English one (Unreleased and the newest release, per section)', JSON.stringify(enCount) === JSON.stringify(deCount), { en: enCount, de: deCount });

    const web = await start({ bots: [bot('pdf', 'PDF-Reader')], online: ['desk'] });
    const p = web.page;
    await p.click('[data-tab=settings]');
    await web.wait(200);
    const first = await p.evaluate(() => {
        const dt = document.querySelector('#about-list dt');
        return [dt?.textContent, dt?.nextElementSibling?.textContent];
    });
    check('about: OpenFolk and its version come first', first[0] === 'OpenFolk' && first[1] === `${VERSION} · What's new?`, first);
    await p.click('#about-list .about-version');
    await web.wait(200);
    check('a click opens the release notes', await p.isVisible('#settings-dialog') && (await titleOf(p)) === `New in OpenFolk ${VERSION}`);
    const shown = await p.evaluate(() => ({
        headings: [...document.querySelectorAll('#settings-dialog .release-notes-current h3')].map((h) => h.textContent),
        items: document.querySelectorAll('#settings-dialog .release-notes-current li').length,
        versions: [...document.querySelectorAll('#settings-dialog-title select.release-pick option')].map((o) => o.value),
        older: document.querySelectorAll('#settings-dialog .release-notes-older').length,
        link: document.querySelector('#settings-dialog .release-notes-all')?.getAttribute('href'),
        scripts: document.querySelectorAll('#settings-dialog script').length,
    }));
    check('the notes of this version: its sections and entries', shown.headings.length > 0 && shown.headings.every((h) => EN.includes(h)) && shown.items > 0, shown);
    check('the versions in a list in the title, this one first; no older notes below', shown.versions.length >= 3 && shown.versions[0] === VERSION && shown.versions.includes('0.1.0') && shown.older === 0, shown);
    check('a link to all versions on GitHub', shown.link === 'https://github.com/OpenFolk/OpenFolk/releases', shown);
    // The highlights of this version as cards above the full notes, which stay folded; the call to join in below them
    const [current] = withHighlights([{ version: VERSION, date: '', notes: '' }]);
    const look = await p.evaluate(() => ({
        hero: document.querySelector('#settings-dialog .release-hero-version')?.textContent,
        cards: [...document.querySelectorAll('#settings-dialog .release-highlight-title')].map((x) => x.textContent),
        folded: !document.querySelector('#settings-dialog .release-notes-details')?.hasAttribute('open'),
        cta: [...document.querySelectorAll('#settings-dialog .release-cta-actions > *')].map((x) => [x.textContent, x.getAttribute('href')]),
        author: document.querySelector('#settings-dialog .release-cta .release-cta-author')?.textContent,
        authorLink: document.querySelector('#settings-dialog .release-cta-author a')?.getAttribute('href'),
    }));
    check('the version large on top', look.hero === VERSION, look.hero);
    check('the author in the part fixed at the bottom', look.author === 'By Marco Berlin' && look.authorLink === 'https://github.com/marco-berlin', look);
    if (current.highlights) check('its highlights as cards, the full notes folded below', JSON.stringify(look.cards) === JSON.stringify(current.highlights.map((h) => h.title)) && look.folded, look);
    check('the call to join in: community, recommend, star on GitHub', JSON.stringify(look.cta) === JSON.stringify([
        ['Join the community', 'https://www.skool.com/experten-1561'], ['Recommend', null], ['Star on GitHub', 'https://github.com/OpenFolk/OpenFolk'],
    ]), look.cta);
    // "Try what is new": the one large button, there once a lead of all bots is chosen; it hands the notes to the lead
    check('without a lead of all bots: no "Try what is new"', !(await p.isVisible('#settings-dialog .release-cta-try')));
    await web.push({ type: 'settings', machine: 'desk', settings: { language: 'en', lead: 'pdf', updatedAt: new Date().toISOString() } });
    await web.wait(200);
    const tour = await p.evaluate(() => {
        const b = document.querySelector('#settings-dialog .release-cta-try');
        const other = document.querySelector('#settings-dialog .release-cta-community');
        return { text: b?.textContent, hint: document.querySelector('#settings-dialog .release-cta-try-hint')?.textContent, first: document.querySelector('#settings-dialog .release-cta')?.firstElementChild?.contains(b),
            larger: b && other ? b.getBoundingClientRect().height > other.getBoundingClientRect().height && b.getBoundingClientRect().width > other.getBoundingClientRect().width : false };
    });
    check('with a lead: "Try what is new" first in the bar at the bottom, larger than the other buttons, with who goes through it', (await p.isVisible('#settings-dialog .release-cta-try'))
        && tour.text === 'Try what is new' && tour.hint === 'PDF-Reader goes through it with you in the chat, explains it and sets it up if you like.' && tour.first && tour.larger, tour);
    // Another version from the list replaces the whole content; the call to join in stays at the bottom of the pop-up
    await p.selectOption('#settings-dialog-title select.release-pick', '0.1.0');
    await web.wait(100);
    const other = await p.evaluate(() => ({
        hero: document.querySelector('#settings-dialog .release-hero-version')?.textContent,
        heroes: document.querySelectorAll('#settings-dialog .release-hero').length,
        items: document.querySelectorAll('#settings-dialog .release-notes-current li').length,
        cta: document.querySelectorAll('#settings-dialog .release-cta').length,
        last: document.querySelector('#settings-dialog #release-notes')?.lastElementChild?.className,
        sticky: getComputedStyle(document.querySelector('#settings-dialog .release-cta')).position,
    }));
    check('another version from the list: its notes instead of these, the call to join in fixed at the bottom', other.hero === '0.1.0' && other.heroes === 1 && other.items > 0
        && other.cta === 1 && other.last === 'release-cta' && other.sticky === 'sticky', other);
    await p.click('#settings-dialog :is(.settings-dialog-close, [data-page-back]):visible');
    await web.wait(100);
    check('closing it leaves the settings open, the notes back in their place', !(await p.isVisible('#settings-dialog')) && (await p.isVisible('#settings-about')) && (await p.locator('#settings-about #release-notes').count()) === 1);
    // The version next to the name at the top of the sidebar opens the same notes, also with the settings closed
    await p.click('[data-tab=bots]');
    await web.wait(200);
    check('sidebar: the version next to the name', await p.isVisible('#brand-version') && (await p.textContent('#brand-version')) === VERSION
        && (await p.textContent('.brand strong')).replace(/\s+/g, ' ').trim() === `OpenFolk ${VERSION}` && (await p.getAttribute('#brand-version', 'title')) === 'What is new in this version?');
    await p.click('#brand-version');
    await web.wait(200);
    check('sidebar: a click on the version opens the release notes', await p.isVisible('#settings-dialog') && (await titleOf(p)) === `New in OpenFolk ${VERSION}`
        && (await p.locator('#settings-dialog .release-notes-current li').count()) > 0);
    await p.click('#settings-dialog :is(.settings-dialog-close, [data-page-back]):visible');
    await web.wait(100);
    check('sidebar: closed again, the notes back in the settings', !(await p.isVisible('#settings-dialog')) && (await p.locator('#settings-about #release-notes').count()) === 1);
    // The tour starts: the frame goes to the lead's machine, the lead's chat takes the place of the notes
    await p.click('#brand-version');
    await web.wait(200);
    await p.click('#settings-dialog .release-cta-try');
    await web.wait(300);
    const asked = web.sent.find((f) => f.type === 'release_tour');
    check('a click: release_tour with the version and its notes, highlights first', asked?.version === VERSION && asked.notes.length > 200
        && (!current.highlights || asked.notes.startsWith(`## Highlights\n- **${current.highlights[0].title}**: `)), asked && { ...asked, notes: asked.notes.slice(0, 120) });
    check('… the notes close and the chat of the lead opens', !(await p.isVisible('#settings-dialog')) && (await p.isVisible('.composer textarea[data-el=text]')) && (await p.locator('#settings-about #release-notes').count()) === 1);
    check('no page errors', web.errors.length === 0, web.errors);
    await web.close();

    const german = await start({ bots: [bot('pdf', 'PDF-Reader')], online: [], language: 'de' });
    await german.page.click('[data-tab=settings]');
    await german.wait(200);
    await german.page.click('#about-list .about-version');
    await german.wait(200);
    const de = await german.page.evaluate(() => ({
        headings: [...document.querySelectorAll('#settings-dialog .release-notes-current h3')].map((h) => h.textContent),
        body: document.getElementById('settings-dialog-body').textContent,
    }));
    await german.push({ type: 'settings', machine: 'desk', settings: { language: 'de', lead: 'pdf', updatedAt: new Date().toISOString() } });
    await german.wait(200);
    check('German: "Neuerungen ausprobieren"; the machine of the lead asleep: a note instead of the tour', (await german.page.textContent('#settings-dialog .release-cta-try')) === 'Neuerungen ausprobieren');
    await german.page.click('#settings-dialog .release-cta-try');
    await german.wait(200);
    check('… nothing is sent, the notes stay open', !german.sent.some((f) => f.type === 'release_tour') && (await german.page.isVisible('#release-notes')));
    check('German: the title and the German notes of this version, no hint about English', (await titleOf(german.page)) === `Neu in OpenFolk ${VERSION}`
        && de.headings.length > 0 && de.headings.every((h) => DE.includes(h)) && !de.body.includes('nur auf Englisch'), de.headings);
    await german.close();
    const englishPage = await start({ bots: [bot('pdf', 'PDF-Reader')], online: [] });
    await englishPage.page.click('[data-tab=settings]');
    await englishPage.wait(200);
    await englishPage.page.click('#about-list .about-version');
    await englishPage.wait(200);
    const en = await englishPage.page.evaluate(() => [...document.querySelectorAll('#settings-dialog .release-notes-current h3')].map((h) => h.textContent));
    check('English: the English notes', en.length > 0 && en.every((h) => EN.includes(h)), en);
    await englishPage.close();

    // The desktop app's first start after an update shows the notes by themselves, once; the same version does not
    const desktopAt = (seen) => start({
        bots: [bot('pdf', 'PDF-Reader')], online: [],
        // A script as text, so it carries the version (the harness hands it to addInitScript)
        before: `Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 OpenFolk/1.2.0 Electron/44' });
            ${seen ? `localStorage.setItem('openfolk-notes-seen', ${JSON.stringify(seen)});` : ''}`,
    });
    const updated = await desktopAt('0.9.0');
    await updated.wait(1200);
    check('desktop after an update: the notes open by themselves', await updated.page.isVisible('#settings-dialog') && (await titleOf(updated.page)) === `New in OpenFolk ${VERSION}`);
    check('… and the version is remembered', (await updated.page.evaluate(() => localStorage.getItem('openfolk-notes-seen'))) === VERSION);
    await updated.close();
    const same = await desktopAt(VERSION);
    await same.wait(1200);
    check('desktop, same version as last time: nothing opens', !(await same.page.isVisible('#settings-dialog')));
    await same.close();
    // Signed in like every page of the harness, as a new installation is by then
    const fresh = await desktopAt('');
    await fresh.wait(1200);
    check('desktop, a new installation: nothing opens, the version is remembered', !(await fresh.page.isVisible('#settings-dialog'))
        && (await fresh.page.evaluate(() => localStorage.getItem('openfolk-notes-seen'))) === VERSION);
    await fresh.close();
}
