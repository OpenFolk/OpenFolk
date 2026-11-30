#!/usr/bin/env node
// Polls an address until it answers with the expected status.
//   node check.mjs <url> [--expect 200] [--timeout 600] [--every 10]
import { parseArgs } from 'node:util';

const { values: a, positionals } = parseArgs({ allowPositionals: true, options: { expect: { type: 'string', default: '200' }, timeout: { type: 'string', default: '600' }, every: { type: 'string', default: '10' } } });
const url = positionals[0];
if (!url) { console.error('usage: check.mjs <url> [--expect 200] [--timeout 600]'); process.exit(2); }
const expect = Number(a.expect);
const until = Date.now() + Number(a.timeout) * 1000;
let tries = 0;
let last = '';
for (;;) {
    tries++;
    const t0 = Date.now();
    try {
        const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15_000) });
        last = `HTTP ${r.status}`;
        if (r.status === expect) {
            console.log(JSON.stringify({ ok: true, status: r.status, ms: Date.now() - t0, tries, url }));
            process.exit(0);
        }
    } catch (e) {
        last = e.cause?.code ?? e.name ?? String(e);
    }
    if (Date.now() >= until) break;
    console.error(`${last}, waiting …`);
    await new Promise((r) => setTimeout(r, Number(a.every) * 1000));
}
console.log(JSON.stringify({ ok: false, last, tries, url }));
process.exit(1);
