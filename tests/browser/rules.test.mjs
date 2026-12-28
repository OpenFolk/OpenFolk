// Bot page, block "Instructions": the bot's own instructions (a card with a field) and the user's RULES.md files that stand in the bot's prompt, the note without one, nothing from an older
// backend; "Create rules" with the templates, the error of the backend, the new file afterwards with "Edit".
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const base = { skills: [], claudeMd: '', knowledge: [], routines: [], messages: 0 };
    const rules = {
        anna: [
            { path: 'C:/www/RULES.md', text: 'Never mail a customer without asking.', cut: false },
            { path: 'C:/www/anna/RULES.md', text: 'Orders hold personal data.', cut: true },
        ],
        bert: [],
    };
    const places = { anna: [], bert: ['C:/www/bert', 'C:/www'] };
    let refuse = true;
    const hard = { anna: { denyPaths: ['c:/www/anna/kunden'], alwaysAsk: ['git push'], allowedHosts: ['github.com'] } };
    const info = (id) => ({ ...base, ...(rules[id] ? { rules: rules[id], rulesPlaces: places[id] } : {}), ...(hard[id] ? { rulesHard: hard[id] } : {}) });
    const h = await start({
        bots: [bot('anna', 'Anna', { folder: 'C:/www/anna' }), bot('bert', 'Bert', { folder: 'C:/www/bert' }), bot('carl', 'Carl')],
        onSend: async (f, push) => {
            if (f.type === 'bot_info') await push({ type: 'bot_info', machine: 'desk', botId: f.botId, info: info(f.botId) });
            if (f.type === 'rules_create') {
                if (refuse) {
                    refuse = false;
                    await push({ type: 'error', machine: 'desk', request: 'rules_create', message: 'There is a RULES.md in that folder already.' });
                    return;
                }
                rules.bert = [{ path: `${f.folder}/RULES.md`, text: '# Rules', cut: false }];
                places.bert = places.bert.filter((p) => p !== f.folder);
                await push({ type: 'bot_info', machine: 'desk', botId: f.botId, info: info(f.botId) });
            }
        },
    });
    const p = h.page;
    const open = async (id) => {
        await p.evaluate((b) => openInfo(b), id);
        await h.wait(300);
    };
    const text = () => p.evaluate(() => document.getElementById('info-rules').textContent);
    const hidden = () => p.evaluate(() => document.getElementById('info-rules-block').hidden);

    await open('anna');
    // a card per file: its folder, below it whose it is; a tap shows the text on the card's page
    const cards = await p.$$eval('#info-rules .rules-files li.rules-file', (l) => l.map((x) => `${x.querySelector('strong').textContent}|${x.querySelector('.r-text span').textContent}`));
    check('a card per file, the outer one first, whose it is below', !(await hidden()) && cards.length === 2 && cards[0] === 'C:/www|In a folder above, holds for every bot below it'
        && cards[1].startsWith('C:/www/anna|In this bot\'s folder'), cards);
    check('a cut file says so, the other does not', cards[1].endsWith('(too long, cut in the prompt)') && !cards[0].includes('too long'), cards);
    const card = async (folder) => {
        if (await p.isVisible('#detail-dialog')) await p.click('#detail-dialog [data-close]');
        await p.locator('#info-rules .rules-files strong').getByText(folder, { exact: true }).click();
        await p.waitForSelector('#detail-dialog:not([hidden])');
    };
    await card('C:/www');
    check('the page of the outer file: its text, no "Edit", no Delete', (await p.textContent('#detail-body pre')).includes('Never mail')
        && (await p.locator('#detail-body button').count()) === 0 && await p.isHidden('#detail-delete'));
    await card('C:/www/anna');
    check('"Edit" only at the file in the bot\'s own folder', (await p.textContent('#detail-body pre')).includes('Orders hold') && (await p.locator('#detail-body button', { hasText: 'Edit' }).count()) === 1);
    await p.click('#detail-dialog [data-close]');
    const facts = await p.evaluate(() => [...document.querySelectorAll('#info-rules .rules-hard dt, #info-rules .rules-hard dd')].map((x) => x.textContent).join('|'));
    check('what the heads enforce, in three lines', facts === 'Blocked|c:/www/anna/kunden|Always asks|git push|Only these hosts|github.com', facts);
    check('a Claude bot gets no Codex note', !(await text()).includes('Codex runs'));
    check('no place left: no "Create rules"', (await p.locator('#info-rules button', { hasText: 'Create rules' }).count()) === 0);

    await open('bert');
    check('no file: the basic rules are named, no enforced lines', !(await hidden()) && (await text()).includes('basic rules hold') && !(await p.locator('#info-rules .rules-hard').count()), await text());
    await p.click('#info-rules button:has-text("Create rules")');
    const options = await p.evaluate(() => [...document.querySelectorAll('#info-rules select option')].map((o) => o.textContent));
    check('the places to choose, the bot\'s folder named as such', options.length === 2 && options[0].includes('this bot\'s folder') && options[1] === 'C:/www', options);
    const ticked = () => p.evaluate(() => [...document.querySelectorAll('#info-rules input[name=block]:checked')].map((x) => x.value).join(','));
    check('security, privacy and acting outside ticked, AI labelling not', (await ticked()) === 'security,privacy,outside', await ticked());

    for (const box of await p.locator('#info-rules input[name=block]').all()) await box.uncheck();
    await p.click('#info-rules button[type=submit]');
    check('nothing ticked: a note, nothing sent', (await text()).includes('Tick at least one') && !h.sent.some((f) => f.type === 'rules_create'));

    await p.locator('#info-rules label', { hasText: 'AI labelling' }).locator('input').check();
    await p.selectOption('#info-rules select', 'C:/www');
    await p.click('#info-rules button[type=submit]');
    await h.wait(300);
    const sent = h.sent.findLast((f) => f.type === 'rules_create');
    check('the frame: bot, folder chosen, templates ticked', sent?.botId === 'bert' && sent.folder === 'C:/www' && sent.blocks.join() === 'ai', sent);
    check('the refusal stands under the form, which stays open', (await text()).includes('RULES.md in that folder already') && await p.isVisible('#info-rules form'));

    await p.click('#info-rules button[type=submit]');
    await h.wait(300);
    check('created: the new file listed, the folder no longer offered', (await p.locator('#info-rules .rules-files strong').allTextContents()).includes('C:/www') && !(await text()).includes('basic rules hold'), await text());

    await open('carl');
    check('an older backend names no rules: only the bot\'s own instructions', !(await hidden()) && (await p.locator('#info-rules li').count()) === 1
        && (await p.textContent('#info-rules .tone-card strong')) === 'This bot\'s instructions' && (await p.textContent('#info-rules .tone-card .r-text span')) === 'None yet. Tap to write some.');

    // the bot's own instructions (Bot.tone) as the first card of the block: a tap opens a field that saves with the settings
    await p.keyboard.press('Escape');
    await h.wait(200);
    await h.openChat('Carl');
    await p.evaluate(() => openTitlePage());
    await h.wait(300);
    check('the field "Instructions" is no longer in the profile', await p.isHidden('#editor-tone'));
    await p.click('#info-rules .tone-card .r-text');
    await h.wait(200);
    check('a tap opens its page with the field', await p.isVisible('#detail-dialog .tone-text') && (await p.textContent('#detail-title')) === 'This bot\'s instructions');
    await p.fill('#detail-dialog .tone-text', 'Answer briefly.\nAsk before deleting.');
    await h.wait(100);
    check('the page counts the characters', (await p.textContent('#detail-dialog .tone-count')) === '36 characters', await p.textContent('#detail-dialog .tone-count'));
    check('what is typed goes into the bot\'s settings, the card shows its first line', (await p.inputValue('#editor-tone')) === 'Answer briefly.\nAsk before deleting.'
        && (await p.textContent('#info-rules .tone-card .r-text span')) === 'Answer briefly.');
    await p.keyboard.press('Escape');
}
