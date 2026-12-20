// The carry-over rule (kit-1747): the old dashboard pages are being rebuilt as apps, so a change to an
// old page also changes its app, or adds an entry naming the open ticket that will port it. The rules,
// and the entry's shape, are in test/split/ledger/carry-over/README.md.
// The live tests compare HEAD with its base: where the branch left origin/main, else HEAD's first
// parent (a PR's merge commit in CI, a merge on main). CI checks out one commit, so there the base is
// fetched from origin into a scratch repo; a base that can't be read fails the test, it never skips.
// The F tests judge small made-up trees and repos.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { OLD_PAGES, PAGES } from './split/parity.mjs';
import { cliRead } from './lib/cli-source.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'carry-over-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const FOLDER = 'test/split/ledger/carry-over';
const BEFORE = `${FOLDER}/before.json`;
const pageEntry = (commit) => `test/split/ledger/pages/${commit}.json`;
// devteam-ui.js and devteam-ui.css are no page of their own: the dashboard serves them
const appOf = (page) => PAGES.find((p) => p.old === page)?.app ?? 'dashboard';
const TICKET = /^[a-z][a-z0-9]*-\d+(-[a-z0-9]+)+$/;

// ---- what counts as a change: the text without its comments, and with its whitespace settled ----
// A comment is dropped only where the code around it is read: not in a string, template or regex.
// Whitespace is dropped where it only lays the text out, and kept where it says something: strings and
// regexes keep theirs as written; template text and markup keep one space for a run, and none for a line
// break beside a tag; code keeps one only between two words; CSS keeps one only where it can separate.
const REGEX_AFTER = '(,=:[!&|?{};+-*%<>~^';
const REGEX_WORDS = new Set(['return', 'typeof', 'case', 'in', 'of', 'void', 'delete', 'throw', 'new', 'else', 'do', 'yield', 'await', 'instanceof']);
const asIs = (text) => text;
// kept whitespace is moved out of \s until the code around it is settled, so it never counts as layout
const keep = (text) => text.replace(/\s/g, (c) => String.fromCharCode(0xe000 + (c.charCodeAt(0) & 0xff)));
const markup = (text, brk = ' ') => text.replace(/\s+/g, (m, at) => (m.includes('\n') ? (text[at - 1] === '>' || text[at + m.length] === '<' ? '' : brk) : ' '));
function jsNoComments(src, { string = asIs, template = asIs } = {}) {
  const n = src.length;
  let out = '', i = 0, last = '', word = '', depth = 0;
  const open = []; // the brace depth at each ${ not yet closed
  const take = (to, as, how = asIs) => { out += how(src.slice(i, to)); i = to; last = as; word = ''; };
  const until = (k, end) => { while (k < n && !end(k)) k += src[k] === '\\' ? 2 : 1; return k; };
  const text = (from) => {
    const k = until(from, (j) => src[j] === '`' || (src[j] === '$' && src[j + 1] === '{'));
    if (src[k] === '$') { open.push(depth); take(k + 2, '{', template); } else take(k + 1, 'x', template);
  };
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (c === '/' && d === '/') { const e = src.indexOf('\n', i); i = e < 0 ? n : e; }
    else if (c === '/' && d === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; out += ' '; }
    else if (c === "'" || c === '"') take(until(i + 1, (k) => src[k] === c || src[k] === '\n') + 1, 'x', string);
    else if (c === '`') text(i + 1);
    else if (c === '}' && open.length && open[open.length - 1] === depth) { open.pop(); text(i + 1); }
    else if (c === '/' && (last === '' || REGEX_AFTER.includes(last) || REGEX_WORDS.has(word))) {
      let set = false;
      take(until(i + 1, (k) => { if (src[k] === '[') set = true; else if (src[k] === ']') set = false; return src[k] === '\n' || (src[k] === '/' && !set); }) + 1, 'x', string);
    } else if (/[\w$]/.test(c)) { let k = i; while (k < n && /[\w$]/.test(src[k])) k++; const w = src.slice(i, k); take(k, 'x'); word = w; }
    else if (/\s/.test(c)) { out += c; i++; }
    else if ((c === '+' || c === '-') && c === d) take(i + 2, 'x'); // i++ / n is a division
    else { if (c === '{') depth++; else if (c === '}') depth--; take(i + 1, c); }
  }
  return out;
}
const jsSettled = (src) => {
  const t = jsNoComments(src, { string: keep, template: (text) => keep(markup(text, '\n')) });
  return t.replace(/\s+/g, (m, at) => { const a = t[at - 1] ?? '', b = t[at + m.length] ?? ''; return (/[\w$]/.test(a) && /[\w$]/.test(b)) || (a === b && '+-/'.includes(a)) ? ' ' : ''; });
};
const cssNoComments = (src, string = asIs) => src.replace(/"(?:\\[\s\S]|[^"\\\n])*"|'(?:\\[\s\S]|[^'\\\n])*'|\/\*[\s\S]*?(?:\*\/|$)/g, (m) => (m[0] === '/' ? '' : string(m)));
const cssSettled = (src) => cssNoComments(src, keep).replace(/\s+/g, ' ').replace(/(^|[{};,:(>]) /g, '$1').replace(/ (?=[{};,)>]|$)/g, '');
const isJs = (tag) => { const t = /\stype\s*=\s*["']?([^"'\s>]*)/i.exec(tag)?.[1]; return !t || /^(module|text\/javascript|application\/javascript)$/i.test(t); };
// a comment, a script and its body, a style and its body, or any other tag (its attributes hold no comment)
const HTML_PART = /<!--[\s\S]*?(?:-->|$)|(<script\b[^>]*>)([\s\S]*?)(?=<\/script|$)|(<style\b[^>]*>)([\s\S]*?)(?=<\/style|$)|<[a-z](?:"[^"]*"|'[^']*'|[^'">])*>/gi;
function htmlNoComments(src, { js = jsNoComments, css = cssNoComments, text = asIs } = {}) {
  let out = '', held = '', at = 0;
  for (const m of src.matchAll(HTML_PART)) {
    held += src.slice(at, m.index);
    at = m.index + m[0].length;
    if (m[1]) { out += text(held + m[1]) + (isJs(m[1]) ? js(m[2]) : m[2]); held = ''; }
    else if (m[3]) { out += text(held + m[3]) + css(m[4]); held = ''; }
    else if (!m[0].startsWith('<!--')) held += m[0];
  }
  return out + text(held + src.slice(at));
}
const htmlSettled = (src) => htmlNoComments(src, { js: jsSettled, css: cssSettled, text: markup });
const READERS = { '.html': htmlSettled, '.js': jsSettled, '.mjs': jsSettled, '.ts': jsSettled, '.css': cssSettled };
const said = (file, text) => (text === null ? null : (READERS[path.extname(file)] ?? markup)(text).trim());

