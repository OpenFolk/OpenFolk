// Tests for the warning about a relay address that only works inside a container network:  node local/src/app-url-warning.test.ts
process.env.RELAY_URL ??= 'ws://127.0.0.1:8787/ws/agent';
const { internalRelayAddress } = await import('./pairing.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

check('container name without APP_URL warns', internalRelayAddress('', 'http://relay:8787') === 'http://relay:8787');
check('… also with APP_URL of spaces only', internalRelayAddress('  ', 'http://relay:8787') === 'http://relay:8787');
check('APP_URL set: no warning', internalRelayAddress('https://bots.example.com', 'http://relay:8787') === null);
check('a public domain: no warning', internalRelayAddress('', 'https://bots.example.com') === null);
check('this machine: no warning', internalRelayAddress('', 'http://localhost:8787') === null && internalRelayAddress('', 'http://127.0.0.1:8787') === null && internalRelayAddress('', 'http://[::1]:8787') === null);

if (failures) process.exit(1);
console.log('all tests passed');
