// The agent of the logo: a head with hat and glasses over shoulders, drawn from parts and shaded so it looks moulded
// rather than flat. Alone he is the small logo (webapp/icons/icon.svg, the favicon), with two colleagues behind him the
// large one (logo.svg and the app icons; all written by mobile/scripts/make-assets.mjs), and he is the picture of every
// bot that has none: in the bot's color, with the hat and clothes its role calls for, always with the same glasses.
// Nothing is stored; the figure follows from the bot's id, field of work and role. No DOM in here, so the icon script
// can import it.

export const LOGO_COLOR = '#d97757';

/** @typedef {'fedora' | 'headset' | 'cap' | 'hardhat' | 'grad' | 'beret' | 'bare' | 'beanie' | 'bowler' | 'tophat' | 'chef' | 'headphones'} Hat */
/** @typedef {'vneck' | 'crew' | 'hoodie' | 'vest' | 'turtle' | 'tie' | 'bowtie' | 'scarf' | 'labcoat'} Clothes */
/** @typedef {{ id: string, bg: string, dark: string, deep: string }} Paint the id prefix of this drawing's gradients and its colors */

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

/** @param {Paint} p */
const defs = (p) => `<defs>`
    + `<radialGradient id="${p.id}f" cx=".38" cy=".3" r=".9"><stop offset="0" stop-color="#fff"/><stop offset=".6" stop-color="#f1ebe4"/><stop offset="1" stop-color="#cbc1b6"/></radialGradient>`
    + `<radialGradient id="${p.id}o" cx=".4" cy=".1" r="1"><stop offset="0" stop-color="#fff"/><stop offset=".55" stop-color="#eee7df"/><stop offset="1" stop-color="#c4b9ad"/></radialGradient>`
    + `<linearGradient id="${p.id}h" x1="0" y1="0" x2="1" y2=".4"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#cfc6bc"/></linearGradient>`
    + `<linearGradient id="${p.id}r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#d6cdc3"/></linearGradient>`
    + `<linearGradient id="${p.id}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${shade(p.bg, -0.3)}"/><stop offset="1" stop-color="${p.deep}"/></linearGradient>`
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
const round = (p) => `<circle cx="64" cy="73" r="29" fill="url(#${p.id}f)" filter="url(#${p.id}s)"/>${glasses(p)}`;
/** A line in the darker tone of the color: seams, ribs. @param {Paint} p @param {string} d */
const seam = (p, d, width = 3) => `<path d="${d}" fill="none" stroke="${p.dark}" stroke-width="${width}" stroke-linecap="round"/>`;
/** A brim floating over the face: its own shadow and a light edge on top. @param {Paint} p */
const brim = (p, x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="url(#${p.id}r)" filter="url(#${p.id}t)"/><rect x="${x + 6}" y="${y + 1.5}" width="${w - 12}" height="2.5" rx="1.25" fill="#fff" opacity=".7"/>`;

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

/** @param {string | undefined} color @returns {Paint} */
function paint(color) {
    const bg = color && /^#[0-9a-f]{6}$/i.test(color) ? color : LOGO_COLOR;
    return { id: `af${serial++}-`, bg, dark: shade(bg, -0.16), deep: shade(bg, -0.45) };
}

/** @param {Paint} p @param {{ hat?: Hat, clothes?: Clothes }} o */
function draw(p, o) {
    const head = HEADS[o.hat || 'fedora'] || HEADS.fedora;
    const clothes = CLOTHES[o.clothes || 'vneck'] || CLOTHES.vneck;
    return `${defs(p)}${clothes(p)}<g transform="translate(64 56) scale(.92) translate(-64 -62)">${head(p)}</g>`;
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

/** The agent as a plain shape in the darker tone of the color, for the ones standing behind. @param {Paint} p */
const shadow = (p, x) => `<g transform="translate(${x} 14) scale(.6)"><path d="M18 260V128q2-31 46-31q44 0 46 31V260z" fill="${p.dark}"/>`
    + `<g transform="translate(64 56) scale(.92) translate(-64 -62)" fill="${p.dark}"><path d="${HALF}"/><path d="${CROWN}"/><rect x="12" y="54" width="104" height="11" rx="5.5"/>`
    + `<g fill="${p.bg}"><rect x="42" y="73" width="18" height="12" rx="3.5"/><rect x="68" y="73" width="18" height="12" rx="3.5"/><rect x="59" y="76" width="10" height="3"/></g></g></g>`;
/** @param {Paint} p */
const group = (p) => `${shadow(p, -14)}${shadow(p, 65)}<g transform="translate(12.8 25.6) scale(.8)">${draw(p, {})}</g>`;

/**
 * The folk of the large logo without a background: the agent in front, two colleagues as shadows behind him. Too
 * fine for a favicon or a profile picture, which show the agent alone (figureSvg).
 * @param {{ bg?: string }} [o]
 */
export function folk(o = {}) {
    return group(paint(o.bg));
}

/**
 * The large logo: the folk on the logo's color. `radius` as for figureSvg.
 * @param {{ bg?: string, radius?: number }} [o]
 */
export function logoSvg(o = {}) {
    const p = paint(o.bg);
    return tile(p, o.radius ?? 0, group(p));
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
