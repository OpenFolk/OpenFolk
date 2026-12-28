// Outgoing calls of the relay to addresses others name: never into a private network.
//   node relay/src/safe-request.test.ts
import http from 'node:http';
import { isPrivateAddress, safeRequest } from './safe-request.ts';

let failed = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
    console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`);
    if (!ok) failed++;
};
const fails = (p: Promise<unknown>) => p.then(() => '', (e: Error) => e.message);

for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.178.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fe80::1', 'fd00::1', '::ffff:10.0.0.1', '::ffff:a00:1', '64:ff9b::a00:1', '2002:a00:1::1', '2001:0:1::1', '2001::1', 'fec0::1', 'ff02::1', '::', 'nonsense']) {
    check(`private: ${ip}`, isPrivateAddress(ip));
}
for (const ip of ['8.8.8.8', '93.184.216.34', '2606:4700::1111', '2001:4860:4860::8888', '2a01:4f8::1']) check(`public: ${ip}`, !isPrivateAddress(ip));

check('http is refused', await fails(safeRequest('http://example.com/')) === 'https only');
check('credentials in the address are refused', await fails(safeRequest('https://user:pw@example.com/')) === 'no credentials in addresses');
check('a private address as host is refused', await fails(safeRequest('https://10.0.0.1/')) === 'address in a private network');
check('IPv4 in an IPv6 address is refused', await fails(safeRequest('https://[::ffff:10.0.0.1]/')) === 'address in a private network');
check('an address written as a number is refused', await fails(safeRequest('https://2130706433/')) === 'address in a private network');
check('a name that resolves to this machine is refused', await fails(safeRequest('https://localhost/')) === 'address in a private network');
check('nonsense is refused', await fails(safeRequest('not a url')) === 'invalid address');

const server = http.createServer((req, res) => {
    if (req.url === '/big') res.end('x'.repeat(5000));
    else if (req.url === '/slow') setTimeout(() => res.end('late'), 500);
    else if (req.url === '/drip') {
        res.write('a');
        const t = setInterval(() => res.write('a'), 30);
        res.on('close', () => clearInterval(t));
    } else if (req.url === '/cut') {
        res.writeHead(200, { 'content-length': '100' });
        res.write('a', () => res.destroy());
    } else if (req.url === '/redirect') res.writeHead(302, { location: 'http://127.0.0.1:1/' }).end();
    else {
        let body = '';
        req.on('data', (c) => { body += c; });
        req.on('end', () => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ method: req.method, body, h: req.headers['x-test'] })));
    }
});
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
const ok = await safeRequest(`${base}/echo`, { method: 'POST', body: 'hello', headers: { 'x-test': '1' }, insecure: true });
check('insecure (tests): a call to this machine goes out with method, body and headers', ok.status === 200 && ok.body.toString() === '{"method":"POST","body":"hello","h":"1"}', ok.body.toString());
check('an answer over the limit is cut off', await fails(safeRequest(`${base}/big`, { insecure: true, maxBytes: 1000 })) === 'answer too large');
check('a slow answer runs into the time limit', await fails(safeRequest(`${base}/slow`, { insecure: true, timeoutMs: 100 })) === 'timeout');
check('an answer that trickles in runs into it too', await fails(safeRequest(`${base}/drip`, { insecure: true, timeoutMs: 200 })) === 'timeout');
check('an answer that breaks off is an error', await fails(safeRequest(`${base}/cut`, { insecure: true })) !== '');
check('a redirect is not followed', (await safeRequest(`${base}/redirect`, { insecure: true })).status === 302);
server.close();
server.closeAllConnections();

process.exit(failed ? 1 : 0);
