// "Import memory" in the knowledge block of the bot's page: a prompt to copy into another assistant, its answer pasted
// back and sent to the bot's machine, which answers what it kept and what it left out (and why).
import { bot } from './harness.mjs';

const T = '2026-12-11T08:00:00.000Z';

export default async function ({ start, check }) {
    const own = { location: { scope: 'bot', key: 'anna' }, title: 'Own knowledge', facts: [] };
    const info = () => ({ skills: [], claudeMd: '', knowledge: [own, { location: { scope: 'all', key: '' }, title: 'All bots', facts: [] }], routines: [], messages: 0 });
    const h = await start({
        bots: [bot('anna', 'Anna')],
        onSend: async (f, push) => {
            if (f.type === 'bot_info') await push({ type: 'bot_info', machine: 'desk', botId: f.botId, info: info() });
            if (f.type === 'knowledge_import') {
                if (f.text.includes('nothing')) {
                    await push({ type: 'knowledge_imported', machine: 'desk', botId: f.botId, saved: [], skipped: [] });
                    return;
                }
                own.facts = [{ name: 'tea', description: 'Drinks green tea', type: 'user', text: 'Green tea.', updatedAt: T, links: [], backlinks: [] }];
                await push({ type: 'knowledge_imported', machine: 'desk', botId: f.botId, saved: ['tea'], skipped: [{ name: 'github', reason: 'secret' }, { name: 'style', reason: 'exists' }] });
                await push({ type: 'bot_info', machine: 'desk', botId: f.botId, info: info() });
            }
        },
    });
    const p = h.page;
    await p.evaluate(() => { openChat('anna'); openInfo('anna'); });
    await h.wait(300);
    check('"Import memory" in the knowledge block', await p.isVisible('#info #knowledge-import-open') && (await p.textContent('#knowledge-import-open')) === 'Import memory');

    await p.click('#knowledge-import-open');
    const prompt = await p.inputValue('#knowledge-import-prompt');
    check('the page shows the prompt for the other assistant, read-only', await p.isVisible('#knowledge-import') && prompt.includes('workstyle (') && prompt.includes('JSON')
        && await p.$eval('#knowledge-import-prompt', (x) => /** @type {HTMLTextAreaElement} */ (x).readOnly), prompt.slice(0, 80));
    check('a button copies it', await p.isVisible('#knowledge-import-copy'));

    // nothing pasted: nothing sent
    await p.click('#knowledge-import-form button[type=submit]');
    await h.wait(200);
    check('an empty field sends nothing', !h.sent.some((f) => f.type === 'knowledge_import'));

    await p.fill('#knowledge-import-text', 'nothing I remember');
    await p.click('#knowledge-import-form button[type=submit]');
    await h.wait(300);
    check('an answer without facts says so', (await p.textContent('#knowledge-import-result')).includes('No facts found'), await p.textContent('#knowledge-import-result'));

    const answer = '```json\n[{"name":"tea","type":"user","description":"Drinks green tea","text":"Green tea."}]\n```';
    await p.fill('#knowledge-import-text', answer);
    await p.click('#knowledge-import-form button[type=submit]');
    await h.wait(300);
    const sent = h.sent.findLast((f) => f.type === 'knowledge_import');
    check('the pasted answer goes to the bot\'s machine as it is', sent?.botId === 'anna' && sent.text === answer, sent);
    const result = await p.textContent('#knowledge-import-result');
    check('the result: imported, and what stayed out with why', result.includes('1 fact imported.') && result.includes('looks like a key or password: github') && result.includes('Already here, left as it is: style'), result);
    check('the field empties, the page stays open', (await p.inputValue('#knowledge-import-text')) === '' && await p.isVisible('#knowledge-import'));
    check('the button is ready again', await p.isEnabled('#knowledge-import-form button[type=submit]'));
    check('the list behind shows the new fact', (await p.textContent('#knowledge-list')).includes('tea'));

    await p.click('#knowledge-import [data-close]');
    await h.wait(200);
    check('"Close" leaves the page', await p.isHidden('#knowledge-import'));
}
