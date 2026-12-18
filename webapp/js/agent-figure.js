// The figures of OpenFolk, drawn from parts. The people of the bots (avatarSvg): every bot that has no picture is a
// person with skin and hair, in the hat and clothes its role calls for, in the bot's color, always with the same
// glasses; nothing is stored, the figure follows from the bot's id, name, field of work and role. The agent they
// grew from (figure, figureSvg: white, on a tile of his color) was the logo until 2026-12-15. The logo itself is the
// folk further down (logoSvg; mobile/scripts/make-assets.mjs writes every icon file from it). No DOM in here, so the
// icon script can import it.

export const LOGO_COLOR = '#d97757';

/** @typedef {'fedora' | 'headset' | 'cap' | 'hardhat' | 'grad' | 'beret' | 'bare' | 'beanie' | 'bowler' | 'tophat' | 'chef' | 'headphones'} Hat */
/** @typedef {'vneck' | 'crew' | 'hoodie' | 'vest' | 'turtle' | 'tie' | 'bowtie' | 'scarf' | 'labcoat'} Clothes */
/** @typedef {{ female?: boolean, skin?: string, hair?: string }} Look a person's look: woman or man, skin and hair color */
/** @typedef {{ id: string, bg: string, dark: string, deep: string, main?: string, look?: Look }} Paint the id prefix of this drawing's gradients and its colors; `look` makes it a person (avatarSvg) */

/** Darkens (negative) or lightens a hex color by a fraction. */
function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f));
    return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
}

// Gradients are found by id in the whole page, and a list shows many figures in different colors: every drawing gets
// ids of its own.
let serial = 0;

const HALF = 'M35 69A29 33 0 0 0 93 69z';
const CROWN = 'M40 50 46 25q2-5 7-3.5L64 25l11-3.5q5-1.5 7 3.5L88 50z';

// Not feDropShadow: the library that renders the icon files (librsvg, behind sharp) leaves it out
const dropShadow = (id, box, dy, blur, alpha) => `<filter id="${id}" ${box}><feGaussianBlur in="SourceAlpha" stdDeviation="${blur}"/><feOffset dy="${dy}"/><feComponentTransfer><feFuncA type="linear" slope="${alpha}"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;

/** The three tones of a color, light to dark, for a moulded part. @param {string} c */
const tones = (c, light = 0.35, dark = -0.3) => [shade(c, light), c, shade(c, dark)];
/** @param {string} id @param {string[]} c */
const radial = (id, cx, cy, r, mid, c) => `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}"><stop offset="0" stop-color="${c[0]}"/><stop offset="${mid}" stop-color="${c[1]}"/><stop offset="1" stop-color="${c[2]}"/></radialGradient>`;
/** @param {string} id @param {string} from @param {string} to */
const linear = (id, x2, y2, from, to) => `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>`;

/** A person (avatarSvg): skin, hair and dark lenses; hat and clothes in the full color. @param {Paint} p @param {Look} l */
const personDefs = (p, l) => {
    const c = tones(p.main || p.bg);
    const hair = l.hair || HAIR[0];
    return radial(`${p.id}f`, '.38', '.3', '.9', '.6', tones(l.skin || SKINS[1], 0.4, -0.22))
        + radial(`${p.id}o`, '.4', '.1', '1', '.55', c)
        + linear(`${p.id}h`, 1, 0.4, c[0], c[2]) + linear(`${p.id}r`, 0, 1, c[0], c[2])
        + linear(`${p.id}g`, 1, 1, '#3a3a44', '#15151a') + linear(`${p.id}y`, 0.3, 1, shade(hair, 0.2), shade(hair, -0.3));
};

