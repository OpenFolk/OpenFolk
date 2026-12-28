// The chief and the bots of a new installation. The chief (wish of the user, 2026-12-08) is the first bot of every new
// installation and the lead of all bots: made at the first start (makeChief), it sets OpenFolk up with the user once an
// engine is ready (Agent.startChiefSetup, CHIEF_FILE): it looks at what the setup did, asks for experience and goal and
// makes further bots where they help.
// Bots for the Git repos the desktop app's setup found (step 4 of desktop/setup.html, wish of the user, 2026-12-07):
// the app writes the folders ticked there into setup-bots.json of the data folder before the backend starts, and the
// backend makes one bot per folder at its start, named after the folder, then deletes the file. A folder that has a
// bot already, or that is not allowed (ALLOWED_ROOTS), is skipped. The bots get no setup turn: several of them at once
// would each ask the user in their own chat.
import fs from 'node:fs';
import path from 'node:path';
import { isUnder, loadBots, saveBot } from './bots.ts';
import { botRoot } from './folders.ts';
import { t } from './i18n.ts';
import { config } from './config.ts';
import { botApproval, loadSettings, machineLanguage, saveFirstSettings, saveSettings } from './settings.ts';
import { inAccount, ownerAccount, readJson, writeJson } from './store.ts';

export const SETUP_BOTS_FILE = 'setup-bots.json';
/** The chief waiting for its setup turn, in the owner's account: `{ bot }`; gone once the turn started. */
export const CHIEF_FILE = 'chief-setup.json';

/**
 * The chief of a new installation: a bot in the folder for bots itself (the root, above every other bot's folder, wish
 * of the user 2026-12-08: it sees them all and the knowledge of all bots lives there), the lead of all bots
 * (settings.lead), its setup turn waiting for an engine. Nothing when the owner's account has bots already. Its name.
 */
export function makeChief(language = machineLanguage()): string {
    return inAccount(ownerAccount(), () => {
        if (loadBots().length) return '';
        // before its name and role are written: a new installation speaks the machine's language
        const first = !loadSettings().updatedAt;
        if (first) saveFirstSettings({}, language);
        const name = t('chief.name');
        try {
            const bot = saveBot({
                id: '', name, area: t('chief.area'), role: t('chief.role'), folder: botRoot(), tone: '', model: 'default', avatar: '',
                approval: botApproval(), machine: config.machine,
            });
            if (first) saveFirstSettings({ lead: bot.id }, language);
            else saveSettings({ lead: bot.id });
            writeJson(CHIEF_FILE, { bot: bot.id });
            return bot.name;
        } catch (e) {
            console.log(`setup: no chief: ${(e as Error).message}`);
            return '';
        }
    });
}

/** The chief whose setup turn is still to come (in the current account), and that it comes now: the file goes. */
export function takeChiefSetup(): string {
    const waiting = readJson<{ bot?: string } | null>(CHIEF_FILE, null);
    if (!waiting?.bot) return '';
    writeJson(CHIEF_FILE, {});
    return waiting.bot;
}

/** More than this from one setup is no setup any more. */
const MAX = 50;

/** Makes the bots of setup-bots.json in the machine owner's account; the names of those made. */
export function takeSetupBots(dataDir = config.dataDir): string[] {
    const file = path.join(dataDir, SETUP_BOTS_FILE);
    let list: unknown;
    try {
        list = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
        return [];
    } finally {
        fs.rmSync(file, { force: true });
    }
    if (!Array.isArray(list)) return [];
    return inAccount(ownerAccount(), () => {
        const made: string[] = [];
        const approval = botApproval();
        for (const entry of list.slice(0, MAX)) {
            if (typeof entry !== 'string' || !entry.trim() || !path.isAbsolute(entry)) continue;
            const bots = loadBots();
            if (bots.some((b) => b.machine === config.machine && isUnder(entry, b.folder) && isUnder(b.folder, entry))) continue;
            const base = path.basename(path.resolve(entry)) || 'bot';
            let name = base;
            for (let i = 2; bots.some((b) => b.name.toLowerCase() === name.toLowerCase()); i++) name = `${base} ${i}`;
            try {
                saveBot({ id: '', name, folder: entry, role: '', tone: '', model: 'default', avatar: '', approval, machine: config.machine });
                made.push(name);
            } catch (e) {
                console.log(`setup: no bot for ${entry}: ${(e as Error).message}`);
            }
        }
        return made;
    });
}
