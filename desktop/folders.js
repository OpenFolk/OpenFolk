// The window "Allowed folders …": the folders bots may work in. Every change saves by itself, without a button (wish of
// the user, 2026-12-06): ALLOWED_ROOTS goes into the profile's .env and the main process restarts the backend, but only
// once no bot is working. Changes in quick succession save once. Texts come from the main process.
'use strict';
const status = document.getElementById('status');
let folders = null;
let texts = {};

window.openfolkDesktop.foldersInfo().then((info) => {
    texts = info.texts;
    document.documentElement.lang = info.language;
    for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = texts[el.dataset.i18n] ?? el.textContent;
    document.title = texts.foldersTitle;
    folders = window.mountFolders(document.getElementById('folders'), { ...info, onChange: saveSoon });
});

/** Waits a moment after a change, so that adding one folder and removing another restart the backend once. */
const SAVE_DELAY_MS = 600;
let timer = null;
let saving = Promise.resolve();

function saveSoon() {
    status.textContent = '';
    clearTimeout(timer);
    timer = setTimeout(() => { saving = saving.then(save); }, SAVE_DELAY_MS);
}

async function save() {
    const r = await window.openfolkDesktop.saveFolders(folders.get());
    if (r.error) folders.error(r.error);
    else status.textContent = r.state === 'waiting' ? texts.foldersWaiting : texts.foldersSaved;
}

document.getElementById('close').addEventListener('click', () => window.close());
