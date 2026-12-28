// The vault of a bot folder, which is the folder's .env: listed under Settings › Vault once per folder with the bots
// working there, opened as a page of its own from there or by a tap on the .env in the folder tree. The page asks the
// folder's machine, shows a secret only to replace and a host readable, saves a value when its field is left, switches
// "secret", adds and removes variables, and shows a refusal of the machine on the page.
import { bot, onDialog } from './harness.mjs';

export default async function ({ start, check }) {
    // the .env as the machine keeps it: the value of a secret never leaves it
    const file = [{ name: 'DB_HOST', value: 'localhost', secret: false }, { name: 'API_TOKEN', value: 'tok-0123456789', secret: true }];
    const view = (botId) => ({ type: 'vault_folder', machine: 'desk', botId, folder: 'C:/www/shop', exists: true, template: true, vars: file.map(({ value, ...v }) => (v.secret ? v : { ...v, value })) });
    const h = await start({
        bots: [bot('anna', 'Anna', { machine: 'desk', folder: 'C:/www/shop' }), bot('ben', 'Ben', { machine: 'desk', folder: 'C:/www/shop' }), bot('carl', 'Carl', { machine: 'desk', folder: 'C:/www/blog' })],
        async onSend(f, push) {
            if (f.type === 'files_list') await push({ type: 'files_listed', botId: f.botId, path: f.path, entries: [{ name: '.env', kind: 'file', secret: true }, { name: 'deploy.pem', kind: 'file', secret: true }] });
            if (f.type === 'vault_folder') await push(view(f.botId));
            if (f.type === 'vault_folder_save') {
                if (f.name === 'BAD') { await push({ type: 'error', request: 'vault_folder_save', message: 'This value cannot be written into a .env safely.' }); return; }
                const v = file.find((x) => x.name === f.name) ?? (file.push({ name: f.name, value: '', secret: true }), file.at(-1));
                if (f.value !== undefined) v.value = f.value;
                if (f.secret !== undefined) v.secret = f.secret;
                await push(view(f.botId));
            }
            if (f.type === 'vault_folder_delete') {
                file.splice(file.findIndex((x) => x.name === f.name), 1);
                await push(view(f.botId));
            }
        },
    });
    const p = h.page;
    onDialog(p, (d) => d.accept());
    await h.push({ type: 'vault', entries: [] });
    await p.click('[data-tab=settings]');
    await h.wait(200);
    const folders = await p.evaluate(() => [...document.querySelectorAll('#settings-vault-folders li')].map((li) => li.textContent.replace(/\s+/g, ' ').trim()));
    check('every folder once, with the bots working there', folders.length === 2 && folders.some((x) => x.includes('shop') && x.includes('Anna, Ben')) && folders.some((x) => x.includes('blog') && x.includes('Carl')), folders);

    const shop = await p.evaluateHandle(() => [...document.querySelectorAll('#settings-vault-folders li')].find((li) => li.textContent.includes('shop')).querySelector('button'));
    await shop.click();
    await h.wait(250);
    const asked = h.sent.filter((f) => f.type === 'vault_folder');
    check('opening asks the folder\'s machine', asked.length === 1 && asked[0].botId === 'anna', asked);
    const rows = () => p.evaluate(() => [...document.querySelectorAll('#vault-folder-vars li[data-name]')].map((li) => ({ name: li.dataset.name, type: li.querySelector('.vf-value').type, value: li.querySelector('.vf-value').value, secret: li.querySelector('input[type=checkbox]').checked })));
    const first = await rows();
    check('a page of its own: the host readable, the token only to replace', await p.isVisible('#vault-folder-page') && (await p.textContent('#settings-dialog-title')) === 'Vault of shop'
        && first[0].name === 'DB_HOST' && first[0].type === 'text' && first[0].value === 'localhost' && first[1].type === 'password' && first[1].value === '' && first[1].secret, first);
    check('the list of folders counts the variables now', (await p.textContent('#settings-vault-folders')).includes('2 variable(s)'));
    check('the path names the file: the folder /.env', (await p.textContent('#vault-folder-path')).startsWith('C:/www/shop/.env'), await p.textContent('#vault-folder-path'));
    await p.fill('#vault-folder-search', 'token');
    check('the search keeps the variables whose name matches', (await rows()).map((r) => r.name).join() === 'API_TOKEN', await rows());
    await p.fill('#vault-folder-search', 'localhost');
    check('… and those whose readable value matches', (await rows()).map((r) => r.name).join() === 'DB_HOST');
    await p.fill('#vault-folder-search', 'tok-0123');
    check('… never by the value of a secret', (await rows()).length === 0 && (await p.textContent('#vault-folder-vars')).includes('No variable matches'));
    await p.fill('#vault-folder-search', '');

    // a card per variable: name and value (a secret as dots), "Edit" opens it
    const cards = await p.evaluate(() => [...document.querySelectorAll('#vault-folder-vars li[data-name]')].map((li) => ({
        shown: li.querySelector('.vault-folder-shown').textContent, closed: li.querySelector('.vault-folder-input').hidden })));
    check('a card per variable, closed: the host readable, the token as dots', cards.length === 2 && cards.every((c) => c.closed) && cards[0].shown === 'localhost' && cards[1].shown.includes('••••') && !cards[1].shown.includes('tok'), cards);
    await p.click('#vault-folder-vars li[data-name=API_TOKEN] .vf-edit');
    check('"Edit" opens the card, the cursor in the value', await p.isVisible('#vault-folder-vars li[data-name=API_TOKEN] .vf-value')
        && await p.evaluate(() => document.activeElement?.classList.contains('vf-value')));
    await p.click('#vault-folder-vars li[data-name=DB_HOST] .vf-edit');

    // a value typed over: saved when the field is left
    await p.fill('#vault-folder-vars li[data-name=API_TOKEN] .vf-value', 'tok-new-value-1');
    await p.press('#vault-folder-vars li[data-name=API_TOKEN] .vf-value', 'Tab');
    await h.wait(200);
    const saved = h.sent.filter((f) => f.type === 'vault_folder_save');
    check('a new value goes to the machine of the folder, when the field is left', saved.length === 1 && saved[0].name === 'API_TOKEN' && saved[0].value === 'tok-new-value-1' && saved[0].secret === undefined, saved);
    check('… and the field is empty again, the value not shown', (await rows())[1].value === '');

    // a secret left empty stays as it is
    await p.fill('#vault-folder-vars li[data-name=API_TOKEN] .vf-value', '');
    await p.press('#vault-folder-vars li[data-name=API_TOKEN] .vf-value', 'Tab');
    await h.wait(150);
    check('an empty secret field sends nothing', h.sent.filter((f) => f.type === 'vault_folder_save').length === 1);

    // a button "Save" while the value differs; it sends once and goes
    const btn = '#vault-folder-vars li[data-name=API_TOKEN] .vf-save';
    check('no save button while nothing is typed', await p.isHidden(btn));
    await p.fill('#vault-folder-vars li[data-name=API_TOKEN] .vf-value', 'tok-by-button-2');
    check('typed: the save button shows', await p.isVisible(btn));
    await p.click(btn);
    await h.wait(200);
    const byButton = h.sent.filter((f) => f.type === 'vault_folder_save');
    check('the button saves it, once', byButton.length === 2 && byButton[1].value === 'tok-by-button-2', byButton);
    await p.fill('#vault-folder-vars li[data-name=API_TOKEN] .vf-value', 'tok-by-enter-3');
    await p.press('#vault-folder-vars li[data-name=API_TOKEN] .vf-value', 'Enter');
    await h.wait(200);
    check('Enter saves too', h.sent.findLast((f) => f.type === 'vault_folder_save')?.value === 'tok-by-enter-3');

    await p.click('#vault-folder-vars li[data-name=DB_HOST] input[type=checkbox]');
    await h.wait(200);
    const switched = h.sent.findLast((f) => f.type === 'vault_folder_save');
    check('"secret" switched: only that is sent, and the host is hidden then', switched.name === 'DB_HOST' && switched.secret === true && switched.value === undefined && (await rows())[0].type === 'password' && (await rows())[0].value === '', switched);

    // a new variable
    await p.fill('#vault-folder-name', 'SMTP_PASSWORD');
    await p.fill('#vault-folder-value', 'mail-secret-77');
    await p.press('#vault-folder-value', 'Enter');
    await h.wait(200);
    const added = h.sent.findLast((f) => f.type === 'vault_folder_save');
    check('a new variable with Enter: name, value and secret', added.name === 'SMTP_PASSWORD' && added.value === 'mail-secret-77' && added.secret === true && (await rows()).some((r) => r.name === 'SMTP_PASSWORD'), added);
    check('… the form is empty for the next one', (await p.inputValue('#vault-folder-name')) === '' && (await p.inputValue('#vault-folder-value')) === '');
    await p.fill('#vault-folder-name', '1BAD');
    await p.click('#vault-folder-add');
    await h.wait(100);
    check('a name a .env cannot take: refused on the page, nothing sent', (await p.textContent('#vault-folder-error')).includes('starts with a letter') && h.sent.filter((f) => f.type === 'vault_folder_save').length === 5);
    await p.fill('#vault-folder-name', 'BAD');
    await p.click('#vault-folder-add');
    await h.wait(200);
    check('the machine\'s refusal shows on the page', (await p.textContent('#vault-folder-error')).includes('cannot be written'));

    await p.click('#vault-folder-vars li[data-name=SMTP_PASSWORD] .vault-trash');
    await h.wait(200);
    check('removed after asking', h.sent.some((f) => f.type === 'vault_folder_delete' && f.name === 'SMTP_PASSWORD') && !(await rows()).some((r) => r.name === 'SMTP_PASSWORD'));

    // from the folder tree: the .env of the folder opens this page, a key file still points to the vault
    await p.keyboard.press('Escape');
    await h.wait(100);
    await p.keyboard.press('Escape');
    await h.wait(100);
    check('Escape closes the page and the settings', await p.evaluate(() => document.getElementById('settings-dialog').hidden && document.getElementById('settings').hidden));
    await h.openChat('Ben');
    await p.$eval('[data-el=chat-files]', (b) => b.click());
    await h.wait(300);
    await p.click('#files-tree li[data-path=".env"] > .tree-line > .tree-row');
    await h.wait(300);
    const fromTree = h.sent.findLast((f) => f.type === 'vault_folder');
    check('a tap on the .env opens the folder\'s vault, asked by that bot', fromTree.botId === 'ben' && await p.isVisible('#vault-folder-page') && !h.sent.some((f) => f.type === 'file_read'), fromTree);
    const tab = await p.evaluate(() => {
        const side = document.getElementById('vault-side');
        const t = document.querySelector('#side-tabs [data-side=vault]');
        return { panel: !side.hidden, inside: side.contains(document.getElementById('vault-folder-page')), tab: !!t && !t.hidden && t.classList.contains('on'), title: document.getElementById('side-title').textContent };
    });
    check('… as the tab "Vault" of the column, marked, the page inside its panel', tab.panel && tab.inside && tab.tab && tab.title === 'Vault', tab);

    // the tab itself: from another tab of the column, for another bot's folder
    await p.click('#side-tabs [data-side=files]');
    await h.wait(200);
    check('another tab closes the vault panel', await p.evaluate(() => document.getElementById('vault-side').hidden));
    // on the phone the panel is a page over the list: back first
    await p.keyboard.press('Escape');
    await h.wait(100);
    await p.click('.back').catch(() => undefined);
    await h.wait(150);
    await h.openChat('Carl');
    await p.$eval('[data-el=chat-files]', (b) => b.click());
    await h.wait(200);
    await p.click('#side-tabs [data-side=vault]');
    await h.wait(250);
    check('the tab "Vault" opens the vault of that bot\'s folder', h.sent.findLast((f) => f.type === 'vault_folder').botId === 'carl' && await p.isVisible('#vault-side') && (await p.textContent('#vault-folder-path')).includes('C:/www/blog'));
    check('… under two headings: the folder\'s .env and the global vault', await p.isVisible('#vault-folder-head') && await p.isVisible('#vault-side-global'));

    // the global vault of the panel: the entries this bot may use, never the others, no value
    const now = new Date().toISOString();
    await h.push({ type: 'vault', entries: [
        { id: 'g1', name: 'HOSTER_TOKEN', title: 'Hoster', note: '', bots: null, createdAt: now, updatedAt: now },
        { id: 'g2', name: 'BLOG_PASSWORD', title: 'Blog-Login', note: '', bots: ['carl'], createdAt: now, updatedAt: now },
        { id: 'g3', name: 'SHOP_KEY', title: 'Shop-API', note: '', bots: ['anna'], createdAt: now, updatedAt: now },
    ] });
    await h.wait(150);
    const globals = await p.evaluate(() => [...document.querySelectorAll('#vault-side-global-list li strong')].map((s) => s.textContent));
    check('the global vault lists the entries for all bots and for this bot, not another bot\'s', globals.join('|') === 'Blog-Login|Hoster', globals);
    await p.click('#side-find');
    await p.fill('#vault-folder-search', 'blog');
    await p.dispatchEvent('#vault-folder-search', 'input');
    await h.wait(100);
    const found = await p.evaluate(() => [...document.querySelectorAll('#vault-side-global-list li strong')].map((s) => s.textContent));
    check('… and follows the search', found.join('|') === 'Blog-Login', found);
    await p.fill('#vault-folder-search', '');
    await p.dispatchEvent('#vault-folder-search', 'input');
    // moving between the .env and the global vault, in the column only, after a question
    const moves = () => h.sent.filter((x) => x.type === 'vault_move');
    check('a variable of the .env has a button "Move into the global vault"', await p.isVisible('#vault-folder-vars li[data-name=API_TOKEN] .vault-move'));
    await p.click('#vault-folder-vars li[data-name=API_TOKEN] .vault-move');
    await h.wait(250);
    const toGlobal = moves().at(-1);
    check('… asked first, then sent to the folder\'s machine', toGlobal?.to === 'global' && toGlobal.name === 'API_TOKEN' && toGlobal.botId === 'carl', toGlobal);
    check('a global entry of this bot has "Move into the .env"', await p.isVisible('#vault-side-global-list li[data-id=g2] .vault-move'));
    await p.click('#vault-side-global-list li[data-id=g1] .vault-move');
    await h.wait(250);
    const toFolder = moves().at(-1);
    check('… that entry into this folder', toFolder?.to === 'folder' && toFolder.entryId === 'g1' && toFolder.botId === 'carl', toFolder);
    const firstVar = await p.$eval('#vault-folder-vars li[data-name]', (li) => li.dataset.name);
    await p.click(`#vault-folder-vars li[data-name="${firstVar}"] .vf-edit`);
    const row = await p.evaluate(() => {
        const r = document.querySelector('#vault-folder-vars li.open .vault-folder-input');
        const box = (s) => r.querySelector(s).getBoundingClientRect();
        const value = box('.vf-value');
        const secret = box('label.check');
        return Math.abs(value.top + value.height / 2 - (secret.top + secret.height / 2)) < 8 && secret.left > value.right;
    });
    check('an open card: value and "secret" on one line, "secret" right of the value', row);

    // from the settings the same page, then back in the column
    await p.keyboard.press('Escape');
    await h.wait(100);
    check('Escape closes the panel', await p.evaluate(() => document.getElementById('vault-side').hidden));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
