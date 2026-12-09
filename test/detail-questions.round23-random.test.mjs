// Detail questions (ask --detail), PR #961 round 23: seeded random sequences over picks, remarks, work named and
// named again (for their pick, for words, --pick-now), supersedes and replacements, drops, holds, nothing-changed
// closes, OKs and merges in any order, held against a model of what each piece of work really carries.
// Round 24 (AS2-AS4): tells that name an option, or two, without a record (what work carries is what its worker was
// last told); and, on every other seed, the question's own ticket still on its way, named late with --applied-in.
// DETAIL_SEEDS="1,2,3" and DETAIL_STEPS change the run; CI runs the default two seeds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { json, multiFixture } from './lib/kit.mjs';
import { SUP, ready } from './lib/detail-round11.mjs';
import { TM, asked } from './lib/detail-round15.mjs';
import { seenIn } from './lib/detail-seen.mjs';

const SEEDS = String(process.env.DETAIL_SEEDS || '1,8').split(',').map(Number).filter(Boolean);
const STEPS = Number(process.env.DETAIL_STEPS) || 14;

test(`detail questions, round 23: in random sequences (seeds ${SEEDS.join(', ')}), the owner's pick is never silently lost`, () => {
  const F = seenIn(multiFixture('detail-round23-random', { home: true }));
  try {
    const { k } = asked(F, 0);
    const run = (args, role = SUP) => F.runIn(F.old, args, role);
    let tn = 0;
    const fresh = () => { const id = `console-${300 + tn++}-r`; ready(F, id); return id; };
    SEEDS.forEach((seed, qi) => {
      // (round 24, AS2) every other seed asks on its own ticket still on its way: it carries Save, built with it
      const mine = qi % 2 ? fresh() : null;
      const q = k.saveStore(mine ?? TM);
      // mulberry32
      let x = seed >>> 0;
      const rnd = (n) => { x = (x + 0x6d2b79f5) >>> 0; let t = x; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return (((t ^ (t >>> 14)) >>> 0) % n); };
      // the model: the owner's pick now, what main has (the question's ticket shipped Save), and each work's truth
      const M = { cur: null, main: mine ? null : 'Save', work: new Map(mine ? [[mine, { c: 'Save', state: 'pending', own: true, named: false }]] : []) };
      const trail = [];
      const where = () => `seed ${seed}, steps ${trail.join(' > ')}`;
      const pending = () => [...M.work].filter(([, t]) => t.state === 'pending').map(([id]) => id);
      const any = (l) => (l.length ? l[rnd(l.length)] : null);
      // stale work is what the class of holes is about: replace, drop and merge it more often than the rest
      const stalest = (others = false) => { const ps = pending().filter((y) => !others || !M.work.get(y).own); const st = ps.filter((y) => M.cur && M.work.get(y).c && M.work.get(y).c !== M.cur); return st.length && rnd(3) ? any(st) : rnd(2) ? ps[0] ?? null : any(ps); };
      const pickOf = (out) => json(F.okIn(F.old, ['log', '--id', out.trim().split('\n').pop(), '--json']))[0]?.detail?.pick ?? null;
      const name = (id, extra = []) => { const r = run(['detail', q, id === mine ? '--applied-in' : '--follow-up', id, ...extra]); if (r.status === 0 && id === mine) Object.assign(M.work.get(id), { named: true, namedAt: Date.now(), base: M.work.get(id).c }); return r.status === 0 ? pickOf(r.out) : undefined; };
      let n = 0;
      const steps = {
        pick: () => { const p = M.cur && rnd(4) ? (M.cur === 'Save' ? 'Store' : 'Save') : ['Save', 'Store'][rnd(2)]; if (run(['answer', q, '--choice', p], {}).status === 0) M.cur = p; return p; },
        words: () => { run(['answer', q, [`thanks ${n}`, `also blue ${n}`][rnd(2)]], {}); n++; },
        named: () => { if (!/^ {2}owed /m.test(run(['detail', q]).out)) return 'nothing owed'; const id = fresh(); const p = name(id); if (p !== undefined) M.work.set(id, { c: p, state: 'pending' }); return `${id}${p === undefined ? ' refused' : ` ${p}`}`; },
        again: () => { const id = any(pending()); if (!id) return 'none'; run(['send', id, 'the owner answered: see the question']); const p = name(id); if (p) M.work.get(id).c = p; return `${id} ${p === undefined ? 'refused' : p}`; },
        // (round 24: the tell itself is what the worker builds, recorded or not)
        pickNow: () => { const id = any(pending()); if (!id || !M.cur) return 'none'; run(['send', id, `the owner's pick is ${M.cur}`]); M.work.get(id).c = M.cur; const p = name(id, ['--pick-now']); return `${id} ${p === undefined ? 'refused' : p}`; },
        // round 24 (AS4): a tell that names an option, or two (what it builds is then unknown), and no record of it
        tell: () => { const id = any(pending()); if (!id) return 'none'; const l = rnd(5) ? ['Save', 'Store'][rnd(2)] : null; run(['send', id, l ? `build it with ${l}` : 'the owner went from Store to Save, or back']); M.work.get(id).c = l ?? '?'; if (M.work.get(id).namedAt) M.work.get(id).base = M.work.get(id).c; return `${id} ${l ?? 'both'}`; },
        // round 24 (AS2): the question's own ticket, named late (for whatever is owed), after a tell without an option
        applied: () => { if (!mine || M.work.get(mine).state !== 'pending' || !/^ {2}owed /m.test(run(['detail', q]).out)) return 'none'; run(['send', mine, 'the owner answered: see the question']); const p = name(mine); if (p) M.work.get(mine).c = p; return p === undefined ? 'refused' : String(p); },
        // a nothing-changed only when it is true: main has their pick
        // a remark, then closed with nothing changed (when that is true)
        remarkClose: () => { steps.words(); return steps.close(); },
        close: () => { if (M.cur && M.main !== M.cur) return 'not true'; return run(['detail', q, '--no-change', '--reason', 'it is there']).status === 0 ? 'closed' : 'refused'; },
        replace: () => { const id = stalest(true); if (!id) return 'none'; const r = fresh(); F.okIn(F.old, ['ticket', 'set', id, '--json', JSON.stringify({ superseded_by: r })], SUP); M.work.set(r, { c: M.work.get(id).c, state: 'pending' }); M.work.get(id).state = 'gone'; return `${id} by ${r}`; },
        drop: () => { const id = stalest(true); if (!id) return 'none'; F.okIn(F.old, ['ticket', 'set', id, '--json', JSON.stringify({ superseded_by: TM })], SUP); M.work.get(id).state = 'gone'; return id; },
        hold: () => { const id = any(pending().filter((y) => !M.work.get(y).held)); if (!id) return 'none'; k.hold(id); M.work.get(id).held = true; return id; },
        // merges in any order: stale work as often as the rest, so it lands both before and after the work that replaced its pick
        merge: () => { const r = rnd(4); const id = r === 0 ? any(pending()) : r === 1 ? stalest() : r === 2 ? pending().at(-1) : pending()[0]; if (!id) return 'none'; if (run(['merge', id]).status !== 0) return `${id} refused`; const t = M.work.get(id); t.state = 'merged'; const soon = t.own && t.namedAt ? Date.now() - t.namedAt : Infinity; if (soon < 55000) M.main = t.base; else if (soon < 65000) M.main = '?'; else if (t.c) M.main = t.c; return `${id} ${t.c}`; },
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
          ...(p ? ['again', 'pickNow', 'tell', 'tell', 'replace', 'replace', 'replace', 'drop', 'hold', 'merge', 'merge', 'merge', 'merge'] : []),
          ...(mine && owed ? ['applied', 'applied'] : []),
          ...(o.state !== 'open' && (!M.cur || M.main === M.cur) ? ['close', 'close', 'remarkClose', 'remarkClose'] : []),
          ...((o.closed ?? []).some((c) => !c.ok) ? ['ok'] : []),
        ];
        const s = deck[rnd(deck.length)];
        trail.push(`${s}(${steps[s]() ?? ''})`);
        o = k.outcome(q) ?? { state: 'open', stale: [], stale_merged: [], closed: [] };
        const sev = k.fu(q)?.severity ?? 'none';
        // (an unknown tell is not listed: the kit can't say what it carries; the question's own ticket only once named)
        const truth = [...M.work].filter(([, t]) => t.state === 'pending' && !t.held && t.c && t.c !== '?' && (!t.own || t.named) && M.cur && t.c !== M.cur).map(([id, t]) => `${id} ${t.c}`).sort();
        // what the kit says is still on its way with a dropped pick is what is
        assert.deepEqual((o.stale ?? []).map((y) => `${y.name} ${y.pick}`).sort(), truth, `stale work: ${where()}`);
        // such work is a finding the supervisor acts on
        if (truth.length) assert.ok(['medium', 'high'].includes(sev), `stale work is a finding (${sev}): ${where()}`);
        // main differs from their pick: their pick itself is owed, so detail can name it (named work on its way with
        // it counts), or stale work is a finding. Something else being owed is not enough (round 21, AM1)
        // (round 24: unless the question's own ticket, on its way, carries it: it ships their pick, and a bare pick of
        // the recommendation it was built with is nothing to do)
        const ownShips = mine && M.work.get(mine).state === 'pending' && M.work.get(mine).c === M.cur;
        if (M.cur && M.main !== M.cur && !ownShips && !(truth.length && ['medium', 'high'].includes(sev))) {
          const shown = run(['detail', q]).out;
          assert.match(shown, new RegExp(`^ {2}owed w-[0-9a-f]{12}: "${M.cur}"`, 'm'), `main has ${M.main}, their pick is ${M.cur}, and it is not owed:\n${shown}\n${where()}`);
        }
        // the card says work shipped what they dropped only while main has something other than their pick
        // (the question's own ticket merged within a minute of being named ships what it carried before: the kit can't
        // tell the naming reached it in time)
        if ((o.stale_merged ?? []).length) assert.notEqual(M.main, M.cur, `the card says ${o.stale_merged.map((y) => y.name)} shipped what they dropped: ${where()}`);
      }
      process.stdout.write(`# seed ${seed}: ${trail.join(' > ')}\n`);
    });
    run(['validate']);
  } finally { F.done(); }
});
