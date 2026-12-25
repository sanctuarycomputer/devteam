// Goals on the dashboard's server: Mark met at a target, and a goal approval's three verdicts.
// Ports: none of its own (lib/kit.mjs's +0 hub, +1..25)
import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import module from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cliSource } from './lib/cli-source.mjs';
import { freePort, write, json, fleetFixture, startDashboard, until } from './lib/kit.mjs';
import { cleanup } from './lib/dashboard-page.mjs';
import { uiForms } from './lib/ui-forms.mjs';
// kit-1958: a case that reads the app's .ts through node:module's stripTypeScriptTypes skips on Node 18 and 20,
// which lack it, as test/apps-data-later.test.mjs does; on 22 and later a missing one fails the case
const NO_STRIP = Number(process.versions.node.split('.')[0]) < 22 ? 'Node 18 and 20 have no node:module stripTypeScriptTypes to read the app\'s .ts with' : false;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIB = path.join(ROOT, 'apps', 'dashboard', 'lib-dist');
// with no lib-dist/, every test skips locally; under CI the file fails
const UNBUILT = fs.existsSync(LIB) ? false : 'build apps/dashboard first (npm run build)';
if (UNBUILT && process.env.CI) throw new Error(UNBUILT);
const test = (name, o, fn) => { if (typeof o === 'function') { fn = o; o = {}; } return nodeTest(name, UNBUILT ? { ...o, skip: UNBUILT } : o, fn); };
const lib = (...p) => import(pathToFileURL(path.join(LIB, ...p)).href);
const { choicesOf, wireWords } = UNBUILT ? {} : await lib('lib', 'words-plain.js');
const { wordsState } = UNBUILT ? {} : await lib('views', 'words', 'state.js');
// choicesOf reads GOAL_VERDICTS from wordsState: the real value, wired once
if (!UNBUILT) wireWords({ wordsState });
const { esc, subj } = UNBUILT ? {} : await lib('lib', 'shell-page.js');
const { nextMoveLine } = UNBUILT ? {} : await lib('lib', 'next-move-line.js');
// the string forms of src/shared/ui/ (cardHtml, holdBarHtml…), which the cards call (test/lib/ui-forms.mjs);
// imported once, so its scratch folder goes at once
const UI = UNBUILT ? null : await uiForms(path.join(ROOT, 'apps', 'dashboard'));
UI?.close();

// the dashboard app's code: its src/** (.ts, .tsx) joined in path order
const walk = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])) : []);
const appCode = () => walk(path.join(ROOT, 'apps', 'dashboard', 'src')).filter((f) => /\.(?:ts|tsx)$/.test(f)).sort().map((f) => fs.readFileSync(f, 'utf8')).join('\n');

// kit-1213: the Mark met bar as the card draws it, and every bar a card holds (a bar holds no <div>)
const metBar = (id, hint) => `<div class="holdbar"><button type="button" data-met-id="${id}">Mark met</button><span class="muted small">${hint}</span><span class="err" id="e-met-${id}"></span></div>`;
const barsOf = (html) => (html.match(/<div class="holdbar">[\s\S]*?<\/div>/g) || []).join('\n');
// a module's declaration by name, types stripped, as test/next-moves-card.test.mjs reads them: `export function
// <name>(` to its closing `}` at column 0, or `export const <name>` to the line that ends it; null when absent
const stripped = (rel) => module.stripTypeScriptTypes(fs.readFileSync(path.join(ROOT, 'apps', 'dashboard', 'src', rel), 'utf8'));
function decl(src, name) {
  const lines = src.split('\n');
  const at = lines.findIndex((l) => l.startsWith(`export function ${name}(`) || l.startsWith(`export const ${name} `) || l.startsWith(`export const ${name}=`) || l.startsWith(`export const ${name}:`));
  if (at < 0) return null;
  let end = at;
  if (!/;\s*$/.test(lines[at]) || lines[at].startsWith('export function')) while (end < lines.length && !/^\}[;]?\s*$/.test(lines[end])) end++;
  return lines.slice(at, end + 1).join('\n').replace(/^export /, '');
}
// the app's goal cards (src/views/goals/cards.ts: goalCardHtml, closedGoalCardHtml, upkeepCardHtml, and the
// helpers of theirs it declares) under node:vm, with the string forms, shell-page's esc and subj and
// next-move-line's nextMoveLine; the rest stubbed. over: names put in place of the sandbox's own.
function goalCards(over = {}) {
  const cards = stripped('views/goals/cards.ts');
  const own = ['goalCardHtml', 'closedGoalCardHtml', 'upkeepCardHtml'];
  for (const n of own) assert.ok(decl(cards, n), `cards.ts declares ${n}`);
  const code = ['goalState', 'goalStateOf', ...own, 'subjData'].map((n) => decl(cards, n)).filter(Boolean).join('\n');
  const ctx = vm.createContext({
    ...UI?.forms, esc, subj, nextMoveLine,
    shell: { DATA: { ooda: { goals: [] } } }, viewer: () => false, goalsState: { FLEET: { data: null } },
    reviewState: { HOLD_STATE_WORDS: {} }, holdState: () => 'running', fleetMoveReady: () => true,
    when: (iso) => String(iso), cap: (s) => String(s), planningFor: () => [], goalBlock: () => null, fileHref: () => '#file', registryAttestLine: () => '',
    cardHead: () => '<div class="card-head"></div>', goalStepsOf: () => '<ol class="steps"></ol>', heartbeat: () => '', heartbeatDays: (d) => d,
    ...over,
  });
  vm.runInContext(`${code}\n;globalThis.api = { ${own.join(', ')} };`, ctx);
  return ctx.api;
}

