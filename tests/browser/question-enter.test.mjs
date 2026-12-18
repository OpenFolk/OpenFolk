// A bot's question with own answers: Enter in a field goes on like "next", to the next question's field, and after the
// last one it answers (wish of the user, 2026-12-17).
export default async function ({ start, check }) {
    const h = await start();
    const p = h.page;
    await h.openChat('PDF');
    const chatId = await p.evaluate(() => window.activePane().chatId);
    const option = (label) => ({ label, description: '' });
    await h.push({ type: 'approval', machine: 'desk', approval: {
        id: 'q2', chatId, botId: chatId, kind: 'question', tool: 'AskUserQuestion', summary: '', detail: '', ts: new Date().toISOString(),
        questions: [
            { question: 'Which colour?', header: 'Colour', multiSelect: false, options: [option('Red'), option('Blue')] },
            { question: 'Which size?', header: 'Size', multiSelect: false, options: [option('S'), option('L')] },
        ],
    } });
    await h.wait(300);
    const fields = '.approval[data-approval=q2] input.free';
    await p.click(`${fields} >> nth=0`);
    await p.keyboard.type('dark green');
    await p.keyboard.press('Enter');
    await h.wait(100);
    check('Enter in the first field: nothing sent yet, the next question\'s field has the focus',
        !h.sent.some((f) => f.type === 'approval_reply')
        && await p.evaluate(() => document.activeElement?.dataset?.question === 'Which size?'));
    await p.keyboard.type('medium');
    await p.keyboard.press('Enter');
    await h.wait(200);
    const reply = h.sent.findLast((f) => f.type === 'approval_reply');
    check('Enter in the last field answers with both own answers', reply && reply.id === 'q2' && reply.allow === true
        && reply.answers['Which colour?'] === 'dark green' && reply.answers['Which size?'] === 'medium', reply);
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
