// A bot's settings on its page save by themselves: what became of a change shows in the page's head, which stays in view
// while the settings scroll. "Saved" is green and fades after about two seconds; a save that failed stays red as
// "Not saved", with its reason below the head, until the next save works. A new bot keeps both in its form, above the
// buttons.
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
    const inHead = async (sel) => {
        const head = await box('#info .panel-top');
        const b = await box(sel);
        return Boolean(head && b && b.y >= head.y - 1 && b.y + b.height <= head.y + head.height + 1);
    };
    const colorIs = (sel, variable) => p.evaluate(([s, v]) => {
        const probe = document.createElement('i');
        probe.style.color = `var(${v})`;
        document.body.append(probe);
        const same = getComputedStyle(document.querySelector(s)).color === getComputedStyle(probe).color;
        probe.remove();
        return same;
    }, [sel, variable]);
    const scrollDown = () => p.evaluate(() => { const panel = document.getElementById('info-panel'); panel.scrollTop = panel.scrollHeight; });
    const line = p.locator('#editor-saved');

    for (const [label, width, height] of [['phone (390 px)', 390, 700], ['tablet (1100 px)', 1100, 700], ['wide (1900 px)', 1900, 700]]) {
        await p.setViewportSize({ width, height });
        await h.wait(200);
        await h.openChat('PDF');
        await p.evaluate(() => openTitlePage());
        await h.wait(300);

        await p.fill('#editor-role', 'Reads PDFs');
        await scrollDown();
        await h.wait(1200);
        check(`${label}: the settings scrolled away`, await p.evaluate(() => document.getElementById('info-panel').scrollTop > 0));
        check(`${label}: "Saved" in the head, green, with an icon and no emoji`, (await line.textContent()) === 'Saved' && await line.isVisible() && await inHead('#editor-saved')
            && (await colorIs('#editor-saved', '--ok')) && (await p.locator('#editor-saved svg').count()) === 1, await line.textContent());
        // avatar and name scroll with the page since 2026-12-14: the line stands below the search, in the part that stays
        check(`${label}: … below the search`, ((await box('#editor-saved'))?.y ?? 0) > ((await box('#info-find'))?.y ?? 1e9));
        await h.wait(2800);
        check(`${label}: "Saved" fades away`, (await line.textContent()) === '');

        refuse = true;
        await p.fill('#editor-folder', 'C:/missing');
        await p.locator('#editor-folder').blur();
        await h.wait(500);
        check(`${label}: a failed save: red "Not saved"`, (await line.textContent()) === 'Not saved' && (await colorIs('#editor-saved', '--danger')), await line.textContent());
        await h.wait(2800);
        check(`${label}: … and it stays`, (await line.textContent()) === 'Not saved');
        await scrollDown();
        await h.wait(100);
        check(`${label}: the reason in the head, in view`, await p.isVisible('#editor-error') && await inHead('#editor-error'));
        refuse = false;
        await p.fill('#editor-folder', 'C:/good');
        await p.locator('#editor-folder').blur();
        await h.wait(500);
        check(`${label}: the next save works: "Saved" again, no error`, (await line.textContent()) === 'Saved' && !(await p.isVisible('#editor-error')), await line.textContent());
        await p.keyboard.press('Escape');
        await h.wait(300);
    }

    // A new bot: no autosave, the error stays in its form above the buttons; back on the bot's page both return to the head
    await p.setViewportSize({ width: 1100, height: 700 });
    await h.openChat('PDF');
    await p.evaluate(() => openTitlePage());
    await h.wait(300);
    await p.evaluate(() => openEditor(null));
    await h.wait(200);
    const placed = await p.evaluate(() => {
        const form = document.getElementById('editor-form');
        const err = document.getElementById('editor-error');
        const kids = [...form.children];
        return { inForm: err.parentElement === form && document.getElementById('editor-saved').parentElement === form, beforeButtons: kids.indexOf(err) < kids.indexOf(form.querySelector(':scope > .actions')) };
    });
    check('a new bot: error and line in its form, above the buttons', placed.inForm && placed.beforeButtons, placed);
    check('… and it keeps its button', await p.isVisible('#editor-form button[type=submit]'));
    await p.keyboard.press('Escape');
    await h.wait(300);
    check('the bot\'s page again: the line back in its head', await p.evaluate(() => document.getElementById('editor-saved').closest('.panel-top') !== null));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
