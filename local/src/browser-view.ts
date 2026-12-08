// The view of a bot's browser in the app (webapp/js/browser-view.js): pictures of one tab through the screencast of
// the DevTools protocol, the user's clicks and keys back into the page. A second client next to the bot's own browser
// tool: both act on the same pages. Pictures go out only as fast as the app acknowledges them; a phone on a slow
// line would otherwise fill the relay's buffer until the relay drops it (relay/src/bridge.ts MAX_BUFFERED).

import type { BrowserInput, BrowserTab } from '../../shared/protocol.ts';
import type { Cdp } from './cdp.ts';

export type BrowserViewEnd = 'closed' | 'browser' | 'idle';

export type ViewOut =
    | { type: 'frame'; seq: number; data: string }
    | { type: 'state'; tabs: BrowserTab[]; active: string; shared: boolean }
    | { type: 'closed'; reason: BrowserViewEnd };

export interface BrowserView {
    input(input: BrowserInput): void;
    ack(seq: number): void;
    close(reason?: BrowserViewEnd): void;
}

interface TargetInfo {
    targetId: string;
    type: string;
    title: string;
    url: string;
}

/** Keys that are not a character: their Windows virtual key code, and the text Enter produces. */
const KEYS: Record<string, { vk: number; text?: string }> = {
    Enter: { vk: 13, text: '\r' }, Tab: { vk: 9 }, Backspace: { vk: 8 }, Delete: { vk: 46 }, Escape: { vk: 27 },
    ArrowLeft: { vk: 37 }, ArrowUp: { vk: 38 }, ArrowRight: { vk: 39 }, ArrowDown: { vk: 40 },
    Home: { vk: 36 }, End: { vk: 35 }, PageUp: { vk: 33 }, PageDown: { vk: 34 }, ' ': { vk: 32, text: ' ' },
};
const BUTTONS = { left: 1, right: 2, middle: 4 } as const;

/** What the address field opens: http and https only; file: and chrome: would show the machine itself. */
export function browserUrl(typed: string): string | null {
    const t = typed.trim();
    const url = /^[a-z][a-z0-9+.-]*:/i.test(t) && !/^[^:/]+:\d+(\/|$)/.test(t) ? t : 'https://' + t;
    try {
        const u = new URL(url);
        return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
    } catch {
        return null;
    }
}

