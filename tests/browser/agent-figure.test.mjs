// A bot without a picture shows the agent of the logo instead of initials: in the bot's own color, dressed for its
// role, always with the glasses. A picture still wins, and people keep their initials.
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
            bg: a.style.background, markup: svg ? svg.innerHTML : '',
        };
    }, id);
    const HEADSET = 'M26 73A38 38', HARDHAT = 'M33 54A31 32', FEDORA = 'x="12" y="54" width="104"', GLASSES = 'x="42" y="73"';
    const anna = await avatar('anna'), bert = await avatar('bert'), cleo = await avatar('cleo'), dora = await avatar('dora');
    check('a bot without a picture: the figure fills the circle, no initials', Boolean(anna) && anna.figure && anna.text === '' && anna.width === anna.box && anna.box > 0, anna && { ...anna, markup: '' });
    check('support wears the headset', anna.markup.includes(HEADSET) && !anna.markup.includes(FEDORA));
    check('no telling role: the hat of the logo', bert.markup.includes(FEDORA));
    check('cloud wears the hard hat', cleo.markup.includes(HARDHAT));
    check('every role keeps the glasses', [anna, bert, cleo].every((a) => a.markup.includes(GLASSES)));
    check('each bot in its own color', new Set([anna.bg, bert.bg, cleo.bg]).size > 1 && anna.bg !== '', [anna.bg, bert.bg, cleo.bg]);
    check('a picture wins over the figure', dora.img && !dora.figure, dora && { ...dora, markup: '' });
}
