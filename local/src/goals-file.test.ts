// Tests for the goals of a folder and the tasks that pay into them:  node local/src/goals-file.test.ts
// goals.md in German and English, numbers as people write them, the year from the quarters, unreadable values reported;
// "🎯 key" in a task's first line beside the other markers, written by the backend; and the frames: tasks_get sends the
// goals, a change of the goals.md alone is sent too, task_goals writes the marker.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-goals-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.CLAUDE_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-goals-claude-'));
process.env.MACHINE_NAME = 'workstation';
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-goals-folder-'));
process.env.ALLOWED_ROOTS = folder;
const { parseGoals, readNumber } = await import('./goals-file.ts');
const { parseTasks, setGoals, setQuadrant, tickTask } = await import('./tasks-file.ts');
const bots = await import('./bots.ts');
const { BotManager } = await import('./agent.ts');
const { checkClientFrame } = await import('./frames.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const num = (v: string) => readNumber(v)?.n ?? null;
const numbers: [string, number | null][] = [['180.000 €', 180000], ['180,000', 180000], ['1.234,5', 1234.5], ['1,234.5', 1234.5], ['12,5 %', 12.5], ['12.5', 12.5], ['0.125', 0.125],
    ['1.234.567', 1234567], ['500 000 €', 500000], ['-5', -5], ['0', 0], ['5–10', null], ['5 - 10', null], ['viel', null], ['1.2.3', null], ['ca. 5', null]];
for (const [v, want] of numbers) check(`number "${v}"`, num(v) === want, num(v));

const german = `# Ziele 2027

Einleitung.
- Soll: 99

## KI-Projekte
- Kürzel: Projekte
- Einheit: €
- Soll: 120.000
- Soll Q1: 20.000
- Soll Q2: 30.000
- Ist Q1: 9.200,50
- Ist Q2: 1.000
- Ist Q3: –
- Stand: 31.01.2027
- Notiz: Ads ab März: siehe Plan

## KI-Agenten
- **Kürzel:** Agenten
- Zählweise: Stand
- Soll Q1: 50
- Soll Q4: 100
- Ist Q1: 48
- Ist Q2: 60

## Arbeitsweise
- Kürzel: Arbeitsweise
- Richtung: höchstens
- Soll: 6 h
- Ist: 5–8

## Hinweise
- Soll: 5
`;
const g = parseGoals(german);
check('only sections with a key are goals, in the order of the file', g.map((x) => x.key).join() === 'Projekte,Agenten,Arbeitsweise', g);
check('year from the title, unit, targets, day and note', g[0].year === 2027 && g[0].unit === '€' && g[0].target === 120000 && g[0].quarters[1].target === 30000 && g[0].asOf === '2027-01-31' && g[0].note === 'Ads ab März: siehe Plan', g[0]);
check('the year adds the quarters up; "–" is no value', g[0].actual === 10200.5 && g[0].quarters[2].actual === undefined && !g[0].problems, g[0]);
check('a level: the year is the latest quarter', g[1].actual === 60 && g[1].target === 100, g[1]);
check('at most; the unit from the value; a range is reported, not guessed', g[2].atMost === true && g[2].target === 6 && g[2].unit === 'h' && g[2].actual === undefined && g[2].problems?.join() === 'Ist', g[2]);
const en = parseGoals('# Goals\r\n## SaaS\r\n- Key: SaaS\r\n- Year: 2028\r\n- Target: 1,500\r\n- Actual: 200\r\n- Actual Q1: 50\r\n- As of: 2028-02-30\r\n')[0];
check('English, Windows line ends; "Actual" outvotes the quarters; a day that does not exist is reported', en.year === 2028 && en.target === 1500 && en.actual === 200 && en.asOf === undefined && en.problems?.join() === 'As of', en);
check('a goals.md that is something else shows no goals', parseGoals('# My goals\n## Learn to cook\n- Target: 5\n').length === 0);

const one = (line: string) => parseTasks(`${line}\n`).blocks[0].tasks[0];
const all = one('- [ ] **#12** 🔁⏳ !2 **[UI] Ship it** — with text 👤 Sven 🎯 SaaS, Reach 📅 2027-01-20 <!-- x -->');
check('beside number, markers, priority, tag, person and due date', all.num === 12 && all.marks?.join('') === '🔁⏳' && all.prio === 2 && all.tag === 'UI' && all.title === 'Ship it'
    && all.who?.join() === 'Sven' && all.due === '2027-01-20' && all.goals?.join() === 'SaaS,Reach', all);
check('before the description too', one('- [ ] **Title** 🎯 SaaS — text').goals?.join() === 'SaaS' && one('- [ ] Title 🎯 SaaS — text').title === 'Title');
check('a title without bold loses the marker', one('- [ ] Buy milk 🎯 Haus').title === 'Buy milk');
check('🎯 as a sign in front of a title stays one', one('- [ ] 🎯 Fokus').goals === undefined && one('- [ ] 🎯 Fokus').title === 'Fokus' && one('- [ ] **#3** 🎯 Fokus — x').goals === undefined && one('- [ ] **Hit the 🎯 in one go**').goals === undefined, one('- [ ] **#3** 🎯 Fokus — x'));

const put = (line: string, goals: string[]) => setGoals(`${line}\n  more\n`, one(line).key, goals);
check('written before the other markers', put('- [ ] **#1** A — text 📅 2027-01-20 👤 Sven <!-- c -->', ['SaaS']) === '- [ ] **#1** A — text 🎯 SaaS 📅 2027-01-20 👤 Sven <!-- c -->\n  more\n', put('- [ ] **#1** A — text 📅 2027-01-20 👤 Sven <!-- c -->', ['SaaS']));
check('replaced, not doubled', put('- [/] A 🎯 SaaS 📅 2027-01-20', ['Reach']) === '- [/] A 🎯 Reach 📅 2027-01-20\n  more\n', put('- [/] A 🎯 SaaS 📅 2027-01-20', ['Reach']));
check('taken away', put('- [ ] A 🎯 SaaS', []) === '- [ ] A\n  more\n');
check('a sign in front of the title is left alone', put('- [ ] 🎯 Fokus — x', ['SaaS']) === '- [ ] 🎯 Fokus — x 🎯 SaaS\n  more\n', put('- [ ] 🎯 Fokus — x', ['SaaS']));
check('a date inside the text is no place for it', one(put('- [ ] **A** 📅 2027-01-20 — text', ['SaaS'])!.split('\n')[0]).goals?.join() === 'SaaS', put('- [ ] **A** 📅 2027-01-20 — text', ['SaaS']));
check('unknown task: null; Windows line ends stay', setGoals('- [ ] A\r\n', '#9', ['x']) === null && setGoals('- [ ] **#1** A\r\n- [ ] B\r\n', '#1', ['x']) === '- [ ] **#1** A 🎯 x\r\n- [ ] B\r\n');
check('ticked off it keeps its goal', parseTasks(tickTask('## Open\n- [ ] **#1** A 🎯 SaaS\n## Done\n', '#1', true, '', '2027-01-02')!.text).blocks.flatMap((b) => b.tasks)[0].goals?.join() === 'SaaS');

// the quadrant of the Eisenhower matrix, "🧭 A"
const quad = one('- [ ] **#12** 🔁⏳ !3 **[UI] Ship it** — with text 🎯 SaaS 🧭 b 👤 Sven 📅 2027-01-20');
check('quadrant beside goal, person, date and priority; the priority stays as written', quad.quadrant === 'B' && quad.goals?.join() === 'SaaS' && quad.prio === 3 && quad.who?.join() === 'Sven' && quad.due === '2027-01-20' && quad.title === 'Ship it', quad);
check('in any order', one('- [ ] A 👤 Sven 📅 2027-01-20 🧭 A 🎯 SaaS').quadrant === 'A' && one('- [ ] A 👤 Sven 🧭 A 🎯 SaaS').who?.join() === 'Sven' && one('- [ ] A 👤 Sven 🧭 A 🎯 SaaS').goals?.join() === 'SaaS');
check('another word or letter behind the sign, or the sign in front: no quadrant', one('- [ ] A 🧭 Ausflug').quadrant === undefined && one('- [ ] A 🧭 E').quadrant === undefined && one('- [ ] 🧭 A plan').quadrant === undefined);
const sorted = (line: string, q: 'A' | 'D' | '') => setQuadrant(`${line}\n`, one(line).key, q);
check('quadrant written behind the goal, before person and date', sorted('- [ ] **#1** A 🎯 SaaS 👤 Sven 📅 2027-01-20', 'A') === '- [ ] **#1** A 🎯 SaaS 🧭 A 👤 Sven 📅 2027-01-20\n', sorted('- [ ] **#1** A 🎯 SaaS 👤 Sven 📅 2027-01-20', 'A'));
check('quadrant replaced and taken away', sorted('- [ ] A 🧭 A 📅 2027-01-20', 'D') === '- [ ] A 🧭 D 📅 2027-01-20\n' && sorted('- [ ] A 🧭 A', '') === '- [ ] A\n');
check('a goal set later stands before the quadrant', put('- [ ] A 🧭 A 📅 2027-01-20', ['SaaS']) === '- [ ] A 🎯 SaaS 🧭 A 📅 2027-01-20\n  more\n', put('- [ ] A 🧭 A 📅 2027-01-20', ['SaaS']));

const frames: Record<string, unknown>[] = [];
const m = new BotManager((f: object) => { frames.push(f as Record<string, unknown>); });
bots.saveBot({ id: 'hub', name: 'Hugo', role: '', tone: '', folder, instructions: '', updatedAt: '' } as unknown as Parameters<typeof bots.saveBot>[0]);
const last = () => frames.findLast((f) => f.type === 'tasks') as { goals?: { key: string; actual?: number }[]; goalsFile?: string; blocks: { tasks: { goals?: string[] }[] }[] } | undefined;
m.handle({ type: 'tasks_get', botId: 'hub' }, 'c1');
check('without a goals.md: an empty list, so the app knows this backend can', Array.isArray(last()?.goals) && last()?.goals?.length === 0 && last()?.goalsFile === undefined, last());
fs.writeFileSync(path.join(folder, 'tasks.md'), '## High\n- [ ] **#1** A\n');
fs.writeFileSync(path.join(folder, 'goals.md'), german);
await new Promise((r) => setTimeout(r, 900));
check('a new goals.md is sent at once', last()?.goals?.length === 3 && last()?.goalsFile === 'goals.md', last());
fs.writeFileSync(path.join(folder, 'goals.md'), german.replace('- Ist Q1: 48', '- Ist Q1: 48\n- Ist Q3: 70'));
await new Promise((r) => setTimeout(r, 900));
check('a changed value alone is sent too', last()?.goals?.[1].actual === 70, last()?.goals?.[1]);
check('task_goals passes the check, a key that could break the line does not', checkClientFrame({ type: 'task_goals', botId: 'hub', key: '#1', goals: ['Projekte'] }).ok
    && !checkClientFrame({ type: 'task_goals', botId: 'hub', key: '#1', goals: ['a b'] }).ok && !checkClientFrame({ type: 'task_goals', botId: 'hub', key: '#1', goals: ['a\n- [ ] x'] }).ok);
m.handle({ type: 'task_goals', botId: 'hub', key: '#1', goals: ['Projekte'] }, 'c1');
check('task_goals: in the file and sent', fs.readFileSync(path.join(folder, 'tasks.md'), 'utf8') === '## High\n- [ ] **#1** A 🎯 Projekte\n' && last()?.blocks[0].tasks[0].goals?.join() === 'Projekte');
check('task_quadrant: A to D or none pass the check', checkClientFrame({ type: 'task_quadrant', botId: 'hub', key: '#1', quadrant: 'A' }).ok && checkClientFrame({ type: 'task_quadrant', botId: 'hub', key: '#1', quadrant: '' }).ok && !checkClientFrame({ type: 'task_quadrant', botId: 'hub', key: '#1', quadrant: 'E' }).ok);
m.handle({ type: 'task_quadrant', botId: 'hub', key: '#1', quadrant: 'C' }, 'c1');
check('task_quadrant: in the file and sent', fs.readFileSync(path.join(folder, 'tasks.md'), 'utf8') === '## High\n- [ ] **#1** A 🎯 Projekte 🧭 C\n' && (last()?.blocks[0].tasks[0] as { quadrant?: string } | undefined)?.quadrant === 'C');
(m as unknown as { close: () => void }).close();

fs.rmSync(folder, { recursive: true, force: true });
if (failures) {
    console.log(`${failures} FAILED`);
    process.exit(1);
}
