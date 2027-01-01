// Setup draws itself anew whenever a machine comes or goes. What the user is looking at stays where it is, also in a
// browser that does not hold the place by itself (iOS; overflow-anchor: none stands for it here).
export default async function ({ start, check }) {
    for (const anchor of ['none', 'auto']) {
        const h = await start({ online: ['desk', 'laptop'] });
        const p = h.page;
        await p.setViewportSize({ width: 390, height: 700 });
        await p.click('[data-tab=settings]');
        await h.wait(300);
        await p.evaluate((a) => { /** @type {HTMLElement} */ (document.querySelector('#settings .dialog')).style.overflowAnchor = a; }, anchor);
        const r = await p.evaluate(async () => {
            const box = document.querySelector('#settings .dialog');
            const { state } = await import('/js/core.js');
            const { renderSettings } = await import('/js/settings.js');
            const frame = () => new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f)));
            const heading = [...document.querySelectorAll('#settings .dialog h2')].find((x) => x.textContent === 'App');
            heading.scrollIntoView({ block: 'start' });
            await frame();
            const out = [];
            const height = [];
            const look = () => { out.push(Math.round(heading.getBoundingClientRect().top)); height.push(box.scrollHeight); };
            look();
            const all = state.online;
            state.online = all.filter((m) => m !== 'laptop');
            renderSettings();
            await frame();
            look();
            state.online = all;
            renderSettings();
            await frame();
            look();
            box.scrollTop = 0;
            renderSettings();
            await frame();
            return { out, height, top: box.scrollTop };
        });
        check(`${anchor}: the page changes its height with the machine`, r.height[0] !== r.height[1] && r.height[0] === r.height[2], r);
        check(`${anchor}: what is in view stays in place`, r.out.every((y) => Math.abs(y - r.out[0]) <= 1), r);
        check(`${anchor}: at the top it stays at the top`, r.top === 0, r);
        check('no errors', h.errors.length === 0, h.errors);
        await h.close();

        // More than four machines: their list folds to three rows, by an observer that runs after the drawing. Measured
        // before that, every drawing moved the page by the folded rows.
        const many = await start({ online: ['desk', 'laptop', 'm3', 'm4', 'm5', 'm6'] });
        const q = many.page;
        await q.setViewportSize({ width: 390, height: 700 });
        await q.click('[data-tab=settings]');
        await many.wait(300);
        await q.evaluate((a) => { /** @type {HTMLElement} */ (document.querySelector('#settings .dialog')).style.overflowAnchor = a; }, anchor);
        const m = await q.evaluate(async () => {
            const box = document.querySelector('#settings .dialog');
            const { renderSettings } = await import('/js/settings.js');
            const frame = () => new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f)));
            const heading = [...document.querySelectorAll('#settings .dialog h2')].find((x) => x.textContent === 'App');
            heading.scrollIntoView({ block: 'start' });
            await frame();
            const folded = document.querySelectorAll('#settings-machines > .clamp-out').length;
            const before = box.scrollTop;
            for (let i = 0; i < 3; i++) { renderSettings(); await frame(); }
            return { folded, before, after: box.scrollTop };
        });
        check(`${anchor}: a folded list of machines, drawn anew, moves nothing`, m.folded > 0 && m.before > 0 && Math.abs(m.after - m.before) <= 1, m);
        await many.close();
    }
}
