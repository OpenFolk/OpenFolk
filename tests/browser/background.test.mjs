// Background agents visible: header, status line (without stop) and chat list, as long as a task runs; the list's
// dot pulses meanwhile, and a long shell command shows short.
import { bot, onDialog } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('empty', 'Landing Lena'), bot('cloud', 'Cloud Carlo')] });
    const p = h.page;
    const task = [{ id: 't1', description: 'Cloud agent sets up deploy' }];
    const preview = (name) => p.locator('#chat-list li', { hasText: name }).locator('.last').textContent();
    await h.push({ type: 'background', machine: 'desk', botId: 'empty', tasks: task });
    await h.waitList();
    check('chat list shows the task as preview', (await preview('Landing Lena')) === 'Still running: Cloud agent sets up deploy', await preview('Landing Lena'));
    const dot = (name) => p.locator('#chat-list li', { hasText: name }).locator('.dot').getAttribute('class');
    check('the dot pulses while the task runs', (await dot('Landing Lena')).includes('thinking'), await dot('Landing Lena'));
    await h.push({ type: 'background', machine: 'desk', botId: 'cloud', tasks: [{ id: 'c1', description: 'cd /c/www/apps/openfolk && node tests/browser/run.mjs > /tmp/bt.log 2>&1; grep -v "^ok" /tmp/bt.log | tail -8' }] });
    await h.waitList();
    check('a long command: its first real step, short', (await preview('Cloud Carlo')) === 'Still running: node tests/browser/run.mjs', await preview('Cloud Carlo'));
    await h.push({ type: 'background', machine: 'desk', botId: 'cloud', tasks: [] });
    await h.waitList();
    check('done: the dot stops', !(await dot('Cloud Carlo')).includes('thinking'), await dot('Cloud Carlo'));
    check('bot is under "Running now"', (await p.locator('#chat-list li').first().textContent()) === 'Running now');
    await h.openChat('Landing Lena');
    check('chat header shows the task', (await p.locator('[data-el=chat-sub]').textContent()) === 'Still running: Cloud agent sets up deploy');
    const line = () => p.evaluate(() => { const a = document.querySelector('[data-el=working]'); return a.hidden ? '' : document.querySelector('[data-el=working-text]').textContent + (document.querySelector('[data-el=btn-stop]').hidden ? '' : ' [Stop]'); });
    check('status line calm, without the stop of a running job', (await line()) === 'Still running: Cloud agent sets up deploy', await line());
    // a long task, shortened (wish of the user, 2026-12-10): the whole of it as tooltip in list and line, a tap on the
    // line shows it there, a second tap short again
    const long = 'Wait a good 35 minutes until Skool sends the report, then summarize it';
    await h.push({ type: 'background', machine: 'desk', botId: 'empty', tasks: [{ id: 't9', description: long }] });
    await h.waitList();
    const text = () => p.textContent('[data-el=working-text]');
    check('a long task: shortened in the line, whole in its tooltip', (await text()).endsWith('…') && (await p.getAttribute('[data-el=working-text]', 'title')) === long, await text());
    check('… and in the tooltip of the list\'s preview', (await p.locator('#chat-list li', { hasText: 'Landing Lena' }).locator('.last').first().getAttribute('title')) === long);
    await p.click('[data-el=working-text]');
    await h.wait(100);
    check('a tap shows the whole task in the line', (await text()) === `Still running: ${long}`, await text());
    await p.click('[data-el=working-text]');
    await h.wait(100);
    check('a second tap: short again', (await text()).endsWith('…'), await text());
    await h.push({ type: 'background', machine: 'desk', botId: 'empty', tasks: task });
    await h.waitList();
    check('a short task cannot be tapped open', !(await p.evaluate(() => document.querySelector('[data-el=working-text]').classList.contains('expandable'))));
    // the foreground takes precedence
    await h.push({ type: 'state', machine: 'desk', botId: 'empty', state: 'thinking', chatId: 'empty', activity: 'Bash: git status' });
    await h.waitList();
    check('if the bot works in the foreground, the header shows that', (await p.locator('[data-el=chat-sub]').textContent()) === 'Bash: git status');
    await h.push({ type: 'state', machine: 'desk', botId: 'empty', state: 'idle' });
    await h.push({ type: 'background', machine: 'desk', botId: 'empty', tasks: [...task, { id: 't2', description: 'Tests running' }] });
    await h.waitList();
    // only background tasks: a stop of their own, asked first, to the machine that reported them
    check('a stop for the background tasks', await p.isVisible('[data-el=btn-stop-tasks]'));
    check('several tasks', (await line()) === 'Still running: 2 tasks, Cloud agent sets up deploy', await line());
    await onDialog(p, (d) => d.accept());
    await p.click('[data-el=btn-stop-tasks]');
    await h.wait(200);
    const stop = h.sent.findLast((f) => f.type === 'task_stop');
    check('stop: asked, then the ids of both tasks to their machine', stop?.chatId === 'empty' && stop.taskIds.join() === 't1,t2' && stop.machine === 'desk', stop);
    await h.push({ type: 'background', machine: 'desk', botId: 'empty', tasks: [] });
    await h.waitList();
    check('done: line and hint gone', (await line()) === '' && !(await p.locator('[data-el=chat-sub]').textContent()).includes('Still running'));
    await p.click('[data-el=btn-back]');
    await h.wait(200);
    check('chat list normal again', !(await preview('Landing Lena')).includes('Still running'));
}
