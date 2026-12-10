// The terminal of the column next to the chat (terminal.js): its tab between the open changes and the bot, a command
// goes to the bot's machine with the folder it ended in last, output and exit code show, stop, saved commands as chips
// that fill the field and are kept in the shared settings.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({
        online: ['desk'],
        bots: [bot('skool', 'Skool Sven', { machine: 'desk' }), bot('cloud', 'Cloud Carlo', { machine: 'desk' })],
    });
    const p = h.page;
    await p.setViewportSize({ width: 1440, height: 900 });
    await h.openChat('Skool');
    await h.wait(200);
    await p.$eval('.pane:not([hidden]) [data-el=chat-settings]', (b) => b.click());
    await h.wait(200);
    const tabs = await p.$$eval('#side-tabs [data-side]:not([hidden])', (n) => n.map((b) => b.dataset.side));
    check('the tab "Terminal" stands after the open changes, before the browser and the bot', tabs.join().includes('changes,terminal,browser,info'), tabs);

    await p.click('#side-tabs [data-side=terminal]');
    await h.wait(200);
    check('the tab opens the terminal', !(await p.evaluate(() => document.getElementById('terminal').hidden)) && (await p.textContent('#terminal .side-title')) === 'Terminal');
    const fill = await p.evaluate(() => {
        const out = document.getElementById('terminal-out').getBoundingClientRect();
        const form = document.getElementById('terminal-form').getBoundingClientRect();
        const foot = document.querySelector('#terminal .panel-foot').getBoundingClientRect();
        return { out: out.height, gap: foot.top - form.bottom };
    });
    check('the output takes the full height down to the field', fill.out > 550 && fill.gap < 30, fill);
    check('run is disabled without a command', await p.$eval('#terminal-run', (b) => b.disabled));

    await p.fill('#terminal-input', 'git status');
    await p.press('#terminal-input', 'Enter');
    await h.wait(100);
    const run = h.sent.find((f) => f.type === 'terminal_run');
    check('the command goes to the bot\'s machine', run && run.botId === 'skool' && run.command === 'git status' && run.machine === 'desk' && !run.cwd, run);
    check('while it runs: stop instead of run, the field locked', await p.isVisible('#terminal-stop') && !(await p.isVisible('#terminal-run')) && await p.$eval('#terminal-input', (i) => i.disabled));
    await h.push({ type: 'terminal_output', machine: 'desk', botId: 'skool', id: run.id, text: 'On branch main\n' });
    await h.push({ type: 'terminal_done', machine: 'desk', botId: 'skool', id: run.id, code: 2, cwd: 'C:/www/skool/lib' });
    await h.wait(100);
    const out = await p.textContent('#terminal-out');
    check('command, output and exit code show', out.includes('> git status') && out.includes('On branch main') && out.includes('Exit code 2'), out);
    check('the folder it ended in shows above the field', (await p.textContent('#terminal-cwd')) === './lib', await p.textContent('#terminal-cwd'));

    // colors as electron-builder writes them: a blue bullet, a cyan key, a color that runs on into the next chunk
    await p.fill('#terminal-input', 'npm run bundle');
    await p.press('#terminal-input', 'Enter');
    await h.wait(50);
    const bundle = h.sent.findLast((f) => f.type === 'terminal_run');
    await h.push({ type: 'terminal_output', machine: 'desk', botId: 'skool', id: bundle.id, text: '  \x1b[34m•\x1b[39m packaging  \x1b[36mplatform\x1b[39m=win32 \x1b[1;38;5;208mhot\x1b]0;title\x07' });
    await h.push({ type: 'terminal_output', machine: 'desk', botId: 'skool', id: bundle.id, text: ' still\x1b[0m plain\r\n\x1b[2K\x1b[38;2;10;20;30mrgb\x1b[m\n' });
    await h.push({ type: 'terminal_done', machine: 'desk', botId: 'skool', id: bundle.id, code: 0, cwd: 'C:/www/skool/lib' });
    await h.wait(100);
    const spans = await p.$$eval('#terminal-out .term-text', (n) => n.map((x) => [x.className.replace('term-text', '').trim(), x.dataset.color || '', x.textContent]));
    const of = (text) => spans.find((x) => x[2].includes(text)) || [];
    check('the bullet is blue, the key cyan', of('•')[0] === 'ansi-c4' && of('platform')[0] === 'ansi-c6', spans);
    check('256 colors and bold carry on into the next chunk, reset ends them', of('hot')[1] === '#ff8700' && of('hot')[0] === 'ansi-b' && of('hot')[2].includes(' still') && of('plain')[0] === '', spans);
    check('RGB colors', of('rgb')[1] === '#0a141e', spans);
    const shown = await p.textContent('#terminal-out');
    check('no escape codes, no title, no \\r in the text', !shown.includes('\x1b') && !shown.includes('\r') && !shown.includes('title') && shown.includes('plain\nrgb'), JSON.stringify(shown.slice(-120)));
    check('the colors show', await p.$eval('#terminal-out .ansi-c4', (n) => getComputedStyle(n).color !== getComputedStyle(document.getElementById('terminal-out')).color));

    await p.fill('#terminal-input', 'npm test');
    await p.click('#terminal-run');
    await h.wait(100);
    const second = h.sent.findLast((f) => f.type === 'terminal_run');
    check('the next command starts where the last one ended', second.cwd === 'C:/www/skool/lib', second);
    await p.click('#terminal-stop');
    await h.wait(100);
    check('stop goes to the machine', h.sent.some((f) => f.type === 'terminal_stop' && f.id === second.id));
    await h.push({ type: 'terminal_done', machine: 'desk', botId: 'skool', id: second.id, code: null, cwd: 'C:/www/skool/lib', stopped: true });
    await h.wait(100);
    check('stopped: said so, run comes back', (await p.textContent('#terminal-out')).includes('Stopped.') && await p.isVisible('#terminal-run'));

    // saving: per bot into the shared settings (2026-12-10), a chip above the field that fills it
    await p.fill('#terminal-input', 'git log --oneline -5');
    await p.click('#terminal-save');
    await h.wait(100);
    const save = h.sent.findLast((f) => f.type === 'settings_save');
    check('saved for this bot into the shared settings', JSON.stringify(save?.settings) === JSON.stringify({ terminalCommandsByBot: { skool: ['git log --oneline -5'] } }), save);
    check('a chip shows, saving it twice is off', (await p.$$eval('.term-chip-use', (n) => n.map((x) => x.textContent))).join() === 'git log --oneline -5' && await p.$eval('#terminal-save', (b) => b.disabled));
    await p.fill('#terminal-input', '');
    await p.click('.term-chip-use');
    check('a tap on the chip fills the field, nothing runs', (await p.inputValue('#terminal-input')) === 'git log --oneline -5' && h.sent.filter((f) => f.type === 'terminal_run').length === 3);
    await p.click('.term-chip-x');
    await h.wait(100);
    const removed = h.sent.findLast((f) => f.type === 'settings_save');
    check('× removes it', JSON.stringify(removed.settings) === '{"terminalCommandsByBot":{"skool":[]}}' && (await p.$$('.term-chip')).length === 0);

    // another bot has its own: the list saved for all bots before is its start, Skool's own (empty) list stays
    await p.evaluate(() => { state.settings = { ...state.settings, terminalCommands: ['npm test'], terminalCommandsByBot: { ...state.settings.terminalCommandsByBot, skool: ['git status'] } }; });
    await p.evaluate(async (id) => (await import('./js/terminal.js')).openTerminal(id), 'cloud');
    await h.wait(200);
    const chips = () => p.$$eval('.term-chip-use', (n) => n.map((x) => x.textContent).join());
    check('another bot: not the commands of Skool, the old list as its start', (await chips()) === 'npm test', await chips());
    await p.fill('#terminal-input', 'make');
    await p.click('#terminal-save');
    await h.wait(100);
    const own = h.sent.findLast((f) => f.type === 'settings_save');
    check('… saving starts its own list, Skool keeps its', JSON.stringify(own.settings) === JSON.stringify({ terminalCommandsByBot: { skool: ['git status'], cloud: ['npm test', 'make'] } }), own);
    await p.evaluate(async (id) => (await import('./js/terminal.js')).openTerminal(id), 'skool');
    await h.wait(200);
    check('back at Skool: its own commands', (await chips()) === 'git status', await chips());

    // a machine's refusal shows under the command
    await p.fill('#terminal-input', 'whoami');
    await p.press('#terminal-input', 'Enter');
    await h.wait(50);
    await h.push({ type: 'error', machine: 'desk', request: 'terminal_run', message: 'Only an admin runs commands on this machine.' });
    await h.wait(100);
    check('refusal in the output, run free again', (await p.textContent('#terminal-out')).includes('Only an admin runs commands') && await p.isVisible('#terminal-run'));
}
