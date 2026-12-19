// ticket drop (kit-1846), its refusals: while anything still needs the ticket (an open dependent, its
// worker, its open PR, on forge git and on GitHub), for a ticket already closed, for a fix ticket, for
// bad input, and for anyone but the supervisor. Scope the owner approved: ticket-drop.scope.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, json, line, write } from './lib/kit.mjs';
import { lander } from './lib/done-elsewhere.mjs';
import { recordsFixture } from './lib/multirepo-home-fixture.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const first = (s) => /[a-z]-\d{8}-\d{9}-[a-z0-9-]+/.exec(s)?.[0];

function fleet(name) {
  const F = fleetFixture(name);
  const { old } = F;
  F.sup = (args, env = SUP) => F.ok(old, args, env);
  F.try = (args, env = SUP) => F.run(old, args, env);
  F.owner = (args) => F.ok(old, args, {});
  F.ticket = (id, extra = {}) => F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: `Ticket ${id}`, feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`ch/${id}/**`], done_when: ['its check passes in CI'], notes: 'upkeep', ...extra })]);
  F.refused = (args, env = SUP) => { const r = F.try(args, env); assert.notEqual(r.status, 0, `${args.join(' ')} should be refused: ${r.out}`); return `${r.err}\n${r.out}`; };
  F.active = (id) => !json(F.sup(['ticket', 'show', id])).superseded_by && JSON.stringify(json(F.sup(['ready', '--json']))).includes(id);
  // a line as the kit writes it, now, by `by`
  let n = 0;
  F.hand = (o, by) => {
    const d = new Date(Date.now() + n++);
    const st = `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
    const dir = path.join(old, 'docs/devteam/run/log');
    fs.mkdirSync(dir, { recursive: true });
    const id = o.id ?? `${{ act: 'a', phase: 'h', knowledge: 'k' }[o.type]}-${st}-${by}`;
    fs.appendFileSync(path.join(dir, ['supervisor', 'owner'].includes(by) ? `${by}-${d.toISOString().slice(0, 7)}.jsonl` : `${by}.jsonl`), line({ op: 'new', ...(by === 'owner' ? { channel: 'cli' } : {}), ...o, id, at: d.toISOString(), by }));
    return id;
  };
  return F;
}

test('ticket drop: refused while anything still needs it, for a closed or fix ticket, for bad input, and for anyone but the supervisor', () => {
  const F = fleet('drop-refusals');
  const { old } = F;
  try {
    F.ticket('ch-01-x');
    const ref = first(F.sup(['observe', '--subject', 'ch-01-x', '--kind', 'note', '--detail', 'nobody needs it now']));
    const drop = (id, env = SUP, refs = [ref], reason = 'nobody needs it') => F.refused(['ticket', 'drop', id, '--reason', reason, '--refs', ...refs], env);
    // C2a: anyone but the supervisor
    assert.match(drop('ch-01-x', { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: 'fx' }), /ticket drop: the supervisor does this/);
    assert.match(drop('ch-01-x', { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'ch-01-x' }), /ticket drop: the supervisor does this/);
    // an owner thread's session and the responder are each told the supervisor does it (the owner's
    // own shell, with no role, in the main checkout, writes as the supervisor: supervisorOnly passes it)
    assert.match(drop('ch-01-x', { DEVTEAM_ROLE: 'session', DEVTEAM_THREAD: 't-20261218-000000000-owner' }), /ticket drop: the supervisor does this; a thread's session tells it/);
    assert.match(drop('ch-01-x', { DEVTEAM_ROLE: 'responder' }), /ticket drop: the supervisor does this; hand it over/);
    // C2b: bad input: no reason, no refs, a reason over 500 characters, over 10 refs, a ref the log
    // doesn't have, the ticket itself, a ticket (that is a supersede)
    assert.match(F.refused(['ticket', 'drop', 'ch-01-x', '--refs', ref]), /usage: ticket drop <id> --reason/);
    assert.match(F.refused(['ticket', 'drop', 'ch-01-x', '--reason', 'r']), /usage: ticket drop <id> --reason/);
    assert.match(drop('ch-01-x', SUP, [ref], 'x'.repeat(501)), /--reason is at most 500 characters/);
    // a reason is printed back: an escape, a line break, a bidi mark are refused
    for (const bad of ['\u001b[31mred\u001b[0m', 'one\nsecond line', 'tab\there', 'a \u202e b']) assert.match(drop('ch-01-x', SUP, [ref], bad), /--reason is one line of plain text/);
    assert.match(drop('ch-01-x', SUP, Array.from({ length: 11 }, (_, i) => `o-20990101-00000000${i % 10}-supervisor${i}`)), /--refs names at most 10 records/);
    assert.match(drop('ch-01-x', SUP, ['q-20990101-000000000-supervisor']), /--refs q-20990101-000000000-supervisor: no such record/);
    assert.match(drop('ch-01-x', SUP, ['ch-01-x']), /--refs ch-01-x: no such record in the log \(a ticket is not settled by itself\)/);
    F.ticket('ch-10-other');
    assert.match(drop('ch-01-x', SUP, ['ch-10-other']), /--refs ch-10-other is a ticket: a ticket replaced by another is superseded/);
    // C2c: an open ticket depends on it, named
    F.ticket('ch-02-root');
    F.ticket('ch-03-dep', { depends_on: ['ch-02-root'] });
    assert.match(drop('ch-02-root'), /ch-02-root has open dependents: ch-03-dep/);
    // C2d: its worker runs
    F.ticket('ch-04-live');
    F.hand({ type: 'act', class: 'worker-slots', what: 'made worker ch-04-live in .worktrees/ch-04-live', refs: ['ch-04-live'], reversible: true }, 'supervisor');
    F.hand({ type: 'phase', to: 'build' }, 'ch-04-live');
    assert.match(drop('ch-04-live'), /ch-04-live has a worker in flight: end it first/);
    // C2e: its PR is open (forge git: the PR text waits in run/pr/)
    F.ticket('ch-05-pr');
    write(path.join(old, 'docs/devteam/run/pr/ticket/ch-05-pr.md'), '# ch-05-pr: x\n\n## One-way doors\n\nNone.\n');
    assert.match(drop('ch-05-pr'), /ch-05-pr's PR is open \(run\/pr\/ticket\/ch-05-pr\.md\): close it first/);
    // C2f: merged, done elsewhere, superseded, already dropped
    F.ticket('ch-06-merged');
    const land = lander(F);
    land('ch-06-merged: build it', 'ch/ch-06-merged/a.txt');
    assert.match(drop('ch-06-merged'), /ch-06-merged is merged: nothing to drop/);
    F.ticket('ch-07-elsewhere');
    const c = land('its work, another way', 'ch/ch-07-elsewhere/a.txt');
    F.sup(['ticket', 'done-elsewhere', 'ch-07-elsewhere', '--commit', c, '--reason', 'landed another way']);
    assert.match(drop('ch-07-elsewhere'), /ch-07-elsewhere is done elsewhere \(\w{12}\): nothing to drop/);
    F.ticket('ch-08-old');
    F.ticket('ch-08-new');
    F.sup(['ticket', 'set', 'ch-08-old', '--json', '{"superseded_by": "ch-08-new"}']);
    assert.match(drop('ch-08-old'), /ch-08-old is superseded by ch-08-new: nothing to drop/);
    F.ticket('ch-09-twice');
    F.sup(['ticket', 'drop', 'ch-09-twice', '--reason', 'nobody needs it', '--refs', ref]);
    assert.match(drop('ch-09-twice'), /ch-09-twice is already dropped \(nobody needs it\)/);
    // C2g: a fix ticket ends with its incident
    F.hand({ type: 'ticket', id: 'ch-11-fix', title: 'fix', feature: 'chores', component: 'ch', kind: 'fix', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['ch/ch-11-fix/**'], done_when: ['its check passes in CI'], notes: 'upkeep' }, 'supervisor');
    assert.match(drop('ch-11-fix'), /ch-11-fix is a fix ticket: it ends with its incident/);
    // C2l: both lines must fit before either is written: a reason of 500 three-byte characters and ten
    // refs with long ids (a worker's records, named by its long ticket id) fit the set line, not the act
    const long = `ch-12-${'l'.repeat(94)}`;
    F.ticket(long);
    const refsLong = Array.from({ length: 10 }, () => F.hand({ type: 'phase', to: 'spec' }, long));
    F.ticket('ch-13-big');
    const wide = '\u6f22'.repeat(500);
    assert.match(drop('ch-13-big', SUP, refsLong, wide), /the drop's log lines would be over 4096 bytes: shorten --reason or name fewer --refs/);
    assert.equal(json(F.sup(['ticket', 'show', 'ch-13-big'])).dropped ?? null, null, 'nothing written');
    assert.doesNotMatch(F.sup(['history', 'ch-13-big']), /dropped ticket ch-13-big/);
    // every refused ticket that was open stays open
    for (const id of ['ch-01-x', 'ch-02-root', 'ch-05-pr', 'ch-13-big']) assert.ok(F.active(id), `${id} is still open`);
    // and with fewer refs the same reason fits
    const fits = F.try(['ticket', 'drop', 'ch-13-big', '--reason', wide, '--refs', ...refsLong.slice(0, 2)]);
    assert.equal(fits.status, 0, fits.err);
  } finally { F.done(); }
});

// A gh first on PATH: `pr list --state open --head <branch>` answers from gh.json { mode }: open (one PR #7
// from that branch), none ([]), or fail (exit 1, as offline or logged out); anything else fails
function stubGh(F) {
  const bin = path.join(F.base, 'bin');
  const file = path.join(F.base, 'gh.json');
  write(path.join(bin, 'gh'), `#!${process.execPath}
const fs = require('fs');
const a = process.argv.slice(2);
const { mode } = JSON.parse(fs.readFileSync(${JSON.stringify(file)}, 'utf8'));
if (a[0] === 'pr' && a[1] === 'list' && a.includes('--head') && mode !== 'fail') { process.stdout.write(JSON.stringify(mode === 'open' ? [{ number: 7, headRefName: a[a.indexOf('--head') + 1] }] : [])); process.exit(0); }
process.exit(1);
`);
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  return { env: { PATH: `${bin}${path.delimiter}${process.env.PATH}` }, mode: (mode) => fs.writeFileSync(file, JSON.stringify({ mode })) };
}

test('ticket drop: on GitHub, an open PR from ticket/<id> refuses it, and so does gh giving no answer', () => {
  const F = fleet('drop-github');
  const { old, g } = F;
  try {
    const sf = path.join(old, 'docs/devteam/project/settings.md');
    fs.writeFileSync(sf, fs.readFileSync(sf, 'utf8').replace('"forge": "git"', '"forge": "github"'));
    g(['add', '-A'], old);
    g(['commit', '-qm', 'github'], old);
    g(['push', '-q', 'origin', 'main'], old);
    const stub = stubGh(F);
    const env = { ...SUP, ...stub.env };
    const gh = stub.mode;
    F.ticket('ch-01-gh');
    const ref = first(F.sup(['observe', '--subject', 'ch-01-gh', '--kind', 'note', '--detail', 'nobody needs it now']));
    const drop = () => F.try(['ticket', 'drop', 'ch-01-gh', '--reason', 'nobody needs it', '--refs', ref], env);
    // C2h: an open PR from its branch
    gh('open');
    assert.match(drop().err, /ch-01-gh's PR is open in \S+ \(#7\): close it first/);
    // C2i: gh gives no answer: refused, not taken as no PR
    gh('fail');
    assert.match(drop().err, /can't tell whether ch-01-gh's PR is open in \S+ \(gh gave no answer\)/);
    // and with no PR open it drops
    gh('none');
    const r = drop();
    assert.equal(r.status, 0, r.err);
    assert.match(r.out, /^dropped ch-01-gh: nobody needs it/);
  } finally { F.done(); }
});

test('ticket drop: each repo is asked by its own forge: a linked repo on GitHub by gh, home on git by run/pr', () => {
  const F = recordsFixture('drop-link-forge', { forge: 'github' });
  const { old, okIn, runIn, ticket } = F;
  try {
    const gh = stubGh(F);
    ticket('console-30-drop');
    const ref = first(okIn(old, ['observe', '--subject', 'console-30-drop', '--kind', 'note', '--detail', 'nobody needs it now'], SUP));
    const drop = () => runIn(old, ['ticket', 'drop', 'console-30-drop', '--reason', 'nobody needs it', '--refs', ref], SUP, gh.env);
    // C2j: home is on git, its console link on GitHub: console's open PR is asked of gh
    gh.mode('open');
    assert.match(drop().err, /console-30-drop's PR is open in console \(#7\): close it first/);
    // C2k: and its records PR in home (forge git) is its text in run/pr/
    gh.mode('none');
    write(path.join(old, 'docs/devteam/run/pr/ticket/console-30-drop.md'), '# console-30-drop: x\n\n## One-way doors\n\nNone.\n');
    assert.match(drop().err, /console-30-drop's PR is open \(run\/pr\/ticket\/console-30-drop\.md\): close it first/);
    fs.rmSync(path.join(old, 'docs/devteam/run/pr/ticket/console-30-drop.md'));
    const r = drop();
    assert.equal(r.status, 0, r.err);
    assert.match(r.out, /^dropped console-30-drop: nobody needs it/);
  } finally { F.done(); }
});
