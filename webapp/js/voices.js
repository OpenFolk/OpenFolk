/* OpenFolk web app: the voices of the backend's providers a bot can choose in the editor. The same list as
   VOICE_CATALOG in shared/protocol.ts, which the backend checks against (local/src/voices.test.ts keeps both equal):
   id at the provider, the kind it reads as ('' = neither), its language where the voices are per language, the name to
   show where the id is none. */

/** @type {Record<'openai' | 'gemini' | 'elevenlabs' | 'inworld' | 'local', { id: string, kind: '' | 'female' | 'male', lang?: 'en' | 'de', name?: string }[]>} */
export const VOICE_CATALOG = {
    openai: [
        { id: 'marin', kind: 'female' }, { id: 'cedar', kind: 'male' }, { id: 'coral', kind: 'female' }, { id: 'nova', kind: 'female' },
        { id: 'sage', kind: 'female' }, { id: 'shimmer', kind: 'female' }, { id: 'ash', kind: 'male' }, { id: 'ballad', kind: 'male' },
        { id: 'echo', kind: 'male' }, { id: 'fable', kind: 'male' }, { id: 'onyx', kind: 'male' }, { id: 'verse', kind: 'male' },
        { id: 'alloy', kind: '' },
    ],
    gemini: [
        { id: 'Kore', kind: 'female' }, { id: 'Zephyr', kind: 'female' }, { id: 'Leda', kind: 'female' }, { id: 'Aoede', kind: 'female' },
        { id: 'Callirrhoe', kind: 'female' }, { id: 'Autonoe', kind: 'female' }, { id: 'Despina', kind: 'female' }, { id: 'Erinome', kind: 'female' },
        { id: 'Laomedeia', kind: 'female' }, { id: 'Achernar', kind: 'female' }, { id: 'Gacrux', kind: 'female' }, { id: 'Pulcherrima', kind: 'female' },
        { id: 'Vindemiatrix', kind: 'female' }, { id: 'Sulafat', kind: 'female' },
        { id: 'Charon', kind: 'male' }, { id: 'Puck', kind: 'male' }, { id: 'Fenrir', kind: 'male' }, { id: 'Orus', kind: 'male' },
        { id: 'Enceladus', kind: 'male' }, { id: 'Iapetus', kind: 'male' }, { id: 'Umbriel', kind: 'male' }, { id: 'Algieba', kind: 'male' },
        { id: 'Algenib', kind: 'male' }, { id: 'Rasalgethi', kind: 'male' }, { id: 'Alnilam', kind: 'male' }, { id: 'Schedar', kind: 'male' },
        { id: 'Achird', kind: 'male' }, { id: 'Zubenelgenubi', kind: 'male' }, { id: 'Sadachbia', kind: 'male' }, { id: 'Sadaltager', kind: 'male' },
    ],
    elevenlabs: [
        { id: 'OZ0L6eISlOejga3XjDFt', kind: 'female', name: 'Talia' }, { id: 'WQP7cQUF5aAS6Axh5yaa', kind: 'female', name: 'Elara' },
        { id: 'BFd5oBc2DDna33pSi4Gf', kind: 'female', name: 'Alicia' }, { id: 'QtY3JBOUKEB5xzrRfOKc', kind: 'female', name: 'Maisie' },
        { id: 'g7LVvkPWALzPxOQbF6OE', kind: 'female', name: 'Jade' }, { id: '22N9cF8z0o7y23njdyaY', kind: 'female', name: 'Florence' },
        { id: '6WwXjDDEMyNmFG95zycZ', kind: 'male', name: 'Eldrin' }, { id: 'gOupLcAkjEnguROwi4oS', kind: 'male', name: 'Darian' },
        { id: 'jSuBIjxMKhqIfb0wCK1F', kind: 'male', name: 'Baxter' }, { id: 'fs2OqxduwXgp9foh2xjK', kind: 'male', name: 'Callum' },
        { id: 'ktkP7Nsj67dw2zcplQYt', kind: 'male', name: 'Lawrence' }, { id: '7QN34D2r3hCNwbOYIeK0', kind: 'male', name: 'Warren' },
        { id: 'l7kNoIfnJKPg7779LI2t', kind: 'male', name: 'Eddie' }, { id: 'AaOhDHYJ1XLZk74lXhdE', kind: 'male', name: 'Caleb' },
        { id: '8dEUmyPMdDdK91vboYih', kind: 'male', name: 'Sawyer' }, { id: 'FrS6cKLB1wg4WYgPa9GW', kind: 'male', name: 'Wyatt' },
        { id: 'dvbL7qkNGZY1IqPGZAjM', kind: '', name: 'Elowen' }, { id: '10NkTYmU7tSz3Kkl3Lex', kind: '', name: 'Kaelen' },
        { id: 'fnYMz3F5gMEDGMWcH1ex', kind: '', name: 'Finley' },
    ],
    inworld: [
        { id: 'Johanna', kind: 'female', lang: 'de' }, { id: 'Annika', kind: 'female', lang: 'de' }, { id: 'Birgit', kind: 'female', lang: 'de' },
        { id: 'Carina', kind: 'female', lang: 'de' }, { id: 'Franziska', kind: 'female', lang: 'de' }, { id: 'Heidi', kind: 'female', lang: 'de' },
        { id: 'Heike', kind: 'female', lang: 'de' }, { id: 'Miriam', kind: 'female', lang: 'de' }, { id: 'Sabine', kind: 'female', lang: 'de' },
        { id: 'Steffi', kind: 'female', lang: 'de' },
        { id: 'Josef', kind: 'male', lang: 'de' }, { id: 'Bastian', kind: 'male', lang: 'de' }, { id: 'Fabian', kind: 'male', lang: 'de' },
        { id: 'Florian', kind: 'male', lang: 'de' }, { id: 'Hendrik', kind: 'male', lang: 'de' }, { id: 'Jannik', kind: 'male', lang: 'de' },
        { id: 'Kilian', kind: 'male', lang: 'de' }, { id: 'Matthias', kind: 'male', lang: 'de' }, { id: 'Reinhard', kind: 'male', lang: 'de' },
        { id: 'Tobias', kind: 'male', lang: 'de' },
        { id: 'Ashley', kind: 'female', lang: 'en' }, { id: 'Deborah', kind: 'female', lang: 'en' }, { id: 'Elizabeth', kind: 'female', lang: 'en' },
        { id: 'Julia', kind: 'female', lang: 'en' }, { id: 'Olivia', kind: 'female', lang: 'en' }, { id: 'Priya', kind: 'female', lang: 'en' },
        { id: 'Sarah', kind: 'female', lang: 'en' }, { id: 'Wendy', kind: 'female', lang: 'en' }, { id: 'Luna', kind: 'female', lang: 'en' },
        { id: 'Dennis', kind: 'male', lang: 'en' }, { id: 'Alex', kind: 'male', lang: 'en' }, { id: 'Craig', kind: 'male', lang: 'en' },
        { id: 'Edward', kind: 'male', lang: 'en' }, { id: 'Mark', kind: 'male', lang: 'en' }, { id: 'Ronald', kind: 'male', lang: 'en' },
        { id: 'Shaun', kind: 'male', lang: 'en' }, { id: 'Theodore', kind: 'male', lang: 'en' }, { id: 'Timothy', kind: 'male', lang: 'en' },
    ],
    local: [
        { id: 'de_DE-kerstin-medium', kind: 'female', lang: 'de' }, { id: 'de_DE-ramona-low', kind: 'female', lang: 'de' },
        { id: 'de_DE-eva_k-x_low', kind: 'female', lang: 'de' }, { id: 'de_DE-thorsten-high', kind: 'male', lang: 'de' },
        { id: 'de_DE-karlsson-low', kind: 'male', lang: 'de' }, { id: 'de_DE-pavoque-low', kind: 'male', lang: 'de' },
        { id: 'en_US-lessac-high', kind: 'female', lang: 'en' }, { id: 'en_US-amy-medium', kind: 'female', lang: 'en' },
        { id: 'en_US-kristin-medium', kind: 'female', lang: 'en' }, { id: 'en_GB-cori-high', kind: 'female', lang: 'en' },
        { id: 'en_US-ryan-high', kind: 'male', lang: 'en' }, { id: 'en_US-joe-medium', kind: 'male', lang: 'en' },
        { id: 'en_US-john-medium', kind: 'male', lang: 'en' }, { id: 'en_GB-alan-medium', kind: 'male', lang: 'en' },
    ],
};

/** OpenAI's voices the voice conversation knows (REALTIME_VOICES in local/src/realtime.ts). */
export const TALK_VOICES = new Set(['alloy', 'ash', 'ballad', 'coral', 'echo', 'sage', 'shimmer', 'verse', 'marin', 'cedar']);
