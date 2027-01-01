// Routines on the bot's page: a row each with when in words, next run and a switch active/paused; opened, the
// instruction, run now, edit, edit in chat and the last runs with status, reason and a jump to the chat. In German too.
import { bot } from './harness.mjs';

const day = (offset, hour, minute = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    d.setHours(hour, minute, 0, 0);
    return d.toISOString();
};
const routine = (id, name, cron, extra = {}) => ({ id, botId: 'anna', name, cron, prompt: `Instruction of ${name}.`, enabled: true, updatedAt: day(-5, 9), ...extra });

const ROUTINES = [
    routine('r1', 'Report', '0 8 * * 1-5', {
        prompt: 'Summarize the inbox.\nOnly what matters.', nextRun: day(1, 8), lastRun: day(-1, 8), lastStatus: 'ok',
        runs: [
            { start: day(-1, 8), end: new Date(new Date(day(-1, 8)).getTime() + 45_000).toISOString(), status: 'ok', entryId: 'e-answer', model: 'sonnet', usage: { inputTokens: 12000, outputTokens: 800, costUsd: 0.04 } },
            { start: day(-2, 8), end: day(-2, 8, 1), status: 'error', error: 'The machine OFFICE is asleep.', entryId: 'e-prompt' },
            { start: day(-3, 8), status: 'running' },
        ],
    }),
    routine('r2', 'Backup', '0 */2 * * *', { enabled: false, wake: true }),
    routine('r3', 'Half past', '30 * * * *'),
    routine('r4', 'Office hours', '*/15 9-17 * * 1-5'),
    routine('r5', 'Rent', '0 9 1 * *'),
    routine('r6', 'Weekend', '0 10 * * 6,0'),
    routine('r7', 'Gym', '0 7 * * 1,3,5', {
        catchUp: true, retry: true,
        runs: [
            { start: day(-1, 9), end: day(-1, 9, 1), status: 'ok', dueAt: day(-1, 6, 30), retry: true },
            { start: day(-2, 6, 30), end: day(-2, 6, 30), status: 'missed', missed: 3 },
        ],
    }),
    routine('r8', 'Odd', '5 4 1-3 */2 *'),
    routine('r9', 'Other bot', '0 8 * * *', { botId: 'bert' }),
];

async function open(h) {
    await h.page.evaluate(() => openInfo('anna'));
    await h.wait(300);
}

/** Taps a routine's card: its page opens. */
async function openCard(p, name) {
    const card = p.locator('#info-routines li.routine', { hasText: name });
    // past the first three the list folds: "Show more" first
    if (await card.isHidden()) await p.click('#info-routines + .list-more');
    await card.locator('.r-text').click();
    await p.waitForSelector('#detail-dialog:not([hidden])');
}
const rows = (p) => p.evaluate(() => [...document.querySelectorAll('#info-routines li.routine')].map((l) => l.querySelector('.r-text').textContent));

