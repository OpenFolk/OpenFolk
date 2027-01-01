// Tests for the history (read marks, search, queue markers):  node local/src/history.test.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'openfolk-history-'));
process.env.ROUTINES_FILE ??= 'off';
const { readHistory, markRead, appendEntry, mergeHistory } = await import('./history.ts');

let failures = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}`); if (!ok) failures++; };

const a = appendEntry('test', { role: 'user', text: 'one', ts: '2026-10-07T10:00:00Z', from: 'me' });
const b = appendEntry('test', { role: 'user', text: 'two', ts: '2026-10-07T10:01:00Z', from: 'me' });

check('marks an existing entry', markRead('test', a.id!, '2026-10-07T10:02:00Z'));
const v = readHistory('test');
check('readAt stored', v[0].readAt === '2026-10-07T10:02:00Z');
check('other entry unchanged', v[1].id === b.id && !v[1].readAt);
check('order and texts stay', v.map((e) => e.text).join(',') === 'one,two');
check('marking again changes nothing', !markRead('test', a.id!, '2026-10-07T11:00:00Z') && readHistory('test')[0].readAt === '2026-10-07T10:02:00Z');

// Only the end of a long file is read; the result is the same as from the whole file, also with characters of several bytes
const many = Array.from({ length: 400 }, (_, i) => appendEntry('long', { role: 'user', text: `${i} ${'äöü€😀'.repeat(i % 7 ? 40 : 3000)}`, ts: new Date(1.78e12 + i * 1000).toISOString(), from: 'me' }));
const { markDeleted: del, readVisible: visible } = await import('./history.ts');
check('the last entries of a long chat', [1, 2, 50, 200, 399, 400, 1000].every((n) => JSON.stringify(readHistory('long', n)) === JSON.stringify(many.slice(-n))));
del('long', many[399]!.id!, '2026-12-27T10:00:00Z');
check('the last one deleted: the one before', visible('long', 1)[0]?.id === many[398]!.id && visible('long', 1).length === 1);
check('all of it without a limit', readHistory('long', Infinity).length === 400);
check('no such chat: empty', readHistory('nothing', 1).length === 0);

// A copy on another machine: the marks set on the bot's machine come over with the sync
const m1 = appendEntry('copy', { role: 'user', text: 'done long ago', ts: '2026-12-06T09:00:00Z', from: 'me' });
const m2 = appendEntry('copy', { role: 'user', text: 'read here', ts: '2026-12-06T09:01:00Z', from: 'me', readAt: '2026-12-06T09:01:05Z' });
const m3 = appendEntry('copy', { role: 'user', text: 'thrown away', ts: '2026-12-06T09:02:00Z', from: 'me' });
const merged = mergeHistory('copy', [
    { ...m1, readAt: '2026-12-06T09:00:10Z' },
    { ...m2, readAt: '2026-12-06T09:30:00Z' },
    { ...m3, discardedAt: '2026-12-06T09:03:00Z', movedTo: 42 as never },
]);
const copy = readHistory('copy');
check('merge: a read mark from the other machine is taken over', copy[0].readAt === '2026-12-06T09:00:10Z');
check('merge: a mark already set stays', copy[1].readAt === '2026-12-06T09:01:05Z');
check('merge: discarded taken over, a mark that is no string not', copy[2].discardedAt === '2026-12-06T09:03:00Z' && !copy[2].movedTo);
check('merge: counts the changed entries', merged === 2);
check('merge: the same again changes nothing', mergeHistory('copy', [{ ...m1, readAt: '2026-12-06T09:00:10Z' }]) === 0);
check('unknown id', !markRead('test', 'doesnotexist', '2026-10-07T10:02:00Z'));
check('unknown chat', !markRead('missing', a.id!, '2026-10-07T10:02:00Z'));
appendEntry('test', { role: 'user', text: 'three', ts: '2026-10-07T10:03:00Z', from: 'me' });
check('appending after rewriting', readHistory('test').length === 3);

// Search over all chats
const { searchHistory } = await import('./history.ts');
appendEntry('cloud', { role: 'assistant', text: 'The deploy to the server went through.', ts: '2026-10-08T10:00:00Z', botId: 'cloud' });
appendEntry('skool~ab12', { role: 'user', text: 'When does the next DEPLOY go out?', ts: '2026-10-08T11:00:00Z', from: 'me' });
appendEntry('cloud', { role: 'event', text: 'Deploy event', ts: '2026-10-08T12:00:00Z' });
const hits = searchHistory('deploy');
check('finds in all chats, also conversations, without events', hits.map((x) => x.chatId).join(',') === 'skool~ab12,cloud');
check('case-insensitive, newest first', hits[0].excerpt.includes('DEPLOY') && hits[0].ts > hits[1].ts);
check('sender and entry id included', hits[1].from === 'cloud' && hits[0].from === 'me' && !!hits[0].id);
check('no search under two characters', searchHistory('d').length === 0);
check('with chatId only in that chat', searchHistory('deploy', 50, 'cloud').map((x) => x.chatId).join(',') === 'cloud');
const long = 'x'.repeat(200) + ' Keyword ' + 'y'.repeat(200);
appendEntry('test', { role: 'user', text: long, ts: '2026-10-08T13:00:00Z', from: 'me' });
const excerpt = searchHistory('keyword')[0].excerpt;
check('excerpt around the hit, truncated', excerpt.startsWith('…') && excerpt.endsWith('…') && excerpt.length < 170 && excerpt.includes('Keyword'));

// Deleted from the queue: stays in the file, missing in display and search
const { markDeleted, readVisible } = await import('./history.ts');
const gone = appendEntry('test', { role: 'user', text: 'Throwaway message', ts: '2026-10-08T14:00:00Z', from: 'me' });
check('delete marks', markDeleted('test', gone.id!, '2026-10-08T14:00:05Z'));
check('deleting again changes nothing', !markDeleted('test', gone.id!, '2026-10-08T14:00:09Z'));
check('stays as a marker in the history (for syncing)', readHistory('test').some((e) => e.id === gone.id && e.deletedAt === '2026-10-08T14:00:05Z'));
check('missing in the display', !readVisible('test').some((e) => e.id === gone.id) && readVisible('test').length === readHistory('test').length - 1);
check('missing in the search', searchHistory('throwaway').length === 0);

// Discarded (queue cleared): only unread ones, only once; stays visible
const { markDiscarded, readEntry } = await import('./history.ts');
const waiting = appendEntry('test', { role: 'user', text: 'Waiting one', ts: '2026-10-08T15:00:00Z', from: 'me' });
check('discard marks', markDiscarded('test', waiting.id!, '2026-10-08T15:00:05Z') && readEntry('test', waiting.id!)?.discardedAt === '2026-10-08T15:00:05Z');
check('discarding again changes nothing', !markDiscarded('test', waiting.id!, '2026-10-08T15:00:09Z'));
check('a read one is not discarded', !markDiscarded('test', a.id!, '2026-10-08T15:00:05Z'));
check('discarded one stays in the display', readVisible('test').some((e) => e.id === waiting.id));

// Tool output: not in the history for the browser, fetchable one by one
const { withoutToolOutput, toolOutput } = await import('./history.ts');
const withTools = appendEntry('test', {
    role: 'assistant', text: 'done', ts: '2026-10-08T16:00:00Z', botId: 'test',
    tools: [{ id: 't1', name: 'Grep', summary: 'pattern', ok: true, result: 'lots of output' }, { id: 't2', name: 'Read', summary: 'file', ok: true }],
});
const light = withoutToolOutput(readVisible('test')).find((e) => e.id === withTools.id)!;
check('output missing, tool marked as deferred', !light.tools![0].result && light.tools![0].deferred === true && light.tools![0].summary === 'pattern');
check('tool without output stays without mark', !light.tools![1].deferred);
check('stored entry unchanged', readEntry('test', withTools.id!)?.tools?.[0].result === 'lots of output');
check('output fetchable one by one', toolOutput('test', withTools.id!, 't1') === 'lots of output');
check('unknown tool', toolOutput('test', withTools.id!, 'missing') === undefined && toolOutput('test', 'missing', 't1') === undefined);

// Deleted for good: text, file and the quote in a reply go; an older copy brings nothing back, and the marker empties a copy elsewhere
{
    const { eraseMessage, readVisible, historyFile } = await import('./history.ts');
    const { accountPath } = await import('./store.ts');
    const folder = accountPath('uploads', 'erase');
    fs.mkdirSync(folder, { recursive: true });
    const inside = path.join(folder, 'shot.png');
    const outside = path.join(process.env.DATA_DIR!, 'keep.png');
    for (const f of [inside, outside]) fs.writeFileSync(f, 'x');
    const secret = appendEntry('erase', { role: 'user', text: 'token sk-123', ts: '2027-01-01T09:00:00Z', from: 'me', readAt: '2027-01-01T09:00:01Z', attachments: [inside, outside].map((p) => ({ name: path.basename(p), type: 'image/png', size: 1, path: p })) });
    const reply = appendEntry('erase', { role: 'user', text: 'see above', ts: '2027-01-01T09:01:00Z', from: 'me', replyTo: { id: secret.id!, from: 'me', text: 'token sk-123' } });
    const before = structuredClone(readHistory('erase'));
    const gone = eraseMessage('erase', secret.id!, '2027-01-01T10:00:00Z');
    check('erase: nothing of it is left in the file', gone?.deletedAt === '2027-01-01T10:00:00Z' && !fs.readFileSync(historyFile('erase'), 'utf8').includes('sk-123'));
    check('erase: its upload is deleted, a file elsewhere stays', !fs.existsSync(inside) && fs.existsSync(outside));
    check('erase: only the reply is shown', readVisible('erase').map((e) => e.id).join() === reply.id);
    check('erase: a second time there is nothing to do', eraseMessage('erase', secret.id!, '2027-01-01T11:00:00Z') === undefined);
    mergeHistory('erase', before);
    check('erase: an older copy from another machine brings nothing back', !fs.readFileSync(historyFile('erase'), 'utf8').includes('sk-123'));
    for (const e of before) appendEntry('other', structuredClone(e));
    check('erase: the marker empties the copy of another machine, its quote too', mergeHistory('other', [gone!]) === 1 && !fs.readFileSync(historyFile('other'), 'utf8').includes('sk-123'));
}

// A mark on one of the last entries of a long chat: written in place, the file before it untouched; an old entry and
// one without an id in the file still take the whole way; an entry is found the same from the end or from the whole file
{
    const { historyFile, readEntry, toolOutput, markLiked, setDelivery, markDiscarded } = await import('./history.ts');
    const big = Array.from({ length: 300 }, (_, i) => appendEntry('big', { role: 'assistant', botId: 'x', text: `${i} ${'äö€😀'.repeat(1500)}`, ts: new Date(1.79e12 + i * 1000).toISOString(),
        ...(i === 297 ? { tools: [{ id: 't1', name: 'Bash', summary: 'ls', result: 'a.txt' }] } : {}), ...(i === 298 ? { delivery: 'pending' as const } : {}) }));
    const f = historyFile('big');
    const before = fs.readFileSync(f);
    check('long chat: well over the part read from the end', before.length > 3 * 1024 * 1024);
    const recent = big[298];
    const at = before.indexOf(`{"id":"${recent.id}"`);
    check('a mark near the end is stored', markRead('big', recent.id!, '2027-01-01T10:00:00Z') && readEntry('big', recent.id!)?.readAt === '2027-01-01T10:00:00Z');
    const after = fs.readFileSync(f);
    check('… the file before the entry is untouched, the entry after it still whole', after.subarray(0, at).equals(before.subarray(0, at)) && after.length > before.length
        && readHistory('big', 1)[0].id === big[299].id && readHistory('big', 1)[0].text === big[299].text);
    check('… no entry lost or doubled', readHistory('big', 1000).map((e) => e.id).join() === big.map((e) => e.id).join());
    check('a second mark on it changes nothing', !markRead('big', recent.id!, '2027-01-01T11:00:00Z'));
    check('a change that shortens the line leaves nothing behind', setDelivery('big', recent.id!, undefined)?.delivery === undefined
        && fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).every((line) => { try { JSON.parse(line); return true; } catch { return false; } })
        && readHistory('big', 1000).map((e) => e.id).join() === big.map((e) => e.id).join());
    check('the very last entry', markLiked('big', big[299].id!, true, '2027-01-01T10:00:00Z')?.like?.on === true && readHistory('big', 1)[0].like?.on === true && fs.readFileSync(f, 'utf8').endsWith('\n'));
    check('an old entry, far from the end: marked the whole way', markRead('big', big[3].id!, '2027-01-01T10:00:00Z') && readEntry('big', big[3].id!)?.readAt === '2027-01-01T10:00:00Z'
        && readHistory('big', 1000).map((e) => e.id).join() === big.map((e) => e.id).join() && readEntry('big', recent.id!)?.readAt === '2027-01-01T10:00:00Z');
    check('an entry is read from the end and from far back', readEntry('big', big[299].id!)?.text === big[299].text && readEntry('big', big[0].id!)?.text === big[0].text && readEntry('big', 'nope') === undefined);
    check('a tool\'s output of a recent answer', toolOutput('big', big[297].id!, 't1') === 'a.txt' && toolOutput('big', big[297].id!, 't2') === undefined);
    // an entry from before ids existed: its id is not in the file
    fs.appendFileSync(historyFile('noid'), JSON.stringify({ role: 'user', text: 'old', ts: '2026-01-01T10:00:00Z', from: 'me' }) + '\n');
    const old = readHistory('noid')[0];
    check('an entry without a stored id is marked too', old.id!.startsWith('alt-') && markDiscarded('noid', old.id!, '2027-01-01T10:00:00Z') && readEntry('noid', old.id!)?.discardedAt === '2027-01-01T10:00:00Z');
    // a reply names the id of the message it answers: the mark goes on the message, not on the reply
    const asked = appendEntry('quote', { role: 'user', text: 'question', ts: '2027-01-01T10:00:00Z', from: 'me' });
    const reply = appendEntry('quote', { role: 'user', text: 'again', ts: '2027-01-01T10:01:00Z', from: 'me', replyTo: { id: asked.id!, text: 'question', from: 'me' } });
    check('the id in a reply\'s quote is not taken for the entry', markRead('quote', asked.id!, '2027-01-01T10:02:00Z') && readEntry('quote', asked.id!)?.readAt !== undefined && readEntry('quote', reply.id!)?.readAt === undefined);
}

// Entries of another machine that are new and newer than all here are appended; everything else is sorted in as before
{
    const { historyFile } = await import('./history.ts');
    const own = Array.from({ length: 5 }, (_, i) => appendEntry('peer', { role: 'user', text: `own ${i}`, ts: `2027-01-01T10:0${i}:00Z`, from: 'me' }));
    const size = fs.statSync(historyFile('peer')).size;
    const head = fs.readFileSync(historyFile('peer'));
    const fresh = [{ id: 'n2', role: 'assistant' as const, botId: 'x', text: 'new 2', ts: '2027-01-01T10:11:00Z' }, { id: 'n1', role: 'assistant' as const, botId: 'x', text: 'new 1', ts: '2027-01-01T10:10:00Z' }];
    check('merge: two newer entries are new', mergeHistory('peer', fresh) === 2);
    check('… appended in the order of their time, the file before them untouched', fs.readFileSync(historyFile('peer')).subarray(0, size).equals(head)
        && readHistory('peer').map((e) => e.text).join() === 'own 0,own 1,own 2,own 3,own 4,new 1,new 2');
    check('merge: the same again brings nothing', mergeHistory('peer', fresh) === 0 && readHistory('peer').length === 7);
    check('merge: an older entry is sorted in', mergeHistory('peer', [{ id: 'o1', role: 'assistant', botId: 'x', text: 'late', ts: '2027-01-01T10:02:30Z' }]) === 1
        && readHistory('peer').map((e) => e.text).join() === 'own 0,own 1,own 2,late,own 3,own 4,new 1,new 2');
    check('merge: a known entry with a mark and a new one together', mergeHistory('peer', [{ ...own[4], readAt: '2027-01-01T11:00:00Z' }, { id: 'n3', role: 'assistant', botId: 'x', text: 'new 3', ts: '2027-01-01T10:12:00Z' }]) === 2
        && readHistory('peer').length === 9 && readHistory('peer').find((e) => e.id === own[4].id)?.readAt === '2027-01-01T11:00:00Z');
    check('merge: into a chat not here yet', mergeHistory('peer-new', [{ id: 'p1', role: 'assistant', botId: 'x', text: 'first', ts: '2027-01-01T10:00:00Z' }]) === 1 && readHistory('peer-new').length === 1);
}

if (failures) process.exit(1);
console.log('all tests passed');
