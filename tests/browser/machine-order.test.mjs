// The machines in the settings are sorted by dragging their grip, with a mouse and with a finger, or with the arrow keys
// on it. The order goes to every machine awake as the shared setting machineOrder and applies to every list of machines
// (the status page, the bot editor's choice); an order from another device moves them too. Without a machine awake
// (nobody to store it) and with a single machine there is no grip.

export default async function ({ start, check }) {
    const h = await start({ online: ['desk', 'workstation'] });
    const p = h.page;
    await h.push({ type: 'machine_status', configured: true, hosts: { desk: { active: true }, workstation: { active: true }, laptop: { active: false } } });
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', updatedAt: '2026-12-01T00:00:00Z' } });
    await p.click('[data-tab=settings]');
    await h.wait(200);

    const order = () => p.$$eval('#settings-machines li[data-host]', (lis) => lis.map((li) => li.dataset.host).join());
    const statusOrder = () => p.$$eval('#machines .machine-row strong', (s) => s.map((x) => x.textContent.toLowerCase()).join());
    const saved = () => h.sent.filter((f) => f.type === 'settings_save' && f.settings.machineOrder).map((f) => f.settings.machineOrder.join());
    const grip = (host) => p.locator(`#settings-machines li[data-host="${host}"] .machine-grip`);

    check('by name at first, each with a grip', (await order()) === 'desk,laptop,workstation' && (await p.locator('#settings-machines .machine-grip').count()) === 3, await order());
    check('the grip takes no scrolling, so a finger moves the machine', await grip('desk').evaluate((g) => getComputedStyle(g).touchAction === 'none'));

    // ---- mouse: WORKSTATION dragged to the top
    await p.locator('#settings-machines').evaluate((l) => l.scrollIntoView({ block: 'center' }));
    await h.wait(100);
    const top = await p.locator('#settings-machines li[data-host="desk"]').boundingBox();
    const box = await grip('workstation').boundingBox();
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await p.mouse.down();
    for (let y = box.y + box.height / 2; y > top.y - 10; y -= 12) await p.mouse.move(box.x + box.width / 2, y);
    const during = await p.evaluate(() => document.querySelector('#settings-machines li.sorting')?.dataset.host);
    await p.mouse.up();
    await h.wait(200);
    check('while dragged the machine is marked', during === 'workstation', during);
    check('mouse: dropped on top', (await order()) === 'workstation,desk,laptop', await order());
    const toBoth = h.sent.filter((f) => f.type === 'settings_save' && f.settings.machineOrder).length;
    check('the order is saved as a shared setting, to every machine awake', saved().at(-1) === 'workstation,desk,laptop' && toBoth === 2, saved());

    // ---- finger: LAPTOP dragged to the top
    await p.locator('#settings-machines').evaluate((l) => l.scrollIntoView({ block: 'center' }));
    await h.wait(100);
    const first = await p.locator('#settings-machines li[data-host="workstation"]').boundingBox();
    const lap = await grip('laptop').boundingBox();
    const scroll = await p.evaluate(() => document.querySelector('#settings > .dialog')?.scrollTop ?? 0);
    await h.swipe(lap.x + lap.width / 2, lap.y + lap.height / 2, lap.x + lap.width / 2, first.y - 10, 16, 25);
    await h.wait(200);
    check('touch: dropped on top', (await order()) === 'laptop,workstation,desk', await order());
    check('touch: the page did not scroll instead', (await p.evaluate(() => document.querySelector('#settings > .dialog')?.scrollTop ?? 0)) === scroll);
    check('touch: saved', saved().at(-1) === 'laptop,workstation,desk', saved());

    // ---- keyboard on the grip
    await grip('laptop').focus();
    await p.keyboard.press('ArrowDown');
    await h.wait(150);
    check('arrow down: one step down, the grip keeps the focus', (await order()) === 'workstation,laptop,desk'
        && await p.evaluate(() => document.activeElement?.closest('li')?.dataset.host === 'laptop'), await order());
    check('arrow keys save too', saved().at(-1) === 'workstation,laptop,desk', saved());

    // ---- a press without moving changes nothing
    const before = saved().length;
    await grip('desk').click();
    await h.wait(100);
    check('a click on the grip moves nothing and saves nothing', (await order()) === 'workstation,laptop,desk' && saved().length === before);

    // ---- every list of machines follows
    check('the status page lists them in the same order', (await statusOrder()) === 'workstation,laptop,desk', await statusOrder());
    const picker = await p.evaluate(() => /** @type {any} */ (window).machineHosts({ machine: '' }).join());
    check('the choice of a bot\'s machine too', picker === 'workstation,laptop,desk', picker);

    // ---- another device sorted them: the lists follow
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', machineOrder: ['desk', 'workstation'], updatedAt: '2099-01-01T00:00:00Z' } });
    await h.wait(150);
    check('an order from elsewhere applies; machines not in it follow by name', (await order()) === 'desk,workstation,laptop' && (await statusOrder()) === 'desk,workstation,laptop', [await order(), await statusOrder()]);

    // ---- nobody awake to store it, or a single machine: no grip
    await h.push({ type: 'agents', online: [] });
    await h.wait(150);
    check('no machine awake: no grip', (await p.locator('#settings-machines .machine-grip').count()) === 0);
    await h.push({ type: 'machine_status', configured: true, hosts: { desk: { active: true } } });
    await h.push({ type: 'agents', online: ['desk'] });
    await h.wait(150);
    check('a single machine: no grip', (await p.locator('#settings-machines .machine-grip').count()) === 0, await order());
    check('no errors on the page', h.errors.length === 0, h.errors);
}
