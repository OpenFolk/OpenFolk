// Two machines awake: each reports its own copy of all bots. A conversation made on one (a job of another bot) must not
// close in the app because the other machine, not synced yet, sends its list without it; a list that is newer, or comes
// from the machine the shown state is from, still closes it.
import { bot } from './harness.mjs';

const at = (m) => `2026-12-26T07:${String(m).padStart(2, '0')}:00.000Z`;
const job = { id: 'aa11', title: 'Hugo: Receipts', createdAt: at(34) };
const berta = (m, conversations) => bot('berta', 'Berta', { machine: 'desk', updatedAt: at(m), conversations });

export default async function ({ start, check }) {
    const h = await start({ bots: [berta(34, [job])], online: ['desk', 'think'] });
    const p = h.page;
    await p.setViewportSize({ width: 1440, height: 800 });
    await h.wait(300);
    const list = (machine, b) => h.push({ type: 'bots', machine, bots: [b], groups: [], categories: [], states: {}, activity: {}, activeChats: {}, approvals: [] });
    const open = () => p.evaluate(() => window.activePane().chatId);
    const reopen = async () => { await p.evaluate(() => window.openChat('berta~aa11')); await h.wait(150); };
    await reopen();
    check('the conversation is open', (await open()) === 'berta~aa11', await open());
    await list('think', berta(30, []));
    await h.wait(150);
    check('an older list of another machine leaves it open', (await open()) === 'berta~aa11', await open());
    check('… and in the list', await p.locator('#chat-list li.sub[data-chat="berta~aa11"]').count() === 1);
    await list('think', berta(36, [{ ...job, archived: at(36) }]));
    await h.wait(150);
    check('closed on another machine later: its window closes', (await open()) !== 'berta~aa11', await open());
    await list('desk', berta(37, [job]));
    await reopen();
    await list('desk', berta(20, []));
    await h.wait(150);
    check('the same machine is believed even with an older state (a restored backup)', (await open()) !== 'berta~aa11', await open());
    await h.close();
}