// ---- the rules ----
// A tree is { ids: Map(path -> blob id), text(path) -> string, or null where there is no such file }.
const changed = (file, base, head) => base.ids.get(file) !== head.ids.get(file) && said(file, base.text(file)) !== said(file, head.text(file));
const entryFiles = (tree) => [...tree.ids.keys()].filter((f) => path.posix.dirname(f) === FOLDER && f.endsWith('.json') && f !== BEFORE).sort();
const json = (text) => { try { return JSON.parse(text); } catch { return null; } };
const isMap = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

// what is wrong with the entry files: none may be unreadable, whoever added it
function badEntries(head) {
  return entryFiles(head).flatMap((f) => {
    const pages = json(head.text(f))?.pages;
    if (!isMap(pages) || !Object.keys(pages).length) return [`${f}: wants { "pages": { "<old page>": "<ticket id>" } }`];
    return Object.entries(pages).flatMap(([page, ticket]) => [
      ...(OLD_PAGES.includes(page) ? [] : [`${f}: ${page} is not an old page (${OLD_PAGES.join(', ')})`]),
      ...(typeof ticket === 'string' && TICKET.test(ticket) ? [] : [`${f}: ${JSON.stringify(ticket)} is not a full ticket id, such as "abc-12-port-the-menu"`]),
    ]);
  });
}

