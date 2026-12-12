// Thrifty mode (token management, 2026-12-10, plan C1): a chip next to "Plan" in the model switch, per chat and for
// every engine. On, the model chip says so, and the effort row's default names what really runs: low.
import { bot } from './harness.mjs';

const LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'];
const MODELS = [
    { value: 'default', resolvedModel: 'claude-opus-5-5', displayName: 'Default (recommended)', efforts: LEVELS, effort: 'high' },
    { value: 'opus', resolvedModel: 'claude-opus-5-5', displayName: 'Opus 5.5', efforts: LEVELS, effort: 'high' },
    { value: 'codex:gpt-6', resolvedModel: 'codex:gpt-6', displayName: 'GPT-6 (Codex)', efforts: ['low', 'medium', 'high'], effort: 'medium' },
];

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('ada', 'Ada'), { ...bot('cody', 'Cody'), model: 'codex:gpt-6' }] });
    const p = h.page;
    await h.push({ type: 'models', machine: 'desk', models: MODELS });
    const chip = () => p.evaluate(() => { const k = document.querySelector('.pane:not([hidden]) [data-el=chat-model]'); return { text: k.textContent, title: k.title, on: k.classList.contains('thrifty') }; });
    const openSwitch = async () => { await p.click('.pane:not([hidden]) [data-el=chat-model]'); await h.wait(150); };
    const defaultChip = () => p.evaluate(() => { const s = document.querySelector('[data-el=header-menu] .model-effort select'); return s ? s.value : null; });

    await h.openChat('Ada');
    await h.wait(200);
    await openSwitch();
    check('the chip next to "Plan", off', await p.isVisible('[data-el=header-menu] .model-thrifty') && !(await p.locator('[data-el=header-menu] .model-thrifty.on').count())
        && await p.isVisible('[data-el=header-menu] .model-plan'));
    await p.click('[data-el=header-menu] .model-thrifty');
    await h.wait(150);
    check('a tap sends thrifty_mode', h.sent.some((f) => f.type === 'thrifty_mode' && f.chatId === 'ada' && f.on === true));
    let c = await chip();
    check('the model chip says so', c.text === 'Opus · Thrifty' && c.on && c.title.includes('thinking effort low (Thrifty)'), c);
    await openSwitch();
    check('the effort row marks low, the level thrifty mode runs at', (await defaultChip()) === 'low', await defaultChip());
    check('the chip is on', (await p.locator('[data-el=header-menu] .model-thrifty.on').count()) === 1);
    await p.selectOption('[data-el=header-menu] .model-effort select', 'high');
    await h.wait(150);
    c = await chip();
    check('a chosen level wins over it', c.text === 'Opus · high · Thrifty' && c.title.includes('thinking effort high') && !c.title.includes('(Thrifty)'), c);

    // Codex too: there is no plan mode, the thrifty chip is there
    await p.evaluate(() => openChat('cody'));
    await h.wait(200);
    await openSwitch();
    check('Codex: thrifty chip, no plan chip', await p.isVisible('[data-el=header-menu] .model-thrifty') && !(await p.isVisible('[data-el=header-menu] .model-plan')));
    await p.click('[data-el=header-menu] .model-thrifty');
    await h.wait(150);
    await openSwitch();
    check('Codex: low marked too', (await defaultChip()) === 'low', await defaultChip());
    await p.click('[data-el=header-menu] .model-thrifty');
    await h.wait(150);
    check('off again sends off', h.sent.some((f) => f.type === 'thrifty_mode' && f.chatId === 'cody' && f.on === false) && (await chip()).text === 'GPT-6');
    check('no errors', h.errors.length === 0, h.errors);
}