/** @param {Paint} p */
const defs = (p) => `<defs>`
    + (p.look ? personDefs(p, p.look) : ''
    + `<radialGradient id="${p.id}f" cx=".38" cy=".3" r=".9"><stop offset="0" stop-color="#fff"/><stop offset=".6" stop-color="#f1ebe4"/><stop offset="1" stop-color="#cbc1b6"/></radialGradient>`
    + `<radialGradient id="${p.id}f" cx=".38" cy=".3" r=".9"><stop offset="0" stop-color="#fff"/><stop offset=".6" stop-color="#f1ebe4"/><stop offset="1" stop-color="#cbc1b6"/></radialGradient>`
    + `<radialGradient id="${p.id}o" cx=".4" cy=".1" r="1"><stop offset="0" stop-color="#fff"/><stop offset=".55" stop-color="#eee7df"/><stop offset="1" stop-color="#c4b9ad"/></radialGradient>`
    + `<linearGradient id="${p.id}h" x1="0" y1="0" x2="1" y2=".4"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#cfc6bc"/></linearGradient>`
    + `<linearGradient id="${p.id}r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#d6cdc3"/></linearGradient>`
    + `<linearGradient id="${p.id}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${shade(p.bg, -0.3)}"/><stop offset="1" stop-color="${p.deep}"/></linearGradient>`)
    + dropShadow(`${p.id}s`, 'x="-25%" y="-25%" width="150%" height="160%"', 4, 3.5, 0.3)
    + dropShadow(`${p.id}t`, 'x="-25%" y="-40%" width="150%" height="220%"', 3, 2.2, 0.35)
    + `<clipPath id="${p.id}c"><path d="${HALF}"/></clipPath><clipPath id="${p.id}k"><path d="${CROWN}"/></clipPath></defs>`;

