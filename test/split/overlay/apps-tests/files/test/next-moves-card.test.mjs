// The goal card's next line (kit-291): the card, the goal drawer's Steps and goalState's hold sentence render
// the goal view's next_move (next-move@1, test/fixtures/next-moves/), and goalStateOf writes no next line for
// a running goal. The page's own parts run under node:vm, read with the kit's parts reader (fileParts), with
// the rest of the page stubbed: the line is judged as the HTML the page writes.
// Ported (kit-1110, the tests overlay): the page is the dashboard app now. nextMoveLine is the app's
// lib-dist/lib/next-move-line.js (built from src/lib/next-move-line.ts); goalState, goalStateOf and goalCardHtml
// are read from src/views/goals/cards.ts, and gpCard and GOAL_PEEK_SECTIONS from src/views/peek-kinds/goal-peek.ts,
// with their types stripped (node:module's stripTypeScriptTypes) and `export ` dropped, and run under node:vm with
// the same stubs, the modules' state objects (shell, goalsState, reviewState) stubbed with the values the page's
// globals had. The cases are the source test's, unchanged.
import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import module from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { uiForms } from './lib/ui-forms.mjs';
// kit-1958: a case that reads the app's .ts through node:module's stripTypeScriptTypes skips on Node 18 and 20,
// which lack it, as test/apps-data-later.test.mjs does; on 22 and later a missing one fails the case
const NO_STRIP = Number(process.versions.node.split('.')[0]) < 22 ? 'Node 18 and 20 have no node:module stripTypeScriptTypes to read the app\'s .ts with' : false;

const read = (rel) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const MOVES = JSON.parse(read('test/fixtures/next-moves/moves.json')).moves;
const move = (subject) => { const m = MOVES.find((x) => x.subject === subject); assert.ok(m, `the fixture has ${subject}`); return structuredClone(m); };
const NOW = Date.parse('2026-11-19T12:00:00.000Z');

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'apps', 'dashboard', 'src');
const LIB = path.join(ROOT, 'apps', 'dashboard', 'lib-dist');
// with no lib-dist/, every test skips locally; under CI the file fails
const UNBUILT = fs.existsSync(LIB) ? false : 'build apps/dashboard first (npm run build)';
if (UNBUILT && process.env.CI) throw new Error(UNBUILT);
const test = (name, o, fn) => { if (typeof o === 'function') { fn = o; o = {}; } return nodeTest(name, UNBUILT ? { ...o, skip: UNBUILT } : o, fn); };
const lib = (...p) => import(pathToFileURL(path.join(LIB, ...p)).href);
const { nextMoveLine } = UNBUILT ? {} : await lib('lib', 'next-move-line.js');
const { esc } = UNBUILT ? {} : await lib('lib', 'shell-page.js');
// kit-1042: the string forms of src/shared/ui/ (badgeHtml, peekSectionHtml…), which the views' sources call, compiled by
// test/lib/ui-forms.mjs and put in the sandbox; imported once, so its scratch folder goes at once
const UI = UNBUILT ? null : await uiForms(path.join(ROOT, 'apps', 'dashboard'));
UI?.close();

// a module's declaration by name, types stripped: `export function <name>(` to its closing `}` at column 0, or
// `export const <name>` to the line that ends it (`;` on its own line's end at column 0's statement)
const stripped = (rel) => module.stripTypeScriptTypes(fs.readFileSync(path.join(SRC, rel), 'utf8'));
function decl(src, name) {
  const lines = src.split('\n');
  const at = lines.findIndex((l) => l.startsWith(`export function ${name}(`) || l.startsWith(`export const ${name} `) || l.startsWith(`export const ${name}=`) || l.startsWith(`export const ${name}:`));
  assert.ok(at >= 0, `the app declares ${name}`);
  let end = at;
  if (!/;\s*$/.test(lines[at]) || lines[at].startsWith('export function')) while (end < lines.length && !/^\}[;]?\s*$/.test(lines[end])) end++;
  return lines.slice(at, end + 1).join('\n').replace(/^export /, '');
}

