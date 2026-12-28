// A bot's place in the team map (webapp/js/team-map.js), for its system prompt: whom it leads, who leads it, which
// section it belongs to. The user draws the map (the lead of all bots in the settings, a section's lead, a bot's
// section); the bots learn it here, so the map is more than a picture. A mission's team learns its own structure from
// the mission (missions.ts) and is left out. The line changes only with the map, so a session gets a new prompt only
// then (BotManager.orgChanged).

import type { Category } from '../../shared/protocol.ts';
import { categoriesAbove, categoryPath, findBot, loadBots, loadCategories, parentCategory, sortCategories } from './bots.ts';
import { loadSettings } from './settings.ts';
import { t } from './i18n.ts';

/** "Susanne (susanne)": the name, and the id message_bot takes. */
const named = (id: string): string => `${findBot(id)?.name ?? id} (${id})`;

/** The sentences on the bot's place in the map; '' when the map says nothing about it (no lead anywhere). */
export function orgLine(botId: string): string {
    const bots = loadBots();
    const bot = bots.find((b) => b.id === botId);
    if (!bot) return '';
    const leadAll = loadSettings().lead || '';
    const lead = bots.some((b) => b.id === leadAll) ? leadAll : '';
    const categories = sortCategories(loadCategories());
    /** The section's lead, unless there is none or it is this bot. */
    const leadOf = (c: Category | undefined): string => (c?.lead && c.lead !== botId && bots.some((b) => b.id === c.lead) ? c.lead : '');
    const path = (c: Category): string => categoryPath(c, categories);
    const section = categories.find((c) => c.id === bot.category);
    const sectionLead = leadOf(section);
    // The next lead up the sections (#139), for a section's lead and for a bot whose section has none
    const above = section && !sectionLead ? categoriesAbove(section, categories).find((c) => leadOf(c)) : undefined;
    /** Who stands directly below a section (undefined: the top): the lead of each section in it; one without a lead lets the next through, with its bots if asked. */
    const below = (c: Category | undefined, withBots: boolean): string[] => categories.filter((x) => parentCategory(x, categories)?.id === c?.id).flatMap((x) => {
        if (leadOf(x)) return [`${path(x)}: ${named(leadOf(x))}`];
        const own = withBots ? bots.filter((b) => b.category === x.id && b.id !== botId).map((b) => named(b.id)) : [];
        return [...(own.length ? [`${path(x)}: ${own.join(', ')}`] : []), ...below(x, withBots)];
    });
    const parts: string[] = [];
    if (botId === lead) {
        const heads = below(undefined, false);
        parts.push(t('persona.orgLeadAll', { heads: heads.length ? t('persona.orgHeads', { list: heads.join(', ') }) : '' }));
    }
    const led = categories.filter((c) => c.lead === botId);
    for (const c of led) {
        const members = bots.filter((b) => b.category === c.id && b.id !== botId).map((b) => named(b.id));
        parts.push(t('persona.orgLeadSection', { section: path(c), members: members.length ? members.join(', ') : t('persona.orgNobody') }));
        const units = below(c, true);
        if (units.length) parts.push(t('persona.orgBelow', { section: path(c), list: units.join('; ') }));
    }
    if (!led.some((c) => c.id === section?.id)) {
        if (sectionLead) parts.push(t('persona.orgMember', { section: path(section!), lead: named(sectionLead) }));
        else if (section && (lead || above) && botId !== lead) parts.push(t('persona.orgSection', { section: path(section) }));
    }
    // above a section's lead and every bot without one stands the lead of all bots
    if (above && botId !== lead) parts.push(t('persona.orgAbove', { section: path(above), lead: named(leadOf(above)) }));
    else if (lead && botId !== lead && !sectionLead) parts.push(t('persona.orgReports', { lead: named(lead) }));
    if (!parts.length) return '';
    return [...parts, t('persona.orgUser')].join(' ');
}
