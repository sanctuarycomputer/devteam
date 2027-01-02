// generated_files: [{ glob, by }] (kit-2126): files a tool writes whole, such as recorded test times. A
// ticket that reaches one only through a folder or a glob neither waits on another ticket there nor may
// change it; only a ticket that names the exact path, judged, may. Top level for home's paths, a repo
// link's own entry for that repo's, main's committed value only.
//   F1 which paths two entries share is worked out as the kit's own matcher reads them (every short path)
//   F2 what overlaps in home and in a linked repo, before the setting and with it
//   F3 what check-ticket lets a ticket change, before the setting and with it
//   F4 main's value only; a malformed one counts as none and refuses
//   F5 its words and its class on the Settings page
//   F6 a landing that changes it needs the owner's gate-change answer
//   F7 a list set on a repo link is kept as a list, asks for a gate-change and validates
// Run with TMUX unset: no fixture here starts or stops a tmux server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json, multiFixture, write } from './lib/kit.mjs';
import { setup } from './lib/link-approved-fixture.mjs';
import { ask, chore, editSettings, merge } from './lib/kit-1205-owner-default-drift.mjs';
import * as graph from '../docs/devteam/scripts/lib/graph.mjs';

const { hasWild, meetsOnlyIn, pathMatches, trimSlash } = graph;

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const HOME_GF = [{ glob: 'api/times.json', by: 'the test run' }, { glob: 'api/gen/**', by: 'the schema dump' }];
const CONSOLE_GF = [{ glob: 'src/times.json', by: 'the console test run' }];

test('F1 two entries meet only in files a tool writes when every path both match is one: checked against every short path', () => {
  const words = [];
  const grow = (w) => { if (w && !w.endsWith('/')) words.push(w); if (w.length < 5) for (const c of ['a', 'b', 'z', '/']) if (c !== '/' || (w && !w.endsWith('/'))) grow(w + c); };
  grow('');
  const P = ['a', 'a/', 'a/b', '*', 'a/*', 'a/**', '**/b', 'a/?', 'a/*b', 'a/{a,b}', '{a,b}/b', 'a/{b,}*', 'a*'];
  const hit = new Map(P.map((p) => [p, words.map((w) => pathMatches(p, w))]));
  const wrong = [];
  let only = 0;
  for (const a of P) for (const b of P) for (const g of P) for (const kind of [null, 'blob', 'tree']) {
    // a plain path main has as a file is itself alone; one it has as a folder, or written with a slash, what is beneath it
    const kindOf = (p) => (hasWild(p) ? null : p.endsWith('/') ? 'tree' : kind);
    const reach = (p, i) => (kindOf(p) === 'blob' ? words[i] === p : hit.get(p)[i] && !(kindOf(p) === 'tree' && words[i] === trimSlash(p)));
    const shared = words.flatMap((_, i) => (reach(a, i) && reach(b, i) ? [hit.get(g)[i]] : []));
    const bothName = a === b && !hasWild(a) && kindOf(a) !== 'tree' && pathMatches(g, a);
    const want = shared.length > 0 && shared.every(Boolean) && !bothName;
    if (want) only++;
    if (meetsOnlyIn([g], [[a, kindOf(a)], [b, kindOf(b)]]) !== want) wrong.push(`${a} and ${b} with ${g} (${kind}): ${!want}`);
  }
  assert.ok(only > 500, `some pairs meet only there (${only})`);
  assert.deepEqual(wrong, []);
  // two generated globs together cover what the two entries share, and one alone doesn't
  const pair = [['a/{x,y}.json', null], ['a/**', null]];
  assert.equal(meetsOnlyIn(['a/x.json', 'a/y*'], pair), true);
  assert.equal(meetsOnlyIn(['a/x.json'], pair), false);
  // an emoji is two characters to the matcher, so ? doesn't match one
  assert.equal(pathMatches('d/?', 'd/\u{1F600}'), false);
  assert.equal(meetsOnlyIn(['d/?'], [['d/{a,\u{1F600}}', null], ['d/*', null]]), false, 'an emoji is read as the matcher reads it');
  assert.equal(meetsOnlyIn(['d/*'], [['d/\u{1F600}', 'blob'], ['d/', 'tree']]), true, 'in a plain path too');
  // past 5,000 steps nothing is settled, so the two overlap; the same shape, shorter, is settled
  const long = (n) => meetsOnlyIn(['**'], [[`*a${'?'.repeat(n)}`, null], ['**', null]]);
  assert.equal(long(4), true);
  assert.equal(long(13), false, 'a walk past the limit is an overlap');
  // a bracket is a plain character to the matcher, so a path with one is an exact name too
  assert.equal(meetsOnlyIn(['app/**'], [['app/[id]/t.json', null], ['app/[id]/t.json', null]]), false);
  assert.equal(meetsOnlyIn(['app/**'], [['app/[id]/t.json', null], ['app/', 'tree']]), true);
});