export default async function ({ start, check }) {
    let routines = structuredClone(ROUTINES);
    const h = await start({
        bots: [bot('anna', 'Anna'), bot('bert', 'Bert')],
        history: {
            anna: [
                { id: 'e-prompt', role: 'user', from: 'routine:Report', text: 'Summarize the inbox.', ts: day(-1, 8) },
                { id: 'e-answer', role: 'assistant', botId: 'anna', text: 'All quiet in the inbox.', ts: day(-1, 8, 1) },
            ],
        },
        onSend: async (f, push) => {
            if (f.type === 'bot_info') await push({ type: 'bot_info', machine: 'desk', botId: f.botId, info: { skills: [], claudeMd: '', knowledge: [], routines: [], messages: 2 } });
            if (f.type === 'routines') await push({ type: 'routines', machine: 'desk', routines });
            if (f.type === 'routine_save') {
                routines = routines.map((r) => (r.id === f.routine.id ? { ...r, ...f.routine } : r));
                await push({ type: 'routines', machine: 'desk', routines });
            }
        },
    });
    const p = h.page;

    await open(h);
    check('the page asks for the list with the next runs as of now', h.sent.some((f) => f.type === 'routines'));
    const list = await rows(p);
    check('a row per routine of this bot only', list.length === 8 && !list.some((r) => r.includes('Other bot')), list);
    const tomorrow = new Date(day(1, 8)).toLocaleString('en-US', { weekday: 'short' });
    // ordered by the next run by default: the one with a next run first, the others by name (routines-sort covers it)
    const of = (name) => list.find((r) => r.startsWith(name)) || '';
    check('when in words, next run and last run', list[0].startsWith('Report') && list[0].includes('weekdays 8:00 · next ') && list[0].includes(tomorrow) && list[0].includes('last '), list[0]);
    check('a paused one says so instead of a next run', list[1].startsWith('Backup') && list[1].includes('every 2 hours · paused') && !list[1].includes('next'), list[1]);
    check('hourly at a minute', of('Half past').includes('hourly at :30'), list);
    check('every 15 minutes on weekdays within hours', of('Office hours').includes('weekdays, every 15 minutes between 9:00 and 17:00'), list);
    check('monthly', of('Rent').includes('monthly on day 1, 9:00'), list);
    check('weekends', of('Weekend').includes('weekends 10:00'), list);
    check('a list of weekdays', of('Gym').includes('Mon, Wed, Fri 7:00'), list);
    check('anything else stays the cron expression', of('Odd').includes('5 4 1-3 */2 *'), list);
    const switches = await p.$$eval('#info-routines input.switch', (k) => k.map((x) => `${x.checked}:${x.getAttribute('role')}`));
    check('a switch per row, on for active, off for paused', switches[0] === 'true:switch' && switches[1] === 'false:switch', switches);
    check('cards show no details, the page of one is closed', (await p.locator('#info-routines .r-body').count()) === 0 && await p.isHidden('#detail-dialog'));

    // the switch resumes the paused one: the whole routine goes out with enabled
    await p.locator('#info-routines li.routine', { hasText: 'Backup' }).locator('input.switch').click();
    await h.wait(200);
    const resumed = h.sent.findLast((f) => f.type === 'routine_save');
    check('resuming sends the routine with enabled, the rest unchanged', resumed && resumed.routine.id === 'r2' && resumed.routine.enabled === true && resumed.routine.cron === '0 */2 * * *'
        && resumed.routine.prompt === 'Instruction of Backup.' && resumed.routine.wake === true && resumed.routine.botId === 'anna', resumed);
    check('the row shows it active after the answer', (await p.locator('#info-routines li.routine', { hasText: 'Backup' }).getAttribute('class')).includes('off') === false);
    await p.locator('#info-routines li.routine', { hasText: 'Backup' }).locator('input.switch').click();
    await h.wait(200);
    check('and pauses it again', h.sent.findLast((f) => f.type === 'routine_save').routine.enabled === false);

    // a tap on the card opens its page: instruction, actions, last runs, Delete with what it means
    await openCard(p, 'Report');
    const body = p.locator('#detail-dialog .r-body');
    check('the page: the name and when', (await p.textContent('#detail-title')) === 'Report' && (await p.textContent('#detail-sub')).includes('weekdays 8:00'));
    const del = p.locator('#detail-delete');
    check('Delete says in its tooltip what it means', await del.isVisible() && (await del.getAttribute('title')).includes('never runs again'), await del.getAttribute('title'));
    check('opened: the instruction as written', (await body.locator('.r-prompt').textContent()) === 'Summarize the inbox.\nOnly what matters.');
    const runs = await body.locator('.r-run').evaluateAll((k) => k.map((x) => ({
        status: x.querySelector('.r-status').textContent, took: x.querySelector('.r-took').textContent,
        error: x.querySelector('.r-error')?.textContent ?? '', jump: !!x.querySelector('button'), cost: x.querySelector('.r-cost')?.textContent ?? '',
    })));
    check('a run shows its model, tokens and cost; one that reported none nothing', runs[0].cost === 'Sonnet · 12.0k in / 800 out · US$ 0.04' && runs[1].cost === '', runs[0]);
    check('runs newest first with status and duration', runs.length === 3 && runs[0].status === 'ok' && runs[0].took === '45.0 s' && runs[1].status === 'error' && runs[2].status === 'running' && runs[2].took === '', runs);
    check('the reason of a failed run', runs[1].error === 'The machine OFFICE is asleep.', runs[1]);
    check('a jump where the run names an entry', runs[0].jump && runs[1].jump && !runs[2].jump, runs);
    await p.click('#detail-dialog .actions button[data-action=run]');
    await h.wait(100);
    check('run now', h.sent.findLast((f) => f.type === 'routine_run')?.id === 'r1');
    await p.click('#detail-dialog [data-close]');
    await openCard(p, 'Half past');
    check('a routine without runs says so', (await body.locator('.hint').textContent()) === 'No runs yet.');
    await h.push({ type: 'routines', machine: 'desk', routines });
    await h.wait(100);
    check('the page stays open when the list comes again', await p.isVisible('#detail-dialog') && (await p.textContent('#detail-title')) === 'Half past');
    await p.keyboard.press('Escape');
    check('Escape closes the page, the bot\'s page stays', await p.isHidden('#detail-dialog') && await p.isVisible('#info'));
    await openCard(p, 'Report');
    // the jump to the answer: the page gives way to the chat, which loads far enough back
    await body.locator('.r-run').first().locator('button').click();
    await h.wait(400);
    const history = h.sent.findLast((f) => f.type === 'history');
    check('jump: the bot\'s chat opens with the history to the answer', !(await p.isVisible('#info')) && (await p.evaluate(() => window.activePane().chatId)) === 'anna'
        && history?.chatId === 'anna' && history.limit === 5000, history);

    // edit in chat: the composer of the bot's chat gets the start of the request
    await open(h);
    await openCard(p, 'Report');
    await body.locator('button[data-action=chat]').click();
    await h.wait(300);
    const composer = () => p.evaluate(() => window.activePane().el.text.value);
    check('edit in chat: the chat with the request started in the composer', !(await p.isVisible('#info')) && (await composer()) === 'Change the routine “Report”: ', await composer());
    // a draft stays, the request follows on a line of its own
    await p.evaluate(() => { window.activePane().el.text.value = 'A draft'; });
    await open(h);
    await openCard(p, 'Report');
    await body.locator('button[data-action=chat]').click();
    await h.wait(300);
    check('a draft stays in front', (await composer()) === 'A draft\nChange the routine “Report”: ', await composer());

    // a routine from the folder's routines.md that waits for approval: marked, its page with the reason and "Approve" instead of "Run now"
    routines = [...routines, { id: 'r9', botId: 'anna', name: 'From the file', cron: '0 6 * * *', prompt: 'New.', enabled: true, check: 'git status', pending: 'check', updatedAt: '' }];
    await open(h);
    await h.wait(200);
    const waiting = p.locator('#info-routines li.routine', { hasText: 'From the file' });
    check('waiting: shown as such, marked, greyed', (await waiting.textContent()).includes('waits for approval') && /\bpending\b/.test(await waiting.getAttribute('class')) && /\boff\b/.test(await waiting.getAttribute('class')));
    await openCard(p, 'From the file');
    check('waiting: says why, no "Run now"', (await body.locator('.r-pending').textContent()).includes('check of this routine was changed') && (await p.locator('#detail-dialog button[data-action=run]').count()) === 0);
    await p.click('#detail-dialog .actions button[data-action=approve]');
    await h.wait(100);
    check('"Approve" sends routine_approve', h.sent.findLast((f) => f.type === 'routine_approve')?.id === 'r9');

    // edit opens the editor
    await p.keyboard.press('Escape');
    await open(h);
    await openCard(p, 'Report');
    await body.locator('button[data-action=edit]').click();
    await h.wait(100);
    check('edit opens the routine editor', await p.isVisible('#routine-editor') && (await p.inputValue('#routine-name')) === 'Report');
    const choices = await p.$$eval('#routine-model option', (o) => o.map((x) => `${x.value}=${x.textContent}`));
    check('the model: "as the bot" first, then the models of its engine only', choices[0].startsWith('=As the bot') && choices.includes('haiku=Haiku') && choices.includes('sonnet=Sonnet')
        && !choices.some((c) => c.startsWith('codex')) && (await p.inputValue('#routine-model')) === '', choices);
    await p.selectOption('#routine-model', 'haiku');
    await h.wait(200);
    check('choosing one saves it with the routine', h.sent.findLast((f) => f.type === 'routine_save')?.routine.model === 'haiku', h.sent.findLast((f) => f.type === 'routine_save'));
    check('with a model: "back to the bot\'s model" shows, on by default', await p.isVisible('#routine-model-back') && await p.isChecked('#routine-model-back')
        && h.sent.findLast((f) => f.type === 'routine_save')?.routine.keepModel === false);
    await p.uncheck('#routine-model-back');
    await h.wait(1000);
    check('switched off it is saved', h.sent.findLast((f) => f.type === 'routine_save')?.routine.keepModel === true);
    await p.check('#routine-model-back');
    await p.selectOption('#routine-model', '');
    await h.wait(200);
    check('"as the bot" sends "" to clear it', h.sent.findLast((f) => f.type === 'routine_save')?.routine.model === '');
    check('… and hides "back to the bot\'s model"', !(await p.isVisible('#routine-model-back')));
    // the trigger of the subscription's limit: chosen in the editor, saved with the routine, removed with null
    check('trigger: none by default', (await p.inputValue('#routine-trigger')) === '');
    await p.selectOption('#routine-trigger', 'claude-reset');
    await h.wait(200);
    const withTrigger = h.sent.findLast((f) => f.type === 'routine_save')?.routine;
    check('trigger: saved with the routine', withTrigger?.trigger?.engine === 'claude' && withTrigger.trigger.event === 'reset', withTrigger);
    await p.selectOption('#routine-trigger', '');
    await h.wait(200);
    check('trigger: "None" sends null', h.sent.findLast((f) => f.type === 'routine_save')?.routine.trigger === null);
    // only the command: offered with a command, then the job may stay empty and is what happens on a failure
    check('"only the command" hidden without a command', await p.isHidden('#routine-command-field'));
    await p.fill('#routine-check', 'node backup.mjs');
    check('… shown with one', await p.isVisible('#routine-command-field'));
    await p.check('#routine-command-only');
    await p.fill('#routine-prompt', '');
    await h.wait(1000);
    const commandOnly = h.sent.findLast((f) => f.type === 'routine_save')?.routine;
    check('only the command: saved without a job', commandOnly?.commandOnly === true && commandOnly.prompt === '' && commandOnly.check === 'node backup.mjs', commandOnly);
    check('… the job is labelled as what happens on a failure', (await p.locator('#routine-prompt').evaluate((x) => x.parentElement?.querySelector('span')?.textContent ?? '')).includes('fails'));
    // the check's credentials: all of the bot, or only the ticked ones of the vault and the folder's .env
    check('credentials of the check: all by default', await p.isVisible('#routine-vault-field') && await p.inputValue('#routine-vault') === 'all' && await p.isHidden('#routine-vault-list') && commandOnly.checkVault === null, commandOnly.checkVault);
    const entry = (id, name, bots) => ({ id, name, note: '', bots, createdAt: '', updatedAt: '' });
    await h.push({ type: 'vault', entries: [entry('v1', 'SHOP_KEY', null), entry('v2', 'MAIL_KEY', ['anna']), entry('v3', 'FOREIGN_KEY', ['bert'])] });
    await p.selectOption('#routine-vault', 'some');
    await h.wait(300);
    const asked = h.sent.findLast((f) => f.type === 'vault_folder');
    check('… only chosen ones: the folder of the bot is asked for its variables', asked?.botId === 'anna', asked);
    const folder = await p.evaluate(() => state.bots.find((b) => b.id === 'anna').folder);
    await h.push({ type: 'vault_folder', botId: 'anna', folder, exists: true, vars: [{ name: 'DB_PASSWORD', secret: true }, { name: 'PATH', secret: false, reserved: true }] });
    await h.wait(200);
    const names = await p.locator('#routine-vault-list input').evaluateAll((l) => l.map((x) => x.value));
    check('… to tick: what the bot has, nothing of another bot and nothing reserved', names.join() === 'DB_PASSWORD,MAIL_KEY,SHOP_KEY', names);
    await p.check('#routine-vault-list input[value=SHOP_KEY]');
    await h.wait(1000);
    check('… the ticked one is saved with the routine', h.sent.findLast((f) => f.type === 'routine_save')?.routine.checkVault?.join() === 'SHOP_KEY', h.sent.findLast((f) => f.type === 'routine_save')?.routine.checkVault);
    await p.selectOption('#routine-vault', 'all');
    await h.wait(1000);
    check('… and "All" takes the limit away', h.sent.findLast((f) => f.type === 'routine_save')?.routine.checkVault === null);
    // the result's address: sent with the routine, refused when it is no web address
    await p.fill('#routine-result-url', 'ftp://x');
    await h.wait(1000);
    check('a result address that is no web address: the editor says so', (await p.textContent('#routine-error')).includes('https://'));
    await p.fill('#routine-result-url', 'https://n8n.example/webhook/done');
    await h.wait(1000);
    check('the result address is saved with the routine', h.sent.findLast((f) => f.type === 'routine_save')?.routine.resultUrl === 'https://n8n.example/webhook/done');
    // missed and failed runs: both off for a routine that does not ask for them, sent with it
    check('make up for a missed run, try again: off by default', !(await p.isChecked('#routine-catch-up')) && !(await p.isChecked('#routine-retry')));
    await p.check('#routine-catch-up');
    await p.check('#routine-retry');
    await h.wait(1000);
    const both = h.sent.findLast((f) => f.type === 'routine_save')?.routine;
    check('both are saved with the routine', both?.catchUp === true && both.retry === true, both);
    await p.keyboard.press('Escape');
    await h.wait(200);
    check('closing the editor leads back to the routine\'s page', await p.isVisible('#detail-dialog') && (await p.textContent('#detail-title')) === 'Report');
    await p.keyboard.press('Escape');
    routines = [...routines, { id: 'r10', botId: 'anna', name: 'After the limit', cron: '', prompt: 'Go on.', enabled: true, trigger: { event: 'reset', engine: 'claude' }, updatedAt: '' }];
    await open(h);
    await h.wait(200);
    check('trigger: the row says when it starts', (await p.locator('#info-routines li.routine', { hasText: 'After the limit' }).textContent()).includes('When the Claude limit is reset'));
    await openCard(p, 'Gym');
    const page = await p.textContent('#detail-body');
    check('its page says that it makes up for missed runs and tries again', page.includes('Makes up for a missed run') && page.includes('Tries once more'));
    check('a run made up for, on the second try', /made up for .*6:30/.test(page) && page.includes('2nd try'), page);
    check('a missed run, with how many in a row', (await p.locator('.r-run.st-missed').textContent()).includes('missed') && page.includes('3 runs in a row'), page);
    await p.keyboard.press('Escape');
    // Delete on its page asks, then sends routine_delete and closes the page
    await openCard(p, 'After the limit');
    await p.click('#detail-delete');
    await p.click('.overlay.ask button[type=submit]');
    await h.wait(100);
    check('Delete asks, sends routine_delete, the page closes', h.sent.findLast((f) => f.type === 'routine_delete')?.id === 'r10' && await p.isHidden('#detail-dialog'));


    // German
    const de = await start({
        language: 'de', locale: 'de-DE',
        bots: [bot('anna', 'Anna')],
        onSend: async (f, push) => {
            if (f.type === 'routines') await push({ type: 'routines', machine: 'desk', routines: ROUTINES });
        },
    });
    await open(de);
    const deRows = await rows(de.page);
    const deOf = (name) => deRows.find((r) => r.startsWith(name)) || '';
    check('German: when in words, next run, paused', deOf('Report').includes('werktags 8:00 · nächster Lauf') && deOf('Backup').includes('alle 2 Stunden · pausiert')
        && deOf('Office hours').includes('werktags, alle 15 Minuten von 9 bis 17 Uhr') && deOf('Rent').includes('monatlich am 1., 9:00') && deOf('Weekend').includes('am Wochenende 10:00')
        && deOf('Gym').includes('Mo, Mi, Fr 7:00'), deRows);
    await openCard(de.page, 'Report');
    const deStatus = await de.page.locator('#detail-dialog .r-run .r-status').allTextContents();
    check('German: status words and actions', deStatus.join() === 'ok,Fehler,läuft' && (await de.page.locator('#detail-dialog button[data-action=chat]').textContent()) === 'Im Chat ändern', deStatus);
    check('German: Delete says what it means', (await de.page.getAttribute('#detail-delete', 'title')).includes('läuft danach nie wieder'));
    await de.page.locator('#detail-dialog button[data-action=chat]').click();
    await de.wait(300);
    check('German: the request in the composer', (await de.page.evaluate(() => window.activePane().el.text.value)) === 'Ändere die Routine „Report“: ');
}
