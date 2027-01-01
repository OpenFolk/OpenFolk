// The Python environment of the skills from the catalog (skill-offers.ts): one per machine, in the data folder, so
// neither the user's Python nor the environment of the voice messages changes. The skills name its Python by its full
// path (skill-catalog.ts), so a bot uses it in any shell and `python` stays the user's own.
// Which packages: local/tools/requirements-skills.txt. A machine without a fitting Python gets one from its package
// manager first (system-packages.ts), as with the voice messages.

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { projectRoot } from './config.ts';
import { removeTree } from './remove-tree.ts';
import { dataPath } from './store.ts';
import { installPackage } from './system-packages.ts';
import { basePython, run, step, venvPython } from './voice-setup.ts';

const REQUIREMENTS = path.join(projectRoot, 'local', 'tools', 'requirements-skills.txt');
/** The oldest Python the packages run on (Pillow and pycparser ask for it). */
const MIN_MINOR = 11;
const CHECK = 'import pypdf, pdfplumber, PIL, pypdfium2, reportlab, cryptography, pdf2image, pytesseract';

export const skillVenv = (): string => dataPath('skills', '.venv');
export const skillPython = (): string => venvPython(skillVenv());
/** Written once the packages are in: which list of packages the environment has. */
const stamp = (): string => path.join(skillVenv(), 'openfolk-packages.txt');
const wanted = (): string => createHash('sha256').update(fs.readFileSync(REQUIREMENTS, 'utf8').replace(/\r\n/g, '\n')).digest('hex');

/** Whether the environment is there with today's packages. Looks at files only: it is asked with every bot's page. */
export function skillPythonReady(): boolean {
    try {
        return fs.existsSync(skillPython()) && fs.readFileSync(stamp(), 'utf8').trim() === wanted();
    } catch {
        return false;
    }
}

/** No Python the environment could be made with, and none could be installed. */
export class NoPythonError extends Error {}

/** Creates or completes the environment. `report` names the step: 'python', then 'packages'. */
export async function setupSkillPython(report: (step: 'python' | 'packages') => void): Promise<void> {
    const log = (text: string) => console.log(`${new Date().toTimeString().slice(0, 8)} skills: ${text}`);
    const works = async () => fs.existsSync(skillPython()) && (await run(skillPython(), ['-c', CHECK], 120_000)).ok;
    if (skillPythonReady() && await works()) return;
    report('python');
    // an environment whose Python was removed or replaced does not start any more: made anew
    if (!fs.existsSync(skillPython()) || !(await run(skillPython(), ['-m', 'pip', '--version'])).ok) {
        let base = await basePython(MIN_MINOR);
        if (!base) {
            log(`no Python 3.${MIN_MINOR} or newer found, installing it`);
            await installPackage('python').catch((e: Error) => log(e.message));
            base = await basePython(MIN_MINOR);
        }
        if (!base) throw new NoPythonError(`Python 3.${MIN_MINOR}`);
        log(`creating ${skillVenv()} with ${base.join(' ')}`);
        fs.mkdirSync(path.dirname(skillVenv()), { recursive: true });
        await step(base[0], [...base.slice(1), '-m', 'venv', '--clear', skillVenv()]);
    }
    report('packages');
    log('installing the packages');
    // wheels only: no package builds itself with code of its own during the installation
    await step(skillPython(), ['-m', 'pip', 'install', '--disable-pip-version-check', '--no-input', '--only-binary', ':all:', '-r', REQUIREMENTS]);
    const r = await run(skillPython(), ['-c', CHECK], 120_000);
    if (!r.ok) throw new Error(r.out.split('\n').at(-1)?.slice(0, 300) || 'the packages do not load');
    fs.writeFileSync(stamp(), wanted() + '\n');
}

/** Removes the environment, once no skill needs it; one still in use stays for the next time. */
export function removeSkillPython(): void {
    try {
        removeTree(skillVenv(), 5);
    } catch (e) {
        console.log(`skills: the Python environment stays for now: ${(e as Error).message}`);
    }
}
