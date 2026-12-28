/* OpenFolk web app: the team's review of a week, a month or a year (plan 2026-12-23-gamification.md, stage 3), opened
   from the team map. The machines' answers are put together here like the usage; the card is drawn as a picture on this
   device, and that very picture is what "Share" hands on. It holds numbers, the bots' names and pictures, nothing else:
   no task, no folder, no share of the plan. */
import { el, node, state, storage } from './core.js';
import { locale, t, tn } from './i18n.js';
import { bot, colorOf, pictureUrl, send, upper } from './e2e.js';
import { avatarGround, avatarSvg, femaleName, markSvg, outfitOf } from './agent-figure.js';
import { celebrating } from './celebrate.js';
import { detailShows, openDetail, refreshDetail } from './detail.js';
import { canShareFiles, shareFileData } from './platform.js';

/** @typedef {import('./career.js').Counts} Counts */
/** @typedef {{ period: string, from: string, to: string, machines: Record<string, Record<string, Counts>>, reached: Record<string, string[]>, streaks: Record<string, number> }} Recap */

const PERIODS = ['week', 'last_week', 'month', 'last_month', 'year', 'last_year'];
const SEEN_KEY = 'openfolk.recapSeen';
const W = 1080;
const H = 1350;
/** What counts for "got most done", as for the level (local/src/career.ts). */
const WORTH = { tasks: 5, missions: 25, milestones: 10, routinesOk: 1, facts: 2, jobs: 2 };

let period = 'week';
/** @type {Map<string, Recap>} the answers for `period` by machine */
const answers = new Map();
/** The picture as last drawn (data URL) and of what; '' while it is being drawn. */
let picture = '';
let drawnOf = '';

