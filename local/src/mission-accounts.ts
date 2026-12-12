// Browser work in the accounts a mission made itself (#71, decided by the user on 2026-12-10): on the websites of the
// vault entries a team member stored for the mission (vault_store with the provider's url), the team's browser steps
// (signing in, settings, keys, limits) need no approval card, also outside a mission task and while the mission is
// paused. Ordering and paying keep the card: a step whose words, address or typed digits look like a purchase, a
// subscription or card data is never let through here. Accounts the user attached to a mission are not the mission's
// own and keep the card; so does every page outside those websites.

import type { Mission } from '../../shared/protocol.ts';
import { inTeam } from './mission-control.ts';
import { ofMission, type VaultEntry } from './vault.ts';

/** The steps of the bots' browser tools that may run without a card on a mission's account; not evaluate, run_code or uploads. */
const STEPS = new Set([
    'browser_navigate', 'browser_navigate_back', 'browser_click', 'browser_type', 'browser_fill_form', 'browser_select_option',
    'browser_press_key', 'browser_hover', 'browser_wait_for', 'browser_handle_dialog', 'browser_snapshot', 'browser_take_screenshot',
    'browser_find', 'browser_tabs',
    'navigate_page', 'click', 'fill', 'fill_form', 'hover', 'press_key', 'type_text', 'wait_for', 'handle_dialog',
    'take_snapshot', 'take_screenshot', 'select_page', 'list_pages',
]);
const SERVERS = ['mcp__playwright__', 'mcp__chrome-devtools__'];

/** Words of a purchase on a button, a field or in typed text (English and German). */
const PAY_WORDS = /\b(buy|purchase|order|checkout|check out|pay|payment|subscribe|subscription|upgrade|add (a )?card|credit card|card number|iban|kaufen|kauf|bestell\w*|bezahl\w*|zahlungspflichtig|zahlungsmittel|abonn\w*|kreditkarte|kartennummer|karte hinzufügen)\b/i;
/** Addresses of a checkout, a cart or a payment method; a billing page with its spending limit is allowed. */
const PAY_PAGES = /checkout|\/cart\b|\/basket\b|purchase|\/orders?\b|subscribe|upgrade|payment-method|payment_method|add-card|\/pay\b|\/kasse\b|warenkorb/i;
/** A card number typed in: 13 to 19 digits, spaces and dashes allowed between. */
const CARD_DIGITS = /\b(?:\d[ -]?){13,19}\b/;

/** The tool's own name without its server, if it is a step of the bots' browser tools. */
export function browserStep(toolName: string): string | null {
    const server = SERVERS.find((p) => toolName.startsWith(p));
    if (!server) return null;
    const step = toolName.slice(server.length);
    return STEPS.has(step) ? step : null;
}

/** A host as compared: lower case, without a leading "www.". */
function hostOf(url: string): string | null {
    try {
        const u = new URL(url);
        if (!/^https?:$/.test(u.protocol)) return null;
        return u.hostname.toLowerCase().replace(/^www\./, '');
    } catch {
        return null;
    }
}

/**
 * The websites of the accounts the mission made: entries of the mission with a website that a member of its team put
 * there (`by`); one the user typed in or attached is not among them.
 */
export function accountHosts(m: Pick<Mission, 'id' | 'vault' | 'team' | 'supervisor'>, entries: readonly VaultEntry[]): string[] {
    const hosts = entries.filter((e) => e.url && e.by && inTeam(m, e.by) && ofMission(e, m)).map((e) => hostOf(e.url!)).filter((h): h is string => !!h);
    return [...new Set(hosts)];
}

/** The account a page belongs to: its host or a subdomain of it. */
export function accountOf(url: string, hosts: readonly string[]): string | null {
    const h = hostOf(url);
    if (!h) return null;
    return hosts.find((a) => h === a || h.endsWith(`.${a}`)) ?? null;
}

/** Every string of a tool's input, to look for purchase words and card numbers. */
function texts(v: unknown, out: string[] = []): string[] {
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) for (const x of v) texts(x, out);
    else if (v && typeof v === 'object') for (const x of Object.values(v)) texts(x, out);
    return out;
}

/** Pages a browser shows that count: none of the browser's own (about:blank, chrome://, devtools). */
const realPages = (pages: readonly string[]) => pages.filter((p) => /^https?:/i.test(p));

/**
 * Whether a browser step may run without a card: it goes to (navigate) or acts on (everything else) a website of the
 * mission's accounts, every page the browser shows is on one, and nothing about it looks like ordering or paying.
 * Returns the account's host, or null when the card stays.
 */
export function accountStep(toolName: string, input: Record<string, unknown>, pages: readonly string[], hosts: readonly string[]): string | null {
    const step = browserStep(toolName);
    if (!step || !hosts.length) return null;
    const words = texts(input).join('\n');
    if (PAY_WORDS.test(words) || CARD_DIGITS.test(words)) return null;
    // going to an address leaves the page it is on: only where it goes counts
    const target = typeof input.url === 'string' && input.url ? input.url : '';
    if (target) return PAY_PAGES.test(target) ? null : accountOf(target, hosts);
    // a click, a field or a key acts on a page: which tab is in front the browser does not say, so every one counts
    const shown = realPages(pages);
    if (!shown.length || shown.some((p) => PAY_PAGES.test(p) || !accountOf(p, hosts))) return null;
    return accountOf(shown[0], hosts);
}
