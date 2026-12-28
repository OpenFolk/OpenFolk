// The outbox for messages to other relays: PersonRoute with files of its own, waiting for the receiver's
// acknowledgement, and telling when a message arrived or was given up.
//   node local/src/remote-route.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-remote-route-'));
process.env.DATA_DIR = dir;
process.env.ALLOWED_ROOTS = dir;
const { PersonRoute } = await import('./person-route.ts');

let failed = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`);
    if (!ok) failed++;
};

const sent: { to: string; id: string }[] = [];
const done: string[] = [];
const gone: string[] = [];
const options = {
    files: { outbox: 'remote-outbox.json', seen: 'remote-seen.json', ackers: 'remote-ackers.json' }, alwaysAck: true,
    onDone: (p: { to: string }) => done.push(p.to), onGone: (p: { to: string }) => gone.push(p.to),
};
const route = new PersonRoute((_data, _from, to, id) => {
    sent.push({ to, id });
    return true;
}, options);

route.send('main', 'felix@b.example', { kind: 'person_read', until: '2026-12-27T10:00:00Z' });
const id = sent[0].id;
check('it goes out and waits', sent.length === 1 && route.pendingIds('felix@b.example').join() === id);
check('its own file, not the person route\'s', fs.existsSync(path.join(dir, 'remote-outbox.json')) && !fs.existsSync(path.join(dir, 'person-outbox.json')));
route.result(id, true);
check('handed to the other relay is not arrived: it stays', route.pendingIds('felix@b.example').length === 1 && done.length === 0);
route.acknowledged('felix@b.example', [id]);
check('acknowledged: gone, and told', route.pendingIds('felix@b.example').length === 0 && done.join() === 'felix@b.example');

route.send('main', 'x@c.example', { kind: 'person_read', until: '2026-12-27T10:00:00Z' });
route.result(sent[1].id, false, true);
check('refused for good: dropped, and told', route.pendingIds('x@c.example').length === 0 && gone.join() === 'x@c.example');

route.send('main', 'y@d.example', { kind: 'person_read', until: '2026-12-27T10:00:00Z' });
route.result(sent[2].id, false);
check('not reachable: it stays', route.pendingIds('y@d.example').length === 1);
route.retry(Date.now() + 8 * 24 * 60 * 60_000);
check('after a week it is given up, and told', route.pendingIds('y@d.example').length === 0 && gone.join() === 'x@c.example,y@d.example');

route.send('main', 'z@e.example', { kind: 'person_read', until: '2026-12-27T10:00:00Z' });
route.forgetTo('main', 'z@e.example');
check('a removed contact: what waits for it is dropped without a word', route.pendingIds('z@e.example').length === 0 && gone.length === 2);

// one at a time, in order, and less and less often while nobody answers
sent.length = 0;
const t0 = Date.now();
for (const until of ['1', '2', '3']) route.send('main', 'q@f.example', { kind: 'person_read', until });
check('three messages to one address: only the first goes out', sent.length === 1, sent.length);
route.result(sent[0].id, false);
route.retry(t0 + 60_000);
check('nobody awake: not again after a minute', sent.length === 1);
route.retry(t0 + 5 * 60_000);
check('… again after five', sent.length === 2 && sent[1].id === sent[0].id);
route.result(sent[0].id, false);
route.retry(t0 + 10 * 60_000);
check('… then the wait doubles', sent.length === 2);
route.retry(t0 + 10 * 60_000, true, 'other@f.example');
check('… someone else is awake again: nothing', sent.length === 2);
route.retry(t0 + 10 * 60_000, true);
check('… their machine is awake again: at once', sent.length === 3);
route.acknowledged('q@f.example', [sent[0].id]);
check('acknowledged: the second one follows by itself', sent.length === 4 && sent[3].id !== sent[0].id && route.pendingIds('q@f.example')[0] === sent[3].id);

const plain = new PersonRoute(() => true);
plain.send('main', 'kunde', { kind: 'person_read', until: '2026-12-27T10:00:00Z' });
check('without options: the person route as before', fs.existsSync(path.join(dir, 'person-outbox.json')));

fs.rmSync(dir, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
