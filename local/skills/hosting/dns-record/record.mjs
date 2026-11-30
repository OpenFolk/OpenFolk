#!/usr/bin/env node
// An A/AAAA/CNAME record through OpenFolk's hosting gate (Hetzner DNS or Cloudflare), or the sslip.io fallback.
//   node record.mjs --name app.example.com --ip 203.0.113.9 [--type A|AAAA|CNAME] [--value <for CNAME>] [--target VAR]
import { parseArgs } from 'node:util';

const { values: a } = parseArgs({ options: { name: { type: 'string' }, ip: { type: 'string' }, type: { type: 'string', default: 'A' }, value: { type: 'string' }, target: { type: 'string' } } });
if (!a.name || (!a.ip && !a.value)) { console.error('usage: record.mjs --name <host> --ip <ip> [--type A]'); process.exit(2); }
const value = a.value ?? a.ip;
const fallback = () => {
    const label = a.name.split('.')[0].replace(/[^a-z0-9-]/gi, '-').toLowerCase() || 'app';
    console.log(JSON.stringify({ fallback: true, host: `${label}.${(a.ip ?? '').replace(/\./g, '-')}.sslip.io`, why: 'no DNS target holds a zone for this name' }));
};

async function targets(wanted) {
    const vars = Object.entries(process.env).filter(([k, v]) => /^OPENFOLK_HOSTING_.+_URL$/.test(k) && v);
    const out = [];
    for (const [k, base] of vars) {
        if (wanted && k !== wanted) continue;
        const r = await fetch(`${base}/_openfolk/target`).catch(() => null);
        if (!r || !r.ok) continue;
        const meta = await r.json();
        if (meta.kind === 'dns') out.push({ variable: k, base, meta });
    }
    return out;
}
async function call(base, path, init = {}) {
    const r = await fetch(base + path, { ...init, headers: { 'content-type': 'application/json' }, ...(init.body ? { body: JSON.stringify(init.body) } : {}) });
    const text = await r.text();
    let j;
    try { j = JSON.parse(text); } catch { j = { raw: text }; }
    if (!r.ok) throw new Error(`${init.method ?? 'GET'} ${path}: HTTP ${r.status} ${j.message ?? j.error?.message ?? j.errors?.[0]?.message ?? text.slice(0, 300)}`);
    return j;
}
const host = a.name.toLowerCase().replace(/\.$/, '');
const dns = await targets(a.target);
if (!dns.length) { fallback(); process.exit(0); }

for (const t of dns) {
    if (t.meta.provider === 'hetzner-dns') {
        const zones = (await call(t.base, '/zones')).zones ?? [];
        const zone = zones.filter((z) => host === z.name || host.endsWith(`.${z.name}`)).sort((x, y) => y.name.length - x.name.length)[0];
        if (!zone) continue;
        const name = host === zone.name ? '@' : host.slice(0, -(zone.name.length + 1));
        const records = (await call(t.base, `/records?zone_id=${zone.id}`)).records ?? [];
        const existing = records.find((r) => r.name === name && r.type === a.type);
        const body = { zone_id: zone.id, name, type: a.type, value, ttl: 300 };
        const r = existing ? await call(t.base, `/records/${existing.id}`, { method: 'PUT', body }) : await call(t.base, '/records', { method: 'POST', body });
        console.log(JSON.stringify({ host, zone: zone.name, type: a.type, value, provider: 'hetzner-dns', record: r.record?.id ?? existing?.id ?? null, changed: Boolean(existing) }));
        process.exit(0);
    }
    if (t.meta.provider === 'cloudflare') {
        const parts = host.split('.');
        let zone = null;
        for (let i = 0; i < parts.length - 1 && !zone; i++) {
            const name = parts.slice(i).join('.');
            zone = ((await call(t.base, `/zones?name=${encodeURIComponent(name)}`)).result ?? [])[0] ?? null;
        }
        if (!zone) continue;
        const existing = ((await call(t.base, `/zones/${zone.id}/dns_records?type=${a.type}&name=${encodeURIComponent(host)}`)).result ?? [])[0];
        const body = { type: a.type, name: host, content: value, ttl: 300, proxied: false };
        const r = existing ? await call(t.base, `/zones/${zone.id}/dns_records/${existing.id}`, { method: 'PUT', body }) : await call(t.base, `/zones/${zone.id}/dns_records`, { method: 'POST', body });
        console.log(JSON.stringify({ host, zone: zone.name, type: a.type, value, provider: 'cloudflare', record: r.result?.id ?? null, changed: Boolean(existing) }));
        process.exit(0);
    }
}
fallback();
