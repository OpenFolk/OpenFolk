// Claude's sign-in on a machine without a desktop someone sees (a server, a container with a virtual display): the
// CLI runs here as on a desktop (`claude auth login`), but its BROWSER is a small opener that hands the link to a
// browser of its own, which the app shows as a browser view (botId SIGN_IN_VIEW). Anthropic's own page signs in, the
// redirect goes to the CLI on localhost in the same machine, and OpenFolk never sees a code or a token. The browser
// runs with a throwaway profile, removed with the sign-in's end: the claude.ai session in it is of no further use.
// Headless Chrome fails Cloudflare's check in front of claude.ai, so this needs a display (Xvfb in the image).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findBrowser, startBotBrowser, stopBotBrowser } from './bot-browser.ts';
import { showWebsite } from './bot-website.ts';
import { connectCdp } from './cdp.ts';
import { startClaudeLogin, stopClaudeLogin, type ClaudeLoginReport } from './engine-login.ts';
import { t } from './i18n.ts';

/** The botId of the browser view that shows the sign-in; no bot can have it (ids are UUIDs). */
export const SIGN_IN_VIEW = '@claude-sign-in';

/** `view`: Anthropic's page is open in the browser, the app shows it; then the outcome. */
export type ViewLoginReport = { state: 'view' } | Exclude<ClaudeLoginReport, { state: 'browser' }>;

interface Current {
    dir: string;
    profile: string;
    wsUrl: string | null;
    look?: NodeJS.Timeout;
}

let current: Current | null = null;

/** Linux with a display nobody sits at (hasDesktop said no) and a browser: the sign-in can go through a view. */
export function viewLoginPossible(env: NodeJS.ProcessEnv = process.env): boolean {
    return process.platform === 'linux' && Boolean(env.DISPLAY) && findBrowser(env) !== null;
}

/** The browser of the running sign-in, once it runs; null without one. */
export function viewLoginBrowser(): { profile: string; wsUrl: string } | null {
    return current?.wsUrl ? { profile: current.profile, wsUrl: current.wsUrl } : null;
}

function end(c: Current): void {
    if (current === c) current = null;
    clearInterval(c.look);
    void stopBotBrowser(c.profile).catch(() => undefined).finally(() => fs.rmSync(c.dir, { recursive: true, force: true }));
}

/** Ends the running sign-in, the CLI included, without an outcome. */
export function stopViewLogin(): void {
    if (!current) return;
    end(current);
    stopClaudeLogin();
}

/**
 * Starts the sign-in, or starts over (a second tap: a view closed too early). `cmd` stands in for the CLI in tests;
 * it gets the opener in BROWSER like the real one.
 */
export function startViewLogin(report: (r: ViewLoginReport) => void, opts: {
    exe?: string | null;
    /** Tests only: claude.ai turns a headless browser away. */
    headless?: boolean;
    cmd?: () => [string, string[]];
    linkTimeoutMs?: number;
} = {}): void {
    stopViewLogin();
    const exe = opts.exe === undefined ? findBrowser(process.env) : opts.exe;
    if (!exe) {
        report({ state: 'failed', message: t('browser.none') });
        return;
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-claude-sign-in-'));
    const c: Current = { dir, profile: path.join(dir, 'profile'), wsUrl: null };
    current = c;
    const link = path.join(dir, 'link');
    const opener = path.join(dir, 'open-link');
    fs.writeFileSync(opener, '#!/bin/sh\nprintf \'%s\' "$1" > "$OPENFOLK_SIGN_IN_LINK"\n', { mode: 0o700 });
    const fail = (message: string) => {
        if (current !== c) return;
        end(c);
        stopClaudeLogin();
        report({ state: 'failed', message });
    };
    startClaudeLogin((r) => {
        // `browser` only says the CLI runs; the link comes through the opener
        if (current !== c || r.state === 'browser') return;
        end(c);
        report(r);
    }, opts.cmd, { BROWSER: opener, OPENFOLK_SIGN_IN_LINK: link });
    startBotBrowser(c.profile, { exe, headless: opts.headless ?? false }).then((b) => {
        if (current !== c) {
            void stopBotBrowser(b.profile);
            return;
        }
        c.wsUrl = b.wsUrl;
        const began = Date.now();
        c.look = setInterval(() => {
            let url = '';
            try {
                url = fs.readFileSync(link, 'utf8').trim();
            } catch { /* not yet */ }
            if (/^https:\/\/\S+$/.test(url)) {
                clearInterval(c.look);
                show(b.wsUrl, url).then(() => {
                    if (current === c) report({ state: 'view' });
                }, (e: Error) => fail(e.message));
            } else if (Date.now() - began > (opts.linkTimeoutMs ?? 30_000)) fail(t('engine.signInNoLink'));
        }, 250);
    }, (e: Error) => fail(e.message));
}

async function show(wsUrl: string, url: string): Promise<void> {
    const cdp = await connectCdp(wsUrl, 5000);
    try {
        await showWebsite(cdp, url);
    } finally {
        cdp.close();
    }
}
