// The sidebar's head: logo and name open the accounts, the account stands after "OpenFolk", and where the switch
// was, the plans are in sight (5 hours and the week per plan); a tap on them opens the status page.
export default async function ({ start, check }) {
    const h = await start({ online: ['desk'] });
    const p = h.page;
    check('no plan reported yet: no meter', await p.isHidden('#plan-meter'));

    await p.click('#brand .logo');
    await h.wait(150);
    check('a tap on the logo opens the accounts', await p.isVisible('#account-menu'));
    await p.evaluate(() => document.getElementById('brand').click());
    await h.wait(150);
    check('a second tap closes them', await p.isHidden('#account-menu'));
    // The menu starts everything "+ New" starts
    const kinds = (menu) => p.$$eval(`${menu} [data-new]`, (l) => l.map((b) => b.dataset.new).join());
    await p.click('#brand');
    const starts = await kinds('#account-menu');
    await p.click('#brand');
    await p.click('#new-bar [data-new="menu"]');
    check('the logo\'s menu offers what "+ New" offers', starts.startsWith('conversation,bot,group,category,vscode') && starts === await kinds('#new-menu'), starts);
    await p.evaluate(() => closeAllMenus());
    await p.click('#brand');
    await p.click('#account-menu [data-new="conversation"]');
    const [head, choice] = [await p.locator('#brand').boundingBox(), await p.locator('#new-menu').boundingBox()];
    check('… "New chat" asks for the bot below the logo', await p.isHidden('#account-menu') && await p.locator('#new-menu [data-new="conversation_with"]').count() > 0 && !!choice && choice.y >= head.y + head.height, { head, choice });
    await p.click('#brand');
    check('… and a tap on the logo goes back to its menu', await p.isHidden('#new-menu') && await p.isVisible('#account-menu'));
    await p.setViewportSize({ width: 390, height: 420 });
    const small = await p.evaluate(() => { const r = document.getElementById('account-menu').getBoundingClientRect(); return { bottom: r.bottom, height: innerHeight }; });
    check('… which stays on a low screen and scrolls', small.bottom <= small.height, small);
    await p.setViewportSize({ width: 1280, height: 900 });
    await p.click('#account-menu [data-new="bot"]');
    check('… "New bot" opens the editor', await p.evaluate(() => !document.getElementById('editor').hidden));
    await p.reload();
    await p.waitForSelector('#brand-version');
    await p.click('#brand-version');
    await h.wait(200);
    check('the version keeps its own tap: no account menu', await p.isHidden('#account-menu'));
    await p.keyboard.press('Escape');

    await h.push({ type: 'usage', usage: { status: 'allowed', fiveHour: { utilization: 0.42, resetsAt: 4102444800 }, sevenDay: { utilization: 0.93 }, updatedAt: '' } });
    await h.wait(150);
    // the cells row by row: the short name, the bar (its width, "!" when nearly full) and the number
    const meter = () => p.evaluate(() => [...document.querySelectorAll('#plan-meter > *')]
        .map((x) => (x.classList.contains('track') ? '[' + x.querySelector('.fill').style.width + (x.classList.contains('critical') ? '!' : '') + ']' : x.textContent)).join(' '));
    let m = await meter();
    check('no subscription known: 5 hours and the week, with their numbers, a full week marked', m === '5h [42%] 42% Wk [93%!] 93%', m);
    const title = await p.getAttribute('#plan-meter', 'title');
    check('the tooltip names the limits', title.startsWith('Claude 5 h 42 %') && title.includes('Claude Week 93 %'), title);

    // A bigger plan: the week and a model's own week, the 5 hours hardly matter there
    await h.push({ type: 'usage', usage: { status: 'allowed', fiveHour: { utilization: 0.42 }, sevenDay: { utilization: 0.5 }, models: [{ name: 'Fable', utilization: 0.61 }], updatedAt: '' } });
    await h.push({ type: 'account', subscription: 'max', model: 'x', version: '1', apiKeySource: 'none' });
    await h.wait(150);
    m = await meter();
    check('on Max by default: the week and Fable\'s week', m === 'Wk [50%] 50% Fable [61%] 61%', m);

    // The choice in the settings: every limit reported, the ones in the head ticked
    await p.click('[data-tab=settings]');
    await h.wait(200);
    const boxes = () => p.evaluate(() => [...document.querySelectorAll('#settings-plan-meter input')].map((cb) => cb.value + (cb.checked ? '*' : '')).join(' '));
    check('settings: the three limits of Claude, the shown ones ticked', (await boxes()) === 'claude:5h claude:week* claude:model:Fable*', await boxes());
    await p.locator('#settings-plan-meter input[value="claude:5h"]').check();
    await p.locator('#settings-plan-meter input[value="claude:week"]').uncheck();
    await h.wait(150);
    m = await meter();
    check('ticked by hand: the head follows', m === '5h [42%] 42% Fable [61%] 61%', m);
    await h.push({ type: 'usage', engine: 'codex', usage: { status: 'allowed', fiveHour: { utilization: 0.1 }, sevenDay: { utilization: 0.2 }, updatedAt: '' } });
    await h.wait(150);
    check('a plan reported later is offered, the choice stays', (await meter()) === '5h [42%] 42% Fable [61%] 61%' && (await boxes()).includes('codex:week'), [await meter(), await boxes()]);
    await p.reload();
    await h.wait(800);
    await h.push({ type: 'usage', usage: { status: 'allowed', fiveHour: { utilization: 0.42 }, sevenDay: { utilization: 0.5 }, models: [{ name: 'Fable', utilization: 0.61 }], updatedAt: '' } });
    await h.wait(150);
    check('the choice is kept on this device', (await meter()) === '5h [42%] 42% Fable [61%] 61%', await meter());
    const brand = await p.locator('#brand').boundingBox();
    const box = await p.locator('#plan-meter').boundingBox();
    check('the meter fits the head next to the name', box.height <= 40 && box.x >= brand.x + brand.width - 1, { brand, box });

    await p.click('#plan-meter');
    await h.wait(200);
    check('a tap on the meter opens the status page', await p.evaluate(() => !document.getElementById('git-page').hidden && document.querySelector('#tab-bar .tab.on')?.dataset.tab === 'machines'));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
