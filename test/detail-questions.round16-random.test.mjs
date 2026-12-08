// Detail questions (ask --detail), PR #961 round 16: a seeded random sequence of answers, acts and log merges
// (DETAIL_SEED to change it), checked against the raw log.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { multiFixture } from './lib/kit.mjs';
import { SUP } from './lib/detail-round11.mjs';
import { TM, asked } from './lib/detail-round15.mjs';
import { SEEN, elsewhere, owedIds } from './lib/detail-seen.mjs';

test('detail questions, round 16: in a random sequence, no owner answer is ever settled by an act that does not name it', () => {
  const F = multiFixture('detail-round16-random', { home: true });
  const seed = Number(process.env.DETAIL_SEED) || 961;
  let x = seed;
  const rnd = (n) => { x = (x * 48271) % 2147483647; return x % n; };
  try {
    const { k, qs: [q] } = asked(F, 1);
    const run = (args, role = {}) => F.runIn(F.old, args, role);
    const held = [];
    const trail = [];
    let n = 0;
    const say = [
      () => run(['answer', q, '--choice', ['Save', 'Store'][rnd(2)]]),
      () => run(['answer', q, `words ${n++}`]),
      () => run(['answer', q, `beside ${n++}`, '--choice', ['Save', 'Store'][rnd(2)]]),
      () => run(['answer', q, ['Save', 'Store'][rnd(2)], '--from-chat', '--said', `chat ${n++}`], SUP),
    ];
    const act = (shown, args) => run(['detail', q, ...args, '--seen', SEEN.exec(shown)?.[1] ?? 's-000000000000'], SUP);
    const steps = [
      ...say.map((f) => () => f()), () => say[rnd(4)](),
      () => { held.push(elsewhere(F, () => say[rnd(3)]())); },
      () => held.pop()?.(),
      () => act(run(['detail', q], SUP).out, ['--agrees', '--read', 'they agree; Store was rejected']),
      () => act(run(['detail', q], SUP).out, ['--no-change', 'it is there; Store was rejected', '--evidence', TM]),
      () => act(run(['detail', q], SUP).out, ['--proposes', 'Store']),
      // an answer between looking and acting
      () => { const shown = run(['detail', q], SUP).out; say[rnd(4)](); const r = act(shown, ['--agrees', '--read', 'they agree; Store was rejected']); assert.notEqual(r.status, 0, `seed ${seed}: acted on an answer it was not shown`); },
      () => { const id = `console-6${n++}-r`; if (n > 30) return; F.ticket(id); act(run(['detail', q], SUP).out, ['--follow-up', id]); },
      () => run(['act', '--class', 'carry-answer', '--refs', q, TM, '--', 'by hand'], SUP),
    ];
    run(['answer', q, 'the first words']);
    for (let i = 0; i < 30; i++) {
      const s = rnd(steps.length);
      trail.push(s);
      steps[s]();
      // the oracle: the raw log, read here, never the kit's own reader
      const lines = fs.readdirSync(path.join(F.old, 'docs/devteam/run/log')).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(F.old, 'docs/devteam/run/log', f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
      const answers = lines.filter((l) => l.id === q && l.op === 'set' && (l.answer !== undefined || l.corrected));
      const named = new Set(lines.filter((l) => l.type === 'act' && l.detail?.q === q && l.detail.reading !== 'proposes').flatMap((l) => l.detail.answers));
      const shown = run(['detail', q], SUP).out;
      const waiting = new Set([...shown.matchAll(/you read "([^"]*)" as/g)].map((m) => m[1])).size;
      const bare = answers.every((l) => (l.choice ?? l.corrected?.choice) === 'Save' && (l.answer ?? l.corrected.reason) === 'Save');
      const open = owedIds(shown);
      const unnamed = answers.length - named.size;
      assert.ok(bare || open.filter((id) => !named.has(id)).length + waiting >= unnamed, `seed ${seed}, steps ${trail}: ${unnamed} answers no act names, but only these are open:\n${shown}`);
    }
    F.okIn(F.old, ['validate'], SUP);
  } finally { F.done(); }
});
