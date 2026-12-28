// One outgoing call of the relay to an address somebody else named (another relay, a domain that points to one). A
// relay that fetches what strangers tell it to is a way into its own network (cloud metadata, the admin pages of a
// router, the backend next door), so: https only, no address in a private, loopback or link-local network, checked on
// the addresses the name resolves to and used for the connection itself (not looked up twice, or a name could answer
// differently the second time), no redirects followed, a limit on time and size.

import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { ipAllowed } from './auth.ts';

const PRIVATE_V4 = ['0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16', '172.16.0.0/12', '192.0.0.0/24', '192.168.0.0/16', '198.18.0.0/15', '224.0.0.0/3'];

/**
 * IPv6 the other way round: only global unicast (2000::/3) is public. Everything else is refused, among it IPv4 in an
 * IPv6 coat (::ffff:a00:1 is 10.0.0.1, 64:ff9b::/96), and inside 2000::/3 the tunnels that carry an IPv4 address.
 */
export function isPrivateAddress(ip: string): boolean {
    const a = ip.toLowerCase();
    if (net.isIPv4(a)) return ipAllowed(a, PRIVATE_V4);
    // 6to4 (2002::/16), Teredo (2001:0::/32), documentation (2001:db8::/32)
    return !net.isIPv6(a) || !/^[23][0-9a-f]{3}:/.test(a) || a.startsWith('2002:') || /^2001:(0{0,4}:|db8:)/.test(a);
}

export interface SafeOptions {
    method?: 'GET' | 'POST';
    headers?: Record<string, string>;
    body?: Buffer | string;
    /** Default 10 s */
    timeoutMs?: number;
    /** Default 256 kB */
    maxBytes?: number;
    /** Tests: http and this machine are allowed. */
    insecure?: boolean;
}

export interface SafeResponse {
    status: number;
    body: Buffer;
}

export function safeRequest(address: string, o: SafeOptions = {}): Promise<SafeResponse> {
    return new Promise((resolve, fail) => {
        let timer: NodeJS.Timeout | undefined;
        const reject = (e: Error) => {
            clearTimeout(timer);
            fail(e);
        };
        let url: URL;
        try {
            url = new URL(address);
        } catch {
            reject(new Error('invalid address'));
            return;
        }
        if (url.protocol !== 'https:' && !(o.insecure && url.protocol === 'http:')) return reject(new Error('https only'));
        if (url.username || url.password) return reject(new Error('no credentials in addresses'));
        const host = url.hostname.replace(/^\[|\]$/g, '');
        if (net.isIP(host) && !o.insecure && isPrivateAddress(host)) return reject(new Error('address in a private network'));
        const lookup = (hostname: string, options: dns.LookupOptions, cb: (err: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void) => {
            dns.lookup(hostname, { ...options, all: true }, (err, list) => {
                if (err) return cb(err, '');
                if (!o.insecure && (!list.length || list.some((a) => isPrivateAddress(a.address)))) return cb(new Error('address in a private network'), '');
                if (options.all) cb(null, list);
                else cb(null, list[0].address, list[0].family);
            });
        };
        const limit = o.maxBytes ?? 256 * 1024;
        const body = o.body === undefined ? undefined : Buffer.from(o.body);
        const req = (url.protocol === 'https:' ? https : http).request(url, {
            method: o.method ?? 'GET', lookup: lookup as never, agent: false,
            headers: { ...o.headers, ...(body ? { 'content-length': String(body.length) } : {}) },
        }, (res) => {
            const chunks: Buffer[] = [];
            let size = 0;
            res.on('data', (c: Buffer) => {
                size += c.length;
                if (size > limit) {
                    stop('answer too large');
                    return;
                }
                chunks.push(c);
            });
            res.on('error', reject);
            res.on('end', () => {
                clearTimeout(timer);
                resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks) });
            });
        });
        const stop = (why: string) => {
            reject(new Error(why));
            req.destroy();
        };
        // For the whole call: an answer that trickles in byte by byte must not hold it open
        timer = setTimeout(() => stop('timeout'), o.timeoutMs ?? 10_000);
        req.on('error', reject);
        req.end(body);
    });
}
