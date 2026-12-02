// The catalog of checked agents on the package page: the machine that would install is asked for it, its agents stand
// above the address field, a tap asks for the preview by the catalog id, and the preview says "checked" for it and
// "not checked" for a package by a free address. Switched off in the settings, the setting goes to every machine.
import { bot } from './harness.mjs';

const RESEARCH = 'https://github.com/OpenFolk/agent-research.git';
const OWN = 'https://git.example.com/me/helper.git';
const entries = [
    { id: 'openfolk/research', url: RESEARCH, ref: 'v1.0.0', commit: 'a'.repeat(40), name: 'Rudolf', area: 'Research', role: 'Researches the web', summary: 'Finds sources and writes short reports.', publisher: { name: 'OpenFolk' }, license: 'Apache-2.0', engines: ['claude'] },
    { id: 'openfolk/book', url: 'https://github.com/OpenFolk/agent-book.git', ref: 'v1.0.0', commit: 'b'.repeat(40), name: 'Bea', area: 'Book', role: 'Writes non-fiction books', summary: 'Concept, outline, chapters.', publisher: { name: 'OpenFolk' }, license: 'Apache-2.0', engines: ['claude'] },
];
const preview = (url, curated) => ({
    stagingId: '0123456789abcdef', id: 'openfolk/research', url, ref: 'v1.0.0', commit: 'a'.repeat(40), tags: ['v1.0.0'], name: 'Rudolf', area: 'Research',
    role: 'Researches the web', tone: 'Cite your sources.', avatar: '', publisher: { name: 'OpenFolk' }, license: 'Apache-2.0',
    engines: { recommended: 'claude', supported: ['claude'] }, approval: 'risky', approvalDefault: 'risky', foreign: !curated,
    knowledge: [], routines: [], secrets: [], skills: [], mcp: [], permissions: {}, activeConfig: [], installScripts: [], folder: 'C:/www/research',
    ...(curated ? { curated: { catalog: 'https://openfolk.app/catalog.json' } } : {}),
});

export default async function ({ start, check }) {
    const h = await start({
        online: ['desk'],
        bots: [bot('pdf', 'PDF-Reader', { machine: 'desk' })],
        async onSend(f, push) {
            if (f.type === 'catalog') await push({ type: 'catalog_listed', machine: 'desk', ok: true, source: 'https://openfolk.app/catalog.json', entries });
            if (f.type === 'package_preview') await push({ type: 'package_previewed', machine: 'desk', url: f.url, ok: true, preview: preview(f.url, !!f.catalogId) });
        },
    });
    const p = h.page;
    await p.evaluate(() => openEditor(null));
    await h.wait(150);
    await p.click('#editor-from-package');
    await h.wait(300);
    const asked = h.sent.find((f) => f.type === 'catalog');
    check('the page asks the machine for its catalog', asked && asked.machine === 'desk', asked);
    const rows = await p.locator('#package-catalog-list .pkg-entry strong').allTextContents();
    check('the checked agents stand above the address field', await p.isVisible('#package-catalog') && JSON.stringify(rows) === '["Rudolf · Research","Bea · Book"]', rows);

    await p.click('#package-catalog-list [data-catalog="openfolk/research"]');
    await h.wait(300);
    const viaCatalog = h.sent.findLast((f) => f.type === 'package_preview');
    check('a tap asks for the preview by the catalog id', viaCatalog && viaCatalog.catalogId === 'openfolk/research' && viaCatalog.url === RESEARCH, viaCatalog);
    check('the preview says it is checked, with the catalog\'s host', await p.isVisible('#package-curated')
        && (await p.textContent('#package-curated')).includes('openfolk.app') && await p.$eval('#package-curated', (b) => b.classList.contains('curated')));

    await p.click('#package-back');
    await h.wait(150);
    await p.fill('#package-url', OWN);
    await p.click('#package-fetch');
    await h.wait(300);
    check('a free address: "not checked"', (await p.textContent('#package-curated')).startsWith('Not checked') && !(await p.$eval('#package-curated', (b) => b.classList.contains('curated'))));
    await p.click('#package [data-page-back]');
    await h.wait(200);
    check('back leaves the page', !(await p.isVisible('#package')));

    // the setting: on by default, off goes to the machines
    await p.evaluate(() => window.openSettings());
    await h.wait(200);
    check('settings: the catalog is on by default', await p.isChecked('#settings-catalog'));
    await p.uncheck('#settings-catalog');
    await h.wait(200);
    const saved = h.sent.findLast((f) => f.type === 'settings_save');
    check('… switched off, the setting goes to the machine', saved && saved.settings.catalog === false, saved);

    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
