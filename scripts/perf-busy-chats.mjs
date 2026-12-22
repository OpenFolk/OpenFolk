// CPU of the web app while many chats work: plays a backend with BOTS bots, BUSY of them working at once (state with
// activity, tool, tool_result and context per tool call; deltas in the open chat), on a desktop-sized window, and
// prints the renderer's main-thread time per 10 s (CDP Performance metrics) and the hottest functions.
//   node scripts/perf-busy-chats.mjs [busy=9] [seconds=10] [--profile] [--pictures]
// --pictures: every bot has a picture (a PNG data URL of about the size the image model makes) instead of the figure.
// STATIC=1: the chats are working but send nothing (only what animates on its own).
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { start, bot } from '../tests/browser/harness.mjs';

const BUSY = Number(process.argv[2] ?? 9);
const SECONDS = Number(process.argv[3] ?? 10);
const PROFILE = process.argv.includes('--profile');
const BOTS = 45;

const PICTURES = process.argv.includes('--pictures');
const picture = async (i) => {
    const png = new PNG({ width: 384, height: 384 });
    for (let k = 0; k < png.data.length; k++) png.data[k] = k % 4 === 3 ? 255 : (k * (i + 7) + ((k / 1536) | 0) * 13) & 255;
    return 'data:image/png;base64,' + PNG.sync.write(png).toString('base64');
};
const bots = await Promise.all(Array.from({ length: BOTS }, async (_, i) => bot(`b${i}`, `Bot ${i}`, { role: ['Entwicklung', 'Vertrieb', 'Buchhaltung'][i % 3], ...(PICTURES ? { avatar: await picture(i) } : {}) })));
const history = {};
for (const b of bots) history[b.id] = Array.from({ length: 30 }, (_, k) => ({ id: `${b.id}-${k}`, role: k % 2 ? 'bot' : 'user', text: k % 2 ? `**Antwort ${k}**\n\n- Punkt eins\n- Punkt zwei\n\n\`\`\`js\nconst x = ${k};\n\`\`\`` : `Frage ${k}`, ts: new Date(Date.now() - (30 - k) * 60_000).toISOString(), botId: b.id, from: k % 2 ? b.id : 'me' }));

const browser = await chromium.launch();
const h = await start(browser, { bots, history, context: { viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1.25 } });
// BASE=<folder with a webapp/>: the same run against another copy of the web app (e.g. the state before a change)
if (process.env.BASE) {
    const fs = await import('node:fs');
    const path = await import('node:path');
    await h.ctx.route(/^https?:\/\/test\.local\/(js|i18n)\//, (r) => {
        const file = path.join(process.env.BASE, 'webapp', new URL(r.request().url()).pathname);
        return fs.existsSync(file) ? r.fulfill({ body: fs.readFileSync(file), contentType: 'text/javascript' }) : r.fallback();
    });
    await h.page.reload();
}
// CSS=<rules>: extra style for an experiment (e.g. no animations)
if (process.env.CSS) await h.page.addStyleTag({ content: process.env.CSS });
await h.wait(1500);
await h.openChat('Bot 0');
await h.wait(1000);
// CSS_LATE=<rules>: like CSS, but only after the chat is open (e.g. to hide the list)
if (process.env.CSS_LATE) await h.page.addStyleTag({ content: process.env.CSS_LATE });
// TAB=team|tasks|machines: that page of the tab bar open instead of the chat (which view the window shows matters)
if (process.env.TAB) { await h.page.evaluate((tab) => /** @type {HTMLElement} */ (document.querySelector(`[data-tab="${tab}"]`))?.click(), process.env.TAB); await h.wait(1000); }

const busy = bots.slice(0, BUSY);
for (const b of busy) await h.push({ type: 'state', machine: 'desk', botId: b.id, state: 'thinking', chatId: b.id, activity: 'Denkt nach', queue: {} });

// NOOP=1: the same frames under a type the app does not know: what the scaffold itself costs (evaluate per frame)
if (process.env.NOOP) { const push = h.push; h.push = (f) => push({ ...f, type: `noop_${f.type}` }); }
let running = true;
let n = 0;
async function work(b, k) {
    if (process.env.STATIC) { while (running) await h.wait(200); return; }
    let tool = 0;
    const tokens = 20_000;
    while (running) {
        const id = `${b.id}-t${tool++}`;
        await h.push({ type: 'state', machine: 'desk', botId: b.id, state: 'tool', chatId: b.id, activity: `Bash: git status ${tool}`, queue: {} });
        await h.push({ type: 'tool', machine: 'desk', chatId: b.id, botId: b.id, tool: { id, name: 'Bash', summary: `git status ${tool}`, input: { command: 'git status' } } });
        await h.push({ type: 'context', machine: 'desk', botId: b.id, tokens: tokens + tool * 500, max: 200_000 });
        n += 3;
        await h.wait(300 + (k * 37) % 400);
        await h.push({ type: 'tool_result', machine: 'desk', chatId: b.id, botId: b.id, id, ok: true, result: 'ok\n'.repeat(5), durationMs: 300 });
        await h.push({ type: 'state', machine: 'desk', botId: b.id, state: 'thinking', chatId: b.id, activity: 'Denkt nach', queue: {} });
        n += 2;
        // text between tool calls, streamed in small pieces
        for (let i = 0; i < 8 && running; i++) {
            await h.push({ type: 'delta', machine: 'desk', chatId: b.id, botId: b.id, text: `Wort ${i} mit etwas **Text** und \`code\`. ` });
            n++;
            await h.wait(60);
        }
        await h.wait(400 + (k * 53) % 600);
    }
}