// Settings on home's main, edited, committed and pushed.
function settle(F, fn) {
  F.edit(fn);
  F.g(['commit', '-qam', 'settings'], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
}
const FILES = (top) => ({ [`${top}/times.json`]: '{ "a": 1 }\n', [`${top}/gen/one.sql`]: 'one\n', [`${top}/gen/two.sql`]: 'two\n', [`${top}/app.js`]: 'app\n' });
// home and console with a file a tool writes in each, and their components' lines
function repos(name) {
  const F = multiFixture(name);
  F.lines({ ...F.STD, console: { link: 'console' }, companion: { link: 'companion' } }, { gates: { test: 'true' } });
  for (const [f, text] of Object.entries(FILES('api'))) write(path.join(F.old, f), text);
  F.g(['add', '-A'], F.old); F.g(['commit', '-qm', 'files'], F.old); F.g(['push', '-q', 'origin', 'main'], F.old);
  for (const [f, text] of Object.entries(FILES('src'))) write(path.join(F.console, f), text);
  F.g(['add', '-A'], F.console); F.g(['commit', '-qm', 'files'], F.console); F.g(['push', '-q', 'origin', 'trunk'], F.console); F.g(['fetch', '-q', 'origin'], F.console);
  return F;
}
const said = (r) => `${r.out}\n${r.err}`;
// the pairs validate reports as able to run at once on a shared file, as 'a+b' of their letters
const pairs = (F) => [...said(F.runIn(F.old, ['validate'], SUP)).matchAll(/(\w+-\d+-\w+) and (\w+-\d+-\w+) can run concurrently but both touch/g)].map((m) => [m[1], m[2]].sort().join(' + ')).sort();
const judge = (F, id, name) => F.okIn(F.old, ['ticket', 'judge', id, name, '--why', 'it is refreshed here'], SUP);
// A head of ticket/<id> off origin's branch with these files written, in a worktree of co.
function head(F, id, co, br, files) {
  const w = path.join(F.base, `wt-${id}`);
  F.g(['worktree', 'add', '-q', '-b', `ticket/${id}`, w, `origin/${br}`], co);
  for (const [f, text] of Object.entries(files)) write(path.join(w, f), text);
  F.g(['add', '-A'], w); F.g(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', `${id}: work`], w);
  return F.g(['rev-parse', 'HEAD'], w);
}
// what check-ticket says about the files a head changes, and about the setting
const gate = (F, id, sha) => said(F.runIn(F.old, ['check-ticket', id, '--sha', sha], SUP)).split('\n').filter((l) => /outside touches|a file a tool writes|changes parts of|outside the line of|generated_files/.test(l) && !/settings\.md here changes/.test(l)).join('\n');

test('F2 a folder or glob claim makes no ticket wait over a file a tool writes; any other shared file, and two that name it, still do', () => {
  const F = repos('kit2126-overlap');
  try {
    const six = (c, top) => {
      F.ticket(`${c}-01-exact`, { touches: [`${top}/times.json`] });
      F.ticket(`${c}-02-exacttoo`, { touches: [`${top}/times.json`] });
      F.ticket(`${c}-03-glob`, { touches: [`${top}/t*.json`] });
      F.ticket(`${c}-04-folder`, { touches: [`${top}/`] });
    };
    six('api', 'api'); six('console', 'src');
    F.ticket('api-05-gena', { touches: ['api/gen'] });
    F.ticket('api-06-genb', { touches: ['api/gen/*.sql'] });
    const all = (c) => [[1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4]].map(([a, b]) => { const n = ['', 'exact', 'exacttoo', 'glob', 'folder']; return `${c}-0${a}-${n[a]} + ${c}-0${b}-${n[b]}`; });
    const gens = ['api-04-folder + api-05-gena', 'api-04-folder + api-06-genb', 'api-05-gena + api-06-genb'];
    const before = [...all('api'), ...gens, ...all('console')].sort();
    assert.deepEqual(pairs(F), before, 'no setting: every shared path overlaps, as today');
    // home's setting: its paths only
    settle(F, (j) => { j.generated_files = [...HOME_GF, { glob: 'src/times.json', by: 'not home\'s' }]; });
    const left = (c) => [`${c}-01-exact + ${c}-02-exacttoo`, `${c}-03-glob + ${c}-04-folder`]; // two that name it; a folder and a glob that share other names too
    const now = pairs(F);
    assert.ok(now.includes('api-01-exact + api-02-exacttoo'), 'two that name it still wait');
    assert.ok(now.includes('api-03-glob + api-04-folder'), 'a folder and a glob that share other names still wait');
    assert.ok(!now.includes('api-01-exact + api-04-folder'), 'a folder and the exact path no longer wait');
    assert.ok(now.includes('console-01-exact + console-04-folder'), 'console\'s still do: home\'s setting is home\'s paths\' only');
    assert.deepEqual(now, [...left('api'), ...all('console')].sort(), 'home\'s setting: home\'s pairs part, console\'s don\'t');
    settle(F, (j) => { j.links.console.generated_files = CONSOLE_GF; });
    assert.deepEqual(pairs(F), [...left('api'), ...left('console')].sort(), 'console\'s own entry: its pairs part');
    // a working tree that drops the setting changes nothing: main's is read
    F.edit((j) => { delete j.generated_files; delete j.links.console.generated_files; });
    assert.deepEqual(pairs(F), [...left('api'), ...left('console')].sort(), 'main\'s value, not the working tree\'s');
    F.g(['checkout', '-q', '--', 'docs/devteam/project/settings.md'], F.old);
    // one bad entry: the whole value counts as none
    settle(F, (j) => { j.generated_files = [...HOME_GF, { glob: 'api/app.js' }]; });
    assert.deepEqual(pairs(F), [...all('api'), ...gens, ...left('console')].sort(), 'malformed: as with none');
    // what a plain path is, is asked of its own repo: times.json is a file in home, and no path in console
    settle(F, (j) => { j.generated_files = [{ glob: 'api/*', by: 'a tool' }, { glob: 'api/deep/new/**', by: 'a tool' }]; j.links.console.generated_files = [{ glob: 'api/*', by: 'a tool' }]; });
    for (const c of ['api', 'console']) { F.ticket(`${c}-07-file`, { touches: ['api/times.json'] }); F.ticket(`${c}-08-all`, { touches: ['api/**'] }); }
    F.ticket('api-09-slash', { touches: ['api/deep/new/'] });
    const last = pairs(F);
    assert.ok(!last.includes('api-07-file + api-08-all'), 'a file in home is itself alone');
    assert.ok(last.includes('console-07-file + console-08-all'), 'in console it may be a folder yet: each repo has its own answer');
    assert.ok(!last.includes('api-08-all + api-09-slash'), 'a path written with a slash is a folder, though main has none yet');
  } finally { F.done(); }
  // an entry with a star inside braces, which the matcher throws on: two globs are never compiled today
  const O = repos('kit2126-odd');
  try {
    O.ticket('api-01-odd', { touches: ['api/{*.json,*.txt}'] });
    O.ticket('api-02-near', { touches: ['api/t*'] });
    const both = ['api-01-odd + api-02-near'];
    assert.deepEqual(pairs(O), both, 'odd braces: a wait today');
    settle(O, (j) => { j.generated_files = HOME_GF; });
    // ready compares a ticket with those already at work
    O.okIn(O.old, ['phase', 'build'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'api-01-odd' });
    const ready = O.runIn(O.old, ['ready'], SUP);
    assert.deepEqual({ validate: pairs(O), ready: [ready.status, /api-02-near.*api-01-odd/.test(said(ready))] }, { validate: both, ready: [0, true] }, 'odd braces: validate and ready still answer, and the two still wait');
  } finally { O.done(); }
});

test('F3 check-ticket lets only a ticket that names the exact path, judged since, change a file a tool writes', () => {
  const F = repos('kit2126-gate');
  try {
    const T = 'api/times.json', NEW = { [T]: '{ "a": 2 }\n' };
    const mk = (id, touches, files = NEW, co = F.old, br = 'main') => { F.ticket(id, { touches }); return head(F, id, co, br, files); };
    const folder = mk('api-01-folder', ['api/'], { ...NEW, 'api/app.js': 'app 2\n' });
    const glob = mk('api-02-glob', ['api/*.json']);
    const named = mk('api-03-named', [T]);
    const beside = mk('api-04-beside', ['api/app.js']);
    const gen = mk('api-05-gen', ['api/gen/'], { 'api/gen/three.sql': 'three\n' });
    const con = mk('console-01-folder', ['src/'], { 'src/times.json': '{ "a": 2 }\n' }, F.console, 'trunk');
    for (const [id, sha] of [['api-01-folder', folder], ['api-02-glob', glob], ['api-03-named', named], ['api-05-gen', gen], ['console-01-folder', con]]) assert.equal(gate(F, id, sha), '', `no setting: ${id} may change it, as today`);
    assert.match(gate(F, 'api-04-beside', beside), /changes files outside touches: api\/times\.json/);
    settle(F, (j) => { j.generated_files = HOME_GF; j.links.console.generated_files = CONSOLE_GF; });
    const tool = (f, by, why) => new RegExp(`changes ${f.replace(/\./g, '\\.')}, a file a tool writes \\(generated_files: ${by}\\): ${why}`);
    const one = gate(F, 'api-01-folder', folder);
    assert.match(one, tool(T, 'the test run', "its touches don't name that exact path"), 'through a folder');
    assert.doesNotMatch(one, /app\.js|outside touches/, 'its other file is its own, and the refusal is said once');
    assert.match(gate(F, 'api-02-glob', glob), tool(T, 'the test run', "its touches don't name that exact path"), 'through a glob');
    assert.match(gate(F, 'api-03-named', named), tool(T, 'the test run', 'the ticket names it, but nobody has judged that'), 'named, not judged');
    assert.match(gate(F, 'api-04-beside', beside), tool(T, 'the test run', "its touches don't name that exact path"), 'not in touches at all');
    assert.match(gate(F, 'api-05-gen', gen), tool('api/gen/three.sql', 'the schema dump', "its touches don't name that exact path"), 'a new file in a generated folder');
    assert.match(gate(F, 'console-01-folder', con), tool('src/times.json', 'the console test run', "its touches don't name that exact path"), 'a linked repo, its own entry');
    // a ticket that names a part is told to have that entry judged, and that it is parked first
    const part = mk('api-06-part', [`${T}#+x`]);
    assert.match(gate(F, 'api-06-part', part), /ask the supervisor to park the ticket, .*ticket judge api-06-part "api\/times\.json#\+x" --why/, 'the advice names the entry as written');
    // a judgement on the folder is none on the file
    judge(F, 'api-01-folder', 'api/');
    assert.match(gate(F, 'api-01-folder', folder), tool(T, 'the test run', "its touches don't name that exact path"), 'a judged folder');
    judge(F, 'api-03-named', T);
    assert.equal(gate(F, 'api-03-named', named), '', 'named and judged: allowed');
    // taken out of touches and put back: the judgement was for the entry as it was
    for (const touches of [['api/app.js'], [T]]) F.okIn(F.old, ['ticket', 'set', 'api-03-named', '--json', JSON.stringify({ touches })], SUP);
    assert.match(gate(F, 'api-03-named', named), tool(T, 'the test run', 'the ticket names it, but nobody has judged that'), 'judged before it was written again');
    // a part of such a file, judged, lets that part change and no other; a ticket's own records stay its own
    const P = 'api/tool.js', tool2 = (one, two, imp = 1) => `/* imports start */\nimport './dep${imp}.js';\n/* imports end */\nexport function one() { return ${one}; }\nexport function two() { return ${two}; }\n`;
    write(path.join(F.old, P), tool2(1, 1));
    F.g(['add', P], F.old);
    settle(F, (j) => { j.generated_files = [...HOME_GF, { glob: P, by: 'a generator' }, { glob: 'docs/devteam/project/tickets/**', by: 'a tool' }]; j.generated_regions = [{ glob: P, region: 'imports', check: 'true' }]; });
    F.g(['fetch', '-q', 'origin'], F.old);
    const parts = [`${P}#one`, `${P}#two`];
    const partOne = mk('api-07-one', parts, { [P]: tool2(2, 1), 'docs/devteam/project/tickets/api-07-one/spec.md': 'spec\n' });
    const partTwo = mk('api-08-two', [...parts, `${P}#+three`], { [P]: tool2(1, 2) });
    for (const id of ['api-07-one', 'api-08-two']) judge(F, id, parts[0]);
    assert.equal(gate(F, 'api-07-one', partOne), '', 'a judged part may change, and the ticket\'s own records');
    assert.match(gate(F, 'api-08-two', partTwo), /changes parts of api\/tool\.js that no judged entry of the ticket names: .*two.*not judged: api\/tool\.js#two, api\/tool\.js#\+three; ticket judge api-08-two "<entry>" --why/, 'a part named and not judged: the advice is to judge it, and names each');
    const region = mk('api-09-region', ['api/app.js'], { [P]: tool2(1, 1, 2) });
    assert.match(gate(F, 'api-09-region', region), tool(P, 'a generator', "its touches don't name that exact path"), 'a generated region in it lets nothing through');
    // another component's ticket, and two such files: each named once, and not as off its line too
    const web = mk('web-01-both', ['api/'], { ...NEW, [P]: tool2(3, 3) });
    const both = gate(F, 'web-01-both', web);
    for (const f of [T, P]) assert.equal(both.split(`changes ${f}, a file a tool writes`).length, 2, `${f} is named once`);
    assert.doesNotMatch(both, /outside the line of/, 'nor is it said to be off the component\'s line');
  } finally { F.done(); }
});

test('F4 the gate reads main\'s value, not a branch\'s or the working tree\'s; a malformed one refuses there and in validate', () => {
  const F = repos('kit2126-main');
  try {
    const S = 'docs/devteam/project/settings.md', T = 'api/times.json';
    settle(F, (j) => { j.generated_files = HOME_GF; });
    F.ticket('api-01-own', { touches: ['api/', S] });
    // the branch drops the setting itself: main's still holds it to the rule
    const w = path.join(F.base, 'wt-own');
    F.g(['worktree', 'add', '-q', '-b', 'ticket/api-01-own', w, 'origin/main'], F.old);
    editSettings(w, (j) => { delete j.generated_files; });
    write(path.join(w, T), '{ "a": 2 }\n');
    F.g(['add', '-A'], w); F.g(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'own'], w);
    const sha = F.g(['rev-parse', 'HEAD'], w);
    assert.match(gate(F, 'api-01-own', sha), /changes api\/times\.json, a file a tool writes/, 'the branch\'s own value changes nothing');
    F.edit((j) => { delete j.generated_files; });
    assert.match(gate(F, 'api-01-own', sha), /changes api\/times\.json, a file a tool writes/, 'nor does the working tree\'s');
    F.g(['checkout', '-q', '--', S], F.old);
    // and on a forge's CI, which runs check-pr
    const ci = () => said(F.runIn(F.old, ['check-pr', '--head-ref', 'ticket/api-01-own', '--sha', sha], SUP));
    assert.match(ci(), /changes api\/times\.json, a file a tool writes/, 'check-pr holds it to the rule too');
    // malformed on main
    settle(F, (j) => { j.generated_files = [HOME_GF[0], { glob: '', by: 'two\nlines', extra: 1 }, 'api/x']; j.links.console.generated_files = 'src/**'; });
    const g = gate(F, 'api-01-own', sha);
    assert.doesNotMatch(g, /a file a tool writes/, 'it counts as none');
    assert.match(g, /settings\.generated_files\[1\]: glob is a non-empty path glob/, 'and the gate refuses, saying why');
    assert.doesNotMatch(g, /links\.console/, 'home\'s ticket is refused for home\'s value');
    assert.match(ci(), /settings\.generated_files\[1\]: glob is a non-empty path glob/, 'a forge\'s CI refuses it too');
    F.ticket('console-01-any', { touches: ['src/app.js'] });
    assert.match(gate(F, 'console-01-any', head(F, 'console-01-any', F.console, 'trunk', { 'src/app.js': 'app 2\n' })), /links\.console\.generated_files: a list of \{ "glob", "by" \}/, 'console\'s for console\'s');
    const r = F.runIn(F.old, ['validate'], SUP), v = said(r);
    assert.notEqual(r.status, 0);
    assert.match(v, /settings\.generated_files\[2\]: an object/, 'validate says what is wrong with home\'s');
    assert.match(v, /links\.console\.generated_files: a list/, 'and with the link\'s');
    for (const re of [/settings\.generated_files\[1\]: glob is a non-empty path glob/, /settings\.generated_files\[1\]: by says what writes it/, /settings\.generated_files\[1\]: "extra" is not a field \(glob, by\)/, /settings\.generated_files\[2\]: an object \{ "glob", "by" \}/, /links\.console\.generated_files: a list of \{ "glob", "by" \}/]) assert.match(v, re);
    assert.doesNotMatch(v, /generated_files\[0\]|links\.companion\.generated_files/);
    // braces the matcher throws on or misreads
    F.ticket('api-02-too', { touches: ['api/'] });
    for (const glob of ['api/{*.json,*.txt}', 'api/{a?,b}', 'api/{a,b', 'api/a,b}', 'api/{a,{b,c}}']) {
      settle(F, (j) => { j.generated_files = [{ glob, by: 'a tool' }]; delete j.links.console.generated_files; });
      const why = /settings\.generated_files\[0\]: glob's braces hold plain names only/;
      assert.match(gate(F, 'api-01-own', sha), why, `braces: the gate still answers, and refuses ${glob}`);
      assert.match(said(F.runIn(F.old, ['validate'], SUP)), why, `braces: so does validate for ${glob}`);
    }
  } finally { F.done(); }
});

test('F5 it is a setting in plain words, unset by default, the owner\'s gate-change', () => {
  const F = multiFixture('kit2126-setting');
  try {
    assert.equal(F.okIn(F.old, ['settings', '--get', 'generated_files']), '', 'unset: no default for an instance to take');
    const e = json(F.okIn(F.old, ['dashboard-data'])).settings_all.find((x) => x.key === 'generated_files');
    assert.deepEqual({ ...e, description: null }, { key: 'generated_files', group: 'Merging and checks', name: 'Files a tool writes', description: null, shown: 'count', value: 0, set: false, default: 0, owner_only: 'gate-change' }, 'its row on the Settings page');
    assert.equal(e.description, 'claiming their folder doesn\'t cover them or make tickets wait; only a ticket that names one exactly, and was checked for it, may change it');
  } finally { F.done(); }
});

test('F6 a landing that changes it is refused without the owner\'s gate-change answer, and passes with it', () => {
  const F = multiFixture('kit2126-landing');
  try {
    chore(F, 'gen', (w) => editSettings(w, (j) => { j.generated_files = HOME_GF; }));
    const bare = merge(F, 'gen');
    assert.notEqual(bare.status, 0, bare.text);
    assert.match(bare.text, /changes owner settings: generated_files \(gate-change\); the owner's answer is needed/, 'refused, naming the class');
    const other = merge(F, 'gen', '--approved', ask(F, 'governance-edit'));
    assert.notEqual(other.status, 0, 'an answer of another class is not it');
    const yes = merge(F, 'gen', '--approved', ask(F, 'gate-change'));
    assert.equal(yes.status, 0, yes.text);
  } finally { F.done(); }
});

test('F7 link set keeps a list on a repo link as a list, asks for a gate-change, and validate passes it; a value that is no list of objects is refused before the owner is asked', () => {
  const T = setup('kit2126-link');
  try {
    const value = JSON.stringify(CONSOLE_GF), n = T.questionCount();
    for (const bad of ['src/**', '["src/**"]', '{"glob":"src/**"}']) {
      const r = T.run(['link', 'set', 'console', 'generated_files', bad]);
      assert.notEqual(r.status, 0, bad);
      assert.match(r.err, /links\.console: generated_files is a list of objects/, bad);
    }
    assert.equal(T.questionCount(), n, 'nothing asked');
    const { qid } = T.ask(['link', 'set', 'console', 'generated_files', value]);
    assert.equal(T.question(qid).class, 'gate-change');
    T.yes(qid);
    T.ok(['link', 'set', 'console', 'generated_files', value, '--approved', qid]);
    assert.deepEqual(T.links().console.generated_files, CONSOLE_GF, 'a list, not its text');
    assert.doesNotMatch(said(T.run(['validate'])), /generated_files/);
    assert.equal(json(T.ok(['links', '--json'])).links?.find?.((l) => l.id === 'companion')?.effective?.generated_files?.length ?? 0, 0, 'another link has none');
  } finally { T.done(); }
});