export async function openBrowserView(cdp: Cdp, opts: {
    width: number;
    height: number;
    shared: boolean;
    send: (f: ViewOut) => void;
    ackTimeoutMs?: number;
}): Promise<BrowserView> {
    const ackTimeout = opts.ackTimeoutMs ?? 2000;
    const tabs = new Map<string, TargetInfo>();
    let active = '';
    let session = '';
    let size = { w: 1280, h: 900 };
    let seq = 0;
    let latest: string | null = null;
    let waiting: ReturnType<typeof setTimeout> | null = null;
    let pressed = 0;
    let ended = false;
    /** The tab asked for last; an older show() that finishes later gives way. */
    let showing = '';
    /** Tabs in the order they were shown, the last one last: a closed tab gives way to the one before it. */
    const shown: string[] = [];

    const quiet = (p: Promise<unknown>) => { p.catch(() => undefined); };
    const state = () => {
        if (!ended) opts.send({ type: 'state', tabs: [...tabs.values()].map((x) => ({ id: x.targetId, title: x.title, url: x.url })), active, shared: opts.shared });
    };

    const pump = () => {
        if (ended || waiting || latest === null) return;
        const data = latest;
        latest = null;
        opts.send({ type: 'frame', seq: ++seq, data });
        waiting = setTimeout(() => {
            waiting = null;
            pump();
        }, ackTimeout);
    };

    const show = async (targetId: string) => {
        showing = targetId;
        shown.splice(0, shown.length, ...shown.filter((x) => x !== targetId), targetId);
        if (session) {
            quiet(cdp.call('Page.stopScreencast', {}, session));
            quiet(cdp.call('Target.detachFromTarget', { sessionId: session }));
            session = '';
        }
        active = targetId;
        // a tab in the background does not paint
        await cdp.call('Target.activateTarget', { targetId }).catch(() => undefined);
        const s = (await cdp.call<{ sessionId: string }>('Target.attachToTarget', { targetId, flatten: true })).sessionId;
        if (ended || showing !== targetId) {
            quiet(cdp.call('Target.detachFromTarget', { sessionId: s }));
            return;
        }
        session = s;
        latest = null;
        await cdp.call('Page.enable', {}, s);
        // twice the app's size for sharp text on a phone, never more than a desktop page
        await cdp.call('Page.startScreencast', {
            format: 'jpeg', quality: 60, everyNthFrame: 1,
            maxWidth: Math.min(1920, Math.round(opts.width * 2)), maxHeight: Math.min(1920, Math.round(opts.height * 2)),
        }, s);
        state();
    };

    cdp.on((method, params, sessionId) => {
        if (ended) return;
        if (method === 'Page.screencastFrame') {
            // every picture is acknowledged to the browser at once, or it sends no more; the app's pace is ours to keep
            quiet(cdp.call('Page.screencastFrameAck', { sessionId: params.sessionId }, sessionId));
            if (sessionId !== session) return;
            const meta = params.metadata as { deviceWidth?: number; deviceHeight?: number } | undefined;
            if (meta?.deviceWidth && meta.deviceHeight) size = { w: meta.deviceWidth, h: meta.deviceHeight };
            latest = String(params.data);
            pump();
        } else if (method === 'Target.targetCreated' || method === 'Target.targetInfoChanged') {
            const info = params.targetInfo as TargetInfo;
            if (info.type !== 'page') return;
            const isNew = !tabs.has(info.targetId);
            tabs.set(info.targetId, info);
            // a page the bot or a link opens is where the work goes on
            if (isNew) quiet(show(info.targetId));
            else state();
        } else if (method === 'Target.targetDestroyed') {
            const id = String(params.targetId);
            if (!tabs.delete(id)) return;
            const rest = shown.findLast((x) => tabs.has(x)) ?? [...tabs.keys()].at(-1);
            if (id === active && rest) quiet(show(rest));
            else {
                if (id === active) {
                    active = '';
                    session = '';
                }
                state();
            }
        }
    });

    const point = (x: number, y: number) => ({ x: Math.round(Math.max(0, Math.min(1, x)) * size.w), y: Math.round(Math.max(0, Math.min(1, y)) * size.h) });

    const view: BrowserView = {
        input(input) {
            if (ended) return;
            if (input.kind === 'goto' && !session) {
                const url = browserUrl(input.url);
                if (url) quiet(cdp.call('Target.createTarget', { url }));
                return;
            }
            if (!session) return;
            switch (input.kind) {
                case 'mouse': {
                    const button = input.button ?? 'left';
                    if (input.action === 'down') pressed |= BUTTONS[button];
                    if (input.action === 'up') pressed &= ~BUTTONS[button];
                    quiet(cdp.call('Input.dispatchMouseEvent', {
                        type: input.action === 'down' ? 'mousePressed' : input.action === 'up' ? 'mouseReleased' : 'mouseMoved',
                        ...point(input.x, input.y), button: input.action === 'move' && !pressed ? 'none' : button, buttons: pressed,
                        ...(input.action === 'move' ? {} : { clickCount: 1 }),
                    }, session));
                    break;
                }
                case 'wheel':
                    quiet(cdp.call('Input.dispatchMouseEvent', { type: 'mouseWheel', ...point(input.x, input.y), deltaX: input.dx, deltaY: input.dy }, session));
                    break;
                case 'text':
                    quiet(cdp.call('Input.insertText', { text: input.text }, session));
                    break;
                case 'key': {
                    const known = KEYS[input.key];
                    const mods = input.modifiers ?? 0;
                    // with Ctrl, Alt or Meta a letter is a shortcut, not text
                    const char = input.key.length === 1 && !(mods & 7) ? input.key : known?.text;
                    quiet(cdp.call('Input.dispatchKeyEvent', {
                        type: input.action === 'up' ? 'keyUp' : char ? 'keyDown' : 'rawKeyDown',
                        key: input.key, code: input.code, modifiers: mods,
                        windowsVirtualKeyCode: known?.vk ?? (input.key.length === 1 ? input.key.toUpperCase().charCodeAt(0) : 0),
                        ...(char && input.action === 'down' ? { text: char } : {}),
                    }, session));
                    break;
                }
                case 'goto': {
                    const url = browserUrl(input.url);
                    if (url) quiet(cdp.call('Page.navigate', { url }, session));
                    break;
                }
                case 'nav':
                    if (input.action === 'reload') quiet(cdp.call('Page.reload', {}, session));
                    // "home" is the backend's (agent.ts: the folder's website)
                    else if (input.action !== 'home') {
                        const s = session;
                        quiet(cdp.call<{ currentIndex: number; entries: { id: number }[] }>('Page.getNavigationHistory', {}, s).then((h) => {
                            const entry = h.entries[h.currentIndex + (input.action === 'back' ? -1 : 1)];
                            return entry ? cdp.call('Page.navigateToHistoryEntry', { entryId: entry.id }, s) : undefined;
                        }));
                    }
                    break;
                case 'tab':
                    if (tabs.has(input.tabId) && input.tabId !== active) quiet(show(input.tabId));
                    break;
            }
        },
        ack(n) {
            if (n !== seq || !waiting) return;
            clearTimeout(waiting);
            waiting = null;
            pump();
        },
        close(reason = 'closed') {
            if (ended) return;
            ended = true;
            if (waiting) clearTimeout(waiting);
            if (session && reason !== 'browser') {
                quiet(cdp.call('Page.stopScreencast', {}, session));
                quiet(cdp.call('Target.detachFromTarget', { sessionId: session }));
            }
            opts.send({ type: 'closed', reason });
            // the calls above go out before the socket closes
            setTimeout(() => cdp.close(), 100);
        },
    };
    cdp.onClose(() => view.close('browser'));

    const { targetInfos } = await cdp.call<{ targetInfos: TargetInfo[] }>('Target.getTargets');
    for (const info of targetInfos) if (info.type === 'page') tabs.set(info.targetId, info);
    await cdp.call('Target.setDiscoverTargets', { discover: true });
    let first = [...tabs.keys()].at(-1);
    if (!first) {
        first = (await cdp.call<{ targetId: string }>('Target.createTarget', { url: 'about:blank' })).targetId;
        if (!tabs.has(first)) tabs.set(first, { targetId: first, type: 'page', title: '', url: 'about:blank' });
    }
    if (!showing) await show(first);
    return view;
}
