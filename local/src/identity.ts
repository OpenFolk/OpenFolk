// The account's keys for chats across relays. Two accounts on different relays share no key (the end-to-end key of a
// relay stays on that relay), so every account has a key pair of its own: one key signs (Ed25519), one agrees on a
// shared key with the other account's (X25519). The private halves live in the account's data and travel only in the
// encrypted sync between its machines; a relay gets the public halves to hand out with the address.
//
// An envelope carries one message: AES-256-GCM under a key from X25519 and HKDF, different per direction, signed over
// everything a relay could change. No ratchet: a stolen private key opens old envelopes somebody recorded. `v` is
// there so that a way with changing keys can follow without the relays noticing.

import { createCipheriv, createDecipheriv, createHash, createPrivateKey, createPublicKey, diffieHellman, generateKeyPairSync, hkdfSync, randomBytes, sign, verify } from 'node:crypto';
import { e2eEnabled } from './e2e.ts';
import { readJson, writeJson } from './store.ts';
import { isPublicIdentity, type AccountIdentity, type Envelope, type PublicIdentity } from '../../shared/protocol.ts';

const FILE = 'identity.json';
const der = (k: { export(o: { type: 'spki' | 'pkcs8'; format: 'der' }): Buffer }, type: 'spki' | 'pkcs8') => k.export({ type, format: 'der' }).toString('base64');
const privateKey = (b64: string) => createPrivateKey({ key: Buffer.from(b64, 'base64'), format: 'der', type: 'pkcs8' });
const publicKey = (b64: string) => createPublicKey({ key: Buffer.from(b64, 'base64'), format: 'der', type: 'spki' });

export function newIdentity(): AccountIdentity {
    const s = generateKeyPairSync('ed25519');
    const a = generateKeyPairSync('x25519');
    return {
        v: 1, createdAt: new Date().toISOString(),
        sign: { publicKey: der(s.publicKey, 'spki'), privateKey: der(s.privateKey, 'pkcs8') },
        agree: { publicKey: der(a.publicKey, 'spki'), privateKey: der(a.privateKey, 'pkcs8') },
    };
}

function valid(x: AccountIdentity | null | undefined): x is AccountIdentity {
    if (!x || x.v !== 1 || !Number.isFinite(Date.parse(x.createdAt)) || !isPublicIdentity({ v: 1, sign: x.sign?.publicKey, agree: x.agree?.publicKey })) return false;
    try {
        // Each public key has to belong to its private one, or nobody could read or check what this account sends
        return der(createPublicKey(privateKey(x.sign.privateKey)), 'spki') === x.sign.publicKey
            && der(createPublicKey(privateKey(x.agree.privateKey)), 'spki') === x.agree.publicKey;
    } catch {
        return false;
    }
}

/** The account's identity if it has one. */
export function existingIdentity(): AccountIdentity | null {
    const s = readJson<AccountIdentity | null>(FILE, null);
    return valid(s) ? s : null;
}

/** The account's identity; made on first use. */
export function loadIdentity(): AccountIdentity {
    const s = existingIdentity();
    if (s) return s;
    const made = newIdentity();
    writeJson(FILE, made);
    return made;
}

/** The identity for the snapshot: only when the sync is encrypted, otherwise the relay could read the private keys. */
export function identityForSync(): AccountIdentity | undefined {
    return e2eEnabled ? existingIdentity() ?? undefined : undefined;
}

/**
 * Another machine's identity of this account: the older one wins on every machine, so two machines that each made
 * one before they met end up with the same. True if this machine's changed (it then tells the relay).
 */
export function mergeIdentity(other: AccountIdentity | undefined): boolean {
    if (!e2eEnabled || !valid(other)) return false;
    const own = existingIdentity();
    if (own && (own.createdAt < other.createdAt || (own.createdAt === other.createdAt && own.sign.publicKey <= other.sign.publicKey))) return false;
    writeJson(FILE, other);
    return true;
}

export const publicIdentity = (s: AccountIdentity = loadIdentity()): PublicIdentity => ({ v: 1, sign: s.sign.publicKey, agree: s.agree.publicKey });

/** 32 characters that name an identity: in a contact link, and to notice a changed key. */
export function fingerprint(p: PublicIdentity): string {
    return createHash('sha256').update(`openfolk-identity-v1\n${p.sign}\n${p.agree}`).digest('base64url').slice(0, 32);
}

/** What two people compare to be sure no relay sits in between: the same digits on both sides. */
export function safetyNumber(a: PublicIdentity, b: PublicIdentity): string {
    const [x, y] = [fingerprint(a), fingerprint(b)].sort();
    const h = createHash('sha256').update(`openfolk-safety-v1\n${x}\n${y}`).digest();
    return Array.from({ length: 8 }, (_, i) => String(h.readUInt32BE(i * 4) % 100_000).padStart(5, '0')).join(' ');
}

/** The key of one direction: the same on both sides, another one for the way back. */
function sharedKey(mine: AccountIdentity, theirs: PublicIdentity, from: string, to: string): Buffer {
    const secret = diffieHellman({ privateKey: privateKey(mine.agree.privateKey), publicKey: publicKey(theirs.agree) });
    return Buffer.from(hkdfSync('sha256', secret, Buffer.alloc(0), `openfolk-envelope-v1\n${from}\n${to}`, 32));
}

const signedPart = (e: Omit<Envelope, 'sig'>) => Buffer.from([e.v, e.from, e.to, e.id, e.ts, e.iv, e.data].join('\n'));

export function seal(content: object, meta: { from: string; to: string; id: string }, to: PublicIdentity, mine: AccountIdentity = loadIdentity()): Envelope {
    const iv = randomBytes(12);
    const ts = new Date().toISOString();
    const c = createCipheriv('aes-256-gcm', sharedKey(mine, to, meta.from, meta.to), iv);
    c.setAAD(Buffer.from(`${meta.from}\n${meta.to}\n${meta.id}\n${ts}`));
    const data = Buffer.concat([c.update(JSON.stringify(content), 'utf8'), c.final(), c.getAuthTag()]).toString('base64');
    const e = { v: 1 as const, from: meta.from, to: meta.to, id: meta.id, ts, iv: iv.toString('base64'), data };
    return { ...e, sig: sign(null, signedPart(e), privateKey(mine.sign.privateKey)).toString('base64') };
}

/** Opens an envelope from the identity `from` for the address `me`; throws when anything about it is off. */
export function open<T>(e: Envelope, from: PublicIdentity, me: string, mine: AccountIdentity = loadIdentity()): T {
    if (e.v !== 1) throw new Error('unknown envelope version');
    if (e.to !== me) throw new Error('envelope for someone else');
    if (!verify(null, signedPart(e), publicKey(from.sign), Buffer.from(e.sig, 'base64'))) throw new Error('signature does not match');
    const raw = Buffer.from(e.data, 'base64');
    if (raw.length < 16) throw new Error('envelope too short');
    const d = createDecipheriv('aes-256-gcm', sharedKey(mine, from, e.from, e.to), Buffer.from(e.iv, 'base64'));
    d.setAAD(Buffer.from(`${e.from}\n${e.to}\n${e.id}\n${e.ts}`));
    d.setAuthTag(raw.subarray(raw.length - 16));
    return JSON.parse(Buffer.concat([d.update(raw.subarray(0, raw.length - 16)), d.final()]).toString('utf8')) as T;
}
