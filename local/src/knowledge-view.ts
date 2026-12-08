// What the app and read_knowledge show of a bot's knowledge: its sections with what is worked out per fact (links,
// the facts naming it, how often it was read). Apart from knowledge.ts so that the store of the facts needs none of it.

import { loadGroups } from './bots.ts';
import { factKey, knowledgeSections } from './knowledge.ts';
import { withLinks } from './knowledge-links.ts';
import { allUse } from './knowledge-use.ts';
import type { Bot, Group, KnowledgeSection } from '../../shared/protocol.ts';

export function knowledgeView(bot: Bot, groups: Group[] = loadGroups()): KnowledgeSection[] {
    const use = allUse();
    return withLinks(knowledgeSections(bot, groups)).map((s) => ({
        ...s,
        facts: s.facts.map((f) => {
            const u = use[factKey(s.location, f.name)];
            return u ? { ...f, use: u } : f;
        }),
    }));
}
