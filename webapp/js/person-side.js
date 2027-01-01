/* OpenFolk web app: the person of a person chat as a panel of the column next to the chat (wish of the user, 2026-12-17),
   laid out like a bot's page: a short profile (picture, name, role), an overview, the chat's actions (mute, favorite,
   section, read, flag) and, last and apart, block and delete. For an admin the account's settings from Setup ›
   Accounts follow (name, picture, admin, whom it reaches, machines), with the way to the whole setup. */
import { t } from './i18n.js';
import { el, node, state } from './core.js';
import { clockTime, fillAvatar, isPerson, person } from './e2e.js';
import { categoryOf, isBlocked, isFavorite, isMuted } from './connection.js';
import { chatMenuAction, chatMenuButtons } from './menus.js';
import { relayLabel } from './contacts.js';
import { closeSideExcept } from './side.js';
import { layoutPanes } from './panes.js';
import { listedAccounts } from './accounts.js';
import { accountPart, openSetup } from './setups.js';

/** The person chat the panel shows, or null. @type {string | null} */
let shownChat = null;
/** What was last drawn, so a frame that changes nothing does not replace a field being typed into. */
let drawn = '';

export function personSideOpenFor(chatId) {
    return !el.personSide.hidden && shownChat === chatId;
}

/** @param {string} chatId */
export function openPersonSide(chatId) {
    if (!isPerson(chatId)) return;
    closeSideExcept('person');
    shownChat = chatId;
    el.personSide.hidden = false;
    drawn = '';
    renderPersonSide();
    layoutPanes();
}

export function closePersonSide() {
    el.personSide.hidden = true;
    shownChat = null;
    drawn = '';
    layoutPanes();
}

/** The person's role as Setup names it: admin, customer (reaches only the admins), chosen contacts, or the team. */
function roleOf(p) {
    if (p.remote) return p.gone ? t('contacts.composer.unknown') : t('contacts.role', { host: relayLabel(p.id) });
    if (p.gone) return t('people.unreachableShort');
    if (p.admin) return t('person.roleAdmin');
    if (p.reach === 'admins') return t('person.roleCustomer');
    if (p.reach === 'listed') return t('person.roleListed');
    return t('person.roleTeam');
}

/** The account of the relay's list an admin may change here; none for oneself, a non-admin or a relay without the list. */
function editableAccount(id) {
    const me = state.account;
    if (!me || !me.admin || id === me.id) return null;
    return listedAccounts().find((a) => a.id === id) || null;
}

/** Draws the panel anew when what it shows changed (people, accounts, the chat's marks); the open one only. */
export function renderPersonSide() {
    const chatId = shownChat;
    if (!chatId || el.personSide.hidden) return;
    const p = person(chatId);
    const account = editableAccount(p.id);
    const history = state.history[chatId] || [];
    const key = JSON.stringify([chatId, p, account, isMuted(chatId), isBlocked(chatId), categoryOf(chatId), isFavorite(chatId), history.length, state.lastTs[chatId]]);
    if (key === drawn) return;
    drawn = key;

    fillAvatar(el.personAvatar, p, chatId, true);
    el.personName.textContent = p.name;
    el.personRole.textContent = roleOf(p);

    el.personFacts.replaceChildren();
    const fact = (k, v) => { if (v) el.personFacts.append(node('dt', '', k), node('dd', '', v)); };
    fact(t('person.role'), roleOf(p));
    if (isBlocked(chatId)) fact(t('person.status'), t('people.blocked'));
    else if (isMuted(chatId)) fact(t('person.status'), t('person.muted'));
    if (p.contact) {
        fact(t('contacts.address'), p.id);
        fact(t('contacts.safetyNumber'), p.contact.safetyNumber);
        fact(t('contacts.verified'), t(p.contact.verified ? 'contacts.verifiedYes' : 'contacts.verifiedNo', { name: p.name }));
        if (p.contact.keyChanged) fact(t('contacts.key'), t('contacts.keyChangedFact'));
    }
    const first = history.find((e) => e.ts && !e.deletedAt);
    fact(t('person.since'), first ? clockTime(first.ts) : t('people.noMessages'));
    if (state.lastTs[chatId]) fact(t('person.last'), clockTime(state.lastTs[chatId]));
    if (account?.machines?.length) fact(t('person.machines'), account.machines.map((m) => m.toUpperCase()).join(', '));

    // the chat's entries of its menu, deleting and blocking apart at the end as on a bot's page
    const buttons = chatMenuButtons(chatId);
    const danger = buttons.filter((k) => k.classList.contains('danger') || k.dataset.action === 'person_block');
    el.personActions.replaceChildren(...buttons.filter((k) => !danger.includes(k)));
    el.personDanger.replaceChildren(...danger);

    // the account as in Setup › Accounts; the whole setup (bots on the person's own computer) behind one button
    el.personAccountBlock.hidden = !account;
    if (account) {
        const part = accountPart({ ...account });
        // the block names itself: no second heading "Account" inside
        part.querySelector(':scope > h4:first-child')?.remove();
        const more = node('button', 'btn small', t('person.openSetup'));
        more.type = 'button';
        more.addEventListener('click', () => openSetup({ ...account }, listedAccounts(), state.account.id));
        el.personAccount.replaceChildren(part, more);
    } else el.personAccount.replaceChildren();
}

/** Taps on the entries: as in the chat's menu, the panel shows the result (the sections to choose from in its place). */
export function setupPersonSide() {
    for (const box of [el.personActions, el.personDanger]) {
        box.addEventListener('click', async (ev) => {
            const k = /** @type {HTMLElement | null} */ (ev.target instanceof Element ? ev.target.closest('[data-action]') : null);
            const chatId = shownChat;
            if (!k || !chatId) return;
            const action = k.dataset.action || '';
            // the chat menu's way hides its menu after a folder was picked: here the entries come back instead
            const done = () => { el.personActions.hidden = false; drawn = ''; renderPersonSide(); };
            const show = (...parts) => {
                el.personActions.replaceChildren(...parts);
                for (const b of el.personActions.querySelectorAll('button')) b.addEventListener('click', () => setTimeout(done), { once: true });
            };
            const went = await chatMenuAction(chatId, action, el.personActions, show);
            // the chat deleted on this side: its panel goes with it
            if (action === 'person_delete' && went) closePersonSide();
            else if (action !== 'category') done();
        });
    }
}
