// The knowledge as a block of the bot's page (back there on the wish of the user, 2026-12-10; no tab of its own):
// since 2026-12-10 one list grouped by who sees it (no tabs, no kind chips), search over it, order by use; a fact's page with links, the facts naming it and its use; create, error, edit, delete.
import { bot, onceDialog } from './harness.mjs';

const T = '2026-10-12T08:00:00.000Z';
const T2 = '2026-10-13T08:00:00.000Z';

export default async function ({ start, check }) {
    const location = (scope, key = '') => ({ scope, key });
    const knowledge = [
        { location: location('bot', 'anna'), title: 'Own knowledge', facts: [
            { name: 'coffee', description: 'Second drink', type: 'note', text: 'Black.', updatedAt: T2, links: [], backlinks: [] },
            { name: 'tea', description: 'What the user drinks', type: 'user', text: 'Green tea.', updatedAt: T, links: [], backlinks: [{ location: location('group', 'team'), name: 'standup' }],
                use: { count: 3, last: T2, bots: { anna: 2, bert: 1 }, recent: [{ at: T2, botId: 'anna', chatId: 'anna' }, { at: T, botId: 'bert', chatId: 'bert' }] } },
        ] },
        { location: location('folder', 'c--www-anna'), title: 'Folder C:/www/anna', facts: [] },
        { location: location('group', 'team'), title: 'Group Team', facts: [
            { name: 'standup', description: 'Standup at 9', type: 'project', text: 'Daily at 9, see [[tea]] and [[agenda]].', updatedAt: T,
                links: [{ name: 'tea', location: location('bot', 'anna') }, { name: 'agenda' }], backlinks: [] },
        ] },
        { location: location('all'), title: 'All bots', facts: [] },
    ];
    let old = false;
    // an older backend sends neither links nor use
    const strip = (list) => list.map((s) => ({ ...s, facts: s.facts.map(({ links: _l, backlinks: _b, use: _u, ...f }) => f) }));
    const info = () => ({ skills: [], claudeMd: '', knowledge: old ? strip(knowledge) : knowledge, routines: [], messages: 3 });
    const h = await start({
        bots: [bot('anna', 'Anna'), bot('bert', 'Bert')],
        groups: [{ id: 'team', name: 'Team', avatar: '', members: ['anna', 'bert'] }],
        onSend: async (f, push) => {
            if (f.type === 'bot_info') await push({ type: 'bot_info', machine: 'desk', botId: f.botId, info: info() });
            const section = f.location && knowledge.find((x) => x.location.scope === f.location.scope && x.location.key === f.location.key);
            if (f.type === 'knowledge_save') {
                if (f.fact.name === 'tea' && f.oldName !== 'tea') {
                    await push({ type: 'error', machine: 'desk', request: 'knowledge_save', message: 'A fact “tea” already exists here.' });
                    return;
                }
                const before = section.facts.find((x) => x.name === (f.oldName || f.fact.name));
                section.facts = [{ ...before, ...f.fact, updatedAt: T }, ...section.facts.filter((x) => x.name !== f.fact.name && x.name !== f.oldName)];
                await push({ type: 'bot_info', machine: 'desk', botId: f.botId, info: info() });
            }
            if (f.type === 'knowledge_delete') {
                section.facts = section.facts.filter((x) => x.name !== f.name);
                await push({ type: 'bot_info', machine: 'desk', botId: f.botId, info: info() });
            }
        },
    });
    const p = h.page;
    const heads = () => p.evaluate(() => [...document.querySelectorAll('#knowledge-list li.k-section')].map((r) => r.textContent).join(' | '));
    const rows = () => p.evaluate(() => [...document.querySelectorAll('#knowledge-list li:not(.k-section)')].map((l) => l.textContent).join(' | '));
    const names = () => p.evaluate(() => [...document.querySelectorAll('#knowledge-list li strong')].map((l) => l.textContent).join(','));
    const chips = (id) => p.evaluate((x) => [...document.querySelectorAll(`#${x} .k-chip`)].map((c) => c.textContent).join(','), id);
    const row = (name) => p.locator('#knowledge-list li', { has: p.locator('strong', { hasText: new RegExp(`^${name}$`) }) }).locator('.r-text');

    // a block of the bot's page, below the routines; no tab of its own in the chat menu
    await p.evaluate(() => { openChat('anna'); openInfo('anna'); });
    await h.wait(300);
    const blocks = (await p.locator('#info-panel .info-block > h3').allTextContents()).map((x) => x.trim());
    check('the bot page has the block "Knowledge" below the routines', blocks.indexOf('Knowledge') === blocks.indexOf('Routines') + 1 && await p.isVisible('#info #knowledge-list'), blocks);
    check('no count line leading elsewhere, no tab "Knowledge"', (await p.locator('#info-facts .info-knowledge-open').count()) === 0 && (await p.locator('#side-tabs [data-side="knowledge"]').count()) === 0);
    check('"New fact" in the block', await p.isVisible('#info #knowledge-new'));

    check('one list, a heading per scope with facts, no tabs or kind chips', (await heads()) === 'Only this bot2 | Group chat "Team"1'
        && (await p.locator('#knowledge-tabs, #knowledge-types').count()) === 0, await heads());
    check('the heading explains in its tooltip who sees it', (await p.getAttribute('#knowledge-list li.k-section >> nth=1', 'title')).includes('members of the group'));
    check('rows with kind, description, use and backlinks', (await rows()).includes('about you') && (await rows()).includes('What the user drinks'), await rows());
    check('a fact read 3 times, mentioned once', (await row('tea').textContent()).includes('3×') && (await row('tea').textContent()).includes('↩ 1'), await row('tea').textContent());
    check('a fact never read', (await row('coffee').textContent()).includes('never'), await row('coffee').textContent());

    // order, within each scope
    check('the backend order by default', (await names()) === 'coffee,tea,standup', await names());
    await p.selectOption('#knowledge-sort', 'most');
    check('most used first', (await names()) === 'tea,coffee,standup', await names());
    await p.selectOption('#knowledge-sort', 'never');
    check('never used: only those', (await names()) === 'coffee,standup', await names());

    // the search narrows the one list, the headings follow
    await p.selectOption('#knowledge-sort', 'changed');
    // the search field hides behind a magnifier in the block's head (wish of the user, 2026-12-16)
    check('the search field is hidden, the magnifier and the order in the head', await p.isHidden('#knowledge-search')
        && await p.isVisible('#info-knowledge > .block-tools #knowledge-search-button') && await p.isVisible('#info-knowledge > .block-tools #knowledge-sort'));
    await p.click('#knowledge-search-button');
    check('the magnifier shows the field and focuses it', await p.isVisible('#knowledge-search') && await p.evaluate(() => document.activeElement?.id === 'knowledge-search'));
    await p.fill('#knowledge-search', 'daily');
    check('search finds a fact under its scope', (await names()) === 'standup' && (await heads()) === 'Group chat "Team"1', await heads());
    await p.fill('#knowledge-search', 'nothing like it');
    check('no hits', (await rows()) === 'Nothing found.', await rows());
    await p.fill('#knowledge-search', '');
    check('empty search: everything again', (await names()) === 'coffee,tea,standup', await names());
    await p.fill('#knowledge-search', 'daily');
    await p.click('#knowledge-search-button');
    check('the magnifier again hides the field and ends the search', await p.isHidden('#knowledge-search') && (await names()) === 'coffee,tea,standup', await names());

    // the order is kept on the device, the search is not
    await p.selectOption('#knowledge-sort', 'most');
    await p.reload();
    await h.wait(800);
    await p.evaluate(() => openKnowledge('anna'));
    await h.wait(300);
    check('the order is kept after a reload', (await p.inputValue('#knowledge-sort')) === 'most' && (await names()) === 'tea,coffee,standup', await names());
    await p.selectOption('#knowledge-sort', 'changed');

    // the page of a fact: links, backlinks, use
    await row('standup').click();
    check('links with a missing one, no backlinks, no use', (await chips('knowledge-links-list')) === 'tea,agenda (missing)' && await p.isHidden('#knowledge-backlinks') && await p.isHidden('#knowledge-use'),
        await chips('knowledge-links-list'));
    await p.fill('#knowledge-text', 'Daily at 9:30, see [[tea]] and [[agenda]].');
    await p.locator('#knowledge-links-list .k-chip', { hasText: 'tea' }).click();
    await h.wait(300);
    const flushed = h.sent.findLast((f) => f.type === 'knowledge_save');
    check('going to a link saves the open fact first', flushed?.fact.name === 'standup' && flushed.fact.text.includes('9:30'), flushed);
    check('the linked fact opens', (await p.inputValue('#knowledge-name')) === 'tea' && (await p.inputValue('#knowledge-text')) === 'Green tea.');
    check('mentioned in', (await chips('knowledge-backlinks-list')) === 'standup' && await p.isHidden('#knowledge-links'), await chips('knowledge-backlinks-list'));
    const used = await p.textContent('#knowledge-use');
    check('use: count, bots with the most first, latest reads', used.includes('3×') && used.indexOf('Anna 2') < used.indexOf('Bert 1') && (await p.locator('#knowledge-use .k-recent li').count()) === 2, used);
    await p.locator('#knowledge-backlinks-list .k-chip', { hasText: 'standup' }).click();
    await p.locator('#knowledge-links-list .k-chip', { hasText: 'agenda' }).click();
    check('a missing link opens a new fact with its name', (await p.textContent('#knowledge-title')) === 'New fact' && (await p.inputValue('#knowledge-name')) === 'agenda'
        && (await p.textContent('#knowledge-location')).includes('Group chat "Team"'));
    await p.click('#knowledge-editor [data-close]');
    await h.wait(200);

    // new in the folder, the name becomes a slug while typing
    // a new fact: the form asks who sees it, the bot's own scope first
    await p.click('#knowledge-new');
    check('the form asks who sees it, "Only this bot" chosen', await p.isVisible('#knowledge-scope') && await p.isHidden('#knowledge-location')
        && (await p.$eval('#knowledge-scope', (x) => x.selectedOptions[0].textContent)) === 'Only this bot');
    await p.selectOption('#knowledge-scope', 'folder/c--www-anna');
    await p.fill('#knowledge-name', 'Deploy Steps');
    await p.dispatchEvent('#knowledge-name', 'input');
    check('name as slug', (await p.inputValue('#knowledge-name')) === 'deploy-steps', await p.inputValue('#knowledge-name'));
    await p.selectOption('#knowledge-type', 'project');
    await p.fill('#knowledge-description', 'How deploying works here');
    await p.fill('#knowledge-text', 'Via a Forgejo webhook.');
    await p.click('#knowledge-form button[type=submit]');
    await h.wait(300);
    const saved = h.sent.findLast((f) => f.type === 'knowledge_save');
    check('request with bot, location and fact', saved?.botId === 'anna' && saved.location.scope === 'folder' && saved.fact.name === 'deploy-steps'
        && saved.fact.type === 'project' && saved.oldName === undefined, saved);
    check("dialog closed after the answer, the folder's heading with it", await p.isHidden('#knowledge-editor') && (await heads()).includes('All bots in this folder1') && (await rows()).includes('deploy-steps'), await heads());

    // duplicate name: the error stays in the dialog
    await p.click('#knowledge-new');
    await p.fill('#knowledge-name', 'tea');
    await p.fill('#knowledge-text', 'Twice.');
    await p.click('#knowledge-form button[type=submit]');
    await h.wait(300);
    check('error in the open dialog', await p.isVisible('#knowledge-editor') && (await p.textContent('#knowledge-error')).includes('already exists'));
    await p.click('#knowledge-editor [data-close]');
    await h.wait(200);

    // edit and delete
    await row('tea').click();
    check('an existing fact: no choice of who sees it', await p.isHidden('#knowledge-scope'));
    check('editing fills the dialog', (await p.inputValue('#knowledge-text')) === 'Green tea.' && await p.isVisible('#knowledge-delete'));
    check('Delete says in its tooltip what it means, for whom', (await p.getAttribute('#knowledge-delete', 'title')).startsWith('Deletes this fact for good. No bot that saw it so far ('), await p.getAttribute('#knowledge-delete', 'title'));
    check('editing: no Save button', !(await p.isVisible('#knowledge-form button[type=submit]')));
    await p.fill('#knowledge-text', 'Green tea, no sugar.');
    await h.wait(1200);
    const changed = h.sent.findLast((f) => f.type === 'knowledge_save');
    check('a change saves by itself with oldName, the dialog stays', changed.oldName === 'tea' && changed.fact.text === 'Green tea, no sugar.' && await p.isVisible('#knowledge-editor'), changed);
    check('the saved fact still shows its use', await p.isVisible('#knowledge-use'));
    await p.keyboard.press('Escape');
    await h.wait(150);

    await row('tea').click();
    await onceDialog(p, (d) => d.accept());
    await p.click('#knowledge-delete');
    await h.wait(300);
    const deleted = h.sent.findLast((f) => f.type === 'knowledge_delete');
    check('deleting sends location and name, list updated', deleted?.name === 'tea' && deleted.location.scope === 'bot' && (await names()).startsWith('coffee,') && !(await names()).includes('tea') && await p.isHidden('#knowledge-editor'), await rows());

    // an older backend: no use, no order by use
    old = true;
    await p.evaluate(() => openKnowledge('bert'));
    await h.wait(300);
    check('older backend: no order by use, no counts', await p.isHidden('#knowledge-sort-box') && !(await rows()).includes('never'), await rows());
}
