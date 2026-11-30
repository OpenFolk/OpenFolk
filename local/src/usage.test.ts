// Tests for the backend's own usage count:  node local/src/usage.test.ts
// Tokens and cost as the engine reports them, summed per month and bot, unknown stays unknown, old months go; the
// turn's usage reaches the card and the month; the screenshot hint names the way of the machine.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-usage-'));
const { addUsage, recordUsage, usageOf, monthOf } = await import('./usage.ts');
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

const fb = fallbackText({ title: 'Done', links: [], checks: [], costUsd: 0.42, subscription: true, usage: { inputTokens: 12_300, outputTokens: 1200 }, text: '' });
check('fallback: cost at API prices on the subscription, tokens', fb.includes('US$ 0.42 (at API prices, subscription)') && fb.includes('12.3k in / 1.2k out tokens'), fb);
check('fallback without cost or tokens: no figures', !fallbackText({ title: 'Done', links: [], checks: [], text: '' }).includes('US$'));

check('screenshot: Edge on Windows', screenshotHint('win32', {}).includes('msedge'));
check('screenshot: none in a container without a browser', screenshotHint('linux', {}).includes('no browser'));
check('screenshot: a browser image says so', screenshotHint('linux', { OPENFOLK_BROWSER: '1' }).includes('chromium --headless'));
check('frame usage_summary passes, a bad month not', checkClientFrame({ type: 'usage_summary', month: '2026-11' }).ok && !checkClientFrame({ type: 'usage_summary', month: 'x' }).ok);

console.log(failures ? `\n${failures} FAILED` : '\nall ok');
process.exit(failures ? 1 : 0);
