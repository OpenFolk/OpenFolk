/* OpenFolk web app: a JSON file on the file page, indented and in colour (wish of the user, 2026-12-01). Built from text
   nodes only: the contents come from a bot's folder. */
import { node } from './core.js';

/** Strings, numbers, the three words and the punctuation of JSON.stringify's output. */
const TOKEN = /("(?:\\.|[^"\\])*")(\s*:)?|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(true|false|null)\b|([{}[\],:])/g;

/** The text as coloured, indented JSON, or null when it is no JSON (the page shows the plain text then). */
export function jsonView(text) {
    let value;
    try {
        value = JSON.parse(text);
    } catch {
        return null;
    }
    const pretty = JSON.stringify(value, null, 2);
    const pre = node('pre', 'json-view');
    let pos = 0;
    for (const m of pretty.matchAll(TOKEN)) {
        if (m.index > pos) pre.append(pretty.slice(pos, m.index));
        if (m[1] !== undefined) {
            pre.append(node('span', m[2] ? 'json-key' : 'json-string', m[1]));
            if (m[2]) pre.append(node('span', 'json-punct', m[2]));
        } else if (m[3] !== undefined) pre.append(node('span', 'json-number', m[3]));
        else if (m[4] !== undefined) pre.append(node('span', 'json-word', m[4]));
        else pre.append(node('span', 'json-punct', m[5]));
        pos = m.index + m[0].length;
    }
    pre.append(pretty.slice(pos));
    return pre;
}
