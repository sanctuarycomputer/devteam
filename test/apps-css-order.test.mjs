// kit-1075: the dashboard's CSS loads in index.html's region order from one entry stylesheet. The shell imports
// views/shell/regions.css first, and it holds only @imports: each region's file in index.html's order, a component's
// own CSS just before the view file it moved from (apps-ui U9). So a view's rules and the shell's meet in one flat
// cascade, as in index.html, decided by specificity and then by that order, not by the order the bundler emits files.
// O1: following the entry's @imports gives index.html's regions in index.html's order, each once, and every region
//     in the dashboard's CSS is reached that way.
// O2: the shell's module imports ./regions.css first, and no other stylesheet.
// O3: no view stylesheet that holds a region holds a rule outside its regions: the restated tails that undid load order
//     (board, words, settings, loop, viewer) are gone.
// O4: on the built /, each region's rules come after every rule of the region before it, whatever file holds it
//     (skipped when not built).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cliRead } from './lib/cli-source.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(here, '..');
const DASH = path.join(ROOT, 'apps', 'dashboard');
const SRC = path.join(DASH, 'src');
const VIEWS = path.join(SRC, 'views');
const INDEX = path.join(ROOT, 'docs', 'devteam', 'dashboard', 'index.html');
const ENTRY = path.join(VIEWS, 'shell', 'regions.css');
const read = (f) => cliRead(fs.readFileSync, fs, f, 'utf8');
const rel = (f) => path.relative(SRC, f).split(path.sep).join('/');
// the views that are their own routes or pages, with their own stylesheets, outside the shell's cascade
const OWN_PAGE = /^views\/(browser|canvas|design-system)\//;
const MARK = /\/\* ?([a-z0-9][a-z0-9 -]*?) (start|end) \*\//g;

