// Tests for installing Node.js and Python with the system's package manager:  node local/src/system-packages.test.ts
// Nothing is installed: the package manager is played by a function that puts npm where the real one does.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { removeTree } from './remove-tree.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-packages-'));
process.env.DATA_DIR = dir;
process.env.ROUTINES_FILE ??= 'off';
process.env.OPENFOLK_ENV_FILE = path.join(dir, '.env');
const win = process.platform === 'win32';
const bin = path.join(dir, 'nodejs');
fs.mkdirSync(bin);
const empty = path.join(dir, 'empty');
fs.mkdirSync(empty);
process.env.PATH = empty;
process.env.ProgramFiles = dir;

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ' ' + JSON.stringify(info)}`); if (!ok) failures++; };

const { hasNpm, installCommand, installPackage, nodeStatus, setupNode } = await import('./system-packages.ts');
const machine = await import('./machine-settings.ts');

const w = installCommand('node', 'win32');
check('Windows: winget, exactly the LTS of Node.js, no questions in a window nobody sees', w?.[0] === 'winget' && w[1].includes('OpenJS.NodeJS.LTS') && w[1].includes('--exact') && w[1].includes('--disable-interactivity'), w);
check('Windows: Python for this user only', installCommand('python', 'win32')?.[1].join(' ').includes('--scope user') === true);
const mac = installCommand('node', 'darwin', (f) => f === '/usr/local/bin/brew');
check('Mac: Homebrew by its path, also on Intel', mac?.[0] === '/usr/local/bin/brew' && mac[1].join(' ') === 'install node', mac);
check('Mac without Homebrew and Linux: nothing to install with', installCommand('node', 'darwin', () => false) === null && installCommand('node', 'linux') === null);

// The rest plays an installation, which only a system with a package manager starts
if (win) {
    check('no npm: missing', nodeStatus().state === 'missing', nodeStatus());
    const seen: string[] = [];
    const report = () => { seen.push(nodeStatus().state); };
    check('no winget: no_manager', !(await setupNode(report, async () => ({ ok: false, out: 'spawn winget ENOENT', missing: true }))) && nodeStatus().detail === 'no_manager', nodeStatus());
    await setupNode(report, async () => ({ ok: false, out: '  ██████  50%\r\nThe installer was cancelled.\r\n   \\  \r\n' }));
    check('refused: the reason, without the progress bar', nodeStatus().state === 'failed' && nodeStatus().detail === 'The installer was cancelled.', nodeStatus());
    check('each try reports installing and its end', seen.join() === 'installing,failed,installing,failed', seen);

    let runs = 0;
    const install = async () => { runs++; fs.writeFileSync(path.join(bin, 'npm.cmd'), ''); return { ok: false, out: 'already installed' }; };
    const both = await Promise.all([setupNode(report, install), setupNode(report, install)]);
    check('asked for twice at once: one installation, both get npm', runs === 1 && both.every(Boolean), { runs, both });
    check('npm there counts, whatever winget says', nodeStatus().state === 'ready', nodeStatus());
    check('its folder is on the PATH of the sessions started from now on, once', hasNpm() && process.env.PATH!.split(path.delimiter).filter((d) => d === bin).length === 1, process.env.PATH);
    await setupNode(report, install);
    check('there already: nothing installed again', runs === 1);

    let running = 0;
    let most = 0;
    const slow = async () => { most = Math.max(most, ++running); await new Promise((r) => setTimeout(r, 20)); running--; return { ok: true, out: '' }; };
    await Promise.all([installPackage('node', slow), installPackage('python', slow)]);
    check('two packages: one after the other', most === 1, most);
}

// ---- which questions the first steps ask
check('a machine from before: nothing asked', machine.machineSettings().setupQuestions.length === 0);
machine.resetMachineSettingsCache();
await machine.startWithoutEngines(async () => true);
check('a new installation asks for all three, Claude signed in already or not', machine.machineSettings().setupQuestions.join() === 'node,voice,browser', machine.machineSettings().setupQuestions);
machine.closeSetupQuestions({ node: true, voice: false, browser: true });
check('one still missing: the questions stay', machine.machineSettings().setupQuestions.length === 3);
machine.saveMachineSettings({ setupQuestions: ['node', 'browser'] });
machine.closeSetupQuestions({ node: true, voice: false, browser: true });
check('"Later" for the rest and everything else there: none left', machine.machineSettings().setupQuestions.length === 0);

removeTree(dir);
if (failures) process.exit(1);
console.log('all tests passed');
