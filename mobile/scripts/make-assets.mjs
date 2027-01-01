// Renders the OpenFolk logo (../webapp/js/agent-figure.js: three people in three colors on white) into
// ../webapp/icons/ and the desktop app's build/, into the source images @capacitor/assets expects in assets/ and into
// the Play Store graphics in store/graphics/. Run by `npm run assets`, which then lets @capacitor/assets write the iOS
// app icon, the Android launcher icons (legacy and adaptive) and the splash screens.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { folk, logoSvg, markSvg } from '../../webapp/js/agent-figure.js';

const MOBILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = path.join(MOBILE, 'assets');
const STORE = path.join(MOBILE, 'store', 'graphics');

const WHITE = '#ffffff';
const DARK = '#1f1e1d';
const INK = '#2a2522';
const ROOT = path.resolve(MOBILE, '..');
/** The folk without a tile, scaled by `scale` around the centre of a 128 box; `bg` is what it stands on. */
const centred = (scale, bg) => `<g transform="translate(64 64) scale(${scale}) translate(-64 -64)">${folk({ bg })}</g>`;
const svg = (w, h, body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`);
const png = (image, size) => sharp(Buffer.from(image), { density: 72 * size / 128 }).resize(size, size).png().toBuffer();
/** The whole logo without rounded corners, for the stores that round or mask it themselves. */
const full = (size) => png(logoSvg(), size);
const square = (size, bg, scale, on = bg) =>
    svg(size, size, `${bg ? `<rect width="${size}" height="${size}" fill="${bg}"/>` : ''}<g transform="scale(${size / 128})">${scale ? centred(scale, on) : ''}</g>`);

/** PNG without alpha channel where the stores require it (App Store icon, Play icon). */
async function render(file, image, { opaque = false } = {}) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    let pipeline = sharp(image);
    if (opaque) pipeline = pipeline.flatten({ background: WHITE });
    await pipeline.png().toFile(file);
    console.log(path.relative(MOBILE, file));
}

// The app icons (PWA, desktop) on their white tile with rounded corners; the favicon, the tray and the logo inside the
// app without a tile, transparent (icon.svg, wish of the user, 2026-12-16).
const logo = logoSvg({ radius: 28 });
const mark = markSvg();
fs.writeFileSync(path.join(ROOT, 'webapp', 'icons', 'logo.svg'), logo + '\n');
fs.writeFileSync(path.join(ROOT, 'webapp', 'icons', 'icon.svg'), mark + '\n');
for (const [file, size] of [['webapp/icons/icon-192.png', 192], ['webapp/icons/icon-512.png', 512]]) {
    await render(path.join(ROOT, file), await png(logo, size));
}
await render(path.join(ROOT, 'desktop', 'build', 'tray.png'), await png(mark, 192));
// The desktop app's icon (Windows exe and taskbar, macOS dock, Linux) without a tile, transparent (wish of the user,
// 2026-12-17); 1024 px, so electron-builder can make the macOS .icns from it
await render(path.join(ROOT, 'desktop', 'build', 'icon.png'), await png(mark, 1024));
// The extension's toolbar button, transparent like the favicon (the store icon keeps the tile: icon-192.png)
await render(path.join(ROOT, 'webapp', 'icons', 'mark-64.png'), await png(mark, 64));
// /favicon.ico of a relay: who only knows the domain asks for it there, like the favicon services the assistants take a
// connector's picture from (remote-mcp.ts). An .ico with the one PNG in it.
const small = fs.readFileSync(path.join(ROOT, 'webapp', 'icons', 'mark-64.png'));
const ico = Buffer.alloc(22);
ico.writeUInt16LE(1, 2);
ico.writeUInt16LE(1, 4);
ico.writeUInt8(64, 6);
ico.writeUInt8(64, 7);
ico.writeUInt16LE(1, 10);
ico.writeUInt16LE(32, 12);
ico.writeUInt32LE(small.length, 14);
ico.writeUInt32LE(22, 18);
fs.writeFileSync(path.join(ROOT, 'webapp', 'favicon.ico'), Buffer.concat([ico, small]));
// Monochrome white on transparent where the system only takes the shape: the badge of web push notifications and the
// status bar icon of Android pushes (both tinted by the system)
const mono = mark.replace(/#(e8674a|3b82f6|f2b01e)/gi, '#ffffff');
await render(path.join(ROOT, 'webapp', 'icons', 'badge-96.png'), await png(mono, 96));
const RES = path.join(MOBILE, 'android', 'app', 'src', 'main', 'res');
for (const [dpi, size] of [['mdpi', 24], ['hdpi', 36], ['xhdpi', 48], ['xxhdpi', 72], ['xxxhdpi', 96]]) {
    await render(path.join(RES, `drawable-${dpi}`, 'ic_stat_notify.png'), await png(mono, size));
}

// iOS rounds the corners itself, so the icon fills the whole square.
await render(path.join(ASSETS, 'icon-only.png'), await full(1024), { opaque: true });
// Android adaptive icon: @capacitor/assets insets the layers by 16.7 %, which keeps the folk inside the 66 dp safe
// zone of the 108 dp square the launcher masks.
await render(path.join(ASSETS, 'icon-foreground.png'), square(1024, null, 0.96, WHITE));
await render(path.join(ASSETS, 'icon-background.png'), square(1024, WHITE, 0));
await render(path.join(ASSETS, 'splash.png'), square(2732, WHITE, 0.34));
await render(path.join(ASSETS, 'splash-dark.png'), square(2732, DARK, 0.34));

await render(path.join(STORE, 'play-icon-512.png'), await full(512), { opaque: true });
await render(
    path.join(STORE, 'feature-graphic-1024x500.png'),
    svg(1024, 500, `<rect width="1024" height="500" fill="#fff"/>
        <g transform="translate(110 84) scale(2.6)">${folk({ bg: WHITE })}</g>
        <text x="450" y="290" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="112" font-weight="600" letter-spacing="-2" fill="${INK}">OpenFolk</text>`),
    { opaque: true },
);

// The GitHub repository's social preview (uploaded by hand under Settings › Social preview), 1280×640
const FONT = 'font-family="Segoe UI, Helvetica, Arial, sans-serif"';
await render(
    path.join(ROOT, 'docs', 'social-preview.png'),
    svg(1280, 640, `<rect width="1280" height="640" fill="#fff"/>
        <g transform="translate(40 102) scale(3.4)">${folk({ bg: WHITE })}</g>
        <text x="540" y="282" ${FONT} font-size="112" font-weight="600" letter-spacing="-2" fill="${INK}">OpenFolk</text>
        <text ${FONT} font-size="36" fill="${INK}"><tspan x="544" y="352">AI coding agents as a team of bots,</tspan><tspan x="544" y="400">on your own machines.</tspan></text>
        <text ${FONT} font-size="26" fill="#6b6560"><tspan x="544" y="470">Claude Code, Codex, Cursor, Copilot, OpenCode</tspan><tspan x="544" y="508">Web, desktop and phone. End-to-end encrypted.</tspan></text>`),
    { opaque: true },
);

// The logo with the word "OpenFolk", transparent, for a light and for a dark ground (videos, slides, page headers):
// the mark is the same in both, only the lettering changes. The SVG keeps the text as text (Segoe UI or a fallback),
// the PNG is what to use where the font must not vary.
const BRAND = path.join(ROOT, 'docs', 'brand');
fs.mkdirSync(BRAND, { recursive: true });
for (const [name, ink] of [['on-light', INK], ['on-dark', WHITE]]) {
    const wordmark = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="320" viewBox="0 0 1024 320">`
        + mark.replace('<svg ', '<svg x="16" y="16" width="288" height="288" ')
        + `<text x="336" y="212" ${FONT} font-size="150" font-weight="600" letter-spacing="-3" fill="${ink}">OpenFolk</text></svg>`;
    fs.writeFileSync(path.join(BRAND, `openfolk-wordmark-${name}.svg`), wordmark + '\n');
    await render(path.join(BRAND, `openfolk-wordmark-${name}.png`), Buffer.from(wordmark));
}
