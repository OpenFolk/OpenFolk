// Tests for the backend's own usage count:  node local/src/usage.test.ts
// Tokens and cost as the engine reports them, summed per month and bot, unknown stays unknown, old months go; the
// turn's usage reaches the card and the month; the screenshot hint names the way of the machine.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-usage-'));
process.env.ROUTINES_FILE ??= 'off';
const { addUsage, recordUsage, usageOf, monthOf, usageSource, weightOf, serverCalls } = await import('./usage.ts');
const { USAGE_CHATS, USAGE_TOP } = await import('../../shared/protocol.ts');
const { fallbackText } = await import('./result-card.ts');
const { screenshotHint } = await import('./bot-tools.ts');
const { checkClientFrame } = await import('./frames.ts');
const { readJson } = await import('./store.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

check('adding: unknown stays missing, not zero', JSON.stringify(addUsage({ inputTokens: 10 }, { outputTokens: 5 })) === '{"inputTokens":10,"outputTokens":5}');
const nov = new Date('2026-11-27T10:00:00Z');
recordUsage('hub', { inputTokens: 1000, outputTokens: 200, costUsd: 0.1 }, nov);
recordUsage('hub', { inputTokens: 500, outputTokens: 100 }, nov);
recordUsage('cloud', { outputTokens: 50 }, nov);
recordUsage('cloud', {}, nov);
const m = usageOf('2026-11');
check('summed per bot with the turns counted', JSON.stringify(m.bots.hub) === '{"inputTokens":1500,"outputTokens":300,"costUsd":0.1,"turns":2}', m.bots.hub);
check('a turn the engine said nothing about is not counted', m.bots.cloud.turns === 1);
for (let i = 0; i < 26; i++) recordUsage('hub', { outputTokens: 1 }, new Date(Date.UTC(2024, i, 15)));
check('at most 24 months kept, the oldest go', Object.keys(readJson<Record<string, unknown>>('usage.json', {})).length === 24 && !('2024-01' in readJson<Record<string, unknown>>('usage.json', {})));
check('the current month by default', monthOf(new Date('2026-12-01T00:00:00Z')) === '2026-12');

// Breakdowns (plan 2026-12-10-token-management.md, A1)
check('source: the user', usageSource({ from: 'me' }) === 'user');
check('source: a routine', usageSource({ from: 'routine:Check', routineId: 'r1' }) === 'routine');
check('source: a mission', usageSource({ from: 'mission:m1' }) === 'mission');
check('source: going on after the limit', usageSource({ from: 'me', resume: true }) === 'resume');
check('source: another bot (job or group forward)', usageSource({ from: 'ada' }) === 'job' && usageSource({ from: 'me', job: {} }) === 'job');
const oct = (d: number) => new Date(Date.UTC(2026, 9, d, 12));
recordUsage('ada', { inputTokens: 100, outputTokens: 10 }, oct(3), undefined, { source: 'user', chatId: 'ada', entryId: 'e1', model: 'opus', tools: 0 });
recordUsage('ada', { inputTokens: 900, outputTokens: 400, cacheWriteTokens: 5000 }, oct(3), undefined, { source: 'routine', chatId: 'ada', routineId: 'r1', entryId: 'e2', tools: 4 });
recordUsage('ada', { inputTokens: 50, outputTokens: 5 }, oct(9), undefined, { source: 'job', chatId: 'ada~c1', entryId: 'e3' });
recordUsage('ada', { outputTokens: 1 }, oct(9));
const ada = usageOf('2026-10').bots.ada;
check('the sums still count every turn', ada.turns === 4 && ada.inputTokens === 1050, ada);
check('by source', ada.by?.user?.turns === 1 && ada.by?.routine?.inputTokens === 900 && ada.by?.job?.turns === 1 && !ada.by?.mission, ada.by);
check('by day of the month', ada.days?.['03']?.turns === 2 && ada.days?.['09']?.turns === 1, ada.days);
check('by chat', ada.chats?.ada?.turns === 2 && ada.chats?.['ada~c1']?.outputTokens === 5, ada.chats);
check('by routine', ada.routines?.r1?.turns === 1 && Object.keys(ada.routines ?? {}).length === 1, ada.routines);
check('costliest turns, heaviest first, pointing at their entry', ada.top?.length === 3 && ada.top[0].entryId === 'e2' && ada.top[0].tools === 4 && ada.top[0].source === 'routine', ada.top);
check('a reported cost outweighs tokens', weightOf({ costUsd: 0.01 }) > weightOf({ inputTokens: 5000 }));
check('a cache write weighs twice the input (an hour\'s cache), a cache read a tenth', weightOf({ cacheWriteTokens: 1000 }) === 2000 && weightOf({ cacheReadTokens: 1000 }) === 100);
for (let i = 0; i < USAGE_CHATS + 5; i++) recordUsage('many', { inputTokens: i + 1 }, oct(1), undefined, { source: 'user', chatId: `c${i}` });
const many = usageOf('2026-10').bots.many;
check('at most USAGE_CHATS chats, the smallest under "*"', Object.keys(many.chats ?? {}).length === USAGE_CHATS + 1 && many.chats?.['*']?.turns === 5 && !many.chats?.c0 && !!many.chats?.[`c${USAGE_CHATS + 4}`], Object.keys(many.chats ?? {}).length);
check('at most USAGE_TOP turns kept', many.top?.length === USAGE_TOP && many.top[0].chatId === `c${USAGE_CHATS + 4}`);

// Tool calls per MCP server (B2): whether the browser tools are used at all
check('server calls from the tools names', JSON.stringify(serverCalls(['Read', 'mcp__playwright__browser_click', 'mcp__playwright__browser_snapshot', 'mcp__chrome-devtools__take_screenshot', 'mcp__claude_ai_Gmail__search', 'mcp__openfolk__send_file'])) === '{"playwright":2,"chrome-devtools":1,"claude_ai_Gmail":1,"openfolk":1}');
recordUsage('web', { inputTokens: 10 }, oct(2), undefined, { source: 'user', chatId: 'web', servers: { playwright: 2 } });
recordUsage('web', { inputTokens: 10 }, oct(2), undefined, { source: 'user', chatId: 'web', servers: { playwright: 1, openfolk: 1 } });
recordUsage('web', { inputTokens: 10 }, oct(2), undefined, { source: 'user', chatId: 'web' });
const web = usageOf('2026-10').bots.web;
check('server calls summed per month', JSON.stringify(web.servers) === '{"playwright":3,"openfolk":1}' && web.turns === 3, web.servers);
check('no servers field without calls', !('servers' in usageOf('2026-10').bots.ada));

const fb = fallbackText({ title: 'Done', links: [], checks: [], costUsd: 0.42, subscription: true, usage: { inputTokens: 12_300, outputTokens: 1200 }, text: '' });
check('fallback: cost at API prices on the subscription, tokens', fb.includes('US$ 0.42 (at API prices, subscription)') && fb.includes('12.3k in / 1.2k out tokens'), fb);
check('fallback without cost or tokens: no figures', !fallbackText({ title: 'Done', links: [], checks: [], text: '' }).includes('US$'));

check('screenshot: Edge on Windows', screenshotHint('win32', {}).includes('msedge'));
check('screenshot: none in a container without a browser', screenshotHint('linux', {}).includes('no browser'));
check('screenshot: a browser image says so', screenshotHint('linux', { OPENFOLK_BROWSER: '1' }).includes('chromium --headless'));
check('frame bot_browser_tools passes, an unknown choice not', checkClientFrame({ type: 'bot_browser_tools', botId: 'web', tools: 'none' }).ok && checkClientFrame({ type: 'bot_browser_tools', botId: 'web', tools: '' }).ok && !checkClientFrame({ type: 'bot_browser_tools', botId: 'web', tools: 'chrome' }).ok);
check('frame usage_summary passes, a bad month not', checkClientFrame({ type: 'usage_summary', month: '2026-11' }).ok && !checkClientFrame({ type: 'usage_summary', month: 'x' }).ok);

console.log(failures ? `\n${failures} FAILED` : '\nall ok');
process.exit(failures ? 1 : 0);
