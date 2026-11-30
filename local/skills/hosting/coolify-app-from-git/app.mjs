#!/usr/bin/env node
// An application from a public git repository on a Coolify, through OpenFolk's hosting gate: project "openfolk" (once),
// the application with domain and health path, a deployment, waited for.
//   node app.mjs --repo https://github.com/x/y --name y --domain y.example.com [--branch main] [--port 3000] [--health /] [--target VAR] [--no-wait]
import { parseArgs } from 'node:util';

const { values: a } = parseArgs({ options: {
    repo: { type: 'string' }, name: { type: 'string' }, domain: { type: 'string' }, branch: { type: 'string', default: 'main' },
    port: { type: 'string', default: '3000' }, health: { type: 'string', default: '/' }, target: { type: 'string' }, 'no-wait': { type: 'boolean', default: false },
} });
if (!a.repo || !a.name || !a.domain) { console.error('usage: app.mjs --repo <git url> --name <name> --domain <host>'); process.exit(2); }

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
    if (!hits.length) throw new Error(`No hosting target of ${provider} for you: set a Coolify up first (hetzner-server-coolify) or ask the user to add one under Settings > Hosting.`);
    if (hits.length > 1 && !wanted) throw new Error(`Several ${provider} targets: name one with --target ${hits.map((h) => h.variable).join(' | ')}`);
    return hits[0];
}

async function call(base, path, init = {}) {
    const r = await fetch(base + path, { ...init, headers: { 'content-type': 'application/json', accept: 'application/json' }, ...(init.body ? { body: JSON.stringify(init.body) } : {}) });
    const text = await r.text();
    let j;
    try { j = JSON.parse(text); } catch { j = { raw: text }; }
    if (!r.ok) throw new Error(`${init.method ?? 'GET'} ${path}: HTTP ${r.status} ${j.message ?? j.error?.message ?? text.slice(0, 300)}`);
    return j;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const { base } = await gate('coolify', a.target);
const servers = await call(base, '/servers');
const server = (Array.isArray(servers) ? servers : servers.data ?? [])[0];
if (!server) throw new Error('The Coolify has no server yet (validate it in the dashboard first).');
let projects = await call(base, '/projects');
projects = Array.isArray(projects) ? projects : projects.data ?? [];
let project = projects.find((p) => p.name === 'openfolk');
if (!project) project = await call(base, '/projects', { method: 'POST', body: { name: 'openfolk', description: 'Apps put online by OpenFolk' } });
console.error(`project openfolk: ${project.uuid}`);

const domain = `https://${a.domain.replace(/^https?:\/\//, '').replace(/\/$/, '')}`;
let apps = await call(base, '/applications');
apps = Array.isArray(apps) ? apps : apps.data ?? [];
let app = apps.find((x) => x.name === a.name && (x.fqdn ?? '').includes(a.domain));
if (!app) {
    app = await call(base, '/applications/public', { method: 'POST', body: {
        project_uuid: project.uuid, server_uuid: server.uuid, environment_name: 'production', git_repository: a.repo, git_branch: a.branch,
        build_pack: 'nixpacks', ports_exposes: a.port, name: a.name, domains: domain, instant_deploy: false,
    } });
    console.error(`application ${a.name}: ${app.uuid}`);
} else {
    console.error(`application ${a.name}: ${app.uuid} exists already`);
}
await call(base, `/applications/${app.uuid}`, { method: 'PATCH', body: { health_check_enabled: true, health_check_path: a.health.startsWith('/') ? a.health : `/${a.health}` } });

const started = await call(base, `/deploy?uuid=${encodeURIComponent(app.uuid)}&force=false`);
const deployment = (started.deployments ?? [])[0];
console.error(`deployment: ${deployment?.deployment_uuid ?? '?'}`);
let status = deployment ? 'queued' : 'unknown';
if (deployment && !a['no-wait']) {
    for (let i = 0; i < 120; i++) {
        const d = await call(base, `/deployments/${deployment.deployment_uuid}`);
        status = d.status ?? status;
        if (status === 'finished') break;
        if (status === 'failed' || status === 'cancelled') throw new Error(`deployment ${status}; read its log in the Coolify dashboard`);
        await sleep(5000);
    }
}
console.log(JSON.stringify({ uuid: app.uuid, url: domain, deployment: deployment?.deployment_uuid ?? null, status }));
