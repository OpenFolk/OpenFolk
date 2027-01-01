// Tests for what a Claude session set to 'default' really runs on (engine-default.ts):
//   node local/src/engine-default.test.ts
// The CLI takes the model of its settings before its built-in default; the app has to name that one.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-cdefault-'));
process.env.ROUTINES_FILE ??= 'off';
const d = await import('./engine-default.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-cdefault-home-'));
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-cdefault-folder-'));
fs.mkdirSync(path.join(folder, '.claude'));
const user = path.join(home, 'settings.json');
const project = path.join(folder, '.claude', 'settings.json');
const local = path.join(folder, '.claude', 'settings.local.json');

check('no settings: the built-in default', d.machineDefaultModel({}, home) === undefined && d.claudeDefaultModel(folder, {}, home) === undefined);
fs.writeFileSync(user, '{ not json');
check('a broken file names none', d.machineDefaultModel({}, home) === undefined);
fs.writeFileSync(user, JSON.stringify({ model: 'fable', env: {} }));
check('the user settings name the model (what /model in a terminal writes)', d.machineDefaultModel({}, home) === 'fable' && d.claudeDefaultModel(folder, {}, home) === 'fable');
fs.writeFileSync(project, JSON.stringify({ model: 'sonnet' }));
check('the folder’s settings win over the user’s', d.claudeDefaultModel(folder, {}, home) === 'sonnet' && d.machineDefaultModel({}, home) === 'fable');
fs.writeFileSync(local, JSON.stringify({ model: 'haiku' }));
check('its local settings win over the project’s', d.claudeDefaultModel(folder, {}, home) === 'haiku');
check('ANTHROPIC_MODEL wins over all', d.claudeDefaultModel(folder, { ANTHROPIC_MODEL: 'claude-opus-5-5' }, home) === 'claude-opus-5-5' && d.machineDefaultModel({ ANTHROPIC_MODEL: 'claude-opus-5-5' }, home) === 'claude-opus-5-5');
fs.writeFileSync(local, JSON.stringify({ model: 7 }));
check('a model that is no text does not count', d.claudeDefaultModel(folder, {}, home) === 'sonnet');

// the `env` of a settings file (report, 2026-12-30: the app showed Opus, Fable ran)
fs.writeFileSync(user, JSON.stringify({ model: 'opus', env: { ANTHROPIC_MODEL: 'fable' } }));
check('ANTHROPIC_MODEL in the settings\' env wins over every model', d.machineDefaultModel({}, home) === 'fable' && d.claudeDefaultModel(folder, {}, home) === 'fable' && d.claudeSettingsModel(home) === 'fable');
check('… and over the process\'s environment', d.machineDefaultModel({ ANTHROPIC_MODEL: 'sonnet' }, home) === 'fable');
fs.writeFileSync(local, JSON.stringify({ env: { ANTHROPIC_MODEL: 'haiku' } }));
check('the folder\'s env wins over the user\'s', d.claudeDefaultModel(folder, {}, home) === 'haiku');
fs.writeFileSync(local, '{}');
fs.writeFileSync(user, JSON.stringify({ model: 'fable', env: { ANTHROPIC_MODEL: '' } }));
check('an emptied one lets the model count again', d.machineDefaultModel({ ANTHROPIC_MODEL: 'sonnet' }, home) === 'fable');

const list = [
    { value: 'default', resolvedModel: 'claude-opus-5-5', displayName: 'Default (recommended)' },
    { value: 'opus', resolvedModel: 'claude-opus-5-5', displayName: 'Opus 5.5' },
    { value: 'fable', resolvedModel: 'claude-fable-5-2', displayName: 'Fable 5.2' },
];
const patched = d.withDefaultModel(list, 'fable');
check('the list’s default points at the settings’ model', patched[0].resolvedModel === 'claude-fable-5-2' && patched[1].resolvedModel === 'claude-opus-5-5' && list[0].resolvedModel === 'claude-opus-5-5', patched[0]);
check('a full model id stays as it is', d.withDefaultModel(list, 'claude-sonnet-5-5')[0].resolvedModel === 'claude-sonnet-5-5');
check('a name with the large window is that model', d.withDefaultModel(list, 'fable[1m]')[0].resolvedModel === 'claude-fable-5-2');
check('no settings model: the list as it came', d.withDefaultModel(list, undefined) === list);

// ---- Anthropic's Pro plan has no Fable (decided by the user, 2026-12-30: locked there)
const { modelInPlan } = await import('../../shared/protocol.ts');
const pro = d.withPlan(patched, 'Claude Pro');
check('Pro: Fable locked, a default pointing at it on Opus, the rest as it was', pro[2].locked === 'pro' && pro[0].resolvedModel === 'claude-opus-5-5' && !pro[0].locked && pro[1] === patched[1], pro);
check('the older name of the plan counts too', d.withPlan(patched, 'pro')[2].locked === 'pro');
check('other plans and an unknown one: nothing locked', ['Claude Max', 'Claude Ultra', 'Claude Team', '', null, undefined].every((s) => d.withPlan(patched, s) === patched));
check('what a setting runs on there', ['fable', 'claude-fable-5-1', 'opus', 'default', 'cursor:claude-fable-5'].map((m) => modelInPlan(m, pro)).join() === 'opus,opus,opus,default,cursor:claude-fable-5');
check('… and without the lock', modelInPlan('fable', patched) === 'fable');

