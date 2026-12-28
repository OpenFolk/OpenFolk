// The user's own jobs that run on this machine, one per chat, kept so a restart in the middle of one does not end it
// without a word (wish of the user, 2026-12-28): the next start lets the chat go on, once. Jobs of other bots have a
// record of their own (jobs.ts), routines and missions start again by their own rules.

import { readJson, writeJson } from './store.ts';

export interface OpenTurn {
    chatId: string;
    botId: string;
    /** History entry of the user's message; its text is read from there, not kept twice. */
    entryId?: string;
    at: string;
    /** Already going on after a restart: cut off again it is only reported, or a turn that crashes the backend would loop. */
    again?: boolean;
}

const FILE = 'open-turns.json';
/** Older ones are only reported: after days the job may no longer be wanted. */
const GO_ON_MS = 24 * 60 * 60_000;

export const openTurns = (): OpenTurn[] => readJson<OpenTurn[]>(FILE, []);

export function turnStarted(turn: OpenTurn): void {
    writeJson(FILE, [...openTurns().filter((x) => x.chatId !== turn.chatId), turn]);
}

export function turnEnded(chatId: string): void {
    const all = openTurns();
    if (all.some((x) => x.chatId === chatId)) writeJson(FILE, all.filter((x) => x.chatId !== chatId));
}

export const mayGoOn = (turn: OpenTurn, now = Date.now()): boolean => !turn.again && now - Date.parse(turn.at) < GO_ON_MS;