/** Tinted lenses with a glint, the same on every head. @param {Paint} p */
const glasses = (p) => `<rect x="42" y="73" width="18" height="12" rx="3.5" fill="url(#${p.id}g)"/><rect x="68" y="73" width="18" height="12" rx="3.5" fill="url(#${p.id}g)"/><rect x="59" y="76" width="10" height="3" fill="${p.deep}"/><path d="M45 75.5h7l-5 7h-2.5z" fill="#fff" opacity=".35"/><path d="M71 75.5h7l-5 7h-2.5z" fill="#fff" opacity=".35"/>`;
// Under a hat with a brim only the lower half of the face shows, and the brim throws its shadow on it; the other hats
// sit on a round head
/** @param {Paint} p */
const half = (p) => `<path d="${HALF}" fill="url(#${p.id}f)" filter="url(#${p.id}s)"/><rect x="30" y="64" width="70" height="10" fill="#000" opacity=".22" clip-path="url(#${p.id}c)"/>${glasses(p)}`;
/** @param {Paint} p */
const round = (p) => `<circle cx="64" cy="73" r="29" fill="url(#${p.id}f)" filter="url(#${p.id}s)"/>${glasses(p)}${fringe(p)}`;
/** A line in the darker tone of the color: seams, ribs. @param {Paint} p @param {string} d */
const seam = (p, d, width = 3) => `<path d="${d}" fill="none" stroke="${p.dark}" stroke-width="${width}" stroke-linecap="round"/>`;
/** A brim floating over the face: its own shadow and a light edge on top. @param {Paint} p */
const brim = (p, x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="url(#${p.id}r)" filter="url(#${p.id}t)"/><rect x="${x + 6}" y="${y + 1.5}" width="${w - 12}" height="2.5" rx="1.25" fill="#fff" opacity=".7"/>`;

/** Strands: darker lines in the hair, a few lighter ones where the light falls. @param {Paint} p @param {string} dark @param {string} light */
function strands(p, dark, light) {
    const h = (p.look && p.look.hair) || HAIR[0];
    return `<path d="${dark}" fill="none" stroke="${shade(h, -0.4)}" stroke-width="1.3" stroke-linecap="round" opacity=".7"/>`
        + `<path d="${light}" fill="none" stroke="${shade(h, 0.5)}" stroke-width="1.5" stroke-linecap="round" opacity=".6"/>`;
}
/** A woman's long hair behind the face, two curtains ending in locks of different length. @param {Paint} p */
const longHair = (p) => !(p.look && p.look.female) ? '' : `<path d="M29 66Q29 41 64 41Q99 41 99 66C100 80 104 92 102 103Q102 110 98 115Q97 109 94 107Q94 113 89 117Q89 110 86 106Q85 110 81 112Q82 106 80 102Q64 99 48 102Q46 106 47 112Q43 110 42 106Q39 110 39 117Q34 113 34 107Q31 109 30 115Q26 110 26 103C24 92 28 80 29 66z" fill="url(#${p.id}y)"/>`
    + strands(p, 'M34 70Q31 88 36 108M39 76Q37 94 41 111M94 70Q97 88 92 108M89 76Q91 94 87 111', 'M31 62Q29 80 31 98M97 62Q99 80 97 98');
/** The fringe on a round head (no brim hides it), ending in small points. @param {Paint} p */
const fringe = (p) => !p.look ? '' : p.look.female
    ? `<path d="M35 72Q33 43 64 43Q95 43 93 72Q91 63 86 59L84.5 64Q80 58 72 56L69.5 61.5Q62 56 53 59L51.5 55Q42 60 35 72z" fill="url(#${p.id}y)"/>`
        + strands(p, 'M48 48Q58 50 63 57M74 47Q82 51 85 58', 'M56 46Q66 47 72 53')
    : `<path d="M35 68Q36 43 64 43Q92 43 93 68Q92 61 88 57L86.5 61Q82 55 75 54L73 58.5Q67 53 59 54L57 58.5Q51 54 44 57L42.5 61.5Q38 61 35 68z" fill="url(#${p.id}y)"/>`
        + strands(p, 'M46 50Q53 50 57 56M70 48Q77 50 80 55', 'M56 46Q65 46 70 51');

/** The heads, in a 128 box with the face's bottom at y 102; draw() scales them above the shoulders. @type {Record<Hat, (p: Paint) => string>} */
const HEADS = {
    fedora: (p) => half(p) + `<path d="${CROWN}" fill="url(#${p.id}h)"/><rect x="38" y="42" width="52" height="8" fill="${p.dark}" clip-path="url(#${p.id}k)"/>` + brim(p, 12, 54, 104, 11),
    hardhat: (p) => half(p) + `<path d="M33 54A31 32 0 0 1 95 54z" fill="url(#${p.id}h)"/><rect x="60" y="22" width="8" height="32" rx="4" fill="#fff" opacity=".75"/>` + brim(p, 22, 55, 84, 10),
    cap: (p) => half(p) + `<path d="M35 57A29 30 0 0 1 93 57z" fill="url(#${p.id}h)"/><circle cx="64" cy="27.5" r="3" fill="url(#${p.id}r)"/>` + brim(p, 35, 55, 82, 10),
    grad: (p) => round(p) + `<path d="M64 12 118 32 64 52 10 32z" fill="url(#${p.id}h)" filter="url(#${p.id}t)"/><path d="M64 15.5 108 32 64 34 20 32z" fill="#fff" opacity=".5"/><path d="M108 34v22" stroke="#efe8e0" stroke-width="4" stroke-linecap="round"/><circle cx="108" cy="59" r="4.5" fill="url(#${p.id}r)"/>`,
    beret: (p) => round(p) + `<rect x="66" y="15" width="5" height="11" rx="2.5" transform="rotate(15 68 20)" fill="#efe8e0"/><ellipse cx="59" cy="42" rx="38" ry="17" transform="rotate(-10 59 42)" fill="url(#${p.id}h)" filter="url(#${p.id}t)"/>`,
    headset: (p) => `<path d="M26 73A38 38 0 0 1 102 73" fill="none" stroke="#efe8e0" stroke-width="5"/>` + round(p) + `<g filter="url(#${p.id}t)"><rect x="18" y="64" width="13" height="24" rx="5.5" fill="url(#${p.id}r)"/><rect x="97" y="64" width="13" height="24" rx="5.5" fill="url(#${p.id}r)"/></g><path d="M104 88q0 16-18 16" fill="none" stroke="#efe8e0" stroke-width="4" stroke-linecap="round"/><circle cx="84" cy="104" r="5" fill="url(#${p.id}r)"/>`,
    bare: (p) => round(p),
    beanie: (p) => round(p) + `<path d="M34 66A30 33 0 0 1 94 66z" fill="url(#${p.id}h)"/><circle cx="64" cy="31" r="7.5" fill="url(#${p.id}r)" filter="url(#${p.id}t)"/>`
        + `<g filter="url(#${p.id}t)"><rect x="31" y="57" width="66" height="12" rx="6" fill="url(#${p.id}r)"/></g>` + seam(p, 'M42 60v6M53 60v6M64 60v6M75 60v6M86 60v6', 2),
    bowler: (p) => half(p) + `<path d="M38 53A26 27 0 0 1 90 53z" fill="url(#${p.id}h)"/><rect x="39" y="45" width="50" height="8" fill="${p.dark}"/>` + brim(p, 24, 53, 80, 10),
    tophat: (p) => half(p) + `<rect x="42" y="12" width="44" height="42" rx="3" fill="url(#${p.id}h)"/><rect x="42" y="42" width="44" height="9" fill="${p.dark}"/>` + brim(p, 20, 53, 88, 10),
    chef: (p) => round(p) + `<g filter="url(#${p.id}t)"><circle cx="45" cy="38" r="14" fill="url(#${p.id}h)"/><circle cx="83" cy="38" r="14" fill="url(#${p.id}h)"/><circle cx="64" cy="29" r="18" fill="url(#${p.id}h)"/>`
        + `<rect x="35" y="47" width="58" height="17" rx="4" fill="url(#${p.id}r)"/></g>`,
    headphones: (p) => round(p) + `<path d="M30 74A34 40 0 0 1 98 74" fill="none" stroke="#efe8e0" stroke-width="7" stroke-linecap="round"/>`
        + `<g filter="url(#${p.id}t)"><rect x="19" y="62" width="16" height="28" rx="8" fill="url(#${p.id}r)"/><rect x="93" y="62" width="16" height="28" rx="8" fill="url(#${p.id}r)"/></g>`
        + `<rect x="24" y="68" width="6" height="16" rx="3" fill="${p.bg}"/><rect x="98" y="68" width="6" height="16" rx="3" fill="${p.bg}"/>`,
};

/** @param {Paint} p */
const shoulders = (p) => `<path d="M18 128q2-31 46-31q44 0 46 31z" fill="url(#${p.id}o)" filter="url(#${p.id}s)"/>`;
/** @param {Paint} p */
const collar = (p) => `<path d="M54 98.5 64 112 74 98.5z" fill="${p.deep}" opacity=".85"/>`;
/** @type {Record<Clothes, (p: Paint) => string>} */
const CLOTHES = {
    vneck: (p) => shoulders(p) + collar(p),
    crew: (p) => shoulders(p) + seam(p, 'M52 101q12 8 24 0'),
    hoodie: (p) => shoulders(p) + seam(p, 'M50 100q14 11 28 0') + seam(p, 'M59 108v13M69 108v13', 2.6),
    vest: (p) => shoulders(p) + collar(p) + `<rect x="40" y="101" width="5" height="27" fill="${p.bg}"/><rect x="83" y="101" width="5" height="27" fill="${p.bg}"/>`,
    turtle: (p) => shoulders(p) + `<rect x="51" y="90" width="26" height="12" rx="4" fill="url(#${p.id}r)"/>` + seam(p, 'M51 103q13 5 26 0', 2.6),
    tie: (p) => shoulders(p) + `<path d="M50 98.5 64 122 78 98.5z" fill="${p.deep}" opacity=".85"/><path d="M60.5 100h7l-1.5 4.5 3 12.5-5 5.5-5-5.5 3-12.5z" fill="url(#${p.id}r)"/>`,
    bowtie: (p) => shoulders(p) + `<path d="M50 99 63 104.5 50 110z" fill="${p.deep}"/><path d="M78 99 65 104.5 78 110z" fill="${p.deep}"/><rect x="60.5" y="101" width="7" height="7" rx="2" fill="${p.dark}"/>`,
    scarf: (p) => shoulders(p) + `<rect x="66" y="100" width="12" height="26" rx="3" fill="${p.bg}"/>` + seam(p, 'M67 112h10M67 118h10', 2)
        + `<rect x="44" y="92" width="40" height="12" rx="6" fill="${p.bg}"/>` + seam(p, 'M52 94v8M76 94v8', 2),
    labcoat: (p) => shoulders(p) + `<path d="M55 98 64 111 73 98z" fill="${p.deep}" opacity=".85"/>` + seam(p, 'M52 97 61 128M76 97 67 128', 2.6)
        + `<rect x="79" y="110" width="13" height="3" rx="1.5" fill="${p.dark}"/><rect x="83.5" y="103" width="3" height="10" rx="1.5" fill="${p.bg}"/>`,
};

const validColor = (/** @type {string | undefined} */ color) => (color && /^#[0-9a-f]{6}$/i.test(color) ? color : LOGO_COLOR);

/** @param {string | undefined} color @returns {Paint} */
function paint(color) {
    const bg = validColor(color);
    return { id: `af${serial++}-`, bg, dark: shade(bg, -0.16), deep: shade(bg, -0.45) };
}

/** @param {Paint} p @param {{ hat?: Hat, clothes?: Clothes }} o */
function draw(p, o) {
    const head = HEADS[o.hat || 'fedora'] || HEADS.fedora;
    const clothes = CLOTHES[o.clothes || 'vneck'] || CLOTHES.vneck;
    // A person (wish of the user, 2026-12-15): a smaller body and a larger head than the agent of the logo
    if (p.look) return `${defs(p)}<g transform="translate(64 128) scale(.82) translate(-64 -128)">${clothes(p)}</g><g transform="translate(64 57) scale(1.04) translate(-64 -62)">${longHair(p)}${head(p)}</g>`;
    return `${defs(p)}${clothes(p)}<g transform="translate(64 56) scale(.92) translate(-64 -62)">${longHair(p)}${head(p)}</g>`;
}

/**
 * The figure without a background, to be laid over the color `bg` (a hex color; the glasses and seams are tinted
 * with it).
 * @param {{ bg?: string, hat?: Hat, clothes?: Clothes }} [o]
 */
export function figure(o = {}) {
    return draw(paint(o.bg), o);
}

/** The color the figures stand on, lit from the upper left, with what is drawn on it cut to its corners. @param {Paint} p */
function tile(p, radius, inner) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><defs>`
        + `<radialGradient id="${p.id}b" cx=".3" cy=".22" r="1"><stop offset="0" stop-color="${shade(p.bg, 0.3)}"/><stop offset=".55" stop-color="${p.bg}"/><stop offset="1" stop-color="${shade(p.bg, -0.22)}"/></radialGradient>`
        + `<clipPath id="${p.id}e"><rect width="128" height="128" rx="${radius}"/></clipPath></defs>`
        + `<rect width="128" height="128" rx="${radius}" fill="url(#${p.id}b)"/><ellipse cx="50" cy="6" rx="70" ry="30" fill="#fff" opacity=".12" clip-path="url(#${p.id}e)"/>`
        + `<g clip-path="url(#${p.id}e)">${inner}</g></svg>`;
}

