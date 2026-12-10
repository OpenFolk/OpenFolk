/* OpenFolk web app: a large file comes from the machine in pieces ("file_part", then "file" with the last one); while it
   does, a small panel at the top shows its name and how far it is, so a video that takes a while is seen coming. */
import { t } from './i18n.js';
import { node } from './core.js';

/** Downloads under way by path: name, size of the whole Base64 text, the pieces so far and when the last one came. */
const running = new Map();
/** A download that stops sending (connection gone, machine asleep) leaves the panel after this long. */
const STALL_MS = 60_000;
let panel = /** @type {HTMLElement | null} */ (null);
let stallTimer = /** @type {any} */ (null);

/** One piece of a file: kept, the panel shows the new share. @param {{ path: string, name: string, size: number, data: string }} f */
export function filePart(f) {
    const d = running.get(f.path) || { name: f.name, size: f.size, got: 0, pieces: /** @type {string[]} */ ([]), ts: 0 };
    d.pieces.push(f.data);
    d.got += f.data.length;
    d.ts = Date.now();
    running.set(f.path, d);
    render();
}

/**
 * The last piece came with "file": the frame gets the whole text, the download leaves the panel. A file sent in one
 * frame (small, or an older backend) passes as it is.
 * @template {{ path: string, data: string, parts?: boolean }} F
 * @param {F} f @returns {F}
 */
export function fileDone(f) {
    const d = running.get(f.path);
    if (!f.parts && !d) return f;
    running.delete(f.path);
    render();
    return d && f.parts ? { ...f, data: d.pieces.join('') + f.data } : f;
}

/** "12.4 MB": bytes of the file, not of its Base64 text. @param {number} b64 */
const megabytes = (b64) => (b64 * 3 / 4 / 1024 / 1024).toFixed(1);

function render() {
    clearTimeout(stallTimer);
    const now = Date.now();
    for (const [p, d] of running) if (now - d.ts > STALL_MS) running.delete(p);
    if (!running.size) {
        panel?.remove();
        panel = null;
        return;
    }
    if (!panel) {
        panel = node('div', 'download-progress');
        panel.id = 'download-progress';
        panel.setAttribute('role', 'status');
        document.body.appendChild(panel);
    }
    panel.replaceChildren(...[...running.values()].map((d) => {
        const share = Math.min(100, Math.round((d.got / Math.max(d.size, 1)) * 100));
        const row = node('div', 'download-row');
        const head = node('div', 'download-head');
        head.append(node('span', 'download-name', d.name), node('span', 'download-share', t('download.progress', { percent: share, got: megabytes(d.got), size: megabytes(d.size) })));
        const track = node('div', 'download-track');
        const fill = node('div', 'download-fill');
        fill.style.width = share + '%';
        track.appendChild(fill);
        row.append(head, track);
        row.title = t('download.loading', { name: d.name });
        return row;
    }));
    stallTimer = setTimeout(render, STALL_MS + 1000);
}
