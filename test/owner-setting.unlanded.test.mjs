import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { monoFixture, json } from './lib/kit.mjs';
import { DASH, SUP, choreWt, clearChore, prFile } from './lib/kit-1205-owner-setting.mjs';

test('owner-setting-unlanded and the Settings label follow main, a landed override and Upkeep (part 2 of 2: states 1, and 8 to 10)', () => {
  const F = monoFixture('owner-setting-label');
  const { old, ok, run, g } = F;
  const ENV = { ...SUP, DEVTEAM_CGROUP: path.join(F.base, 'none'), DEVTEAM_MEMINFO: path.join(F.base, 'none') };
  const view = () => json(ok(old, ['dashboard-data'], ENV)).asked_settings.max_active_tickets;
  const unlanded = () => json(ok(old, ['metrics', '--json'], ENV)).findings.filter((f) => f.kind === 'owner-setting-unlanded');
  const ask = (v) => ok(old, ['owner-setting', 'max_active_tickets', v], DASH);
  // a settings chore from main: fn edits it, then it lands through merge --chore
  const chore = (fn) => { if (fs.existsSync(choreWt(F))) clearChore(F); ok(old, ['chore', 'start', 'settings'], SUP); fn(); };
  const land = (title) => {
    ok(old, ['chore', 'pr', 'settings', '--title', title], SUP);
    prFile(F, title);
    const m = run(old, ['merge', '--chore', 'settings'], SUP);
    assert.equal(m.status, 0, `${m.out}\n${m.err}`);
    g(['fetch', '-q', 'origin'], old);
  };
  const SAVED = "Saved; applies once the supervisor lands it";
  try {
    F.lines(F.STD);
    // 1. no act, key not on main
    let v = view();
    assert.deepEqual(v, { value: null, shown: 'No limit', label: "The kit's default", asked: null, act: null });
    assert.equal(unlanded().length, 0);
    // 8. Upkeep parked (only a fleet move holds it), and a new ask: the fix leads with it
    ok(old, ['fleet', 'park', '--move', '--owner', '--reason', 'a test']);
    const a2 = ask('2');
    let [f] = unlanded();
    assert.match(f.suggestion, /^Upkeep is parked: /);
    assert.match(f.detail, new RegExp(`\\(${a2}\\); main has no limit$`));
    ok(old, ['fleet', 'unpark', '--owner']);
    // 9. a no-op override: main at 3, the owner asks for 5, an unrelated settings merge lands, then
    // the supervisor keeps 3 (the file unchanged)
    chore(() => ok(old, ['settings', 'set', 'max_active_tickets', '3'], SUP));
    land('settings: max_active_tickets 3');
    const a5 = ask('5');
    chore(() => F.edit((j) => { j.tick_minutes = 9; }, choreWt(F)));
    land('settings: tick_minutes 9');
    assert.equal(view().label, SAVED, 'a settings merge newer than the ask, but none newer than any edit');
    chore(() => { ok(old, ['settings', 'set', 'max_active_tickets', '3'], SUP); F.edit((j) => { j.stale_after_minutes = 50; }, choreWt(F)); });
    assert.equal(view().label, SAVED, 'before its merge the edit clears nothing, though main already holds its value');
    assert.equal(unlanded().length, 1);
    // another chore's merge is no settings merge: it lands nothing of the edit
    const tidy = ok(old, ['chore', 'start', 'tidy'], SUP).trim();
    fs.writeFileSync(path.join(tidy, 'docs/devteam/project/tidy.md'), 'tidied\n');
    ok(old, ['chore', 'pr', 'tidy', '--title', 'tidy'], SUP);
    fs.writeFileSync(path.join(old, 'docs/devteam/run/pr/chore-tidy.md'), '# chore-tidy: tidy\n\n## One-way doors\n\nNone.\n');
    const mt = run(old, ['merge', '--chore', 'tidy'], SUP);
    assert.equal(mt.status, 0, `${mt.out}\n${mt.err}`);
    g(['fetch', '-q', 'origin'], old);
    assert.equal(view().label, SAVED, 'a merge of chore-tidy is not the settings chore landing');
    land('settings: keep 3, stale_after_minutes 50');
    v = view();
    assert.deepEqual([v.label, v.asked, v.act], ['Set by the supervisor (you asked for 5)', 5, a5]);
    assert.equal(unlanded().length, 0);
    // 9b. main moves on without an edit (a commit from another clone): the override it landed is no
    // longer what main holds, so it no longer answers the ask
    const other = path.join(F.base, 'other');
    g(['clone', '-q', F.org, other], F.base);
    for (const [k, x] of [['user.email', 'o@o'], ['user.name', 'o']]) g(['config', k, x], other);
    F.edit((j) => { j.max_active_tickets = 4; }, other);
    g(['commit', '-qam', 'four, by hand'], other); g(['push', '-q', 'origin', 'main'], other);
    g(['fetch', '-q', 'origin'], old);
    assert.deepEqual([view().label, view().value], [SAVED, 4]);
    // and back to 3 by hand, so state 10 runs with main at 3, as the plan has it (task-5 T5-4)
    F.edit((j) => { j.max_active_tickets = 3; }, other);
    g(['commit', '-qam', 'three, by hand'], other); g(['push', '-q', 'origin', 'main'], other);
    g(['fetch', '-q', 'origin'], old);
    assert.deepEqual([view().label, view().value], ['Set by the supervisor (you asked for 5)', 3], 'the landed keep-3 answers the ask again');
    // 10. an override that never merged clears nothing for a newer ask
    ask('6');
    chore(() => ok(old, ['settings', 'set', 'max_active_tickets', '5'], SUP));
    assert.equal(view().label, SAVED);
    assert.equal(unlanded().length, 1);
    assert.equal(run(old, ['log-check']).status, 0);
  } finally { F.done(); }
});
