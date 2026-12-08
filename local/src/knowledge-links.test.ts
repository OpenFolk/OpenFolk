// Tests for the links between facts:  node local/src/knowledge-links.test.ts
import { linksIn, renameLinks, resolveLink, withLinks } from './knowledge-links.ts';
import type { KnowledgeFact, KnowledgeSection } from '../../shared/protocol.ts';

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const fact = (name: string, text: string): KnowledgeFact => ({ name, description: name, type: 'note', text, updatedAt: '2026-12-08T08:00:00.000Z' });
const bot = { scope: 'bot' as const, key: 'anna' };
const folder = { scope: 'folder' as const, key: 'c--www-x' };
const all = { scope: 'all' as const, key: '' };

check('links in order, once each', JSON.stringify(linksIn('See [[deploy]] and [[tea]], again [[deploy]].')) === '["deploy","tea"]');
check('alias after the bar is not the name', JSON.stringify(linksIn('[[deploy|how we deploy]]')) === '["deploy"]');
check('no link: upper case, spaces, single brackets, empty', linksIn('[[Deploy]] [[a b]] [deploy] [[]]').length === 0);
check('not inside code', linksIn('`[[deploy]]` and\n```\n[[tea]]\n```\nbut [[relay]]').join() === 'relay', linksIn('`[[deploy]]` and\n```\n[[tea]]\n```\nbut [[relay]]'));

const sections: KnowledgeSection[] = [
    { location: bot, title: 'Own', facts: [fact('tea', 'Green. See [[deploy]] and [[gone]].'), fact('deploy', 'Own deploy note, see [[tea]] and [[deploy]].')] },
    { location: folder, title: 'Folder', facts: [fact('deploy', 'Via the git server.'), fact('relay', 'Runs after [[deploy]], asks [[tea]].')] },
    { location: all, title: 'All', facts: [fact('names', 'Nothing linked.')] },
];
check('own scope first', resolveLink(sections, folder, 'deploy')?.scope === 'folder' && resolveLink(sections, bot, 'deploy')?.scope === 'bot');
check('else the first scope in sight', resolveLink(sections, folder, 'tea')?.scope === 'bot' && resolveLink(sections, all, 'deploy')?.scope === 'bot');
check('unknown name', resolveLink(sections, bot, 'gone') === null);

const v = withLinks(sections);
const of = (i: number, name: string) => v[i].facts.find((f) => f.name === name)!;
check('links with and without a target', of(0, 'tea').links?.length === 2 && of(0, 'tea').links![0].location?.scope === 'bot' && of(0, 'tea').links![1].location === undefined, of(0, 'tea').links);
check('a link to itself is left out', JSON.stringify(of(0, 'deploy').links!.map((l) => l.name)) === '["tea"]', of(0, 'deploy').links);
check('backlinks name scope and fact', JSON.stringify(of(0, 'deploy').backlinks) === JSON.stringify([{ location: bot, name: 'tea' }]), of(0, 'deploy').backlinks);
check('backlinks across scopes', of(1, 'deploy').backlinks?.[0]?.name === 'relay' && of(0, 'tea').backlinks?.length === 2, of(0, 'tea').backlinks);
check('a fact without any has empty lists', of(2, 'names').links?.length === 0 && of(2, 'names').backlinks?.length === 0);
check('the given sections stay untouched', sections[0].facts[0].links === undefined);

check('rename keeps the alias', renameLinks('[[deploy]] and [[deploy|how]] but [[deployment]]', 'deploy', 'release') === '[[release]] and [[release|how]] but [[deployment]]');

console.log(failures ? `${failures} FAILED` : 'all ok');
process.exit(failures ? 1 : 0);
