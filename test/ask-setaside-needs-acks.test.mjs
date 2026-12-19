// ask refuses a "Set aside" choice on a question asked without --acks: the owner's pick of it acks
// nothing (only an --acks question names its finding, and only the owner's own Yes to one sets the
// finding aside), so the finding stayed up as if never answered (stacksbot's flaky-gate secrets, 12-01).
// isSetAsideLabel alone under node:vm, then the real CLI on a fixture project.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { fleetFixture, json } from './lib/kit.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = fs.readFileSync(path.join(here, '..', 'docs', 'devteam', 'scripts', 'devteam.mjs'), 'utf8');
const SUP = { DEVTEAM_ROLE: 'supervisor' };
const fixtures = [];
after(() => { for (const F of fixtures) F.done(); });

const constText = (name, end) => { const i = SRC.indexOf(`\nconst ${name} = `); assert.ok(i >= 0, `devteam.mjs defines ${name}`); return SRC.slice(i, SRC.indexOf(end, i) + end.length); };
const isSetAsideLabel = vm.runInContext(`${constText('isSetAsideLabel', ';\n')}\n;isSetAsideLabel`, vm.createContext({}));

const REFUSED = ['Set aside', 'set aside', 'SET ASIDE', '  Set aside  ', 'Set aside.', 'Set aside!', 'Set it aside', 'set it aside', 'set-aside', 'Set-Aside', 'set  aside', 'set-it-aside'];
const LEFT_ALONE = ['Look into it', 'Yes', 'No', 'Set aside the old design', 'Set aside for now', 'Aside', 'Set', 'Reset aside', 'Set asides', 'Upset aside', 'Set aside?', 'Leave it set aside until Friday', ''];

test('isSetAsideLabel: the whole label offers to set aside, in any case or spacing', () => {
  for (const s of REFUSED) assert.equal(isSetAsideLabel(s), true, JSON.stringify(s));
  for (const s of LEFT_ALONE) assert.equal(isSetAsideLabel(s), false, JSON.stringify(s));
  assert.equal(isSetAsideLabel(undefined), false);
  assert.equal(isSetAsideLabel(null), false);
});

test('ask: a "Set aside" choice needs --acks; other choices, and --acks itself, are unaffected', async (t) => {
  const F = fleetFixture('ask-setaside-needs-acks');
  fixtures.push(F);
  const { old, ok, g, run } = F;
  // a project's production key copied into every worktree: a live finding to ask about with --acks
  const sf = path.join(old, 'docs/devteam/project/settings.md');
  fs.writeFileSync(sf, fs.readFileSync(sf, 'utf8').replace('"worktree_files": ["config/dev.key"]', '"worktree_files": ["config/dev.key", "config/master.key"]'));
  fs.writeFileSync(path.join(old, 'config/credentials.yml.enc'), 'not real\n');
  g(['add', '-A'], old); g(['commit', '-qm', 'settings'], old); g(['push', '-q', 'origin', 'main'], old);
  const K = 'production-key-in-worktrees';
  const S = 'config/master.key';
  const RATE = ['--stake', '1', '--urgency', '1'];
  const fails = (args) => { const r = run(old, args, SUP); assert.notEqual(r.status, 0, `${args.join(' ')} should fail: ${r.out}`); return `${r.err}\n${r.out}`; };
  const asked = () => json(ok(old, ['questions', '--json'])).length;
  let n = 0;
  const q = () => `Leave the secrets check as it is, round ${++n}?`;

  await t.test('refused without --acks: --options and --choices, each near-variant, naming ask --acks and why', () => {
    const before = asked();
    for (const s of ['Set aside', 'set it aside', 'set-aside', ' SET ASIDE. ']) {
      const err = fails(['ask', '--kind', 'owner-decision', '--question', q(), '--options', s, 'Look into it', '--recommendation', 'Look into it', ...RATE]);
      assert.match(err, /acks no finding/, s);
      assert.match(err, /ask --acks "<kind> <subject>"/, s);
    }
    const err = fails(['ask', '--kind', 'owner-decision', '--question', q(), '--choices', JSON.stringify([{ label: 'Look into it' }, { label: 'Set aside' }]), '--recommendation', 'Look into it', ...RATE]);
    assert.match(err, /a choice "Set aside" sets nothing aside/);
    // the second choice, not only the first; and a question asked without --kind
    assert.match(fails(['ask', '--question', q(), '--options', 'Keep it', 'Set aside', ...RATE]), /acks no finding/);
    assert.equal(asked(), before, 'nothing was asked');
  });

  await t.test('other choices are unaffected, a longer label naming what it sets aside included', () => {
    const before = asked();
    ok(old, ['ask', '--kind', 'owner-decision', '--question', q(), '--options', 'Look into it', 'Leave it', '--recommendation', 'Leave it', ...RATE], SUP);
    ok(old, ['ask', '--kind', 'owner-decision', '--question', q(), '--choices', JSON.stringify([{ label: 'Set aside the old design' }, { label: 'Keep the old design' }]), '--recommendation', 'Keep the old design', ...RATE], SUP);
    ok(old, ['ask', '--kind', 'owner-decision', '--question', q(), ...RATE], SUP);
    assert.equal(asked(), before + 3);
  });

  await t.test('accepted with --acks: the kit writes Yes, the lengths and No and records the finding it names', () => {
    const id = ok(old, ['ask', '--acks', `${K} ${S}`, '--question', 'Set the production key reminder aside?', '--recommendation', 'Yes', ...RATE], SUP).split('\n').pop().trim();
    const v = json(ok(old, ['questions', '--id', id, '--json']))[0];
    assert.deepEqual(v.labels, ['Yes', 'Yes for 2 weeks', 'Yes for 90 days', 'Yes until it changes', 'No']);
    assert.equal(v.acks.kind, K);
    assert.equal(v.acks.subject, S);
  });
});
