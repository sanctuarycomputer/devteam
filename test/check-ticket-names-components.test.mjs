// check-ticket's refusal for a file in another component's line names the fix that fits the ticket's
// kind, and says whose line the ticket has in the same words as the list it prints (kit-1833). Each
// check drives the real CLI in a fixture project whose lines are api, web and ops.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { monoFixture, write } from './lib/kit.mjs';

const TOUCHES = ['api/r.rb', 'web/r.js', 'ops/r.sh'];

test('check-ticket: the refusal for a file off the line names the fix that fits the ticket', async (t) => {
  const F = monoFixture('names-components');
  try {
    F.lines(F.STD);
    const body = path.join(F.base, 'body.md');
    write(body, '## One-way doors\n\nNone.\n');
    const log = path.join(F.old, 'docs/devteam/run/log/supervisor-2026-12.jsonl');
    fs.mkdirSync(path.dirname(log), { recursive: true });
    const w = path.join(F.base, 'work');
    F.g(['worktree', 'add', '-q', '--detach', w, 'origin/main'], F.old);
    // the ticket as a hand wrote it (the writer refuses some of these), its branch, and what check-ticket says
    const refusals = (id, o, files = TOUCHES, set = null) => {
      fs.appendFileSync(log, `${JSON.stringify({ v: 1, id, type: 'ticket', op: 'new', at: new Date(Date.now() - 60000).toISOString(), by: 'supervisor', title: id, feature: 'chores', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: TOUCHES, done_when: ['its test passes in CI'], notes: 'n', ...o })}\n`);
      if (set) fs.appendFileSync(log, `${JSON.stringify(set)}\n`);
      F.g(['checkout', '-q', '-b', `ticket/${id}`, 'origin/main'], w);
      for (const f of files) write(path.join(w, f), 'x\n');
      F.g(['add', '-A'], w);
      F.g(['commit', '-qm', `${id}: work`], w);
      return F.run(F.old, ['check-ticket', id, '--sha', F.g(['rev-parse', 'HEAD'], w), '--title', `${id}: work`, '--body-file', body]).out;
    };
    // the one refusal about the line, from its list of components to the end of its line
    const offLine = (out) => { const m = out.match(/changes files outside the line of .*/g); assert.equal(m?.length, 1, `one refusal about the line in:\n${out}`); return m[0]; };

    for (const kind of ['chore', 'spike', 'fix']) {
      await t.test(`a ${kind} is told to name the component in components`, () => {
        const said = offLine(refusals(`api-01-${kind}`, { kind, component: 'api' }, ['web/r.js']));
        assert.equal(said, "changes files outside the line of api: web/r.js (web's line); drop those changes, name every component in components (web too), or split the ticket");
      });
    }
    await t.test('a chore that names some is told of the one it leaves out', () => {
      const said = offLine(refusals('api-02-some', { kind: 'chore', components: ['api', 'web'] }));
      assert.equal(said, "changes files outside the line of api, web: ops/r.sh (ops's line); drop those changes, name every component in components (ops too), or split the ticket");
    });
    for (const kind of ['contract', 'integration']) {
      await t.test(`${kind === 'contract' ? 'a' : 'an'} ${kind} ticket is told to list the component in touches_components`, () => {
        const said = offLine(refusals(`api-03-${kind}`, { kind, component: 'api', touches_components: ['web'] }));
        assert.equal(said, "changes files outside the line of api, web: ops/r.sh (ops's line); drop those changes, list ops in touches_components, or split the ticket");
      });
    }
    await t.test('a build ticket is told to plan it as a kind that can span lines', () => {
      const said = offLine(refusals('api-04-build', { kind: 'build', component: 'api' }));
      assert.equal(said, "changes files outside the line of api: ops/r.sh (ops's line), web/r.js (web's line); drop those changes, plan them as a contract or integration ticket that lists ops, web in touches_components, or as a chore, spike or fix that names every component in components (ops, web too), or split the ticket");
    });
    await t.test('a chore with both components and touches_components: its line is each one it names', () => {
      const out = refusals('api-05-chore', { kind: 'chore', components: ['api', 'web'], touches_components: ['ops'] });
      assert.match(out, /touches_components is for contract and integration tickets; this chore ticket's line is api's and web's alone$/m);
      assert.match(offLine(out), /^changes files outside the line of api, web: ops\/r\.sh /);
    });
    await t.test('a contract with both: its line is its first and the ones touches_components adds', () => {
      const out = refusals('api-06-contract', { kind: 'contract', components: ['api', 'web'], touches_components: ['ops'] });
      assert.match(out, /components is for chore, spike and fix tickets; this contract ticket's line is api's and ops's alone$/m);
      assert.match(offLine(out), /^changes files outside the line of api, ops: web\/r\.js /);
    });
    await t.test('a build ticket with both: its line is the first one\'s alone, said twice', () => {
      const out = refusals('api-07-build', { kind: 'build', components: ['api', 'web'], touches_components: ['ops'] });
      assert.equal(out.match(/; this build ticket's line is api's alone$/gm)?.length, 2, out);
      assert.match(offLine(out), /^changes files outside the line of api: ops\/r\.sh \(ops's line\), web\/r\.js /);
    });
    await t.test('a chore whose list starts with another component than its id: the ones it lists are not suggested again', () => {
      const out = refusals('api-08-swapped', { kind: 'chore', components: ['web', 'api', 'ops'] });
      assert.equal(offLine(out), "changes files outside the line of web: api/r.rb (api's line), ops/r.sh (ops's line); drop those changes, or split the ticket");
    });
    await t.test('such a chore with touches_components too: its line is its first\'s alone, and only the one its list leaves out is suggested', () => {
      const out = refusals('api-09-swapped', { kind: 'chore', components: ['web', 'api'], touches_components: ['ops'] });
      assert.match(out, /touches_components is for contract and integration tickets; this chore ticket's line is web's alone$/m);
      assert.equal(offLine(out), "changes files outside the line of web: api/r.rb (api's line), ops/r.sh (ops's line); drop those changes, name every component in components (ops too), or split the ticket");
    });
    await t.test('a chore with component and components both: the ones it lists are not suggested again', () => {
      const id = 'api-10-both';
      const set = { v: 1, id, type: 'ticket', op: 'set', at: new Date(Date.now() - 30000).toISOString(), by: 'supervisor', components: ['api', 'web'] };
      const out = refusals(id, { kind: 'chore', component: 'api' }, TOUCHES, set);
      assert.match(out, /has both component and components: a ticket has one of the two/);
      assert.equal(offLine(out), "changes files outside the line of api: ops/r.sh (ops's line), web/r.js (web's line); drop those changes, name every component in components (ops too), or split the ticket");
    });
  } finally { F.done(); }
});
