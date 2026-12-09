// Detail questions (ask --detail), PR #961 round 23: seeded random sequences over picks, remarks, work named and
// named again (for their pick, for words, --pick-now), supersedes and replacements, drops, holds, nothing-changed
// closes, OKs and merges in any order, held against a model of what each piece of work really carries.
// DETAIL_SEEDS="1,2,3" and DETAIL_STEPS change the run; CI runs the default two seeds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { json, multiFixture } from './lib/kit.mjs';
import { SUP, ready } from './lib/detail-round11.mjs';
import { TM, asked } from './lib/detail-round15.mjs';
import { seenIn } from './lib/detail-seen.mjs';

const SEEDS = String(process.env.DETAIL_SEEDS || '23,2301').split(',').map(Number).filter(Boolean);
const STEPS = Number(process.env.DETAIL_STEPS) || 14;

test(`detail questions, round 23: in random sequences (seeds ${SEEDS.join(', ')}), the owner's pick is never silently lost`, () => {
  const F = seenIn(multiFixture('detail-round23-random', { home: true }));
  try {
    const { k, qs } = asked(F, SEEDS.length);
    const run = (args, role = SUP) => F.runIn(F.old, args, role);
    let tn = 0;
    SEEDS.forEach((seed, qi) => {
      const q = qs[qi];
      // mulberry32
      let x = seed >>> 0;
      const rnd = (n) => { x = (x + 0x6d2b79f5) >>> 0; let t = x; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return (((t ^ (t >>> 14)) >>> 0) % n); };
      // the model: the owner's pick now, what main has (the question's ticket shipped Save), and each work's truth
      const M = { cur: null, main: 'Save', work: new Map() };
      const trail = [];
      const where = () => `seed ${seed}, steps ${trail.join(' > ')}`;
      const pending = () => [...M.work].filter(([, t]) => t.state === 'pending').map(([id]) => id);
      const any = (l) => (l.length ? l[rnd(l.length)] : null);
      // stale work is what the class of holes is about: replace, drop and merge it more often than the rest
      const stalest = () => { const st = pending().filter((y) => M.cur && M.work.get(y).c && M.work.get(y).c !== M.cur); return st.length && rnd(3) ? any(st) : rnd(2) ? pending()[0] ?? null : any(pending()); };
      const fresh = () => { const id = `console-${300 + tn++}-r`; ready(F, id); return id; };
      const pickOf = (out) => json(F.okIn(F.old, ['log', '--id', out.trim().split('\n').pop(), '--json']))[0]?.detail?.pick ?? null;
      const name = (id, extra = []) => { const r = run(['detail', q, '--follow-up', id, ...extra]); return r.status === 0 ? pickOf(r.out) : undefined; };
      let n = 0;
      const steps = {
        pick: () => { const p = M.cur && rnd(4) ? (M.cur === 'Save' ? 'Store' : 'Save') : ['Save', 'Store'][rnd(2)]; if (run(['answer', q, '--choice', p], {}).status === 0) M.cur = p; return p; },
        words: () => { run(['answer', q, [`thanks ${n}`, `also blue ${n}`][rnd(2)]], {}); n++; },
        named: () => { if (!/^ {2}owed /m.test(run(['detail', q]).out)) return 'nothing owed'; const id = fresh(); const p = name(id); if (p !== undefined) M.work.set(id, { c: p, state: 'pending' }); return `${id}${p === undefined ? ' refused' : ` ${p}`}`; },
        again: () => { const id = any(pending()); if (!id) return 'none'; run(['send', id, 'the owner answered: see the question']); const p = name(id); if (p) M.work.get(id).c = p; return `${id} ${p === undefined ? 'refused' : p}`; },
        pickNow: () => { const id = any(pending()); if (!id || !M.cur) return 'none'; run(['send', id, `the owner's pick is ${M.cur}`]); const p = name(id, ['--pick-now']); if (p) M.work.get(id).c = p; return `${id} ${p === undefined ? 'refused' : p}`; },
        // a nothing-changed only when it is true: main has their pick
        // a remark, then closed with nothing changed (when that is true)
        remarkClose: () => { steps.words(); return steps.close(); },
        close: () => { if (M.cur && M.main !== M.cur) return 'not true'; return run(['detail', q, '--no-change', '--reason', 'it is there']).status === 0 ? 'closed' : 'refused'; },
        replace: () => { const id = stalest(); if (!id) return 'none'; const r = fresh(); F.okIn(F.old, ['ticket', 'set', id, '--json', JSON.stringify({ superseded_by: r })], SUP); M.work.set(r, { c: M.work.get(id).c, state: 'pending' }); M.work.get(id).state = 'gone'; return `${id} by ${r}`; },
        drop: () => { const id = stalest(); if (!id) return 'none'; F.okIn(F.old, ['ticket', 'set', id, '--json', JSON.stringify({ superseded_by: TM })], SUP); M.work.get(id).state = 'gone'; return id; },
        hold: () => { const id = any(pending().filter((y) => !M.work.get(y).held)); if (!id) return 'none'; k.hold(id); M.work.get(id).held = true; return id; },
        // merges in any order: stale work as often as the rest, so it lands both before and after the work that replaced its pick
        merge: () => { const r = rnd(4); const id = r === 0 ? any(pending()) : r === 1 ? stalest() : r === 2 ? pending().at(-1) : pending()[0]; if (!id) return 'none'; if (run(['merge', id]).status !== 0) return `${id} refused`; const t = M.work.get(id); t.state = 'merged'; if (t.c) M.main = t.c; return `${id} ${t.c}`; },
        ok: () => { const c = (k.outcome(q).closed ?? []).find((y) => !y.ok); if (!c) return 'none'; run(['correct', c.act, '--ok'], {}); return c.act; },
      };
      // only what can be done now, weighted so that stale work is made, renamed, replaced and lands often
      let o = { state: 'open', stale: [], stale_merged: [], closed: [] };
      for (let i = 0; i < STEPS; i++) {
        const p = pending().length;
        const owed = !['open', 'logged'].includes(o.state);
        const deck = [
          ...Array(3).fill('pick'), 'words', 'words',
          ...(owed ? Array(3).fill('named') : []),
          ...(p ? ['again', 'pickNow', 'replace', 'replace', 'replace', 'drop', 'hold', 'merge', 'merge', 'merge', 'merge'] : []),
          ...(o.state !== 'open' && (!M.cur || M.main === M.cur) ? ['close', 'close', 'remarkClose', 'remarkClose'] : []),
          ...((o.closed ?? []).some((c) => !c.ok) ? ['ok'] : []),
        ];
        const s = deck[rnd(deck.length)];
        trail.push(`${s}(${steps[s]() ?? ''})`);
        o = k.outcome(q) ?? { state: 'open', stale: [], stale_merged: [], closed: [] };
        const sev = k.fu(q)?.severity ?? 'none';
        const truth = [...M.work].filter(([, t]) => t.state === 'pending' && !t.held && t.c && M.cur && t.c !== M.cur).map(([id, t]) => `${id} ${t.c}`).sort();
        // what the kit says is still on its way with a dropped pick is what is
        assert.deepEqual((o.stale ?? []).map((y) => `${y.name} ${y.pick}`).sort(), truth, `stale work: ${where()}`);
        // such work is a finding the supervisor acts on
        if (truth.length) assert.ok(['medium', 'high'].includes(sev), `stale work is a finding (${sev}): ${where()}`);
        // main differs from their pick: their pick itself is owed, so detail can name it (named work on its way with
        // it counts), or stale work is a finding. Something else being owed is not enough (round 21, AM1)
        if (M.cur && M.main !== M.cur && !(truth.length && ['medium', 'high'].includes(sev))) {
          const shown = run(['detail', q]).out;
          assert.match(shown, new RegExp(`^ {2}owed w-[0-9a-f]{12}: "${M.cur}"`, 'm'), `main has ${M.main}, their pick is ${M.cur}, and it is not owed:\n${shown}\n${where()}`);
        }
        // the card says work shipped what they dropped only while main has something other than their pick
        if ((o.stale_merged ?? []).length) assert.notEqual(M.main, M.cur, `the card says ${o.stale_merged.map((y) => y.name)} shipped what they dropped: ${where()}`);
      }
      process.stdout.write(`# seed ${seed}: ${trail.join(' > ')}\n`);
    });
    run(['validate']);
  } finally { F.done(); }
});
