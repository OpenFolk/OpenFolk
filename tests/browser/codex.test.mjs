// Codex as a second engine: chip "Codex" in the model switch (as soon as the machine reports Codex models), the header
// shows the Codex model, account of both plans on the status page, limits of Claude and Codex separate, Codex in the bot editor.
import { bot } from './harness.mjs';

const MODELS = [
    { value: 'default', resolvedModel: 'claude-opus-5-5', displayName: 'Default (recommended)' },
    { value: 'opus', resolvedModel: 'claude-opus-5-5', displayName: 'Opus 5.5' },
    { value: 'sonnet', resolvedModel: 'claude-sonnet-5-5', displayName: 'Sonnet 5.5' },
    { value: 'codex', resolvedModel: 'codex:gpt-6.1-sol', displayName: 'Codex' },
    { value: 'codex:gpt-6-sol', resolvedModel: 'codex:gpt-6-sol', displayName: 'GPT-6-Sol (Codex)' },
    { value: 'codex:gpt-6.1-sol', resolvedModel: 'codex:gpt-6.1-sol', displayName: 'GPT-6.1-Sol (Codex)' },
    { value: 'codex:gpt-6-luna', resolvedModel: 'codex:gpt-6-luna', displayName: 'GPT-6-Luna (Codex)' },
    { value: 'codex:gpt-6.1-terra', resolvedModel: 'codex:gpt-6.1-terra', displayName: 'GPT-6.1-Terra (Codex)' },
    { value: 'codex:gpt-6-astra', resolvedModel: 'codex:gpt-6-astra', displayName: 'GPT-6-Astra (Codex)' },
    { value: 'codex:gpt-5.6-terra', resolvedModel: 'codex:gpt-5.6-terra', displayName: 'GPT-5.6-Terra (Codex)' },
    { value: 'codex:gpt-5.6-luna', resolvedModel: 'codex:gpt-5.6-luna', displayName: 'GPT-5.6-Luna (Codex)' },
    { value: 'codex:other', resolvedModel: 'codex:other', displayName: 'Other (Codex)' },
];

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('skool', 'Skool Sven'), bot('cloud', 'Cloud Carlo', { model: 'codex:gpt-6-luna' })] });
    const p = h.page;
    await h.push({ type: 'models', machine: 'desk', models: MODELS });
    const chips = () => p.locator('[data-el=header-menu] .model-switch .model-group .chip').allTextContents();
    const active = () => p.locator('[data-el=header-menu] .model-switch .model-group .chip.on').allTextContents();
    // the switch is on the bot's page: the header opens it, the arrow leaves it
    // the model is switched at the composer's chip (the bot's page has no model since 2026-11-29)
    const page = async () => { if (await p.isHidden('.pane:not([hidden]) [data-el=header-menu]')) await p.click('.pane:not([hidden]) [data-el=chat-model]'); await h.wait(150); };
    const leave = async () => { if (await p.isVisible('.pane:not([hidden]) [data-el=header-menu]')) await p.click('.pane:not([hidden]) [data-el=chat-model]'); await h.wait(150); };
    // the chip without the version, its tooltip with it (wish of the user, 2026-12-02)
    const badge = () => p.evaluate(() => { const k = document.querySelector('.pane:not([hidden]) [data-el=chat-model]'); return k.textContent + ' / ' + k.title.split(' · ')[0]; });

    await h.openChat('Skool Sven');
    await page();
    check('Codex chip next to the Claude models', (await chips()).join('|') === 'Opus 5.5|Sonnet 5.5|Astra 6|Sol 6.1|Terra 6.1|Luna 6|Other', await chips());
    check('family and version keep the full model in its tooltip', await p.locator('[data-el=header-menu] .model-group').getByRole('radio', { name: 'Sol 6.1' }).getAttribute('title') === 'GPT-6.1-Sol');
    check('only the newest version of Sol is offered', await p.locator('[data-el=header-menu] .model-group').getByRole('radio', { name: /^Sol/ }).count() === 1);
    await page();
    await p.locator('[data-el=header-menu] .model-group').getByRole('radio', { name: 'Sol 6.1', exact: true }).click();
    check('Sol selects the newest model id', h.sent.findLast((x) => x.type === 'model')?.model === 'codex:gpt-6.1-sol');
    check('models grouped by signed-in agent', (await p.locator('[data-el=header-menu] .model-group-title').allTextContents()).join('|') === 'Claude|Codex');
    await page();
    await p.locator('[data-el=header-menu] .model-group', { hasText: 'Codex' }).getByRole('radio', { name: 'Luna 6' }).click();
    check('choosing a Codex model sends its full id', h.sent.findLast((x) => x.type === 'model')?.model === 'codex:gpt-6-luna');
    await page();
    await p.locator('[data-el=header-menu] .model-group').getByRole('radio', { name: 'Sol 6.1', exact: true }).click();
    await page();
    check('Sol active', (await active()).join() === 'Sol 6.1', await active());
    await leave();
    check('composer shows family and version of the Codex model behind it', (await badge()) === 'Sol / Sol 6.1', await badge());

    await p.click('[data-el=btn-back]');
    await h.wait(300);
    await h.openChat('Cloud Carlo');
    check('own Codex model in the composer', (await badge()) === 'Luna / Luna 6', await badge());
    await page();
    check('own Codex model as the active chip', (await active()).join() === 'Luna 6', await active());
    await leave();

    // account and limits of both plans
    await h.push({ type: 'account', subscription: 'max', model: 'claude-opus-5-5', version: '2.5.0', apiKeySource: 'none' });
    await h.push({ type: 'usage', usage: { status: 'allowed', fiveHour: { utilization: 0.4 }, sevenDay: { utilization: 0.1 }, models: [{ name: 'Fable', utilization: 0.55, resetsAt: 4102444800 }], updatedAt: '' } });
    await h.wait(100);
    const bars = () => p.locator('#usage .usage-bar > span:first-child').allTextContents();
    check('only Claude: bars without prefix, Fable as a bar of its own', (await bars()).join('|') === '5 h|Week|Fable Week', await bars());
    check('the bars say when the window resets', (await p.locator('#usage .usage-reset').count()) === 1 && (await p.textContent('#usage .usage-reset')).startsWith('resets '), await p.locator('#usage .usage-reset').allTextContents());
    await h.push({ type: 'account', subscription: 'plus', model: 'gpt-6.1-sol', version: '0.162.1', apiKeySource: 'none', engine: 'codex' });
    await h.push({ type: 'usage', engine: 'codex', usage: { status: 'rejected', fiveHour: { utilization: 1, resetsAt: 4102444800 }, sevenDay: { utilization: 0.3 }, resetsAt: 4102444800, updatedAt: '' } });
    await h.wait(100);
    const account = await p.textContent('#account');
    check('account shows both plans', account.includes('max · Claude Code 2.5.0') && account.includes('ChatGPT plus · Codex 0.162.1'), account);
    check('bars per plan', (await bars()).join('|') === 'Claude 5 h|Claude Week|Fable Week|Codex 5 h|Codex Week', await bars());
    const limit = await p.locator('#usage .limit').allTextContents();
    check('Codex limit reported, Claude not', limit.length === 1 && limit[0].startsWith('Codex limit reached'), limit);

    // the bot editor knows Codex
    check('editor offers Codex', (await p.locator('#editor-model option[value="codex"]').count()) === 1);

    // Cursor only if the machine offers it (login present)
    const cursorOption = () => p.evaluate(() => { openEditor(null); const o = document.querySelector('#editor-model option[value="cursor"]'); document.getElementById('editor').hidden = true; return o ? !o.hidden : null; });
    check('without Cursor login: option hidden in the editor', (await cursorOption()) === false);
    await p.click('[data-el=btn-back]');
    await h.wait(300);
    await h.openChat('Skool Sven');
    await page();
    check('without Cursor login: no chip', !(await chips()).includes('Cursor'), await chips());
    await leave();
    await h.push({ type: 'models', machine: 'desk', models: [...MODELS, { value: 'cursor', resolvedModel: 'cursor:auto', displayName: 'Cursor' }, { value: 'cursor:auto', resolvedModel: 'cursor:auto', displayName: 'Auto (Cursor)' }, { value: 'copilot', resolvedModel: 'copilot:auto', displayName: 'Copilot' }, { value: 'antigravity', resolvedModel: 'antigravity:g', displayName: 'Antigravity' }, { value: 'opencode', resolvedModel: 'opencode:opencode/big-pickle', displayName: 'OpenCode' }, { value: 'opencode:opencode/deepseek-v4.1-flash-free', resolvedModel: 'opencode:opencode/deepseek-v4.1-flash-free', displayName: 'DeepSeek V4.1 Flash Free (OpenCode)' }, { value: 'opencode:opencode/big-pickle', resolvedModel: 'opencode:opencode/big-pickle', displayName: 'Big Pickle, gratis, Daten fürs Training (OpenCode)' }] });
    await h.wait(100);
    await page();
    // an engine's own entry ("Cursor", "OpenCode") goes once it lists models: it only follows its default, one of them
    // OpenCode's models strongest first, whatever order the machine lists them in (OPENCODE_RANK in menus.js)
    check('with Cursor and Copilot: chips next to Codex', (await chips()).join('|') === 'Opus 5.5|Sonnet 5.5|Astra 6|Sol 6.1|Terra 6.1|Luna 6|Other|Auto|Copilot|Antigravity|Big Pickle|DeepSeek V4.1 Flash', await chips());
    check('OpenCode model with its version, the full name in its tooltip', await p.locator('[data-el=header-menu] .model-group').getByRole('radio', { name: 'DeepSeek V4.1 Flash' }).getAttribute('title') === 'DeepSeek V4.1 Flash Free');
    await page();
    await p.locator('[data-el=header-menu] .model-group', { hasText: 'Cursor' }).getByRole('radio', { name: 'Auto' }).click();
    await h.wait(150);
    await leave();
    const c = h.sent.findLast((x) => x.type === 'model');
    check('switch to Cursor', c && c.model === 'cursor:auto' && (await badge()) === 'Auto (Cursor) / Auto (Cursor)', { c, u: await badge() });
    check('with Cursor: option visible in the editor', (await cursorOption()) === true);
    await h.push({ type: 'account', subscription: null, model: 'Auto', version: '2026.10.01', apiKeySource: 'none', engine: 'cursor' });
    await h.wait(100);
    check('account shows Cursor', (await p.textContent('#account')).includes('Cursor 2026.10.01'), await p.textContent('#account'));

    // a second machine with Claude only: its list does not replace the one of the bot's machine (#63)
    await h.push({ type: 'agents', online: ['desk', 'laptop'] });
    await h.push({ type: 'models', machine: 'laptop', models: MODELS.filter((m) => !m.value.startsWith('codex')) });
    await h.wait(100);
    await page();
    // with two machines the page also has the machine switch, whose chips are not models
    const models = (await chips()).filter((c) => !['DESK', 'LAPTOP'].includes(c));
    check('the bot on desk keeps the engines of desk', models.join('|') === 'Opus 5.5|Sonnet 5.5|Astra 6|Sol 6.1|Terra 6.1|Luna 6|Other|Auto|Copilot|Antigravity|Big Pickle|DeepSeek V4.1 Flash', models);
    await leave();
    check('the badge still names the model of desk', (await badge()) === 'Auto (Cursor) / Auto (Cursor)', await badge());
    const onLaptop = () => p.evaluate(() => {
        openEditor(null);
        const machine = /** @type {HTMLSelectElement} */ (document.getElementById('editor-machine'));
        machine.value = 'laptop';
        machine.dispatchEvent(new Event('change'));
        const shown = ['cursor', 'codex'].map((v) => !document.querySelector(`#editor-model option[value="${v}"]`).hidden);
        machine.value = 'desk';
        machine.dispatchEvent(new Event('change'));
        const back = !document.querySelector('#editor-model option[value="cursor"]').hidden;
        document.getElementById('editor').hidden = true;
        return [...shown, back];
    });
    check('a new bot on laptop: no Cursor, no Codex; back on desk: Cursor', JSON.stringify(await onLaptop()) === '[false,false,true]', await onLaptop());

    // ---- Claude switched off on the machine: a bot set to Claude ("default") runs on the engine that is on, and says so
    const g = await start({ bots: [bot('anna', 'Anna')] });
    await g.push({ type: 'models', machine: 'desk', models: [{ value: 'opencode', resolvedModel: 'opencode:opencode/big-pickle', displayName: 'OpenCode' }] });
    await g.push({
        type: 'machine_settings', machine: 'desk', anthropicKey: false, gitPushToken: false, engineKeys: {}, shutdownMethod: 'script',
        settings: { disabledEngines: ['claude', 'codex', 'cursor', 'copilot', 'antigravity'] },
    });
    await g.openChat('Anna');
    await g.page.click('.pane:not([hidden]) [data-el=chat-model]');
    await g.wait(150);
    const on = await g.page.locator('[data-el=header-menu] .model-switch .model-group .chip').allTextContents();
    const picked = await g.page.locator('[data-el=header-menu] .model-switch .model-group .chip.on').allTextContents();
    check('Claude off: the switch shows the engine that runs, not "Default"', on.join('|') === 'OpenCode' && picked.join() === 'OpenCode', { on, picked });
}