// the old pages changed between base and head with neither half, each as the message its author reads
function owed(base, head, branch = null) {
  const appFiles = [...new Set([...base.ids.keys(), ...head.ids.keys()])];
  const ported = (app) => appFiles.some((f) => (f.startsWith(`apps/${app}/src/`) || f.startsWith(`apps/${app}/public/`)) && changed(f, base, head));
  const added = entryFiles(head).filter((f) => !base.ids.has(f)).map((f) => json(head.text(f))?.pages).filter(isMap);
  const named = (page) => added.some((pages) => typeof pages[page] === 'string' && TICKET.test(pages[page]));
  const pages = OLD_PAGES.filter((page) => changed(page, base, head) && !ported(appOf(page)) && !named(page));
  if (!pages.length) return null;
  const stem = (branch ?? '').replace(/[^A-Za-z0-9.-]+/g, '-') || 'your-branch';
  let file = `${FOLDER}/${stem}.json`;
  for (let n = 2; head.ids.has(file); n++) file = `${FOLDER}/${stem}-${n}.json`;
  return [
    'This branch changes old dashboard pages and leaves the new apps behind:',
    ...pages.map((page) => `  ${page}, whose app is apps/${appOf(page)}`),
    'Make the same change in the app (its src/ or public/), in this branch.',
    'Or commit this new file, with the id of the open ticket that will port it in place of <ticket id>:',
    `  ${file}`,
    `  ${JSON.stringify({ pages: Object.fromEntries(pages.map((page) => [page, '<ticket id>'])) })}`,
    `The rules are in ${FOLDER}/README.md.`,
  ].join('\n');
}

// what is owed already stays recorded: the list of changes from before the rule only gets shorter, a commit
// leaves it for its page entry, and no carry-over entry goes. With the folder's README and no list, the list
// was cleared: it can't come back.
function recordProblems(base, head) {
  const read = (tree) => { const t = tree.text(BEFORE); return t === null ? null : json(t)?.commits; };
  const now = read(head), was = read(base) ?? (base.ids.has(`${FOLDER}/README.md`) ? [] : null);
  const entered = (c) => { const e = json(head.text(pageEntry(c))); return e?.commit === c && isMap(e.pages) && Object.keys(e.pages).length > 0 && Object.values(e.pages).every((id) => typeof id === 'string' && TICKET.test(id)); };
  if (now !== null && !(Array.isArray(now) && now.every((c) => /^[0-9a-f]{40}$/.test(c)) && new Set(now).size === now.length)) return [`${BEFORE}: wants { "commits": ["<full commit sha>", …] }, each once`];
  if (!was) return [];
  return [
    ...entryFiles(base).filter((f) => !head.ids.has(f)).map((f) => `${f} is gone: an entry stays, under its own name, as the record of what was owed.`),
    ...(now ?? []).filter((c) => !was.includes(c)).map((c) => `${c} can't be added to ${BEFORE}: it holds only changes from before the rule. Add a carry-over entry instead (${FOLDER}/README.md).`),
    ...was.filter((c) => !(now ?? []).includes(c) && !entered(c)).map((c) => `${c} left ${BEFORE} without its entry: add ${pageEntry(c)} (test/split/ledger/pages/README.md).`),
  ];
}

