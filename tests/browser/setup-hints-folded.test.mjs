// Setup shows no help as text (wish of the user, 2026-12-19): every explaining hint folds into the "i" of the nearest
// heading, also without a label right above it (the git sign-in from the vault, the pairing of another device).
export default async function ({ start, check }) {
    const h = await start({ online: ['desk'] });
    const p = h.page;
    await h.push({ type: 'machine_status', configured: true, hosts: { desk: { active: true } } });
    await p.click('[data-tab=settings]');
    await h.wait(300);
    const open = await p.evaluate(() => [...document.querySelectorAll('#settings .hint.explain, #settings .settings-hint.explain')]
        .filter((x) => !x.classList.contains('folded') && x.getClientRects().length && x.textContent.trim()).map((x) => x.textContent.trim().slice(0, 60)));
    check('no explaining hint left as text', open.length === 0, open);
    const tip = await p.evaluate(() => {
        const vault = [...document.querySelectorAll('#settings .hint.explain')].find((x) => x.textContent.includes('GIT_PUSH_HOST'));
        const pair = document.getElementById('devices-pair-hint');
        return { vault: vault?.classList.contains('folded'), pair: pair?.classList.contains('folded') };
    });
    check('the git sign-in and the pairing hint folded too', tip.vault === true && tip.pair === true, tip);
}
