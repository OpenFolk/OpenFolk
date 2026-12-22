// The folder's vault folds like every long list (clamp-list.js, wish of the user, 2026-12-22): the first three
// variables and "Show N more", a search shows every hit, another folder folds again.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const vars = ['A_ONE', 'B_TWO', 'C_THREE', 'D_FOUR', 'E_FIVE', 'F_SIX', 'G_SEVEN'].map((name) => ({ name, value: 'x', secret: false }));
    const h = await start({
        bots: [bot('anna', 'Anna', { machine: 'desk', folder: 'C:/www/shop' })],
        async onSend(f, push) {
            if (f.type === 'vault_folder') await push({ type: 'vault_folder', machine: 'desk', botId: f.botId, folder: 'C:/www/shop', exists: true, template: false, vars });
        },
    });
    const p = h.page;
    await h.push({ type: 'vault', entries: [] });
    await p.click('[data-tab=settings]');
    await h.wait(200);
    await p.click('#settings-vault-folders li button');
    await h.wait(250);
    const shown = () => p.evaluate(() => [...document.querySelectorAll('#vault-folder-vars li[data-name]')].filter((li) => getComputedStyle(li).display !== 'none').map((li) => li.dataset.name));
    const more = '#vault-folder-vars + .list-more';
    check('seven variables: the first three and "Show 4 more"', (await shown()).join() === 'A_ONE,B_TWO,C_THREE' && (await p.textContent(more)) === 'Show 4 more', await shown());
    await p.fill('#vault-folder-search', '_');
    await h.wait(100);
    check('a search shows every hit, no button', (await shown()).length === 7 && (await p.locator(more).count()) === 0);
    await p.fill('#vault-folder-search', '');
    await h.wait(100);
    check('the search emptied: folded again', (await shown()).length === 3);
    await p.click(more);
    await h.wait(100);
    check('the button opens the list', (await shown()).length === 7 && (await p.textContent(more)) === 'Show less');
    check('no errors', h.errors.length === 0, h.errors);
}
