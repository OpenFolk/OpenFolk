// Tests for the bots of the desktop setup's step 4:  node local/src/setup-bots.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-setup-bots-'));
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-setup-bots-data-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.ALLOWED_ROOTS = root;

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const { deleteBot, loadBots, saveBot } = await import('./bots.ts');
const { config } = await import('./config.ts');
const { inAccount, ownerAccount } = await import('./store.ts');
const { CHIEF_FILE, SETUP_BOTS_FILE, makeChief, takeChiefSetup, takeSetupBots } = await import('./setup-bots.ts');
const { loadSettings, resetSettingsCache } = await import('./settings.ts');
const { readJson, writeJson } = await import('./store.ts');

const dir = (name: string) => { const p = path.join(root, name); fs.mkdirSync(p, { recursive: true }); return p; };
const shop = dir('shop');
const blog = dir('blog');
const taken = dir('taken');
const other = dir('elsewhere/shop');
const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-setup-bots-outside-'));
const file = path.join(config.dataDir, SETUP_BOTS_FILE);

// The chief first: the lead of all bots, its setup turn waiting for an engine
const chief = makeChief('en');
const chiefBot = inAccount(ownerAccount(), loadBots).find((b) => b.name === chief);
check('a new installation: the chief is the first bot, in the root folder for bots, the lead of all bots', chief === 'Chief' && Boolean(chiefBot) && chiefBot!.area === 'Lead'
    && chiefBot!.folder === root.replaceAll(path.sep, '/') && inAccount(ownerAccount(), () => loadSettings().lead) === chiefBot!.id, chiefBot);
check('… its setup turn waits, once', inAccount(ownerAccount(), () => readJson<{ bot?: string }>(CHIEF_FILE, {}).bot) === chiefBot!.id
    && inAccount(ownerAccount(), takeChiefSetup) === chiefBot!.id && inAccount(ownerAccount(), takeChiefSetup) === '');
check('… and only while there are no bots', makeChief() === '');
check('no file: nothing made', takeSetupBots().length === 0);
inAccount(ownerAccount(), () => saveBot({ id: '', name: 'Kept', folder: taken, role: '', tone: '', model: 'default', avatar: '', approval: 'risky', machine: config.machine }));
fs.writeFileSync(file, JSON.stringify([shop, blog, taken, other, outside, 'relative/path', 42]));
const made = takeSetupBots();
const bots = inAccount(ownerAccount(), loadBots);
check('one bot per folder, named after it; a second of the same name gets a number', JSON.stringify(made) === '["shop","blog","shop 2"]', made);
check('… in that folder, on this machine', bots.find((b) => b.name === 'blog')?.folder === blog.replace(/\\/g, '/') && bots.every((b) => b.machine === config.machine), bots);
check('a folder with a bot already, outside the allowed folders or not absolute: skipped', bots.filter((b) => b.folder.endsWith('/taken')).length === 1 && bots.length === 5 && !bots.some((b) => b.name.startsWith('openfolk-setup-bots-outside')), bots.map((b) => b.name));
check('the file is gone afterwards: once only', !fs.existsSync(file) && takeSetupBots().length === 0);
fs.writeFileSync(file, '{broken');
check('a broken file: nothing made, the file gone', takeSetupBots().length === 0 && !fs.existsSync(file));

// The language of a new installation: the machine's, before the chief gets its name; without one the first browser's
const fresh = (language: 'de' | null) => {
    resetSettingsCache();
    return inAccount(ownerAccount(), () => { writeJson('settings.json', {}); for (const b of loadBots()) deleteBot(b.id); return { name: makeChief(language), settings: loadSettings() }; });
};
const german = fresh('de');
check('a German machine: German chosen, the chief named in it, still the lead', german.name === 'Chef' && german.settings.language === 'de' && Boolean(german.settings.updatedAt) && Boolean(german.settings.lead), german);
const none = fresh(null);
check('a machine without a language: nothing chosen, the first browser decides, the lead is kept', none.name === 'Chief' && none.settings.updatedAt === '' && Boolean(none.settings.lead), none);

for (const d of [root, outside, process.env.DATA_DIR!]) fs.rmSync(d, { recursive: true, force: true });
if (failures) process.exit(1);
console.log('all tests passed');
