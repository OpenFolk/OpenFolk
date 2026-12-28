// Tests for the .env sync between machines (env-sync.ts): node local/src/env-sync.test.ts
// Each machine is a process of its own (this file with a name as argument), the test passes the peer data between them.
// Covered: a preview writes nothing, a change goes over once, both changed is a conflict until the user chooses, what
// belongs to a machine stays, a project that is missing, a folder left out, a machine not allowed, three machines, undo.
import { fork, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { EnvSyncView, PeerData } from '../../shared/protocol.ts';

if (process.argv[2] === 'machine') await machine();
else await test();

async function machine(): Promise<void> {
    const { EnvSync } = await import('./env-sync.ts');
    const { inAccount } = await import('./store.ts');
    let online: string[] = [];
    const s = new EnvSync({ peer: (d, to) => process.send!({ peer: d, to }), online: () => online, wrote: () => undefined, changed: () => undefined });
    process.on('message', (m: { id: number; op: string; args: never[] }) => void inAccount('main', async () => {
        let result: unknown = null;
        if (m.op === 'online') online = m.args[0];
        else result = await (s as unknown as Record<string, (...a: never[]) => unknown>)[m.op](...m.args);
        process.send!({ id: m.id, result: result ?? null });
    }));
    process.send!({ ready: true });
}

async function test(): Promise<void> {
    let failures = 0;
    const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-env-sync-'));
    const names = ['desk', 'laptop', 'server'];
    const all = new Map<string, { child: ChildProcess; root: string }>();
    const waiting = new Map<number, (r: unknown) => void>();
    /** Every peer datum, to see what crosses the wire. */
    const wire: { from: string; to: string; d: PeerData }[] = [];
    let next = 0;
    let open = 0;
    const call = (name: string, op: string, ...args: unknown[]) => new Promise<unknown>((resolve) => {
        const id = ++next;
        open++;
        waiting.set(id, (r) => { open--; resolve(r); });
        all.get(name)!.child.send({ id, op, args });
    });
    for (const name of names) {
        // the drive and the parent differ, the allowed folder's name is the same
        const root = path.join(base, name, 'www');
        fs.mkdirSync(root, { recursive: true });
        const child = fork(fileURLToPath(import.meta.url), ['machine'], { env: {
            ...process.env, DATA_DIR: path.join(base, name, 'data'), ALLOWED_ROOTS: root, MACHINE_NAME: name,
            OPENFOLK_ENV_FILE: path.join(root, 'openfolk', '.env'), E2E_KEY: Buffer.alloc(32, 5).toString('base64'),
        }, silent: true });
        child.stderr!.on('data', (x) => process.stderr.write(x));
        all.set(name, { child, root });
        await new Promise<void>((resolve) => child.on('message', (m: { ready?: true; id?: number; result?: unknown; peer?: PeerData; to?: string }) => {
            if (m.ready) resolve();
            else if (m.peer) { wire.push({ from: name, to: m.to!, d: m.peer }); void call(m.to!, 'receive', name, m.peer); }
            else { waiting.get(m.id!)?.(m.result); waiting.delete(m.id!); }
        }));
    }
    const settle = async () => { for (let quiet = 0; quiet < 3; quiet = open ? 0 : quiet + 1) await new Promise((r) => setTimeout(r, 25)); };
    const file = (name: string, project: string) => path.join(all.get(name)!.root, project, '.env');
    const put = (name: string, project: string, text: string) => { fs.mkdirSync(path.dirname(file(name, project)), { recursive: true }); fs.writeFileSync(file(name, project), text); };
    const get = (name: string, project: string) => (fs.existsSync(file(name, project)) ? fs.readFileSync(file(name, project), 'utf8') : null);
    const round = async () => { for (const n of names) await call(n, 'tick'); await settle(); };
    const view = async (name: string) => await call(name, 'view') as EnvSyncView;
    const issues = async (name: string) => (await view(name)).issues.map((i) => `${i.kind} ${i.machine} ${i.folder} ${i.name}`).sort();
    const save = async (name: string, s: object) => { await call(name, 'save', s); await round(); };

    put('desk', 'shop', 'DB_HOST=localhost\r\nDB_PASS=same-secret\r\nAPI_TOKEN=desk-token\r\nLOG_DIR=C:/logs\r\nONLY_DESK=1\r\n');
    put('laptop', 'shop', 'DB_HOST=localhost\nDB_PASS=same-secret\nAPI_TOKEN=laptop-token\nLOG_DIR=D:/logs\n');
    put('desk', 'fresh', 'NEW_KEY=fresh-secret\n');
    fs.mkdirSync(path.join(all.get('laptop')!.root, 'fresh'));
    put('desk', 'absent', 'X=1\n');
    put('desk', 'private', 'P=desk\n');
    put('laptop', 'private', 'P=laptop\n');
    put('desk', 'openfolk', 'AGENT_TOKEN=desk-agent\nALLOWED_ROOTS=C:/www\nRELAY_URL=wss://a\nOWN_KEY=own-1\n');
    put('laptop', 'openfolk', 'AGENT_TOKEN=laptop-agent\nALLOWED_ROOTS=D:/x\nRELAY_URL=wss://b\nOWN_KEY=own-1\n');
    for (const n of names) await call(n, 'online', names);

    await round();
    check('off by default: nothing is sent', wire.length === 0, wire.length);

    const before = get('laptop', 'shop');
    await save('desk', { mode: 'preview', peers: ['laptop'], off: ['www/private'] });
    await save('laptop', { mode: 'preview', peers: ['desk'] });
    check('a preview shows what it would do', (await issues('laptop')).join('; ') === 'conflict desk www/shop API_TOKEN; missing desk www/shop ONLY_DESK; pending desk www/fresh NEW_KEY', await issues('laptop'));
    check('… and writes and sends no value', get('laptop', 'shop') === before && get('laptop', 'fresh') === null && !wire.some((w) => w.d.kind !== 'env_offer'));
    check('… only fingerprints cross the wire', !JSON.stringify(wire).includes('desk-token') && !JSON.stringify(wire).includes('same-secret'));

    await save('desk', { mode: 'on' });
    await save('laptop', { mode: 'on' });
    check('a project without a .env there gets it', get('laptop', 'fresh') === 'NEW_KEY=fresh-secret\n', get('laptop', 'fresh'));
    check('a project that is not there is not created', !fs.existsSync(path.join(all.get('laptop')!.root, 'absent')));
    check('different the first time: a conflict on both sides, nothing written', get('laptop', 'shop') === before && (await issues('desk')).includes('conflict laptop www/shop API_TOKEN'), await issues('desk'));
    check('a folder left out on one side is never compared', !JSON.stringify(wire.filter((w) => w.from === 'desk')).includes('www/private') && get('laptop', 'private') === 'P=laptop\n');
    check('the backend\'s own settings and secrets stay', get('laptop', 'openfolk')!.includes('laptop-agent') && !JSON.stringify(wire).match(/AGENT_TOKEN|ALLOWED_ROOTS|RELAY_URL|LOG_DIR/));

    check('the user chooses the other value', await call('laptop', 'choose', 'desk', 'www/shop', 'API_TOKEN') === true);
    await settle();
    check('… it is written, the other lines and line ends stay', get('laptop', 'shop') === before!.replace('laptop-token', 'desk-token'), get('laptop', 'shop'));
    await round();
    check('… the conflict is gone on both sides', !(await issues('desk')).length && (await issues('laptop')).join() === 'missing desk www/shop ONLY_DESK', [await issues('desk'), await issues('laptop')]);

    put('desk', 'shop', get('desk', 'shop')!.replace('same-secret', 'rotated-secret'));
    await round();
    check('a change on one side goes over by itself', get('laptop', 'shop')!.includes('DB_PASS=rotated-secret'));
    put('laptop', 'shop', get('laptop', 'shop')!.replace('localhost', 'db.local'));
    await round();
    check('… and in the other direction, CRLF kept', get('desk', 'shop')!.includes('DB_HOST=db.local\r\n') && get('desk', 'shop')!.includes('DB_PASS=rotated-secret\r\n'), get('desk', 'shop'));

    put('desk', 'shop', get('desk', 'shop')!.replace('rotated-secret', 'desk-new'));
    put('laptop', 'shop', get('laptop', 'shop')!.replace('rotated-secret', 'laptop-new'));
    await round();
    check('changed on both sides: a conflict, both stay', get('desk', 'shop')!.includes('desk-new') && get('laptop', 'shop')!.includes('laptop-new') && (await issues('laptop')).includes('conflict desk www/shop DB_PASS'), await issues('laptop'));
    await call('desk', 'choose', 'laptop', 'www/shop', 'DB_PASS');
    await settle();
    await round();
    check('… resolved from the other side', get('desk', 'shop')!.includes('laptop-new') && !(await issues('laptop')).some((i) => i.includes('DB_PASS')));

    const taken = (await view('desk')).taken.find((x) => x.name === 'DB_PASS')!;
    check('undo puts the old value back', await call('desk', 'undo', taken.id) === true && get('desk', 'shop')!.includes('desk-new'));
    await round();
    check('… which then counts as a change made there', get('laptop', 'shop')!.includes('desk-new'));
    check('the undo file holds no value in the clear', !fs.readdirSync(path.join(base, 'desk', 'data', 'accounts', 'main')).some((f) => /rotated-secret|laptop-new|desk-new/.test(fs.readFileSync(path.join(base, 'desk', 'data', 'accounts', 'main', f), 'utf8'))));

    put('laptop', 'shop', get('laptop', 'shop')!.replace(/API_TOKEN=.*\n/, ''));
    await round();
    check('a removed variable is removed nowhere else and does not come back', get('desk', 'shop')!.includes('API_TOKEN=desk-token') && !get('laptop', 'shop')!.includes('API_TOKEN'));

    put('server', 'shop', 'DB_PASS=server-own\n');
    await save('server', { mode: 'on', peers: ['desk', 'laptop'] });
    const count = wire.filter((w) => w.to === 'server').length;
    await call('desk', 'receive', 'server', { kind: 'env_want', folders: { 'www/shop': ['DB_PASS'] } });
    await settle();
    check('a machine not allowed here gets nothing, also when it asks', count === 0 && !wire.some((w) => w.to === 'server'));
    await save('desk', { peers: ['laptop', 'server'] });
    await save('laptop', { peers: ['desk', 'server'] });
    await call('server', 'choose', 'desk', 'www/shop', 'DB_PASS');
    await settle();
    await round();
    put('laptop', 'shop', get('laptop', 'shop')!.replace('desk-new', 'third-value'));
    await round();
    await round();
    check('three machines end at the same value, no conflict left', ['desk', 'laptop', 'server'].every((n) => get(n, 'shop')!.includes('DB_PASS=third-value')) && !(await Promise.all(names.map(issues))).flat().some((i) => i.startsWith('conflict')), await Promise.all(names.map(issues)));

    await call('laptop', 'receive', 'desk', { kind: 'env_values', folders: { 'www/shop': { DB_PASS: 'not-asked' }, 'www/../../x': { A: 'b' } } });
    check('a value nobody asked for is not written', !get('laptop', 'shop')!.includes('not-asked'));
    await call('laptop', 'receive', 'desk', { kind: 'env_offer', folders: { 'www/../evil': { A: 'x' }, 'www/fresh/../../evil': { A: 'x' } } });
    check('a path out of the allowed folder is ignored', !(await issues('laptop')).some((i) => i.includes('evil')) && !wire.some((w) => w.from === 'laptop' && JSON.stringify(w.d).includes('evil')));

    for (const { child } of all.values()) await new Promise((r) => { child.once('exit', r); child.kill(); });
    fs.rmSync(base, { recursive: true, force: true });
    if (failures) process.exit(1);
    console.log('all tests passed');
}
