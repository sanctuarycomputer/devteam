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
    const { qs } = asked(F, 3);
    const run = (args, role = {}) => F.runIn(F.old, args, role);
    const held = [];
    const trail = [];
    let [n, settled, telling] = [0, 0, 0];
    // only the first question's owner ever picks Store: a pick of another option can't be closed as agreeing
    const pick = (q) => (q === qs[0] ? ['Save', 'Store'][rnd(2)] : 'Save');
    const say = [
      (q) => run(['answer', q, '--choice', pick(q)]),
      (q) => run(['answer', q, `words ${n++}`]),
      (q) => run(['answer', q, `beside ${n++}`, '--choice', pick(q)]),
      (q) => run(['answer', q, pick(q), '--from-chat', '--said', `chat ${n++}`], SUP),
    ];
    const act = (q, shown, args) => run(['detail', q, ...args, '--seen', SEEN.exec(shown)?.[1] ?? 's-000000000000'], SUP);
    const close = (q, args) => { if (act(q, run(['detail', q], SUP).out, args).status === 0) settled++; };
    const agrees = ['--agrees', '--read', 'they agree; Store was rejected'];
    const steps = [
      ...say,
      (q) => { held.push(elsewhere(F, () => say[rnd(3)](q))); },
      () => held.pop()?.(),
      (q) => close(q, agrees),
      (q) => close(q, ['--no-change', 'it is there; Store was rejected']),
      // an answer between looking and acting
      (q) => { const shown = run(['detail', q], SUP).out; say[rnd(4)](q); assert.notEqual(act(q, shown, agrees).status, 0, `seed ${seed}: acted on an answer it was not shown`); },
      (q) => act(q, run(['detail', q], SUP).out, ['--proposes', 'Store']),
      // from here on work gets named, after which little can be closed: only in the last third
      (q) => { const id = `console-6${n++}-r`; F.ticket(id); act(q, run(['detail', q], SUP).out, ['--follow-up', id]); },
      (q) => run(['act', '--class', 'carry-answer', '--refs', q, TM, '--', 'by hand'], SUP),
      (q) => close(q, ['--no-change', 'it is there; Store was rejected', '--evidence', TM]),
    ];
    for (const q of qs) run(['answer', q, 'the first words']);
    for (let i = 0; i < 30; i++) {
      const s = rnd(i < 20 ? 10 : steps.length);
      const at = rnd(qs.length);
      trail.push(`${at}:${s}`);
      steps[s](qs[at]);
      // the oracle: the raw log, read here, never the kit's own reader
      const lines = fs.readdirSync(path.join(F.old, 'docs/devteam/run/log')).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(F.old, 'docs/devteam/run/log', f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
      // every third step all of them, as a merge can bring in another question's answer
      for (const q of i % 3 ? [qs[at]] : qs) {
        const answers = lines.filter((l) => l.id === q && l.op === 'set' && (l.answer !== undefined || l.corrected));
        const named = new Set(lines.filter((l) => l.type === 'act' && l.detail?.q === q && l.detail.reading !== 'proposes').flatMap((l) => l.detail.answers));
        const shown = run(['detail', q], SUP).out;
        const waiting = new Set([...shown.matchAll(/you read "([^"]*)" as/g)].map((m) => m[1])).size;
        const unnamed = answers.length - named.size;
        if (named.size && unnamed) telling++;
        assert.ok(owedIds(shown).filter((id) => !named.has(id)).length + waiting >= unnamed, `seed ${seed}, steps ${trail}: ${unnamed} answers no act names, but only these are open:\n${shown}`);
      }
    }
    // the check means something: acts settled answers, and others came after them
    if (!process.env.DETAIL_SEED) assert.ok(settled >= 3 && telling >= 5, `settled ${settled}, telling ${telling}`);
    console.log(`# seed ${seed}: settled ${settled}, telling ${telling}, steps ${trail}`);
    F.okIn(F.old, ['validate'], SUP);
  } finally { F.done(); }
});
