// Settings: reachable from the tabs; autologin per machine with a question to exactly this machine,
// switching on only with a stored password, sleeping machines cannot be set; appearance selectable.
import { onDialog } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ online: ['desk', 'workstation'] });
    const p = h.page;
    await h.push({ type: 'machine_status', configured: true, hosts: { desk: { active: true }, workstation: { active: true }, laptop: { active: false } } });
    const caps = { type: 'machine_capabilities', shutdown: true, shutdownSeconds: 60, cancelShutdown: true, autologon: true };
    await h.push({ ...caps, machine: 'desk' });
    await p.click('[data-tab=settings]');
    await h.wait(100);
    check('dialog open', await p.isVisible('#settings'));
    const queries = () => h.sent.filter((f) => f.type === 'machine_autologon' && f.on === undefined).map((f) => f.machine).sort();
    check('state queried only from machines that reported autologin (#112)', queries().join() === 'desk', queries());
    // WORKSTATION reports what it can after Setup opened (right after a reload): asked then
    await h.push({ ...caps, machine: 'workstation' });
    await h.wait(100);
    check('… a machine reporting later is asked then', queries().join() === 'desk,workstation', queries());
    // A failed query is no failed switch: no message (#112)
    let early = null;
    await onDialog(p, (d) => { early = d.message(); return d.dismiss(); });
    await h.push({ type: 'machine_autologon_status', machine: 'workstation', ok: false, message: 'not possible here (AUTOLOGON_METHOD)' });
    await h.wait(200);
    check('a failed query shows no message (#112)', early === null, early);

    const machines = () => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#settings-machines li')].map((li) => {
        const box = li.querySelector('input');
        return [li.querySelector('strong').textContent.toLowerCase(), { on: box.checked, locked: box.disabled, hint: li.querySelector('.settings-hint').textContent }];
    })));
    let r = await machines();
    check('locked without a state', r.desk.locked && r.desk.hint.includes('querying'), r.desk);
    check('sleeping machine locked', r.laptop && r.laptop.locked && r.laptop.hint.includes('asleep'), r.laptop);

    await h.push({ type: 'machine_autologon_status', machine: 'desk', ok: true, on: true, password: true });
    await h.push({ type: 'machine_autologon_status', machine: 'workstation', ok: true, on: false, password: false });
    await h.wait(100);
    r = await machines();
    check('DESK on and switchable', r.desk.on && !r.desk.locked, r.desk);
    check('no switching on without a password, with a hint', !r.workstation.on && r.workstation.locked && r.workstation.hint.includes('Password'), r.workstation);

    await h.push({ type: 'machine_autologon_status', machine: 'workstation', ok: true, on: false, password: true });
    await h.wait(100);
    r = await machines();
    check('password stored: WORKSTATION can be switched on', !r.workstation.on && !r.workstation.locked, r.workstation);

    let dialog = null;
    let accept = false;
    await onDialog(p, (d) => { dialog = d.message(); return accept ? d.accept() : d.dismiss(); });
    const tap = (host) => p.evaluate((host) => {
        const li = [...document.querySelectorAll('#settings-machines li')].find((l) => l.querySelector('strong').textContent.toLowerCase() === host);
        li.querySelector('input').click();
    }, host);
    const requests = () => h.sent.filter((f) => f.type === 'machine_autologon' && f.on !== undefined);

    await tap('desk');
    await h.wait(100);
    r = await machines();
    check('cancel: no request, the tick stays', dialog && dialog.includes('turn off') && !requests().length && r.desk.on, [dialog, r.desk]);

    accept = true;
    await tap('workstation');
    await h.wait(100);
    const request = requests()[0];
    check('request to WORKSTATION: on', request && request.on === true && request.machine === 'workstation', request);
    r = await machines();
    check('locked until the answer', r.workstation.locked && r.workstation.hint.includes('switched'), r.workstation);
    await h.push({ type: 'machine_autologon_status', machine: 'workstation', ok: true, on: true, password: true });
    await h.wait(100);
    r = await machines();
    check('after the answer: on', r.workstation.on && !r.workstation.locked, r.workstation);

    // a switch the user started that fails still gets its message
    dialog = null;
    await tap('workstation');
    await h.wait(100);
    dialog = null;
    await h.push({ type: 'machine_autologon_status', machine: 'workstation', ok: false, message: 'no password' });
    await h.wait(200);
    check('a failed switch shows its message', dialog !== null && dialog.includes('WORKSTATION') && dialog.includes('no password'), dialog);

    // a machine without AUTOLOGON_METHOD: not queried, locked with a hint
    await h.push({ type: 'machine_capabilities', machine: 'desk', shutdown: true, shutdownSeconds: 60, cancelShutdown: true, autologon: false });
    await h.wait(100);
    r = await machines();
    check('autologin not set up: locked with a hint', r.desk.locked && r.desk.hint.includes('not set up'), r.desk);

    // shared settings of the bots: shown as the backend reports them, changes go to every machine that is awake
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', avatarModel: 'gpt-image-1', gitAutoPull: false, apiKeys: { gemini: true, openai: false }, updatedAt: '2026-10-18T10:00:00Z' } });
    await h.wait(100);
    const shared = await p.evaluate(() => ({
        pull: document.querySelector('#settings-git-pull').checked,
        services: [...document.querySelectorAll('#settings-tools-list li[data-provider]')].map((li) => li.dataset.provider + ': ' + li.querySelector('span').textContent),
        addable: !document.getElementById('settings-ai-add-row').hidden,
    }));
    check('shared settings shown as reported', !shared.pull, shared);
    // OpenAI chosen for pictures (an earlier choice) without its key: with Gemini's key alone both come from Gemini
    check('AI services: the stored key listed with its use, the other one to add', shared.services.join() === 'gemini: Key stored · profile pictures, reading aloud' && shared.addable, shared);
    await p.selectOption('#settings-voice-language', 'de');
    await h.wait(100);
    const saves = h.sent.filter((f) => f.type === 'settings_save' && f.settings.voiceLanguage === 'de').map((f) => f.machine).sort();
    check('a shared change goes to every machine that is awake', saves.join() === 'desk,workstation', saves);
    check('approvals for new bots: "on risky actions" until set', (await p.inputValue('#settings-bot-approval')) === 'risky');
    await p.selectOption('#settings-bot-approval', 'write');
    await h.wait(100);
    check('approvals for new bots: saved with the shared settings', h.sent.some((f) => f.type === 'settings_save' && f.settings.botApproval === 'write'));
    // explain mode: off until the backend reports it on, a tick goes to every machine that is awake
    check('explain mode: off until switched on, next to the approvals', !(await p.isChecked('#settings-explain'))
        && await p.evaluate(() => document.getElementById('settings-explain').closest('.field-row').previousElementSibling.querySelector('select')?.id === 'settings-bot-approval'));
    await p.click('#settings-explain');
    await h.wait(100);
    const explainSaves = h.sent.filter((f) => f.type === 'settings_save' && f.settings.explain === true).map((f) => f.machine).sort();
    check('explain mode on: to every machine that is awake', explainSaves.join() === 'desk,workstation', explainSaves);
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', avatarModel: 'gpt-image-1', gitAutoPull: false, explain: true, apiKeys: { gemini: true, openai: false }, updatedAt: '2026-10-18T10:00:30Z' } });
    await h.wait(100);
    check('explain mode shown as the backend reports it', await p.isChecked('#settings-explain'));
    await p.click('#settings-explain');
    await h.wait(100);
    check('explain mode off again: sent as false', h.sent.some((f) => f.type === 'settings_save' && f.settings.explain === false));
    // OpenFolk's recommended rules: a switch each, all on; switching one off sends the list of those off
    const rules = () => p.evaluate(() => [...document.querySelectorAll('#settings-openfolk-rules-list input[data-rule]')].map((x) => `${x.dataset.rule}:${x.checked}`).join());
    check('recommended rules: four switches, all on', (await rules()) === 'tasksCrossTick:true,checkFirst:true,parallelWork:true,aiEffort:true', await rules());
    check('… folded under "More"', await p.isHidden('#settings-openfolk-rules-list') && await p.isHidden('#settings-tasks-auto-tick'));
    await p.click('#settings-bots details.settings-more > summary');
    await p.click('#settings-openfolk-rules-list input[data-rule="aiEffort"]');
    await h.wait(100);
    check('one switched off: the list of those off goes to every machine', h.sent.filter((f) => f.type === 'settings_save' && f.settings.rulesOff?.join() === 'aiEffort').map((f) => f.machine).sort().join() === 'desk,workstation');
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', avatarModel: 'gpt-image-1', gitAutoPull: false, rulesOff: ['checkFirst'], apiKeys: { gemini: true, openai: false }, updatedAt: '2026-10-18T10:00:40Z' } });
    await h.wait(100);
    check('shown as the backend reports them', (await rules()) === 'tasksCrossTick:true,checkFirst:false,parallelWork:true,aiEffort:true', await rules());
    await p.click('#settings-ai-add');
    check('add: the form opens in the settings dialog, with its own buttons', await p.isVisible('#settings-dialog') && await p.isHidden('#settings-dialog-actions')
        && await p.evaluate(() => document.getElementById('settings-ai-form').parentElement.id === 'settings-dialog-body'));
    check('add: the form offers only the providers without a key, the first preselected', (await p.inputValue('#settings-ai-provider')) === 'openai'
        && await p.evaluate(() => [...document.querySelectorAll('#settings-ai-provider option')].filter((o) => !o.hidden && !o.value.startsWith('pm:')).map((o) => o.value).join() === 'openai,elevenlabs,inworld'));
    await p.fill('#settings-ai-key', 'sk-new');
    await p.click('#settings-ai-save');
    await h.wait(100);
    const key = h.sent.find((f) => f.type === 'settings_save' && f.apiKeys);
    check('a new key is sent, the form closes', key && key.apiKeys.openai === 'sk-new' && await p.evaluate(() => document.getElementById('settings-ai-form').hidden), key);
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', avatarModel: 'gpt-image-1', gitAutoPull: false, apiKeys: { gemini: true, openai: true, elevenlabs: true, inworld: true }, updatedAt: '2026-10-18T10:01:00Z' } });
    await h.wait(100);
    const both = await p.evaluate(() => ({
        services: [...document.querySelectorAll('#settings-tools-list li[data-provider]')].map((li) => li.dataset.provider + ': ' + li.querySelector('span').textContent),
        addable: !document.getElementById('settings-ai-add-row').hidden,
    }));
    // "Add" stays for the password managers of Tools; no key is left to add
    await p.click('#settings-ai-add');
    await h.wait(100);
    const keysLeft = await p.evaluate(() => [...document.querySelectorAll('#settings-ai-provider option')].filter((o) => !o.hidden && !o.value.startsWith('pm:')).length);
    await p.keyboard.press('Escape');
    await h.wait(100);
    check('all stored: listed with their uses, no key left to add', both.services.join('|') === 'openai: Key stored · profile pictures|gemini: Key stored · reading aloud'
        + '|elevenlabs: Key stored · not used right now|inworld: Key stored · not used right now' && both.addable && keysLeft === 0, { both, keysLeft });

    // the webhook for pushes (wish of the user, 2026-12-07): only while the repos are kept up to date, made by one machine
    check('webhook for pushes: none while the repos are not kept up to date', !(await p.isVisible('#settings-git-hook')));
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', gitAutoPull: true, apiKeys: {}, updatedAt: '2026-10-18T10:02:00Z' } });
    await h.wait(100);
    await p.click('#settings-git-hook button');
    await h.wait(100);
    const made = h.sent.filter((f) => f.type === 'git_hook');
    check('… "Create an address" asks one machine for it', made.length === 1 && made.at(0)?.action === 'create', made);
    const url = 'https://bot.example.org/hook/abcdefghijklmnopqrstuvwxyz';
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', gitAutoPull: true, gitHook: 'abcdefghijklmnopqrstuvwxyz', gitHookUrl: url, apiKeys: {}, updatedAt: '2026-10-18T10:02:30Z' } });
    await h.wait(100);
    check('… its address to copy, with the hint', (await p.inputValue('#settings-git-hook .pair-url input')) === url && ((await p.textContent('#settings-git-hook .hint')) || '').includes('push events'));
    await p.click('#settings-git-hook button.danger');
    await h.wait(100);
    check('… "Remove" asks for none', h.sent.findLast((f) => f.type === 'git_hook')?.action === 'remove');

    // settings of one machine: only once its backend reported them, changes only to that machine
    const form = () => p.evaluate(() => [...document.querySelectorAll('#settings-machines li')].map((li) => [li.querySelector('strong').textContent.toLowerCase(), Boolean(li.querySelector('.settings-machine-open'))]));
    check('no machine settings before a backend reports them', (await form()).every(([, has]) => !has), await form());
    await h.push({
        type: 'machine_settings', machine: 'desk', anthropicKey: false, shutdownMethod: 'script', offers: { shutdown: true, ide: true, terminal: false, voice: true },
        settings: { claudeAuth: 'subscription', shutdown: true, shutdownDelaySeconds: 60, afterWake: 'ifIdle', afterWakeSeconds: 300, afterWakeWaitMinutes: 60, idleMinutes: 15,
            handoverIde: true, handoverTerminal: true, voiceModel: '', voiceDevice: 'auto', voicePreload: true },
    });
    await h.wait(100);
    check('DESK has its settings, WORKSTATION not', JSON.stringify(await form()) === JSON.stringify([['desk', true], ['laptop', false], ['workstation', false]]), await form());
    // "Settings of this machine": a button in its row, the settings in the settings dialog (2026-12-10)
    await p.click('#settings-machines .settings-machine-open[data-host="desk"]');
    await h.wait(100);
    check('the machine settings open in the dialog', await p.isVisible('#settings-dialog #settings-machine-form .settings-machine'));
    const deskForm = await p.evaluate(() => {
        const d = document.querySelector('#settings-machine-form .settings-machine');
        const box = (text) => [...d.querySelectorAll('label.check')].find((l) => l.textContent.includes(text)).querySelector('input');
        return { terminal: box('terminal').checked, terminalLocked: box('terminal').disabled, ide: box('IDE').checked };
    });
    check('a target the machine does not offer is off and locked', !deskForm.terminal && deskForm.terminalLocked && deskForm.ide, deskForm);
    await p.evaluate(() => {
        const d = document.querySelector('#settings-machine-form .settings-machine');
        [...d.querySelectorAll('label.check')].find((l) => l.textContent.includes('shut down')).querySelector('input').click();
    });
    await h.wait(100);
    const machineSave = h.sent.find((f) => f.type === 'machine_settings_save');
    check('a machine change goes to that machine only', machineSave && machineSave.machine === 'desk' && machineSave.settings.shutdown === false, machineSave);

    // claude.ai connectors: no switch from a backend that does not know it, off by default, a click lets them in
    const connectorBox = () => p.evaluate(() => {
        const label = [...document.querySelectorAll('#settings-machine-form label.check')].find((l) => l.textContent.includes('connectors'));
        return label ? label.querySelector('input').checked : null;
    });
    check('older backend: no connector switch', (await connectorBox()) === null);
    await h.push({
        type: 'machine_settings', machine: 'desk', anthropicKey: false, shutdownMethod: 'script', offers: { shutdown: true, ide: true, terminal: false, voice: true },
        settings: { claudeAuth: 'subscription', shutdown: false, shutdownDelaySeconds: 60, afterWake: 'ifIdle', afterWakeSeconds: 300, afterWakeWaitMinutes: 60, idleMinutes: 15,
            handoverIde: true, handoverTerminal: true, voiceModel: '', voiceDevice: 'auto', voicePreload: true, claudeAiConnectors: false },
    });
    await h.wait(100);
    check('connector switch shown, off', (await connectorBox()) === false);
    await p.evaluate(() => [...document.querySelectorAll('#settings-machine-form label.check')].find((l) => l.textContent.includes('connectors')).querySelector('input').click());
    await h.wait(100);
    const connectorSave = h.sent.findLast((f) => f.type === 'machine_settings_save');
    check('switching connectors on goes to that machine', connectorSave?.machine === 'desk' && connectorSave.settings.claudeAiConnectors === true, connectorSave);

    // the IDE "Open in the IDE" opens: a choice from a backend that knows it, locked when the .env sets its own command
    const ideSelect = () => p.evaluate(() => {
        const label = [...document.querySelectorAll('#settings-machine-form label')].find((l) => l.querySelector('select') && l.firstChild.firstChild?.textContent === 'IDE');
        const s = label && label.querySelector('select');
        return s ? { value: s.value, options: [...s.options].map((o) => o.textContent), disabled: s.disabled, hint: label.nextElementSibling?.classList.contains('hint') ? label.nextElementSibling.textContent : '' } : null;
    });
    check('older backend: no IDE choice', (await ideSelect()) === null);
    const withIde = { claudeAuth: 'subscription', shutdown: false, shutdownDelaySeconds: 60, afterWake: 'ifIdle', afterWakeSeconds: 300, afterWakeWaitMinutes: 60, idleMinutes: 15,
        handoverIde: true, handoverTerminal: true, handoverIdeApp: 'vscode', voiceModel: '', voiceDevice: 'auto', voicePreload: true, claudeAiConnectors: false };
    await h.push({ type: 'machine_settings', machine: 'desk', anthropicKey: false, shutdownMethod: 'script', offers: { shutdown: true, ide: true, terminal: false, voice: true, ideFromEnv: false }, settings: withIde });
    await h.wait(100);
    let ide = await ideSelect();
    check('the IDE choice: VS Code and the forks, VS Code chosen', ide && ide.value === 'vscode' && !ide.disabled && ide.options.join('|') === 'VS Code|Cursor|Windsurf|VS Code Insiders|VSCodium' && !ide.hint, ide);
    await p.evaluate(() => {
        const s = [...document.querySelectorAll('#settings-machine-form label')].find((l) => l.querySelector('select') && l.firstChild.firstChild?.textContent === 'IDE').querySelector('select');
        s.value = 'cursor';
        s.dispatchEvent(new Event('change'));
    });
    await h.wait(100);
    const ideSave = h.sent.findLast((f) => f.type === 'machine_settings_save');
    check('choosing Cursor goes to that machine', ideSave?.machine === 'desk' && ideSave.settings.handoverIdeApp === 'cursor', ideSave);
    await h.push({ type: 'machine_settings', machine: 'desk', anthropicKey: false, shutdownMethod: 'script', offers: { shutdown: true, ide: true, terminal: false, voice: true, ideFromEnv: true }, settings: { ...withIde, handoverIdeApp: 'cursor' } });
    await h.wait(100);
    ide = await ideSelect();
    check('an own command in the .env: the choice is locked with the reason', ide && ide.value === 'cursor' && ide.disabled && ide.hint.includes('HANDOVER_IDE'), ide);

    // voice messages not set up: the button asks exactly this machine
    await h.push({
        type: 'machine_settings', machine: 'desk', anthropicKey: false, gitPushToken: false, shutdownMethod: 'script', voice: { state: 'missing' },
        offers: { shutdown: true, ide: true, terminal: false, voice: true },
        settings: { claudeAuth: 'subscription', shutdown: false, shutdownDelaySeconds: 60, afterWake: 'ifIdle', afterWakeSeconds: 300, afterWakeWaitMinutes: 60, idleMinutes: 15,
            handoverIde: true, handoverTerminal: true, voiceModel: '', voiceDevice: 'auto', voicePreload: true, gitPushUser: '', gitPushHost: '' },
    });
    await h.wait(100);
    await p.click('#settings-machine-form .settings-voice-setup button');
    await h.wait(100);
    const setup = h.sent.find((f) => f.type === 'voice_setup');
    check('voice setup goes to that machine', setup && setup.machine === 'desk', setup);
    await h.push({ type: 'machine_settings', machine: 'desk', anthropicKey: false, gitPushToken: true, shutdownMethod: 'script', voice: { state: 'failed', detail: 'no_python' },
        offers: { shutdown: true, ide: true, terminal: false, voice: true },
        settings: { claudeAuth: 'subscription', shutdown: false, shutdownDelaySeconds: 60, afterWake: 'ifIdle', afterWakeSeconds: 300, afterWakeWaitMinutes: 60, idleMinutes: 15,
            handoverIde: true, handoverTerminal: true, voiceModel: '', voiceDevice: 'auto', voicePreload: true, gitPushUser: 'bot', gitPushHost: 'git.example.test' } });
    await h.wait(100);
    const after = await p.evaluate(() => ({
        voice: document.querySelector('#settings-machine-form .settings-voice-setup').textContent,
        git: document.querySelector('#settings-machine-form .settings-git + .hint')?.textContent || '',
    }));
    check('without Python: says what is missing, offers to try again', after.voice.includes('Python 3.9') && after.voice.includes('Try again'), after);
    // since 2026-12-17 the git sign-in belongs in the vault: a machine that still has one says so and can drop it
    check('git sign-in still on the machine: named, no fields for it', after.git.includes('git.example.test') && !(await p.locator('#settings-machine-form .settings-key').count()), after);
    await p.locator('#settings-machine-form button', { hasText: 'Remove from this machine' }).click();
    await h.wait(50);
    const dropped = h.sent.findLast((f) => f.type === 'machine_settings_save');
    check('… "Remove" clears host, user and token on that machine', dropped?.machine === 'desk' && dropped.settings.gitPushHost === '' && dropped.settings.gitPushUser === '' && dropped.gitPushToken === '', dropped);

    // The folder for bots: none from an older backend; empty shows the first allowed folder, a change goes to that machine
    const botFolder = () => p.evaluate(() => {
        const label = [...document.querySelectorAll('#settings-machine-form label')].find((l) => l.querySelector('span')?.textContent === 'Folder');
        return label ? { value: label.querySelector('input').value, placeholder: label.querySelector('input').placeholder } : null;
    });
    check('older backend: no folder for bots', (await botFolder()) === null);
    await h.push({ type: 'machine_settings', machine: 'desk', anthropicKey: false, gitPushToken: true, shutdownMethod: 'script', roots: ['D:/work', 'E:/more'],
        offers: { shutdown: true, ide: true, terminal: false, voice: true },
        settings: { claudeAuth: 'subscription', shutdown: false, shutdownDelaySeconds: 60, afterWake: 'ifIdle', afterWakeSeconds: 300, afterWakeWaitMinutes: 60, idleMinutes: 15,
            handoverIde: true, handoverTerminal: true, voiceModel: '', voiceDevice: 'auto', voicePreload: true, gitPushUser: 'bot', gitPushHost: 'git.example.com', botFolder: '' } });
    await h.wait(100);
    const folderShown = await botFolder();
    check('folder for bots: empty, the first allowed folder as placeholder', folderShown?.value === '' && folderShown.placeholder === 'D:/work', folderShown);
    await p.evaluate(() => {
        const input = [...document.querySelectorAll('#settings-machine-form label')].find((l) => l.querySelector('span')?.textContent === 'Folder').querySelector('input');
        input.value = 'D:/work/OpenFolk';
        input.dispatchEvent(new Event('change'));
    });
    await h.wait(50);
    const folderSaved = h.sent.findLast((f) => f.type === 'machine_settings_save' && f.settings && 'botFolder' in f.settings);
    check('folder for bots goes to that machine', folderSaved?.machine === 'desk' && folderSaved.settings.botFolder === 'D:/work/OpenFolk', folderSaved);
    const roots = await p.locator('#settings-machine-form .settings-roots code').allTextContents();
    check('the allowed folders are listed above the default folder', roots.join() === 'D:/work,E:/more', roots);
    // the default folder from the folder picker of that machine (#62)
    await p.locator('#settings-machine-form .settings-folder button').click();
    await h.wait(50);
    const listAsked = h.sent.findLast((f) => f.type === 'folder_list');
    check('"Choose …" lists the folders of that machine', listAsked?.machine === 'desk' && await p.isVisible('#folder-picker'), listAsked);
    await h.push({ type: 'folder_listed', machine: 'desk', asked: listAsked?.folder, ok: true, folder: 'E:/more', parent: '', folders: [] });
    await h.wait(50);
    await p.click('#picker-choose');
    await h.wait(50);
    const picked = h.sent.findLast((f) => f.type === 'machine_settings_save' && f.settings && 'botFolder' in f.settings);
    check('the chosen folder is the new default folder', picked?.machine === 'desk' && picked.settings.botFolder === 'E:/more' && await p.isHidden('#folder-picker'), picked);

    // The folder for the knowledge of all bots: none from that older backend; empty = the data folder; a change goes to that machine
    check('older backend: no knowledge folder', (await p.locator('#settings-machine-form .settings-knowledge-folder').count()) === 0);
    await h.push({ type: 'machine_settings', machine: 'desk', anthropicKey: false, gitPushToken: true, shutdownMethod: 'script', roots: ['D:/work'],
        offers: { shutdown: true, ide: true, terminal: false, voice: true },
        settings: { claudeAuth: 'subscription', shutdown: false, shutdownDelaySeconds: 60, afterWake: 'ifIdle', afterWakeSeconds: 300, afterWakeWaitMinutes: 60, idleMinutes: 15,
            handoverIde: true, handoverTerminal: true, voiceModel: '', voiceDevice: 'auto', voicePreload: true, gitPushUser: '', gitPushHost: '', botFolder: '', knowledgeFolder: '' } });
    await h.wait(100);
    const kInput = p.locator('#settings-machine-form .settings-knowledge-folder input');
    check('knowledge folder: empty, the data folder named as placeholder', (await kInput.inputValue()) === '' && (await kInput.getAttribute('placeholder')) === 'Data folder of OpenFolk');
    await kInput.fill('D:/work');
    await kInput.dispatchEvent('change');
    await h.wait(50);
    const kSaved = h.sent.findLast((f) => f.type === 'machine_settings_save' && f.settings && 'knowledgeFolder' in f.settings);
    check('knowledge folder goes to that machine', kSaved?.machine === 'desk' && kSaved.settings.knowledgeFolder === 'D:/work', kSaved);

    // The documents folder: none from that older backend; its texts in the open, a change goes to that machine, a folder gone is said
    check('older backend: no documents folder', (await p.locator('#settings-machine-form .settings-documents-folder').count()) === 0);
    const withDocuments = (documentsFolder, documents) => h.push({ type: 'machine_settings', machine: 'desk', anthropicKey: false, gitPushToken: true, shutdownMethod: 'script', roots: ['D:/work'], documents,
        offers: { shutdown: true, ide: true, terminal: false, voice: true },
        settings: { claudeAuth: 'subscription', shutdown: false, shutdownDelaySeconds: 60, afterWake: 'ifIdle', afterWakeSeconds: 300, afterWakeWaitMinutes: 60, idleMinutes: 15,
            handoverIde: true, handoverTerminal: true, voiceModel: '', voiceDevice: 'auto', voicePreload: true, gitPushUser: '', gitPushHost: '', botFolder: '', documentsFolder } });
    await withDocuments('', 'none');
    await h.wait(100);
    const dForm = await p.textContent('#settings-machine-form');
    check('documents folder: what a safe cloud drive has, and where read documents go', dForm.includes('two-factor sign-in') && dForm.includes('data processing agreement') && dForm.includes('go to its AI provider'));
    const dInput = p.locator('#settings-machine-form .settings-documents-folder input');
    await dInput.fill('D:/Cloud');
    await dInput.dispatchEvent('change');
    await h.wait(50);
    const dSaved = h.sent.findLast((f) => f.type === 'machine_settings_save' && f.settings && 'documentsFolder' in f.settings);
    check('documents folder goes to that machine', dSaved?.machine === 'desk' && dSaved.settings.documentsFolder === 'D:/Cloud', dSaved);
    await withDocuments('D:/Cloud', 'ready');
    await h.wait(100);
    check('documents folder there: no warning', (await p.locator('.settings-documents-gone').count()) === 0);
    await withDocuments('D:/Cloud', 'missing');
    await h.wait(100);
    check('documents folder gone: said, with what to look at', (await p.textContent('.settings-documents-gone')).includes('D:/Cloud cannot be reached'));

    // The setup loads the speech model as a step of its own, with its size
    await h.push({ type: 'machine_settings', machine: 'desk', anthropicKey: false, gitPushToken: true, shutdownMethod: 'script', voice: { state: 'installing', detail: 'model:large-v3-turbo' },
        offers: { shutdown: true, ide: true, terminal: false, voice: true },
        settings: { claudeAuth: 'subscription', shutdown: false, shutdownDelaySeconds: 60, afterWake: 'ifIdle', afterWakeSeconds: 300, afterWakeWaitMinutes: 60, idleMinutes: 15,
            handoverIde: true, handoverTerminal: true, voiceModel: '', voiceDevice: 'auto', voicePreload: true, gitPushUser: 'bot', gitPushHost: 'git.example.com' } });
    await h.wait(100);
    const loading = await p.textContent('#settings-machine-form .settings-voice-setup');
    check('voice setup: the speech model is loading, with its size, no button meanwhile', loading.includes('large-turbo') && !loading.includes('v3') && loading.includes('1.6 GB')
        && !(await p.locator('#settings-machine-form .settings-voice-setup button').count()), loading);

    // browser automation under "Browser" (wish of the user, 2026-12-06): set up like the voice messages, for that machine
    const withBrowser = (browserAutomation, botBrowser, botBrowserHidden = undefined) => h.push({ type: 'machine_settings', machine: 'desk', anthropicKey: false, gitPushToken: true, shutdownMethod: 'script',
        voice: { state: 'ready', speech: true }, browserAutomation, offers: { shutdown: true, ide: true, terminal: false, voice: true, browser: true },
        settings: { claudeAuth: 'subscription', shutdown: false, shutdownDelaySeconds: 60, afterWake: 'ifIdle', afterWakeSeconds: 300, afterWakeWaitMinutes: 60, idleMinutes: 15,
            handoverIde: true, handoverTerminal: true, voiceModel: '', voiceDevice: 'auto', voicePreload: true, gitPushUser: 'bot', gitPushHost: 'git.example.com', botBrowser, botBrowserHidden } });
    const automation = () => p.evaluate(() => {
        const box = document.querySelector('#settings-machine-form .settings-automation');
        // what it brings is the heading's tooltip (wish of the user, 2026-12-10), the line only says the state
        return box ? { text: box.textContent, tip: /** @type {HTMLElement} */ (box.querySelector('h5'))?.dataset.tip || '', buttons: [...box.querySelectorAll('button')].map((b) => b.textContent) } : null;
    });
    await withBrowser({ state: 'missing' }, true);
    await h.wait(100);
    const missing = await automation();
    check('browser automation not set up: says what it brings, the button', missing?.text.includes('Browser automation') && missing.text.includes('Not set up') && missing.tip.includes('Chrome DevTools')
        && JSON.stringify(missing.buttons) === '["Set up browser automation"]', missing);
    await p.click('#settings-machine-form .settings-automation button');
    await h.wait(100);
    const autoSetup = h.sent.filter((f) => f.type === 'browser_automation_setup');
    check('… the setup goes to that machine', autoSetup.length === 1 && autoSetup[0].machine === 'desk', autoSetup);
    await withBrowser({ state: 'installing' }, true);
    await h.wait(100);
    check('… while it installs: no button', (await automation())?.buttons.length === 0, await automation());
    await withBrowser({ state: 'ready', versions: { playwright: '0.0.86', devtools: '1.15.0' } }, false);
    await h.wait(100);
    const ready = await automation();
    check('set up: the versions, "Update", and a note while the bots’ browser is off', ready?.text.includes('Playwright 0.0.86') && ready.text.includes('Chrome DevTools 1.15.0')
        && JSON.stringify(ready.buttons) === '["Update"]' && ready.text.includes('Takes effect once'), ready);
    // without a window (#120): a switch under the browser, locked while the bots' browser is off
    const hiddenBox = () => p.evaluate(() => {
        const label = [...document.querySelectorAll('#settings-machine-form label.check')].find((l) => l.textContent.includes('without a window'));
        const box = /** @type {HTMLInputElement | null} */ (label?.querySelector('input') ?? null);
        return box ? { checked: box.checked, disabled: box.disabled } : null;
    });
    check('an older backend without it: no switch "without a window"', (await hiddenBox()) === null, await hiddenBox());
    await withBrowser({ state: 'ready', versions: { playwright: '0.0.86', devtools: '1.15.0' } }, false, false);
    await h.wait(100);
    check('… with the bots’ browser off: shown but locked', JSON.stringify(await hiddenBox()) === JSON.stringify({ checked: false, disabled: true }), await hiddenBox());
    await withBrowser({ state: 'ready', versions: { playwright: '0.0.86', devtools: '1.15.0' } }, true, false);
    await h.wait(100);
    const before = h.sent.length;
    await p.locator('#settings-machine-form label.check', { hasText: 'without a window' }).click();
    await h.wait(300);
    const hiddenSave = h.sent.slice(before).filter((f) => f.type === 'machine_settings_save');
    check('… on: the click saves it for that machine', hiddenSave.some((f) => f.settings?.botBrowserHidden === true && f.machine === 'desk'), hiddenSave);
    await withBrowser({ state: 'failed', detail: 'no_npm' }, true);
    await h.wait(100);
    const noNpm = await automation();
    check('without npm: says what is missing, offers to try again', noNpm?.text.includes('Node.js with npm') && noNpm.buttons.includes('Try again'), noNpm);

    await p.click('#settings-dialog-actions [data-close]');
    await h.wait(100);

    // machines joined by invitation (main account): the relay is asked when the page opens
    check('the relay is asked for the joined machines', h.sent.some((f) => f.type === 'machine_tokens'));
    check('no "Add machine" before the relay answered (another account, an older relay)', !(await p.isVisible('#machine-add')));
    await h.push({ type: 'machine_tokens', list: [{ machine: 'workstation', created: '2026-10-18T10:00:00Z' }] });
    await h.wait(100);
    check('main account: "Add machine"', await p.isVisible('#machine-add'));
    const joinedRow = await p.evaluate(() => [...document.querySelectorAll('#settings-machines li')]
        .map((li) => [li.querySelector('strong').textContent.toLowerCase(), Boolean(li.querySelector('.settings-machine-joined button'))]));
    check('"Log out" only at the joined machine', JSON.stringify(joinedRow) === JSON.stringify([['desk', false], ['laptop', false], ['workstation', true]]), joinedRow);
    await p.click('#machine-add');
    await h.wait(50);
    const ask = h.sent.find((f) => f.type === 'machine_join_link');
    check('the invitation comes from a backend that is awake (it has the key)', ask && ['desk', 'workstation'].includes(ask.machine), ask);
    await h.push({ type: 'machine_join_link', machine: ask?.machine, url: 'https://test.local/#join=abc&e2e=key', command: 'npm run join -- "https://test.local/#join=abc&e2e=key"',
        expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(), e2e: true });
    await h.wait(50);
    const joinFields = await p.$$eval('#machine-join input', (l) => l.map((i) => i.value));
    check('the link for the desktop app first, then the command, in the settings dialog', JSON.stringify(joinFields) === JSON.stringify(['https://test.local/#join=abc&e2e=key', 'npm run join -- "https://test.local/#join=abc&e2e=key"'])
        && await p.isVisible('#settings-dialog') && (await p.textContent('#settings-dialog-title')) === 'Add machine', joinFields);
    const joinButtons = await p.$$eval('#machine-join button', (l) => l.map((b) => b.textContent));
    check('"Copy link" and "Copy command"', joinButtons.join() === 'Copy link,Copy command', joinButtons);
    await p.click('#settings-dialog-actions [data-close]');
    await h.wait(50);
    check('closed: the box is back in the machines block', await p.isHidden('#settings-dialog') && await p.evaluate(() => document.getElementById('machine-join').hidden && document.getElementById('machine-join').parentElement.id !== 'settings-dialog-body'));
    await p.click('#settings-machines .settings-machine-joined button');
    await h.wait(50);
    const removal = h.sent.find((f) => f.type === 'machine_token_remove');
    check('log out after asking: to the relay, for that machine', removal && removal.machine === 'workstation' && dialog.includes('WORKSTATION'), [removal, dialog]);

    // appearance
    await p.selectOption('#settings-theme', 'dark');
    check('appearance dark', (await p.evaluate(() => document.documentElement.dataset.theme)) === 'dark');
    await p.selectOption('#settings-theme', 'auto');
    check('appearance automatic', (await p.evaluate(() => document.documentElement.dataset.theme)) === undefined);

    // notifications, devices and accounts are blocks of the settings, without pages of their own
    check('notifications and devices: blocks of the settings', await p.isVisible('#settings #settings-push #push-kinds') && await p.isVisible('#settings #settings-devices #device-list'));
    check('opening the settings loads the devices block', h.sent.some((f) => f.type === 'devices') && h.sent.some((f) => f.type === 'totp_status'));
}
