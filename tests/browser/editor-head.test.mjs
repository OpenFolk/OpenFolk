// Editing a bot: the head of the editor (avatar, title, the line "Saved", close) stays in view while the form scrolls,
// "Saved" is green and fades after about two seconds, a save that failed stays red with its reason below the head until
// the next save works. A new bot and the move dialog keep their old layout.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const pdf = bot('pdf', 'PDF-Reader', { machine: 'desk' });
    let refuse = false;
    const h = await start({
        online: ['desk'],
        bots: [pdf],
        async onSend(f, push) {
            if (f.type !== 'folder_check') return;
            if (refuse) await push({ type: 'folder_checked', asked: f.folder, ok: false, message: 'Folder does not exist: ' + f.folder });
            else await push({ type: 'folder_checked', asked: f.folder, ok: true, folder: f.folder });
        },
    });
    const p = h.page;
    const box = (sel) => p.locator(sel).boundingBox();
    const sticky = async () => {
        await p.evaluate(() => { document.getElementById('editor-form').scrollTop = 99999; });
        await h.wait(100);
        const form = await box('#editor-form');
        const head = await box('.editor-head');
        const scrolled = await p.evaluate(() => document.getElementById('editor-form').scrollTop);
        return { form, head, scrolled };
    };
    const colorIs = (sel, variable) => p.evaluate(([s, v]) => {
        const probe = document.createElement('i');
        probe.style.color = `var(${v})`;
        document.body.append(probe);
        const same = getComputedStyle(document.querySelector(s)).color === getComputedStyle(probe).color;
        probe.remove();
        return same;
    }, [sel, variable]);

    for (const [label, width, height] of [['docked (1900 px)', 1900, 900], ['overlay (1100 px)', 1100, 700], ['phone (390 px)', 390, 700]]) {
        await p.setViewportSize({ width, height });
        await h.wait(200);
        await p.evaluate(() => openEditor(bot('pdf')));
        await h.wait(200);
        const s = await sticky();
        check(`${label}: the form scrolls`, s.scrolled > 100, s.scrolled);
        check(`${label}: the head stays at the top of the dialog`, Math.abs(s.head.y - s.form.y) <= 2 && s.head.height < 140, s);
        check(`${label}: avatar and title in view`, await p.isVisible('.editor-head .avatar') && (await p.textContent('#editor-subtitle')) === 'PDF-Reader');
        const close = await p.isVisible('.editor-close');
        check(`${label}: ${width > 760 ? 'the X is in the head' : 'the back arrow is in the head, no X'}`,
            width > 760 ? close && Math.abs((await box('.editor-close')).y - s.form.y) < 80 : !close && Math.abs((await box('.editor-head .page-back')).y - s.form.y) < 80);

        await p.fill('#editor-role', 'Reads PDFs');
        await h.wait(1200);
        const line = p.locator('#editor-saved');
        check(`${label}: "Saved" in the head, green`, (await line.textContent()) === 'Saved' && await line.isVisible() && (await colorIs('#editor-saved', '--ok')) && Math.abs((await box('#editor-saved')).y - s.form.y) < 80);
        await h.wait(2800);
        check(`${label}: "Saved" fades away`, (await line.textContent()) === '' || !(await line.isVisible()) || (await line.evaluate((e) => getComputedStyle(e).opacity)) === '0');

        refuse = true;
        await p.fill('#editor-folder', 'C:/missing');
        await p.locator('#editor-folder').blur();
        await h.wait(500);
        const err = await box('#editor-error');
        check(`${label}: a failed save: red "Not saved", and it stays`, (await line.textContent()) === 'Not saved' && (await colorIs('#editor-saved', '--danger')), await line.textContent());
        await h.wait(2800);
        check(`${label}: … also after the time "Saved" would have taken`, (await line.textContent()) === 'Not saved');
        const head = await box('.editor-head');
        check(`${label}: the reason sits in the head, in view`, await p.isVisible('#editor-error') && err && err.y >= head.y && err.y + err.height <= head.y + head.height + 1, { err, head });
        refuse = false;
        await p.fill('#editor-folder', 'C:/good');
        await p.locator('#editor-folder').blur();
        await h.wait(500);
        check(`${label}: the next save works: "Saved" again, no error`, (await line.textContent()) === 'Saved' && !(await p.isVisible('#editor-error')), await line.textContent());
        if (width > 760) {
            await p.click('.editor-close');
            await h.wait(300);
            check(`${label}: the X closes`, !(await p.isVisible('#editor-form')));
        } else {
            await p.keyboard.press('Escape');
            await h.wait(300);
        }
        await h.wait(300);
    }

    await p.setViewportSize({ width: 1100, height: 700 });
    await p.evaluate(() => openEditor(null));
    await h.wait(200);
    const form = await p.evaluate(() => {
        const head = document.querySelector('.editor-head');
        const vis = (s) => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none'; };
        return { display: getComputedStyle(head).display, avatar: vis('.editor-head .avatar'), close: vis('.editor-close'), saved: vis('#editor-saved'), sub: vis('#editor-subtitle'), title: vis('#editor-title') };
    });
    check('a new bot: no head of its own, only the title', form.display === 'contents' && !form.avatar && !form.close && !form.saved && !form.sub && form.title, form);
    check('a new bot keeps its button', await p.isVisible('#editor-form button[type=submit]'));
    await p.evaluate(() => { document.getElementById('editor-error').textContent = 'x'; document.getElementById('editor-error').hidden = false; });
    const order = await p.evaluate(() => {
        const kids = [...document.getElementById('editor-form').children].filter((e) => getComputedStyle(e).display !== 'none');
        const err = document.getElementById('editor-error');
        const rank = (e) => Number(getComputedStyle(e).order);
        return { errorBeforeButtons: rank(err) < rank(document.querySelector('#editor-form > .actions')), errorLast: kids.filter((e) => !e.classList.contains('actions')).every((e) => e === err || e.contains(err) || rank(e) <= rank(err)) };
    });
    check('a new bot: the error stays below the fields, above the buttons', order.errorBeforeButtons && order.errorLast, order);
    await p.keyboard.press('Escape');
    await h.wait(200);

    await p.evaluate(() => openEditor(bot('pdf'), 'desk'));
    await h.wait(200);
    const moving = await p.evaluate(() => {
        const vis = (s) => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none'; };
        return { head: getComputedStyle(document.querySelector('.editor-head')).display, avatar: vis('.editor-head .avatar'), close: vis('.editor-close'), saved: vis('#editor-saved'), title: vis('#editor-title'), actions: vis('#editor-form > .actions') };
    });
    check('the move dialog: title and buttons only', moving.head === 'contents' && !moving.avatar && !moving.close && !moving.saved && moving.title && moving.actions, moving);
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
