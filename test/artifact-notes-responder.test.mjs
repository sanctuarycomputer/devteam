// Artifact notes on main to the responder (fix 2 of the responsiveness research): Hand over on main's
// copy of a landed artifact gives its notes to the responder while it is up, not stuck and not
// overdue, and no other worktree or branch draws that artifact; else to the supervisor, exactly as
// before. The responder marks a note only from its chore-artifact draft (never main), the view and
// Show me open that draft, and one it leaves unmarked raises thread-waiting for the supervisor.
// The stand-in responder is test/lib/responder-routing.mjs's; the mark's picture needs Chrome, and
// that case skips without it. Run: env -u TMUX node --test test/artifact-notes-responder.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { chromePath } from './lib/chrome.mjs';
import { write } from './lib/kit.mjs';
import { MIN, NO_TMUX, RESPONDER, fixture } from './lib/responder-routing.mjs';
import { cliRead } from './lib/cli-source.mjs';

const ART = 'docs/devteam/project/artifacts/pricing';
const page = (h) => `<!doctype html><title>t</title><h1 id="trial">${h}</h1>\n`;
const NOTE = 'The Start trial button is the primary one now';

test('artifact notes on main go to the responder while it can take them', { skip: NO_TMUX, timeout: 240000 }, async (t) => {
  const F = fixture('notes-responder');
  const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'knr'));
  t.after(() => { F.done(); fs.rmSync(TMP, { recursive: true, force: true }); });
  // pricing lands on main, as merge would leave it, and on origin, which responder draft reads
  write(path.join(F.old, ART, 'artifact.json'), '{"v":1,"title":"Pricing","summary":"Pricing","by":"supervisor","for":[]}\n');
  write(path.join(F.old, ART, 'index.html'), page('MAIN COPY'));
  F.g(['add', '-A', ART], F.old);
  F.g(['commit', '-qm', 'pricing lands'], F.old);
  F.g(['push', '-q', 'origin', 'HEAD:main'], F.old);
  const SHOT = { HOME: F.home, TMPDIR: TMP, CHROME_PATH: chromePath ?? '', DEVTEAM_CHROME_NO_SANDBOX: '1' };
  let n = 0;
  // a note on pricing placed at `at`, its lines written by hand a little back
  const note = (at = 'main', ago = 30 * MIN) => {
    const back = ago - ++n * 10;
    const id = F.hand('owner', { type: 'thread', title: 'Trial button', subject: { kind: 'artifact', slug: 'pricing', at, path: 'index.html', point: { x: 10 + n, y: 10 } } }, back);
    F.hand('owner', { type: 'turn', thread: id, text: 'Make the trial button primary' }, back - 5);
    return id;
  };
  const handoff = (at = 'main') => { const r = F.run(['artifact', 'handoff', 'pricing', '--at', at, '--json']); assert.equal(r.status, 0, r.err); return JSON.parse(r.out); };
  const line = (to) => new RegExp(`\\[devteam info m-\\S+ from owner\\] 1 note on artifact pricing is yours: \`devteam\\.mjs artifact notes pricing --at main\`\\. ${to === 'responder' ? 'Edit them in `devteam\\.mjs responder draft pricing`, mark each with `devteam\\.mjs artifact addressed <thread> --note "what changed" --draft chore-artifact-pricing`, then hand the landing to the supervisor\\.' : 'Mark each with'}`);
  const it = (name, opts, fn) => (fn ? t.test(name, opts, F.isolated(fn)) : t.test(name, F.isolated(opts)));

  await it('up, idle, nothing drawing it: the responder takes main\'s notes, typed into its pane alone', () => {
    F.up();
    const T = note();
    assert.deepEqual(handoff(), { to: 'responder', typed: true, count: 1, nobody: false });
    assert.ok(F.reaches(F.typed, line('responder')), `typed into the responder's pane:\n${F.typed()}`);
    assert.ok(F.stays(F.P.typed, /notes? on artifact pricing/), "nothing typed into the supervisor's");
    const v = F.show(T);
    assert.deepEqual([v.handed.to, v.with, v.waiting], ['responder', 'responder', 'session']);
    assert.match(F.run(['thread', 'list', '--with', 'responder'], RESPONDER).out, new RegExp(T));
    assert.equal(F.run(['log-check']).status, 0, 'the hand-over passes log-check');
  });

  await it('the responder down: the supervisor takes them, as before', () => {
    F.down();
    const T = note();
    assert.equal(handoff().to, 'supervisor');
    assert.ok(F.reaches(F.P.typed, line('supervisor')), `typed into the supervisor's pane:\n${F.P.typed()}`);
    assert.equal(F.show(T).handed.to, 'supervisor');
  });

  await it('the responder overdue: the supervisor takes them', () => {
    F.up();
    const other = F.hand('owner', { type: 'thread', title: 'Another thread' }, 5 * MIN);
    F.ownerTurn(other, 4 * MIN);
    const T = note();
    assert.equal(handoff().to, 'supervisor');
    assert.ok(F.stays(F.typed, /notes? on artifact pricing/), "nothing typed into the responder's pane");
    assert.equal(F.show(T).handed.to, 'supervisor');
  });

  await it('the responder off in settings: the supervisor takes them', () => {
    F.up();
    const sf = path.join(F.old, 'docs/devteam/project/settings.md');
    const was = cliRead(fs.readFileSync, fs, sf, 'utf8');
    const block = /```json devteam\s*\n([\s\S]*?)\n```/.exec(was);
    fs.writeFileSync(sf, was.replace(block[1], JSON.stringify({ ...JSON.parse(block[1]), responder: false }, null, 2)));
    try { note(); assert.equal(handoff().to, 'supervisor'); } finally { fs.writeFileSync(sf, was); }
  });

  await it('a note it leaves unmarked 10 minutes raises thread-waiting for the supervisor', () => {
    const T = note('main', 20 * MIN);
    F.hand('owner', { id: T, type: 'thread', op: 'set', handed: { to: 'responder', at: new Date(Date.now() - 11 * MIN).toISOString() } }, 11 * MIN);
    const f = F.finding('thread-waiting', T);
    assert.ok(f, 'thread-waiting on the note');
    assert.match(f.detail, /handed this note to the responder 11 min ago and it isn't marked/);
  });

  await it('the responder marks only from its draft; the mark carries it, and Show me opens it', { skip: chromePath ? false : 'needs Chrome' }, () => {
    F.up();
    const T = note();
    assert.equal(handoff().to, 'responder');
    const asResp = (args) => F.run(args, { ...RESPONDER, ...SHOT });
    // a mark on main, or from another worktree, is refused with nothing written
    const r0 = asResp(['artifact', 'addressed', T, '--note', NOTE]);
    assert.equal(r0.status, 1, r0.out);
    assert.match(r0.err, /the responder marks a note from its draft: edit it in responder draft pricing/);
    const d = asResp(['responder', 'draft', 'pricing']);
    assert.equal(d.status, 0, d.err);
    const draft = d.out.trim().split('\n').pop();
    assert.match(draft, /\.worktrees\/chore-artifact-pricing$/);
    // the draft goes however the case ends: one left behind would fail the planner case after it (kit-1101)
    try {
      fs.writeFileSync(path.join(draft, ART, 'index.html'), page('DRAFT COPY'));
      // The picture's Chrome gets the kit's own start bound (8 s, then 8 s without its sandbox). CI has
      // seen it miss both now and then, for a cause not yet known, and pass at the same commit; a mark
      // refused for that writes nothing, so it is tried once more on that refusal alone (kit-1101). A
      // Chrome that never starts fails both, and the case with them.
      const mark = () => asResp(['artifact', 'addressed', T, '--note', NOTE, '--draft', 'chore-artifact-pricing']);
      let r = mark();
      const missed = r.status !== 0 && /Chrome didn't start/.test(r.err);
      if (missed) r = mark();
      assert.equal(r.status, 0, `${missed ? "tried twice; Chrome didn't start the first time. " : ''}${r.err}`);
      const v = F.show(T);
      assert.deepEqual([v.check, v.addressed.by, v.addressed.draft, v.shot.src], ['addressed', 'responder', 'chore-artifact-pricing', 'chore-artifact-pricing']);
      assert.deepEqual(v.source, { at: 'chore-artifact-pricing', slug: 'pricing' }, 'Show me opens the draft');
      // main is as it was: the supervisor lands the draft
      assert.match(F.g(['show', 'origin/main:' + `${ART}/index.html`], F.old), /MAIN COPY/);
      assert.equal(F.run(['log-check']).status, 0, 'the mark passes log-check');
      // and on a note handed to the supervisor, the responder's mark is refused
      F.down(); const S = note(); assert.equal(handoff().to, 'supervisor');
      const r2 = asResp(['artifact', 'addressed', S, '--note', NOTE, '--draft', 'chore-artifact-pricing']);
      assert.equal(r2.status, 1);
      assert.match(r2.err, /was handed to supervisor, not to responder/);
    } finally { spawnSync('git', ['worktree', 'remove', '--force', draft], { cwd: F.old }); }
  });

  await it('a planner drawing that copy takes its notes; one drawing the slug elsewhere keeps main\'s with the supervisor', () => {
    F.up();
    const root = path.join(F.old, '.worktrees', 'plan-pricing');
    F.g(['worktree', 'add', '-q', '-b', 'plan/pricing', root, 'main'], F.old);
    write(path.join(root, ART, 'index.html'), page('PLAN COPY'));
    F.g(['add', '-A'], root);
    F.g(['commit', '-qm', 'plan: pricing'], root);
    try {
      const P = note('plan-pricing');
      assert.equal(handoff('plan-pricing').to, 'plan-pricing', 'the planner whose worktree it is');
      assert.equal(F.show(P).handed.to, 'plan-pricing');
      const M = note();
      assert.equal(handoff().to, 'supervisor', 'main\'s, while the planner draws pricing: responder draft would refuse');
      assert.ok(F.stays(F.typed, /notes? on artifact pricing/), "nothing typed into the responder's pane");
      assert.equal(F.show(M).handed.to, 'supervisor');
    } finally { spawnSync('git', ['worktree', 'remove', '--force', root], { cwd: F.old }); }
  });
});
