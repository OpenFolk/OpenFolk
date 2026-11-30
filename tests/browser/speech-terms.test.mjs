// The words for voice messages in the settings: the start list until one of one's own, saved to every machine awake
// as a cleaned list when the field is left.
export default async function ({ start, check }) {
    const h = await start({ online: ['desk'] });
    const p = h.page;
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', updatedAt: '2026-11-27T10:00:00Z' } });
    await p.click('[data-tab=settings]');
    await h.wait(200);
    check('the start list is shown', (await p.inputValue('#settings-speech-terms')).startsWith('OpenFolk, Claude Code, Codex'));
    await p.fill('#settings-speech-terms', 'OpenFolk,  Book Agent\nSkool, skool');
    await p.locator('#settings-speech-terms').blur();
    await h.wait(100);
    const saved = h.sent.findLast((f) => f.type === 'settings_save');
    check('saved as a list, separators and blanks cleaned', JSON.stringify(saved?.settings.speechTerms) === '["OpenFolk","Book Agent","Skool","skool"]', saved?.settings);
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', speechTerms: ['Hub'], updatedAt: '2026-11-27T11:00:00Z' } });
    await h.wait(100);
    check('a list from a backend is shown', (await p.inputValue('#settings-speech-terms')) === 'Hub');
}
