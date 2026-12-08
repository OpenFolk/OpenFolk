// A bot's place in the team map (webapp/js/team-map.js), for its system prompt: whom it leads, who leads it, which
// section it belongs to. The user draws the map (the lead of all bots in the settings, a section's lead, a bot's
// section); the bots learn it here, so the map is more than a picture. A mission's team learns its own structure from
// the mission (missions.ts) and is left out. The line changes only with the map, so a session gets a new prompt only
// then (BotManager.orgChanged).

import { findBot, loadBots, loadCategories } from './bots.ts';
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
    const categories = loadCategories();
    const section = categories.find((c) => c.id === bot.category);
    const sectionLead = section?.lead && section.lead !== botId && bots.some((b) => b.id === section.lead) ? section.lead : '';
    const parts: string[] = [];
    if (botId === lead) {
        const heads = categories.filter((c) => c.lead && c.lead !== botId && bots.some((b) => b.id === c.lead)).map((c) => `${c.name}: ${named(c.lead!)}`);
        parts.push(t('persona.orgLeadAll', { heads: heads.length ? t('persona.orgHeads', { list: heads.join(', ') }) : '' }));
    }
    const led = categories.filter((c) => c.lead === botId);
    for (const c of led) {
        const members = bots.filter((b) => b.category === c.id && b.id !== botId).map((b) => named(b.id));
        parts.push(t('persona.orgLeadSection', { section: c.name, members: members.length ? members.join(', ') : t('persona.orgNobody') }));
    }
    if (!led.some((c) => c.id === section?.id)) {
        if (sectionLead) parts.push(t('persona.orgMember', { section: section!.name, lead: named(sectionLead) }));
        else if (section && lead && botId !== lead) parts.push(t('persona.orgSection', { section: section.name }));
    }
    // above a section's lead and every bot without one stands the lead of all bots
    if (lead && botId !== lead && !sectionLead) parts.push(t('persona.orgReports', { lead: named(lead) }));
    if (!parts.length) return '';
    return [...parts, t('persona.orgUser')].join(' ');
}
