// The figures of OpenFolk, drawn from parts, all from the plain person of the logo (head as a circle, shoulders, a fine
// gap). The people of the bots (avatarSvg, wish of the user, 2026-12-28): every bot that has no picture is that person
// in the bot's color, with the hat and clothes its role calls for, flat; nothing is stored, the figure follows from the
// bot's name, field of work and role. The logo itself is the folk further down (logoSvg;
// mobile/scripts/make-assets.mjs writes every icon file from it). No DOM in here, so the icon script can import it.

export const LOGO_COLOR = '#d97757';

/** @typedef {'fedora' | 'headset' | 'cap' | 'hardhat' | 'grad' | 'beret' | 'bare' | 'beanie' | 'bowler' | 'tophat' | 'chef' | 'headphones'} Hat */
/** @typedef {'vneck' | 'crew' | 'hoodie' | 'vest' | 'turtle' | 'tie' | 'bowtie' | 'scarf' | 'labcoat'} Clothes */

/** Darkens (negative) or lightens a hex color by a fraction. */
function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f));
    return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
}

// Masks are found by id in the whole page, and a list shows many figures: every drawing gets ids of its own.
let serial = 0;

// Coordinates of the logo's person: head at (0,-16) with r 13, shoulders from y 4. The shoulders run on below the
// circle the figure stands in.
const BODY = '<path d="M-24 30Q-24 4 0 4Q24 4 24 30V40H-24Z"/>';
const LONG_HAIR = 'M0 -32.4C-12 -32.4 -16.8 -24 -16.8 -14C-16.8 -6 -18 0 -21 5Q-14 10 -7 7H7Q14 10 21 5C18 0 16.8 -6 16.8 -14C16.8 -24 12 -32.4 0 -32.4Z';
const SHORT_HAIR = 'M-13.6 -15A13.6 13.6 0 1 1 13.6 -15Q10.5 -22.5 3 -23.5Q-7 -22.5 -13.6 -15Z';
const FRINGE = 'M-13.6 -14A13.6 13.6 0 1 1 13.6 -14Q11.5 -21 3 -25Q-5 -20 -13.6 -14Z';
/** How far the head moves down to the shoulders: leaves the width of the gap between the people of the logo. */
const NEAR = 3.5;

