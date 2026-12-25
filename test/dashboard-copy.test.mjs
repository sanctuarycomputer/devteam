// kit-95: no obvious explanatory copy on the dashboard or the hub (design: Everywhere, "Obvious copy goes").
// Heading sub-lines, .loop-intro paragraphs, hints that restate a control and explanatory empty states go;
// an empty state reads None. Question context, consequences on a confirm, errors and the How it changes
// property stay. The Loop's copy is kit-96's: its parts of index.html are left out here, found with the
// kit's own parts reader (devteam.mjs /* parts */), so a renamed part can't widen what is skipped.
// Comments and tooltips (title="…", .title = …) are not copy on the page and are left out too.
// kit-987: in the tree the pages are the apps (kit-package-apps), so the same rules read their sources: the
// dashboard is apps/dashboard/src but its canvas and browser views (canvas.html's and browser.html's, never
// index.html's), the hub is apps/hub/src. JSX's className reads as class, and a {/* … */} is a comment.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { cliRead } from './lib/cli-source.mjs';

const read = (rel) => cliRead(fs.readFileSync, fs, new URL(`../docs/devteam/${rel}`, import.meta.url), 'utf8');
const APPS = new URL('../apps/', import.meta.url);
// index.html's views are the dashboard app's but these (the other pages' routes, and the hidden design-system
// page with its made-up specimen text, kit-1040); neither page is Next's own not-found route nor a specimen
const NOT_INDEX = ['app/browser/', 'views/browser/', 'views/canvas/', 'views/design-system/'];
const NOT_A_PAGE = (r) => r === 'app/not-found.tsx' || r.endsWith('.specimens.tsx');
// an app's source files, sorted, each { file: 'apps/<app>/src/<path>', text }
function appFiles(app) {
  const root = new URL(`${app}/src/`, APPS);
  const walk = (dir) => fs.readdirSync(new URL(dir, root), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}${e.name}/`) : [`${dir}${e.name}`]));
  const rels = walk('').filter((r) => /\.(?:tsx?|css)$/.test(r) && !NOT_A_PAGE(r) && !(app === 'dashboard' && NOT_INDEX.some((p) => r.startsWith(p)))).sort();
  assert.ok(rels.length, `apps/${app}/src has its sources`);
  return rels.map((r) => ({ file: `apps/${app}/src/${r}`, text: cliRead(fs.readFileSync, fs, new URL(r, root), 'utf8').replace(/\bclassName=/g, 'class=') }));
}
// one text of many files, and where each starts, so a finding names its file and line
const STARTS = new Map();
function joined(files) {
  let line = 1;
  const starts = files.map(({ file, text }) => { const s = { file, from: line }; line += text.split('\n').length; return s; });
  const t = files.map((f) => f.text).join('\n');
  STARTS.set(t, starts);
  return t;
}
// a text made from a joined one, line for line, keeps its files
const sameLines = (from, to) => { if (STARTS.has(from)) STARTS.set(to, STARTS.get(from)); return to; };
function fileParts() {
  const src = read('scripts/devteam.mjs');
  const a = src.indexOf('/* parts start */'), b = src.indexOf('/* parts end */');
  assert.ok(a >= 0 && b > a, 'devteam.mjs has a /* parts */ region');
  return vm.runInContext(`${src.slice(a, b)}\n;({ fileParts })`, vm.createContext({})).fileParts;
}
// kit-96's parts of index.html (its touches), and the Loop's own styles and learning charts (learningSection is
// called only from ooda-learning, and kit-96 removes the charts from the Loop)
const LOOP_PARTS = [
  'html-loop', 'ooda-learning', 'ooda-observe', 'ooda-orient', 'ooda-decide', 'ooda-act', 'renderDecisions', 'decideRows',
  'DEC_KIND', 'howItChanges', 'openLesson', 'openAct', 'openDecision', 'css-loop', 'css-loop-tabs', 'learningSection',
];
// kit-987: in the app each of LOOP_PARTS is left out where the parts reader finds it, in whichever file; html-loop,
// index.html's Loop markup, is the Loop view's <section id="loop"> … </section> lines (kit-996's port)
const LOOP_VIEW = 'apps/dashboard/src/views/loop/index.tsx';
function loopSection(lines) {
  const from = lines.findIndex((l) => /^\s*<section id="loop"/.test(l));
  if (from === -1) return null;
  const indent = lines[from].match(/^\s*/)[0];
  const to = lines.findIndex((l, i) => i > from && l === `${indent}</section>`);
  return to === -1 ? null : { from: from + 1, to: to + 1 };
}
// a file's lines with comment lines blanked (kept as empty lines, so line numbers in messages hold); a comment
// that opens on such a line (/* or JSX's {/*) and goes on blanks its lines up to its */
const uncommented = (lines) => {
  let open = false;
  return lines.map((l) => {
    if (open) { open = !l.includes('*/'); return ''; }
    if (!/^\s*(\/\/|\/\*|\*|\{\/\*)/.test(l)) return l;
    open = /^\s*\{?\/\*/.test(l) && !l.includes('*/');
    return '';
  });
};
// the dashboard's sources with the Loop's lines blanked too
function indexOutsideLoop(files = appFiles('dashboard')) {
  const parts = fileParts();
  const found = new Set();
  const out = files.map(({ file, text }) => {
    const P = parts(text, path.basename(file));
    const lines = text.split('\n');
    const places = LOOP_PARTS.map((name) => [name, name === 'html-loop' ? (file === LOOP_VIEW ? [loopSection(lines)].filter(Boolean) : []) : P.places.get(name) ?? []]);
    for (const [name, at] of places) for (const { from, to } of at) { found.add(name); for (let i = from; i <= to; i++) lines[i - 1] = ''; }
    return { file, text: uncommented(lines).join('\n') };
  });
  for (const name of LOOP_PARTS) assert.ok(found.has(name), `the dashboard has the Loop's part ${name}`);
  return joined(out);
}
const hubText = () => joined(appFiles('hub').map(({ file, text }) => ({ file, text: uncommented(text.split('\n')).join('\n') })));
// what a tooltip says is left out: title="…" and `.title = '…'`
const noTitles = (t) => sameLines(t, t.replace(/\btitle="[^"]*"/g, 'title=""').replace(/\.title = (['`])(?:(?!\1).)*\1/g, ".title = ''"));

// the list (spec § The list): each phrase's fixed text, so a count inside it can't hide it
const GONE_INDEX = [
  'Hold Shift and click anything', 'Nothing resolved yet.', 'Nothing is sent until you do', 'Say what you want done about it',
  'Shift+Enter sends', 'Enter is a new line', 'Started from the dock, about nothing on the page', 'Nothing needs you right now',
  'Decisions and actions only you can take show here', 'Nothing answered yet', 'No tickets yet', 'The chart starts when',
  'The chart and the forecast start at the first merge', 'No goals yet', 'The supervisor asks the owner for them first',
  'Nothing proposed yet', 'Work through the page above', 'Nothing logged yet', 'Not committed yet', 'Not judged yet',
  'Its questions are ordered as if it were worth having', 'No readings yet', 'The supervisor reads the measure on its tick',
  'Cumulative dollars by role', 'No planner is working on it', 'its plan may have landed already',
  'The tickets its plan holds so far', '>Publishing happens on the cloud box', 'With what it teaches, or a ruling that it is noise',
  'None unexplained', 'No figures on this record', 'For each lesson a worker or planner was given',
  'No lesson was given to a worker or planner', 'It has no TL;DR yet', 'No checks in this range yet', 'Quiet: nothing ran',
  'Nothing merged yet', 'Its write-up has no numbers block', 'None yet.', 'Nothing yet.', 'Nothing merged in the last 8 weeks',
  'drawn by the dashboard from the stored result', 'drawn by the dashboard, not the page', 'The supervisor redraws the page and asks again',
  'sizes only, dates once tickets merge', 'Its plan lands as one reviewed PR', 'Nothing is posted', 'Or reply instead: a note for the supervisor',
];
const GONE_HUB = [
  'Hold Shift and click anything', 'or start one here', 'Enter sends', 'Shift+Enter is a new line',
  'No devteam dashboards are running on this machine', '<span class="small muted">with the operator</span>',
];
// a hint that restates a key or a click, in any words
const KEY_HINT = /Shift\+Enter|Enter (?:sends|is a new line|to send)|Press Enter|Hold Shift and click|Shift\+click anything/;
// a heading sub-line: a heading or a panel head's name followed by a quieter span
const SUB_LINE = /class="(?:sub|loop-intro)"|<h[1-6][^>]*>[^<]*<span class="[^"]*\b(?:dim|muted|sub)\b|<b>[A-Za-z][^<$]*<\/b>\s*<span class="[^"]*\b(?:dim|muted)\b[^"]*"[^>]*>\s*[a-z]/;
// the keep list (spec K1-K7)
const KEPT_INDEX = [
  '<div class="ctx">${qblock(q.context, q.links)}</div>', 'Opening it lets this question’s page open',
  'Nothing is planned or built for it; any planning stops.',
  'Workers finish what they have; nothing new starts', 'Every session stops where it is',
  "The settings list can't be read from this dashboard's server", 'No kind of decision by that name.',
  'The page or data changed since the supervisor asked.', 'Nothing can be answered here. Tell the supervisor to ask again.',
  "'How it changes', 'Shift+click it and say so in a thread'",
];
const KEPT_HUB = [
  'Workers finish what they have; nothing new starts', 'Every session stops where it is',
  'An operator needs tmux, and there is none on this machine.',
];
// Text that starts as an empty state does (No…, Nothing…, None…, Not…) must read exactly None, or be one of
// these: errors and not-found lines, field values and labels, states, and confirm consequences (spec C3, C5).
// A string matches the whole text (as far as a quote, a tag or a ${…}); a pattern is anchored at both ends, so
// "No such tickets yet: a planner adds them." or "Not yet. The chart starts at the first merge." fails (spec-2
// F2-2). A new "Nothing here yet." fails until it reads None.
const NOT_EMPTY_STATES = [
  // errors, refusals, not found
  'No kind of decision by that name.', /^No such [a-z]+( [a-z]+)?( in the Library)?\.$/, 'No sensor by that name in the settings.', 'Not saved: …', 'Not sent: …',
  'Not started: …', /^Not delivered: no supervisor terminal took it\. The supervisor (has checked since \(|sees it only when it next checks)/,
  /^Not done yet\. Change them above, or pick Can’t right now and say in the note why you’re leaving them\.$/, 'Not found',
  'Nothing can be answered here. Tell the supervisor to ask again.', 'Nothing recurs on this key now: it was explained, or never recurred.',
  'Not sent from this page: written on the box as yours', 'No operator is running on this machine. Your first message starts one.',
  // values, labels and states
  'Not answering', 'Not agreed', 'None missing', 'None this week', 'No goal: … ·', 'No default, because:', 'No page given', 'No result recorded',
  'No limit', 'Nothing left before a move', 'Not in scope', 'No reason given', 'Not on the roadmap.', 'No wave', 'Not oriented yet', 'Not on …\'s timeline.',
  'Not public', 'Not yet', 'Not the published version: this is the one on main', 'Not that version: this is the one on main', 'Not the draft: this is the one on main',
  'No measured rate yet', 'Nothing measured: spend shows only what agents reported', 'No goal approved yet', 'No tickets planned yet',
  'No readings from … to …', 'No projects running',
  // an artifact's notes (kit-145): a press's answer, where a note is, the composer's placeholder
  'Nothing to hand over', 'Not on this view', 'Not yet? Say what is still wrong', 'Not yet? Tell the supervisor what’s missing…', /^Not typed: (?:… has no pane\. It waits in its messages until … or the supervisor reads it|the supervisor has no pane\. It waits in its messages until it reads them|neither … nor the supervisor has a pane\. It waits in their messages until one of them is back)\.$/,
  // the hand-over reminder (kit-148): its Not now button, and an open note's card line
  'Not now', 'Not handed over yet. Hand over sends it to ….',
  // a detail question closed with no work: the supervisor's record and reason, on the feed and the card
  'Nothing changed for your answer (…), the supervisor said', /^Nothing changed for your answer: …(\$\{o\.nothing\.evidence \?)?$/,
  // consequences, and where to act instead
  'Nothing is planned or built for it; any planning stops.',
  /^Nothing to click here\. With account rotation set up, the dashboard restarts it once an account has room; otherwise answer it in the terminal\.$/,
  // box-health@1's headroom.claude_why, in the contract's sentences (the hub's box strip, kit-847): statements, not empty states
  'No Claude use was measured on this machine in the last hour.', "None of the last hour's measured Claude use is by a worker.",
];
const allowed = (s) => NOT_EMPTY_STATES.some((k) => (typeof k === 'string' ? s === k : k.test(s)));
// the text after a quote (single, double or backtick) or a tag's end, as far as the next quote, tag or ${
const EMPTY_START = /(?:['"`>])((?:No|Nothing|None|Not)\b(?:[^'"`<]|'(?=[a-z])){0,160})/g;
// a ${…} inside text reads as …, so the words after it are read too (task-1 T1-1)
const unTemplate = (t) => sameLines(t, t.replace(/\$\{[^{}]*\}/g, (m) => `…${'\n'.repeat(m.split('\n').length - 1)}`));

// where index i of a text is: <file>:<line> in a joined text, else its line
const lineOf = (text, i) => {
  const n = text.slice(0, i).split('\n').length;
  const s = STARTS.get(text)?.findLast((x) => x.from <= n);
  return s ? `${s.file}:${n - s.from + 1}` : n;
};
const found = (text, phrases) => phrases.filter((s) => text.includes(s)).map((s) => `${s} (at ${lineOf(text, text.indexOf(s))})`);
const matches = (text, re) => [...text.matchAll(new RegExp(re.source, 'g'))].map((m) => `at ${lineOf(text, m.index)}: ${m[0].slice(0, 80)}`);

test('the explanatory copy is gone from the dashboard (outside the Loop) and the hub', () => {
  const ix = noTitles(indexOutsideLoop()), hub = noTitles(hubText());
  // every finding at once, so one run names them all
  const bad = {
    'the dashboard: on the list': found(ix, GONE_INDEX), 'the hub: on the list': found(hub, GONE_HUB),
    'the dashboard: a hint that restates a key or a click': matches(ix, KEY_HINT), 'the hub: a hint that restates a key or a click': matches(hub, KEY_HINT),
    'the dashboard: a heading sub-line': matches(ix, SUB_LINE), 'the hub: a heading sub-line': matches(hub, SUB_LINE),
  };
  assert.deepEqual(Object.fromEntries(Object.entries(bad).filter(([, v]) => v.length)), {});
});

test('every empty state outside the Loop reads None', () => {
  const ix = noTitles(indexOutsideLoop()), hub = noTitles(hubText());
  const bad = [];
  for (const [name, t] of [['the dashboard', ix], ['the hub', hub]]) {
    // any text that starts as an empty state does
    const u = unTemplate(t);
    for (const m of u.matchAll(EMPTY_START)) {
      const s = m[1].trim();
      if (s === 'None' || allowed(s)) continue;
      bad.push(`${name}: ${lineOf(u, m.index)} ${s.slice(0, 80)}`);
    }
    // an element of class empty, drawn as markup or with el(), holds None (or the helper's own argument)
    for (const m of t.matchAll(/class="[^"]*\bempty\b[^"]*"[^>]*>([^<]*)</g)) if (!['None', '${html}', '${s}', 'Reading the threads…', 'Loading…', '{children}'].includes(m[1].trim())) bad.push(`${name}: ${lineOf(t, m.index)} ${m[1].slice(0, 80)}`);
    for (const m of t.matchAll(/el\((['"])[a-z0-9]+\1, (['"])[^'"]*\bempty\b[^'"]*\2, ([^)]*)\)/g)) if (!['\'None\'', '"None"'].includes(m[3].trim())) bad.push(`${name}: ${lineOf(t, m.index)} ${m[3].slice(0, 80)}`);
  }
  // empty(<arg>) and effNone(<arg>) on the dashboard: a literal None (the helpers' definitions have no `empty(`)
  for (const m of ix.matchAll(/\b(empty|effNone)\(([^)]*)\)/g)) {
    const a = m[2].trim();
    // (a view's stub of the shell's empty forwards its arguments, ...a: APPS.md, the shell's cycle)
    if ((m[1] === 'effNone' && a === '') || a === '...a' || a === '...a: Parameters<typeof Page.empty>' ||["'None'", "'None this week'"].includes(a)) continue;
    bad.push(`the dashboard: ${lineOf(ix, m.index)} ${m[1]}(${a.slice(0, 80)})`);
  }
  // the hub's page-wide #empty, with no heading over it: once it has looked, with no project listed, it names its subject in
  // the Overview's own words (spec H3)
  for (const m of hub.matchAll(/empty\.textContent = ([^;]*);/g)) if (m[1].trim() !== "'No projects running'") bad.push(`the hub: ${lineOf(hub, m.index)} ${m[1].slice(0, 80)}`);
  assert.deepEqual(bad, []);
});

test('what a decision needs stays: question context, confirm consequences, errors, How it changes', () => {
  // kit-1012: hub.html was one file the page ran, its shared shell block included; the hub app imports that block
  // (FLEET_MODES, @shared/shell), so the hub's text here is its sources plus what it ships: its built page and chunks
  const built = new URL('../docs/devteam/apps/hub/', import.meta.url);
  const chunks = new URL('_next/static/chunks/', built);
  const shipped = [new URL('index.html', built), ...fs.readdirSync(chunks).filter((f) => f.endsWith('.js')).sort().map((f) => new URL(f, chunks))];
  assert.ok(shipped.length > 1, "the hub's build is in the tree");
  const ix = joined(appFiles('dashboard')), hub = joined([...appFiles('hub'), ...shipped.map((u) => ({ file: path.relative(new URL('..', import.meta.url).pathname, u.pathname), text: fs.readFileSync(u, 'utf8') }))]);
  assert.deepEqual(KEPT_INDEX.filter((s) => !ix.includes(s)), [], 'the dashboard');
  assert.deepEqual(KEPT_HUB.filter((s) => !hub.includes(s)), [], 'the hub');
});

test("the Loop's parts are found, so only they are left out", () => {
  const files = appFiles('dashboard'), ix = joined(files);
  const out = indexOutsideLoop(files);
  assert.ok(ix.includes('class="loop-intro"') ? !out.includes('class="loop-intro"') : true);
  assert.ok(out.includes('<section id="goals" data-page="goals">'), "the Goals view's markup is read");
  // a Loop part renamed, in its view or in another, or the Loop's view gone, fails: it can't widen what is left out
  const renamed = (from, to) => files.map((f) => ({ ...f, text: f.text.replace(from, to) }));
  assert.ok(files.some((f) => !f.file.startsWith('apps/dashboard/src/views/loop/') && /^export function howItChanges\(/m.test(f.text)), 'another view holds howItChanges');
  // only the Loop's parts: the Loop view's other lines (outside its section) and its other parts are read
  assert.ok(out.includes('export function renderOoda('), "renderOoda, the Loop's but not one of its parts, is read");
  assert.throws(() => indexOutsideLoop(renamed('<section id="loop"', '<section id="lop"')), /html-loop/);
  assert.throws(() => indexOutsideLoop(renamed(/^export function renderDecisions\(/m, 'export function renderDecisionz(')), /renderDecisions/);
  assert.throws(() => indexOutsideLoop(renamed(/^export function howItChanges\(/m, 'export function howItChangez(')), /howItChanges/);
});