function page() {
  const cards = stripped('views/goals/cards.ts'), peek = stripped('views/peek-kinds/goal-peek.ts');
  const code = [decl(cards, 'goalState'), decl(cards, 'goalStateOf'), decl(cards, 'goalCardHtml'), decl(peek, 'gpCard'), decl(peek, 'GOAL_PEEK_SECTIONS')].join('\n');
  const ctx = vm.createContext({
    ...UI?.forms,
    esc, nextMoveLine: (mv, now = NOW) => nextMoveLine(mv, now),
    shell: { DATA: { ooda: { goals: [] } } }, viewer: () => false, goalsState: { FLEET: { data: null } }, peeksState: { KEY_TIPS: {} },
    reviewState: { HOLD_STATE_WORDS: { parked: 'Parked', draining: 'Draining' } }, holdState: (h) => (h.mode === 'park' ? 'parked' : 'draining'), fleetMoveReady: () => true,
    when: (iso) => String(iso), qlink: (id, text) => `<a class="linkish" href="#q/${encodeURIComponent(id)}">${text}</a>`,
    planningFor: () => [], goalBlock: () => null, fileHref: () => '#file', subj: () => '', subjData: () => ({}), registryAttestLine: () => '',
    cardHead: () => '<div class="card-head"></div>', goalStepsOf: () => '<ol class="steps"></ol>',
    psect: (title, body) => `<div class="card psect"><h3>${title}</h3>${body}</div>`,
  });
  vm.runInContext(`Date.now = () => ${NOW};\n${code}\n;globalThis.api = { nextMoveLine, goalState, goalStateOf, goalCardHtml, GOAL_PEEK_SECTIONS };`, ctx);
  return ctx.api;
}

const R = { goals: [{ id: 'g-built', features: ['f'] }, { id: 'g-building', features: ['f2'] }], features: { f: { points_left: 0, blocked_by_questions: [] }, f2: { points_left: 3, blocked_by_questions: ['q-x'] } } };
const goal = (next_move, extra = {}) => ({ id: 'g-built', title: 'A goal', status: 'ready', check: { definition: [] }, next_move, ...extra });
// the goal card's next line: the inside of its <p class="goal-next">, or null when it has none
const cardLine = (api, g) => { const m = /<p class="goal-next">([\s\S]*?)<\/p>/.exec(api.goalCardHtml(g, R, [])); return m ? m[1] : null; };

