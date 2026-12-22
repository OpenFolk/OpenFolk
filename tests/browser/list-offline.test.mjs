// No connection to the relay (Google Play rejected the app on 2026-12-21: a reviewer saw only "Loading chats …" and took
// the app for frozen): after OFFLINE_GRACE_MS the empty list says so, names the relay, offers "Connect again" and stays
// usable; the machine list ends it. Also after a connection that drops later.
export default async function ({ start, check }) {
    const h = await start({ bots: [], agentsLater: true, botsLater: true, now: new Date('2026-12-21T10:00:00Z') });
    const p = h.page;
    const offline = () => p.evaluate(() => {
        const box = document.querySelector('#chat-list .list-offline');
        return box ? { text: box.textContent, loading: !!document.querySelector('#chat-list .list-loading') } : null;
    });

    check('right after the start: still loading, no alarm', (await offline()) === null && await p.evaluate(() => !!document.querySelector('#chat-list .list-loading')));
    await p.clock.fastForward(13_000);
    await h.wait(200);
    const o = await offline();
    check('after 12 s without the machine list: "No connection to the server" instead of the loading bar', !!o && o.text.includes('No connection to the server') && !o.loading, o);
    check('… it names the relay and says it keeps trying', !!o && o.text.includes('test.local') && o.text.includes('keeps trying'), o);
    check('… "+ New" stays below it', await p.isVisible('#chat-list .list-new'));

    const sockets = await p.evaluate(() => window.__sockets.length);
    await p.click('#chat-list .list-offline button');
    // the list holds its drawing for a moment after a tap on it (listTap)
    await h.wait(1000);
    check('"Connect again": a new connection with a new sign-in', await p.evaluate(() => window.__sockets.length) > sockets && h.sent.filter((f) => f.type === 'auth').length >= 2);
    check('… and the list waits again (no alarm right away)', (await offline()) === null, await p.evaluate(() => ({ since: window.state.offlineSince, now: Date.now(), rejected: window.state.rejected })));

    await h.push({ type: 'agents', online: ['desk'] });
    await p.clock.fastForward(13_000);
    await h.wait(200);
    check('the machine list ends it for good', (await offline()) === null);

    // a connection that drops later: the alarm comes back after the grace time, not at once
    await p.evaluate(() => window.__ws.onclose({ code: 1006 }));
    await h.wait(100);
    check('dropped: not at once', (await offline()) === null);
    await p.clock.fastForward(13_000);
    await h.wait(200);
    check('dropped for 12 s: the note again', (await offline()) !== null);
    check('no page errors', h.errors.length === 0, h.errors);
}
