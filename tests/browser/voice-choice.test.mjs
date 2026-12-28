// A bot's own voice: the editor lists the voices of the provider reading right now, "Listen" plays a sample of the one
// chosen, saving sends it per provider, and reading aloud asks for it. Without a voice of the backend only a hint.
import { bot } from './harness.mjs';

/** ElevenLabs' voice "Jade". */
const JADE = 'g7LVvkPWALzPxOQbF6OE';

export default async function ({ start, check }) {
    const h = await start({
        bots: [bot('pdf', 'PDF-Reader', { machine: 'desk' })],
        history: { pdf: [{ id: 'a1', role: 'assistant', botId: 'pdf', text: 'Hello there.', ts: '2026-11-10T05:00:30Z' }] },
        before: () => {
            window.__played = [];
            window.Audio = class {
                constructor() { this.currentTime = 0; this.duration = 5; this.paused = true; this._src = ''; }
                set src(v) { this._src = v; setTimeout(() => this.onloadedmetadata && this.onloadedmetadata(), 0); }
                get src() { return this._src; }
                play() { this.paused = false; window.__played.push(this._src); return Promise.resolve(); }
                pause() { this.paused = true; }
            };
        },
        onSend: async (f, push) => {
            if (f.type === 'folder_check') await push({ type: 'folder_checked', asked: f.folder, ok: true, folder: f.folder });
            if (f.type === 'speech_get') setTimeout(() => push({ type: 'speech', id: f.id, mime: 'audio/mpeg', data: btoa('MP3') }), 50);
        },
    });
    const p = h.page;
    const openEditor = async () => {
        await p.evaluate(() => window.openEditor(window.bot('pdf')));
        await h.wait(200);
    };
    const close = () => p.click('#editor .page-back, #editor [data-close]').catch(() => p.evaluate(() => window.closeDialog(document.getElementById('editor'))));
    const shown = () => p.evaluate(() => ({
        choice: !document.getElementById('editor-voice-choice').hidden,
        hint: !document.getElementById('editor-voice-hint').hidden,
        where: document.getElementById('editor-voice-where').textContent,
        options: [...document.querySelectorAll('#editor-voice-name option')].map((o) => o.value),
    }));

    // no key, no machine that reads aloud: only the hint
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', readAloud: 'auto', apiKeys: { openai: false, gemini: false }, updatedAt: '2026-11-10T10:00:00Z' } });
    await openEditor();
    const none = await shown();
    check('without a voice of the backend: a hint, no list', !none.choice && none.hint, none);
    await close();

    // an OpenAI key alone is no voice for reading aloud, also with the choice "OpenAI" of an older backend
    const settings = (more) => h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', updatedAt: '2026-11-10T11:00:00Z', ...more } });
    await settings({ readAloud: 'openai', apiKeys: { openai: true, gemini: false } });
    await openEditor();
    const openai = await shown();
    check('OpenAI key alone: the hint, no list', !openai.choice && openai.hint, openai);
    check('no field for the voice conversation while it runs in the app', !(await p.isVisible('#editor-voice-talk')));
    await close();

    // the voice conversation over OpenAI: its voices in a field of their own, whoever reads aloud
    await settings({ readAloud: 'elevenlabs', talkMode: 'openai', apiKeys: { openai: true, elevenlabs: true } });
    await openEditor();
    const talk = await p.evaluate(() => [...document.querySelectorAll('#editor-voice-talk option')].map((o) => o.value));
    check('voice conversation: the 10 voices Realtime knows after "as the kind above"', talk.length === 11 && talk[0] === '' && talk.includes('coral') && !talk.includes('nova'), talk);
    await p.selectOption('#editor-voice-talk', 'coral');

    // choosing a voice for reading sets the kind to match; "Listen" plays a sample in it
    await p.selectOption('#editor-voice-name', JADE);
    check('a female voice chosen: the kind follows', await p.evaluate(() => document.getElementById('editor-voice').value === 'female'));
    const before = h.sent.length;
    await p.click('#editor-voice-listen');
    await h.wait(200);
    const sample = h.sent.slice(before).find((f) => f.type === 'speech_get');
    check('Listen: a sample in that voice from the bot\'s machine, played', sample && sample.name === JADE && sample.id.startsWith('preview:') && sample.machine === 'desk'
        && await p.evaluate(() => window.__played.some((s) => s.startsWith('blob:'))), sample);
    if (process.env.SHOTS) { await p.locator('#editor-voice-talk').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${process.env.SHOTS}/voice.png` }); }

    await p.evaluate(() => document.getElementById('editor-form').requestSubmit());
    await h.wait(300);
    const saved = h.sent.findLast((f) => f.type === 'bot_save');
    check('saved per provider, both', saved?.bot.voices?.openai === 'coral' && saved.bot.voices.elevenlabs === JADE && saved.bot.voice === 'female', saved && saved.bot);

    // the bot list comes back with the voices; reading aloud asks for the reader's
    await h.push({ type: 'bots', machine: 'desk', bots: [bot('pdf', 'PDF-Reader', { machine: 'desk', voice: 'female', voices: { openai: 'coral', elevenlabs: JADE } })], groups: [], states: {}, activity: {}, activeChats: {}, approvals: [] });
    await openEditor();
    check('the voice conversation\'s voice is shown again', (await p.inputValue('#editor-voice-talk')) === 'coral');
    await close();
    await h.openChat('PDF');
    await p.click('.bubble.bot .speak');
    await h.wait(100);
    const read = h.sent.findLast((f) => f.type === 'speech_get');
    check('reading aloud asks for the bot\'s own voice', read && read.name === JADE && !read.id.startsWith('preview:'), read);
    await p.click('#speech-bar-stop');

    // Gemini chosen as the voice: the list changes to Gemini's, the other choice is not shown there
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', readAloud: 'gemini', apiKeys: { openai: true, gemini: true }, updatedAt: '2026-11-10T12:00:00Z' } });
    await openEditor();
    const gemini = await shown();
    const value = await p.evaluate(() => document.getElementById('editor-voice-name').value);
    check('Gemini reads: its 30 voices, nothing chosen there yet', gemini.where === 'Voice with Gemini' && gemini.options.length === 31 && gemini.options.includes('Puck') && value === '', { gemini, value });
    await close();

    // ElevenLabs: its voices by name, not by id; Inworld in German: only its German voices
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'en', readAloud: 'elevenlabs', apiKeys: { elevenlabs: true }, updatedAt: '2026-11-10T13:00:00Z' } });
    await openEditor();
    const eleven = await shown();
    const jade = await p.evaluate(() => document.querySelector('#editor-voice-name option[value="g7LVvkPWALzPxOQbF6OE"]')?.textContent);
    check('ElevenLabs reads: its 19 voices, shown by name', eleven.where === 'Voice with ElevenLabs' && eleven.options.length === 20 && jade === 'Jade · female', { eleven, jade });
    await close();
    await h.push({ type: 'settings', machine: 'desk', settings: { language: 'de', readAloud: 'inworld', apiKeys: { inworld: true }, updatedAt: '2026-11-10T14:00:00Z' } });
    await openEditor();
    const inworld = await shown();
    check('Inworld reads in German: its 20 German voices', inworld.options.length === 21 && inworld.options.includes('Johanna') && !inworld.options.includes('Ashley'), inworld);
}
