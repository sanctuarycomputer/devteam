// Detail questions (ask --detail), PR #961 rounds 16 and 17: a seeded random sequence of answers, acts and log merges
// (DETAIL_SEED to change it), checked against the raw log.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json, multiFixture } from './lib/kit.mjs';
import { SUP } from './lib/detail-round11.mjs';
import { TM, asked } from './lib/detail-round15.mjs';
import { SEEN, elsewhere, owedIds } from './lib/detail-seen.mjs';

test('detail questions, round 16: in a random sequence, every owner answer is owed, settled by work naming it, or shown to them as nothing changed', () => {
  const F = multiFixture('detail-round16-random', { home: true });
  const seed = Number(process.env.DETAIL_SEED) || 961;
  let x = seed;
  const rnd = (n) => { x = (x * 48271) % 2147483647; return x % n; };
  try {
    const { qs } = asked(F, 3);
    const run = (args, role = {}) => F.runIn(F.old, args, role);
    const held = [];
    const trail = [];
    let [n, settled, telling, shut, undone, tied, apart] = [0, 0, 0, 0, 0, 0, 0];
    const drop = (id) => { F.okIn(F.old, ['ticket', 'set', id, '--json', JSON.stringify({ superseded_by: TM })], SUP); };
    const pick = () => ['Save', 'Store'][rnd(2)];
    const say = [
      (q) => run(['answer', q, '--choice', pick()]),
      (q) => run(['answer', q, `words ${n++}`]),
      (q) => run(['answer', q, `beside ${n++}`, '--choice', pick()]),
      (q) => run(['answer', q, pick(), '--from-chat', '--said', `chat ${n++}`], SUP),
    ];
    const act = (q, shown, args) => run(['detail', q, ...args, '--seen', SEEN.exec(shown)?.[1] ?? 's-000000000000'], SUP);
    const nothing = ['--no-change', '--reason', 'it is there'];
    const close = (q) => { if (act(q, run(['detail', q], SUP).out, nothing).status === 0) settled++; };
    // what the owner's page says was closed with nothing changed
    let page = {};
    const look = () => { page = Object.fromEntries(json(F.okIn(F.old, ['dashboard-data'])).ooda.answered.map((v) => [v.id, v.detail_outcome?.closed ?? []])); };
    const steps = [
      ...say,
      (q) => { held.push(elsewhere(F, () => say[rnd(3)](q))); },
      () => held.pop()?.(),
      close,
      close,
      // an answer between looking and acting
      (q) => { const shown = run(['detail', q], SUP).out; say[rnd(4)](q); assert.notEqual(act(q, shown, nothing).status, 0, `seed ${seed}: acted on an answer it was not shown`); },
      (q) => act(q, run(['detail', q], SUP).out, ['--proposes', 'Store']),
      (q) => { const id = `console-6${n++}-r`; F.ticket(id); act(q, run(['detail', q], SUP).out, ['--follow-up', id]); },
      // a remark after a pick whose work is on its way, closed; then the work is dropped (round 18)
      (q) => {
        run(['answer', q, '--choice', 'Store']);
        const id = `console-6${n++}-r`;
        F.ticket(id);
        const shown = run(['detail', q], SUP).out;
        const w = owedIds(shown).at(-1);
        assert.equal(act(q, shown, ['--follow-up', id]).status, 0);
        run(['answer', q, `thanks ${n++}`]);
        assert.equal(act(q, run(['detail', q], SUP).out, nothing).status, 0);
        assert.deepEqual(owedIds(run(['detail', q], SUP).out).filter((y) => y === w), [w], `seed ${seed}: closing a remark closed the pick, steps ${trail}`);
        drop(id);
        tied++;
      },
      // the same, the remark given work of its own: the pick stays with its work, and is owed when that is dropped
      (q) => {
        run(['answer', q, '--choice', 'Store']);
        const [f, g] = [`console-6${n++}-r`, `console-6${n++}-r`];
        F.ticket(f);
        const shown = run(['detail', q], SUP).out;
        const w = owedIds(shown).at(-1);
        assert.equal(act(q, shown, ['--follow-up', f]).status, 0);
        run(['answer', q, `also ${n++}`]);
        F.ticket(g);
        assert.equal(act(q, run(['detail', q], SUP).out, ['--follow-up', g]).status, 0);
        const on = () => run(['detail', q], SUP).out.split('\n').find((l) => l.includes(`owed ${w}: `)) ?? '';
        assert.match(on(), new RegExp(`; ${f} is on its way`), `seed ${seed}: work for a remark took over the pick, steps ${trail}`);
        drop(f);
        assert.match(on(), /"Store"$/, `seed ${seed}: the pick is owed again, steps ${trail}`);
        apart++;
      },
      (q) => run(['act', '--class', 'carry-answer', '--refs', q, TM, '--', 'by hand'], SUP),
      (q) => { const c = page[q]?.find((y) => !y.ok); if (c) F.okIn(F.old, ['correct', c.act, '--ok']); },
      (q) => { const c = page[q]?.at(-1); if (c) { F.okIn(F.old, ['correct', c.act, '--reason', 'Not right']); undone++; } },
    ];
    const REMARK = steps.length - 5;
    for (const q of qs) run(['answer', q, 'the first words']);
    for (let i = 0; i < 36; i++) {
      // every ninth step is Not right, on a question that has something to say it of
      const told = i % 9 === 8 ? qs.findIndex((q) => page[q]?.length) : -1;
      const s = i % 12 === 5 ? REMARK : i % 12 === 10 ? REMARK + 1 : told < 0 ? rnd(steps.length) : steps.length - 1;
      const at = told < 0 ? rnd(qs.length) : told;
      trail.push(`${at}:${s}`);
      steps[s](qs[at]);
      look();
      // the oracle: the raw log, read here, never the kit's own reader
      const lines = fs.readdirSync(path.join(F.old, 'docs/devteam/run/log')).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(F.old, 'docs/devteam/run/log', f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
      const wrong = new Set(lines.filter((l) => l.type === 'act' && l.op === 'set' && l.corrected).map((l) => l.id));
      // every third step all of them, as a merge can bring in another question's answer
      for (const q of i % 3 ? [qs[at]] : qs) {
        const made = lines.filter((l) => l.type === 'act' && l.detail?.q === q);
        const answers = lines.filter((l) => l.op === 'set' && ((l.id === q && (l.answer !== undefined || l.corrected)) || (l.corrected && made.some((m) => m.id === l.id))));
        const acts = made.filter((l) => l.detail.reading !== 'proposes' && !wrong.has(l.id));
        const named = new Set(acts.flatMap((l) => l.detail.answers));
        const shown = run(['detail', q], SUP).out;
        const owed = owedIds(shown);
        const waiting = new Set([...shown.matchAll(/you read "([^"]*)" as/g)].map((m) => m[1])).size;
        const unnamed = answers.length - named.size;
        const where = `seed ${seed}, steps ${trail}`;
        if (named.size && unnamed) telling++;
        assert.ok(owed.filter((id) => !named.has(id)).length + waiting >= unnamed, `${where}: ${unnamed} answers no act names, but only these are open:\n${shown}`);
        // an answer closed with no work: owed again, waiting for their click, or on their page with the reason
        let off = 0;
        for (const id of named) {
          const last = acts.findLast((l) => l.detail.answers.includes(id));
          // work named that hasn't merged (none does here): the answer is still owed, dropped or not
          if (last.detail.reading === 'applies' && !owed.includes(id)) off++;
          if (last.detail.reading !== 'no-change' || owed.includes(id)) continue;
          const c = page[q].find((y) => y.act === last.id);
          if (c) { assert.deepEqual([c.why, c.ok], [last.detail.why, lines.some((l) => l.id === last.id && l.owner_ok)], where); shut++; } else off++;
        }
        assert.ok(off <= waiting, `${where}: ${off} answers with nothing landed, neither owed nor told to the owner:\n${shown}`);
      }
    }
    // the check means something: acts settled answers, others came after them, and the owner was told and said no
    if (!process.env.DETAIL_SEED) assert.ok(settled >= 3 && telling >= 5 && shut >= 10 && undone >= 1 && tied >= 3 && apart >= 3, `settled ${settled}, telling ${telling}, shut ${shut}, undone ${undone}, tied ${tied}, apart ${apart}`);
    console.log(`# seed ${seed}: settled ${settled}, telling ${telling}, shut ${shut}, undone ${undone}, tied ${tied}, apart ${apart}, steps ${trail}`);
    // (D4: its open tickets all touch src/**)
    const v = run(['validate'], SUP);
    assert.deepEqual(`${v.out}\n${v.err}`.split('\n').filter((l) => /error: /.test(l) && !/\(D4\)/.test(l)), []);
  } finally { F.done(); }
});
