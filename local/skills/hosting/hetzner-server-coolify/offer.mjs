#!/usr/bin/env node
// Server types of Hetzner Cloud with their price per month in one location, and a recommendation for Coolify.
//   node offer.mjs [--location nbg1] [--target OPENFOLK_HOSTING_X_URL]
// Through OpenFolk's hosting gate: no token here, the gate puts it in.
import { parseArgs } from 'node:util';

const { values: a } = parseArgs({ options: { location: { type: 'string', default: 'nbg1' }, target: { type: 'string' } } });

/** The gate's address of a target of this provider: the one named, else the only one there is. */
async function gate(provider, wanted) {
    const vars = Object.entries(process.env).filter(([k, v]) => /^OPENFOLK_HOSTING_.+_URL$/.test(k) && v);
    const hits = [];
    for (const [k, base] of vars) {
        if (wanted && k !== wanted) continue;
        const r = await fetch(`${base}/_openfolk/target`).catch(() => null);
        if (!r || !r.ok) continue;
        const meta = await r.json();
        if (meta.provider === provider) hits.push({ variable: k, base, meta });
    }
    if (!hits.length) throw new Error(`No hosting target of ${provider} for you: the user adds one under Settings > Hosting (ask_user), or the target does not allow you.`);
    if (hits.length > 1 && !wanted) throw new Error(`Several ${provider} targets: name one with --target ${hits.map((h) => h.variable).join(' | ')}`);
    return hits[0];
}

async function call(base, path, init = {}) {
    const r = await fetch(base + path, { ...init, headers: { 'content-type': 'application/json', ...(init.headers ?? {}) } });
    const text = await r.text();
    let j;
    try { j = JSON.parse(text); } catch { j = { raw: text }; }
    if (!r.ok) throw new Error(`${init.method ?? 'GET'} ${path}: HTTP ${r.status} ${j.error?.message ?? text.slice(0, 200)}`);
    return j;
}

const { base, meta, variable } = await gate('hetzner', a.target);
const [types, locations] = await Promise.all([call(base, '/server_types?per_page=50'), call(base, '/locations')]);
const loc = (locations.locations ?? []).find((l) => l.name === a.location);
if (!loc) throw new Error(`Unknown location ${a.location}; there are: ${(locations.locations ?? []).map((l) => `${l.name} (${l.city})`).join(', ')}`);
const rows = (types.server_types ?? [])
    .filter((t) => !t.deprecated && !t.deprecation)
    .map((t) => {
        const p = (t.prices ?? []).find((x) => x.location === a.location);
        return p ? { name: t.name, arch: t.architecture, cores: t.cores, memory: t.memory, disk: t.disk, monthly: Number(p.price_monthly?.gross) } : null;
    })
    .filter(Boolean)
    .sort((x, y) => x.monthly - y.monthly);
if (!rows.length) throw new Error(`No server types offered in ${a.location}`);
const recommended = rows.find((r) => r.memory >= 4 && r.arch === 'x86') ?? rows.find((r) => r.memory >= 4) ?? rows[0];
console.log(`Hetzner target ${meta.label} (${variable}), location ${loc.name} (${loc.city}); prices gross per month${meta.limits?.monthlyBudgetEur ? `, budget ${meta.limits.monthlyBudgetEur} €` : ''}:`);
console.log('| type | arch | cores | RAM GB | disk GB | €/month |');
console.log('|---|---|---|---|---|---|');
for (const r of rows.slice(0, 12)) console.log(`| ${r.name}${r === recommended ? ' *' : ''} | ${r.arch} | ${r.cores} | ${r.memory} | ${r.disk} | ${r.monthly.toFixed(2)} |`);
console.log(`\n* recommended for Coolify plus one app: ${recommended.name}, ${recommended.monthly.toFixed(2)} €/month in ${loc.name}.`);
console.log(JSON.stringify({ recommended: recommended.name, location: loc.name, monthlyEur: recommended.monthly }));
