// Tests for make_image: the request to the image model, the picture in the chat's uploads and at the answer, the cap per
// answer. The provider is played, nothing goes out:  node local/src/make-image.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-make-image-'));
process.env.ROUTINES_FILE ??= 'off';
process.env.MACHINE_NAME = 'workstation';
delete process.env.GEMINI_API_KEY;
delete process.env.OPENAI_API_KEY;
const { BotManager } = await import('./agent.ts');
const { botTools } = await import('./bot-tools.ts');
const { saveApiKeys } = await import('./settings.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ' ' + JSON.stringify(info)}`); if (!ok) failures++; };

const PNG = Buffer.from('89504e470d0a1a0a', 'hex').toString('base64');
const asked: { url: string; body: any }[] = [];
globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}'));
    asked.push({ url: String(url), body });
    return new Response(JSON.stringify(String(url).includes('openai') ? { data: [{ b64_json: PNG }] }
        : { candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: PNG } }] } }] }));
}) as typeof fetch;

const sent: any[] = [];
const m = new BotManager((f: unknown) => { sent.push(f); }) as unknown as { toolHost: unknown };
const attached: any[] = [];
const s = { bot: { id: 'ada', name: 'Ada', folder: os.tmpdir() }, currentTurn: { chatId: 'ada~c1' } as object | null, addAttachment: (a: unknown) => attached.push(a) };
const make = botTools(s as never, m.toolHost as never).find((x) => x.name === 'make_image')!;
const call = async (args: object) => {
    const r = await make.handler(args as never, undefined);
    return { text: (r.content[0] as { text: string }).text, error: r.isError === true };
};

const none = await call({ prompt: 'A red fox' });
check('without a key: an error that says where to add one, nothing asked', none.error && none.text.includes('Setup') && !asked.length, none);

saveApiKeys({ gemini: 'g-key' });
s.currentTurn = { chatId: 'ada~c1' };
const fox = await call({ prompt: 'Ein roter Fuchs, Öl auf Leinwand', shape: 'landscape' });
check('Gemini gets the prompt as it is and the shape', !fox.error && asked[0].url.includes('googleapis') && asked[0].body.contents[0].parts[0].text === 'Ein roter Fuchs, Öl auf Leinwand'
    && asked[0].body.generationConfig.imageConfig.aspectRatio === '3:2', asked[0]);
const a = attached[0];
check('the picture is an attachment named after the prompt', a?.type === 'image/png' && /^ein-roter-fuchs[a-z0-9-]*\.png$/.test(a.name) && fs.readFileSync(a.path).equals(Buffer.from(PNG, 'base64')), a);
check('… in the chat of the answer, shown at once', a.path.includes('/uploads/ada_c1/') && sent.some((f) => f.type === 'attachment' && f.chatId === 'ada~c1' && f.attachment === a));
await call({ prompt: 'Ein roter Fuchs, Öl auf Leinwand' });
check('the same prompt again: a file of its own', attached[1].path !== a.path && asked[1].body.generationConfig.imageConfig.aspectRatio === '1:1');

await call({ prompt: 'three' });
await call({ prompt: 'four' });
const more = await call({ prompt: 'five' });
check('at most four per answer', more.error && asked.length === 4, more);
s.currentTurn = { chatId: 'ada' };
check('the next answer starts anew', !(await call({ prompt: 'five' })).error);

saveApiKeys({ gemini: '', openai: 'o-key' });
s.currentTurn = { chatId: 'ada' };
await call({ prompt: '日本', shape: 'portrait' });
check('OpenAI: its size for the shape; a prompt without Latin letters still gets a name', asked.at(-1)!.body.size === '1024x1536' && attached.at(-1).name === 'image.jpg', attached.at(-1));
s.currentTurn = null;
check('without a running answer: refused', (await call({ prompt: 'late' })).error);

fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
console.log(failures ? `${failures} FAILED` : 'all ok');
process.exit(failures ? 1 : 0);
