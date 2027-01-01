// The mailbox settings from the environment, for the relay on its own (server.ts) and the one inside a backend.

/** The mailbox of openfolk.app, free for every OpenFolk (docs/internals/federation.md). */
const DEFAULT_HOST = 'chat.openfolk.app';
/** The subscription's relays: <random>.relay.openfolk.app. */
const DEFAULT_BOOKED = 'relay.openfolk.app';

export function mailboxOptions(env: NodeJS.ProcessEnv): { on: boolean; booked: string; host: string } {
    const read = (name: string) => (env[name] ?? '').trim().toLowerCase();
    return { on: read('MAILBOX') === 'on', booked: read('MAILBOX_BOOKED') || DEFAULT_BOOKED, host: read('MAILBOX_HOST') || DEFAULT_HOST };
}
