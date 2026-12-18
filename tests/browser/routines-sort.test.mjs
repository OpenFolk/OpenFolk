// Order and search of the routines on the bot's page (wish of the user, 2026-12-17), like the knowledge's: the order
// small in the block's head, kept on the device; a magnifier there shows the search field. One waiting for approval
// stays on top. Both only from two routines on.
import { bot } from './harness.mjs';

const at = (h) => new Date(Date.now() + h * 3600_000).toISOString();
const routine = (id, name, extra = {}) => ({ id, botId: 'anna', name, cron: '0 8 * * *', prompt: `Instruction of ${name}.`, enabled: true, updatedAt: at(-100), ...extra });
const ROUTINES = [
    routine('r1', 'Zeta', { nextRun: at(5), lastRun: at(-1) }),
    routine('r2', 'Alpha', { nextRun: at(20), lastRun: at(-30) }),
    routine('r3', 'Mail check', { nextRun: at(1), prompt: 'Look at the inbox.' }),
    routine('r4', 'Paused', { enabled: false, lastRun: at(-2) }),
    routine('r5', 'New one', { pending: 'new' }),
    routine('s1', 'Single', { botId: 'bert' }),
];

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('anna', 'Anna'), bot('bert', 'Bert')],
        onSend: async (f, push) => {
            if (f.type === 'bot_info') await push({ type: 'bot_info', machine: 'desk', botId: f.botId, info: { skills: [], claudeMd: '', knowledge: [], routines: [], messages: 0 } });
            if (f.type === 'routines') await push({ type: 'routines', machine: 'desk', routines: ROUTINES });
        },
    });
    const p = h.page;
    const names = () => p.$$eval('#info-routines li.routine .r-title, #info-routines li.routine .r-text > :first-child', (n) => [...new Set(n.map((x) => x.closest('li').dataset.id))]);
    await p.evaluate(() => openInfo('anna'));
    await h.wait(300);

    check('the order and the magnifier in the block\'s head, the field hidden', await p.isVisible('#routine-tools') && await p.isVisible('#routine-sort') && await p.isVisible('#routine-search-button') && await p.isHidden('#routine-search-box'));
    check('by the next run: waiting first, then the soonest, the ones without a next run by name', (await names()).join() === 'r5,r3,r1,r2,r4', await names());

    await p.selectOption('#routine-sort', 'last');
    await h.wait(100);
    check('by the last run: the latest first, never run last', (await names()).join() === 'r5,r1,r4,r2,r3', await names());
    await p.selectOption('#routine-sort', 'name');
    await h.wait(100);
    check('by name', (await names()).join() === 'r5,r2,r3,r4,r1', await names());
    check('the order is kept on the device', await p.evaluate(() => localStorage.getItem('openfolk-routine-sort')) === 'name');

    await p.click('#routine-search-button');
    await h.wait(100);
    check('the magnifier shows the field and focuses it', await p.isVisible('#routine-search') && await p.evaluate(() => document.activeElement?.id === 'routine-search'));
    await p.fill('#routine-search', 'inbox');
    await h.wait(100);
    check('the search finds by the instruction too', (await names()).join() === 'r3', await names());
    await p.fill('#routine-search', 'nothing like it');
    await h.wait(100);
    check('no hit: a line says so', (await p.textContent('#info-routines')).includes('No routine found.'));
    await p.click('#routine-search-button');
    await h.wait(100);
    check('the magnifier again: field gone, all of them back', await p.isHidden('#routine-search-box') && (await names()).length === 5, await names());

    await p.evaluate(() => openInfo('bert'));
    await h.wait(300);
    check('one routine only: no order, no magnifier', await p.isHidden('#routine-tools'));
    check('no errors', h.errors.length === 0, h.errors);
}