test('next-moves A14: the goal card, its drawer and the hold sentence render the goal\'s next move', { skip: NO_STRIP }, async (t) => {
  const api = page();
  await t.test('the owner is You, and the words link the question in ref', () => {
    const line = cardLine(api, goal(move('goal:g-20261114-101500000-supervisor')));
    assert.match(line, /^<span class="next-move" data-flag="" data-quiet=""><span class="k">Next<\/span> <span class="who">You<\/span> /, 'Next, then You for the owner');
    assert.match(line, /<span class="w"><a class="linkish" href="#q\/q-20261118-140210554-supervisor">Answer: is it met\?<\/a><\/span>/, 'the words link the question');
    assert.match(line, /<span class="age">22 h<\/span><\/span>$/, 'its age: 22 h since 2026-11-18T14:02');
  });
  await t.test('another holder by name, with its age', () => {
    const line = cardLine(api, goal(move('goal:g-20261116-090000000-supervisor')));
    assert.match(line, /<span class="who">Supervisor<\/span>/, 'the supervisor by name');
    assert.match(line, /<span class="age">14 h<\/span>/, 'its age');
    assert.match(cardLine(api, goal({ ...move('ticket:kit-12-board-column'), since: '2026-11-19T11:48:00.000Z' })), /<span class="who">Worker<\/span> <span class="w">Building<\/span> <span class="age">12 min<\/span>/, 'a worker\'s move, in minutes');
    assert.match(cardLine(api, goal({ ...move('ticket:kit-12-board-column'), since: '2026-11-15T12:00:00.000Z' })), /<span class="age">4 days<\/span>/, 'past two days, in days');
    assert.match(cardLine(api, goal({ ...move('ticket:kit-12-board-column'), since: '2026-11-16T22:00:00.000Z' })), /<span class="age">3 days<\/span>/, '62 h rounds to 3 days, as the mock\'s');
  });
  await t.test('owed is red, with how long it has been owed', () => {
    const line = cardLine(api, goal(move('goal:g-20261117-050000000-supervisor')));
    assert.match(line, /^<span class="next-move flag" data-flag="owed"/, 'the red tone');
    assert.match(line, /<span class="age">owed for 27 h<\/span>/, 'owed for its age');
  });
  await t.test('stalled is red, with how long it has stalled', () => {
    const line = cardLine(api, goal({ ...move('planner:hub-holders'), via: 'planner:hub-holders' }));
    assert.match(line, /^<span class="next-move flag" data-flag="stalled"/, 'the red tone');
    assert.match(line, /<span class="age">stalled for \d+ (h|days)<\/span>/, 'stalled for its age');
  });
  await t.test('waiting is calm, never red: a valid wait in line, with how long it has waited', () => {
    const line = cardLine(api, goal(move('ticket:kit-903-sdk-settings')));
    assert.match(line, /^<span class="next-move waiting" data-flag="waiting"/, 'the calm tone');
    assert.match(line, /Waiting behind kit-901-vendor-sdk .*: 2 tickets ahead/);
    assert.match(line, /<span class="age">waiting for \d+ (h|days)<\/span>/, 'waiting for its age');
  });
  await t.test('no next move is red, with its age alone', () => {
    const line = cardLine(api, goal(move('goal:g-20261112-060000000-supervisor')));
    assert.match(line, /^<span class="next-move flag" data-flag="none" data-quiet=""><span class="k">Next<\/span> <span class="who">Nobody<\/span> <span class="w">No next move<\/span> <span class="age">3 days<\/span>/, 'red, Nobody, its words and its age');
  });
  await t.test('quiet is muted, never red', () => {
    for (const s of ['goal:g-20261113-070000000-supervisor', 'goal:g-20261113-080000000-supervisor']) {
      const line = cardLine(api, goal(move(s)));
      assert.match(line, /^<span class="next-move quiet" data-flag="" data-quiet="(hold|drain)">/, `${s} muted`);
    }
  });
  await t.test('the flag as the kit set it: never worked out from the holder or the age', () => {
    const old = { ...move('goal:g-20261117-050000000-supervisor'), flag: null, since: '2026-11-01T00:00:00.000Z' };
    const line = cardLine(api, goal(old));
    assert.match(line, /^<span class="next-move" data-flag=""/, 'a supervisor\'s move weeks old, flag null: not red');
    assert.doesNotMatch(line, /owed for/, 'and not owed');
    const fresh = { ...move('goal:g-20261114-101500000-supervisor'), flag: 'stalled', since: '2026-11-19T11:59:00.000Z' };
    assert.match(cardLine(api, goal(fresh)), /^<span class="next-move flag" data-flag="stalled".*stalled for 1 min/, 'an owner\'s move a minute old, flag stalled: red');
  });
  await t.test('each ref opens where the page has a place for it; a chore has none', () => {
    assert.match(cardLine(api, goal(move('goal:g-20261116-080000000-supervisor'))), /href="#thread\/m-20261118-221500000-plan-board-chores">Answer the planner: review-request<\/a>/, 'a message: its thread');
    assert.match(cardLine(api, goal(move('goal:g-20261116-090000000-supervisor'))), /href="#goal\/g-20261116-080000000-supervisor">/, 'a goal');
    assert.match(cardLine(api, goal(move('ticket:kit-13-board-drawer'))), /href="#ticket\/kit-12-board-column">/, 'a ticket');
    assert.match(cardLine(api, goal(move('chore:settings'))), /href="https:\/\/github.com\/example-org\/example-repo\/pull\/412" target="_blank" rel="noopener noreferrer">Merge it<\/a>/, 'a PR: its URL');
    assert.match(cardLine(api, goal(move('goal:g-20261115-120000000-supervisor'))), /<span class="w">Merge it<\/span>/, 'a chore: the words alone');
    const at = (kind, id) => cardLine(api, goal({ ...move('goal:g-20261117-050000000-supervisor'), ref: { kind, id } }));
    assert.match(at('o', 'o-1'), /href="#observation\/o-1">/, 'a follow-up: its observation');
    assert.match(at('t', 't-1'), /href="#talk\/t-1">/, 'a thread: its card');
    assert.match(at('a', 'a-1'), /href="#act\/a-1">/, 'an act');
  });
  await t.test('the words and a bad ref are escaped or dropped', () => {
    const line = cardLine(api, goal({ ...move('chore:settings'), words: '<img src=x onerror=alert(1)>', ref: { kind: 'pr', id: 412, url: 'javascript:alert(1)' } }));
    assert.ok(line.includes('&lt;img src=x onerror=alert(1)&gt;') && !line.includes('<img'), 'the words as text');
    assert.doesNotMatch(line, /<a /, 'no link for a PR URL that isn\'t https');
  });
  await t.test('a move off the contract still draws, without guessing', () => {
    const base = move('goal:g-20261117-050000000-supervisor');
    const line = (over) => cardLine(api, goal({ ...base, ...over }));
    assert.match(line({ flag: 'late' }), /^<span class="next-move flag" data-flag="late".*<span class="age">27 h<\/span>/, 'an unknown flag: red, the age alone');
    assert.match(line({ flag: 'owed', quiet: 'hold' }), /^<span class="next-move flag" /, 'flag and quiet both set: red wins');
    assert.match(line({ holder: '<b>x</b>' }), /<span class="who">&lt;b&gt;x&lt;\/b&gt;<\/span>/, 'the holder escaped');
    assert.match(line({ holder: 'operator' }), /<span class="who">Operator<\/span>/, 'an unknown holder: itself, capitalised');
    assert.doesNotMatch(line({ since: 'soon' }), /class="age"/, 'an unparsable since: no age');
    assert.doesNotMatch(line({ since: undefined }), /class="age"/, 'no since: no age');
    assert.doesNotMatch(line({ ref: { kind: 'q', id: '' } }), /<a /, 'an empty ref id: plain words');
  });
  await t.test('a running goal with no move has no next line', () => {
    assert.equal(cardLine(api, goal(null)), null, 'no <p class="goal-next"> on the card');
  });
  await t.test('the drawer\'s Steps carries the same move', () => {
    const g = goal(move('goal:g-20261117-050000000-supervisor'));
    const steps = api.GOAL_PEEK_SECTIONS.steps(g, { s: api.goalState(g, R, []), R });
    const card = cardLine(api, g);
    assert.ok(card.includes('owed for 27 h'), 'the card has the move');
    assert.ok(steps.includes(`<p class="goal-next measure">${card}</p>`), `the drawer's next line is the card's: ${steps}`);
  });
  await t.test('the hold sentence is followed by the move', () => {
    const g = goal(move('goal:g-20261113-070000000-supervisor'), { hold_view: { mode: 'park', running: [], by: 'owner' } });
    const next = api.goalState(g, R, []).next;
    assert.ok(next.startsWith('Parked: its sessions stopped with their work pushed and a handoff; nothing starts and nothing merges (set by you). <span class="next-move'), next);
    assert.ok(cardLine(api, g).endsWith(api.nextMoveLine(g.next_move)), 'on the card too');
    const d = goal(move('goal:g-20261113-080000000-supervisor'), { hold_view: { mode: 'drain', running: [], by: 'supervisor' } });
    assert.ok(api.goalState(d, R, []).next.startsWith('Draining: what is running finishes and merges; nothing new starts (set by the supervisor). <span class="next-move'), 'a drain\'s sentence, then the move');
  });
  await t.test('a met or let-go goal keeps its own line', () => {
    const mv = move('goal:g-20261117-050000000-supervisor');
    assert.equal(api.goalState(goal(mv, { status: 'met' }), R, []).next, 'The measure reached its target.', 'met: its own line');
    assert.equal(api.goalState(goal(mv, { status: 'abandoned', decision: { notes: 'not now' } }), R, []).next, 'You let it go: not now', 'let go: your notes');
    assert.equal(api.goalState(goal(mv, { status: 'abandoned', hold_view: { mode: 'let-go', running: [] } }), R, []).next, 'You let it go.', 'let go, held let-go: its own line');
  });
  await t.test('goalStateOf writes no next line for a running goal', () => {
    const plain = { title: 'A goal', check: { definition: [] }, next_move: null };
    const cases = {
      'at-target': { id: 'g-built', status: 'ready', at_target: { value: 12, at: '2026-11-18T00:00:00Z', question: 'q-met' } },
      'planning': { id: 'g-none', status: 'ready' },
      'measuring': { id: 'g-built', status: 'ready' },
      'building': { id: 'g-building', status: 'ready' },
      'awaiting': { id: 'g-d', status: 'draft' },
      'refining': { id: 'g-d', status: 'draft', decision: { verdict: 'refine', notes: 'smaller' } },
      'defining': { id: 'g-d', status: 'draft', check: { definition: ['the measure'] } },
      'designing': { id: 'g-d', status: 'draft' },
    };
    const qs = { awaiting: [{ kind: 'goal-approval', goal: 'g-d', id: 'q-a' }] };
    for (const [key, g] of Object.entries(cases)) {
      const s = api.goalStateOf({ ...plain, ...g }, { ...R, goals: [...R.goals, { id: 'g-none', features: [] }] }, qs[key] ?? [{ kind: 'goal-definition', id: 'q-def' }]);
      assert.equal(s.key, key, `the case reaches ${key}`);
      assert.equal(s.next, undefined, `${key}: no next line of its own`);
    }
    // the branches no case above reaches: only the met and let-go returns hold a next
    const held = api.goalStateOf.toString().split('\n').filter((l) => /\bnext:/.test(l)).map((l) => /key: '([^']+)'/.exec(l)?.[1]);
    assert.deepEqual(held, ['met', 'let-go'], 'only the met and let-go lines write next');
  });
});
