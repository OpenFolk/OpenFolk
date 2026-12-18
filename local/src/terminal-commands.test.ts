// Tests for the terminal's saved commands per bot (wish of the user, 2026-12-10):  node local/src/terminal-commands.test.ts
// Kept in the shared settings by bot id: trimmed, no doubles, capped; an empty list stays (the bot dropped the starting
// list); the list of all bots from before stays as it was.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-termcmd-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.MACHINE_NAME = 'workstation';
process.env.E2E_KEY = ''; // no key before the backend's start: these tests run unencrypted
const settings = await import('./settings.ts');
const { checkClientFrame: checkFrame } = await import('./frames.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

settings.saveSettings({ terminalCommands: ['npm test'] });
const s = settings.saveSettings({ terminalCommandsByBot: { hub: [' git status ', 'git status', 'npm run build'], cloud: [], '': ['x'] } });
check('per bot: trimmed, no doubles', JSON.stringify(s.terminalCommandsByBot?.hub) === '["git status","npm run build"]', s.terminalCommandsByBot);
check('an empty list stays, a bot without id goes', JSON.stringify(s.terminalCommandsByBot?.cloud) === '[]' && !('' in (s.terminalCommandsByBot || {})), s.terminalCommandsByBot);
check('the list of all bots from before stays', JSON.stringify(s.terminalCommands) === '["npm test"]', s.terminalCommands);
check('kept after a reload', JSON.stringify(settings.loadSettings().terminalCommandsByBot?.hub) === '["git status","npm run build"]');
const frame = checkFrame({ type: 'settings_save', settings: { terminalCommandsByBot: { hub: ['git status'] } } });
check('the frame passes the check', frame.ok, frame);
const tooLong = checkFrame({ type: 'settings_save', settings: { terminalCommandsByBot: { hub: ['x'.repeat(3000)] } } });
check('a command too long is refused', !tooLong.ok);

if (failures) { console.log(`${failures} failed`); process.exit(1); }
console.log('all passed');
