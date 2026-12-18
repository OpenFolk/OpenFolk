// `openfolk-login` (local/openfolk-login.sh in the server image): Claude's sign-in with the subscription, typed by the
// user in a terminal of the container (Coolify's terminal, `docker compose exec`). This is Anthropic's own flow in the
// user's own terminal: the CLI prints the link, the user signs in and pastes the code back into the CLI. OpenFolk only
// starts it with the environment of the backend's sessions and says what to do in the app's language; it never sees
// the code (engine-login.ts says why). The backend notices the new login by itself (the check every 30 s).

import { spawn } from 'node:child_process';
import './settings.ts';
import { claudeEnv } from './engine-home.ts';
import { claudeBinary } from './handover.ts';
import { t } from './i18n.ts';

console.log(`\n${t('engine.terminalLoginTitle')}\n\n${t('engine.terminalLoginSteps')}\n`);
// The owner's login, as in the first steps: the subscription, not a key from the environment
const child = spawn(claudeBinary(), ['auth', 'login', '--claudeai'], { stdio: 'inherit', env: claudeEnv('subscription') });
child.on('error', (e) => {
    console.log(`\n${e.message}\n${t('engine.terminalLoginFailed')}\n`);
    process.exit(1);
});
child.on('close', (code) => {
    console.log(`\n${t(code === 0 ? 'engine.terminalLoginDone' : 'engine.terminalLoginFailed')}\n`);
    process.exit(code ?? 1);
});
