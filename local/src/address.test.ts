// Addresses of people on other relays: handle@domain, and the history file of a chat with one.
//   node local/src/address.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { formatAddress, handleFrom, isHandle, isPublicHost, isRemotePerson, parseAddress, parseContactLink } from '../../shared/address.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-address-'));
process.env.DATA_DIR = dir;
process.env.ALLOWED_ROOTS = dir;
const { inAccount } = await import('./store.ts');
const { chatIdFromFile, historyFile } = await import('./history.ts');

let failed = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`);
    if (!ok) failed++;
};

check('plain address', JSON.stringify(parseAddress('marco@example.com')) === '{"handle":"marco","domain":"example.com"}');
check('upper case and spaces are tidied', formatAddress(parseAddress('  Marco@Relay.Example.COM ')!) === 'marco@relay.example.com');
check('a port stays', parseAddress('a@relay.example.com:8443')?.domain === 'relay.example.com:8443');
check('no domain without a dot', parseAddress('a@localhost') === null);
check('no IP address as a domain', parseAddress('a@192.168.1.5') === null && parseAddress('a@8.8.8.8') === null);
check('loose (tests): an IP with a port counts', parseAddress('a@127.0.0.1:8787', true)?.domain === '127.0.0.1:8787');
check('two @ refused', parseAddress('a@b@c.de') === null);
check('handle: letters, digits, dot, hyphen, underscore', isHandle('marco-berlin') && isHandle('m.b_1') && isHandle('m'));
check('handle: no upper case, no edge punctuation, at most 32', !isHandle('Marco') && !isHandle('-a') && !isHandle('a.') && !isHandle('a'.repeat(33)) && !isHandle(''));
check('handle from a name', handleFrom('Marco Berlin') === 'marco-berlin' && handleFrom('Müller & Söhne') === 'mueller-soehne' && handleFrom('  ') === 'user');
check('handle from a long name stays valid', isHandle(handleFrom(`${'a'.repeat(31)} b`)), handleFrom(`${'a'.repeat(31)} b`));
check('public host', isPublicHost('relay.example.com') && !isPublicHost('localhost') && !isPublicHost('10.0.0.1') && !isPublicHost('nas.local') && !isPublicHost('relay.internal'));
check('remote person chat', isRemotePerson('p:felix@example.org') && !isRemotePerson('p:kunde') && !isRemotePerson('anna'));
const link = parseContactLink('https://relay.example.com/u/marco#k=AbC_123-xYz456789');
check('contact link: address and fingerprint', link?.address === 'marco@relay.example.com' && link.fingerprint === 'AbC_123-xYz456789', link);
const plain = parseContactLink('marco@example.com');
check('an address is a contact link without a fingerprint', plain?.address === 'marco@example.com' && plain.fingerprint === undefined);
check('http link refused', parseContactLink('http://relay.example.com/u/marco') === null);
check('a broken escape in a link is refused, not thrown', parseContactLink('https://relay.example.com/u/%E0%A4%A') === null);
check('a link with a damaged fingerprint is refused, not taken as unchecked', parseContactLink('https://relay.example.com/u/marco#k=short') === null);

const fileOf = (chatId: string) => inAccount('main', () => path.basename(historyFile(chatId)));
check('history file of a remote chat keeps the address, no colon', fileOf('p:a@relay.example.com:8443') === 'remote-a@relay.example.com+8443.jsonl', fileOf('p:a@relay.example.com:8443'));
check('... and leads back to the chat id', chatIdFromFile(fileOf('p:a@relay.example.com:8443')) === 'p:a@relay.example.com:8443');
check('a person chat on this relay as before', fileOf('p:kunde') === 'person-kunde.jsonl' && chatIdFromFile('person-kunde.jsonl') === 'p:kunde');
check('a bot whose id starts with remote- keeps its chat', chatIdFromFile(fileOf('remote-desk')) === 'remote-desk');
check('a remote chat id cannot leave the folder', !/[\\/]/.test(fileOf('p:../../x@b.de')), fileOf('p:../../x@b.de'));

fs.rmSync(dir, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
