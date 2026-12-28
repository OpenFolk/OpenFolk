// A bot without a picture shows a person instead of initials (wish of the user, 2026-12-14): since 2026-12-28 the
// plain person of the logo in the bot's color, dressed for its role, on a pale circle. A picture still
// wins, and people keep their initials.
import { bot } from './harness.mjs';

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('anna', 'Anna', { role: 'Customer support' }), bot('bert', 'Bert'), bot('cleo', 'Cleo', { area: 'Cloud', role: 'Servers and deploys' }), bot('dora', 'Dora', { avatar: PIXEL })],
        context: { isMobile: false, hasTouch: false },
    });
    const p = h.page;
    await p.setViewportSize({ width: 1200, height: 800 });
    await h.wait(300);
    const avatar = (id) => p.evaluate((id) => {
        const a = document.querySelector(`#chat-list li[data-chat="${id}"] .avatar`);
        if (!a) return null;
        const svg = a.querySelector('svg');
        return {
            figure: a.classList.contains('figure'), text: a.textContent.trim(), img: Boolean(a.querySelector('img')),
            width: svg ? Math.round(svg.getBoundingClientRect().width) : 0, box: Math.round(a.getBoundingClientRect().width),
            bg: getComputedStyle(a).backgroundColor, round: getComputedStyle(a).borderRadius === '50%', markup: svg ? svg.innerHTML : '',
        };
    }, id);
    const HEADSET = 'M-18 -16A18 18', HARDHAT = 'M-15 -20A15 15.5', FEDORA = 'x="-21" y="-23.5" width="42"';
    const anna = await avatar('anna'), bert = await avatar('bert'), cleo = await avatar('cleo'), dora = await avatar('dora');
    check('a bot without a picture: the figure fills the circle, no initials', Boolean(anna) && anna.figure && anna.text === '' && anna.width === anna.box && anna.box > 0, anna && { ...anna, markup: '' });
    check('support wears the headset', anna.markup.includes(HEADSET) && !anna.markup.includes(FEDORA));
    check('no telling role: the plain hat', bert.markup.includes(FEDORA));
    check('cloud wears the hard hat', cleo.markup.includes(HARDHAT));
    check('flat like the logo: no gradients, no shadows', [anna, bert, cleo].every((a) => !/Gradient|filter/.test(a.markup)));
    const color = (a) => (/<g fill="([^"]+)"><path d="M-24 30/.exec(a.markup) || [])[1];
    check('each bot in its own color, in its clothes', new Set([anna, bert, cleo].map(color)).size > 1 && Boolean(color(anna)), [anna, bert, cleo].map(color));
    check('round, a pale tone of the color behind, no tile drawn', [anna, bert, cleo].every((a) => a.round && /^(rgba|color)\(/.test(a.bg) && a.bg !== 'rgba(0, 0, 0, 0)' && !a.markup.includes('width="128" height="128"')), [anna.bg, anna.round]);
    const LONG = 'M0 -32.4C-12';
    check('woman or man from the name: Anna and Cleo with long hair, Bert without', anna.markup.includes(LONG) && cleo.markup.includes(LONG) && !bert.markup.includes(LONG));
    check('hair on a head without a brim', anna.markup.includes('M-13.6 -14A13.6') && !bert.markup.includes('M-13.6 -15A13.6'));
    check('a picture wins over the figure', dora.img && !dora.figure, dora && { ...dora, markup: '' });
}