/** @param {number} x @param {number} y @param {number} w @param {number} h @param {number} r */
const bar = (x, y, w, h, r) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`;
/** @param {string} d */
const path = (d) => `<path d="${d}"/>`;
/** @param {string} d @param {string} c */
const line = (d, c, width = 2) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;

/**
 * The hats. `parts` are filled shapes, back to front, each set off from what is behind it by the gap; `over` is drawn
 * on top without one, in the hat's color `c` or the bot's `accent`; `open` leaves the hair on the head to be
 * seen, `brim` hides head and hair above the brim, which would stick out beside the crown.
 * @type {Record<Hat, { parts: string[], over?: (c: string, accent: string) => string, open?: boolean, brim?: boolean }>}
 */
const HATS = {
    cap: { brim: true, parts: [path('M-13.8 -19A13.8 14.5 0 0 1 13.8 -19Z') + bar(-14, -22, 36, 5, 2.5)] },
    fedora: { brim: true, parts: [bar(-21, -23.5, 42, 5, 2.5) + path('M-11 -21L-8.5 -37Q0 -33 8.5 -37L11 -21Z')], over: (_, a) => bar(-10.6, -25, 21.2, 2, 0).replace('/>', ` fill="${a}"/>`) },
    hardhat: { brim: true, parts: [bar(-19, -22.5, 38, 5, 2.5) + path('M-15 -20A15 15.5 0 0 1 15 -20Z')], over: (_, a) => bar(-2, -35, 4, 11, 2).replace('/>', ` fill="${a}"/>`) },
    grad: { parts: [path('M-11 -29v9q11 4.5 22 0v-9z'), path('M0 -41L25 -31.5L0 -22L-25 -31.5Z')], over: (c) => line('M21 -31v10', c, 2.2) + `<circle cx="21" cy="-19.5" r="2.7" fill="${c}"/>`, open: true, brim: true },
    beret: { parts: ['<ellipse cx="-2" cy="-27" rx="17" ry="7.8" transform="rotate(-10 -2 -27)"/>' + bar(-4.5, -38.5, 3, 6, 1.5)] },
    headset: { parts: [path('M-18 -16A18 18 0 0 1 18 -16H14.8A14.8 14.8 0 0 0 -14.8 -16Z'), bar(-20, -22, 7.4, 12.5, 3.6) + bar(12.6, -22, 7.4, 12.5, 3.6)], over: (c) => line('M16.5 -10q0 7-8 7.5', c, 2.4) + `<circle cx="7" cy="-2.5" r="3" fill="${c}"/>`, open: true },
    bare: { parts: [], open: true },
    beanie: { brim: true, parts: [path('M-13.8 -20A13.8 14 0 0 1 13.8 -20Z'), '<circle cx="0" cy="-36" r="4"/>' + bar(-15.5, -24, 31, 6.5, 3.2)] },
    bowler: { brim: true, parts: [bar(-18, -23, 36, 5, 2.5) + path('M-11.5 -21A11.5 14.5 0 0 1 11.5 -21Z')], over: (_, a) => bar(-11.4, -25, 22.8, 2, 0).replace('/>', ` fill="${a}"/>`) },
    tophat: { brim: true, parts: [bar(-19, -23, 38, 5, 2.5) + bar(-10.5, -41, 21, 20, 1.5)], over: (_, a) => bar(-10.5, -26.2, 21, 2.4, 0).replace('/>', ` fill="${a}"/>`) },
    chef: { brim: true, parts: ['<circle cx="-9" cy="-32" r="7"/><circle cx="9" cy="-32" r="7"/><circle cx="0" cy="-35.5" r="8.5"/>' + path('M-9 -34H9V-24H-9Z'), bar(-13, -27, 26, 8, 2)] },
    headphones: { parts: [path('M-18.4 -16A18.4 18.4 0 0 1 18.4 -16H14.4A14.4 14.4 0 0 0 -14.4 -16Z'), bar(-21, -23.5, 9, 15, 4.5) + bar(12, -23.5, 9, 15, 4.5)], open: true },
};

/** The clothes: one flat sign on the shoulders, in the color of the hat. @type {Record<Clothes, (c: string) => string>} */
const CLOTHES = {
    crew: () => '',
    vneck: () => path('M-6.5 4.4L0 12.5L6.5 4.4Q0 3.6 -6.5 4.4Z'),
    tie: () => path('M-3 4H3L1.8 8L4 19L0 23L-4 19L-1.8 8Z'),
    hoodie: (c) => line('M-9 5.5Q0 14 9 5.5M-3.5 11.5V19M3.5 11.5V19', c),
    vest: () => path('M-14 7.5V40H-9.5V5.6ZM14 7.5V40H9.5V5.6Z'),
    turtle: (c) => line('M-8 7.5Q0 11 8 7.5', c, 2.6),
    bowtie: () => path('M0 9L-7 5.2V12.8ZM0 9L7 5.2V12.8Z') + '<circle cx="0" cy="9" r="1.8"/>',
    scarf: () => bar(-11, 3.5, 22, 6, 3) + bar(3, 5, 6, 15, 2),
    labcoat: (c) => line('M-7 5L0 15L7 5M0 15V34', c) + line('M10 19H16', c, 2.4),
};

const validColor = (/** @type {string | undefined} */ color) => (color && /^#[0-9a-f]{6}$/i.test(color) ? color : LOGO_COLOR);

/** How much of the bot's color the circle behind a person has, on white (chat.css .avatar.figure has the same). */
const GROUND = 0.18;
/** The pale circle a bot's person stands on, light in the dark mode too: the dark hats would vanish on a dark one. @param {string} [color] */
export const avatarGround = (color) => shade(validColor(color), 1 - GROUND);

/**
 * A bot as the person of the logo, on a transparent background (avatarGround is what belongs behind it): body and a
 * paler head in the bot's color `bg` (a hex color), hat, clothes and hair in darker tones; a woman with long hair or a
 * man. The gaps are cut out, so they show whatever is below.
 * @param {{ bg?: string, hat?: Hat, clothes?: Clothes, female?: boolean }} [o]
 */
export function avatarSvg(o = {}) {
    const color = validColor(o.bg);
    const dark = shade(color, -0.5), hair = shade(color, -0.27);
    const hat = HATS[o.hat || 'fedora'] || HATS.fedora;
    const clothes = CLOTHES[o.clothes || 'vneck'] || CLOTHES.vneck;
    const id = `af${serial++}-`;
    /** What is left of a layer once the shapes in front of it and the gap around them are cut out. @param {string} name @param {string} shapes */
    const mask = (name, shapes) => `<mask id="${id}${name}" maskUnits="userSpaceOnUse" x="-50" y="-60" width="100" height="110"><path d="M-50 -60H50V50H-50Z" fill="#fff"/><g fill="#000" stroke="#000" stroke-width="2.6" stroke-linejoin="round">${shapes}</g></mask>`;
    const [back, front] = hat.parts;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><g transform="translate(64 ${82 - NEAR * 0.7}) scale(1.55)">`
        + `<defs>${mask('p', `<g transform="translate(0 ${-NEAR})">${BODY}</g>${hat.parts.join('')}${hat.brim ? bar(-50, -60, 100, 38, 0) : ''}`)}${front ? mask('h', front) : ''}</defs>`
        + `<g transform="translate(0 ${NEAR})"><g mask="url(#${id}p)">${o.female ? `<path d="${LONG_HAIR}" fill="${hair}"/>` : ''}<circle cx="0" cy="-16" r="13" fill="${shade(color, 0.45)}"/>`
        + `${hat.open ? `<path d="${o.female ? FRINGE : SHORT_HAIR}" fill="${hair}"/>` : ''}</g></g>`
        + `<g fill="${color}">${BODY}</g><g fill="${dark}">${clothes(dark)}</g>`
        + `<g transform="translate(0 ${NEAR})" fill="${dark}">${back ? (front ? `<g mask="url(#${id}h)">${back}</g>${front}` : back) : ''}${hat.over ? hat.over(dark, color) : ''}</g></g></svg>`;
}

