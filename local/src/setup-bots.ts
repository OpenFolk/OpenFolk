// Bots for the Git repos the desktop app's setup found (step 4 of desktop/setup.html, wish of the user, 2026-12-07):
// the app writes the folders ticked there into setup-bots.json of the data folder before the backend starts, and the
// backend makes one bot per folder at its start, named after the folder, then deletes the file. A folder that has a
// bot already, or that is not allowed (ALLOWED_ROOTS), is skipped. The bots get no setup turn: several of them at once
// would each ask the user in their own chat.
import fs from 'node:fs';
import path from 'node:path';
import { isUnder, loadBots, saveBot } from './bots.ts';
import { config } from './config.ts';
import { botApproval } from './settings.ts';
import { inAccount, ownerAccount } from './store.ts';

export const SETUP_BOTS_FILE = 'setup-bots.json';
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
        const approval = botApproval() === 'never' ? 'risky' : botApproval();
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
