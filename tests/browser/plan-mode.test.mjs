// Plan mode (wish of the user, 2026-12-09): at the top of the model switch of a chat on Claude; on, the composer's chip
// says "Opus · Plan" and the backend gets plan_mode for that chat only. A chat on Codex has no plan mode.
import { bot } from './harness.mjs';

const MODELS = [
    { value: 'opus', resolvedModel: 'claude-opus-5-5', displayName: 'Opus 5.5' },
    { value: 'sonnet', resolvedModel: 'claude-sonnet-5-5', displayName: 'Sonnet 5.5' },
];

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('anna', 'Anna', { model: 'opus', conversations: [{ id: 'aa11', title: 'Release', createdAt: '' }] }), bot('cody', 'Cody', { model: 'codex' })] });
    const p = h.page;
    await p.setViewportSize({ width: 1100, height: 800 });
    await h.push({ type: 'models', machine: 'desk', models: MODELS });
    const chip = () => p.textContent('.pane:not([hidden]) [data-el=chat-model]');
    const open = async () => { await p.click('.pane:not([hidden]) [data-el=chat-model]'); await h.wait(150); };
    await h.openChat('Anna');
    check('before: the chip names the model only', (await chip()) === 'Opus', await chip());
    await open();
    // since 2026-12-11 effort, plan and thrifty mode share the first line of the switch
    const first = await p.evaluate(() => { const r = document.querySelector('.pane:not([hidden]) [data-el=header-menu] .model-switch').firstElementChild; return r?.classList.contains('model-toggles') && r.querySelector('.model-plan')?.textContent; });
    check('plan mode is in the first line of the switch', first === 'Plan mode', first);
    await p.click('.pane:not([hidden]) [data-el=header-menu] .model-plan');
    await h.wait(150);
    const sent = h.sent.filter((f) => f.type === 'plan_mode');
    check('a tap: plan_mode for this chat, the switch closes', sent.length === 1 && sent[0].chatId === 'anna' && sent[0].on === true && await p.isHidden('.pane:not([hidden]) [data-el=header-menu]'), sent);
    check('on: the chip says "Opus · Plan"', (await chip()) === 'Opus · Plan', await chip());
    await open();
    check('the switch shows it on', await p.getAttribute('.pane:not([hidden]) [data-el=header-menu] .model-plan', 'aria-pressed') === 'true');
    await p.click('.pane:not([hidden]) [data-el=header-menu] .model-plan');
    await h.wait(150);
    check('a second tap ends it', h.sent.findLast((f) => f.type === 'plan_mode')?.on === false && (await chip()) === 'Opus');

    // the backend's bot list carries it: a conversation in plan mode, the main chat not
    await h.push({ type: 'bots', machine: 'desk', groups: [], categories: [], states: {}, activity: {}, activeChats: {}, approvals: [], bots: [bot('anna', 'Anna', { model: 'opus', conversations: [{ id: 'aa11', title: 'Release', createdAt: '', plan: true }] }), bot('cody', 'Cody', { model: 'codex' })] });
    await h.wait(150);
    check('a conversation in plan mode, the main chat not', (await chip()) === 'Opus' && await p.evaluate(async () => (await import('./js/e2e.js')).planOf('anna~aa11')));
    await h.openChat('Cody');
    await open();
    check('a chat on Codex: no plan mode', await p.locator('.pane:not([hidden]) [data-el=header-menu] .model-plan').count() === 0);
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