// First names that end like the other sex's (most women's names end in -a or -e, most men's do not)
const MEN = new Set(['andre', 'andrea', 'bernie', 'dave', 'elia', 'george', 'jake', 'jesse', 'joe', 'jose', 'jona', 'joshua', 'kalle', 'luca',
    'mattia', 'mike', 'mika', 'nikita', 'nicola', 'ole', 'pascale', 'rene', 'sascha', 'steve', 'uwe', 'wolle', 'zacharias']);
const WOMEN = new Set(['agnes', 'amy', 'ann', 'astrid', 'beth', 'betty', 'carmen', 'carol', 'carolin', 'christin', 'conny', 'dagmar', 'doris',
    'edith', 'elif', 'elisabeth', 'ellen', 'emily', 'esther', 'evelyn', 'gabi', 'gertrud', 'gudrun', 'gwen', 'heidi', 'helen', 'hildegard',
    'ines', 'ingeborg', 'ingrid', 'iris', 'irmgard', 'isabel', 'ivy', 'jasmin', 'jenny', 'joy', 'judith', 'judy', 'karin', 'karolin',
    'kathrin', 'katrin', 'kerstin', 'kim', 'lili', 'lilli', 'liz', 'lucy', 'lynn', 'margot', 'margret', 'marion', 'mary', 'meg', 'miriam',
    'mirjam', 'nelli', 'rachel', 'ruth', 'sally', 'sarah', 'hannah', 'deborah', 'sigrid', 'steffi', 'sue', 'susi', 'uschi', 'waltraud',
    'anni', 'cleo', 'ellie', 'abigail', 'rut', 'lisbeth', 'leonor', 'eleanor']);

/**
 * Whether a bot's name reads as a woman's: its first word, by the lists above, else by its ending (-a, -e); names
 * that are no first names ("Cloud-Agent") count as a man's.
 * @param {string | undefined} name
 */
export function femaleName(name) {
    const first = (name || '').trim().split(/[\s\-_.,:/]+/)[0].normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (!/^[a-z]{2,}$/.test(first)) return false;
    if (MEN.has(first)) return false;
    return WOMEN.has(first) || /[ae]$/.test(first);
}

// The logo (wish of the user, 2026-12-15): three plain people in three colors, the one in front set off by a fine gap.
// No agent, no tile color of its own: it stands on white, or on whatever `bg` is.
export const LOGO_PEOPLE = { front: '#e8674a', left: '#3b82f6', right: '#f2b01e' };
const one = (x, y, s, c) => `<g transform="translate(${x} ${y}) scale(${s})"><circle cx="0" cy="-16" r="13" fill="${c}"/><path d="M-24 30Q-24 4 0 4Q24 4 24 30Z" fill="${c}"/></g>`;
// The two behind close to the one in front, so the folk is barely wider than tall and fills the box (wish of the user,
// 2026-12-16); FOLK_SHIFT centres it (its heads start at y 27, the one in front ends at 113.5).
const FOLK_SIDE = 24;
const FOLK_SHIFT = (27 + 113.5) / 2 - 64;
const gap = (x, y, s, c) => `<g transform="translate(${x} ${y}) scale(${s})"><circle cx="0" cy="-16" r="16.5" fill="${c}"/><path d="M-27.5 33.5Q-27.5 .5 0 .5Q27.5 .5 27.5 33.5Z" fill="${c}"/></g>`;

