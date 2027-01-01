// Sync between machines: every machine keeps a full copy of bots, groups, routines, knowledge, push
// subscriptions, settings and history. Changes go via the relay to the other backends; when merging, the newer
// state (updatedAt) wins, tombstones prevent resurrection. The relay only passes the data through and stores nothing.

import { loadActivity, mergeActivity } from './activity.ts';
import { loadBots, loadGroups, saveBots, saveGroups, loadCategories, saveCategories } from './bots.ts';
import { e2eEnabled } from './e2e.ts';
import { allChats, deleteHistory, dropUntil, mergeHistory, readHistory } from './history.ts';
import { allFacts, mergeKnowledge } from './knowledge.ts';
import { migrateEntries, migrateSnapshot } from './migrate.ts';
import { clearedAt, loadPersonChats, mergePersonChats } from './people.ts';
import { identityForSync, mergeIdentity } from './identity.ts';
import { loadPinned, mergePinned } from './pinned.ts';
import { mergePushSettings, mergeSubscriptions, pushSettings, subscriptions } from './push.ts';
import { loadMissions, saveMissions } from './missions.ts';
import { mergeContacts, mergePolicy, storedContacts, storedPolicy } from './remote-contacts.ts';
import { loadRoutines, saveRoutines } from './routines.ts';
import { applySeen, loadSeen } from './seen.ts';
import { keysForSync, loadSettings, mergeApiKeys, mergeSettings } from './settings.ts';
import { saveTombstones, tombstones } from './store.ts';
import { loadNotifications, saveNotifications } from './notifications.ts';
import { loadOrders, loadTargets, saveOrders, saveTargets } from './hosting.ts';
import { connectorForSync, mergeConnector } from './remote-mcp.ts';
import { mergeVault, vaultForSync } from './vault.ts';
import { loadChatHomes, saveChatHomes } from './chat-homes.ts';
import { botIdOf, isPerson, personOf, type Bot, type Category, type ChatHome, type Group, type HistoryEntry, type KnowledgeLocation, type Mission, type HostingOrder, type HostingTarget, type Routine, type Snapshot, type AppNotification } from '../../shared/protocol.ts';

/** This many entries per chat go along with the first sync. */
export const HISTORY_PER_CHAT = 300;
/**
 * At most this much history (JSON) per peer frame. In one snapshot the history of a busy
 * machine is tens of MB; over a home uplink that frame takes longer than the relay waits for a pong (pongs queue
 * behind it), so the relay dropped the connection, and the next connection started the same frame again.
 */
export const HISTORY_PART_BYTES = 256 * 1024;

/**
 * The whole history in parts, for a backend from before history_offer (history-sync.ts):
 * parts of at most HISTORY_PART_BYTES (a single larger entry stays whole).
 */
export function historyParts(): { chatId: string; entries: HistoryEntry[] }[] {
    const parts: { chatId: string; entries: HistoryEntry[] }[] = [];
    for (const chatId of allChats()) {
        let entries: HistoryEntry[] = [];
        let bytes = 0;
        for (const e of readHistory(chatId, HISTORY_PER_CHAT)) {
            const size = Buffer.byteLength(JSON.stringify(e));
            if (entries.length && bytes + size > HISTORY_PART_BYTES) {
                parts.push({ chatId, entries });
                entries = [];
                bytes = 0;
            }
            entries.push(e);
            bytes += size;
        }
        if (entries.length) parts.push({ chatId, entries });
    }
    return parts;
}

