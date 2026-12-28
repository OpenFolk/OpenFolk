// The list of bots without sending the same profile pictures again and again. The pictures are nearly all of it (37 bots:
// 5.4 of 5.6 MB) and the list goes out with every small change, to every browser and every machine: messages waited
// behind it as "Sending …", and a machine that read slowly was dropped by the relay (2026-12-27).

import type { Bot } from '../../shared/protocol.ts';

/** Which pictures a browser has, by bot id; `keeps` once it said that it keeps them (presence.pictures). */
export interface GivenPictures { keeps: boolean; given: Map<string, string> }

export const noPictures = (): GivenPictures => ({ keeps: false, given: new Map() });

/**
 * The list for one browser: a picture it got over this connection before is only named as kept (`avatarKept`). A
 * browser that does not keep them (an app from before) gets them all, as ever. Notes what it has afterwards.
 */
export function botsFor(client: GivenPictures, bots: Bot[]): Bot[] {
    const list = bots.map((b) => (client.keeps && b.avatar && client.given.get(b.id) === b.avatar ? { ...b, avatar: '', avatarKept: true as const } : b));
    client.given = new Map(bots.filter((b) => b.avatar).map((b) => [b.id, b.avatar]));
    return list;
}

/**
 * The bots that changed since the last call, for the machines awake: each got the whole list when it came, and a
 * snapshot adds to what they have (sync.ts merge), so older backends take a part as well.
 */
export class SharedBots {
    private last = new Map<string, { avatar: string; rest: string }>();

    changed(bots: Bot[]): Bot[] {
        const now = new Map(bots.map((b) => {
            const { avatar, sessionId: _s, ...rest } = b;
            return [b.id, { avatar, rest: JSON.stringify(rest) }];
        }));
        const list = bots.filter((b) => {
            const before = this.last.get(b.id);
            const after = now.get(b.id)!;
            return !before || before.avatar !== after.avatar || before.rest !== after.rest;
        });
        this.last = now;
        return list;
    }
}
