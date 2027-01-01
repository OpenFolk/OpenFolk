/* OpenFolk web app: people on other relays (chats across relays). The backend keeps the contacts and the rules
   (local/src/remote-chat.ts); this module holds what it sent, tells which chats they make, and sends the user's
   answers. A contact's chat is a person chat with the address as id ('p:<handle>@<domain>'). */
import { t } from './i18n.js';
import { node, state } from './core.js';
import { isRemotePerson, send } from './e2e.js';

/**
 * RemoteContactView in shared/protocol.ts.
 * @typedef {{ address: string, name: string, avatar?: string, state: string, verified: boolean, keyChanged: boolean, requestSent: boolean, safetyNumber: string }} RemoteContact
 */

/** Longest text of a contact request (shared/protocol.ts REQUEST_TEXT_MAX); the backend refuses a longer one. */
const REQUEST_TEXT_MAX = 1000;

/**
 * The frame `contacts`: the list and this account's own address.
 * @param {{ list?: RemoteContact[], me?: { address: string | null, link: string, fingerprint: string, policy: string } }} f
 */
export function contactsArrived(f) {
    state.contacts = Array.isArray(f.list) ? f.list : [];
    state.myAddress = f.me && f.me.address ? f.me : null;
}

/** The contact behind a chat, or null. @param {string} chatId */
export const contactOf = (chatId) => state.contacts.find((c) => 'p:' + c.address === chatId) || null;

/** Whether a chat is a request still to answer or one declined: those are no chats of the list. @param {string} chatId */
const notAChat = (chatId) => ['request', 'declined'].includes(contactOf(chatId)?.state || '');

/**
 * The person chats across relays: the contacts, and those removed whose chat is still there (the backend keeps a
 * record of them, as of a person this account no longer reaches). @param {string[]} kept ids of the kept records
 */
export function remoteChatIds(kept) {
    const all = [...kept.filter((id) => id.includes('@')).map((id) => 'p:' + id), ...state.contacts.map((c) => 'p:' + c.address)];
    return [...new Set(all)].filter((id) => !notAChat(id));
}

/** Whether a contact stands in the list without a message: just added, or accepted; not once its chat was deleted. @param {string} chatId */
export function contactListed(chatId) {
    const c = contactOf(chatId);
    return !!c && (c.state === 'accepted' || c.state === 'asked') && !state.personChats.some((x) => x.id === c.address && x.cleared);
}

/** Requests waiting for this account's answer. */
export const contactRequests = () => state.contacts.filter((c) => c.state === 'request');

/** Contacts one can write to, for "+" → "Person". */
export const contactsToWrite = () => state.contacts.filter((c) => c.state === 'accepted' || c.state === 'asked');

/** The relay (or domain) behind an address, as the badge of a remote chat. @param {string} address */
export const hostOf = (address) => String(address).split('@')[1] || '';

/** The mailbox's domain, whose names go without it: @lisa. '' with a relay that knows none. */
const mailboxHost = () => state.federation?.mailbox?.host || '';

/** @param {string} address */
export const atMailbox = (address) => !!mailboxHost() && hostOf(address) === mailboxHost();

/** An address as people read it: @lisa for a name at the mailbox, any other one in full. @param {string} address */
export const shortAddress = (address) => (atMailbox(address) ? '@' + String(address).split('@')[0] : address);

/** What stands beside a contact's name: its short address, or the relay it lives on. @param {string} address */
export const relayLabel = (address) => (atMailbox(address) ? shortAddress(address) : hostOf(address));

/** What was typed, with the mailbox's domain where only a name was: lisa, @lisa. @param {string} text */
function fullAddress(text) {
    const name = /^@?([a-z0-9][a-z0-9._-]{0,31})$/i.exec(text);
    return name && mailboxHost() ? `${name[1].toLowerCase()}@${mailboxHost()}` : text;
}

/**
 * Why the composer of a remote chat is closed, as an i18n key, or '' if it is open: the same rules the backend
 * enforces (RemoteChat.mayWrite), so the user sees the reason before typing. @param {string} chatId
 */
export function composerState(chatId) {
    if (!isRemotePerson(chatId)) return '';
    const c = contactOf(chatId);
    if (!c || c.state === 'declined') return 'contacts.composer.unknown';
    if (c.state === 'blocked') return 'people.blockedPlaceholder';
    if (c.keyChanged) return 'contacts.composer.keyChanged';
    if (c.state === 'request') return 'contacts.composer.answerFirst';
    if (c.state === 'asked' && c.requestSent) return 'contacts.composer.requestSent';
    return '';
}

/** Whether the next message to this chat is the contact request: one short text, no files. @param {string | null} chatId */
export function requestNext(chatId) {
    const c = chatId ? contactOf(chatId) : null;
    return !!c && c.state === 'asked' && !c.requestSent && !c.keyChanged;
}

/**
 * Why this text or these files may not go out as a contact request, or ''. Checked before sending, so nothing typed
 * is lost to the backend's refusal. @param {string} chatId @param {string} text @param {number} files
 */
export function requestProblem(chatId, text, files) {
    if (!requestNext(chatId)) return '';
    const name = contactOf(chatId)?.name || '';
    if (files) return t('contacts.requestNoFiles', { name });
    return text.length > REQUEST_TEXT_MAX ? t('contacts.requestTooLong', { count: REQUEST_TEXT_MAX }) : '';
}

/** Adds someone by address or contact link; the backend asks the other relay and answers with "contact_added". @param {string} text */
export function addContact(text) {
    send({ type: 'contact_add', address: fullAddress(text.trim()) });
}

/** @param {string} address @param {'accept' | 'decline' | 'block' | 'unblock' | 'remove' | 'verify' | 'unverify' | 'trust_key'} action */
export function replyContact(address, action) {
    send({ type: 'contact_reply', address, action });
}

/** The answers to a contact request, for its row in the list and above the composer of its chat. @param {string} address */
export function requestActions(address) {
    const actions = node('div', 'request-actions');
    for (const [action, key, cls] of /** @type {const} */ ([['accept', 'contacts.accept', 'primary small'], ['decline', 'contacts.decline', 'btn small'], ['block', 'people.block', 'btn small danger']])) {
        const b = node('button', cls, t(key));
        b.type = 'button';
        b.dataset.action = action;
        b.addEventListener('click', (ev) => {
            ev.stopPropagation();
            replyContact(address, action);
        });
        actions.append(b);
    }
    return actions;
}

/** Who may write from other relays. @param {string} policy requests | contacts | nobody */
export function setContactPolicy(policy) {
    send({ type: 'contact_policy', policy });
}
