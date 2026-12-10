// Thinking effort per chat (token management, 2026-12-10): a row of the model's levels in the model switch; "Default"
// names the level that really runs (the engine's settings or the model's own), so it never says less than it is.
// A chosen level goes on the chip; a model without levels has no row.
import { bot } from './harness.mjs';

const LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'];
const MODELS = [
    { value: 'default', resolvedModel: 'claude-opus-5-5', displayName: 'Default (recommended)', efforts: LEVELS, effort: 'high' },
    { value: 'opus', resolvedModel: 'claude-opus-5-5', displayName: 'Opus 5.5', efforts: LEVELS, effort: 'high' },
    { value: 'sonnet', resolvedModel: 'claude-sonnet-5-5', displayName: 'Sonnet 5.5', efforts: LEVELS },
    { value: 'haiku', resolvedModel: 'claude-haiku-4-5', displayName: 'Haiku 4.5' },
];

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('ada', 'Ada'), { ...bot('sam', 'Sam'), model: 'sonnet' }, { ...bot('hal', 'Hal'), model: 'haiku' }] });
    const p = h.page;
    await h.push({ type: 'models', machine: 'desk', models: MODELS });
    const chip = () => p.evaluate(() => { const k = document.querySelector('.pane:not([hidden]) [data-el=chat-model]'); return { text: k.textContent, title: k.title }; });
    const openSwitch = async () => { await p.click('.pane:not([hidden]) [data-el=chat-model]'); await h.wait(150); };
    const row = () => p.evaluate(() => [...document.querySelectorAll('[data-el=header-menu] .model-effort .chip')].map((k) => `${k.dataset.effort}=${k.textContent}${k.classList.contains('on') ? '*' : ''}`));

    await h.openChat('Ada');
    await h.wait(200);
    let c = await chip();
    check('no effort chosen: the chip names none, its title the one that runs', c.text === 'Opus' && c.title.includes('thinking effort high (Default)'), c);
    await openSwitch();
    let r = await row();
    check('the switch: no "Default", the level it runs at marked', r.join() === 'low=low,medium=medium,high=high*,xhigh=very high,max=max', r);
    const before = h.sent.length;
    await p.click('[data-el=header-menu] .model-effort .chip[data-effort=low]');
    await h.wait(150);
    check('a level sends chat_effort', h.sent.slice(before).some((f) => f.type === 'chat_effort' && f.chatId === 'ada' && f.effort === 'low'), h.sent.slice(before));
    c = await chip();
    check('… and shows on the chip and in its title', c.text === 'Opus · low' && c.title.includes('thinking effort low') && !c.title.includes('(Default)'), c);
    await openSwitch();
    r = await row();
    check('… chosen in the switch', r.includes('low=low*') && !r.includes('high=high*') && !r.some((x) => x.startsWith('=')), r);
    await p.click('[data-el=header-menu] .model-effort .chip[data-effort=high]');
    await h.wait(150);
    check('the level it runs at anyway sends an empty effort', h.sent.some((f) => f.type === 'chat_effort' && f.effort === ''));
    check('… and the chip names none again', (await chip()).text === 'Opus');

    // a model whose own level is not known yet: "Default" alone
    await p.evaluate(() => openChat('sam'));
    await h.wait(200);
    await openSwitch();
    r = await row();
    check('own level not known yet: "Default" without a level', r[0] === '=Default*', r);
    check('… and the title names none', !(await chip()).title.includes('thinking effort'));
    await p.click('.pane:not([hidden]) [data-el=chat-model]');

    // a model without levels: no row
    await p.evaluate(() => openChat('hal'));
    await h.wait(200);
    await openSwitch();
    check('a model without levels: no row', (await row()).length === 0);
    check('no errors', h.errors.length === 0, h.errors);
}