export function snapshot(withHistory: boolean): Snapshot {
    const s: Snapshot = {
        bots: loadBots().map(({ sessionId: _s, ...b }) => b as Bot),
        groups: loadGroups(),
        categories: loadCategories(),
        routines: loadRoutines(),
        knowledge: allFacts(),
        deleted: tombstones(),
        push: subscriptions(),
        pushSettings: pushSettings(),
        settings: loadSettings(),
        apiKeys: keysForSync(),
        pinned: loadPinned(),
        seen: loadSeen(),
        personChats: loadPersonChats(),
        identity: identityForSync(),
        remoteContacts: storedContacts(),
        contactPolicy: storedPolicy(),
        notifications: loadNotifications(),
        hosting: loadTargets(),
        hostingOrders: loadOrders(),
        vault: vaultForSync(),
        assistants: e2eEnabled ? connectorForSync() : undefined,
        missions: loadMissions(),
        chatHomes: loadChatHomes(),
    };
    if (withHistory) {
        s.activity = loadActivity();
        s.history = {};
        for (const chatId of allChats()) s.history[chatId] = readHistory(chatId, HISTORY_PER_CHAT);
    }
    return s;
}

export interface MergeResult {
    /** Bots, groups or routines have changed */
    config: boolean;
    /** Bots whose persona/folder/model changed (reload the session) */
    botsChanged: string[];
    /** Bots that changed machines, as they were before (their sessions may have to follow them) */
    botsMoved: Bot[];
    /** deleted bots (end the session) */
    botsDeleted: string[];
    /** conversations deleted on the other machine (end the session) */
    chatsDeleted: string[];
    /** scopes with changed knowledge */
    knowledge: KnowledgeLocation[];
    /** chats with new history entries */
    history: string[];
    /** bots whose main chat another machine moved into a conversation (the browsers get it empty) */
    mainCleared: string[];
    /** push settings taken over from the other machine */
    pushSettings: boolean;
    /** shared settings or API keys taken over from the other machine */
    settings: boolean;
    /** pinned messages taken over from the other machine */
    pinned: boolean;
    /** read state taken over from the other machine */
    seen: boolean;
    /** favorite, mute or deletion of person chats taken over from the other machine */
    personChats: boolean;
    /** the account's keys for chats across relays taken over from the other machine (the relay hears of the public half) */
    identity: boolean;
    /** contacts on other relays or who may write from there taken over from the other machine */
    remoteContacts: boolean;
    /** vault entries taken over from the other machine (the sessions get a new environment) */
    vault: boolean;
    /** the connector for voice assistants taken over from the other machine */
    assistants?: boolean;
    /** points "for you to do" taken over from the other machine */
    todos: boolean;
    /** notifications (new ones or newer reads) taken over from the other machine */
    notifications: boolean;
    /** hosting targets or their orders taken over from the other machine */
    hosting: boolean;
    /** missions taken over from the other machine */
    missions: boolean;
    /** Conversations that changed machines on their own, with the machine they had here ('' = their bot's) */
    chatsMoved: { chatId: string; from: string }[];
}

function newer(a: { updatedAt?: string } | undefined, b: { updatedAt?: string }): boolean {
    return !a || (b.updatedAt ?? '') > (a.updatedAt ?? '');
}

/** Merges items by id: the newer state wins, tombstones take precedence over older states. */
function mergeById<T extends { id: string; updatedAt?: string }>(
    own: T[], others: T[], kind: string, dead: Record<string, string>,
): { list: T[]; changed: T[]; removed: T[] } {
    const map = new Map(own.map((e) => [e.id, e]));
    const changed: T[] = [];
    for (const f of others) {
        const tomb = dead[`${kind}:${f.id}`];
        if (tomb && tomb >= (f.updatedAt ?? '')) continue;
        if (newer(map.get(f.id), f)) {
            map.set(f.id, f);
            changed.push(f);
        }
    }
    const removed: T[] = [];
    for (const [id, e] of map) {
        const tomb = dead[`${kind}:${id}`];
        if (tomb && tomb >= (e.updatedAt ?? '')) {
            map.delete(id);
            removed.push(e);
        }
    }
    return { list: [...map.values()], changed, removed };
}

