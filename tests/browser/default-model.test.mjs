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

    // a chat's own session reported another model than its bot's default
    await p.evaluate(() => { state.defaultModelsPerMachine.desk = { shop: 'claude-sonnet-5-5', 'shop~c1': 'claude-opus-5-5' }; });
    const inChat = await p.evaluate(async () => { const { modelsOfChat } = await import('./js/e2e.js'); return ['shop', 'shop~c1'].map((id) => modelsOfChat(id).find((m) => m.value === 'default').resolvedModel); });
    check('a chat whose session reported a model: that one, only there', inChat.join() === 'claude-sonnet-5-5,claude-opus-5-5', inChat);

    // the Pro plan has no Fable (decided by the user, 2026-12-30): shown, not to be chosen; a bot set to it runs on Opus
    await p.evaluate(() => { state.defaultModelsPerMachine.desk = {}; state.bots.find((b) => b.id === 'fresh').model = 'fable'; });
    await h.push({ type: 'models', machine: 'desk', models: MODELS.map((m) => (m.value === 'fable' ? { ...m, locked: 'pro' } : m.value === 'default' ? { ...m, resolvedModel: 'claude-opus-5-5' } : m)) });
    await h.wait(150);
    check('Pro: a bot set to Fable shows Opus', (await badge()) === 'Opus / Opus 5.5', await badge());
    await p.click('.pane:not([hidden]) [data-el=chat-model]');
    await h.wait(150);
    const chips = await p.evaluate(() => [...document.querySelectorAll('[data-el=header-menu] .model-switch .model-group .chip')].map((k) => `${k.textContent}${k.disabled ? ' off' : ''}${k.classList.contains('on') ? ' on' : ''}`));
    check('… Fable is grey in the switch, Opus marked', chips.join() === 'Fable 5.2 off,Opus 5.5 on,Sonnet 5.5', chips);
    check('… and the reason stands below', /not included in your Pro plan/.test(await p.locator('[data-el=header-menu] .model-locked').innerText()));
    if (process.env.LOCK_SHOT) await p.screenshot({ path: process.env.LOCK_SHOT });
    await p.click('.pane:not([hidden]) [data-el=chat-model]');
    await h.push({ type: 'models', machine: 'desk', models: MODELS });
    await h.wait(150);
    check('after the upgrade the bot is on Fable again', (await badge()) === 'Fable / Fable 5.2', await badge());
}
