// The tab "Knowledge" of the chat menu: the bot's page names the count and leads there; scopes as tabs, search over
// all scopes, kinds, order by use; a fact's page with links, the facts naming it and its use; create, error, edit, delete.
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
    const tabs = () => p.evaluate(() => [...document.querySelectorAll('#knowledge-tabs .tab')].map((r) => (r.classList.contains('on') ? '*' : '') + r.textContent).join(' | '));
    const rows = () => p.evaluate(() => [...document.querySelectorAll('#knowledge-list li')].map((l) => l.textContent).join(' | '));
    const names = () => p.evaluate(() => [...document.querySelectorAll('#knowledge-list li strong')].map((l) => l.textContent).join(','));
    const chips = (id) => p.evaluate((x) => [...document.querySelectorAll(`#${x} .k-chip`)].map((c) => c.textContent).join(','), id);
    const row = (name) => p.locator('#knowledge-list li', { has: p.locator('strong', { hasText: new RegExp(`^${name}$`) }) }).locator('.r-text');

    // the bot's page names the count and leads to the tab
    await p.evaluate(() => { openChat('anna'); openInfo('anna'); });
    await h.wait(300);
    check('the bot page has no knowledge block any more', (await p.locator('#info .knowledge-tabs').count()) === 0);
    const line = p.locator('#info-facts .info-knowledge-open');
    check('the bot page names the count', (await line.textContent()) === '3 facts', await line.textContent());
    await line.click();
    await h.wait(300);
    check('a click there opens the tab', await p.isVisible('#knowledge') && await p.isHidden('#info'));
    check('tab of the chat menu is on', await p.locator('#side-tabs [data-side="knowledge"].on').count() === 1);

    check('tabs with count, bot active first', (await tabs()) === '*Bot 2 | Folder | Team 1 | All', await tabs());
    check('rows with kind, description, use and backlinks', (await rows()).includes('about you') && (await rows()).includes('What the user drinks'), await rows());
    check('a fact read 3 times, mentioned once', (await row('tea').textContent()).includes('3×') && (await row('tea').textContent()).includes('↩ 1'), await row('tea').textContent());
    check('a fact never read', (await row('coffee').textContent()).includes('never'), await row('coffee').textContent());

    // kinds, order
    check('kinds of the scope only', (await chips('knowledge-types')) === 'All,about you,Note', await chips('knowledge-types'));
    await p.locator('#knowledge-types .k-chip', { hasText: 'Note' }).click();
    check('a kind filters', (await names()) === 'coffee', await names());
    await p.locator('#knowledge-types .k-chip', { hasText: 'All' }).click();
    check('the backend order by default', (await names()) === 'coffee,tea', await names());
    await p.selectOption('#knowledge-sort', 'most');
    check('most used first', (await names()) === 'tea,coffee', await names());
    await p.selectOption('#knowledge-sort', 'never');
    check('never used: only those', (await names()) === 'coffee', await names());

    // search over all scopes
    await p.selectOption('#knowledge-sort', 'changed');
    await p.fill('#knowledge-search', 'daily');
    check('search finds a fact of another scope and names it', (await names()) === 'standup' && (await rows()).includes('Team ·'), await rows());
    check('tabs dimmed while searching', await p.locator('#knowledge-tabs.dim').count() === 1);
    await p.fill('#knowledge-search', 'nothing like it');
    check('no hits', (await rows()) === 'Nothing found.', await rows());
    await p.fill('#knowledge-search', '');
    check('empty search: the scope again', (await names()) === 'coffee,tea', await names());

    // the order is kept on the device, the search is not
    await p.selectOption('#knowledge-sort', 'most');
    await p.reload();
    await h.wait(800);
    await p.evaluate(() => openKnowledge('anna'));
    await h.wait(300);
    check('the order is kept after a reload', (await p.inputValue('#knowledge-sort')) === 'most' && (await names()) === 'tea,coffee', await names());
    await p.selectOption('#knowledge-sort', 'changed');

    // the page of a fact: links, backlinks, use
    await p.locator('#knowledge-tabs .tab', { hasText: 'Team' }).click();
    check('group tab shows group knowledge and hint', (await names()) === 'standup' && (await p.textContent('#knowledge-hint')).includes('members of the team chat'));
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
        && (await p.textContent('#knowledge-location')).includes('Group Team'));
    await p.click('#knowledge-editor [data-close]');
    await h.wait(200);

    // new in the folder, the name becomes a slug while typing
    await p.locator('#knowledge-tabs .tab', { hasText: 'Folder' }).click();
    check('empty folder', (await rows()) === 'Nothing remembered yet.', await rows());
    await p.click('#knowledge-new');
    check('dialog shows the scope', (await p.textContent('#knowledge-location')).includes('Folder C:/www/anna'));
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
    check('dialog closed after the answer, list updated, tab stays', await p.isHidden('#knowledge-editor') && (await tabs()).includes('*Folder 1') && (await rows()).includes('deploy-steps'), await tabs());

    // duplicate name: the error stays in the dialog
    await p.locator('#knowledge-tabs .tab', { hasText: 'Bot' }).click();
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
    check('editing fills the dialog', (await p.inputValue('#knowledge-text')) === 'Green tea.' && await p.isVisible('#knowledge-delete'));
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
    check('deleting sends location and name, list updated', deleted?.name === 'tea' && deleted.location.scope === 'bot' && (await names()) === 'coffee' && await p.isHidden('#knowledge-editor'), await rows());

    // an older backend: no use, no order by use
    old = true;
    await p.evaluate(() => { closeKnowledge(); openKnowledge('bert'); });
    await h.wait(300);
    check('older backend: no order by use, no counts', await p.isHidden('#knowledge-sort-box') && !(await rows()).includes('never'), await rows());
}
