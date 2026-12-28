// The group editor like a new group in WhatsApp (wish of the user, 2026-12-15): "New group chat", group name, the
// participants by section with a box per section (a dash while only some are ticked), the order of ticking kept (the
// first answers without @), and "Create with AI" asking for a symbolic picture from the name and the participants.
import { bot } from './harness.mjs';

// 1×1 pixel, enough for the editor to shrink and show
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('anna', 'Anna', { category: 'web', role: 'Web design' }), bot('bert', 'Bert', { category: 'web' }), bot('carl', 'Carl')],
        categories: [{ id: 'web', name: 'Website', createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z' }],
        async onSend(f, push) {
            if (f.type === 'bot_suggest' && f.request.group) await push({ type: 'bot_suggestion', what: 'avatar', group: true, result: { what: 'avatar', image: PNG } });
        },
    });
    const p = h.page;
    const sent = (type) => h.sent.filter((f) => f.type === type);
    const section = '#group-members input.member-all';
    const ticked = () => p.evaluate(() => [...document.querySelectorAll('#group-members input.member-one:checked')].map((c) => /** @type {HTMLInputElement} */ (c).value).join(','));

    await p.evaluate(() => openGroupEditor(null));
    await h.wait(150);
    check('titled "New group chat", the field "Group chat name"', (await p.textContent('#group-title')) === 'New group chat' && (await p.textContent('#group-form label:has(#group-name) span')) === 'Group chat name');
    const heads = await p.evaluate(() => [...document.querySelectorAll('#group-members .member-head')].map((x) => x.textContent).join('|'));
    check('participants under their sections, the rest under "No section"', heads === 'Website|No section', heads);
    check('a row shows avatar, name and field of work', await p.isVisible('#group-members .member-row:has(input[value=anna]) .agent-avatar') && (await p.textContent('#group-members .member-row:has(input[value=anna]) .agent-role')) === 'Web design');

    await p.check('#group-members input[value=carl]');
    await p.check(`${section} >> nth=0`);
    check('the section\'s box ticks all its bots, after the one ticked first', (await ticked()) === 'anna,bert,carl');
    await p.uncheck('#group-members input[value=bert]');
    check('only some of a section: a dash', await p.evaluate((s) => { const c = /** @type {HTMLInputElement} */ (document.querySelector(s)); return c.indeterminate && !c.checked; }, section));
    check('the first ticked answers without @', await p.isVisible('#group-members .member-row:has(input[value=carl]) .member-first') && await p.isHidden('#group-members .member-row:has(input[value=anna]) .member-first'));

    await p.fill('#group-name', 'Website team');
    await p.evaluate(() => { window.state.settings = { ...window.state.settings, apiKeys: { gemini: 'set' } }; });
    await p.click('#group-avatar-ai');
    await h.wait(300);
    const ask = sent('bot_suggest').at(-1);
    check('"Create with AI" asks for the group\'s picture with name and participants', ask?.request.what === 'avatar' && ask.request.name === 'Website team'
        && JSON.stringify(ask.request.group?.members) === JSON.stringify([{ name: 'Carl', role: 'Test' }, { name: 'Anna', role: 'Web design' }]), ask);
    check('the picture lands in the group\'s editor', await p.evaluate(() => window.state.groupAvatarData.startsWith('data:image')) && !(await p.isDisabled('#group-avatar-ai')));

    await p.click('#group-form button[type=submit]');
    await h.wait(150);
    const saved = sent('group_save').at(-1)?.group;
    check('created with the participants in the order of ticking and the picture', saved?.members.join(',') === 'carl,anna' && saved.name === 'Website team' && saved.avatar.startsWith('data:image'), saved);
}
