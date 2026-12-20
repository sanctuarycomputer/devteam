// salience-settings@1's binding (kit-1304): production_sensors and salience, the supervisor's own
// settings, land only from its settings chore (merge --chore settings) with the signal-tuning decision
// that names the change exactly (key, from main's value, to what lands), stepped and paced per value,
// and never over the owner's tweak (from_turn) until they change it. Decisions, the acts that carried them
// out, turns and threads are written into the live log by hand, dated days back (the command that
// writes signal-tuning decisions is kit-1318); merge runs for real on a fleet fixture.
// Run: env -u TMUX node --test --test-concurrency=2 test/salience-binding.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const SETTINGS = 'docs/devteam/project/settings.md';
const KIT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'docs', 'devteam');
const HOUR = 3600000, DAY = 24 * HOUR;
const SENSORS = { site: { url: 'https://site.example.test/' }, api: { url: 'https://api.example.test/' }, shop: { url: 'https://shop.example.test/' } };

const editSettings = (dir, fn) => {
  const f = path.join(dir, SETTINGS);
  const txt = cliRead(fs.readFileSync, fs, f, 'utf8');
  const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
  const j = JSON.parse(m[1]);
  fn(j);
  fs.writeFileSync(f, txt.replace(m[1], () => JSON.stringify(j, null, 2)));
};
const onMain = (F, fn) => { editSettings(F.old, fn); F.g(['commit', '-qam', 'settings on main'], F.old); F.g(['push', '-q', 'origin', 'main'], F.old); };
// main with the two sensors, and these values of the tuned keys
const start = (name, set = {}) => { const F = fleetFixture(name); onMain(F, (j) => { j.sensors = SENSORS; Object.assign(j, set); }); return F; };

