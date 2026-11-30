// The result card (send_result): a bot closes a job with a title, links, checks and a screenshot; the app shows it as
// a card. Each check is matched against the shell commands the bot really ran in this turn: one that ran gets that
// call's output as its evidence and counts as run, one that did not stays "only stated". The entry's text becomes a
// plain fallback with everything in it, for older apps, push, search, the sync and results passed to other bots.

import type { ResultCard, ResultCheck, ToolCall } from '../../shared/protocol.ts';

export const RESULT_LIMITS = { title: 200, links: 5, checks: 20, name: 120, command: 500, output: 600 };

export interface ResultInput {
    title: string;
    links?: { label?: string; url: string }[];
    checks?: { name: string; command?: string; output?: string; ok: boolean }[];
}

/** Checks and trims what the bot gave; links only http and https. Throws with the reason. */
export function cleanResult(input: ResultInput): Omit<ResultCard, 'text'> {
    const title = input.title.replace(/\s+/g, ' ').trim().slice(0, RESULT_LIMITS.title);
    if (!title) throw new Error('title is empty');
    const links = (input.links ?? []).slice(0, RESULT_LIMITS.links).map((l) => {
        let u: URL;
        try { u = new URL(l.url); } catch { throw new Error(`not an address: ${l.url}`); }
        if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error(`only http and https links: ${l.url}`);
        return { label: (l.label ?? '').trim().slice(0, 80) || u.host, url: u.href };
    });
    const checks = (input.checks ?? []).slice(0, RESULT_LIMITS.checks).map((c): ResultCheck => ({
        name: c.name.trim().slice(0, RESULT_LIMITS.name),
        ...(c.command?.trim() ? { command: c.command.trim().slice(0, RESULT_LIMITS.command) } : {}),
        output: (c.output ?? '').trim().slice(-RESULT_LIMITS.output),
        ok: c.ok === true,
        ran: false,
    })).filter((c) => c.name);
    return { title, links, checks };
}

const SHELLS = new Set(['Bash', 'PowerShell', 'shell', 'command', 'exec_command']);
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

/**
 * A check with a command that ran in this turn takes that call's real output and its success; the summary of a call
 * may be shortened, so either may contain the other.
 */
export function matchChecks(checks: ResultCheck[], tools: ToolCall[]): ResultCheck[] {
    const shells = tools.filter((t) => SHELLS.has(t.name) || /bash|shell|command/i.test(t.name));
    return checks.map((c) => {
        if (!c.command) return c;
        const want = squash(c.command);
        const call = shells.findLast((t) => {
            const got = squash(t.summary.replace(/…$/, ''));
            return got.length >= 4 && (got.includes(want) || want.includes(got));
        });
        if (!call) return c;
        const output = (call.result ?? '').trim();
        return { ...c, ran: true, ok: c.ok && call.ok !== false, ...(output ? { output: output.slice(-RESULT_LIMITS.output) } : {}) };
    });
}

/** Tokens in and out, short: "12.3k in / 1.2k out". */
export function tokens(u: { inputTokens?: number; outputTokens?: number; cacheReadTokens?: number }): string {
    const k = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
    return `${k((u.inputTokens ?? 0) + (u.cacheReadTokens ?? 0))} in / ${k(u.outputTokens ?? 0)} out`;
}

/** The entry's text for everything that does not know the card: title, links, checks with evidence, the full answer. */
export function fallbackText(card: ResultCard): string {
    const lines = [`**${card.title}**`];
    for (const l of card.links) lines.push(`- ${l.label}: ${l.url}`);
    if (card.checks.length) {
        lines.push('');
        for (const c of card.checks) {
            const evidence = c.output ? ` → ${(c.output.split('\n').findLast(Boolean) ?? '').slice(0, 160)}` : '';
            lines.push(`- ${c.ok ? '✓' : '✗'} ${c.name}${c.command ? ` (\`${c.command.replace(/`/g, "'")}\`)` : ''}${evidence}${c.ran ? '' : ' [stated]'}`);
        }
    }
    const facts = [
        card.costUsd ? `US$ ${card.costUsd.toFixed(2)}${card.subscription ? ' (at API prices, subscription)' : ''}` : '',
        card.usage && (card.usage.inputTokens || card.usage.outputTokens) ? `${tokens(card.usage)} tokens` : '',
    ].filter(Boolean);
    if (facts.length) lines.push('', facts.join(' · '));
    if (card.text.trim()) lines.push('', card.text.trim());
    return lines.join('\n');
}
