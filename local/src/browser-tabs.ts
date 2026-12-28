// One browser for the bots of a machine (wish of the user, 2026-12-28): a single window where every bot works in tabs,
// instead of a window per bot. Chrome knows tabs of one window only within one profile, so these bots share a profile
// and its sign-ins; what keeps them apart is this filter between a bot's browser tools (or its view in the app) and
// the browser's DevTools connection. Through it a bot sees, and so drives, only the tabs it opened itself and those
// they opened: to Playwright and Puppeteer the others do not exist.
//
// The tab in front is the user's: a tool opens its tabs in the background and may bring one to the front only while
// the front is its own bot's or nobody's. Otherwise a bot opening a tab would take the page from under the user's
// hands, in the middle of a password. The backend's own connections (the view, "Open the browser") are trusted.

import fs from 'node:fs';
import path from 'node:path';
import WebSocket from 'ws';

interface TargetInfo {
    targetId: string;
    type: string;
    openerId?: string;
}

interface Message {
    id?: number;
    method?: string;
    params?: Record<string, unknown>;
    result?: Record<string, unknown>;
    error?: unknown;
    sessionId?: string;
}

/** Who opened which tab of a shared browser, and which tab the user was last shown. */
interface Share {
    owners: Map<string, string>;
    front: string | null;
}

const FILE = 'openfolk-tabs.json';
/** The filter's own requests to the browser; far above what a client counts up to. */
const OWN_IDS = 1_900_000_000;
const shares = new Map<string, Share>();

/** Kept in the profile: a backend that takes a running browser over still knows whose tabs these are. */
function shareOf(profile: string): Share {
    let s = shares.get(profile);
    if (s) return s;
    s = { owners: new Map(), front: null };
    try {
        const kept = JSON.parse(fs.readFileSync(path.join(profile, FILE), 'utf8')) as { owners?: Record<string, string>; front?: string | null };
        for (const [id, owner] of Object.entries(kept.owners ?? {})) if (typeof owner === 'string') s.owners.set(id, owner);
        s.front = typeof kept.front === 'string' ? kept.front : null;
    } catch {
        // none yet
    }
    shares.set(profile, s);
    return s;
}

function keep(profile: string, s: Share): void {
    try {
        fs.writeFileSync(path.join(profile, FILE), JSON.stringify({ owners: Object.fromEntries(s.owners), front: s.front }), { mode: 0o600 });
    } catch {
        // the profile is gone with its browser
    }
}

/** The bot that opened this tab of the shared browser on `profile`; undefined for a tab of the user's own. */
export const tabOwner = (profile: string, targetId: string): string | undefined => shareOf(profile).owners.get(targetId);

/** A browser on this profile ended: its tabs are gone. */
export function forgetTabs(profile: string): void {
    shares.delete(profile);
    fs.rmSync(path.join(profile, FILE), { force: true });
}

/** What a message is, without parsing a screenshot: Chrome writes "id" or "method" first and "sessionId" last. */
function peek(raw: string): { id?: number; method?: string; sessionId?: string } | null {
    const head = /^\{"(?:id":(\d+)|method":"([^"]+)")/.exec(raw);
    if (!head) return null;
    const tail = /"sessionId":"([^"]+)"\}$/.exec(raw.length > 120 ? raw.slice(-120) : raw);
    return { ...(head[1] ? { id: Number(head[1]) } : { method: head[2] }), ...(tail ? { sessionId: tail[1] } : {}) };
}

/**
 * Connects `client` (a bot's browser tool, or the backend for a bot) to the browser at `browserUrl`, as `owner`.
 * `trusted`: the backend itself, which may bring a tab to the front for the user.
 */
