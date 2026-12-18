// The desktop app's first setup step, "Connect a coding engine" (desktop/setup.html): what the
// web app's sign-in card does through the relay, here for the backend on this computer, run by the app with that
// backend's data folder and .env (DATA_DIR, OPENFOLK_ENV_FILE). Works in the machine owner's account. Prints one line
// of JSON per state, never a key.
//
//   node local/tools/ai-setup.mjs status   {"ok":true,"ready":false,"known":true,"claude":"sign_in"}; signedIn: Claude Code
//                                          holds a login though the backend has not reported an engine ready (yet)
//   node local/tools/ai-setup.mjs claude   {"state":"browser"} … {"state":"done"} | {"state":"failed","message":…}
//   node local/tools/ai-setup.mjs device X Codex or Copilot with a device code: {"state":"code","url":…,"code":…} … done;
//                                          before it {"state":"fetching","percent":…} while the engine is downloaded
//   node local/tools/ai-setup.mjs fetch opencode   downloads OpenCode if it is not here: {"state":"fetching","percent":…} … {"ok":true}
//   node local/tools/ai-setup.mjs check    the key on stdin, only checked: {"ok":true} | {"ok":false,"error":…}
//   node local/tools/ai-setup.mjs key      the key on stdin, checked and saved; {"ok":true} | {"ok":false,"error":"invalid"|"forbidden"}
//   node local/tools/ai-setup.mjs hermes   Hermes Agent, set up in the terminal: {"ok":true,"state":"missing"|"setup"|"ready"}
//   node local/tools/ai-setup.mjs on X     engine X the only one on (claude: with the subscription); {"ok":true}
//
// key and on write the machine settings: the app runs them only once the backend has written its own at its first
// start (backend.pid), and restarts it afterwards, as it caches them. claude and device only sign in; `on` follows.
import { checkAnthropicKey } from '../src/anthropic-key.ts';
import { hermesBinary, hermesConfigured, hermesHome, opencodeBinary } from '../src/acp.ts';
import { fetchable, fetchEngine } from '../src/engine-install.ts';
import { claudeLoginStatus, startClaudeLogin, startDeviceLogin, stopClaudeLogin } from '../src/engine-login.ts';
import { machineSettings, saveAnthropicKey, saveMachineSettings } from '../src/machine-settings.ts';
import { inAccount, ownerAccount, readJson } from '../src/store.ts';
import { OTHER_ENGINES } from '../../shared/protocol.ts';

const say = (o) => console.log(JSON.stringify(o));
/**
 * The provider chosen in step 3 becomes the only one on: the step chooses one, and another one left on from before
 * (a data folder with every engine on) would start new bots without a sign-in ("Not logged in").
 */
const switchOn = (engine, extra = {}) => saveMachineSettings({ ...extra, disabledEngines: ['claude', ...OTHER_ENGINES].filter((e) => e !== engine) });

async function readStdin() {
    let text = '';
    for await (const chunk of process.stdin) text += chunk;
    return text.trim();
}

const command = process.argv[2];
await inAccount(ownerAccount(), async () => {
    if (command === 'status') {
        // Written by the backend once it asked its engines (on start, after a sign-in); missing before that
        const engines = readJson('engines.json', null);
        const ready = Boolean(engines) && Object.values(engines).includes('ready');
        // Before the backend ran (a new installation) the file is missing: Claude Code may be signed in here all the same
        const signedIn = !ready && (await claudeLoginStatus()).signedIn;
        say({ ok: true, known: Boolean(engines), ready, claude: engines?.claude ?? '', ...(signedIn ? { signedIn } : {}) });
    } else if (command === 'claude') {
        const timer = setTimeout(() => { say({ state: 'failed', message: 'timeout' }); process.exit(1); }, 16 * 60_000);
        // The CLI ends once the browser's redirect reached it. Where that never arrives (a VPN, an extension, the page
        // showing a code instead) the login may come another way, a terminal on this computer: looked for meanwhile.
        // Only a login that is new counts, the button also signs in another account over one that is there.
        const before = await claudeLoginStatus();
        let over = false;
        const look = setInterval(async () => {
            const now = await claudeLoginStatus();
            if (over || !now.signedIn || (before.signedIn && now.email === before.email)) return;
            over = true;
            clearInterval(look);
            clearTimeout(timer);
            stopClaudeLogin();
            say({ state: 'done' });
        }, 4000);
        startClaudeLogin((r) => {
            if (over) return;
            say(r);
            if (r.state !== 'browser') {
                over = true;
                clearInterval(look);
                clearTimeout(timer);
                process.exitCode = r.state === 'done' ? 0 : 1;
            }
        });
    } else if (command === 'device' && ['codex', 'copilot'].includes(process.argv[3])) {
        startDeviceLogin(process.argv[3], (r) => {
            say(r);
            if (r.state === 'done' || r.state === 'failed') process.exitCode = r.state === 'done' ? 0 : 1;
        });
    } else if (command === 'fetch' && process.argv[3] === 'opencode') {
        // The free models need no sign-in, but OpenCode itself is not in the app's installer
        try {
            opencodeBinary();
        } catch {
            if (!fetchable('opencode')) return say({ ok: false, state: 'failed', message: 'no download for this system' });
            try {
                await fetchEngine('opencode', (percent) => say({ state: 'fetching', percent }));
            } catch (e) {
                return say({ ok: false, state: 'failed', message: e.message });
            }
        }
        say({ ok: true });
    } else if (command === 'key' || command === 'check') {
        // check: step 1 runs before the backend wrote its settings, so the key is saved later with `key`
        const key = await readStdin();
        if (!key) return say({ ok: false, error: 'empty' });
        const result = await checkAnthropicKey(key);
        if (result === 'invalid' || result === 'forbidden') return say({ ok: false, error: result });
        if (command === 'check') return say({ ok: true, checked: result === 'ok' });
        saveAnthropicKey(key);
        switchOn('claude', { claudeAuth: 'apikey' });
        say({ ok: true, checked: result === 'ok' });
    } else if (command === 'hermes') {
        // No sign-in of ours: installed with uv and set up with `hermes setup` in a terminal; this only looks
        let installed = true;
        try { hermesBinary(); } catch { installed = false; }
        say({ ok: true, state: !installed ? 'missing' : hermesConfigured(hermesHome()) ? 'ready' : 'setup' });
    } else if (command === 'on' && ['claude', 'codex', 'copilot', 'opencode', 'hermes'].includes(process.argv[3])) {
        const engine = process.argv[3];
        switchOn(engine, engine === 'claude' && machineSettings().claudeAuth === 'apikey' ? { claudeAuth: 'subscription' } : {});
        say({ ok: true });
    } else {
        console.error('Usage: node local/tools/ai-setup.mjs status | claude | device codex|copilot | fetch opencode | check | key | hermes | on claude|codex|copilot|opencode|hermes');
        process.exitCode = 2;
    }
});
