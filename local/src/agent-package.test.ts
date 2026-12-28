// Tests for the manifest of an agent package:  node local/src/agent-package.test.ts
// What a valid manifest becomes (defaults), what is refused and with which field named, and the helpers for paths,
// placeholders and tags.
import { latestTag, manifestJsonSchema, parseManifest, placeholders, safeRelative, semver } from './agent-package.ts';

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const minimal = { schema: 1, id: 'flowdesk/support', name: 'Susanne', publisher: { name: 'Flowdesk GmbH' }, license: 'MIT' };
const parse = (o: unknown) => parseManifest(JSON.stringify(o));
const errorsOf = (o: unknown) => { const r = parse(o); return r.ok ? [] : r.errors; };

// ---- defaults
const r = parse(minimal);
check('a minimal manifest is valid', r.ok, r);
if (r.ok) {
    const m = r.manifest;
    check('defaults: approval risky, engine claude, empty lists', m.approval === 'risky' && m.engines.recommended === 'claude' && m.engines.supported.join() === 'claude'
        && m.knowledge.length === 0 && m.routines.length === 0 && m.secrets.length === 0 && Object.keys(m.mcp).length === 0, m);
}
check('a byte order mark is accepted', parseManifest('\uFEFF' + JSON.stringify(minimal)).ok);

const full = {
    ...minimal, area: 'Support', role: 'Answers tickets', tone: 'Friendly.', avatar: 'assets/avatar.png', homepage: 'https://example.org/susanne',
    author: { name: 'Flowdesk GmbH', url: 'https://flowdesk.de' },
    engines: { recommended: 'claude', supported: ['claude', 'codex'], model: 'sonnet' }, approval: 'write',
    knowledge: [{ name: 'eskalation', description: 'When to escalate', type: 'workstyle', file: 'knowledge/eskalation.md' }],
    routines: [{ name: 'Morgenrunde', cron: '0 8 * * 1-5', prompt: 'Check new tickets.' }],
    secrets: [{ name: 'ZAMMAD_TOKEN', title: 'Zammad', label: 'API-Token', url: 'https://zammad.com', required: true }],
    skills: ['ticket-triage'],
    mcp: { zammad: { command: 'npx', args: ['-y', 'zammad-mcp@1.4.0'], env: { ZAMMAD_TOKEN: '${ZAMMAD_TOKEN}' } }, docs: { type: 'http', url: 'https://mcp.example.org' } },
    permissions: { network: ['*.zammad.com'], shell: true },
    setup: 'Ask for the ticket system.', minOpenFolk: '0.9.0',
};
const f = parse(full);
check('a full manifest is valid', f.ok, f);
if (f.ok) check('secret defaults: secret true', f.manifest.secrets[0].secret === true);

// ---- refused, with the field named
check('unknown fields are refused, named', errorsOf({ ...minimal, hooks: { postinstall: 'x' } }).some((e) => e.includes('hooks')), errorsOf({ ...minimal, hooks: 1 }));
check('schema 2 is refused', errorsOf({ ...minimal, schema: 2 }).some((e) => e.startsWith('schema')));
check('approval never is refused', errorsOf({ ...minimal, approval: 'never' }).some((e) => e.startsWith('approval')));
check('id needs publisher/name', errorsOf({ ...minimal, id: 'support' }).some((e) => e.startsWith('id')));
check('publisher is required', errorsOf({ ...minimal, publisher: undefined }).some((e) => e.startsWith('publisher')));
check('a link must be https', errorsOf({ ...minimal, homepage: 'http://x.org' }).some((e) => e.startsWith('homepage')));
check('a knowledge file outside the package is refused', errorsOf({ ...full, knowledge: [{ ...full.knowledge[0], file: '../secret.md' }] }).some((e) => e.startsWith('knowledge.0.file')));
check('an absolute avatar path is refused', errorsOf({ ...minimal, avatar: 'C:/x.png' }).some((e) => e.startsWith('avatar')));
check('cron needs 5 fields', errorsOf({ ...full, routines: [{ name: 'x', cron: '0 8 * *', prompt: 'p' }] }).some((e) => e.startsWith('routines.0.cron')));
check('a secret name must be an env name', errorsOf({ ...full, secrets: [{ name: 'zammad token' }] }).some((e) => e.startsWith('secrets.0.name')));
check('a placeholder needs a declared secret', errorsOf({ ...full, secrets: [] }).some((e) => e.includes('${ZAMMAD_TOKEN}')));
check('a recommended engine must be supported', errorsOf({ ...minimal, engines: { recommended: 'codex', supported: ['claude'] } }).some((e) => e.startsWith('engines.recommended')));
check('an unknown engine is refused', errorsOf({ ...minimal, engines: { recommended: 'claude', supported: ['claude', 'gpt'] } }).some((e) => e.startsWith('engines.supported')));
check('two routines of one name are refused', errorsOf({ ...full, routines: [full.routines[0], full.routines[0]] }).some((e) => e.startsWith('routines:')));
check('a tone of 12,000 characters is fine', errorsOf({ ...minimal, tone: 'x'.repeat(12_000) }).length === 0, errorsOf({ ...minimal, tone: 'x'.repeat(12_000) }));
check('a too long tone is refused', errorsOf({ ...minimal, tone: 'x'.repeat(12_001) }).some((e) => e.startsWith('tone')));
const broken = parseManifest('{');
check('not JSON says so', !broken.ok && broken.errors[0].includes('not JSON'), broken);

// ---- helpers
check('safeRelative: plain paths', safeRelative('knowledge/a.md') && safeRelative('.claude/skills/x/SKILL.md'));
check('safeRelative: refuses ways out', !safeRelative('../a') && !safeRelative('a/../../b') && !safeRelative('/etc/x') && !safeRelative('a\\b') && !safeRelative('C:/x') && !safeRelative('a//b') && !safeRelative(''));
check('placeholders of a command server', placeholders({ command: 'x', args: ['--key=${A_KEY}'], env: { B: '${B_KEY}', C: 'plain' } }).sort().join() === 'A_KEY,B_KEY');
check('placeholders of an http server', placeholders({ type: 'http', url: 'https://x/${HOST_ID}', headers: { Authorization: 'Bearer ${TOKEN}' } }).sort().join() === 'HOST_ID,TOKEN');
check('semver reads v1.2.3 and 1.2.3', semver('v1.2.3')?.join() === '1,2,3' && semver('1.2.3')?.join() === '1,2,3' && semver('v1.2') === null);
check('latestTag compares numerically', latestTag(['v1.9.0', 'v1.10.0', 'v1.2.0', 'nightly']) === 'v1.10.0' && latestTag(['x']) === null);
const js = manifestJsonSchema();
check('the JSON Schema lists the required fields', Array.isArray(js.required) && ['schema', 'id', 'name', 'publisher', 'license'].every((k) => (js.required as string[]).includes(k)), js.required);

if (failures) { console.log(`${failures} FAILED`); process.exit(1); }
