// Second opinion: "Second opinion" in the ⋯ menu of a bot's answer, a page with the models (the other engines first,
// the chat's own model left out); the pick sends the job to the bot's machine and closes the page. Not on the user's
// own messages, not in a team chat.
import { bot } from './harness.mjs';

const MODELS = [
    { value: 'default', resolvedModel: 'claude-opus-5-5', displayName: 'Default (recommended)' },
    { value: 'opus', resolvedModel: 'claude-opus-5-5', displayName: 'Opus 5.5' },
    { value: 'sonnet', resolvedModel: 'claude-sonnet-5-5', displayName: 'Sonnet 5.5' },
    { value: 'codex', resolvedModel: 'codex:gpt-6.2-sol', displayName: 'Codex' },
    { value: 'codex:gpt-6.2-astra', resolvedModel: 'codex:gpt-6.2-astra', displayName: 'GPT-6.2-Astra (Codex)' },
    { value: 'codex:gpt-6.2-sol', resolvedModel: 'codex:gpt-6.2-sol', displayName: 'GPT-6.2-Sol (Codex)' },
];

const history = {
    dev: [
        { id: 'u1', role: 'user', from: 'me', text: 'Add a cache', ts: '2026-11-29T10:00:00Z', readAt: '2026-11-29T10:00:30Z' },
        { id: 'a1', role: 'assistant', botId: 'dev', text: 'Done: the loader keeps results for 5 minutes.', ts: '2026-11-29T10:01:00Z' },
    ],
    'g:team': [{ id: 'g1', role: 'assistant', botId: 'dev', text: 'In the team', ts: '2026-11-29T09:00:00Z' }],
};

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('dev', 'Dev Dana', { model: 'opus' }), bot('ops', 'Ops Otto')],
        groups: [{ id: 'team', name: 'Team', avatar: '', members: ['dev', 'ops'] }],
        history,
    });
    const p = h.page;
    await h.push({ type: 'models', machine: 'desk', models: MODELS });
    await h.openChat('Dev');
    const menu = () => p.locator('#message-menu button').allTextContents();
    const close = () => p.evaluate(() => { document.getElementById('message-menu').hidden = true; });

    await p.click('.bubble[data-eid="a1"] .more');
    check('"Second opinion" in the ⋯ menu of a bot\'s answer', (await menu()).some((x) => x.includes('Second opinion')), await menu());
    await p.locator('#message-menu button', { hasText: 'Second opinion' }).click();
    await h.wait(100);
    check('a page opens', await p.isVisible('#second-opinion'));
    const titles = await p.locator('#second-opinion-list .model-group-title').allTextContents();
    check('the other engine first', titles.join('|') === 'Codex|Claude', titles);
    const picks = await p.locator('#second-opinion-list button').allTextContents();
    check('the chat\'s own model is left out', picks.length > 0 && !picks.some((x) => /^Opus\b/.test(x)) && picks.some((x) => x.startsWith('Sonnet')) && picks.some((x) => x.startsWith('Astra')), picks);
    await p.locator('#second-opinion-list button', { hasText: /^Astra/ }).click();
    await h.wait(100);
    const sent = h.sent.findLast((x) => x.type === 'second_opinion');
    check('the pick sends the job with the answer and the model', sent && sent.chatId === 'dev' && sent.entryId === 'a1' && sent.model === 'codex:gpt-6.2-astra', sent);
    check('… and closes the page', await p.isHidden('#second-opinion'));

    await p.click('.bubble[data-eid="u1"] .more');
    check('not on the user\'s own message', !(await menu()).some((x) => x.includes('Second opinion')), await menu());
    await close();

    const g = await start({ bots: [bot('dev', 'Dev Dana'), bot('ops', 'Ops Otto')], groups: [{ id: 'team', name: 'Team', avatar: '', members: ['dev', 'ops'] }], history: { 'g:team': history['g:team'] } });
    await g.openChat('Team');
    await g.page.click('.bubble[data-eid="g1"] .more');
    const inTeam = await g.page.locator('#message-menu button').allTextContents();
    check('not in a team chat', inTeam.length > 0 && !inTeam.some((x) => x.includes('Second opinion')), inTeam);
}