/**
 * A whole picture: the figure on its color (a hex color), lit from the upper left. `radius` rounds the corners (28
 * for the small logo, 0 where the frame clips).
 * @param {{ bg?: string, hat?: Hat, clothes?: Clothes, radius?: number }} [o]
 */
export function figureSvg(o = {}) {
    const p = paint(o.bg);
    return tile(p, o.radius ?? 0, draw(p, o));
}

// The people of the bots (wish of the user, 2026-12-14): skin and hair, the bot's color in hat and clothes, no tile
/** Skin tones, light to dark. */
export const SKINS = ['#f5d2b3', '#efc39d', '#d9a172', '#b97d52', '#8a5a3a'];
/** Hair colors: brown, blond. */
export const HAIR = ['#6b4a32', '#c9a15a'];

/**
 * A bot as a person, on a transparent background: the face in a skin tone, the hat and clothes in the bot's color
 * (a hex color), a woman with long hair or a man; the same glasses as the agent.
 * @param {{ bg?: string, hat?: Hat, clothes?: Clothes } & Look} [o]
 */
export function avatarSvg(o = {}) {
    const main = validColor(o.bg);
    const bg = shade(main, -0.1);
    /** @type {Paint} */
    const p = { id: `af${serial++}-`, bg, dark: shade(bg, -0.16), deep: shade(bg, -0.45), main, look: { female: !!o.female, skin: o.skin, hair: o.hair } };
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">${draw(p, o)}</svg>`;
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

/**
 * Woman or man (from the name, wish of the user 2026-12-14), skin and hair of a bot; skin and hair fixed by its id
 * (nothing stored).
 * @param {string} id
 * @param {string} [name]
 * @returns {Required<Look>}
 */
export function lookOf(id, name) {
    let h = 7;
    for (const c of id || '') h = (h * 131 + c.charCodeAt(0)) >>> 0;
    h = (h ^ (h >>> 13)) >>> 0;
    return { female: femaleName(name), skin: SKINS[(h >>> 1) % SKINS.length], hair: HAIR[(h >>> 5) % HAIR.length] };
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
 * Hat and clothes a bot's field of work and role call for; the agent's own hat where neither says anything.
 * @param {{ area?: string, role?: string } | null | undefined} bot
 * @returns {{ hat: Hat, clothes: Clothes }}
 */
export function outfitOf(bot) {
    const text = `${(bot && bot.area) || ''} ${(bot && bot.role) || ''}`.toLowerCase();
    const hit = OUTFITS.find(([words]) => words.test(text));
    return hit ? { hat: hit[1], clothes: hit[2] } : { hat: 'fedora', clothes: 'vneck' };
}
