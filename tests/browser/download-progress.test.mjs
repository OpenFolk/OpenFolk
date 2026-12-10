// A large file comes from the machine in pieces (file_get with `parts`, then "file_part" frames and "file" with the
// last one): while it does, a panel at the top shows its name and how far it is; the joined file is what arrives.
import { bot } from './harness.mjs';

export default async function ({ start, check }) {
    const asked = [];
    const h = await start({
        bots: [bot('anna', 'Anna', { machine: 'desk' })],
        onSend: async (f) => { if (f.type === 'file_get') asked.push(f); },
    });
    const p = h.page;
    await p.setViewportSize({ width: 390, height: 844 });
    await h.wait(200);
    await p.evaluate(async () => { const { send } = await import('./js/e2e.js'); send({ type: 'file_get', path: 'C:/b/video.mp4' }, 'desk'); });
    await h.wait(200);
    check('the app asks for a file in pieces', asked.length === 1 && asked[0].parts === true, asked);

    // 3 MB of file = 4 MiB of Base64 text in four pieces; the panel follows them
    const whole = Buffer.alloc(3 * 1024 * 1024, 7).toString('base64');
    const piece = 1024 * 1024;
    const slices = [];
    for (let i = 0; i < whole.length; i += piece) slices.push(whole.slice(i, i + piece));
    check('no panel before a piece came', await p.locator('#download-progress').count() === 0);
    await h.push({ type: 'file_part', machine: 'desk', path: 'C:/b/video.mp4', name: 'video.mp4', size: whole.length, data: slices[0] });
    await h.wait(150);
    check('the first piece: the panel with name and share', await p.isVisible('#download-progress')
        && (await p.textContent('#download-progress .download-name')) === 'video.mp4'
        && (await p.textContent('#download-progress .download-share')) === '25 % · 0.8 of 3.0 MB', await p.textContent('#download-progress'));
    const top = await p.locator('#download-progress').boundingBox();
    check('at the top of the screen, whole in sight', top && top.y >= 0 && top.y < 60 && top.x >= 0 && top.x + top.width <= 390, top);
    await h.push({ type: 'file_part', machine: 'desk', path: 'C:/b/video.mp4', name: 'video.mp4', size: whole.length, data: slices[1] });
    await h.push({ type: 'file_part', machine: 'desk', path: 'C:/b/video.mp4', name: 'video.mp4', size: whole.length, data: slices[2] });
    await h.wait(150);
    check('more pieces: the bar grows', (await p.textContent('#download-progress .download-share')).startsWith('75 %')
        && (await p.getAttribute('#download-progress .download-fill', 'style')).includes('75%'));

    // the last piece with "file": joined, handed on (the file is saved), the panel goes
    const joined = await p.evaluate(async ([last, size]) => {
        const { fileDone } = await import('./js/download-progress.js');
        return fileDone({ type: 'file', path: 'C:/b/video.mp4', name: 'video.mp4', mime: 'video/mp4', data: last, parts: true }).data.length === size;
    }, [slices[3], whole.length]);
    await h.wait(100);
    check('the last piece: the whole file, the panel gone', joined && await p.locator('#download-progress').count() === 0);
    check('a file in one frame passes as it is', await p.evaluate(async () => {
        const { fileDone } = await import('./js/download-progress.js');
        return fileDone({ type: 'file', path: 'x', name: 'x', mime: 'text/plain', data: 'YQ==' }).data === 'YQ==';
    }));
    check('no errors', h.errors.length === 0, h.errors);
    await h.close();
}