// the top-level regions of a stylesheet's text, in order (a region inside another, css-viewer-bar, is its parent's)
const regionsOf = (css) => {
  const out = [], stack = [];
  for (const m of css.matchAll(MARK)) {
    if (m[2] === 'start') { if (!stack.length) out.push(m[1]); stack.push(m[1]); } else if (stack[stack.length - 1] === m[1]) stack.pop();
  }
  return out;
};
// the text of a stylesheet outside its top-level regions, comments dropped
const outsideRegions = (css) => {
  let out = '', depth = 0, last = 0;
  for (const m of css.matchAll(MARK)) {
    if (m[2] === 'start') { if (!depth) out += css.slice(last, m.index); depth++; } else if (depth) { depth--; if (!depth) last = m.index + m[0].length; }
  }
  if (!depth) out += css.slice(last);
  return out.replace(/\/\*[\s\S]*?\*\//g, '');
};
// index.html's regions, in its order (its <style>, 27-1586 at kit-1075). Held here because the cutover tree, where CI's
// parity jobs run this file against the built app, has no index.html (the pages-docs overlay deletes the old pages);
// O0 checks the list against index.html wherever the file is.
const REGIONS = ['devteam-ui tokens', 'devteam-layout', 'devteam-flash-css', 'css-base', 'css-shell', 'css-frame', 'css-settings', 'css-common', 'css-efficiency',
  'css-autonomy-pages', 'css-progress', 'css-board', 'css-loop', 'css-inbox', 'css-loop-tabs', 'css-loop-tables', 'css-goals-old', 'css-chrome',
  'css-planners', 'css-acts', 'css-peek', 'css-misc', 'css-review', 'css-library', 'css-viewer', 'css-av-ask', 'css-threads', 'thread-links-css',
  'css-attachments', 'compound-box-css', 'css-goals', 'next-move-css', 'css-overview', 'css-view-only', 'term-css', 'terminal-paste-style', 'qt-tabs-css', 'qt-feed-css',
  'qt-bar-css', 'qt-question-css', 'qt-asks-css', 'qt-subject-css', 'qt-stream-css', 'copy-link-css'];
const indexRegions = () => REGIONS;

test('O0 REGIONS is index.html\'s regions, in its order', { skip: fs.existsSync(INDEX) ? false : 'no index.html here (the cutover tree deletes the old pages): checked in the checkout' }, () => {
  assert.deepEqual(REGIONS, regionsOf([...read(INDEX).matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n')), 'REGIONS matches index.html\'s <style>');
});
// the entry's @imports, resolved, in order; null when there is no entry
const entryFiles = () => {
  if (!fs.existsSync(ENTRY)) return null;
  const text = read(ENTRY).replace(/\/\*[\s\S]*?\*\//g, '');
  const imports = [...text.matchAll(/@import\s+(?:url\()?["']([^"']+)["']\)?\s*;/g)].map((m) => path.resolve(path.dirname(ENTRY), m[1]));
  return { imports, rest: text.replace(/@import\s+(?:url\()?["'][^"']+["']\)?\s*;/g, '').trim() };
};
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.css') ? [path.join(d, e.name)] : []));

test('O1 the entry\'s @imports give index.html\'s regions in index.html\'s order, each once, and reach every region of the dashboard\'s CSS', () => {
  const entry = entryFiles();
  assert.ok(entry, `there is an entry stylesheet, ${rel(ENTRY)}`);
  assert.equal(entry.rest, '', 'the entry holds only @imports');
  const missing = entry.imports.filter((f) => !fs.existsSync(f)).map(rel);
  assert.deepEqual(missing, [], 'every file the entry imports exists');
  const seq = entry.imports.flatMap((f) => regionsOf(read(f)));
  const dup = seq.filter((r, i) => seq.indexOf(r) !== i);
  assert.deepEqual(dup, [], 'each region is reached once');
  const page = indexRegions();
  const foreign = seq.filter((r) => !page.includes(r));
  assert.deepEqual(foreign, [], 'every region the entry reaches is one of index.html\'s');
  assert.deepEqual(seq, page.filter((r) => seq.includes(r)), 'the entry reaches the regions in index.html\'s order');
  const reached = new Set(entry.imports.map((f) => path.resolve(f)));
  const stray = walk(SRC).filter((f) => !OWN_PAGE.test(rel(f)) && regionsOf(read(f)).some((r) => page.includes(r)) && !reached.has(path.resolve(f))).map(rel);
  assert.deepEqual(stray, [], 'every stylesheet that holds an index.html region is in the entry');
});

test('O2 the shell\'s module imports ./regions.css first, and no other stylesheet', () => {
  const src = read(path.join(VIEWS, 'shell', 'index.tsx'));
  const css = [...src.matchAll(/^import\s+'([^']+\.css)';$/gm)].map((m) => m[1]);
  assert.deepEqual(css, ['./regions.css'], 'the shell imports the entry alone');
  const first = src.match(/^import\s.*$/m);
  assert.equal(first && first[0], "import './regions.css';", 'the entry is the shell\'s first import, so it comes before every view\'s and component\'s');
});

test('O3 no view stylesheet that holds an index.html region holds a rule outside its regions (the restated tails are gone)', () => {
  const page = indexRegions();
  const wrong = [];
  for (const f of walk(VIEWS)) {
    if (OWN_PAGE.test(rel(f)) || !regionsOf(read(f)).some((r) => page.includes(r))) continue;
    const out = outsideRegions(read(f));
    if (/\{/.test(out)) wrong.push(`${rel(f)}: ${JSON.stringify(out.replace(/\s+/g, ' ').trim().slice(0, 120))}`);
  }
  assert.deepEqual(wrong, [], 'every rule of a view stylesheet sits inside one of index.html\'s regions');
});

// the built /: its stylesheets in document order, their selectors in order
const builtAt = [path.join(ROOT, 'docs', 'devteam', 'apps', 'dashboard'), path.join(DASH, 'out')].find((d) => fs.existsSync(path.join(d, 'csp-hashes.json')));
const NOT_BUILT = 'the dashboard isn\'t built here: run `npm ci --ignore-scripts && npm run build` in apps/dashboard (the parity run builds it)';
const norm = (s) => s.replace(/\s+/g, ' ').replace(/\s*([>+~,(])\s*/g, '$1').replace(/\s*\)/g, ')').trim();
const selectors = (css) => [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{};]+)\{/g)].map((m) => norm(m[1])).filter((s) => s && !s.startsWith('@') && !/^(from|to|[\d.]+%)$/.test(s));
// each region's selectors in the sources: [region, selectors]
const regionSelectors = (files) => {
  const out = [];
  for (const f of files) {
    const css = read(f);
    const marks = [...css.matchAll(MARK)];
    let depth = 0, start = 0, name = null;
    for (const m of marks) {
      if (m[2] === 'start') { if (!depth) { name = m[1]; start = m.index; } depth++; } else if (depth && --depth === 0) out.push([name, selectors(css.slice(start, m.index))]);
    }
  }
  return out;
};

test('O6 next.config.mjs sets Turbopack\'s cssChunking to graph, with a comment naming why and this test', () => {
  const cfg = read(path.join(DASH, 'next.config.mjs'));
  const line = cfg.split('\n').findIndex((l) => /^\s*experimental:\s*\{\s*cssChunking:\s*'graph'\s*\}/.test(l));
  assert.ok(line > 0, 'next.config.mjs sets experimental: { cssChunking: \'graph\' }');
  const above = [];
  for (let i = line - 1; i >= 0 && /^\s*\/\//.test(cfg.split('\n')[i]); i--) above.unshift(cfg.split('\n')[i]);
  const note = above.join(' ');
  assert.match(note, /regions\.css/, 'the comment above it says why: the entry\'s order');
  assert.match(note, /apps-css-order\.test\.mjs O5/, 'the comment names the test that guards it');
});

// the app's vendored font and icon sheets (apps/dashboard/public/fonts/, kit-1963): <base>/fonts/<name>.css, the base
// one segment or none. They are third-party and outside the regions' cascade, as the CDN links they replaced were, so
// builtPage leaves them out (lucide.css restates chrome.css's [class^="icon-"] rule, which would move its anchor); O7
// holds the skip to them
const vendoredFonts = (href) => /^(?:\/[^/_][^/]*)?\/fonts\/[^/]+\.css$/.test(href);
// the built / (its stylesheets, in document order, as one list of selectors), the dashboard's sources (the shell's
// cascade: browser, canvas and design-system aside) and each source selector's count among them
const builtPage = () => {
  const html = read(path.join(builtAt, 'index.html'));
  const links = [...html.matchAll(/<link rel="stylesheet" href="(\/[^"]+\.css)"/g)].map((m) => m[1]).filter((h) => !vendoredFonts(h));
  assert.ok(links.length, 'the built / links its stylesheets');
  const built = selectors(links.map((h) => read(path.join(builtAt, h.replace(/^\//, '')))).join('\n'));
  const files = walk(SRC).filter((f) => !OWN_PAGE.test(rel(f)));
  const inSources = new Map();
  for (const s of files.flatMap((f) => selectors(read(f)))) inSources.set(s, (inSources.get(s) || 0) + 1);
  const onPage = new Map();
  built.forEach((s, i) => { if (!onPage.has(s)) onPage.set(s, []); onPage.get(s).push(i); });
  // an anchor: a selector written once in the sources and found exactly once on the page, at its index there
  const anchors = (sels) => sels.filter((s) => inSources.get(s) === 1 && onPage.get(s)?.length === 1).map((s) => onPage.get(s)[0]);
  return { built, files, inSources, onPage, anchors };
};
// the regions that have no anchor by nature: devteam-ui tokens holds only :root, written in other sheets too, and
// css-loop-tabs holds no rule, in index.html either since kit-340 (kit-1772)
const UNANCHORED = ['devteam-ui tokens', 'css-loop-tabs'];

test('O4 on the built /, each region\'s rules come after every rule of the region before it, and no rule is there twice', { skip: builtAt ? false : NOT_BUILT }, () => {
  const { files, inSources, onPage, anchors } = builtPage();
  // a selector written once in the sources but on the page more than once: a stylesheet emitted twice
  const twice = [...inSources].filter(([s, n]) => n === 1 && (onPage.get(s)?.length || 0) > 1).map(([s]) => s);
  assert.deepEqual(twice.slice(0, 10), [], 'no rule written once in the sources is on the built / twice (no stylesheet emitted twice)');
  // every region of the dashboard's sources, in index.html's order (whatever file holds it)
  const page = indexRegions();
  const regions = regionSelectors(files).filter(([r]) => page.includes(r)).sort((a, b) => page.indexOf(a[0]) - page.indexOf(b[0])).map(([r, sels]) => [r, anchors(sels)]);
  const unanchored = regions.filter(([, at]) => !at.length).map(([r]) => r);
  assert.deepEqual(unanchored, UNANCHORED.filter((r) => regions.some(([x]) => x === r)), 'every region but UNANCHORED has an anchor on the built /');
  const anchored = regions.filter(([, at]) => at.length);
  const wrong = [];
  for (let i = 1; i < anchored.length; i++) {
    const [a, at] = anchored[i - 1], [b, bt] = anchored[i];
    if (Math.max(...at) > Math.min(...bt)) wrong.push(`${b} begins before ${a} ends on the built /`);
  }
  assert.deepEqual(wrong, [], 'the built / holds the regions in index.html\'s order');
});

test('O5 on the built /, each file the entry imports, a component\'s own CSS included, comes after the file before it', { skip: builtAt ? false : NOT_BUILT }, () => {
  const entry = entryFiles();
  assert.ok(entry, `there is an entry stylesheet, ${rel(ENTRY)}`);
  const { anchors } = builtPage();
  // each file's anchors (its selectors written in no other source file), on the page
  const placed = entry.imports.map((f) => [rel(f), anchors(selectors(read(f)))]);
  const none = placed.filter(([, at]) => !at.length).map(([f]) => f);
  assert.deepEqual(none, [], 'every file the entry imports has an anchor on the built /');
  const wrong = [];
  for (let i = 1; i < placed.length; i++) {
    const [a, at] = placed[i - 1], [b, bt] = placed[i];
    if (Math.max(...at) > Math.min(...bt)) wrong.push(`${b} begins before ${a} ends on the built /`);
  }
  assert.deepEqual(wrong, [], 'the built / holds the entry\'s files in the entry\'s order');
});

test('O7 the built page leaves out only the app\'s vendored /fonts/ stylesheets', () => {
  const skipped = ['/fonts/lucide.css', '/fonts/geist.css', '/next/fonts/lucide.css', '/next/fonts/geist.css'];
  const kept = ['/_next/static/chunks/0a1b.css', '/_next/static/fonts/a.css', '/next/_next/static/chunks/0a1b.css', '/fonts/sub/a.css',
    '/fonts-x/a.css', '/a/b/fonts/a.css', '/fonts/a.css.map', '/fonts/a.cssx', 'https://cdn.jsdelivr.net/fonts/a.css', '//fonts.example/fonts/a.css'];
  assert.deepEqual(skipped.filter((h) => !vendoredFonts(h)), [], 'each vendored sheet\'s href, at the root and under a base, is left out');
  assert.deepEqual(kept.filter((h) => vendoredFonts(h)), [], 'no other href is');
  if (!builtAt) return;
  // on the built /: the hrefs left out are the vendored sheets, files of the export's fonts/; the rest are the build's own
  const html = read(path.join(builtAt, 'index.html'));
  const all = [...html.matchAll(/<link rel="stylesheet" href="(\/[^"]+\.css)"/g)].map((m) => m[1]);
  const out = all.filter((h) => vendoredFonts(h));
  assert.ok(out.every((h) => fs.existsSync(path.join(builtAt, 'fonts', path.basename(h)))), `every sheet left out is a file of the export's fonts/: ${out.join(', ')}`);
  assert.deepEqual(all.filter((h) => !vendoredFonts(h) && !/\/_next\/static\//.test(h)), [], 'every sheet kept is the build\'s own, under _next/static/');
});
