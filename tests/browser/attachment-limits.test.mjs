// Attachments of one message: at most 20, at most 30 MB together; what does not fit is left out with a message that
// says how much too much it is, instead of a frame the relay refuses (64 MB) and a message that never arrives.
export default async function ({ start, check }) {
    const h = await start({ context: { isMobile: false, hasTouch: false } });
    const p = h.page;
    const input = '.pane:not([hidden]) [data-el=file-input]';
    const chips = () => p.locator('.pane:not([hidden]) [data-el=attachments] .upload').count();
    const errors = () => p.$$eval('.pane:not([hidden]) .event.error', (els) => els.map((e) => e.textContent));
    await h.openChat('PDF');

    // ---- by size: two files of 16 MB, the second would pass 30 MB
    const mb16 = Buffer.alloc(16 * 1024 * 1024, 1);
    await p.setInputFiles(input, [
        { name: 'a.snagx', mimeType: 'application/octet-stream', buffer: mb16 },
        { name: 'b.snagx', mimeType: 'application/octet-stream', buffer: mb16 },
    ]);
    await h.wait(1500);
    check('two files of 16 MB: the first attached', (await chips()) === 1, await chips());
    let e = await errors();
    check('the second left out: 30 MB at most, 32 MB, 2 MB too much', e.some((t) => t.includes('1 file not attached') && t.includes('30 MB at most') && t.includes('32 MB') && t.includes('2 MB too much')), e);

    await p.fill('.pane:not([hidden]) [data-el=text]', 'here');
    await p.click('.pane:not([hidden]) [data-el=btn-send]');
    await h.wait(500);
    const sent = h.sent.findLast((f) => f.type === 'send');
    check('the message goes with the one that fits', sent?.attachments?.length === 1 && sent.attachments[0].name === 'a.snagx', sent?.attachments?.map((a) => a.name));
    check('the input area is empty again', (await chips()) === 0, await chips());

    // ---- by count: 22 small files, 20 attached
    await p.setInputFiles(input, Array.from({ length: 22 }, (_, i) => ({ name: `clip-${i}.snagx`, mimeType: 'application/octet-stream', buffer: Buffer.from('x') })));
    await h.wait(500);
    check('22 files: 20 attached', (await chips()) === 20, await chips());
    e = await errors();
    check('2 left out, with the limit named', e.some((t) => t.includes('2 files not attached') && t.includes('20 attachments at most')), e);
}