/** Merges a snapshot of another machine; snapshots of backends with the old (German) data format are mapped first. */
export function merge(incoming: Snapshot): MergeResult {
    const s = migrateSnapshot(incoming);
    const result: MergeResult = {
        config: false, botsChanged: [], botsMoved: [], botsDeleted: [], chatsDeleted: [], knowledge: [], history: [], mainCleared: [], pushSettings: false, settings: false, pinned: false, seen: false, personChats: false, identity: false, remoteContacts: false,
        vault: false, missions: false, todos: false, notifications: false, hosting: false, chatsMoved: [],
    };

    // Unite tombstones (the later one wins)
    const dead = tombstones();
    let deadChanged = false;
    for (const [k, t] of Object.entries(s.deleted ?? {})) {
        if (!dead[k] || t > dead[k]) {
            // Conversation deleted on the other machine: delete its history here too
            if (!dead[k] && k.startsWith('chat:')) {
                deleteHistory(k.slice(5));
                result.chatsDeleted.push(k.slice(5));
            }
            dead[k] = t;
            deadChanged = true;
        }
    }
    if (deadChanged) saveTombstones(dead);

    const oldBots = loadBots();
    const bots = mergeById<Bot>(oldBots, (s.bots ?? []).map(({ sessionId: _s, ...b }) => b as Bot), 'bot', dead);
    // A newer edit from a machine that missed the clearing of the main chat must not undo it
    for (const b of bots.changed) {
        const kept = oldBots.find((x) => x.id === b.id)?.mainClearedAt;
        if (kept && kept > (b.mainClearedAt ?? '')) b.mainClearedAt = kept;
    }
    if (bots.changed.length || bots.removed.length) {
        // Session ids stay local (loadBots takes them from sessions.json)
        saveBots(bots.list);
        result.config = true;
        for (const b of bots.changed) {
            const old = oldBots.find((x) => x.id === b.id);
            if (old && (old.folder !== b.folder || old.model !== b.model || old.tone !== b.tone || old.name !== b.name || old.area !== b.area || old.role !== b.role)) {
                result.botsChanged.push(b.id);
            }
            if (old && old.machine !== b.machine) result.botsMoved.push(old);
            if (b.mainClearedAt && b.mainClearedAt !== old?.mainClearedAt) {
                dropUntil(b.id, b.mainClearedAt);
                result.mainCleared.push(b.id);
            }
        }
        result.botsDeleted = bots.removed.map((b) => b.id);
        for (const b of bots.removed) {
            deleteHistory(b.id);
            for (const c of b.conversations ?? []) deleteHistory(`${b.id}~${c.id}`);
        }
    }

    const groups = mergeById<Group>(loadGroups(), s.groups ?? [], 'group', dead);
    if (groups.changed.length || groups.removed.length) {
        saveGroups(groups.list);
        result.config = true;
        for (const g of groups.removed) deleteHistory(`g:${g.id}`);
    }

    const categories = mergeById<Category>(loadCategories(), s.categories ?? [], 'category', dead);
    if (categories.changed.length || categories.removed.length) {
        saveCategories(categories.list);
        result.config = true;
    }

    const hosting = mergeById<HostingTarget>(loadTargets(), s.hosting ?? [], 'hosting', dead);
    if (hosting.changed.length || hosting.removed.length) {
        saveTargets(hosting.list);
        result.hosting = true;
    }
    const orders = mergeById<HostingOrder>(loadOrders(), s.hostingOrders ?? [], 'hosting-order', dead);
    if (orders.changed.length || orders.removed.length) {
        saveOrders(orders.list);
        result.hosting = true;
    }

    // s.todos of older machines is left alone: the points live in the tasks.md of the bots' folders now (todos.ts)

    // No tombstones: their age removes them on every machine alike
    const notifications = mergeById<AppNotification>(loadNotifications(), (s.notifications ?? []).filter((x) => x && typeof x.ts === 'string'), 'notification', {});
    if (notifications.changed.length) {
        saveNotifications(notifications.list);
        result.notifications = true;
    }

    const routines = mergeById<Routine>(loadRoutines(), s.routines ?? [], 'routine', dead);
    if (routines.changed.length || routines.removed.length) {
        saveRoutines(routines.list);
        result.config = true;
    }

    // A mission is changed on its own machine (cycles, the user's frames); the others only follow it
    const missions = mergeById<Mission>(loadMissions(), s.missions ?? [], 'mission', dead);
    if (missions.changed.length || missions.removed.length) {
        saveMissions(missions.list);
        result.missions = true;
    }

    // A conversation's own machine; a deleted chat or bot takes its entry along
    const oldHomes = loadChatHomes();
    const gone = (h: ChatHome) => !!(dead[`chat:${h.id}`] || dead[`bot:${botIdOf(h.id)}`]);
    const homes = mergeById<ChatHome>(oldHomes, (s.chatHomes ?? []).filter((h) => h && typeof h.id === 'string' && typeof h.machine === 'string'), 'chat-home', dead);
    const kept = homes.list.filter((h) => !gone(h));
    if (homes.changed.length || kept.length !== homes.list.length || homes.removed.length) {
        saveChatHomes(kept);
        result.config = true;
        for (const h of homes.changed) {
            const from = oldHomes.find((x) => x.id === h.id)?.machine ?? '';
            if (from !== h.machine && !gone(h)) result.chatsMoved.push({ chatId: h.id, from });
        }
    }

    // Even without knowledge in the snapshot: new tombstones can affect facts present here
    if (s.knowledge || deadChanged) result.knowledge = mergeKnowledge(s.knowledge ?? {}, dead);

    result.vault = mergeVault(s.vault, dead);
    result.assistants = mergeConnector(s.assistants);

    mergeActivity(s.activity, dead);

    mergeSubscriptions(s.push ?? []);
    result.pushSettings = mergePushSettings(s.pushSettings);
    // The API keys count as settings: browsers see which are stored
    const keys = mergeApiKeys(s.apiKeys);
    result.settings = mergeSettings(s.settings) || keys;
    result.pinned = mergePinned(s.pinned).length > 0;
    result.seen = Object.keys(applySeen(s.seen)).length > 0;
    result.identity = mergeIdentity(s.identity);
    const contactsChanged = mergeContacts(s.remoteContacts);
    result.remoteContacts = mergePolicy(s.contactPolicy) || contactsChanged;
    const people = mergePersonChats(s.personChats);
    result.personChats = people.changed;
    for (const id of people.cleared) dropUntil(`p:${id}`, clearedAt(id));

    const botsNow = s.history ? loadBots() : [];
    for (const [chatId, entries] of Object.entries(s.history ?? {})) {
        if (mergeChat(chatId, entries, dead, botsNow)) result.history.push(chatId);
    }
    return result;
}

