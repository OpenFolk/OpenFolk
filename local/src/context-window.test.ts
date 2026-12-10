// Tests for the context window next to the context size:  node local/src/context-window.test.ts
// Claude's window from the result's modelUsage, context.json with and without the window, and what the browsers get.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ModelUsage } from '@anthropic-ai/claude-agent-sdk';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-context-data-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-context-claude-'));
process.env.MACHINE_NAME = 'workstation';
process.env.ALLOWED_ROOTS = os.tmpdir();
const { readJson, writeJson } = await import('./store.ts');
const { contextWindow } = await import('./session.ts');
const { BotManager, contextFrames } = await import('./agent.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

// ---- Claude: the main loop's model, not a subagent's
const usage = (input: number, cacheRead: number, contextWindow: number): ModelUsage => ({
    inputTokens: input, outputTokens: 10, cacheReadInputTokens: cacheRead, cacheCreationInputTokens: 0, webSearchRequests: 0, costUSD: 0, contextWindow, maxOutputTokens: 32000,
});
check('window of the model with the most input', contextWindow({ 'claude-haiku-4-5': usage(9000, 0, 200000), 'claude-opus-5-5[1m]': usage(200, 480000, 1000000) }) === 1000000);
check('no window without modelUsage', contextWindow(undefined) === 0 && contextWindow({}) === 0);
check('a model without a window does not count', contextWindow({ a: usage(5000, 0, 0), b: usage(10, 0, 200000) }) === 200000);

// ---- The manager keeps the window and sends it along
const frames: { type: string; [k: string]: unknown }[] = [];
type Inner = { context: (s: { key: string }, tokens: number, max?: number) => void };
const m = new BotManager((f) => { frames.push(f as { type: string }); }) as unknown as Inner;
writeJson('context.json', { old: 41000 });
check('an entry from before the window still reads', contextFrames().context.old === 41000 && !('old' in contextFrames().contextMax), contextFrames());

m.context({ key: 'notes' }, 588000, 1000000);
check('stored with the window', JSON.stringify(readJson<Record<string, unknown>>('context.json', {}).notes) === '{"tokens":588000,"max":1000000}', readJson('context.json', {}));
check('the frame carries the window', JSON.stringify(frames.at(-1)) === '{"type":"context","botId":"notes","tokens":588000,"max":1000000}', frames.at(-1));
check('the bots frame: numbers as before, the windows apart', contextFrames().context.notes === 588000 && contextFrames().contextMax.notes === 1000000, contextFrames());

m.context({ key: 'notes' }, 600000);
check('without a window the known one stays', frames.at(-1)?.max === 1000000 && contextFrames().contextMax.notes === 1000000, frames.at(-1));

m.context({ key: 'notes' }, 0);
check('a new session clears both', !('notes' in readJson<Record<string, unknown>>('context.json', {})) && frames.at(-1)?.tokens === 0 && !('max' in frames.at(-1)!), frames.at(-1));

m.context({ key: 'notes' }, 5000);
check('after that no window until the engine reports one', readJson<Record<string, unknown>>('context.json', {}).notes === 5000 && !('max' in frames.at(-1)!), frames.at(-1));

console.log(failures ? `${failures} FAILED` : 'all ok');
process.exit(failures ? 1 : 0);
