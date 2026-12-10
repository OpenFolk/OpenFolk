// 'default' names the model that really runs (report of a user, 2026-12-10): the machine's list points 'default' at the
// model of Claude's settings (a /model in a terminal), and a bot whose folder names a model of its own shows that one.
import { bot } from './harness.mjs';

const MODELS = [
    // the backend pointed 'default' at the settings' model: Fable, not the CLI's built-in Opus
    { value: 'default', resolvedModel: 'claude-fable-5-2', displayName: 'Default (recommended)' },
    { value: 'opus', resolvedModel: 'claude-opus-5-5', displayName: 'Opus 5.5' },
    { value: 'fable', resolvedModel: 'claude-fable-5-2', displayName: 'Fable 5.2' },
    { value: 'sonnet', resolvedModel: 'claude-sonnet-5-5', displayName: 'Sonnet 5.5' },
];

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('fresh', 'Frida'), bot('shop', 'Shop')] });
    const p = h.page;
    await h.push({ type: 'models', machine: 'desk', models: MODELS });
    const badge = () => p.evaluate(() => { const k = document.querySelector('.pane:not([hidden]) [data-el=chat-model]'); return k.textContent + ' / ' + k.title.split(' · ')[0]; });
    await h.openChat('Frida');
    await h.wait(200);
    check('a new bot on "default": the model of Claude\'s settings', (await badge()) === 'Fable / Fable 5.2', await badge());
    await p.click('.pane:not([hidden]) [data-el=chat-model]');
    await h.wait(150);
    const on = await p.locator('[data-el=header-menu] .model-switch .model-group .chip.on').allTextContents();
    check('… and that one is marked in the switch', on.join(',') === 'Fable 5.2', on);
    await p.click('.pane:not([hidden]) [data-el=chat-model]');

    // the folder of one bot names a model of its own
    await p.evaluate(() => { state.defaultModelsPerMachine.desk = { shop: 'claude-sonnet-5-5' }; });
    await p.evaluate(() => openChat('shop'));
    await h.wait(200);
    check('a bot whose folder names a model: that one', (await badge()) === 'Sonnet / Sonnet 5.5', await badge());
    await p.evaluate(() => openChat('fresh'));
    await h.wait(200);
    check('… the other bots keep the machine\'s', (await badge()) === 'Fable / Fable 5.2', await badge());
}
