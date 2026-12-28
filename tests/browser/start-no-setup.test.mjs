// A start with bots already there never shows the first steps, whatever order the machines report in (wish of the user,
// 2026-12-25): a machine without bots and without a sign-in may answer before the one that runs them.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    for (const [name, width] of [['phone', 390], ['wide window', 1280]]) {
        const h = await start({ bots: [bot('anna', 'Anna', { machine: 'desk' })], online: ['desk', 'spare'] });
        const p = h.page;
        await p.setViewportSize({ width, height: 800 });
        const cards = () => p.evaluate(() => [...document.querySelectorAll('.start-setup .welcome-body')].filter((c) => c.closest('#chat-list, #chat-empty')).length);
        await h.push({ type: 'setup_status', machine: 'spare', relay: 'remote', container: false, engines: { claude: 'sign_in' } });
        await h.waitList();
        check(`${name}: a machine without a sign-in reports first: no card`, (await cards()) === 0, await cards());
        await h.push({ type: 'setup_status', machine: 'spare', relay: 'remote', container: false, engines: {}, noEngine: true });
        await h.waitList();
        check(`${name}: … nor the choice of an engine`, (await cards()) === 0, await cards());
        await h.push({ type: 'setup_status', machine: 'desk', relay: 'remote', container: false, engines: { claude: 'ready' } });
        await h.waitList();
        check(`${name}: all reported: the bot in the list, no card`, (await cards()) === 0 && (await p.locator('#chat-list li[data-chat="anna"]').count()) === 1);
        check(`${name}: no errors`, h.errors.length === 0, h.errors);
        await h.close();
    }
}
