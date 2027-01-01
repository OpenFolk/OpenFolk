// The questions of the first steps after the sign-in to an AI provider: Node.js with npm, voice messages, the bots'
// browser automation. Shown for a new installation only, each with its use, "Set up" and "Later".
const BOT = { id: 'pdf', name: 'PDF-Reader', role: 'Test', avatar: '', folder: 'C:/www/pdf', model: 'default', approval: 'risky', tone: '', machine: '' };
const settings = (setupQuestions, more = {}) => ({
    type: 'machine_settings', machine: 'desk', anthropicKey: false, gitPushToken: false, shutdownMethod: 'script',
    offers: { shutdown: true, ide: true, terminal: true, voice: true, browser: true }, settings: { disabledEngines: [], botBrowser: true, ...(setupQuestions ? { setupQuestions } : {}) },
    node: { state: 'missing' }, voice: { state: 'missing' }, browserAutomation: { state: 'missing' }, ...more,
});
const ALL = ['node', 'voice', 'browser'];

export default async function ({ start, check }) {
    const h = await start({ bots: [], online: [], device: 'test' });
    const p = h.page;
    const card = '#chat-list .setup-questions';
    const row = (q) => `${card} li[data-question="${q}"]`;
    // the list renders again only 350 ms after a tap
    const push = async (frame) => { await h.push(frame); await h.wait(500); };
    await h.push({ type: 'agents', online: ['desk'] });
    await push({ type: 'setup_status', machine: 'desk', relay: 'embedded', container: false, engines: { claude: 'sign_in' }, claudeTerminal: true });
    await push(settings(ALL));
    check('not signed in yet: the sign-in first, no questions', await p.isVisible('#chat-list .start-setup') && !(await p.isVisible(card)));
    await push({ type: 'setup_status', machine: 'desk', relay: 'embedded', container: false, engines: { claude: 'ready' } });
    check('signed in: the three questions', (await p.$$eval(`${card} li`, (l) => l.map((x) => x.dataset.question).join())) === 'node,voice,browser');
    check('… and the card for the first bot stays', await p.isVisible('#chat-list .first-bot'));
    check('each says what it is good for', (await p.textContent(row('voice'))).includes('Speak instead of typing') && (await p.textContent(row('browser'))).includes('fill in forms'));
    const wide = await p.evaluate((s) => document.querySelector(s).scrollWidth <= document.querySelector(s).clientWidth, card);
    check('nothing sticks out on a phone', wide);
    if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}-phone.png` });

    for (const [q, type] of [['node', 'node_setup'], ['voice', 'voice_setup'], ['browser', 'browser_automation_setup']]) {
        h.sent.length = 0;
        await p.click(`${row(q)} .primary`);
        await h.wait(100);
        check(`${q}: "Set up" asks that machine`, h.sent.some((x) => x.type === type && x.machine === 'desk'), h.sent);
    }
    await push(settings(ALL, { node: { state: 'ready' }, voice: { state: 'installing', detail: 'packages' }, browserAutomation: { state: 'failed', detail: 'no_npm' } }));
    check('there: ticked, no buttons', await p.$eval(row('node'), (x) => x.classList.contains('done') && !x.querySelector('button')));
    check('on its way: the progress, no buttons', (await p.textContent(`${row('voice')} .setup-question-state`)).includes('faster-whisper') && !(await p.isVisible(`${row('voice')} button`)));
    check('failed: the reason and another try', (await p.textContent(`${row('browser')} .error`)).includes('Node.js') && await p.isVisible(`${row('browser')} .primary`));

    h.sent.length = 0;
    await p.click(`${row('browser')} .btn`);
    await h.wait(100);
    const later = h.sent.find((x) => x.type === 'machine_settings_save');
    check('"Later" takes that question alone off, on that machine', later?.machine === 'desk' && JSON.stringify(later.settings) === '{"setupQuestions":["node","voice"]}', later);

    h.state.bots = [BOT];
    await h.sendBots();
    await push(settings(['node', 'voice'], { node: { state: 'ready' }, voice: { state: 'installing', detail: 'packages' } }));
    check('the first bot created meanwhile: the progress stays in sight', await p.isVisible(row('voice')) && !(await p.isVisible(row('browser'))));
    await push(settings(['node', 'voice'], { node: { state: 'ready' }, voice: { state: 'ready' } }));
    check('all there: the card goes', !(await p.isVisible(card)));
    await push(settings(ALL, { node: undefined, voice: { state: 'unavailable' }, offers: { shutdown: true, ide: true, terminal: true, voice: false, browser: false } }));
    check('what the machine cannot do is not asked', !(await p.isVisible(card)));
    await push(settings(null));
    check('a backend from before the questions: none', !(await p.isVisible(card)));
    await push(settings([]));
    check('an installation from before: none', !(await p.isVisible(card)));

    // ---- a wide window: in the start view; and the same in the settings of the machine for good
    await p.setViewportSize({ width: 1280, height: 900 });
    await push(settings(ALL));
    check('wide window: in the start view, not in the list', await p.isVisible('#chat-setup .setup-questions') && !(await p.isVisible(card)));
    if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}-wide.png` });
    await push(settings([]));
    await p.evaluate(() => openVoiceSettings('desk'));
    await h.wait(300);
    h.sent.length = 0;
    await p.click('.settings-node-setup button');
    await h.wait(100);
    check('settings of the machine: Node.js can be set up there any time', h.sent.some((x) => x.type === 'node_setup' && x.machine === 'desk'), h.sent);
    await h.close();
}