// ---- setting it (Setup › AI providers): into the engine's own settings
const home2 = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-cdefault-set-'));
d.setClaudeSettingsModel('opus', home2);
check('Claude: a new settings.json with the model', JSON.parse(fs.readFileSync(path.join(home2, 'settings.json'), 'utf8')).model === 'opus' && d.claudeSettingsModel(home2) === 'opus');
fs.writeFileSync(path.join(home2, 'settings.json'), JSON.stringify({ model: 'opus', permissions: { allow: ['Read'] } }));
d.setClaudeSettingsModel('sonnet', home2);
const kept = JSON.parse(fs.readFileSync(path.join(home2, 'settings.json'), 'utf8'));
check('Claude: the other keys stay', kept.model === 'sonnet' && kept.permissions.allow[0] === 'Read', kept);
fs.writeFileSync(path.join(home2, 'settings.json'), JSON.stringify({ env: { ANTHROPIC_MODEL: 'fable', KEEP: '1' } }));
d.setClaudeSettingsModel('sonnet', home2);
const freed = JSON.parse(fs.readFileSync(path.join(home2, 'settings.json'), 'utf8'));
check('Claude: the chosen model counts, an ANTHROPIC_MODEL in the file goes', d.machineDefaultModel({}, home2) === 'sonnet' && !('ANTHROPIC_MODEL' in freed.env) && freed.env.KEEP === '1', freed);
d.setClaudeSettingsModel('', home2);
check('Claude: empty removes the model only', !('model' in JSON.parse(fs.readFileSync(path.join(home2, 'settings.json'), 'utf8'))) && d.claudeSettingsModel(home2) === undefined);
fs.writeFileSync(path.join(home2, 'settings.json'), '{ broken');
let threw = false;
try { d.setClaudeSettingsModel('opus', home2); } catch { threw = true; }
check('Claude: a broken settings.json is not overwritten', threw && fs.readFileSync(path.join(home2, 'settings.json'), 'utf8') === '{ broken');
threw = false;
try { d.setClaudeSettingsModel('x"\nbad', home2); } catch { threw = true; }
check('a name with quotes or line breaks is refused', threw);

const codexHome = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-cdefault-codex-'));
check('Codex: no config, no model', d.codexConfigModel(codexHome) === undefined);
d.setCodexConfigModel(codexHome, 'gpt-6.1-sol');
check('Codex: a new config.toml with the model', fs.readFileSync(path.join(codexHome, 'config.toml'), 'utf8') === 'model = "gpt-6.1-sol"\n' && d.codexConfigModel(codexHome) === 'gpt-6.1-sol');
const toml = '# mine\r\napproval_policy = "never"\r\nmodel = "gpt-5.5"\r\n\r\n[mcp_servers.x]\r\nmodel = "not this one"\r\n';
fs.writeFileSync(path.join(codexHome, 'config.toml'), toml);
check('Codex: reads the top-level key, not one in a table', d.codexConfigModel(codexHome) === 'gpt-5.5');
d.setCodexConfigModel(codexHome, 'gpt-6.1-sol');
check('Codex: replaces that line, the rest and CRLF stay', fs.readFileSync(path.join(codexHome, 'config.toml'), 'utf8') === toml.replace('model = "gpt-5.5"', 'model = "gpt-6.1-sol"'), fs.readFileSync(path.join(codexHome, 'config.toml'), 'utf8'));
d.setCodexConfigModel(codexHome, '');
check('Codex: empty removes the line', fs.readFileSync(path.join(codexHome, 'config.toml'), 'utf8') === toml.replace('model = "gpt-5.5"\r\n', '') && d.codexConfigModel(codexHome) === undefined);
fs.writeFileSync(path.join(codexHome, 'config.toml'), '[profiles.a]\nmodel = "x"\n');
d.setCodexConfigModel(codexHome, 'gpt-5.5');
check('Codex: a config with tables only gets the key above them', fs.readFileSync(path.join(codexHome, 'config.toml'), 'utf8') === 'model = "gpt-5.5"\n[profiles.a]\nmodel = "x"\n');
const clist = [{ value: 'codex', resolvedModel: 'codex:gpt-6.1-sol', displayName: 'Codex' }, { value: 'codex:gpt-5.5', resolvedModel: 'codex:gpt-5.5', displayName: 'GPT-5.5 (Codex)' }];
check('Codex: the list’s default follows config.toml', d.withCodexDefault(clist, 'gpt-5.5')[0].resolvedModel === 'codex:gpt-5.5' && d.withCodexDefault(clist, undefined) === clist);

console.log(failures ? `${failures} FAILED` : 'all ok');
process.exit(failures ? 1 : 0);