await h.cdp.send('Performance.enable');
const metrics = async () => Object.fromEntries((await h.cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
const loops = busy.map((b, k) => work(b, k));
await h.wait(2000);
if (PROFILE) { await h.cdp.send('Profiler.enable'); await h.cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await h.cdp.send('Profiler.start'); }
const bcdp = await browser.newBrowserCDPSession();
const procs = async () => Object.fromEntries((await bcdp.send('SystemInfo.getProcessInfo')).processInfo.map((x) => [`${x.type}:${x.id}`, x.cpuTime]));
const TRACE = process.argv.includes('--trace');
const events = [];
if (TRACE) {
    h.cdp.on('Tracing.dataCollected', (e) => events.push(...e.value));
    await h.cdp.send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline,cc,gpu,blink', transferMode: 'ReportEvents' });
}
const p0 = await procs();
const m0 = await metrics();
const n0 = n;
await h.wait(SECONDS * 1000);
const m1 = await metrics();
const p1 = await procs();
if (TRACE) {
    const done = new Promise((r) => h.cdp.once('Tracing.tracingComplete', r));
    await h.cdp.send('Tracing.end');
    await done;
    const names = new Map(events.filter((e) => e.name === 'thread_name').map((e) => [`${e.pid}:${e.tid}`, e.args.name]));
    const by = new Map();
    for (const e of events) {
        if (e.ph !== 'X' || !e.dur) continue;
        const k = `${names.get(`${e.pid}:${e.tid}`) ?? e.tid} | ${e.name}`;
        by.set(k, (by.get(k) ?? 0) + e.dur);
    }
    console.log('trace (inclusive ms per event name and thread):');
    for (const [k, v] of [...by].sort((a, b) => b[1] - a[1]).slice(0, 40)) console.log(`  ${(v / 1000).toFixed(0).padStart(6)}  ${k}`);
}
const frames = n - n0;
let prof = null;
if (PROFILE) prof = (await h.cdp.send('Profiler.stop')).profile;
running = false;
await Promise.all(loops);

const d = (k) => (m1[k] - m0[k]);
const per10 = (k) => (d(k) * 10 / SECONDS).toFixed(2);
console.log(`busy=${BUSY} frames=${frames} (${(frames / SECONDS).toFixed(1)}/s)`);
console.log(`main thread per 10 s: task ${per10('TaskDuration')} s, script ${per10('ScriptDuration')} s, layout ${per10('LayoutDuration')} s (${d('LayoutCount')} layouts), style ${per10('RecalcStyleDuration')} s (${d('RecalcStyleCount')} recalcs)`);
const cpu = {};
for (const [k, v] of Object.entries(p1)) { const type = k.split(':')[0]; cpu[type] = (cpu[type] ?? 0) + v - (p0[k] ?? 0); }
console.log('process CPU s per 10 s: ' + Object.entries(cpu).map(([k, v]) => `${k} ${(v * 10 / SECONDS).toFixed(2)}`).join(', '));
console.log(`DOM nodes ${m1.Nodes}, listeners ${m1.JSEventListeners}`);
if (prof) {
    const self = new Map();
    const dt = new Map();
    for (let i = 0; i < prof.samples.length; i++) dt.set(prof.samples[i], (dt.get(prof.samples[i]) ?? 0) + (prof.timeDeltas[i] ?? 0));
    const byId = new Map(prof.nodes.map((x) => [x.id, x]));
    const parent = new Map();
    for (const x of prof.nodes) for (const c of x.children ?? []) parent.set(c, x.id);
    const total = new Map();
    for (const [id, t] of dt) {
        const node = byId.get(id);
        const key = `${node.callFrame.functionName || '(anon)'} ${node.callFrame.url.split('/').pop()}:${node.callFrame.lineNumber + 1}`;
        self.set(key, (self.get(key) ?? 0) + t);
        const seen = new Set();
        for (let p = id; p !== undefined; p = parent.get(p)) {
            const cf = byId.get(p).callFrame;
            const k2 = `${cf.functionName || '(anon)'} ${cf.url.split('/').pop()}:${cf.lineNumber + 1}`;
            if (seen.has(k2)) continue;
            seen.add(k2);
            total.set(k2, (total.get(k2) ?? 0) + t);
        }
    }
    const top = (m, label) => {
        console.log(label);
        for (const [k, t] of [...m].sort((a, b) => b[1] - a[1]).slice(0, 22)) console.log(`  ${(t / 1000).toFixed(0).padStart(6)} ms  ${k}`);
    };
    top(self, 'self time:');
    top(total, 'total time (incl. callees):');
}
if (h.errors.length) console.log('page errors', h.errors.slice(0, 5));
await browser.close();
