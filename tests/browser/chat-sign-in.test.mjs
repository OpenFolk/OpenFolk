// A turn that failed on an expired Claude sign-in carries the machine (HistoryEntry.signIn): the chat offers to sign in
// again right under the error (wish of the user, 2026-12-17), Anthropic's sign-in there or, in a container, the steps
// in its terminal. Without a way the app can open (another account), the error's text stays alone.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ bots: [bot('fred', 'Fred')] });
    const p = h.page;
    const button = '.pane:not([hidden]) .event .event-sign-in';
    const error = (id) => ({ type: 'user', machine: 'desk', chatId: 'fred', entry: { id, role: 'event', text: 'Error with Fred: The Claude sign-in on DESK has expired.', signIn: 'desk', ts: new Date().toISOString() } });

    await h.push({ type: 'setup_status', machine: 'desk', relay: 'remote', container: false, claudeTerminal: true, engines: { claude: 'ready' } });
    await h.openChat('Fred');
    await h.push(error('ev-1'));
    await h.wait(150);
    check('the error shows "Sign in again"', await p.isVisible(button) && (await p.textContent(button)) === 'Sign in again');
    await p.click(button);
    await h.wait(100);
    const asked = h.sent.find((f) => f.type === 'claude_sign_in');
    check('… the tap asks the machine for the sign-in', asked && asked.machine === 'desk', asked);
    await h.push({ type: 'claude_sign_in', machine: 'desk', via: 'browser' });
    await h.wait(150);
    check('… its answer comes as a toast', ((await p.textContent('#toast')) || '').includes('The browser on DESK shows the Claude sign-in'), await p.textContent('#toast'));

    // a server in a container: the steps in its terminal, right in the chat
    await h.push({ type: 'setup_status', machine: 'desk', relay: 'remote', container: true, claudeTerminal: true, claudeLogin: 'openfolk-login', engines: { claude: 'sign_in' } });
    await h.push(error('ev-2'));
    await h.wait(150);
    await p.click(`${button} >> nth=-1`);
    await h.wait(100);
    check('in a container the tap shows the terminal steps', ((await p.textContent('.pane:not([hidden]) .event .terminal-login')) || '').includes('openfolk-login'));

    // another account than the machine's owner: nothing the app can open, no button
    await h.push({ type: 'setup_status', machine: 'desk', relay: 'remote', container: false, claudeCommand: 'claude', engines: { claude: 'sign_in' } });
    await h.push(error('ev-3'));
    await h.wait(150);
    check('without a way to open it, no button', (await p.$$(button)).length === 1, (await p.$$(button)).length);
}
