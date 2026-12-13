// salience-settings@1's binding (kit-1304): production_sensors and salience, the supervisor's own
// settings, land only from its settings chore (merge --chore settings) with the signal-tuning decision
// that names the change exactly (key, from main's value, to what lands), stepped and paced per value,
// and never over the owner's tweak (from_turn) within 30 days. Decisions, the acts that carried them
// out, turns and threads are written into the live log by hand, dated days back (the command that
// writes signal-tuning decisions is kit-1318); merge runs for real on a fleet fixture.
// Run: env -u TMUX node --test --test-concurrency=2 test/salience-binding.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, write } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const SETTINGS = 'docs/devteam/project/settings.md';
const KIT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'docs', 'devteam');
const HOUR = 3600000, DAY = 24 * HOUR;
const SENSORS = { site: { url: 'https://site.example.test/' }, api: { url: 'https://api.example.test/' }, shop: { url: 'https://shop.example.test/' } };

const editSettings = (dir, fn) => {
  const f = path.join(dir, SETTINGS);
  const txt = fs.readFileSync(f, 'utf8');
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
const carried = (F, key, from, to, ago, extra = {}) => { const d = decide(F, key, from, to, extra, ago + HOUR); hand(F, 'supervisor', { type: 'act', class: 'signal-tuning', decision: d, what: `changed ${key}`, refs: ['chore-settings'], reversible: true }, ago); return d; };
// the owner's thread about a Settings row, and a turn in it
const settingsThread = (F, key, ago) => hand(F, 'owner', { type: 'thread', title: `Setting · ${key}`, subject: { kind: 'page', view: `#settings?key=${key}`, quote: key } }, ago);
const turn = (F, by, thread, ago) => hand(F, by, { type: 'turn', thread, text: 'Lower the act bar a little.' }, ago);
const liveLog = (F) => { const d = path.join(F.old, 'docs/devteam/run/log'); return fs.readdirSync(d).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(d, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))); };
// a sensor's check hash as the kit computes it (sensor status --json, sensorTrust)
const checkOf = (F, name) => JSON.parse(F.ok(F.old, ['sensor', 'status', '--json'], SUP).replace(/^[^[]*/, '')).find((s) => s.name === name).check;

test("salience B1: signal-tuning is the supervisor's own class: in constitution.md's constitutional list and words, decided without a warning, and named in CLASS_WORDS", () => {
  const block = JSON.parse(fs.readFileSync(path.join(KIT, 'governance/constitution.md'), 'utf8').match(/```json devteam\s*\n([\s\S]*?)\n```/)[1]);
  assert.ok(block.constitutional.includes('signal-tuning'), 'signal-tuning is constitutional');
  assert.ok(!Object.hasOwn(block.classes, 'signal-tuning') && !block.owner_only.includes('signal-tuning'), 'and nothing else');
  assert.match(fs.readFileSync(path.join(KIT, 'governance/constitution.md'), 'utf8'), /`signal-tuning` \(a change to the supervisor's own salience settings, `production_sensors` and `salience`, inside the kit's ranges\) is constitutional/);
  assert.match(fs.readFileSync(path.join(KIT, 'scripts/devteam.mjs'), 'utf8'), /\n {2}'signal-tuning': '[^'\n]+',\n/, 'a CLASS_WORDS row');
  const F = fleetFixture('sb-class');
  try {
    const r = F.run(F.old, ['decide', '--class', 'signal-tuning', '--', 'lower the act bar'], SUP);
    assert.equal(r.status, 0, r.err);
    assert.doesNotMatch(`${r.out}\n${r.err}`, /not in constitution\.md/, 'authorise accepts it without a warning');
  } finally { F.done(); }
});
