// "Tasks" with many question cards above the board: everything can be reached by scrolling, at every width (report of the
// user, 2027-01-01). Wider than a phone the page stood still and the cards pushed the board out of reach.
import { bot } from './harness.mjs';

const at = '2027-01-01T09:00:00Z';
const question = (i) => ({ id: `q${i}`, chatId: 'hub', botId: 'hub', kind: 'question', tool: 'AskUserQuestion', summary: '', detail: '', ts: at, late: true, questions: [
    { question: `Question ${i}?`, header: '', multiSelect: false, options: ['One', 'Two', 'Three', 'Four'].map((label) => ({ label, description: 'What it leads to' })) }] });

export default async function ({ start, check }) {
    const hugo = bot('hub', 'Hugo', { machine: 'desk' });
    const h = await start({ bots: [hugo] });
    const p = h.page;
    const ask = async (n) => {
        await h.push({ type: 'bots', machine: 'desk', bots: [hugo], groups: [], categories: [], states: {}, activity: {}, activeChats: {}, approvals: Array.from({ length: n }, (_, i) => question(i)), asks: true });
        await h.wait(200);
    };
    const look = () => p.evaluate(() => {
        const page = document.getElementById('tasks-page'), body = document.getElementById('tasks-body');
        const r = body.getBoundingClientRect(), m = page.getBoundingClientRect();
        return { top: Math.round(page.scrollTop), room: page.scrollHeight - page.clientHeight, seen: Math.round(Math.min(r.bottom, m.bottom) - Math.max(r.top, m.top)) };
    });
    for (const [width, height] of [[390, 800], [820, 1100], [1100, 800], [1440, 900]]) {
        await p.setViewportSize({ width, height });
        await ask(0);
        await p.$eval('#tab-tasks', (x) => x.click());
        await h.wait(300);
        const calm = await look();
        if (width > 760) check(`${width}px, no questions: the page stands still`, calm.room <= 1, calm);
        await ask(5);
        const box = await p.locator('#tasks-page').boundingBox();
        await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        for (let i = 0; i < 12; i++) await p.mouse.wheel(0, 600);
        await h.wait(300);
        const end = await look();
        check(`${width}px, five questions: the wheel leads down to the board`, end.top > 0 && end.seen >= (width > 760 ? 300 : 1), end);
    }
}
