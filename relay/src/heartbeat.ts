// Whether a connection without a pong is dead or just slow: ping and pong queue behind the data already waiting, so a
// machine on a slow line was dropped in the middle of a transfer and started it again with every connection.

/** What was waiting at the last heartbeat, and for how many of them in a row nothing went out. */
export interface Backlog { bytes: number; stuck: number; reading: boolean }

/** `bufferedAmount` counts a frame until all of it is written, so a large one shows no progress for a while. */
const LARGE = 1024 * 1024;
const LARGE_ROUNDS = 4;

/** `reading`: the other side still takes data. Nothing waiting says nothing, then only the pong counts. */
export function nextBacklog(last: Backlog | undefined, bytes: number): Backlog {
    if (!bytes) return { bytes, stuck: 0, reading: false };
    if (last && bytes < last.bytes) return { bytes, stuck: 0, reading: true };
    const stuck = (last?.stuck ?? 0) + 1;
    return { bytes, stuck, reading: bytes > LARGE && stuck <= LARGE_ROUNDS };
}
