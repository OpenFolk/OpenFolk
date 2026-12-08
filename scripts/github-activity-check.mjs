// Check of the routine "GitHub daily" (a routine's check, local/src/routine-check.ts): lists what happened on
// github.com/OpenFolk/OpenFolk since the last report (new or updated issues and pull requests, comments and reviews by
// others), without any model. Exit 1 = nothing new; exit 0 = something new, the report on stdout goes into the
// routine's prompt; exit 2 = the check itself failed (gh missing or not logged in, network).
// The time of the last report is kept in node_modules/.cache; without it the check looks back 24 hours.
//
// Run from the repo root: node scripts/github-activity-check.mjs

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const REPO = 'OpenFolk/OpenFolk';
const SELF = 'marco-berlin';
const STATE = path.join(root, 'node_modules', '.cache', 'openfolk-github-activity.json');

function api(endpoint) {
    const out = execFileSync('gh', ['api', '--paginate', '--slurp', endpoint], { encoding: 'utf8', timeout: 120_000, windowsHide: true });
    return JSON.parse(out).flat();
}

function readState() {
    try {
        return JSON.parse(fs.readFileSync(STATE, 'utf8'));
    } catch {
        return {};
    }
}

const short = (s, n = 300) => {
    const t = (s ?? '').replace(/\s+/g, ' ').trim();
    return t.length > n ? `${t.slice(0, n)} …` : t;
};

try {
    const now = new Date().toISOString();
    const since = readState().since ?? new Date(Date.now() - 24 * 3600_000).toISOString();
    const q = `since=${encodeURIComponent(since)}&per_page=100`;

    const items = api(`repos/${REPO}/issues?state=all&sort=updated&${q}`);
    const comments = api(`repos/${REPO}/issues/comments?${q}`).filter((c) => c.user?.login !== SELF && c.created_at >= since);
    const reviewComments = api(`repos/${REPO}/pulls/comments?${q}`).filter((c) => c.user?.login !== SELF && c.created_at >= since);

    const lines = [];
    const created = items.filter((i) => i.created_at >= since && i.user?.login !== SELF);
    for (const i of created) {
        const kind = i.pull_request ? 'PR' : 'Issue';
        lines.push(`- Neu: ${kind} #${i.number} von @${i.user.login}: ${i.title} (${i.html_url})\n  ${short(i.body)}`);
    }
    for (const c of [...comments, ...reviewComments]) {
        const num = (c.issue_url ?? c.pull_request_url ?? '').split('/').pop();
        lines.push(`- Kommentar zu #${num} von @${c.user.login} (${c.html_url}):\n  ${short(c.body)}`);
    }
    const touched = new Set([...created.map((i) => String(i.number)),
        ...[...comments, ...reviewComments].map((c) => (c.issue_url ?? c.pull_request_url ?? '').split('/').pop())]);
    for (const i of items) {
        if (touched.has(String(i.number))) continue;
        // updated by something else (closed, labelled, new commits on a PR); our own edits are not news
        if (i.closed_by?.login === SELF) continue;
        lines.push(`- Geändert: ${i.pull_request ? 'PR' : 'Issue'} #${i.number} (${i.state}): ${i.title} (${i.html_url})`);
    }

    fs.mkdirSync(path.dirname(STATE), { recursive: true });
    fs.writeFileSync(STATE, JSON.stringify({ since: now }, null, 2));

    if (!lines.length) process.exit(1);
    console.log(`Neu auf GitHub (${REPO}) seit ${since}:\n${lines.join('\n')}`);
    process.exit(0);
} catch (e) {
    console.error(`GitHub check failed: ${e.message}`);
    process.exit(2);
}