// ---- git: HEAD, and the commit it is judged against ----
const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))), GIT_TERMINAL_PROMPT: '0' };
const run = (repo, args, o = {}) => spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8', env, maxBuffer: 1 << 28, ...o });
const git = (repo, ...args) => { const r = run(repo, args); assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`); return r.stdout; };
const ask = (repo, ...args) => { const r = run(repo, args); return r.status === 0 ? r.stdout.trim() : ''; };
function treeAt(repo, sha) {
  const ids = new Map(git(repo, 'ls-tree', '-r', '-z', sha, '--', 'docs/devteam/dashboard', 'apps', 'test/split/ledger').split('\0').filter(Boolean).map((l) => { const [meta, file] = l.split('\t'); return [file, meta.split(' ')[2]]; }));
  return { ids, text: (file) => (ids.has(file) ? git(repo, 'cat-file', 'blob', ids.get(file)) : null) };
}
// The base's fetch: a try, then one more after each wait, so a short outage passes. 110 s at most, under
// the 120 s that test/run.mjs may give a file this quick (FIT), so git's own words are what fails.
const FETCH = { tryMs: 30000, waits: [5000, 15000], pause: (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms) };
// { repo, sha } to read the base from, or null for a commit with no parent
function baseOf(repo, opts = {}) {
  const { tryMs, waits, pause } = { ...FETCH, ...opts };
  const head = git(repo, 'rev-parse', 'HEAD').trim();
  const left = ask(repo, 'merge-base', 'HEAD', 'refs/remotes/origin/main');
  if (left && left !== head) return { repo, sha: left };
  // the commit's own text names its parents even in a shallow checkout, where HEAD^ doesn't resolve
  const sha = /^parent ([0-9a-f]+)$/m.exec(git(repo, 'cat-file', 'commit', 'HEAD').split('\n\n')[0])?.[1];
  if (!sha) return null;
  if (ask(repo, 'rev-parse', '--verify', '--quiet', `${sha}^{commit}`)) return { repo, sha };
  const scratch = fs.mkdtempSync(path.join(tmp, 'base-'));
  git(scratch, 'init', '-q');
  const url = git(repo, 'remote', 'get-url', 'origin').trim();
  let said = '';
  for (const wait of [0, ...waits]) {
    if (wait) pause(wait);
    const r = run(scratch, ['fetch', '-q', '--depth=1', '--no-tags', url, sha], { timeout: tryMs });
    if (r.status === 0) return { repo: scratch, sha };
    said = r.stderr.trim() || (r.error?.code === 'ETIMEDOUT' ? `nothing in ${tryMs / 1000} s` : r.error?.message ?? r.signal);
  }
  throw new Error(`can't read the base ${sha}, to see which old pages changed. In ${waits.length + 1} tries, git fetch last said: ${said}`);
}
// the two trees to compare. With no base there is nothing to judge, so the tests skip; a base that can't be
// read is an error, thrown where a test asks for the trees, so the tests that don't need it still run
function sides(repo, opts) {
  let at = null, unread = null;
  try { at = baseOf(repo, opts); } catch (e) { unread = e; }
  const skip = at || unread ? false : 'this repository holds one commit, so there is no change to judge';
  return { at, skip, trees: () => { if (unread) throw unread; return { base: treeAt(at.repo, at.sha), head: treeAt(repo, 'HEAD') }; } };
}

// ---- live: this checkout ----
const { at, skip, trees } = sides(root);

