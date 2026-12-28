// The bots' pictures come once per connection (presence.pictures), later lists only name them as kept: the app puts
// them back, takes a new one, and shows none for a bot whose picture was removed.
import { bot } from './harness.mjs';

const RED = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
const BLUE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==';

export default async function ({ start, check }) {
    const anna = bot('anna', 'Anna', { avatar: RED });
    const bert = bot('bert', 'Bert', { avatar: BLUE });
    const h = await start({ online: ['desk'], bots: [anna, bert] });
    check('the app says that it keeps pictures', h.sent.some((f) => f.type === 'presence' && f.pictures === true));
    const pictures = () => h.page.evaluate(() => state.bots.map((b) => b.avatar));
    const list = (bots) => h.push({ type: 'bots', machine: 'desk', bots, groups: [], states: {}, activity: {}, activeChats: {}, approvals: [] });
    const kept = (b) => ({ ...b, avatar: '', avatarKept: true });

    await list([anna, bert]);
    await list([kept(anna), kept(bert)]);
    check('kept pictures are back', JSON.stringify(await pictures()) === JSON.stringify([RED, BLUE]), await pictures());
    await list([{ ...anna, avatar: BLUE }, { ...bert, avatar: '' }]);
    await list([kept(anna), { ...bert, avatar: '' }]);
    check('a new one replaces it, a removed one stays away', JSON.stringify(await pictures()) === JSON.stringify([BLUE, '']), await pictures());
    check('no page errors', h.errors.length === 0, h.errors);
}
