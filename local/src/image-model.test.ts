// The picture OpenAI makes, with a stand-in for its API:  node local/src/image-model.test.ts
// The setting's value 'gpt-image-1' (stored settings, older apps) means "OpenAI"; the request names the model that is
// in service. Without a choice Gemini makes the picture.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-image-model-'));
process.env.DATA_DIR = tmp;
const { saveApiKeys, saveSettings } = await import('./settings.ts');
const { createImage } = await import('./suggestions.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const asked: { url: string; body: Record<string, unknown> }[] = [];
let answer: { status: number; json: unknown } = { status: 200, json: { data: [{ b64_json: 'QUJD' }] } };
globalThis.fetch = (async (url: string, init: { body: string }) => {
    asked.push({ url: String(url), body: JSON.parse(init.body) as Record<string, unknown> });
    return new Response(JSON.stringify(answer.json), { status: answer.status });
}) as unknown as typeof fetch;

try {
    saveApiKeys({ openai: 'test', gemini: 'test' });
    saveSettings({ avatarModel: 'gpt-image-1' });
    const image = await createImage('A lighthouse', 'landscape');
    const { url, body } = asked[0];
    check('the stored choice "gpt-image-1" asks OpenAI for the model in service', url === 'https://api.openai.com/v1/images/generations' && body.model === 'gpt-image-2.6-flare', asked[0]);
    check('… in the size of the shape, as JPEG', body.size === '1536x1024' && body.output_format === 'jpeg' && body.quality === 'medium' && body.n === 1, body);
    check('… and the picture comes back', image === 'data:image/jpeg;base64,QUJD', image);

    answer = { status: 400, json: { error: { message: 'no such model' } } };
    const error = await createImage('A lighthouse', 'square').then(() => '', (e: Error) => e.message);
    check('an error names the model really asked', error === 'Image model gpt-image-2.6-flare: no such model', error);

    answer = { status: 200, json: { candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: 'QUJD' } }] } }] } };
    saveSettings({ avatarModel: 'gemini-3.1-flash-image' });
    await createImage('A lighthouse', 'square');
    check('Gemini chosen (the default): Gemini is asked', asked.at(-1)!.url.includes('/gemini-3.1-flash-image:generateContent'), asked.at(-1)!.url);
} finally {
    fs.rmSync(tmp, { recursive: true, force: true });
}

if (failures) { console.log(`${failures} failed`); process.exit(1); }
console.log('all passed');