test('L1: every old page this branch changes is changed in its app too, or has a carry-over entry', { skip }, () => {
  const { base, head } = trees();
  const why = owed(base, head, process.env.GITHUB_HEAD_REF || ask(root, 'symbolic-ref', '--quiet', '--short', 'HEAD'));
  assert.equal(why, null, `${why}\n(HEAD is judged against ${at?.sha})`);
});
test('L2: the list of changes from before the rule only gets shorter, and every entry stays', { skip }, () => {
  const { base, head } = trees();
  assert.deepEqual(recordProblems(base, head), []);
});
test('L3: every carry-over entry names old pages and full ticket ids', () => {
  assert.deepEqual(badEntries(treeAt(root, 'HEAD')), []);
});
test("L4: the old pages' scripts still parse without their comments, so nothing but comments was dropped", () => {
  for (const page of OLD_PAGES.filter((p) => fs.existsSync(path.join(root, p)))) {
    const text = cliRead(fs.readFileSync, fs, path.join(root, page), 'utf8');
    const scripts = page.endsWith('.js') ? [jsNoComments(text)] : [...htmlNoComments(text).matchAll(/(<script\b[^>]*>)([\s\S]*?)<\/script/gi)].filter((m) => isJs(m[1]) && !/\smodule\b|["'=]module\b/i.test(m[1])).map((m) => m[2]);
    for (const [i, s] of scripts.entries()) assert.doesNotThrow(() => new vm.Script(s, { filename: `${page} script ${i + 1}` }));
  }
});

// ---- fixtures ----
// the machine's git settings (hooks, protocols, remote names) are not what a fixture repo tests
function plainGit(t) {
  Object.assign(env, { GIT_CONFIG_GLOBAL: os.devNull, GIT_CONFIG_NOSYSTEM: '1' });
  t.after(() => { delete env.GIT_CONFIG_GLOBAL; delete env.GIT_CONFIG_NOSYSTEM; });
}
const INDEX = 'docs/devteam/dashboard/index.html', HUB = 'docs/devteam/dashboard/hub.html';
const PAGE = '<!doctype html>\n<style>\n.a { color: red; }\n</style>\n<p>Hi</p>\n<script>\nconst a = 1;\n</script>\n';
const tree = (files) => ({ ids: new Map(Object.entries(files).map(([f, t]) => [f, t])), text: (f) => files[f] ?? null });
const BASE = { [INDEX]: PAGE, [HUB]: PAGE, 'apps/dashboard/src/a.ts': 'export const a = 1;\n', 'apps/dashboard/package.json': '{}', 'apps/hub/src/h.ts': 'export const h = 1;\n' };
const NEW = PAGE.replace('a = 1', 'a = 2');
const entry = (pages) => JSON.stringify({ pages });
const judged = (files, base = {}) => owed(tree({ ...BASE, ...base }), tree({ ...BASE, ...base, ...files }), 'operator/new menu');

test('F1: a page changed alone fails, and the message gives the file to add and its content', () => {
  const why = judged({ [INDEX]: NEW });
  assert.ok(why, 'a page changed alone is owed');
  assert.ok(why.includes(`${INDEX}, whose app is apps/dashboard`), why);
  assert.ok(why.includes(`\n  ${FOLDER}/operator-new-menu.json\n  {"pages":{"${INDEX}":"<ticket id>"}}\n`), why);
  assert.ok(!why.includes(HUB), 'a page that did not change is not named');
  // the file as printed, with a ticket id in it, is an entry that passes
  assert.equal(judged({ [INDEX]: NEW, [`${FOLDER}/operator-new-menu.json`]: entry({ [INDEX]: 'kit-9-port-menu' }) }), null);
  const apps = Object.fromEntries(OLD_PAGES.map((page) => [path.posix.basename(page), /whose app is apps\/(\w+)/.exec(judged({ [page]: 'x' }, { [page]: 'y' }) ?? '')?.[1]]));
  assert.deepEqual(apps, { 'index.html': 'dashboard', 'hub.html': 'hub', 'canvas.html': 'dashboard', 'browser.html': 'dashboard', 'devteam-ui.js': 'dashboard', 'devteam-ui.css': 'dashboard' }, 'each page is watched, with its app');
  const taken = { [`${FOLDER}/operator-new-menu.json`]: entry({ [INDEX]: 'kit-9-port-menu' }) };
  assert.ok(judged({ [INDEX]: NEW }, taken)?.includes(`${FOLDER}/operator-new-menu-2.json`), 'a name already used is not offered again');
  assert.ok(judged({ [INDEX]: null })?.includes(INDEX), 'a page removed is a change');
});
test("F2: the page's own app changed in the same branch passes; another app, its other files or a comment don't", () => {
  assert.equal(judged({ [INDEX]: NEW, 'apps/dashboard/src/a.ts': 'export const a = 2;\n' }), null);
  assert.equal(judged({ [INDEX]: NEW, 'apps/dashboard/src/new.ts': 'export const b = 1;\n' }), null, 'a new app file');
  assert.equal(judged({ [INDEX]: NEW, 'apps/dashboard/public/icon.svg': '<svg/>' }), null, 'a public file');
  assert.ok(judged({ [INDEX]: NEW, 'apps/hub/src/h.ts': 'export const h = 2;\n' }), "the hub's app is not the dashboard's");
  assert.ok(judged({ [HUB]: NEW, 'apps/dashboard/src/a.ts': 'export const a = 2;\n' }), "the dashboard's app is not the hub's");
  assert.ok(judged({ [INDEX]: NEW, 'apps/dashboard/package.json': '{ "private": true }' }), 'a package file is no port');
  assert.ok(judged({ [INDEX]: NEW, 'apps/dashboard/src/a.ts': '// later\nexport const a = 1;\n' }), 'a comment is no port');
});
test('F3: an entry counts when this branch adds it, for the pages it names, with a full ticket id', () => {
  const f = `${FOLDER}/x.json`;
  assert.equal(judged({ [INDEX]: NEW, [f]: entry({ [INDEX]: 'kit-9-port-menu' }) }), null);
  const old = { [f]: entry({ [INDEX]: 'kit-9-port-menu' }) };
  assert.ok(judged({ [INDEX]: NEW }, old), "an earlier change's entry");
  assert.ok(judged({ [INDEX]: NEW, [f]: entry({ [INDEX]: 'kit-10-port-more' }) }, old), "an earlier change's entry, edited");
  assert.ok(judged({ [INDEX]: NEW, [f]: entry({ [HUB]: 'kit-9-port-menu' }) }), 'an entry for another page');
  for (const id of ['', '<ticket id>', '#1334', 'kit-9', 'later', 'a'.repeat(40), 9, null]) {
    const files = { [INDEX]: NEW, [f]: entry({ [INDEX]: id }) };
    assert.ok(judged(files), `${JSON.stringify(id)} names no ticket`);
    assert.equal(badEntries(tree(files)).length, 1, `${JSON.stringify(id)} is a bad entry`);
  }
  for (const text of ['{', '[]', '{}', '{"pages":[]}', '{"pages":{}}', entry({ 'README.md': 'kit-9-port-menu' })]) assert.equal(badEntries(tree({ [f]: text })).length, 1, text);
  assert.deepEqual(badEntries(tree({ [f]: entry({ [INDEX]: 'kit-9-port-menu' }), [BEFORE]: '{"commits":[]}', [`${FOLDER}/README.md`]: '#' })), []);
});
test('F4: a comment-only or whitespace-only change to a page needs no entry', () => {
  const same = (from, to) => assert.equal(judged({ [INDEX]: to }, { [INDEX]: from }), null, `${from}\n=>\n${to}`);
  same(PAGE, PAGE.replace('<p>', '<!-- a <script> in a comment -->\n  <p>'));
  same(PAGE, PAGE.replace('.a {', '/* why */\n.a {'));
  same(PAGE, PAGE.replace('const a = 1;', '// why: it\'s `one`\nconst a = /* one */ 1; // "done"'));
  same(PAGE, PAGE.replace('const a = 1;', 'const a =\n\n\t1;').replace('<p>Hi</p>', '<p>\n  Hi\n</p>'));
  same(PAGE, PAGE.replaceAll('\n', '\r\n'));
  same(PAGE, PAGE.replace('<p>Hi</p>\n', '<p>Hi</p>'));
  same('<style>.a, .b > i { color: red; }</style>', '<style>.a,\n.b>i{\n  color:red;\n}</style>');
  const js = (code) => `<script>\n${code}\n</script>\n`;
  same(js('const r = /[/`]/; // a'), js('const r = /[/`]/; // b'));
  same(js('const t = `${f(`x`)}`; // a'), js('const t = `${f(`x`)}`; // b'));
  same(js('const t = `${{ a: 1 }.a /* a */}`;'), js('const t = `${{ a: 1 }.a /* b */}`;'));
  same(js('const f = () => { return /`/; }; // a'), js('const f = () => { return /`/; }; // b'));
  same(js('const d = a / b; // a'), js('const d = a / b; // b'));
  same(js('const d = i++ / n; // a'), js('const d = i++ / n; // b'));
  same(js('const t = `<b>\n<i>${a}</i></b>`;'), js('const t = `<b>\n    <i>${a}</i>\n  </b>`;'));
  const ui = 'docs/devteam/dashboard/devteam-ui.css';
  assert.equal(judged({ [ui]: '.a{} /* b */' }, { [ui]: '.a {}' }), null, 'a stylesheet of its own');
});
test('F5: a real change that looks like a comment still needs an entry', () => {
  const js = (code) => `<script>\n${code}\n</script>\n`;
  const differs = (from, to) => assert.ok(judged({ [INDEX]: to }, { [INDEX]: from }), `${from}\n=>\n${to}`);
  differs(js("const u = 'https://a.example';"), js("const u = 'https://b.example';"));
  differs(js('const u = `https://${h}/a`;'), js('const u = `https://${h}/b`;'));
  differs(js('const t = `${f(`//`)} /* a */`;'), js('const t = `${f(`//`)} /* b */`;'));
  differs(js('const t = `${{ a: 1 }.a} // a`;'), js('const t = `${{ a: 1 }.a} // b`;'));
  differs(js('const r = /[/]/, s = 1;'), js('const r = /[/]/, s = 2;'));
  differs(js('const r = /\\/\\/a/;'), js('const r = /\\/\\/b/;'));
  differs(js('const d = a / b; /* x */ f(1);'), js('const d = a / b; /* x */ f(2);'));
  differs('<style>.a::after { content: "/* a */"; }</style>', '<style>.a::after { content: "/* b */"; }</style>');
  differs('<p title="<!-- a -->">x</p>', '<p title="<!-- b -->">x</p>');
  // whitespace that says something
  differs(js("const s = a.join(' ');"), js("const s = a.join('');"));
  differs(js("const s = 'a  b';"), js("const s = 'a b';"));
  differs(js('const r = / a/;'), js('const r = /a/;'));
  differs(js('const t = `${a} ${b}`;'), js('const t = `${a}${b}`;'));
  differs(js('const t = `a\nb`;'), js('const t = `a b`;'));
  differs(js('f(a + +b);'), js('f(a ++b);'));
  differs(js('typeof x;'), js('typeofx;'));
  differs('<style>.a .b { top: 0; }</style>', '<style>.a.b { top: 0; }</style>');
  differs('<style>.a { font: "A B"; }</style>', '<style>.a { font: "AB"; }</style>');
  differs('<p>Not saved</p>', '<p>Notsaved</p>');
  differs('<p>a <b>b</b></p>', '<p>a<b>b</b></p>');
  differs('<p>https://a.example</p>', '<p>https://b.example</p>');
  differs('<script type="text/plain">// a</script>', '<script type="text/plain">// b</script>');
});
test('F6: the list from before the rule takes no new commit and drops one only for its page entry; no entry goes', () => {
  const a = 'a'.repeat(40), b = 'b'.repeat(40);
  const list = (...commits) => ({ [BEFORE]: JSON.stringify({ commits }) });
  const landed = { [`${FOLDER}/README.md`]: '#' };
  const of = (base, head) => recordProblems(tree({ ...landed, ...base }), tree({ ...landed, ...head }));
  const ported = (commit) => ({ [pageEntry(commit)]: JSON.stringify({ commit, pages: { [INDEX]: 'kit-9-port-menu' } }) });
  assert.deepEqual(recordProblems(tree({}), tree({ ...landed, ...list(a, b) })), [], 'the change that brings the list');
  assert.match(of({}, list(a)).join('\n'), /can't be added/, 'a list brought back after it was cleared');
  assert.equal(recordProblems(tree(list(a)), tree(list(a, b))).length, 1, 'a list with no README beside it');
  assert.deepEqual(of(list(a, b), list(a, b)), []);
  assert.deepEqual(of(list(a, b), { ...list(a), ...ported(b) }), []);
  for (const e of [{}, { commit: b }, { commit: b, pages: {} }, { commit: a, pages: { [INDEX]: 'kit-9-port-menu' } }, { commit: b, pages: { [INDEX]: 'later' } }, { commit: b, pages: { [INDEX]: 9 } }]) assert.equal(of(list(a, b), { ...list(a), [pageEntry(b)]: JSON.stringify(e) }).length, 1, `${JSON.stringify(e)} is no page entry for the commit`);
  const kept = { [`${FOLDER}/x.json`]: entry({ [INDEX]: 'kit-9-port-menu' }) };
  assert.deepEqual(of(kept, { ...kept, [`${FOLDER}/y.json`]: entry({ [INDEX]: 'kit-9-port-menu' }) }), []);
  assert.match(of(kept, { [`${FOLDER}/y.json`]: kept[`${FOLDER}/x.json`] }).join('\n'), /x\.json is gone/, 'an entry renamed');
  assert.match(of(list(a), list(a, b)).join('\n'), new RegExp(`^${b} can't be added to ${BEFORE}`));
  assert.match(of(list(a), list(b)).join('\n'), new RegExp(`${b} can't be added[^]*${a} left`), 'one out, one in');
  assert.match(of(list(a, b), list(a)).join('\n'), new RegExp(`^${b} left ${BEFORE} without its entry: add ${pageEntry(b)}`));
  assert.equal(of(list(a, b), {}).length, 2, 'the list removed whole');
  for (const text of ['{', '{}', '{"commits":["abc"]}', JSON.stringify({ commits: [a, a] })]) assert.match(of(list(a), { [BEFORE]: text }).join('\n'), /wants/, text);
});
test('F7: the base is where the branch left main, else the first parent, fetched when the checkout is one commit deep', (t) => {
  plainGit(t);
  const R = path.join(tmp, 'origin');
  fs.mkdirSync(R);
  const g = (...a) => git(R, '-c', 'user.name=t', '-c', 'user.email=t@localhost', '-c', 'commit.gpgsign=false', ...a).trim();
  const commit = (files, msg) => { for (const [f, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(R, f)), { recursive: true }); fs.writeFileSync(path.join(R, f), t); } g('add', '-A'); g('commit', '-q', '-m', msg); return g('rev-parse', 'HEAD'); };
  g('init', '-q', '-b', 'main');
  g('config', 'uploadpack.allowAnySHA1InWant', 'true');
  commit(BASE, 'start');
  assert.equal(baseOf(R), null, 'one commit: nothing to judge');
  assert.match(sides(R).skip, /one commit/);
  const left = g('rev-parse', 'HEAD');
  g('checkout', '-q', '-b', 'ticket/x');
  commit({ [INDEX]: NEW }, 'the page');
  const tip = commit({ 'notes.txt': 'more' }, 'and more');
  g('checkout', '-q', 'main');
  const moved = commit({ [HUB]: NEW, 'apps/hub/src/h.ts': 'export const h = 2;\n' }, "main's own change, with its app");
  g('merge', '-q', '--no-ff', '-m', 'the PR merged', 'ticket/x');

  // a branch: both of its commits count, and what main did since does not
  const clone = path.join(tmp, 'clone');
  git(tmp, 'clone', '-q', R, clone);
  git(clone, 'update-ref', 'refs/remotes/origin/main', moved);
  git(clone, 'checkout', '-q', '--detach', tip);
  assert.deepEqual(baseOf(clone), { repo: clone, sha: left });
  assert.match(owed(treeAt(clone, left), treeAt(clone, 'HEAD')), /index\.html/);

  // CI: the merge commit alone
  const ci = path.join(tmp, 'ci');
  git(tmp, 'clone', '-q', '--depth=1', `file://${R}`, ci);
  assert.equal(ask(ci, 'rev-parse', '--verify', '--quiet', 'HEAD^1'), '', 'the base is not in the checkout');
  const got = baseOf(ci);
  assert.equal(got.sha, moved);
  assert.notEqual(got.repo, ci, 'fetched beside the checkout, not into it');
  const why = owed(treeAt(got.repo, got.sha), treeAt(ci, 'HEAD'));
  assert.ok(why.includes(INDEX) && !why.includes(HUB), why);
});
test("F8: a base that can't be fetched is tried three times, 110 s at most, then is an error, never a skip or a pass", async (t) => {
  plainGit(t);
  const R = path.join(tmp, 'f8'), ci = path.join(tmp, 'f8-ci'), gone = path.join(tmp, 'f8-gone');
  fs.mkdirSync(R);
  const commit = (msg) => { git(R, '-c', 'user.name=t', '-c', 'user.email=t@localhost', '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', msg); return git(R, 'rev-parse', 'HEAD').trim(); };
  git(R, 'init', '-q', '-b', 'main');
  git(R, 'config', 'uploadpack.allowAnySHA1InWant', 'true');
  const sha = commit('one');
  commit('two');
  git(tmp, 'clone', '-q', '--depth=1', `file://${R}`, ci);
  git(ci, 'remote', 'set-url', 'origin', gone);

  // refused each time
  let waits = [];
  const pause = (ms) => { waits.push(ms); };
  assert.throws(() => baseOf(ci, { pause }), new RegExp(`can't read the base ${sha}.* In 3 tries, git fetch last said: .*f8-gone`), "git's own words");
  assert.deepEqual(waits, [5000, 15000], 'a wait before each new try');
  const s = sides(ci, { pause });
  assert.equal(s.skip, false, 'never a skip');
  assert.throws(s.trees, /can't read the base/);

  // no answer: the port takes the connection and says nothing
  const mute = net.createServer(() => {});
  await new Promise((r) => mute.listen(0, '127.0.0.1', r));
  t.after(() => mute.close());
  git(ci, 'remote', 'set-url', 'origin', `git://127.0.0.1:${mute.address().port}/x`);
  const began = Date.now();
  assert.throws(() => baseOf(ci, { pause, tryMs: 500 }), /In 3 tries, git fetch last said: nothing in 0\.5 s/);
  assert.ok(Date.now() - began < 30000, 'each try is stopped at its limit (1.5 s here; the bound is loose for a slow machine)');
  assert.ok(FETCH.tryMs * (FETCH.waits.length + 1) + FETCH.waits.reduce((a, b) => a + b) <= 110000, 'every try and wait fits in 110 s');

  // refused once, then back
  git(ci, 'remote', 'set-url', 'origin', gone);
  waits = [];
  const got = baseOf(ci, { pause: (ms) => { waits.push(ms); fs.symlinkSync(R, gone); } });
  assert.equal(got.sha, sha);
  assert.equal(git(got.repo, 'rev-parse', `${sha}^{commit}`).trim(), sha, 'the base is there to read');
  assert.deepEqual(waits, [5000], 'one wait, then it passes');
});