// A PR branch off origin/main whose settings edit is fn, pushed (again, if it was), with its PR text.
// kind: chore (branch chore-<slug>), ticket (ticket/<slug>) or session (session/<slug>).
function pr(F, slug, fn, kind = 'chore') {
  const { old, g } = F;
  const branch = kind === 'chore' ? `chore-${slug}` : `${kind}/${slug}`;
  const w = path.join(old, '.worktrees', `pr-${kind}-${slug}`);
  g(['fetch', '-q', 'origin'], old);
  g(['worktree', 'add', '-q', '-B', branch, w, 'origin/main'], old);
  editSettings(w, fn);
  g(['commit', '-qam', slug], w);
  g(['push', '-q', '-f', 'origin', branch], w);
  g(['worktree', 'remove', '--force', w], old);
  write(path.join(old, `docs/devteam/run/pr/${branch}.md`), `# ${kind === 'chore' ? branch : slug}: x\n\n## One-way doors\n\nNone.\n`);
}
const merge = (F, args) => { const r = F.run(F.old, ['merge', ...args], SUP); return { status: r.status, text: `${r.out}\n${r.err}` }; };
const dry = (F, slug = 'settings') => merge(F, ['--chore', slug, '--dry-run']);
// each assertion says what it expected first, so a red run reads as its own check
const lands = (r) => { assert.equal(r.status, 0, `should land: ${r.text}`); assert.doesNotMatch(r.text, /signal-tuning|production_sensors|salience\./, `should land with no tuning refusal: ${r.text}`); };
const refused = (r, re) => { assert.notEqual(r.status, 0, `should be refused (${re}): ${r.text}`); assert.match(r.text, re, `should be refused naming ${re}: ${r.text}`); };
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// lines as the kit would have written them agoMs back; each id is new (a line in the same millisecond moves back one)
const used = new Set();
const PREFIX = { decision: 'd', act: 'a', turn: 'u', thread: 't', observation: 'o' };
function hand(F, by, o, agoMs) {
  let t = Date.now() - agoMs;
  const idAt = (ms) => { const iso = new Date(ms).toISOString(); return [iso, `${PREFIX[o.type]}-${iso.slice(0, 10).replace(/-/g, '')}-${iso.slice(11, 23).replace(/[:.]/g, '')}-${by}`]; };
  while (used.has(idAt(t)[1])) t -= 1;
  const [iso, id] = idAt(t);
  used.add(id);
  const dir = path.join(F.old, 'docs/devteam/run/log');
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, `${by}-${iso.slice(0, 7)}.jsonl`), `${JSON.stringify({ v: 1, id, op: 'new', ...(by === 'owner' ? { channel: 'cli' } : {}), ...o, at: iso, by })}\n`);
  return id;
}
// a later line setting fields on a record (a correction), as its writer would write it now
const setLine = (F, by, id, type, fields) => { const iso = new Date().toISOString(); fs.appendFileSync(path.join(F.old, 'docs/devteam/run/log', `${by}-${iso.slice(0, 7)}.jsonl`), `${JSON.stringify({ v: 1, id, type, op: 'set', ...fields, at: iso, by })}\n`); };
// a signal-tuning decision (an hour back unless said), and the act a merge logs when it carries one out
const decide = (F, key, from, to, extra = {}, ago = HOUR) => hand(F, 'supervisor', { type: 'decision', class: 'signal-tuning', what: `tune ${key}`, authority: 'constitution', tuning: { key, from, to, ...extra } }, ago);
// (the merge-chore act first, then the signal-tuning act naming its sha, as merge writes them; final-2 F1)
let landings = 0;
const carried = (F, key, from, to, ago, extra = {}) => {
  const d = decide(F, key, from, to, extra, ago + HOUR);
  const sha = (++landings).toString(16).padStart(40, 'a');
  const m = hand(F, 'supervisor', { type: 'act', class: 'merge-chore', what: `merged chore-settings at ${sha}`, refs: ['chore-settings'], reversible: false }, ago + 1);
  hand(F, 'supervisor', { type: 'act', class: 'signal-tuning', decision: d, what: `changed ${key} as ${d} decided, by merging chore-settings at ${sha}`, refs: ['chore-settings', m], reversible: true }, ago);
  return d;
};
// the owner's thread about a Settings row, and a turn in it
const settingsThread = (F, key, ago) => hand(F, 'owner', { type: 'thread', title: `Setting · ${key}`, subject: { kind: 'page', view: `#settings?key=${key}`, quote: key } }, ago);
const turn = (F, by, thread, ago) => hand(F, by, { type: 'turn', thread, text: 'Lower the act bar a little.' }, ago);
const liveLog = (F) => { const d = path.join(F.old, 'docs/devteam/run/log'); return fs.readdirSync(d).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(d, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))); };
// a sensor's check hash as the kit computes it (sensor status --json, sensorTrust)
const checkOf = (F, name) => JSON.parse(F.ok(F.old, ['sensor', 'status', '--json'], SUP).replace(/^[^[]*/, '')).find((s) => s.name === name).check;

test("salience B1: signal-tuning is the supervisor's own class: in constitution.md's constitutional list and words, decided without a warning, and named in CLASS_WORDS", () => {
  const block = JSON.parse(cliRead(fs.readFileSync, fs, path.join(KIT, 'governance/constitution.md'), 'utf8').match(/```json devteam\s*\n([\s\S]*?)\n```/)[1]);
  assert.ok(block.constitutional.includes('signal-tuning'), 'signal-tuning is constitutional');
  assert.ok(!Object.hasOwn(block.classes, 'signal-tuning') && !block.owner_only.includes('signal-tuning'), 'and nothing else');
  assert.match(cliRead(fs.readFileSync, fs, path.join(KIT, 'governance/constitution.md'), 'utf8'), /`signal-tuning` \(a change to the supervisor's own salience settings, `production_sensors` and `salience`, inside the kit's ranges\) is constitutional/);
  assert.match(cliRead(fs.readFileSync, fs, path.join(KIT, 'scripts/devteam.mjs'), 'utf8'), /\n {2}'signal-tuning': '[^'\n]+',\n/, 'a CLASS_WORDS row');
  const F = fleetFixture('sb-class');
  try {
    const r = F.run(F.old, ['decide', '--class', 'signal-tuning', '--', 'lower the act bar'], SUP);
    assert.equal(r.status, 0, r.err);
    assert.doesNotMatch(`${r.out}\n${r.err}`, /not in constitution\.md/, 'authorise accepts it without a warning');
  } finally { F.done(); }
});

test('salience B1: production_sensors lands from the settings chore only with the uncarried decision naming exactly that change; an extra entry, a changed check or confirm_with, or no decision is refused naming the entry', () => {
  const F = start('sb-bind');
  try {
    const C = checkOf(F, 'site'), CA = checkOf(F, 'api');
    const mark = { site: { check: C } };
    pr(F, 'settings', (j) => { j.production_sensors = mark; });
    refused(dry(F), /changes production_sensors\.site, and no signal-tuning decision not yet carried out names that change/);
    const D = decide(F, 'production_sensors', {}, mark);
    pr(F, 'settings', (j) => { j.production_sensors = { ...mark, api: { check: CA } }; });
    refused(dry(F), new RegExp(`changes production_sensors\\.api otherwise than ${D} decided`));
    pr(F, 'settings', (j) => { j.production_sensors = { site: { check: 'sha256:other' } }; });
    refused(dry(F), new RegExp(`changes production_sensors\\.site otherwise than ${D} decided`));
    const both = { site: { check: C }, api: { check: CA, confirm_with: ['site'] } };
    const D2 = decide(F, 'production_sensors', {}, both);
    pr(F, 'settings', (j) => { j.production_sensors = { site: { check: C }, api: { check: CA, confirm_with: [] } }; });
    refused(dry(F), new RegExp(`changes production_sensors\\.api otherwise than ${D2} decided`));
    // a decided mark the kit's ranges refuse (it names no sensor) is refused too
    const ghost = { ghost: { check: 'sha256:x' } };
    decide(F, 'production_sensors', {}, ghost);
    pr(F, 'settings', (j) => { j.production_sensors = ghost; });
    refused(dry(F), /settings production_sensors\.ghost/);
    // exactly D's change lands, and the merge logs the act that carries D out
    pr(F, 'settings', (j) => { j.production_sensors = mark; });
    const r = merge(F, ['--chore', 'settings']);
    assert.equal(r.status, 0, r.text);
    assert.match(r.text, new RegExp(`carried out ${D}: production_sensors`));
    const log = liveLog(F);
    const m = log.find((o) => o.type === 'act' && o.class === 'merge-chore' && o.refs?.includes('chore-settings'));
    const a = log.find((o) => o.type === 'act' && o.class === 'signal-tuning' && o.decision === D);
    assert.ok(m && a, 'the merge and the signal-tuning act under D');
    assert.deepEqual(a.refs, ['chore-settings', m.id]);
    assert.match(a.what, new RegExp(`^changed production_sensors as ${D} decided, by merging chore-settings at [0-9a-f]{40}$`));
  } finally { F.done(); }
});

test('salience B1: salience lands only with its decision too', () => {
  const F = start('sb-sal', { salience: { act: 0.45 } });
  try {
    pr(F, 'settings', (j) => { j.salience = { act: 0.42 }; });
    refused(dry(F), /changes salience\.act, and no signal-tuning decision not yet carried out names that change/);
    // a decision from a value main no longer has names no change of main's
    decide(F, 'salience', { act: 0.4 }, { act: 0.42 });
    refused(dry(F), /changes salience\.act, and no signal-tuning decision not yet carried out names that change/);
    decide(F, 'salience', { act: 0.45 }, { act: 0.42 });
    lands(dry(F));
  } finally { F.done(); }
});

test("salience B1: the same change, with its decision, in any PR but the supervisor's settings chore is refused naming the entry", () => {
  const F = start('sb-other');
  try {
    const mark = { site: { check: checkOf(F, 'site') } };
    decide(F, 'production_sensors', {}, mark);
    const only = /changes production_sensors\.site: production_sensors changes only in the supervisor's settings chore \(merge --chore settings\)/;
    pr(F, 'tidy', (j) => { j.production_sensors = mark; });
    refused(dry(F, 'tidy'), only);
    pr(F, 'sb-1-mark', (j) => { j.production_sensors = mark; }, 'ticket');
    refused(merge(F, ['sb-1-mark', '--dry-run']), only);
    const T = 't-20261201-090000000-owner';
    pr(F, T, (j) => { j.production_sensors = mark; }, 'session');
    refused(merge(F, ['--session', T, '--dry-run']), only);
    // and from the settings chore, it lands
    pr(F, 'settings', (j) => { j.production_sensors = mark; });
    lands(dry(F));
  } finally { F.done(); }
});

test('salience B2: a salience leaf moving more than 0.05 (a bar or a weight) or a fifth of its kit range (any other number) is refused', () => {
  const F = start('sb-step', { salience: { act: 0.45 } });
  try {
    const from = { act: 0.45 };
    const step = (to, re) => { decide(F, 'salience', from, to); pr(F, 'settings', (j) => { j.salience = to; }); if (re) refused(dry(F), re); else lands(dry(F)); };
    step({ act: 0.35 }, /salience\.act moves 0\.1 \(0\.45 to 0\.35\): at most 0\.05 in one change/);
    step({ act: 0.45, orient: 0.24 }, /salience\.orient moves 0\.06 \(0\.3 to 0\.24\): at most 0\.05/);
    step({ act: 0.45, authority: { agent: 0.56 } }, /salience\.authority\.agent moves 0\.06 \(0\.5 to 0\.56\): at most 0\.05/);
    step({ act: 0.45, half_life_days: 13 }, /salience\.half_life_days moves 6 \(7 to 13\): at most 5\.8 in one change/);
    step({ act: 0.45, throttle: { acts_per_window: 5 } }, /salience\.throttle\.acts_per_window moves 2 \(3 to 5\): at most 1\.8/);
    step({ act: 0.4, half_life_days: 12 }, null);
  } finally { F.done(); }
});

test('salience B2: a salience leaf changed within 7 days of its last landed change is refused, per leaf; after a landed from_turn change, refused naming the owner\'s turn until they change it', () => {
  const F = start('sb-pace', { salience: { act: 0.45 } });
  try {
    const from = { act: 0.45 };
    const U = 'u-20261201-090000000-owner';
    carried(F, 'salience', { act: 0.35 }, { act: 0.4 }, 20 * DAY);
    const H1 = carried(F, 'salience', { act: 0.4 }, { act: 0.45 }, 3 * DAY);
    carried(F, 'salience', { act: 0.45 }, { act: 0.45, half_life_days: 6 }, 8 * DAY);
    const H2 = carried(F, 'salience', { act: 0.45 }, { act: 0.45, throttle: { acts_per_window: 2 } }, 6 * DAY);
    const H3 = carried(F, 'salience', { act: 0.45 }, { act: 0.45, authority: { agent: 0.45 } }, 29 * DAY, { from_turn: U });
    carried(F, 'salience', { act: 0.45 }, { act: 0.45, authority: { teammate: 0.7 } }, 31 * DAY, { from_turn: U });
    const tune = (to, re) => { decide(F, 'salience', from, to); pr(F, 'settings', (j) => { j.salience = to; }); if (re) refused(dry(F), re); else lands(dry(F)); };
    tune({ act: 0.42 }, new RegExp(`salience\\.act changed 3 days ago \\(${H1}, landed by a-[^)]+\\): a value changes at most once in 7 days`));
    // act's latest landed change (3 days ago) counts, not its older one (20 days ago)
    // throttle.acts_per_window, 6 days ago: just inside the 7 days
    tune({ act: 0.45, throttle: { acts_per_window: 4 } }, new RegExp(`salience\\.throttle\\.acts_per_window changed 6 days ago \\(${H2}, landed by a-[^)]+\\)`));
    tune({ act: 0.45, orient: 0.28 }, null);
    tune({ act: 0.45, half_life_days: 9 }, null);
    tune({ act: 0.45, authority: { agent: 0.47 } }, new RegExp(`salience\\.authority\\.agent was set by the owner's turn ${U} \\(${H3}, 29 days ago\\): the supervisor leaves it as the owner set it until the owner changes it`));
    // the owner's tweak 31 days ago still holds: no expiry (d-20261213-194003532)
    tune({ act: 0.45, authority: { teammate: 0.72 } }, /salience\.authority\.teammate was set by the owner's turn [^ ]+ \([^,]+, 31 days ago\): the supervisor leaves it as the owner set it until the owner changes it/);
  } finally { F.done(); }
});

test('salience B2: a production_sensors entry changed within 7 days is refused, except a stale re-mark and an unmark; a first mark lands, a mark after an unmark is paced', () => {
  const F = start('sb-entry');
  try {
    const C = checkOf(F, 'site'), CA = checkOf(F, 'api'), CS = checkOf(F, 'shop');
    onMain(F, (j) => { j.production_sensors = { site: { check: C } }; });
    const H = carried(F, 'production_sensors', {}, { site: { check: C } }, 3 * DAY);
    carried(F, 'production_sensors', { api: { check: CA } }, {}, 3 * DAY);
    let main = { site: { check: C } };
    const tune = (to, re) => { decide(F, 'production_sensors', main, to); pr(F, 'settings', (j) => { j.production_sensors = to; }); if (re) refused(dry(F), re); else lands(dry(F)); };
    // a change to a mark that isn't stale, 3 days after it landed
    tune({ site: { check: 'sha256:other' } }, new RegExp(`production_sensors\\.site changed 3 days ago \\(${H}, landed by a-[^)]+\\)`));
    // api, unmarked 3 days ago, marked again: paced, even with production evidence (a deploy it saw after a release)
    hand(F, 'supervisor', { type: 'act', class: 'release-production', what: 'released v1 to production', refs: [], reversible: false }, 2 * DAY);
    hand(F, 'supervisor', { type: 'observation', source: 'api', subject: 'sensor:api', detector: 'sensor', kind: 'deploy', detail: 'api: release v1', severity: 0, valence: 0 }, 2 * DAY - HOUR);
    tune({ site: { check: C }, api: { check: CA } }, /production_sensors\.api changed 3 days ago/);
    // shop, never marked: a first mark has no change to pace from
    tune({ site: { check: C }, shop: { check: CS } }, null);
    // the unmark
    tune({}, null);
    // main's mark goes stale (its check is no longer site's); the re-mark lands
    onMain(F, (j) => { j.production_sensors = { site: { check: 'sha256:stale' } }; });
    main = { site: { check: 'sha256:stale' } };
    // a change to the stale mark that doesn't make it valid is paced
    tune({ site: { check: 'sha256:still-wrong' } }, /production_sensors\.site changed 3 days ago/);
    tune({ site: { check: C } }, null);
  } finally { F.done(); }
});

test("salience B2: a production_sensors entry the owner's tweak set is held: a new check or an unmark is refused naming the turn", () => {
  const F = start('sb-held');
  try {
    const C = checkOf(F, 'site'), CA = checkOf(F, 'api');
    onMain(F, (j) => { j.production_sensors = { site: { check: C }, api: { check: CA } }; });
    const main = { site: { check: C }, api: { check: CA } };
    const T = settingsThread(F, 'production_sensors', 12 * DAY);
    const U = turn(F, 'owner', T, 11 * DAY);
    carried(F, 'production_sensors', { api: { check: CA } }, main, 10 * DAY, { from_turn: U });
    const tune = (to, re) => { decide(F, 'production_sensors', main, to); pr(F, 'settings', (j) => { j.production_sensors = to; }); if (re) refused(dry(F), re); else lands(dry(F)); };
    const held = new RegExp(`production_sensors\\.site was set by the owner's turn ${esc(U)}`);
    // site, marked by the owner's tweak 10 days ago: a new check, and an unmark, are both held
    tune({ site: { check: 'sha256:other' }, api: { check: CA } }, held);
    tune({ api: { check: CA } }, held);
    // api, which the owner's tweak didn't change, unmarks
    tune({ site: { check: C } }, null);
  } finally { F.done(); }
});

test("salience B2: the owner's correction of a tuning frees no change from the step, the pace or the hold; their tweak (from_turn) carries it", () => {
  const F = start('sb-undo', { salience: { act: 0.35 } });
  try {
    const from = { act: 0.35 };
    const tune = (to, ft, re) => { decide(F, 'salience', from, to, ft ? { from_turn: ft } : {}); pr(F, 'settings', (j) => { j.salience = to; }); if (re) refused(dry(F), re); else lands(dry(F)); };
    // act moved 0.45 to 0.35 forty days ago; the owner corrected it, and it was moved back
    const Y = carried(F, 'salience', { act: 0.45 }, { act: 0.35 }, 40 * DAY);
    F.ok(F.old, ['correct', Y, '--reason', 'not this one']);
    carried(F, 'salience', { act: 0.35 }, { act: 0.45 }, 39 * DAY);
    // two days ago the owner's own tweak set it to 0.35 again
    const T = settingsThread(F, 'salience', 10 * DAY);
    const U0 = turn(F, 'owner', T, 3 * DAY);
    carried(F, 'salience', { act: 0.45 }, { act: 0.35 }, 2 * DAY, { from_turn: U0 });
    // Y's exact reverse, with no turn: the step, the pace and the owner's hold all refuse it
    tune({ act: 0.45 }, null, new RegExp(`salience\\.act was set by the owner's turn ${esc(U0)}`));
    tune({ act: 0.45 }, null, /salience\.act moves 0\.1 \(0\.35 to 0\.45\)/);
    // the owner's fresh tweak carries it: a step of 0.1, two days after the last change
    tune({ act: 0.45 }, turn(F, 'owner', T, HOUR), null);
  } finally { F.done(); }
});

test('salience B3: from_turn must be the owner\'s turn, in that Settings row\'s thread, at most 7 days old and cited once; it skips the step and the pace but not SALIENCE_BOUNDS', () => {
  const F = start('sb-turn', { salience: { act: 0.45 } });
  try {
    const from = { act: 0.45 };
    const T = settingsThread(F, 'salience', 9 * DAY);
    const U = turn(F, 'owner', T, DAY);
    carried(F, 'salience', { act: 0.4 }, { act: 0.45 }, 2 * DAY);
    const tune = (to, ft, re) => { const d = decide(F, 'salience', from, to, { from_turn: ft }); pr(F, 'settings', (j) => { j.salience = to; }); if (re) refused(dry(F), typeof re === 'function' ? re(d) : re); else lands(dry(F)); return d; };
    tune({ act: 0.6 }, turn(F, 'owner', T, DAY), /settings salience\.act is 0\.6: a number from 0\.35 to 0\.5, the kit's range/);
    tune({ act: 0.41 }, turn(F, 'supervisor', T, DAY), (d) => new RegExp(`${d}'s from_turn u-\\S+-supervisor was written by supervisor: only the owner's own turn is their tweak`));
    const other = settingsThread(F, 'production_sensors', 2 * DAY);
    tune({ act: 0.42 }, turn(F, 'owner', other, DAY), /which is not about the Settings row salience \(a page subject on #settings\?key=salience\)/);
    tune({ act: 0.39 }, hand(F, 'owner', { type: 'turn', thread: T, text: 'Lower it.', owner_act: false }, DAY), /that turn was posted from a computer/);
    tune({ act: 0.43 }, turn(F, 'owner', T, 8 * DAY), /is 8 days old: the owner's tweak is carried out within 7 days of their turn/);
    const U2 = turn(F, 'owner', T, 2 * DAY);
    const first = decide(F, 'salience', { act: 0.5 }, { act: 0.45 }, { from_turn: U2 });
    tune({ act: 0.44 }, U2, new RegExp(`is cited by ${esc(first)} too: one turn of the owner's carries one tuning`));
    // a turn already carried out by a landed decision is used up too (that decision set orient, so act's
    // latest change stays the supervisor's and the valid tweaks below aren't older than an owner's tweak of it)
    const U3 = turn(F, 'owner', T, DAY);
    const landed = carried(F, 'salience', { orient: 0.3 }, { orient: 0.28 }, HOUR, { from_turn: U3 });
    tune({ act: 0.46 }, U3, new RegExp(`is cited by ${esc(landed)} too: one turn of the owner's carries one tuning`));
    // the valid tweaks: a step of 0.1, 2 days after act last changed; and a turn 6 days old, just inside the 7 days
    tune({ act: 0.35 }, U, null);
    tune({ act: 0.4 }, turn(F, 'owner', T, 6 * DAY), null);
  } finally { F.done(); }
});

test('salience B3: a decision carried out by one merge cannot carry another, nor one corrected, without its authority or not the supervisor\'s', () => {
  const F = start('sb-once', { salience: { act: 0.45 } });
  try {
    // carried out already (its act in the log), its change put back on main since: it lands nothing again
    carried(F, 'salience', { act: 0.45 }, { act: 0.43 }, 8 * DAY);
    pr(F, 'settings', (j) => { j.salience = { act: 0.43 }; });
    refused(dry(F), /changes salience\.act, and no signal-tuning decision not yet carried out names that change/);
    // nor does a decision the owner corrected, or one whose recorded authority doesn't hold
    const Dc = decide(F, 'salience', { act: 0.45 }, { act: 0.44 });
    F.ok(F.old, ['correct', Dc, '--reason', 'not this one']);
    pr(F, 'settings', (j) => { j.salience = { act: 0.44 }; });
    refused(dry(F), /changes salience\.act, and no signal-tuning decision not yet carried out names that change/);
    hand(F, 'supervisor', { type: 'decision', class: 'signal-tuning', what: 'tune salience', authority: 'answer', approved_by: 'q-20261201-090000000-supervisor', tuning: { key: 'salience', from: { act: 0.45 }, to: { act: 0.42 } } }, HOUR);
    pr(F, 'settings', (j) => { j.salience = { act: 0.42 }; });
    refused(dry(F), /changes salience\.act, and no signal-tuning decision not yet carried out names that change/);
    // nor one the owner wrote: a signal-tuning decision is the supervisor's
    hand(F, 'owner', { type: 'decision', class: 'signal-tuning', what: 'tune salience', authority: 'constitution', tuning: { key: 'salience', from: { act: 0.45 }, to: { act: 0.41 } } }, HOUR);
    pr(F, 'settings', (j) => { j.salience = { act: 0.41 }; });
    refused(dry(F), /changes salience\.act, and no signal-tuning decision not yet carried out names that change/);
  } finally { F.done(); }
});

test('salience B1: a settings chore changing both keys, only one decided, is refused naming the other (final-1b X1)', () => {
  const F = start('sbx-two', { salience: { act: 0.45 } });
  try {
    const mark = { site: { check: checkOf(F, 'site') } };
    decide(F, 'production_sensors', {}, mark);
    pr(F, 'settings', (j) => { j.production_sensors = mark; j.salience = { act: 0.42 }; });
    refused(dry(F), /changes salience\.act, and no signal-tuning decision not yet carried out names that change/);
  } finally { F.done(); }
});

test('salience B3: a from_turn naming no turn is refused (final-1b X2)', () => {
  const F = start('sbx-noturn', { salience: { act: 0.45 } });
  try {
    decide(F, 'salience', { act: 0.45 }, { act: 0.42 }, { from_turn: 'u-20261201-000000001-owner' });
    pr(F, 'settings', (j) => { j.salience = { act: 0.42 }; });
    refused(dry(F), /from_turn u-20261201-000000001-owner is no turn in the log/);
  } finally { F.done(); }
});

test('salience B1: main moving the tuned key after the PR branched is judged on the landed tree (final-1b X3)', () => {
  const F = start('sbx-moved', { salience: { act: 0.45 } });
  try {
    pr(F, 'settings', (j) => { j.sensors.site.url = 'https://site2.example.test/'; });
    onMain(F, (j) => { j.salience = { act: 0.42 }; });
    const r = dry(F);
    lands(r);
  } finally { F.done(); }
});

test('salience B2: a signal-tuning act merge did not write frees no held value (final-2 X4)', () => {
  const F = start('sbx-act');
  try {
    const C = checkOf(F, 'site'), CA = checkOf(F, 'api');
    onMain(F, (j) => { j.production_sensors = { site: { check: C }, api: { check: CA } }; });
    const main = { site: { check: C }, api: { check: CA } };
    const T = settingsThread(F, 'production_sensors', 12 * DAY);
    const U = turn(F, 'owner', T, 11 * DAY);
    carried(F, 'production_sensors', { api: { check: CA } }, main, 10 * DAY, { from_turn: U });
    const held = new RegExp(`production_sensors\\.site was set by the owner's turn ${esc(U)}`);
    const D2 = decide(F, 'production_sensors', main, { api: { check: CA } });
    pr(F, 'settings', (j) => { j.production_sensors = { api: { check: CA } }; });
    refused(dry(F), held);
    // the supervisor's own act for D2, whose change never landed: not the act merge writes
    const a = F.run(F.old, ['act', '--decision', D2, '--', 'unmarked site'], SUP);
    assert.equal(a.status, 0, `act --decision writes its act: ${a.err}`);
    decide(F, 'production_sensors', main, { api: { check: CA } });
    refused(dry(F), held);
  } finally { F.done(); }
});

test('salience B3: an owner turn older than the tweak behind a held value is refused (final-2b X4)', () => {
  const F = start('sbx-old', { salience: { act: 0.40 } });
  try {
    const T = settingsThread(F, 'salience', 6 * DAY);
    const U1 = turn(F, 'owner', T, 5 * DAY);
    const U2 = turn(F, 'owner', T, 3 * DAY);
    const D2 = carried(F, 'salience', { act: 0.45 }, { act: 0.40 }, 2 * DAY, { from_turn: U2 });
    // no turn: held
    decide(F, 'salience', { act: 0.40 }, { act: 0.42 });
    pr(F, 'settings', (j) => { j.salience = { act: 0.42 }; });
    refused(dry(F), new RegExp(`salience\\.act was set by the owner's turn ${esc(U2)}`));
    // the older turn U1, written before U2: it can't change what U2 set
    const D3 = decide(F, 'salience', { act: 0.40 }, { act: 0.48 }, { from_turn: U1 });
    pr(F, 'settings', (j) => { j.salience = { act: 0.48 }; });
    refused(dry(F), new RegExp(`salience\\.act was set by the owner's newer turn ${esc(U2)} \\(${D2}\\): ${D3}'s from_turn ${esc(U1)} is older`));
  } finally { F.done(); }
});

test("salience B2: a real settings-chore merge of the owner's tweak holds the value (final-3 P0)", () => {
  const F = start('sbx-real', { salience: { act: 0.45 } });
  try {
    const T = settingsThread(F, 'salience', 3 * DAY);
    const U = turn(F, 'owner', T, 2 * DAY);
    const D = decide(F, 'salience', { act: 0.45 }, { act: 0.36 }, { from_turn: U });
    pr(F, 'settings', (j) => { j.salience = { act: 0.36 }; });
    const r = merge(F, ['--chore', 'settings']);
    assert.equal(r.status, 0, `the owner's tweak lands: ${r.text}`);
    decide(F, 'salience', { act: 0.36 }, { act: 0.38 });
    pr(F, 'settings', (j) => { j.salience = { act: 0.38 }; });
    refused(dry(F), new RegExp(`salience\\.act was set by the owner's turn ${esc(U)} \\(${D}`));
  } finally { F.done(); }
});

test('salience B2: a merge act with "; pin" right after its sha still counts as the landing (final-3 P3)', () => {
  const F = start('sbx-pin', { salience: { act: 0.40 } });
  try {
    const T = settingsThread(F, 'salience', 6 * DAY);
    const U = turn(F, 'owner', T, 5 * DAY);
    const sha = 'b'.repeat(40);
    const d = decide(F, 'salience', { act: 0.45 }, { act: 0.40 }, { from_turn: U }, 4 * DAY + HOUR);
    const m = hand(F, 'supervisor', { type: 'act', class: 'merge-chore', what: `merged chore-settings at ${sha}; pin devteam@1.2.3 sha512-abc`, refs: ['chore-settings'], reversible: false }, 4 * DAY + 1);
    hand(F, 'supervisor', { type: 'act', class: 'signal-tuning', decision: d, what: `changed salience as ${d} decided, by merging chore-settings at ${sha}`, refs: ['chore-settings', m], reversible: true }, 4 * DAY);
    decide(F, 'salience', { act: 0.40 }, { act: 0.42 });
    pr(F, 'settings', (j) => { j.salience = { act: 0.42 }; });
    refused(dry(F), new RegExp(`salience\\.act was set by the owner's turn ${esc(U)} \\(${d}`));
  } finally { F.done(); }
});
