// Hosting targets in the settings: a new one with its button (the token only in the save frame, an API address only
// where the provider needs one), then saved by itself; "check connection", the orders through OpenFolk, delete.
import { bot, onDialog } from './harness.mjs';

export default async function ({ start, check }) {
    let targets = [];
    const push = { fn: null };
    const h = await start({
        bots: [bot('deploy', 'Dora'), bot('hub', 'Hugo')],
        onSend: async (f, send) => {
            push.fn = send;
            if (f.type === 'hosting_save') {
                const old = targets.find((x) => x.id === f.target.id);
                const t = { ...f.target, id: old ? old.id : 'h1', kind: 'server', vaultEntryId: f.token ? 'v1' : old && old.vaultEntryId, updatedAt: new Date().toISOString(), limits: { paidOrders: 'ask', deleteNeedsApproval: true, ...f.target.limits } };
                targets = [...targets.filter((x) => x.id !== t.id), t];
                await send({ type: 'hosting', targets, orders: [], costs: { h1: { eur: 0, unknown: 0, count: 0 } }, ...(old ? {} : { created: t.id }) });
            }
            if (f.type === 'hosting_check') {
                targets = targets.map((x) => ({ ...x, check: { at: '2026-11-27T12:00:00Z', ok: true, detail: '3 locations' } }));
                await send({ type: 'hosting', targets, costs: { h1: { eur: 4.51, unknown: 0, count: 1 } },
                    orders: [{ id: 'o1', targetId: 'h1', resource: 'server', resourceId: '101', type: 'cx22', location: 'nbg1', monthlyEur: 4.51, at: '2026-11-27T12:00:00Z', botId: 'deploy', updatedAt: '' }] });
            }
            if (f.type === 'hosting_delete') { targets = []; await send({ type: 'hosting', targets, orders: [], costs: {} }); }
            if (f.type === 'hosting_agent') {
                // the backend marks the bot and sends the bots again
                const id = f.create ? 'agent' : f.botId;
                const list = [bot('deploy', 'Dora'), bot('hub', 'Hugo'), ...(f.create ? [bot('agent', 'Cloud-Agent', { area: 'Hosting' })] : [])].map((b) => ({ ...b, cloudAgent: b.id === id || undefined }));
                await send({ type: 'bots', machine: 'desk', bots: list, groups: [], categories: [], states: {}, activity: {}, activeChats: {}, approvals: [] });
            }
        },
    });
    const p = h.page;
    onDialog(p, (d) => d.accept());
    await p.click('[data-tab=settings]');
    await h.wait(200);
    check('the block with "no target yet"', await p.isVisible('#settings-hosting') && (await p.textContent('#settings-hosting-list')).includes('No target'));
    await p.click('#settings-hosting-add');
    await h.wait(150);
    check('new: Hetzner first, named after it, no API address asked', (await p.inputValue('#hosting-provider')) === 'hetzner' && (await p.inputValue('#hosting-label')) === 'Hetzner Cloud' && await p.isHidden('#hosting-api-row'));
    await p.selectOption('#hosting-provider', 'coolify');
    check('Coolify asks for its address', await p.isVisible('#hosting-api-row') && (await p.inputValue('#hosting-label')) === 'Coolify');
    await p.selectOption('#hosting-provider', 'hetzner');
    await p.fill('#hosting-token', 'hz-token-abcdef');
    await p.selectOption('#hosting-bots', 'some');
    await p.check('#hosting-bot-list input[value=deploy]');
    await p.fill('#hosting-budget', '20');
    await p.click('#hosting-save');
    await h.wait(200);
    const saved = h.sent.find((f) => f.type === 'hosting_save');
    check('created: provider, bots, budget, ask by default, the token only in this frame', saved && saved.target.provider === 'hetzner' && JSON.stringify(saved.target.bots) === '["deploy"]' && saved.target.limits.monthlyBudgetEur === 20
        && saved.target.limits.paidOrders === 'ask' && saved.target.limits.deleteNeedsApproval === true && saved.token === 'hz-token-abcdef' && !saved.target.apiUrl, saved);
    check('the form stays, now for the target: token "stored", check and delete there, no create', (await p.getAttribute('#hosting-token', 'placeholder')).startsWith('Stored') && await p.isVisible('#hosting-check') && await p.isHidden('#hosting-save') && (await p.inputValue('#hosting-token')) === '');
    await p.selectOption('#hosting-paid', 'allow');
    await h.wait(1200);
    const auto = h.sent.findLast((f) => f.type === 'hosting_save');
    check('a change saves by itself, without the token', auto.target.id === 'h1' && auto.target.limits.paidOrders === 'allow' && !('token' in auto), auto);
    await p.click('#hosting-check');
    await h.wait(200);
    check('check: the result and the orders through OpenFolk', (await p.textContent('#hosting-check-line')).includes('3 locations') && (await p.textContent('#hosting-orders')).includes('4.51 €/month') && (await p.textContent('#hosting-orders')).includes('cx22'));
    await p.click('#hosting-remove');
    await h.wait(200);
    check('delete after asking: gone', h.sent.some((f) => f.type === 'hosting_delete' && f.id === 'h1') && (await p.textContent('#settings-hosting-list')).includes('No target'));

    // the cloud agent: none, then Dora by choice, then a new bot
    check('no cloud agent yet: the choice says so, no actions', (await p.inputValue('#hosting-agent')) === '' && await p.isHidden('#hosting-agent-actions') && (await p.textContent('#hosting-agent-hint')).includes('Choose one of your bots'));
    await p.selectOption('#hosting-agent', 'deploy');
    await h.wait(200);
    const chosen = h.sent.find((f) => f.type === 'hosting_agent');
    check('a bot chosen: hosting_agent to its machine, the bots come back marked', chosen && chosen.botId === 'deploy' && (await p.inputValue('#hosting-agent')) === 'deploy' && (await p.textContent('#hosting-agent-hint')).includes('Dora on DESK') && await p.isVisible('#hosting-agent-skills'));
    await p.click('#hosting-agent-skills');
    await h.wait(100);
    check('"give the skills again": the same frame once more', h.sent.filter((f) => f.type === 'hosting_agent' && f.botId === 'deploy').length === 2);
    await p.selectOption('#hosting-agent', '__new');
    await h.wait(200);
    check('"new bot": created and chosen', h.sent.some((f) => f.type === 'hosting_agent' && f.create === true) && (await p.inputValue('#hosting-agent')) === 'agent' && (await p.textContent('#hosting-agent-hint')).includes('Cloud-Agent on DESK'));
    await p.click('#hosting-agent-chat');
    await h.wait(300);
    check('"open chat": the chat of the cloud agent', await p.evaluate(() => window.panes.some((x) => x.chatId === 'agent')));
}
