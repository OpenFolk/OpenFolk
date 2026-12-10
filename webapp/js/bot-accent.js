/* OpenFolk web app: an accent color per bot (#62, after Grok's bot colors): a line on the left of its answers and of its
   approval cards, so a group or a long chat shows at a glance who speaks. The color comes from the bot's picture (its
   average color, made readable) or, without one, the color of its figure. Per device, on by default, off in the
   settings ("Accent color per bot"); off, <html data-bot-accent="off"> hides the lines (chat.css). */
import { storage } from './core.js';
import { bot, colorOf, pictureUrl } from './e2e.js';

export const BOT_ACCENT_KEY = 'openfolk-bot-accent';

/** The average color of a picture, by its address; null while it is being worked out or when it cannot be read. */
const fromPicture = new Map();

/** Whether the lines show on this device. */
export const botAccentOn = () => storage.get(BOT_ACCENT_KEY) !== 'off';

/** Switches the lines on or off for this device. @param {boolean} on */
export function setBotAccent(on) {
    if (on) {
        storage.remove(BOT_ACCENT_KEY);
        delete document.documentElement.dataset.botAccent;
    } else {
        storage.set(BOT_ACCENT_KEY, 'off');
        document.documentElement.dataset.botAccent = 'off';
    }
}

/**
 * A color of the middle range: a picture's average is often grey or very dark; its hue with a fixed saturation and
 * lightness stays visible on light and dark backgrounds. Nearly grey pictures keep a calm grey-blue.
 */
function readable(r, g, b) {
    const max = Math.max(r, g, b) / 255;
    const min = Math.min(r, g, b) / 255;
    const d = max - min;
    if (d < 0.06) return 'hsl(215 20% 55%)';
    let h;
    if (max === r / 255) h = ((g - b) / 255 / d) % 6;
    else if (max === g / 255) h = (b - r) / 255 / d + 2;
    else h = (r - g) / 255 / d + 4;
    return `hsl(${Math.round((h * 60 + 360) % 360)} 60% 50%)`;
}

/** Works out a picture's color once, then paints every element of the bot again. */
function measure(src, botId) {
    fromPicture.set(src, null);
    const img = new Image();
    img.onload = () => {
        try {
            const c = document.createElement('canvas');
            c.width = c.height = 16;
            const ctx = c.getContext('2d', { willReadFrequently: true });
            if (!ctx) return;
            ctx.drawImage(img, 0, 0, 16, 16);
            const d = ctx.getImageData(0, 0, 16, 16).data;
            let r = 0, g = 0, b = 0, n = 0;
            for (let i = 0; i < d.length; i += 4) {
                if (d[i + 3] < 128) continue;
                r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
            }
            if (!n) return;
            fromPicture.set(src, readable(r / n, g / n, b / n));
            for (const x of document.querySelectorAll(`[data-accent-bot="${CSS.escape(botId)}"]`)) /** @type {HTMLElement} */ (x).style.setProperty('--bot-accent', accentOf(botId));
        } catch { /* a picture the canvas may not read: the figure's color stays */ }
    };
    img.src = src;
}

/** The accent of a bot: its picture's color once known, else the color of its figure. @param {string} botId */
export function accentOf(botId) {
    const src = pictureUrl(bot(botId)?.avatar);
    if (src) {
        if (!fromPicture.has(src)) measure(src, botId);
        const c = fromPicture.get(src);
        if (c) return c;
    }
    return colorOf(botId);
}

/** Marks an element (an answer, a card) as the bot's: it carries the bot's accent. @param {HTMLElement} x @param {string} botId */
export function markAccent(x, botId) {
    if (!botId || !bot(botId)) return;
    x.dataset.accentBot = botId;
    x.style.setProperty('--bot-accent', accentOf(botId));
}
