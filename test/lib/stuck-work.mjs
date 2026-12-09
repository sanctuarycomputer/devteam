// What the stuck-work question's tests share: a fixture project driven through the real CLI, with time
// moved by hand-dated log lines and runs whose Date.now is shifted forward (never by sleeping), and the
// digest's own functions over a log in memory.
import { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fleetFixture, json, line } from './kit.mjs';
import { cliRead } from './cli-source.mjs';

export { json, line };

export const SUP = { DEVTEAM_ROLE: 'supervisor' };
export const H = 3600000;
const first = (s) => s.split('\n')[0].trim();
const projects = [];
after(() => { for (const p of projects) p.F.done(); });

export function project(name, settings = null) {
  const F = fleetFixture(`swr-${name}`);
  const { old, ok } = F;
  if (settings) {
    const sf = path.join(old, 'docs/devteam/project/settings.md');
    fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"forge": "git"', `"forge": "git", ${Object.entries(settings).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(', ')}`));
    F.g(['add', '-A'], old); F.g(['commit', '-qm', 'settings'], old); F.g(['push', '-q', 'origin', 'main'], old);
  }
  const sup = (args) => ok(old, args, SUP);
  const DT = path.join(old, 'docs/devteam/scripts/devteam.mjs');
  let O = null;
  const origin = () => (O ??= first(sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from'])));
  const P = {
    F, sup,
    raw: (args, { hours = 0, role = SUP } = {}) => {
      const e = { ...F.env(role), ...(hours ? { NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(`const now = Date.now; Date.now = () => now() + ${hours * H};`)}` } : {}) };
      const r = spawnSync(process.execPath, [DT, ...args], { cwd: old, env: e, encoding: 'utf8' });
      return { status: r.status, out: r.stdout, err: r.stderr };
    },
    ready: (title) => {
      const G = first(sup(['goal', 'add', '--title', title, '--outcome', `${title} holds`, '--measure', 'the owner says it holds', '--target', '1', '--unit', 'attested', '--direction', 'up', '--source', 'owner', '--question', `Does ${title} hold?`, '--non-goals', 'none', '--preconditions', 'first part', 'second part', '--priority', '1', '--from', origin()]));
      sup(['goal', 'set', G, '--milestones', JSON.stringify([{ title: 'all of it', target: 1, preconditions: [1, 2], tickets: 2 }])]);
      ok(old, ['goal', 'decide', G, 'approve', '--force']);
      return G;
    },
    feature: (slug, G) => sup(['feature', 'add', slug, '--json', JSON.stringify({ title: `Feature ${slug}`, goals: [G], preconditions: [`${G}#1`, `${G}#2`], stories: [{ id: `${slug.toUpperCase()}-S1`, text: 'it works', release: 'v1.0.0' }] })]),
    ticket: (id, feature, title, deps = []) => sup(['ticket', 'add', id, '--json', JSON.stringify({ title, feature, component: 'ch', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: deps, touches: [`${id}/**`], done_when: ['its check passes in CI'] })]),
    // held, reviewed today: past the date (the day after it, UTC) their move is the supervisor's own
    holdToday: (id) => sup(['ticket', 'hold', id, '--reason', 'waits for the carrier contract', '--for', 'external:the carrier contract', '--until', new Date().toISOString().slice(0, 10)]),
    move: (id, hours = 0) => { const m = json(P.raw(['moves', '--json'], { hours }).out).moves.find((x) => x.subject === `ticket:${id}`); assert.ok(m, id); return m; },
    // the finding subject of a ticket's move, as metrics prints it (move-stalled <subject>)
    moveKey: (id, hours = 0) => { const m = P.move(id, hours); return `${m.subject} ${m.move}:${m.ref?.id ?? ''}`; },
    // a stuck move's ack names its next step and a date: a day on
    ack: (id, hours, why) => P.raw(['ack', 'move-stalled', P.moveKey(id, hours), '--reason', why, '--next', 'ask the carrier', '--by', new Date(Date.now() + (hours + 24) * H).toISOString()], { hours }),
    // out of the digest, its since unchanged: a question blocks it (the owner's move) until back(hours); once a project
    aside: (id, hours) => {
      const r = P.raw(['ask', '--question', 'Which printer?', '--recommendation', 'Yes', '--choices', JSON.stringify([{ label: 'Yes' }, { label: 'No' }]), '--blocks', id, '--stake', '1', '--urgency', '1'], { hours });
      assert.equal(r.status, 0, r.err);
      const q = json(ok(old, ['questions', '--json'])).find((x) => x.question.startsWith('Which printer?'));
      return (h) => { const w = P.raw(['withdraw', q.id, '--reason', 'found out'], { hours: h }); assert.equal(w.status, 0, w.err); };
    },
    holdOn: (id, hours, days) => { const r = P.raw(['ticket', 'hold', id, '--reason', 'waits for the carrier contract', '--for', 'external:the carrier contract', '--until', new Date(Date.now() + (hours + 24 * days) * H).toISOString().slice(0, 10)], { hours }); assert.equal(r.status, 0, r.err); },
    // the subjects a digest records, read from its lines in the log
    members: (qid) => { const dir = path.join(old, 'docs/devteam/run/log'); return fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(dir, f), 'utf8').split('\n').filter((l) => l.includes(qid) && l.includes('"stuck_items"')).map((l) => JSON.parse(l).stuck_items)); },
    metrics: (hours = 0) => { const r = P.raw(['metrics', '--json'], { hours }); assert.equal(r.status, 0, r.err); return json(r.out); },
    digests: () => json(ok(old, ['questions', '--all', '--json'])).filter((q) => q.class === 'stuck-work'),
    open: () => P.digests().filter((q) => q.status === 'open'),
    show: () => JSON.stringify(P.digests().map((q) => [q.id, q.status, q.question, q.context.split('\n\n')[0]])),
    // a line in the supervisor's log as the kit would have written it, at a time of the test's choosing
    hand: (o, atMs) => {
      const d = new Date(atMs);
      const dir = path.join(old, 'docs/devteam/run/log');
      const id = `o-${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
      fs.appendFileSync(path.join(dir, `supervisor-${d.toISOString().slice(0, 7)}.jsonl`), line({ op: 'new', type: 'observation', ...o, id, at: d.toISOString(), by: 'supervisor' }));
      return id;
    },
  };
  projects.push(P);
  return P;
}
// hours from now to its hold date's end (the day after today, UTC), and more past it
export const pastToday = (more) => Math.ceil((Date.parse(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`) + 24 * H - Date.now()) / H) + more;

// devteam.mjs, read once
export const SRC = cliRead(fs.readFileSync, fs, path.join(path.dirname(fileURLToPath(import.meta.url)), '../..', 'docs/devteam/scripts/devteam.mjs'), 'utf8');
// The digest alone: its own text from devteam.mjs (STUCK_CLASS through keepStuckDigest) over a log in
// memory and a clock the test moves. run(moves) is one metrics run; S.qs holds what was asked.
export function digestAlone() {
  const i = SRC.indexOf("\nconst STUCK_CLASS = 'stuck-work';");
  const j = SRC.indexOf('\n}\n', SRC.indexOf('\nfunction keepStuckDigest(', i));
  assert.ok(i >= 0 && j > i, 'devteam.mjs defines STUCK_CLASS … keepStuckDigest');
  const S = { now: Date.parse('2026-12-01T00:00:00Z'), acks: [], qs: [], lines: 0, settings: { finding_ack_hours: 24, next_move_stall_hours: 24, standing_high_hours: 4 }, records: {} };
  let n = 0;
  const size = (f) => Buffer.byteLength(JSON.stringify(f)) + 160;
  const ctx = vm.createContext({
    Date: Object.assign(function () {}, { parse: Date.parse, now: () => S.now }), Map, Set, Buffer, console, process: { env: {} },
    DAY: 24 * H, logCache: null,
    runPath: (x) => x, tryLock: (f, fn) => fn(),
    moveSetting: (k) => S.settings[k], previewProject: () => 'shop', tickets: () => new Map(), writerClass: (by) => by,
    waitCause: (ref) => { const [form, ...id] = ref.split(':'); return { form, id: id.join(':'), holder_subject: ref }; },
    ownerRuling: (o) => (o.source === 'question' && o.created_by === 'owner' && S.now < Date.parse(o.until) ? o : null), rulingHolds: (r) => !!r, moveFindings: () => [],
    logObjects: () => S.acks, logGet: (id) => S.qs.find((q) => q.id === id) ?? S.records[id],
    questions: () => S.qs.map((q) => ({ ...q, asked_at: new Date(q.at).toISOString() })),
    lineFits: (f) => size(f) <= 4096,
    appendLog: (raw) => {
      const f = ctx.redactClaimLinks(raw);
      S.lines++;
      assert.ok(size(f) <= 4096, 'a line the log would refuse');
      if (f.op !== 'set') { const q = { ...f, id: `q-${++n}`, at: S.now, status: 'open', updates: [] }; S.qs.push(q); return q; }
      const q = S.qs.find((x) => x.id === f.id);
      const { type, op, id, ...set } = f;
      q.updates.push(set);
      return Object.assign(q, set);
    },
  });
  const { keep, line } = vm.runInContext(`${/\nfunction redactClaimLinks\([\s\S]*?\n}\n/.exec(SRC)[0]}${SRC.slice(i, j + 2)}\n;({ keep: keepStuckDigest, line: stuckLine })`, ctx);
  return { S, line, run: (moves) => keep(moves), open: () => S.qs.filter((q) => q.status === 'open') };
}
export const stuckMove = (id, since, o = {}) => ({ subject: `ticket:${id}`, move: 'start-worker', ref: null, title: 'Print the label', words: 'Start a worker', holder: 'supervisor', since: new Date(since).toISOString(), flag: 'stalled', quiet: null, via: null, ...o });