test("a goal at its target: the card's Mark met is an owner action, same-origin only, and reads the check again", { skip: NO_STRIP }, async (t) => {
  const F = fleetFixture('mark-met');
  const later = cleanup(t);
  later(() => F.done());
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  write(path.join(F.old, 'prod.txt'), '12\n');
  const O = F.ok(F.old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from'], SUP).split('\n')[0].trim();
  const G = F.ok(F.old, ['goal', 'add', '--title', 'Read MCP', '--outcome', 'clients read production', '--measure', 'core resources served', '--target', '12', '--unit', 'resources', '--direction', 'up', '--source', 'prod', '--check', 'cat prod.txt', '--non-goals', 'none', '--preconditions', 'a', '--from', O], SUP);
  F.ok(F.old, ['goal', 'decide', G, 'approve', '--force']);
  F.ok(F.old, ['goal', 'reading', G, '--run'], SUP);
  const port = await freePort();
  const B = `http://127.0.0.1:${port}`;
  const d = startDashboard(F.old, F.env({}), ['--port', String(port)]);
  later(() => d.stop());
  await until(() => new RegExp(`dashboard on http://127\\.0\\.0\\.1:${port}\\b`).test(d.out()), 'the dashboard');
  await until(async () => (await fetch(`${B}/api/data`)).ok, 'a first dashboard-data');
  const goalNow = async () => (await (await fetch(`${B}/api/data?force=1`)).json()).ooda.goals.find((g) => g.id === G);
  const atTarget = await goalNow();
  assert.equal(atTarget.at_target?.value, 12, 'the card is told it reached its target');
  const post = (body, headers = {}) => fetch(`${B}/api/goal-met`, { method: 'POST', headers: { 'content-type': 'application/json', origin: B, 'sec-fetch-site': 'same-origin', ...headers }, body: JSON.stringify(body) });
  assert.equal((await post({ id: G }, { origin: 'https://evil.example' })).status, 403, 'another origin');
  assert.equal((await post({ id: '--force' })).status, 400, 'an id, nothing else');
  write(path.join(F.old, 'prod.txt'), '11\n');
  let r = await post({ id: G });
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /check reads 11 from production, not its target 12/, 'the check runs again');
  write(path.join(F.old, 'prod.txt'), '12\n');
  r = await post({ id: G });
  assert.equal(r.status, 200, await r.clone().text());
  const g = json(F.ok(F.old, ['goal', 'show', G]));
  const u = g.updates.filter((x) => x.status === 'met').pop();
  assert.deepEqual([g.status, u?.by, u?.channel], ['met', 'owner', 'dashboard'], "the owner's, from the dashboard");
  // the card draws Mark met for a running goal at its target: the app's goalCardHtml, run on the goal the server
  // gave the page at its target, then on the same goal measured by hand and once met (kit-1213: the rendered card,
  // not the view's source text)
  const card = goalCards();
  assert.equal(barsOf(card.goalCardHtml(atTarget, { goals: [], features: {} }, [])), metBar(G, 'its check runs again first'), 'the card draws Mark met for a running goal at its target');
  assert.equal(barsOf(card.goalCardHtml({ ...atTarget, measure: { ...atTarget.measure, source: 'manual' } }, { goals: [], features: {} }, [])), metBar(G, 'your yes marks it met'), 'a measure read by hand: the owner\'s yes marks it met');
  assert.equal(barsOf(card.goalCardHtml(await goalNow(), { goals: [], features: {} }, [])), '', 'a met goal draws no Mark met');
  const html = appCode();
  assert.match(html, /build: \(\) => \(\{ action: 'goal-met', body: \{ id \} \}\)/);
});

