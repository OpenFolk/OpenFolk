// One-time passwords (TOTP, RFC 6238) of vault entries: the setup secret a website shows as a QR code, kept in a field
// as its otpauth:// address. That form marks the field by itself, also on a machine or in an app that does not know
// such fields. The backend works the current code out when a page asks for one (user-chrome.ts fillLogin); no bot gets
// the secret, it would be the second factor for good.

import { createHmac } from 'node:crypto';

/** Whether a field's value is a one-time password's setup secret. */
export const isOtp = (value: string): boolean => /^otpauth:\/\/totp\//i.test(value);

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Base32 as websites print it, with spaces, dashes or lower case; null for anything else. */
function base32(text: string): Buffer | null {
    const clean = text.replace(/[\s-]/g, '').replace(/=+$/, '').toUpperCase();
    // 16 characters are 80 bits, the shortest in use; a six-digit code pasted by mistake is none
    if (!/^[A-Z2-7]{16,}$/.test(clean)) return null;
    const out: number[] = [];
    let bits = 0;
    let n = 0;
    for (const c of clean) {
        n = ((n << 5) | ALPHABET.indexOf(c)) & 0xfff;
        bits += 5;
        if (bits >= 8) {
            bits -= 8;
            out.push((n >> bits) & 0xff);
        }
    }
    return Buffer.from(out);
}

interface Otp { key: Buffer; algorithm: 'sha1' | 'sha256' | 'sha512'; digits: number; period: number }

function parse(value: string): Otp | null {
    if (!isOtp(value) || !URL.canParse(value)) return null;
    const q = new URL(value).searchParams;
    const key = base32(q.get('secret') ?? '');
    const algorithm = (q.get('algorithm') ?? 'SHA1').toLowerCase().replace('-', '');
    const digits = Number(q.get('digits') ?? 6);
    const period = Number(q.get('period') ?? 30);
    if (!key || !['sha1', 'sha256', 'sha512'].includes(algorithm) || !(digits >= 6 && digits <= 8) || !(period >= 10 && period <= 300)) return null;
    return { key, algorithm: algorithm as Otp['algorithm'], digits, period };
}

/** What was typed or pasted (the secret, or the address of the QR code) as an otpauth:// address; '' when it is neither. */
export function otpAddress(typed: string): string {
    const text = typed.trim();
    if (/^otpauth:/i.test(text)) return parse(text) ? text : '';
    return base32(text) ? `otpauth://totp/OpenFolk?secret=${text.replace(/[\s-]/g, '').replace(/=+$/, '').toUpperCase()}` : '';
}

/** The bare secret in an address, blacked out like the address itself. */
export const otpSecret = (value: string): string => (URL.canParse(value) ? new URL(value).searchParams.get('secret') ?? '' : '');

/** The current code; '' when the value is no usable setup secret. */
export function otpCode(value: string, now = Date.now()): string {
    const o = parse(value);
    if (!o) return '';
    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(Math.floor(now / 1000 / o.period)));
    const h = createHmac(o.algorithm, o.key).update(counter).digest();
    const at = h[h.length - 1] & 0xf;
    return String((h.readUInt32BE(at) & 0x7fffffff) % 10 ** o.digits).padStart(o.digits, '0');
}
