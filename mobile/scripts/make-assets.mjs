// Renders the OpenFolk logo (../webapp/js/agent-figure.js: the folk as the large logo, the agent alone as the small one) into ../webapp/icons/ and the desktop app's
// build/, into the source images @capacitor/assets expects in assets/ and into the Play Store graphics in
// store/graphics/. Run by `npm run assets`, which then lets @capacitor/assets write the iOS app icon, the Android
// launcher icons (legacy and adaptive) and the splash screens.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { figureSvg, folk, logoSvg } from '../../webapp/js/agent-figure.js';

const MOBILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = path.join(MOBILE, 'assets');
const STORE = path.join(MOBILE, 'store', 'graphics');

const ORANGE = '#d97757';
const DARK = '#1f1e1d';
const ROOT = path.resolve(MOBILE, '..');
/**
 * The folk without its background, scaled by `scale` around the centre of a 128 box and cut to the logo's rounded
 * corners; `bg` is what it stands on.
 */
const centred = (scale, bg = ORANGE) =>
    `<clipPath id="box"><rect width="128" height="128" rx="28"/></clipPath><g transform="translate(64 64) scale(${scale}) translate(-64 -64)"><g clip-path="url(#box)">${folk({ bg })}</g></g>`;
const svg = (w, h, body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`);
/** The whole logo without rounded corners, for the stores that round or mask it themselves. */
const full = (size) => sharp(Buffer.from(logoSvg()), { density: 72 * size / 128 }).resize(size, size).png().toBuffer();
const square = (size, bg, scale, cut) =>
    svg(size, size, `${bg ? `<rect width="${size}" height="${size}" fill="${bg}"/>` : ''}<g transform="scale(${size / 128})">${centred(scale, cut || bg || ORANGE)}</g>`);

/** PNG without alpha channel where the stores require it (App Store icon, Play icon). */
async function render(file, image, { opaque = false } = {}) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    let pipeline = sharp(image);
    if (opaque) pipeline = pipeline.flatten({ background: ORANGE });
    await pipeline.png().toFile(file);
    console.log(path.relative(MOBILE, file));
}

// The web app's icons and the desktop app's, with rounded corners: the large logo wherever there is room for it, the
// agent alone as the favicon and in the tray.
const png = (image, size) => sharp(Buffer.from(image), { density: 72 * size / 128 }).resize(size, size).png().toBuffer();
const large = logoSvg({ radius: 28 });
const small = figureSvg({ radius: 28 });
fs.writeFileSync(path.join(ROOT, 'webapp', 'icons', 'logo.svg'), large + '\n');
fs.writeFileSync(path.join(ROOT, 'webapp', 'icons', 'icon.svg'), small + '\n');
for (const [file, size] of [['webapp/icons/icon-192.png', 192], ['webapp/icons/icon-512.png', 512], ['desktop/build/icon.png', 512]]) {
    await render(path.join(ROOT, file), await png(large, size));
}
await render(path.join(ROOT, 'desktop', 'build', 'tray.png'), await png(small, 192));

// iOS rounds the corners itself, so the icon fills the whole square.
await render(path.join(ASSETS, 'icon-only.png'), await full(1024), { opaque: true });
// Android adaptive icon: @capacitor/assets insets the layers by 16.7 %, which keeps the folk inside the 66 dp safe
// zone of the 108 dp square the launcher masks.
await render(path.join(ASSETS, 'icon-foreground.png'), square(1024, null, 1, ORANGE));
await render(path.join(ASSETS, 'icon-background.png'), square(1024, ORANGE, 0));
await render(path.join(ASSETS, 'splash.png'), square(2732, ORANGE, 0.32));
await render(path.join(ASSETS, 'splash-dark.png'), square(2732, DARK, 0.32));

await render(path.join(STORE, 'play-icon-512.png'), await full(512), { opaque: true });
await render(
    path.join(STORE, 'feature-graphic-1024x500.png'),
    svg(1024, 500, `<rect width="1024" height="500" fill="${ORANGE}"/>
        <filter id="lift" x="-20%" y="-20%" width="140%" height="150%"><feGaussianBlur stdDeviation="12"/></filter>
        <rect x="140" y="112" width="280" height="280" rx="61" fill="#000" opacity=".22" filter="url(#lift)"/>
        ${large.replace('<svg ', '<svg x="140" y="100" width="280" height="280" ')}
        <text x="470" y="290" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="110" font-weight="600" fill="#fff">OpenFolk</text>`),
    { opaque: true },
);
