// Links between facts: [[name]] in a fact's text names another fact, as in a vault of Markdown notes (the folder's
// knowledge/ opens in Obsidian as it is). Nothing is stored: links and the facts naming a fact are worked out from the
// texts a bot sees. A name is looked up in the fact's own scope first, then in the order the bot sees its scopes.

import type { KnowledgeFact, KnowledgeLink, KnowledgeLocation, KnowledgeRef, KnowledgeSection } from '../../shared/protocol.ts';

const LINK = /\[\[([a-z0-9][a-z0-9-]{0,39})(\|[^\]\n]*)?\]\]/g;
/** Code blocks and inline code: a [[name]] there is an example, not a link. */
const CODE = /```[\s\S]*?(```|$)|`[^`\n]*`/g;

const same = (a: KnowledgeLocation, b: KnowledgeLocation) => a.scope === b.scope && (a.key || '') === (b.key || '');

/** The names a text links to, each once, in their order. */
export function linksIn(text: string): string[] {
    const names: string[] = [];
    for (const m of text.replace(CODE, '').matchAll(LINK)) if (!names.includes(m[1])) names.push(m[1]);
    return names;
}

/** Where the fact `name` lies as seen from a fact in `from`; null if no scope in sight has it. */
export function resolveLink(sections: KnowledgeSection[], from: KnowledgeLocation, name: string): KnowledgeLocation | null {
    const has = (s: KnowledgeSection) => s.facts.some((f) => f.name === name);
    const own = sections.find((s) => same(s.location, from));
    if (own && has(own)) return own.location;
    return sections.find(has)?.location ?? null;
}

/** The sections with `links` and `backlinks` on every fact; a fact's link to itself counts as neither. */
export function withLinks(sections: KnowledgeSection[]): KnowledgeSection[] {
    const back = new Map<string, KnowledgeRef[]>();
    const key = (o: KnowledgeLocation, name: string) => `${o.scope}/${o.key || ''}/${name}`;
    const linked = sections.map((s) => s.facts.map((f): KnowledgeLink[] => linksIn(f.text).flatMap((name): KnowledgeLink[] => {
        const location = resolveLink(sections, s.location, name);
        if (!location) return [{ name }];
        if (same(location, s.location) && name === f.name) return [];
        const k = key(location, name);
        back.set(k, [...(back.get(k) ?? []), { location: s.location, name: f.name }]);
        return [{ name, location }];
    })));
    return sections.map((s, i) => ({
        ...s,
        facts: s.facts.map((f, j): KnowledgeFact => ({ ...f, links: linked[i][j], backlinks: back.get(key(s.location, f.name)) ?? [] })),
    }));
}

/** The text with every link to `from` pointing to `to`; an alias stays, code stays as it is. */
export function renameLinks(text: string, from: string, to: string): string {
    const relink = (part: string) => part.replace(LINK, (whole, name: string, alias: string | undefined) => (name === from ? `[[${to}${alias ?? ''}]]` : whole));
    let out = '';
    let at = 0;
    for (const m of text.matchAll(CODE)) {
        out += relink(text.slice(at, m.index)) + m[0];
        at = m.index + m[0].length;
    }
    return out + relink(text.slice(at));
}