export function shareTabs(client: WebSocket, browserUrl: string, o: { profile: string; owner: string; trusted: boolean }): void {
    const share = shareOf(o.profile);
    const browser = new WebSocket(browserUrl, { perMessageDeflate: false, maxPayload: 512 * 1024 * 1024 });
    /** From the client, until the browser's connection is open. */
    let early: string[] | null = [];
    /** The client's Target.createTarget still unanswered: a new tab may be one of them. */
    const creating = new Set<number>();
    /** Those of them that open in front. */
    const showing = new Set<number>();
    /** What the client asked that needs its answer looked at. */
    const asked = new Map<number, 'targets'>();
    /** From the browser, in order, while a new tab may still turn out to be this bot's. */
    let held: string[] = [];
    /** Sessions and tabs of others: the client never hears of them. */
    const hiddenSessions = new Set<string>();
    const hiddenTargets = new Set<string>();
    /** The client's sessions: the target each belongs to and its type. */
    const sessions = new Map<string, TargetInfo>();
    let ownId = OWN_IDS;
    /** Whether the client asked to hear of new targets; the filter always does, to see a popup come. */
    let discovers = false;

    const toBrowser = (m: Message) => { if (browser.readyState === WebSocket.OPEN) browser.send(JSON.stringify(m)); };
    const toClient = (raw: string) => { if (client.readyState === WebSocket.OPEN) client.send(raw); };
    const answer = (m: Message, result: Record<string, unknown> = {}) => toClient(JSON.stringify({ id: m.id, result, ...(m.sessionId ? { sessionId: m.sessionId } : {}) }));
    const own = (targetId: string, owner = o.owner) => {
        share.owners.set(targetId, owner);
        keep(o.profile, share);
    };
    /** The front is the user's while it shows another bot's tab. */
    const mayFront = () => {
        if (o.trusted || !share.front) return true;
        const owner = share.owners.get(share.front);
        return !owner || owner === o.owner;
    };
    const front = (targetId: string | null) => {
        if (share.front === targetId) return;
        share.front = targetId;
        keep(o.profile, share);
    };

    /** The browser's answer to a tab this client opened. */
    const opened = (m: Message) => {
        const targetId = m.result?.targetId;
        if (typeof targetId === 'string') {
            own(targetId);
            if (showing.has(m.id ?? 0)) front(targetId);
        }
        showing.delete(m.id ?? 0);
    };

    /** Whether this bot may see the target: null while a tab it is opening may still be this one. */
    const mine = (info: TargetInfo, parent?: string): boolean | null => {
        // a tab's frame, workers and the browser itself; the pages inside a "tab" target come after it and are asked again
        if (info.type !== 'page') return true;
        let owner = share.owners.get(info.targetId);
        // opened by a page (a popup), or inside one (a prerendered page): its bot's
        if (!owner) {
            const opener = info.openerId ? share.owners.get(info.openerId) : undefined;
            const from = opener ?? (parent && sessions.get(parent)?.type === 'page' ? o.owner : undefined);
            if (from) own(info.targetId, owner = from);
            // a popup opens in front whatever its bot may: the tab the user was shown comes back
            if (opener) {
                const shown = share.front ? share.owners.get(share.front) : undefined;
                if (shown && shown !== opener) toBrowser({ id: ++ownId, method: 'Target.activateTarget', params: { targetId: share.front } });
                else front(info.targetId);
            }
        }
        if (owner) return owner === o.owner;
        return creating.size ? null : false;
    };

    /** One message of the browser: true once it is dealt with, false while it has to wait for a tab's owner. */
    const fromBrowser = (raw: string): boolean => {
        const p = peek(raw);
        if (p && p.id === undefined && !p.method?.startsWith('Target.')) {
            if (!p.sessionId || !hiddenSessions.has(p.sessionId)) toClient(raw);
            return true;
        }
        if (p && p.id !== undefined && p.id < OWN_IDS && !creating.has(p.id) && !asked.has(p.id)) {
            if (!p.sessionId || !hiddenSessions.has(p.sessionId)) toClient(raw);
            return true;
        }
        let m: Message;
        try {
            m = JSON.parse(raw) as Message;
        } catch {
            return true;
        }
        if (m.sessionId && hiddenSessions.has(m.sessionId)) return true;
        if (m.id !== undefined) {
            if (m.id >= OWN_IDS) return true;
            if (creating.delete(m.id)) {
                opened(m);
            } else if (asked.get(m.id) === 'targets' && Array.isArray(m.result?.targetInfos)) {
                const all = m.result.targetInfos as TargetInfo[];
                // gone without this filter hearing of it (the backend was restarted meanwhile)
                const there = new Set(all.map((x) => x.targetId));
                let pruned = false;
                for (const id of share.owners.keys()) if (!there.has(id)) pruned = share.owners.delete(id) || pruned;
                if (pruned) keep(o.profile, share);
                m.result.targetInfos = all.filter((x) => mine(x) === true);
                raw = JSON.stringify(m);
            }
            asked.delete(m.id);
            toClient(raw);
            return true;
        }
        const params = m.params ?? {};
        const info = params.targetInfo as TargetInfo | undefined;
        if (m.method === 'Target.attachedToTarget' && info) {
            const yes = mine(info, m.sessionId);
            if (yes === null) return false;
            const session = String(params.sessionId);
            if (yes) {
                sessions.set(session, info);
            } else {
                // let go of it, or a tab of another bot waits for this client's go-ahead for ever
                hiddenSessions.add(session);
                hiddenTargets.add(info.targetId);
                if (params.waitingForDebugger) toBrowser({ id: ++ownId, method: 'Runtime.runIfWaitingForDebugger', sessionId: session });
                toBrowser({ id: ++ownId, method: 'Target.detachFromTarget', params: { sessionId: session }, ...(m.sessionId ? { sessionId: m.sessionId } : {}) });
                return true;
            }
        } else if ((m.method === 'Target.targetCreated' || m.method === 'Target.targetInfoChanged') && info) {
            const yes = mine(info, m.sessionId);
            if (yes === null) return false;
            if (!yes) hiddenTargets.add(info.targetId);
            if (!yes || !discovers) return true;
        } else if (m.method === 'Target.targetDestroyed' || m.method === 'Target.targetCrashed') {
            const id = String(params.targetId);
            if (m.method === 'Target.targetDestroyed') {
                if (share.owners.delete(id)) keep(o.profile, share);
                if (share.front === id) front(null);
            }
            const hidden = hiddenTargets.has(id);
            if (m.method === 'Target.targetDestroyed') hiddenTargets.delete(id);
            if (hidden || !discovers) return true;
        } else if (m.method === 'Target.detachedFromTarget') {
            const session = String(params.sessionId);
            sessions.delete(session);
            if (hiddenSessions.delete(session)) return true;
        }
        toClient(raw);
        return true;
    };

    const fromClient = (raw: string) => {
        let m: Message;
        try {
            m = JSON.parse(raw) as Message;
        } catch {
            return;
        }
        const params = m.params ?? {};
        if (m.method === 'Target.createTarget' && m.id !== undefined) {
            creating.add(m.id);
            // tabs of the one window, never a window of the bot's own (a context of its own has its window anyway)
            if (!params.browserContextId) params.newWindow = false;
            if (!mayFront()) params.background = true;
            if (!params.background) showing.add(m.id);
                toBrowser({ ...m, params });
            return;
        }
        if (m.method === 'Target.getTargets' && m.id !== undefined) asked.set(m.id, 'targets');
        if (m.method === 'Target.setDiscoverTargets') {
            discovers = params.discover === true;
            if (!discovers) {
                answer(m);
                return;
            }
        }
        const shows = m.method === 'Target.activateTarget' ? String(params.targetId)
            : m.method === 'Page.bringToFront' && m.sessionId ? sessions.get(m.sessionId)?.targetId : undefined;
        if (shows) {
            if (!mayFront()) {
                answer(m);
                return;
            }
            front(shows);
        }
        // the browser is everybody's: closing it closes this bot's tabs
        if (m.method === 'Browser.close') {
            for (const [id, owner] of share.owners) if (owner === o.owner) toBrowser({ id: ++ownId, method: 'Target.closeTarget', params: { targetId: id } });
            answer(m);
            return;
        }
        browser.send(raw);
    };

    client.on('message', (data) => {
        const raw = String(data);
        if (early) early.push(raw);
        else fromClient(raw);
    });
    browser.on('open', () => {
        const waiting = early ?? [];
        early = null;
        toBrowser({ id: ++ownId, method: 'Target.setDiscoverTargets', params: { discover: true } });
        for (const raw of waiting) fromClient(raw);
    });
    browser.on('message', (data) => {
        const raw = String(data);
        if (held.length) {
            held.push(raw);
            // the answer to a tab this client opened may be among them: it settles what waits
            const p = peek(raw);
            if (p?.id === undefined || !creating.has(p.id)) return;
            creating.delete(p.id);
            try {
                opened(JSON.parse(raw) as Message);
            } catch {
                // answered as it is, below
            }
            const waiting = held;
            held = [];
            for (let i = 0; i < waiting.length; i++) {
                if (fromBrowser(waiting[i])) continue;
                held = waiting.slice(i);
                break;
            }
            return;
        }
        if (!fromBrowser(raw)) held.push(raw);
    });
    const end = () => {
        if (client.readyState === WebSocket.OPEN || client.readyState === WebSocket.CONNECTING) client.close();
        if (browser.readyState === WebSocket.OPEN || browser.readyState === WebSocket.CONNECTING) browser.close();
    };
    client.on('close', end);
    client.on('error', end);
    browser.on('close', end);
    browser.on('error', end);
}
