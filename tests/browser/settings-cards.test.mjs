// Setup's blocks like the bot's page (wish of the user, 2026-12-17): a small muted heading in capitals above a card
// with the block's fields; the hint at the top of a card still folds into the "i" of the heading and the search still
// finds a block by the words of that hint.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('pdf', 'PDF-Reader')], online: ['desk'] });
    const p = h.page;
    await p.setViewportSize({ width: 1400, height: 900 });
    await h.wait(200);
    await p.click('[data-tab=settings]');
    await h.wait(300);
    const look = await p.evaluate(() => {
        const head = document.querySelector('#settings-git > h3');
        const card = document.querySelector('#settings-git > .info-card');
        const s = getComputedStyle(head);
        const c = card && getComputedStyle(card);
        return {
            upper: s.textTransform === 'uppercase', small: parseFloat(s.fontSize) <= 12,
            framed: Boolean(c) && c.borderTopStyle === 'solid' && parseFloat(c.borderTopLeftRadius) > 0,
            headAbove: Boolean(card) && head.getBoundingClientRect().bottom <= card.getBoundingClientRect().top,
            blocks: [...document.querySelectorAll('#settings .settings-block.info-block')].filter((b) => !b.querySelector(':scope > .info-card')).map((b) => b.id),
        };
    });
    check('a block: small heading in capitals above a framed card', look.upper && look.small && look.framed && look.headAbove, look);
    check('every block of the page has its card', look.blocks.length === 0, look.blocks);
    check('a hint at the top of a card folds into its heading', await p.evaluate(() => document.querySelector('#settings-keys > h3').classList.contains('tip-anchor')
        && document.querySelector('#settings-keys > .info-card > .hint.explain').classList.contains('folded')));
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
}