/** This week's Monday, local, YYYY-MM-DD. */
function monday() {
    const d = new Date();
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** A week ended since the review was open last: a dot on its button. Never before the first look. */
const weekEnded = () => { const seen = storage.get(SEEN_KEY); return Boolean(seen) && seen !== monday(); };

export function renderRecapButton() {
    el.teamRecap.classList.toggle('new', celebrating() && weekEnded());
}

export function openRecap() {
    period = weekEnded() ? 'last_week' : 'week';
    storage.set(SEEN_KEY, monday());
    renderRecapButton();
    ask();
    openDetail(detail());
}

function ask() {
    answers.clear();
    picture = drawnOf = '';
    for (const m of state.online) send({ type: 'recap_get', period }, m);
}

/** @param {{ machine?: string, recap?: Recap }} f */
export function receiveRecap(f) {
    // an answer for the period chosen before is late
    if (!f.machine || f.recap?.period !== period) return;
    answers.set(f.machine, f.recap);
    if (detailShows('recap')) refreshDetail('recap', detail());
}

/**
 * The machines' answers as one: a machine's own numbers from itself while it is awake, else the highest another one
 * heard of. Exported for the tests.
 * @param {Map<string, Recap>} got
 */
export function sumRecap(got) {
    /** @type {Record<string, Record<string, Counts>>} */
    const machines = {};
    /** @type {Record<string, Set<string>>} */
    const reached = {};
    /** @type {Record<string, number>} */
    const streaks = {};
    for (const [from, r] of got) {
        for (const [m, bots] of Object.entries(r.machines || {})) {
            if (m !== from && got.has(m)) continue;
            for (const [id, c] of Object.entries(bots)) {
                const s = /** @type {Record<string, number>} */ ((machines[m] ||= {})[id] ||= {});
                for (const [k, n] of Object.entries(c)) s[k] = Math.max(s[k] || 0, n);
            }
        }
        for (const [id, list] of Object.entries(r.reached || {})) for (const x of list) (reached[id] ||= new Set()).add(x);
        for (const [id, n] of Object.entries(r.streaks || {})) streaks[id] = Math.max(streaks[id] || 0, n);
    }
    /** @type {Record<string, Counts>} */
    const bots = {};
    for (const list of Object.values(machines)) {
        for (const [id, c] of Object.entries(list)) {
            const s = /** @type {Record<string, number>} */ (bots[id] ||= {});
            for (const [k, n] of Object.entries(c)) s[k] = (s[k] || 0) + n;
        }
    }
    const total = (/** @type {keyof Counts} */ k) => Object.values(bots).reduce((n, c) => n + (c[k] || 0), 0);
    const worth = (/** @type {Counts} */ c) => Object.entries(WORTH).reduce((n, [k, w]) => n + (c[/** @type {keyof Counts} */ (k)] || 0) * w, 0);
    // a bot deleted since counts in the sums, but is not named
    const best = Object.entries(bots).filter(([id, c]) => bot(id) && worth(c) > 0).sort((a, b) => worth(b[1]) - worth(a[1])).slice(0, 3).map(([id, counts]) => ({ id, counts }));
    const streak = Object.entries(streaks).filter(([id]) => bot(id)).sort((a, b) => b[1] - a[1])[0];
    return {
        tasks: total('tasks'), routines: total('routinesOk'), missions: total('missions'), facts: total('facts'), jobs: total('jobs'), best,
        ...(streak && streak[1] >= 5 ? { streak: { id: streak[0], n: streak[1] } } : {}),
        reached: Object.entries(reached).filter(([id]) => bot(id)).flatMap(([id, set]) => [...set].map((ms) => ({ id, ms }))),
        machines: Object.keys(machines),
    };
}

/** @typedef {ReturnType<typeof sumRecap>} Sum */

function range() {
    const r = [...answers.values()][0];
    if (!r) return '';
    const d = (/** @type {string} */ x) => new Date(`${x}T12:00:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' });
    return r.from === r.to ? d(r.from) : `${d(r.from)} – ${d(r.to)}`;
}

/** "12 tasks · 30 routine runs" @param {Counts} c */
function figures(c) {
    /** @type {[string, number][]} */
    const parts = [['tasks', c.tasks || 0], ['routines', c.routinesOk || 0], ['missions', c.missions || 0], ['facts', c.facts || 0], ['jobs', c.jobs || 0]];
    return parts.filter(([, n]) => n).slice(0, 3).map(([k, n]) => `${n.toLocaleString(locale())} ${tn(`career.n.${k}`, n)}`).join(' · ');
}

/** The lines below the bots: the streak and what was reached. @param {Sum} s */
function highlights(s) {
    const lines = s.streak ? [t('recap.streak', { name: bot(s.streak.id).name, n: s.streak.n.toLocaleString(locale()) })] : [];
    for (const x of s.reached.slice(0, 3 - lines.length)) lines.push(`${bot(x.id).name}: ${t(`career.ms.${x.ms}`)}`);
    return lines;
}

function detail() {
    const s = sumRecap(answers);
    const empty = !s.best.length && !s.tasks && !s.routines && !s.missions;
    /** @type {import('./detail.js').Detail} */
    return {
        key: 'recap', title: t('recap.title'), sub: range(),
        fill: (body) => {
            const chips = node('div', 'recap-periods');
            chips.setAttribute('role', 'radiogroup');
            chips.setAttribute('aria-label', t('recap.period'));
            for (const p of PERIODS) {
                const b = /** @type {HTMLButtonElement} */ (node('button', 'chip' + (p === period ? ' on' : ''), t(`recap.${p}`)));
                b.type = 'button';
                b.dataset.period = p;
                b.setAttribute('role', 'radio');
                b.setAttribute('aria-checked', String(p === period));
                b.addEventListener('click', () => {
                    if (p === period) return;
                    period = p;
                    ask();
                    refreshDetail('recap', detail());
                });
                chips.append(b);
            }
            body.append(chips);
            if (!answers.size) { body.append(node('p', 'empty-small', t(state.online.length ? 'common.loading' : 'recap.offline'))); return; }
            if (empty) { body.append(node('p', 'empty-small', t('recap.empty'))); return; }
            const img = /** @type {HTMLImageElement} */ (node('img', 'recap-picture'));
            // the picture in words, for who does not see it
            img.alt = [t('recap.head'), range(), figures({ tasks: s.tasks, routinesOk: s.routines, missions: s.missions }), ...s.best.map((b) => `${bot(b.id).name}: ${figures(b.counts)}`), ...highlights(s)].join('. ');
            const of = img.alt;
            if (picture && drawnOf === of) img.src = picture;
            else {
                drawnOf = of;
                picture = '';
                void draw(s).then((url) => {
                    // another period or a later answer took over meanwhile
                    if (drawnOf !== of) return;
                    picture = url;
                    for (const x of /** @type {NodeListOf<HTMLImageElement>} */ (el.detailBody.querySelectorAll('.recap-picture'))) x.src = url;
                });
            }
            body.append(img);
            const asleep = s.machines.filter((m) => !state.online.includes(m));
            if (asleep.length) body.append(node('p', 'hint', t('career.asleep', { machines: asleep.map(upper).join(', ') })));
            body.append(node('p', 'hint', t('recap.shareHint')));
        },
        ...(answers.size && !empty ? { actions: [{ label: t(canShareFiles() ? 'files.share' : 'files.download'), action: 'share', primary: true, run: share }] } : {}),
    };
}

function share() {
    if (!picture) return;
    const r = [...answers.values()][0];
    void shareFileData({ name: `openfolk-${r.from}-${r.to}.png`, mime: 'image/png', data: picture.slice(picture.indexOf(',') + 1) });
}

// ---------------------------------------------------------------- The picture

/** @param {string} src @returns {Promise<HTMLImageElement | null>} null when it cannot be read: the card goes without it */
function load(src) {
    return new Promise((resolve) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = () => resolve(null);
        i.src = src;
    });
}

/** A drawing as a source; with a size of its own, which Firefox wants before it draws an SVG on a canvas. @param {string} svg */
const svgSrc = (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace('<svg ', '<svg width="256" height="256" '))}`;

/** Always light, whatever the app's colors: it goes to others. @param {Sum} s @returns {Promise<string>} PNG as a data URL */
async function draw(s) {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
    const font = (/** @type {number} */ px, weight = 400) => { g.font = `${weight} ${px}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`; };
    /** Text cut to a width. @param {string} text @param {number} x @param {number} y @param {number} max */
    const write = (text, x, y, max) => {
        let s2 = text;
        while (s2.length > 1 && g.measureText(s2 === text ? s2 : `${s2}…`).width > max) s2 = s2.slice(0, -1).trimEnd();
        g.fillText(s2 === text ? s2 : `${s2}…`, x, y);
    };
    const box = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h, /** @type {string} */ fill) => {
        g.fillStyle = fill;
        g.beginPath();
        g.roundRect(x, y, w, h, 32);
        g.fill();
    };
    const [ink, soft, M] = ['#1b2730', '#5f6f79', 72];
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, W, H);
    const mark = await load(svgSrc(markSvg()));
    if (mark) g.drawImage(mark, M, 60, 92, 92);
    g.textBaseline = 'alphabetic';
    g.fillStyle = ink;
    font(40, 700);
    g.fillText('OpenFolk', M + 112, 121);
    // the whole headline in one line, whatever the language
    let head = 68;
    do font(head, 800); while (g.measureText(t('recap.head')).width > W - 2 * M && (head -= 2) > 40);
    write(t('recap.head'), M, 256, W - 2 * M);
    g.fillStyle = soft;
    font(34);
    write(range(), M, 310, W - 2 * M);

    /** @type {[string, number, string, string][]} */
    const tiles = [['tasks', s.tasks, '#fdeae6', '#c24a30'], ['routines', s.routines, '#e6effe', '#1f5fd0'], ['missions', s.missions, '#fdf4db', '#94690a']];
    const tw = (W - 2 * M - 2 * 24) / 3;
    tiles.forEach(([k, n, bg, fg], i) => {
        const x = M + i * (tw + 24);
        box(x, 356, tw, 220, bg);
        g.textAlign = 'center';
        g.fillStyle = fg;
        const text = n.toLocaleString(locale());
        font(text.length > 5 ? 72 : 96, 800);
        g.fillText(text, x + tw / 2, 480);
        font(30, 600);
        write(tn(`career.n.${k}`, n), x + tw / 2, 538, tw - 24);
        g.textAlign = 'left';
    });

    let y = 650;
    if (s.best.length) {
        g.fillStyle = soft;
        font(30, 700);
        write(t('recap.best'), M, y, W - 2 * M);
        y += 28;
        for (const b of s.best) {
            const x = bot(b.id);
            const pic = pictureUrl(x.avatar);
            const color = colorOf(b.id);
            const img = await load(pic || svgSrc(avatarSvg({ bg: color, ...outfitOf(x), female: femaleName(x.name) })));
            g.save();
            g.beginPath();
            g.arc(M + 50, y + 50, 50, 0, Math.PI * 2);
            g.clip();
            g.fillStyle = avatarGround(color);
            g.fillRect(M, y, 100, 100);
            if (img) {
                // filling the circle like object-fit: cover
                const side = Math.min(img.naturalWidth || 256, img.naturalHeight || 256);
                g.drawImage(img, ((img.naturalWidth || 256) - side) / 2, ((img.naturalHeight || 256) - side) / 2, side, side, M, y, 100, 100);
            }
            g.restore();
            g.fillStyle = ink;
            font(40, 700);
            write(x.name, M + 128, y + 44, W - 2 * M - 128);
            g.fillStyle = soft;
            font(30);
            write(figures(b.counts), M + 128, y + 86, W - 2 * M - 128);
            y += 122;
        }
    }
    const lines = highlights(s);
    if (lines.length) {
        y += 6;
        box(M, y, W - 2 * M, 36 + lines.length * 48, '#f4f6f8');
        g.fillStyle = ink;
        font(31, 600);
        lines.forEach((l, i) => write(l, M + 32, y + 54 + i * 48, W - 2 * M - 64));
    }
    g.fillStyle = soft;
    font(28);
    g.textAlign = 'center';
    g.fillText('openfolk.app', W / 2, H - 40);
    return c.toDataURL('image/png');
}
