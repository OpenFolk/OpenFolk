// Tests for a bot's place in the team map as its prompt says it (org-chart.ts):
//   node local/src/org-chart.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-org-'));
process.env.DATA_DIR = dir;
process.env.ROUTINES_FILE ??= 'off';
process.env.E2E_KEY = ''; // no key before the backend's start: these tests run unencrypted
process.env.ALLOWED_ROOTS = path.resolve(import.meta.dirname, '..', '..');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ' ' + JSON.stringify(info)}`); if (!ok) failures++; };

const bots = await import('./bots.ts');
const settings = await import('./settings.ts');
const { orgLine } = await import('./org-chart.ts');
const { persona } = await import('./session.ts');

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const base = { role: '', folder: ROOT, model: 'default', tone: '', avatar: '', approval: 'never' as const, machine: '' };
const chief = bots.saveBot({ ...base, id: '', name: 'Charlotte' });
const sue = bots.saveBot({ ...base, id: '', name: 'Susanne' });
const nick = bots.saveBot({ ...base, id: '', name: 'Nick' });
const lone = bots.saveBot({ ...base, id: '', name: 'Lone' });

check('no lead anywhere: nothing in the prompt', orgLine(sue.id) === '' && !persona(bots.findBot(sue.id)!, '').includes('team map'));

const support = bots.saveCategory({ id: '', name: 'Support' });
bots.setCategory(sue.id, support.id);
bots.setCategory(nick.id, support.id);
bots.saveCategory({ id: support.id, name: 'Support', lead: sue.id });
settings.saveSettings({ lead: chief.id });

const of = (id: string) => orgLine(id);
check('the lead of all bots: leads all, names the section leads', of(chief.id).includes('lead all bots') && of(chief.id).includes(`Support: Susanne (${sue.id})`), of(chief.id));
check('a section lead: leads the section with its members, reports to the lead of all', of(sue.id).includes('lead the section "Support"') && of(sue.id).includes(`Nick (${nick.id})`)
    && of(sue.id).includes(`The lead of all bots is Charlotte (${chief.id})`), of(sue.id));
check('a member: in the section, led by its lead, not told the lead of all again', of(nick.id).includes(`"Support", led by Susanne (${sue.id})`) && !of(nick.id).includes('lead of all bots'), of(nick.id));
check('a bot without a section: told the lead of all bots', of(lone.id).includes(`The lead of all bots is Charlotte (${chief.id})`) && !of(lone.id).includes('section'), of(lone.id));
check('every line says the user still writes to every bot', [chief, sue, nick, lone].every((b) => of(b.id).includes('user still writes')));
check('in the persona', persona(bots.findBot(nick.id)!, '').includes('led by Susanne'));
settings.saveSettings({ language: 'de' });
check('in German', of(nick.id).includes('Du gehörst zum Bereich „Support“, geleitet von Susanne'), of(nick.id));

// Several levels (#139): holding > staff and subsidiary > its team; the next lead up is the one in charge
settings.saveSettings({ language: 'en' });
const [ceo, hr, md, dev, idle] = ['Cleo', 'Hanna', 'Mia', 'Dev', 'Ida'].map((name) => bots.saveBot({ ...base, id: '', name }));
const holding = bots.saveCategory({ id: '', name: 'Holding' });
const staff = bots.saveCategory({ id: '', name: 'Staff', parent: holding.id });
const sub = bots.saveCategory({ id: '', name: 'Subsidiary', parent: holding.id });
const team = bots.saveCategory({ id: '', name: 'Team', parent: sub.id });
for (const [b, c] of [[ceo, holding], [hr, staff], [md, sub], [dev, team], [idle, staff]] as const) bots.setCategory(b!.id, c.id);
bots.saveCategory({ id: holding.id, name: 'Holding', lead: ceo!.id });
bots.saveCategory({ id: sub.id, name: 'Subsidiary', lead: md!.id });
check('the lead of all: the leads of the top level only', of(chief.id).includes(`Holding: Cleo (${ceo!.id})`) && !of(chief.id).includes('Mia'), of(chief.id));
check('a lead: who stands below its section, bots where a section has no lead', of(ceo!.id).includes(`Holding › Subsidiary: Mia (${md!.id})`) && of(ceo!.id).includes('Holding › Staff: Hanna') && !of(ceo!.id).includes('Dev'), of(ceo!.id));
check('a lead below another: reports to it, not to the lead of all', of(md!.id).includes(`Above you stands Cleo (${ceo!.id})`) && !of(md!.id).includes('lead of all bots') && of(md!.id).includes(`Holding › Subsidiary › Team: Dev`), of(md!.id));
check('a bot in a section without a lead: the next lead up', of(dev!.id).includes(`Above you stands Mia (${md!.id})`) && of(dev!.id).includes('"Holding › Subsidiary › Team"'), of(dev!.id));
settings.saveSettings({ lead: '' });
check('without a lead of all the levels still hold', of(hr!.id).includes('Above you stands Cleo') && of(ceo!.id).includes('Subsidiary'), of(hr!.id));

fs.rmSync(dir, { recursive: true, force: true });
if (failures) process.exit(1);
