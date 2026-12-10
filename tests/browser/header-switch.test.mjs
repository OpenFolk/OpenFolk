// A chat's composer shows the bot's model and, with more than one machine, its machine; the header neither. A tap
// opens the switch right above the composer, the choice applies at once.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const h = await start({ online: ['desk', 'workstation'], bots: [bot('pdf', 'PDF-Reader', { machine: 'desk', model: 'opus' })] });
    const p = h.page;
    await h.openChat('PDF-Reader');
    const menu = () => p.locator('[data-el=header-menu]').first();

    check('no machine in the header, but next to the model in the composer', !(await p.textContent('.pane:not([hidden]) header.bar')).includes('DESK')
        && (await p.textContent('.pane:not([hidden]) .composer [data-el=chat-machine]')) === 'DESK');
    check('the line below does not name it either', !(await p.textContent('[data-el=chat-sub]')).includes('DESK'), await p.textContent('[data-el=chat-sub]'));

    check('the model sits in the composer, not in the header', await p.isVisible('.pane:not([hidden]) .composer [data-el=chat-model]') && (await p.locator('.pane:not([hidden]) header.bar [data-el=chat-model]').count()) === 0);
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '-closed.png' });
    await p.click('[data-el=chat-model]');
    await h.wait(100);
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '-open.png' });
    check('a tap on the model: its switch above the composer', await menu().isVisible() && (await menu().locator('.model-switch .model-group .chip').count()) >= 2);
    await menu().locator('.chip', { hasText: 'Sonnet' }).click();
    await h.wait(100);
    const model = h.sent.find((f) => f.type === 'model');
    check('picked: the model changes, the switch closes', model && model.model === 'sonnet' && !(await menu().isVisible()), model);
    // The machine refuses it (#103): the composer shows the old model again, the chat says why
    await h.push({ type: 'error', request: 'model', chatId: 'pdf', message: 'Invalid model: sonnet' });
    await h.wait(150);
    const shownModel = await p.textContent('.pane:not([hidden]) .composer [data-el=chat-model]');
    check('a refused model: the old one back in the composer, the reason in the chat', /opus/i.test(shownModel) && !/sonnet/i.test(shownModel)
        && (await p.textContent('.pane:not([hidden]) .messages')).includes('Invalid model: sonnet'), shownModel);

    await p.click('[data-el=chat-model]');
    await h.wait(100);
    await p.click('[data-el=chat-name]');
    await h.wait(100);
    check('a tap elsewhere closes it', !(await menu().isVisible()));
}
