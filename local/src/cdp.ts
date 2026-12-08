// A client for the Chrome DevTools Protocol over Node's own WebSocket: what the browser view (browser-view.ts) needs
// and nothing more. One connection to the browser; pages are reached through flattened sessions.

export interface Cdp {
    call<T = unknown>(method: string, params?: Record<string, unknown>, sessionId?: string): Promise<T>;
    on(listener: (method: string, params: Record<string, unknown>, sessionId?: string) => void): void;
    onClose(listener: () => void): void;
    close(): void;
}

interface Message {
    id?: number;
    result?: unknown;
    error?: { message: string };
    method?: string;
    params?: Record<string, unknown>;
    sessionId?: string;
}

export function connectCdp(url: string, timeoutMs = 10_000): Promise<Cdp> {
    return new Promise((ok, fail) => {
        const ws = new WebSocket(url);
        const waits = new Map<number, { ok: (v: unknown) => void; fail: (e: Error) => void }>();
        const listeners: ((method: string, params: Record<string, unknown>, sessionId?: string) => void)[] = [];
        const closers: (() => void)[] = [];
        let next = 0;
        let open = false;
        const timer = setTimeout(() => {
            ws.close();
            fail(new Error('browser did not answer'));
        }, timeoutMs);
        ws.addEventListener('open', () => {
            open = true;
            clearTimeout(timer);
            ok({
                call: <T>(method: string, params: Record<string, unknown> = {}, sessionId?: string) => new Promise<T>((res, rej) => {
                    if (ws.readyState !== WebSocket.OPEN) {
                        rej(new Error('browser connection closed'));
                        return;
                    }
                    const id = ++next;
                    waits.set(id, { ok: res as (v: unknown) => void, fail: rej });
                    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
                }),
                on: (l) => { listeners.push(l); },
                onClose: (l) => { closers.push(l); },
                close: () => ws.close(),
            });
        });
        ws.addEventListener('message', (ev) => {
            let m: Message;
            try {
                m = JSON.parse(String(ev.data)) as Message;
            } catch {
                return;
            }
            if (m.id) {
                const w = waits.get(m.id);
                waits.delete(m.id);
                if (m.error) w?.fail(new Error(m.error.message));
                else w?.ok(m.result);
            } else if (m.method) {
                for (const l of listeners) l(m.method, m.params ?? {}, m.sessionId);
            }
        });
        const ended = () => {
            clearTimeout(timer);
            if (!open) {
                fail(new Error('browser not reachable'));
                return;
            }
            const lost = [...waits.values()];
            waits.clear();
            for (const w of lost) w.fail(new Error('browser connection closed'));
            for (const c of closers.splice(0)) c();
        };
        ws.addEventListener('close', ended);
        // Node's WebSocket reports a refused connection only as an error, without "close"
        ws.addEventListener('error', () => { if (!open) ended(); });
    });
}