/**
 * The folk of the logo without a background, centred in a 128 box, 96 wide and 87 tall: `bg` (a hex color) is what it stands
 * on, the gap around the one in front takes it.
 * @param {{ bg?: string }} [o]
 */
export function folk(o = {}) {
    const bg = o.bg || '#fff';
    return `<g transform="translate(0 ${-FOLK_SHIFT})">${one(64 - FOLK_SIDE, 68, 1, LOGO_PEOPLE.left)}${one(64 + FOLK_SIDE, 68, 1, LOGO_PEOPLE.right)}${gap(64, 76, 1.25, bg)}${one(64, 76, 1.25, LOGO_PEOPLE.front)}</g>`;
}

/**
 * The logo: the folk on a white tile (or `bg`). `radius` rounds the corners (28 where nothing else clips, 0 where
 * the frame does).
 * @param {{ bg?: string, radius?: number }} [o]
 */
export function logoSvg(o = {}) {
    const bg = o.bg || '#fff';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="${o.radius ?? 0}" fill="${bg}"/>`
        + `<g transform="translate(64 64) scale(1.08) translate(-64 -64)">${folk({ bg })}</g></svg>`;
}

/**
 * The logo without a tile, on a transparent background (wish of the user, 2026-12-16): the favicon, the tray and the
 * logo inside the app. The gap around the one in front is cut out of the two behind, so it shows whatever is below.
 */
export function markSvg() {
    const cut = `<g transform="translate(64 76) scale(1.25)"><circle cx="0" cy="-16" r="16.5" fill="#000"/><path d="M-27.5 33.5Q-27.5 .5 0 .5Q27.5 .5 27.5 33.5Z" fill="#000"/></g>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><defs><mask id="of-gap" maskUnits="userSpaceOnUse" x="-50" y="-50" width="228" height="228"><rect x="-50" y="-50" width="228" height="228" fill="#fff"/>${cut}</mask></defs>`
        + `<g transform="translate(64 64) scale(1.3) translate(-64 -64)"><g transform="translate(0 ${-FOLK_SHIFT})"><g mask="url(#of-gap)">${one(64 - FOLK_SIDE, 68, 1, LOGO_PEOPLE.left)}${one(64 + FOLK_SIDE, 68, 1, LOGO_PEOPLE.right)}</g>${one(64, 76, 1.25, LOGO_PEOPLE.front)}</g></g></svg>`;
}

// The first line whose words (as the start of a word, German or English) occur in the field of work or role wins;
// the more telling roles come first, so "web research" is research and "sales dashboards" is sales.
/** @type {[RegExp, Hat, Clothes][]} */
const OUTFITS = [
    [/\b(support|kundens|kundendienst|kundenb|customer|service|helpdesk|hotline|telefon|phone|mail|post|assist|sekretariat|office)/, 'headset', 'crew'],
    [/\b(recherche|research|analy|wissen|knowledge|daten|data|studie|study|lern|learn|doku|docs)/, 'grad', 'vneck'],
    [/\b(design|grafi|graphi|social|content|video|bild|image|kreativ|creativ|landing|marketing|text|redaktion)/, 'beret', 'turtle'],
    [/\b(vertrieb|sales|akquise|finan|buchhaltung|accounting|steuer|tax|recht|legal|leitung|chief|manage)/, 'fedora', 'tie'],
    [/\b(cloud|infra|server|betrieb|operations|ops|deploy|admin|system|windows|hosting|devops)/, 'hardhat', 'vest'],
    [/\b(entwickl|develop|code|coding|program|software|frontend|backend|engineer|app|web|produkt|product)/, 'cap', 'hoodie'],
];

/**
 * Hat and clothes a bot's field of work and role call for; a plain hat where neither says anything.
 * @param {{ area?: string, role?: string } | null | undefined} bot
 * @returns {{ hat: Hat, clothes: Clothes }}
 */
export function outfitOf(bot) {
    const text = `${(bot && bot.area) || ''} ${(bot && bot.role) || ''}`.toLowerCase();
    const hit = OUTFITS.find(([words]) => words.test(text));
    return hit ? { hat: hit[1], clothes: hit[2] } : { hat: 'fedora', clothes: 'vneck' };
}
