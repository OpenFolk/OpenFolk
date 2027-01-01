// The skills of the catalog: "Add skill" on the bot's page opens the checked skills of the bot's machine, installing
// says each step, removing asks first; the catalog on the package page shows the same cards; another skill of the name
// has no button; an older backend and an account that is no admin see nothing of it.
import { bot } from './harness.mjs';

const offer = (state, more = {}) => ({
    id: 'pdf', texts: { en: { title: 'PDF', summary: 'Reads PDFs.' }, de: { title: 'PDF', summary: 'Liest PDFs.' } }, license: 'Apache-2.0', commit: '719bc4d770751e89b8937629f83a2f87bcdef070',
    source: 'https://github.com/anthropics/skills/tree/719bc4d770751e89b8937629f83a2f87bcdef070/skills/pdf', state, python: state === 'installed',
    places: ['claude', 'codex'].map((engine) => ({ engine, state: state === 'installed' ? 'ours' : 'free', path: `C:/u/.${engine}/skills/pdf` })),
    programs: [{ name: 'tesseract', found: true, command: 'winget install T' }, { name: 'poppler', found: false, command: 'winget install P' }], ...more,
});

export default async function ({ start, check }) {
    let offers = [offer('available')];
    const info = (id) => ({ skills: [], skillList: offers[0].state === 'installed' ? [{ name: 'pdf', description: 'Reads', source: 'user', engine: 'claude', key: 'pdf' }] : [], connectors: [], claudeMd: '', knowledge: [], routines: [], messages: 2, ...(id === 'old' ? {} : { skillOffers: offers }) });
    const h = await start({
        context: { isMobile: false, hasTouch: false }, online: ['desk'],
        bots: [bot('hugo', 'Hugo', { machine: 'desk' }), bot('old', 'Old', { machine: 'desk' })],
        onSend: async (f, push) => {
            if (f.type === 'bot_info') await push({ type: 'bot_info', machine: 'desk', botId: f.botId, info: info(f.botId) });
            if (f.type === 'catalog') await push({ type: 'catalog_listed', machine: 'desk', ok: false, message: 'offline', skills: offers });
        },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1400, height: 1000 });
    await p.evaluate(() => openInfo('old'));
    await h.wait(300);
    check('a backend without the catalog of skills: no button', !(await p.isVisible('#skill-add')));
    await p.evaluate(() => openInfo('hugo'));
    await h.wait(300);
    await p.click('#skill-add');
    await p.waitForSelector('#detail-dialog .skill-offer');
    const card = () => p.textContent('#detail-dialog .skill-offer');
    check('the card: what it is for, the missing program with its command, version and license', ((c) => ['Reads PDFs.', 'Not installed', 'Poppler', 'winget install P', '719bc4d, Apache-2.0', 'adapted by OpenFolk'].every((x) => c.includes(x)))(await card()), await card());
    check('a program that is there is not named', !(await card()).includes('Tesseract'));
    if (process.env.SKILL_SHOT) await p.screenshot({ path: process.env.SKILL_SHOT });

    await p.click('#detail-dialog [data-action="install"]');
    await h.wait(150);
    const sent = h.sent.find((f) => f.type === 'skill_offer');
    check('install goes to the bot\'s machine', sent && sent.id === 'pdf' && sent.action === 'install' && sent.machine === 'desk', sent);
    offers = [offer('working', { step: 'packages' })];
    await h.push({ type: 'skill_offers', machine: 'desk', offers });
    await h.wait(150);
    check('the running step, without a button', (await card()).includes('Loading the Python packages') && !(await p.isVisible('#detail-dialog .skill-offer button')));
    offers = [offer('installed')];
    await h.push({ type: 'skill_offers', machine: 'desk', offers });
    await h.wait(300);
    check('done: installed', (await card()).includes('Installed'));
    check('the bot\'s list of skills follows', (await p.textContent('#info-skill-list')).includes('pdf'));

    await p.click('#detail-dialog [data-action="remove"]');
    await h.wait(200);
    check('remove asks first, naming the folders', (await p.textContent('.overlay.ask')).includes('C:/u/.claude/skills/pdf'));
    await p.locator('.overlay.ask [data-cancel]').last().click();
    await h.wait(150);
    check('cancelled: nothing sent', !h.sent.some((f) => f.type === 'skill_offer' && f.action === 'remove'));
    await p.click('#detail-dialog [data-action="remove"]');
    await h.wait(200);
    await p.locator('.overlay.ask button[type=submit]').last().click();
    await h.wait(200);
    check('confirmed: remove is sent', h.sent.some((f) => f.type === 'skill_offer' && f.action === 'remove'));

    offers = [offer('taken', { places: ['claude', 'codex'].map((engine) => ({ engine, state: 'other', path: `C:/u/.${engine}/skills/pdf` })) })];
    await h.push({ type: 'skill_offers', machine: 'desk', offers });
    await h.wait(150);
    check('another skill of the name: says where, no button', (await card()).includes('C:/u/.codex/skills/pdf') && !(await p.isVisible('#detail-dialog .skill-offer button')));
    offers = [offer('available', { error: 'no net' })];
    await h.push({ type: 'skill_offers', machine: 'desk', offers });
    await h.wait(150);
    check('a failure says why and can be tried again', (await card()).includes('no net') && await p.isVisible('#detail-dialog [data-action="install"]'));
    await p.click('#detail-dialog [data-close]');

    // the catalog on the package page, also when its file with the agents cannot be had
    await p.evaluate(() => openPackagePage());
    await h.wait(300);
    check('the catalog has the section "Skills"', await p.isVisible('#package-skills .skill-offer') && !(await p.isVisible('#package-catalog')) && await p.isVisible('#package-or'));
    await p.click('#package-skills [data-action="install"]');
    await h.wait(150);
    check('… and installs from there', h.sent.filter((f) => f.type === 'skill_offer' && f.action === 'install').length === 2);

    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
