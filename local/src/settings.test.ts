// Tests for the shared settings and their API keys:  node local/src/settings.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-settings-'));
process.env.DATA_DIR = dir;
process.env.ROUTINES_FILE ??= 'off';
process.env.E2E_KEY = ''; // no key before the backend's start: these tests run unencrypted

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ' ' + JSON.stringify(info)}`); if (!ok) failures++; };

const settings = await import('./settings.ts');
const { checkClientFrame } = await import('./frames.ts');
const { snapshot } = await import('./sync.ts');
const { persona } = await import('./session.ts');
import type { Bot } from '../../shared/protocol.ts';

const lang = settings.machineLanguage;
check('machine language: LANG and its like, on Linux and macOS', lang({ LANG: 'de_AT.UTF-8' }, 'linux') === 'de' && lang({ LC_ALL: 'fr_FR.UTF-8', LANG: 'de_DE' }, 'darwin') === 'en');
check('… none in a container', lang({}, 'linux') === null && lang({ LANG: 'C.UTF-8' }, 'linux') === null && lang({ LANG: 'POSIX' }, 'linux') === null);
check('… the desktop app names its own', lang({ OPENFOLK_LANGUAGE: 'de' }, 'darwin') === 'de' && lang({ OPENFOLK_LANGUAGE: 'en-US' }, 'win32') === 'en');
check('defaults', settings.avatarModel() === 'gemini-3.1-flash-image' && settings.gitAutoPull() && settings.pushPreview() === 'title' && settings.voiceLanguage() === '' && settings.botApproval() === 'risky' && !settings.explainMode());
const saved = settings.saveSettings({ avatarModel: 'gpt-image-1', gitAutoPull: false, voiceLanguage: 'de', pushPreview: 'none', botApproval: 'write' });
check('saved with a time', settings.avatarModel() === 'gpt-image-1' && !settings.gitAutoPull() && settings.voiceLanguage() === 'de' && settings.pushPreview() === 'none' && settings.botApproval() === 'write' && Boolean(saved.updatedAt));
check('language stays when other fields change', settings.loadSettings().language === 'en');

// Explain mode: a paragraph in the system prompt, not one character when off
const anna = { id: 'anna', name: 'Anna', role: '', folder: 'C:/x', model: 'default', tone: '', avatar: '', approval: 'risky', machine: '', createdAt: '', updatedAt: '' } as Bot;
const plain = persona(anna, '');
check('explain mode off: the prompt says nothing of it', !plain.includes('Explain mode') && !plain.includes('everyday language'));
check('explain mode: part of what the prompt is built from', settings.promptSettings() === 'en');
settings.saveSettings({ explain: true });
const explained = persona(anna, '');
check('explain mode on: the prompt asks for notes before and after a change', explained.includes('Explain mode') && explained.includes('what you are about to do and why') && explained.includes('how they can check it'), explained);
check('… without a call for questions', explained.includes('keep working on your own'));
check('… the rest of the prompt unchanged', explained.replace('\n\n' + explained.split('\n\n').find((p) => p.startsWith('Explain mode')), '') === plain);
check('… changes what the prompt is built from', settings.promptSettings() === 'en explain');
settings.saveSettings({ explain: false });
check('explain mode off again: the paragraph is gone', persona(anna, '') === plain);
check('frame: explain accepted as boolean only', checkClientFrame({ type: 'settings_save', settings: { explain: true } }).ok && !checkClientFrame({ type: 'settings_save', settings: { explain: 'yes' } }).ok);

// OpenFolk's recommended rules: all in the prompt by default, each switched off on its own
check('recommended rules: on by default, in the prompt', plain.includes('Recommended ways of working from OpenFolk') && plain.includes('look in the code (and in git)') && plain.includes('git stash') && plain.includes('classic developer hours'), plain);
check('… the task list one only with a task list', !plain.includes('search the task list for its topic'));
const tasksDir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-settings-tasks-'));
fs.writeFileSync(path.join(tasksDir, 'tasks.md'), '# Tasks\n\n- [ ] one\n');
check('… with a tasks.md it is there', persona({ ...anna, folder: tasksDir }, '').includes('search the task list for its topic'));
settings.saveSettings({ rulesOff: ['aiEffort', 'checkFirst', 'aiEffort', 'nonsense' as never] });
check('switched off: known names once, in OpenFolk\'s order', settings.loadSettings().rulesOff?.join() === 'checkFirst,aiEffort', settings.loadSettings().rulesOff);
const fewer = persona(anna, '');
check('… gone from the prompt, the others stay', !fewer.includes('classic developer hours') && !fewer.includes('look in the code (and in git)') && fewer.includes('git stash'), fewer);
check('… changes what the prompt is built from', settings.promptSettings() === 'en off:checkFirst,aiEffort');
settings.saveSettings({ rulesOff: ['parallelWork', 'checkFirst', 'aiEffort'] });
check('all off (without a task list): no block at all', !persona(anna, '').includes('Recommended ways of working'));
settings.saveSettings({ rulesOff: [] });
check('on again: the prompt as before', persona(anna, '') === plain && settings.promptSettings() === 'en');
check('frame: rulesOff only known names', checkClientFrame({ type: 'settings_save', settings: { rulesOff: ['aiEffort'] } }).ok && !checkClientFrame({ type: 'settings_save', settings: { rulesOff: ['x'] } }).ok);

check('keys: stored, trimmed', settings.saveApiKeys({ openai: ' sk-1 ' }) && settings.apiKey('openai') === 'sk-1');
check('keys: the same again is no change', !settings.saveApiKeys({ openai: 'sk-1' }));
const browser = settings.settingsForBrowser();
check('browsers learn only which keys are stored', browser.apiKeys?.openai === true && browser.apiKeys?.gemini === false && !JSON.stringify(browser).includes('sk-1'), browser);
check('without encryption the keys stay out of the sync', snapshot(false).apiKeys === undefined && !JSON.stringify(snapshot(false)).includes('sk-1'));
check('without encryption keys from elsewhere are not taken', !settings.mergeApiKeys({ keys: { gemini: 'g' }, updatedAt: '2099-01-01T00:00:00Z' }) && settings.apiKey('gemini') === '');
check('keys: empty removes', settings.saveApiKeys({ openai: '' }) && settings.apiKey('openai') === '');

const older = { ...settings.loadSettings(), avatarModel: 'gemini-3-pro-image' as const, updatedAt: '2000-01-01T00:00:00Z' };
check('older settings from another machine: ignored', !settings.mergeSettings(older) && settings.avatarModel() === 'gpt-image-1');
const newer = { language: 'de' as const, avatarModel: 'nonsense' as never, updatedAt: '2099-01-01T00:00:00Z' };
check('newer ones: taken, unknown values dropped', settings.mergeSettings(newer) && settings.loadSettings().language === 'de' && settings.avatarModel() === 'gemini-3.1-flash-image');

settings.saveSettings({ machineOrder: ['Laptop', ' desk ', 'laptop', '', 'x'.repeat(101), 'SERVER'] });
check('machine order: lower case, trimmed, each once, empty and too long dropped', settings.loadSettings().machineOrder?.join() === 'laptop,desk,server', settings.loadSettings().machineOrder);
check('machine order: kept by the other fields\' saves', settings.saveSettings({ explain: false }).machineOrder?.join() === 'laptop,desk,server');
check('machine order: in what browsers get', settings.settingsForBrowser().machineOrder?.join() === 'laptop,desk,server');
check('frame: machine order accepted, too many refused', checkClientFrame({ type: 'settings_save', settings: { machineOrder: ['desk', 'laptop'] } }).ok
    && !checkClientFrame({ type: 'settings_save', settings: { machineOrder: Array.from({ length: 101 }, (_, i) => `m${i}`) } }).ok
    && !checkClientFrame({ type: 'settings_save', settings: { machineOrder: 'desk' } }).ok);

settings.saveSettings({ machineLabels: { Desk: '  Büro   PC ', laptop: '', server: 'x'.repeat(60) } });
const labels = settings.loadSettings().machineLabels;
check('machine labels: key lower case, spaces tidied, empty dropped, cut to 40', labels?.desk === 'Büro PC' && !('laptop' in labels) && labels?.server?.length === 40, labels);
check('machine labels: kept by the other fields\' saves, in what browsers get', settings.saveSettings({ explain: true }).machineLabels?.desk === 'Büro PC' && settings.settingsForBrowser().machineLabels?.desk === 'Büro PC');
check('frame: machine labels accepted, too long or a list refused', checkClientFrame({ type: 'settings_save', settings: { machineLabels: { desk: 'Büro' } } }).ok
    && !checkClientFrame({ type: 'settings_save', settings: { machineLabels: { desk: 'x'.repeat(41) } } }).ok
    && !checkClientFrame({ type: 'settings_save', settings: { machineLabels: ['Büro'] } }).ok);

check('frame: settings_save accepted',checkClientFrame({ type: 'settings_save', settings: { pushPreview: 'full' }, apiKeys: { gemini: 'x' } }).ok);
check('frame: unknown model refused', !checkClientFrame({ type: 'settings_save', settings: { avatarModel: 'dall-e' } }).ok);
check('frame: machine settings in range accepted', checkClientFrame({ type: 'machine_settings_save', settings: { shutdownDelaySeconds: 120, voiceDevice: 'cpu' } }).ok);
check('frame: machine settings out of range refused', !checkClientFrame({ type: 'machine_settings_save', settings: { idleMinutes: 100000 } }).ok);
check('frame: engines, their sign-in and keys accepted', checkClientFrame({
    type: 'machine_settings_save', settings: { engineAuth: { codex: 'apikey' }, disabledEngines: ['cursor', 'opencode'] }, engineKeys: { codex: 'sk-1', copilot: '' },
}).ok);
check('frame: unknown engine or sign-in refused', !checkClientFrame({ type: 'machine_settings_save', settings: { disabledEngines: ['gemini'] } }).ok
    && !checkClientFrame({ type: 'machine_settings_save', settings: { engineAuth: { codex: 'token' } } }).ok);

const machine = await import('./machine-settings.ts');
machine.saveMachineSettings({ claudeAuth: 'apikey', voiceModel: 'small' });
machine.resetMachineSettingsCache();
check('machine settings: kept in the data folder', machine.machineSettings().claudeAuth === 'apikey' && machine.machineSettings().voiceModel === 'small');
machine.saveAnthropicKey(' sk-ant ');
check('Anthropic key: stored apart, trimmed', machine.anthropicKey() === 'sk-ant' && !fs.readFileSync(path.join(dir, 'machine-settings.json'), 'utf8').includes('sk-ant'));
machine.saveAnthropicKey('');
check('Anthropic key: removed', machine.anthropicKey() === '');
check('engines: all on by default, subscription everywhere', machine.machineSettings().disabledEngines.length === 0 && Object.keys(machine.machineSettings().engineAuth).length === 0);
const cleaned = machine.cleanMachineSettings({ engineAuth: { codex: 'apikey', opencode: 'apikey', cursor: 'token' }, disabledEngines: ['codex', 'codex', 'gemini'] });
check('engines: only known engines and modes, once each', JSON.stringify(cleaned.engineAuth) === '{"codex":"apikey"}' && cleaned.disabledEngines.join() === 'codex', cleaned);
check('engines: all of them may be off', machine.cleanMachineSettings({ disabledEngines: ['claude', 'codex', 'cursor', 'copilot', 'antigravity', 'opencode'] }).disabledEngines.length === 6);
machine.saveMachineSettings({ disabledEngines: ['cursor'] });
check('engines: switched off', !machine.engineEnabled('cursor') && machine.engineEnabled('claude') && !machine.noEngine());
let asked = false;
await machine.startWithoutEngines(async () => { asked = true; return true; });
check('engines: a machine with settings keeps its engines, without asking Claude', machine.engineEnabled('claude') && !machine.noEngine() && !machine.engineEnabled('cursor') && !asked);
const { isNewDataDir } = await import('./migrate.ts');
const fresh = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-fresh-'));
fs.writeFileSync(path.join(fresh, 'local.log'), '');
const used = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-used-'));
fs.mkdirSync(path.join(used, 'accounts'));
check('new data folder: only without version marker, accounts and old bots', isNewDataDir(fresh) && !isNewDataDir(used) && !isNewDataDir(dir));
fs.rmSync(path.join(dir, 'machine-settings.json'));
machine.resetMachineSettingsCache();
check('engines: a machine without settings keeps all on', machine.machineSettings().disabledEngines.length === 0);
check('engines: a new installation without Claude login starts with none', !(await machine.startWithoutEngines(async () => false)));
machine.resetMachineSettingsCache();
check('… none on', machine.noEngine() && !machine.engineEnabled('claude'));
fs.rmSync(path.join(dir, 'machine-settings.json'));
machine.resetMachineSettingsCache();
check('engines: a CLI that fails counts as not signed in', !(await machine.startWithoutEngines(async () => { throw new Error('no CLI'); })) && machine.noEngine());
fs.rmSync(path.join(dir, 'machine-settings.json'));
machine.resetMachineSettingsCache();
check('engines: Claude Code signed in already: Claude alone on', await machine.startWithoutEngines(async () => true));
machine.resetMachineSettingsCache();
check('… stored that way', machine.engineEnabled('claude') && !machine.noEngine() && machine.machineSettings().disabledEngines.join() === 'codex,cursor,copilot,antigravity,opencode,hermes,qwen,goose,langdock,endpoint');
// An engine added later (Hermes) starts off on a machine that stored its choice before, and stays as the user sets it
check('new engine off where a choice was stored before it', machine.withNewEnginesOff({ disabledEngines: ['codex'] }).disabledEngines!.toString() === 'codex,hermes,qwen,goose,langdock,endpoint'
    && machine.withNewEnginesOff({ disabledEngines: ['claude', 'codex', 'cursor', 'copilot', 'antigravity', 'opencode'] }).disabledEngines!.toString().endsWith('opencode,hermes,qwen,goose,langdock,endpoint'));
check('… Langdock off where the file knew the engines up to Hermes', machine.withNewEnginesOff({ disabledEngines: [], knownEngines: ['claude', 'codex', 'cursor', 'copilot', 'antigravity', 'opencode', 'hermes'] }).disabledEngines!.toString() === 'qwen,goose,langdock,endpoint');
check('… not where nothing was chosen (all on)', machine.withNewEnginesOff({}).disabledEngines === undefined);
check('… nor once the file knows it', (machine.withNewEnginesOff({ disabledEngines: [], knownEngines: ['claude', 'codex', 'cursor', 'copilot', 'antigravity', 'opencode', 'hermes', 'qwen', 'goose', 'langdock', 'endpoint'] }).disabledEngines as unknown[]).length === 0);
const known = JSON.parse(fs.readFileSync(path.join(dir, 'machine-settings.json'), 'utf8')) as { knownEngines?: string[] };
check('… the file notes the engines known when saved', known.knownEngines?.includes('hermes') === true, known.knownEngines);
fs.writeFileSync(path.join(dir, 'machine-settings.json'), JSON.stringify({ disabledEngines: ['codex'] }));
machine.resetMachineSettingsCache();
check('… read from an older file: Hermes off', !machine.engineEnabled('hermes') && machine.engineEnabled('opencode'));
machine.saveMachineSettings({ disabledEngines: ['codex'] });
machine.resetMachineSettingsCache();
check('… switched on by the user, it stays on', machine.engineEnabled('hermes'));
fs.rmSync(fresh, { recursive: true, force: true });
fs.rmSync(used, { recursive: true, force: true });
machine.saveEngineKey('codex', ' sk-openai ');
check('engine key: stored apart, trimmed', machine.engineKey('codex') === 'sk-openai' && !fs.readFileSync(path.join(dir, 'machine-settings.json'), 'utf8').includes('sk-openai'));
machine.saveEngineKey('codex', '');
check('engine key: removed', machine.engineKey('codex') === '');

fs.rmSync(dir, { recursive: true, force: true });
if (failures) process.exit(1);
console.log('all tests passed');