// kit-287: a goal approval's card offers Approve, Refine and Let go whatever the supervisor's
// recommendation says, and each, through the page's own verdict map, is a body the dashboard server's
// goal-decide check takes. Approve (or the verdict named) is marked only when the recommendation says
// just that: "Yes, but refine the measure" marks nothing.
test("a goal approval's choices are the three verdicts, each one the server takes, whatever the recommendation says", () => {
  // the tree's devteam.mjs is a shim: the server's text is the single file's, from cliSource()
  const SERVER = cliSource();
  const from = (src, start, end) => { const a = src.indexOf(start); const b = src.indexOf(end, a); assert.ok(a >= 0 && b > a, `${start} is in the source`); return src.slice(a, b); };
  const line = (src, start) => from(src, start, '\n');
  const ctx = vm.createContext({});
  vm.runInContext([
    line(SERVER, 'const ID = /^[a-z]-'),
    line(SERVER, 'const text = (x, max = 4000)'),
    `const goalDecide = ${line(SERVER, "'goal-decide': (b) => ").replace(/^'goal-decide': /, '').replace(/,\s*$/, '')};`,
    'this.goalDecide = goalDecide;',
  ].join('\n'), ctx);
  // the app's own choicesOf and verdict map, as the page had them in this context
  ctx.choicesOf = choicesOf; ctx.GOAL_VERDICTS = wordsState.GOAL_VERDICTS;
  const G = 'g-20261117-174044056-supervisor';
  const marks = { Yes: 'Approve', 'Yes.': 'Approve', APPROVE: 'Approve', approved: 'Approve', 'go ahead': 'Approve', Refine: 'Refine', 'let go': 'Let go', 'Refine the measure': null, No: null, 'Yes, but refine the measure': null, 'Approve with changes': null, '': null };
  for (const rec of [...Object.keys(marks), null]) {
    const c = JSON.parse(JSON.stringify(ctx.choicesOf({ kind: 'goal-approval', status: 'open', options: [], choices: [], secrets: [], recommendation: rec })));
    assert.deepEqual(c.map((x) => x.label), ['Approve', 'Refine', 'Let go'], `recommendation ${JSON.stringify(rec)}: the three verdicts, nothing else`);
    for (const x of c) assert.ok(ctx.goalDecide({ id: G, verdict: ctx.GOAL_VERDICTS[x.label] }), `recommendation ${JSON.stringify(rec)}: ${x.label} is a body the server takes`);
    assert.deepEqual(c.filter((x) => x.rec).map((x) => x.label), marks[rec] ? [marks[rec]] : [], `recommendation ${JSON.stringify(rec)}: marks ${marks[rec] ?? 'nothing'}`);
  }
  assert.equal(ctx.goalDecide({ id: G, verdict: undefined }), null, 'and a label the map lacks is refused, as the owner saw');
});

// kit-1213: the goal cards are drawn through the shared forms: the Mark met bar through holdBarHtml, and each
// card's data-subject and data-title from shell-page's subj, so a change to either reaches the cards. Each case
// runs the cards with that one name spied on: a card that writes its own copy draws nothing through the spy.
test('the goal cards draw Mark met through holdBarHtml and take data-subject and data-title from subj', { skip: NO_STRIP }, async (t) => {
  const g = { id: 'g-20261207-000000000-supervisor', title: ' Fish & "chips",\n it\'s <on> ', status: 'ready', at_target: { value: 12 }, measure: { source: 'prod' }, check: { definition: [] }, created_at: '2026-12-01T00:00:00Z', readings: [] };
  const R = { goals: [], features: {} };
  await t.test('Mark met through holdBarHtml', () => {
    const bars = [];
    const api = goalCards({ holdBarHtml: (o) => { bars.push(o.html); return UI.forms.holdBarHtml(o); } });
    api.goalCardHtml(g, R, []);
    assert.deepEqual(bars, [metBar(g.id, 'its check runs again first').replace(/^<div class="holdbar">|<\/div>$/g, '')], "the goal card's Mark met bar is holdBarHtml's");
  });
  // a spied subj writes its own type and title, escaped as subj escapes them; the card must carry those bytes
  const spied = () => goalCards({ subj: (type, id, title) => subj(`spied-${type}`, id, `spied ${title ?? ''}`) });
  const head = (html) => /^<div [^>]*>/.exec(html)[0];
  await t.test("an active goal's card: subj's data-subject and data-title", () => {
    assert.ok(head(spied().goalCardHtml(g, R, [])).includes(subj('spied-goal', g.id, `spied ${g.title}`)), "the active card's attributes are subj's");
  });
  await t.test("a met goal's card: subj's data-subject and data-title", () => {
    assert.ok(head(spied().closedGoalCardHtml({ ...g, status: 'met' }, R, [])).includes(subj('spied-goal', g.id, `spied ${g.title}`)), "the met card's attributes are subj's");
  });
  await t.test("Upkeep's card: subj's data-subject and data-title", () => {
    assert.ok(head(spied().upkeepCardHtml({ mode: 'run', state: 'running', chores: [] }, [])).includes(subj('spied-goal', 'upkeep', 'spied Upkeep')), "Upkeep's card's attributes are subj's");
  });
});
