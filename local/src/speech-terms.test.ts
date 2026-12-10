// Tests for the words local Whisper spells as written:  node local/src/speech-terms.test.ts
// The prompt names the chat's bots first, then the user's terms, then the other bots, each once, within the limit;
// the list's spelling wins over a folder name; the shared setting keeps a cleaned list and syncs like the others.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-speech-terms-'));
process.env.ROUTINES_FILE ??= 'off';
const { cleanTerms, DEFAULT_SPEECH_TERMS, speechPrompt, SPEECH_PROMPT_MAX } = await import('./speech-terms.ts');
const { saveSettings, speechTerms, mergeSettings, loadSettings } = await import('./settings.ts');
const { checkClientFrame } = await import('./frames.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const p = speechPrompt(['Fred', 'openfolk', 'openfolk'], DEFAULT_SPEECH_TERMS, ['Hugo', 'Carlo', 'fred']);
check('a sentence: chat words, terms, other bots, each once', p === 'Names and terms: Fred, OpenFolk, Claude Code, Codex, Cursor, Copilot, GitHub, Coolify, Whisper, Hugo, Carlo.', p);
const long = speechPrompt([], Array.from({ length: 80 }, (_, i) => `Term${i}`), []);
check('within the limit, cut at a whole word', long.length <= SPEECH_PROMPT_MAX + 'Names and terms: .'.length && /Term\d+\.$/.test(long), long.length);
check('nothing: no prompt', speechPrompt([], [], []) === '');
check('the list cleaned: separators, blanks, doubles, length', JSON.stringify(cleanTerms(' Book  Agent , book agent\nFibu;; ' + 'x'.repeat(60))) === JSON.stringify(['Book Agent', 'Fibu', 'x'.repeat(40)]));

check('without an own list: the start list', JSON.stringify(speechTerms()) === JSON.stringify(DEFAULT_SPEECH_TERMS));
saveSettings({ speechTerms: ['OpenFolk', ' Skool ', 'Skool'] });
check('an own list is kept cleaned', JSON.stringify(speechTerms()) === '["OpenFolk","Skool"]');
const later = new Date(Date.now() + 60_000).toISOString();
check('it syncs like the other settings', mergeSettings({ ...loadSettings(), speechTerms: ['Hub'], updatedAt: later }) && JSON.stringify(speechTerms()) === '["Hub"]');
saveSettings({ speechTerms: [] });
check('an empty list stays empty (no prompt words of its own)', speechTerms().length === 0);
check('frame: settings_save with the list passes, too long a word does not', checkClientFrame({ type: 'settings_save', settings: { speechTerms: ['OpenFolk'] } }).ok && !checkClientFrame({ type: 'settings_save', settings: { speechTerms: ['x'.repeat(41)] } }).ok);

console.log(failures ? `\n${failures} FAILED` : '\nall ok');
process.exit(failures ? 1 : 0);
