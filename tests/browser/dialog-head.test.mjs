// A tall dialog over the settings (#110): on the PC its title and X stay at the top while it scrolls, the X stays
// clickable; on the phone (a page with "Back") the title scrolls with the page.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('anna', 'Anna')] });
    const p = h.page;
    const open = () => p.evaluate(() => {
        document.getElementById('settings-dialog').hidden = false;
        document.getElementById('settings-dialog-title').textContent = 'Edit Alex';
        const body = document.getElementById('settings-dialog-body');
        body.innerHTML = '';
        for (let i = 0; i < 60; i++) {
            const line = document.createElement('p');
            line.textContent = `Line ${i}`;
            body.appendChild(line);
        }
    });
    const measure = () => p.evaluate(() => {
        const d = document.querySelector('#settings-dialog > .dialog');
        d.scrollTop = d.scrollHeight;
        const box = d.getBoundingClientRect();
        const title = document.getElementById('settings-dialog-title').getBoundingClientRect();
        const x = document.querySelector('.settings-dialog-close').getBoundingClientRect();
        const atX = x.width ? document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2) : null;
        return { scrolled: d.scrollTop > 100, title: Math.round(title.top - box.top), x: Math.round(x.top - box.top), right: Math.round(box.right - x.right), xOnTop: !!atX?.closest('.settings-dialog-close') };
    });

    await p.setViewportSize({ width: 1200, height: 700 });
    await open();
    await h.wait(100);
    const pc = await measure();
    check('PC: scrolled down, the title stays at the top', pc.scrolled && pc.title >= -1 && pc.title < 30, pc);
    check('PC: the X stays at the top right, over the title, and takes the click', pc.x >= 0 && pc.x < 20 && pc.right >= 0 && pc.right < 20 && pc.xOnTop, pc);

    await p.setViewportSize({ width: 400, height: 860 });
    await open();
    await h.wait(100);
    const phone = await measure();
    check('phone: the title scrolls away with the page', phone.scrolled && phone.title < -20, phone);
    check('no page errors', h.errors.length === 0, h.errors);
    await h.close();
}