/** A chat's entries of another machine into its history here, unless the chat is deleted; whether anything was new. */
function mergeChat(chatId: string, entries: HistoryEntry[], dead: Record<string, string>, botsNow: Bot[]): boolean {
    if (!/^([gp]:[a-z0-9-]+|p:[a-z0-9._-]+@[a-z0-9.:-]+|[a-z0-9-]+(~[a-z0-9]+)?)$/.test(chatId)) return false;
    if (isPerson(chatId)) {
        // Deleted here: what another machine still has from before stays away
        const cleared = clearedAt(personOf(chatId));
        return mergeHistory(chatId, cleared ? entries.filter((e) => e.ts > cleared) : entries) > 0;
    }
    if (dead[`bot:${botIdOf(chatId)}`] || dead[`chat:${chatId}`] || (chatId.startsWith('g:') && dead[`group:${chatId.slice(2)}`])) return false;
    // A main chat moved into a conversation: what a machine still sends from before stays away
    const cleared = /^[a-z0-9-]+$/.test(chatId) ? botsNow.find((b) => b.id === chatId)?.mainClearedAt : undefined;
    return mergeHistory(chatId, cleared ? entries.filter((e) => e.ts > cleared) : entries) > 0;
}

/**
 * Entries of one chat from another machine (every entry it records while both are awake, and the parts of the history
 * sync): the history part of merge() alone. The whole merge loads and compares every other store of the account for
 * each of them, with nothing to merge there (2027-01-01).
 */
export function mergeChatHistory(chatId: string, entries: unknown): boolean {
    return mergeChat(chatId, migrateEntries(entries), tombstones(), loadBots());
}
