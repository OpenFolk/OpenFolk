// Several sign-ins of one account to an engine's subscription (Claude: claude-signins.ts, Codex: codex-signins.ts):
// the list, which one runs, and the switch at a limit. Its own login ('main') comes first, further ones of the same
// person follow in the order they were added. With `rotate` on (off by default) the sessions move on to the next free
// sign-in once the active one reports its limit and come back to the first free one in the list once that limit is
// reset; all at their limits, they stay on the one last active. Kept per account in one file of its data, per machine,
// never synced; what an engine keeps besides (a token, a folder) is its own module's business.

import { randomUUID } from 'node:crypto';
import { bindAccount, currentAccount, readJson, writeJson } from './store.ts';

/** The account's own login, always first. */
export const OWN_LOGIN = 'main';
/** Further sign-ins per account and engine. */
export const SIGN_INS_MAX = 5;
/** Without a reset time from the engine: try the sign-in again after this long. */
const NO_RESET_S = 3600;

export interface SignInEntry {
    id: string;
    label: string;
    addedAt: string;
}

export interface RotationStored {
    rotate?: boolean;
    signIns?: SignInEntry[];
    /** Sign-in id → at its limit until (Unix seconds). */
    limited?: Record<string, number>;
    /** The sign-in last active: with all at their limits the sessions stay on it. */
    current?: string;
}

export type SignInChange = { account: string; reason: 'limit' | 'reset' | 'rotate_on' | 'rotate_off' | 'removed'; from?: string; to: string };

const nowS = () => Date.now() / 1000;

export class SignInRotation<S extends RotationStored = RotationStored> {
    private readonly file: string;
    private readonly listeners = new Set<(c: SignInChange) => void>();
    /** The reset of a sign-in's limit, per account. */
    private readonly timers = new Map<string, NodeJS.Timeout>();

    constructor(file: string) {
        this.file = file;
    }

    load(): S {
        return readJson<S>(this.file, {} as S);
    }

    save(s: S): void {
        writeJson(this.file, s);
    }

    rotateOn(): boolean {
        const s = this.load();
        return s.rotate === true && (s.signIns?.length ?? 0) > 0;
    }

    setRotate(on: boolean): void {
        const s = this.load();
        if ((s.rotate === true) === on) return;
        this.save({ ...s, rotate: on, ...(on ? {} : { limited: {} }) });
        this.changed(on ? 'rotate_on' : 'rotate_off');
    }

    /** The further sign-ins, without the own login. */
    entries(): SignInEntry[] {
        return this.load().signIns ?? [];
    }

    /** The account's sign-ins in their order: its own login first. */
    list(): { id: string; label: string }[] {
        return [{ id: OWN_LOGIN, label: '' }, ...this.entries().map(({ id, label }) => ({ id, label }))];
    }

    has(id: string): boolean {
        return this.entries().some((x) => x.id === id);
    }

    /** A new entry at the end of the list; throws past SIGN_INS_MAX. */
    add(label: string): string {
        const s = this.load();
        const list = s.signIns ?? [];
        if (list.length >= SIGN_INS_MAX) throw new Error(`at most ${SIGN_INS_MAX} further sign-ins`);
        const id = randomUUID().slice(0, 8);
        this.save({ ...s, signIns: [...list, { id, label: label.trim().slice(0, 80) || `#${list.length + 2}`, addedAt: new Date().toISOString() }] });
        return id;
    }

    /** Takes an entry out of the list; false when there was none. With the active one gone the sessions move. */
    remove(id: string): boolean {
        const s = this.load();
        if (!s.signIns?.some((x) => x.id === id)) return false;
        const wasActive = this.active() === id;
        const { [id]: _gone, ...limited } = s.limited ?? {};
        const signIns = s.signIns.filter((x) => x.id !== id);
        this.save({ ...s, signIns, limited, ...(signIns.length ? {} : { rotate: false }) });
        if (wasActive) this.changed('removed');
        return true;
    }

    rename(id: string, label: string): void {
        const s = this.load();
        if (!s.signIns?.some((x) => x.id === id)) return;
        this.save({ ...s, signIns: s.signIns.map((x) => (x.id === id ? { ...x, label: label.trim().slice(0, 80) || x.label } : x)) });
    }

    /** Until when a sign-in is at its limit (Unix seconds); undefined = free. */
    limitedUntil(id: string): number | undefined {
        const at = this.load().limited?.[id];
        return at && at > nowS() ? at : undefined;
    }

    /**
     * The sign-in the sessions run on now: the own login unless `rotate` is on; then the first in the list that is
     * free, or, all at their limits, the one last active: a switch would win nothing.
     */
    active(): string {
        if (!this.rotateOn()) return OWN_LOGIN;
        const list = this.list();
        const free = list.find((x) => !this.limitedUntil(x.id));
        if (free) return free.id;
        const current = this.load().current;
        return list.some((x) => x.id === current) ? current! : OWN_LOGIN;
    }

    /** The label to show for a sign-in: its own, or the own login's name in the user's words (`own`). */
    label(id: string, own: string): string {
        return id === OWN_LOGIN ? own : (this.list().find((x) => x.id === id)?.label ?? id);
    }

    /**
     * The sign-in `id` reached its limit. With `rotate` on it counts as at its limit until `resetsAt`; true when the
     * sessions move to another sign-in by it.
     */
    limit(id: string, resetsAt: number | undefined): boolean {
        if (!this.rotateOn()) return false;
        const before = this.active();
        const s = this.load();
        const until = resetsAt && resetsAt > nowS() ? resetsAt : nowS() + NO_RESET_S;
        if ((s.limited?.[id] ?? 0) >= until) return false;
        this.save({ ...s, limited: { ...s.limited, [id]: until }, current: before });
        this.schedule();
        const after = this.active();
        if (after === before) return false;
        this.changed('limit', before, after);
        return true;
    }

    /** Whether another own sign-in than `id` is free now. */
    otherFree(id: string): boolean {
        return this.rotateOn() && this.list().some((x) => x.id !== id && !this.limitedUntil(x.id));
    }

    onChange(fn: (c: SignInChange) => void): () => void {
        this.listeners.add(fn);
        return () => this.listeners.delete(fn);
    }

    private changed(reason: SignInChange['reason'], from?: string, to = this.active()): void {
        const c: SignInChange = { account: currentAccount(), reason, ...(from ? { from } : {}), to };
        for (const fn of this.listeners) fn(c);
    }

    /** Back to the first free sign-in in the list once the next limit is reset. */
    private schedule(): void {
        const account = currentAccount();
        const old = this.timers.get(account);
        if (old) clearTimeout(old);
        const next = Object.values(this.load().limited ?? {}).filter((at) => at > nowS()).sort((a, b) => a - b)[0];
        if (!next) return;
        const before = this.active();
        const t = setTimeout(bindAccount(() => {
            this.timers.delete(account);
            const after = this.active();
            if (after !== before) this.changed('reset', before, after);
            this.schedule();
        }), Math.max(0, (next - nowS()) * 1000) + 1000);
        t.unref();
        this.timers.set(account, t);
    }

    /** After a restart: the timers of the limits kept. */
    resumeTimers(): void {
        if (this.rotateOn()) this.schedule();
    }

    /** Tests: no timers left. */
    stopTimers(): void {
        for (const t of this.timers.values()) clearTimeout(t);
        this.timers.clear();
    }
}
