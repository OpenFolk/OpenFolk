// Shuts this machine down as soon as no bot is working:  node local/src/request-shutdown.ts [--in=120] [--only-on=<host>]
// The backend waits (shutdown-idle.ts) and then plans the shutdown `--in` seconds ahead; --cancel takes the request back.
// --only-on: do nothing on any other machine, for a routine whose bot may run on another one.
import os from 'node:os';
import { dropShutdownRequest, GIVE_UP_MS, requestShutdown } from './shutdown-idle.ts';

const args = process.argv.slice(2);
const value = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const unknown = args.find((a) => a !== '--cancel' && !/^--in=\d+$/.test(a) && !/^--only-on=./.test(a));
const onlyOn = value('only-on');
const seconds = Number(value('in') ?? 120);

if (unknown || seconds > 3600) {
    console.error(unknown ? `Unknown option: ${unknown}` : '--in: at most 3600 seconds');
    process.exitCode = 1;
} else if (onlyOn && onlyOn.toLowerCase() !== os.hostname().toLowerCase()) {
    console.log(`Nothing done: only for ${onlyOn}, this is ${os.hostname()}.`);
} else if (args.includes('--cancel')) {
    console.log(dropShutdownRequest() ? 'Request taken back, the machine stays on.' : 'Nothing was requested.');
} else {
    requestShutdown(seconds);
    console.log(`Shutdown requested: ${seconds} s after the last bot is done, for at most ${GIVE_UP_MS / 3_600_000} h; progress in local/data/local.log.`);
}
