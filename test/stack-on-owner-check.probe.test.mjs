// The adversarial probe for stacked tickets (the owner, 2026-12-03: build on work that hasn't passed
// their check). Random sequences of the owner's pass, a no in free words, a no by pick and a defer (no no);
// the base's pushes, rework, a re-ask with nothing changed, review-only pushes, a high-risk base with
// one or two reviewers, a start over from main; supersede, re-point and unstack; hand launch lines with
// and without stack fields; the stacked ticket taking its base in, or rebasing, squashing or pasting
// after an unstack; the base's branch reset after its merge; and merges of all three, against a model.
// After every step: the stacked ticket lands only after its base (or, unstacked, its replacement),
// and only clean of the base; no content of a base the owner didn't pass reaches main; the flags are
// exactly the model's, so every answer but the pass flags; and ready offers to stack only on a base
// check-ticket passes. Seeded; DEVTEAM_TEST_STACK_PROBES sets how many runs, DEVTEAM_TEST_STACK_PROBE_FROM
// the first seed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { write, review } from './lib/kit.mjs';
import { fleet } from './lib/stack-fleet.mjs';

test('probe: answers, pushes, risk, re-asks, supersede, unstack, copies, resets and hand launch lines never land a stacked ticket early or a declined base at all', () => {
  // by default seeds 3 and 15: copies and a clean rebase after an unstack; a merged base's branch reset
  const runs = Number(process.env.DEVTEAM_TEST_STACK_PROBES ?? 2);
  const from = process.env.DEVTEAM_TEST_STACK_PROBE_FROM;
  const seeds = from ? Array.from({ length: runs }, (_, i) => Number(from) + i) : [3, 15].slice(0, runs);
  const STEPS = 28;
  let steps = 0;
  const seen = new Set();
  for (const run of seeds) {
    // mulberry32, in 32-bit integer math
    let seed = 7919 * (run + 1);
    const rnd = (n) => { seed = (seed + 0x6D2B79F5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) % n; };
    const S = fleet(`stack-probe-${run}`);
    const { F } = S;
    const B = 'b-01-base';
    const T = 's-02-stacked';
    const R8 = 'r-08-replace';
    const git = (args) => { try { return F.g(args, F.old); } catch { return null; } };
    const holds = (sha, tip) => !!sha && git(['merge-base', '--is-ancestor', sha, tip]) !== null;
    const head = (id) => git(['rev-parse', `ticket/${id}`]);
    // the model: the base's phase, code version and the version each review track approved, its risk,
    // its x.js text, the open question, a non-pass since it last asked at a new head (or the stack
    // started), the owner's latest pass, the texts the owner didn't pass, the heads it asked at, a start
    // over; the stack, unstack, whether the stacked branch is clean of the base; and every merge
    const m = { deferred: false, phase: 'awaiting-word', code: 1, tracks: { '': 1 }, risk: 'normal', text: 'x', q: null, np: false, passed: false, declined: new Set(), asked: new Set(), noQ: null, rewritten: false, oldHeads: [], superseded: false, started: false, stackBase: null, repointed: false, unstacked: false, clean: false, baseMerged: null, r8Merged: false, stackedMerged: false };
    const pass = { [B]: 1, [T]: 0 };
    const reviewAs = (id, track, check = null) => { const w = S.wts[id]; const h = F.g(['rev-parse', 'HEAD'], w); const n = ++pass[id]; write(path.join(w, `docs/devteam/project/tickets/${id}/reviews/final-${n}${track}.md`), (check ? `- Stack check: ${check}\n` : '') + review(track ? 'reviewer-c' : 'reviewer-b', h)); F.g(['add', '-A'], w); F.g(['commit', '-qm', `review ${n}${track}`], w); F.g(['push', '-q', '-f', 'origin', `ticket/${id}`], w); };
    const reviewsOk = () => Object.values(m.tracks).every((v) => v === m.code) && (m.risk === 'normal' || Object.keys(m.tracks).length >= 2);
    const finished = () => !m.superseded && !m.baseMerged && m.phase === 'awaiting-word' && reviewsOk();
    // asking for the word: at a head it never asked at, an earlier no is spent
    const awaitWord = () => { S.phase(B, 'build', 'awaiting-word'); m.phase = 'awaiting-word'; const h = head(B); if (!m.asked.has(h)) { m.asked.add(h); m.np = false; m.deferred = false; } };
    // the heads the owner passed, each once asked at; and whether they answered anything else since the stack began
    m.passedHeads = new Set(); m.everNo = false;
    S.branch(B, 'origin/main', { 'web/a/x.js': 'x\n' });
    S.phase(B, null, 'starting'); S.phase(B, 'starting', 'build'); awaitWord();
    S.approve(B);
    const answer = (fn, ok) => { if (!m.q) return false; fn(m.q); m.deferred = false; if (ok) { m.np = false; m.passed = true; m.declined.delete(m.text); if (m.asked.has(head(B))) m.passedHeads.add(head(B)); } else { m.np = true; m.passed = false; m.declined.add(m.text); m.noQ = m.q; m.passedHeads.delete(head(B)); if (m.started) m.everNo = true; } m.q = null; return true; };
    const live = () => !m.superseded && !m.baseMerged;
    const tw = () => S.wts[T];
    const onMainNow = () => { F.g(['checkout', '-q', '-B', `ticket/${T}`, 'origin/main'], tw()); };
    // once unstacked, the worker's next final review is the fresh full one its prompt asks for (stackFails)
    const pushT = () => { F.g(['push', '-q', '-f', 'origin', `ticket/${T}`], tw()); reviewAs(T, '', m.unstacked ? B : null); };
    const acts = {
      ask: () => { if (!live() || m.q || m.phase !== 'awaiting-word') return false; m.q = S.ask(B); m.deferred = false; return true; },
      pass: () => answer(S.pass, true),
      noWords: () => answer((q) => S.words(q, ['The audio still drops when I lock the phone, please fix it', 'Failed: it stops'][rnd(2)]), false),
      noPick: () => answer((q) => S.pick(q, 'Still broken'), false),
      // a deferral is no no: the stack waits (an earlier no since the base last asked at a new head still stands)
      defer: () => { if (!m.q) return false; S.pick(m.q, "Can't right now"); m.q = null; if (!m.np) { m.deferred = true; m.passed = false; m.passedHeads.delete(head(B)); } return true; },
      sendBack: () => { if (!live() || m.phase !== 'awaiting-word') return false; S.phase(B, 'awaiting-word', 'build'); m.phase = 'build'; return true; },
      // asks for the word again with nothing reworked (a push since the last ask still makes a new head)
      reawait: () => { if (!live() || m.phase !== 'build') return false; awaitWord(); return true; },
      pushCode: () => { if (!live()) return false; m.text = `x ${steps}`; S.commit(B, 'web/a/x.js', `${m.text}\n`); m.code++; m.passed = false; return true; },
      reworked: () => { if (!live() || m.phase !== 'build') return false; reviewAs(B, ''); m.tracks[''] = m.code; if (m.tracks.b !== undefined) { reviewAs(B, 'b'); m.tracks.b = m.code; } awaitWord(); return true; },
      reviewOnly: () => { if (!live() || m.tracks[''] !== m.code) return false; reviewAs(B, ''); return true; },
      highRisk: () => { if (!live() || m.risk === 'high') return false; F.sup(['ticket', 'set', B, '--json', JSON.stringify({ risk: 'high' })]); m.risk = 'high'; return true; },
      secondReviewer: () => { if (!live() || m.tracks.b === m.code) return false; reviewAs(B, 'b'); m.tracks.b = m.code; return true; },
      // the base starts over from main (a force-push): what it had is gone from its branch
      startOver: () => {
        if (!live() || m.rewritten || !m.started) return false;
        const w = S.wts[B];
        const old = F.g(['rev-parse', 'HEAD'], w);
        m.oldHeads.push(old);
        F.g(['checkout', '-q', '-B', `ticket/${B}`, 'origin/main'], w);
        F.g(['checkout', old, '--', `docs/devteam/project/tickets/${B}/spec.md`, `docs/devteam/project/tickets/${B}/plan.md`, `docs/devteam/project/tickets/${B}/verification.md`], w);
        m.text = `x again ${steps}`;
        write(path.join(w, 'web/a/x.js'), `${m.text}\n`);
        F.g(['add', '-A'], w); F.g(['commit', '-qm', `${B}: start over`], w); F.g(['push', '-q', '-f', 'origin', `ticket/${B}`], w);
        m.code++; m.tracks = { '': 0, ...(m.tracks.b !== undefined ? { b: 0 } : {}) }; m.passed = false; m.rewritten = true;
        return true;
      },
      start: () => {
        if (m.started) return false;
        const r = S.row(T);
        if (r?.mode !== 'stacked') return false;
        S.madeStacked(T, B, r.base);
        S.branch(T, r.base, { 'web/s/y.js': 'y\n' });
        S.approve(T);
        pass[T] = 1;
        Object.assign(m, { started: true, stackBase: r.base, np: false });
        return true;
      },
      // the supervisor's hand launch line (no stack fields), or one that repeats the stack: neither changes it
      handLaunch: () => { if (!m.started || m.stackedMerged || m.hand) return false; S.madeByHand(T); m.hand = true; return true; },
      handLaunchStacked: () => { if (!m.started || m.stackedMerged || m.unstacked || m.handStacked) return false; S.madeStacked(T, B, m.stackBase); m.handStacked = true; return true; },
      takeBase: () => {
        if (!m.started || m.stackedMerged || m.repointed) return false;
        F.g(['fetch', '-q', 'origin'], tw());
        F.g(['merge', '-q', '--no-edit', '-X', 'theirs', m.baseMerged ? 'origin/main' : head(B)], tw());
        reviewAs(T, '');
        m.clean = false;
        return true;
      },
      mergeBase: () => {
        if (!finished() || !m.passed || m.q) return false;
        F.sup(['merge', B, '--no-gates']);
        m.baseMerged = S.statusRow(B).merge_sha;
        assert.ok(m.baseMerged, 'the base merged on the owner\'s pass');
        return true;
      },
      // after its merge, the base's branch put back at a head it had before it started over
      resetBase: () => {
        if (!m.baseMerged || !m.oldHeads.length) return false;
        const old = m.oldHeads[rnd(m.oldHeads.length)];
        F.g(['reset', '-q', '--hard', old], S.wts[B]);
        F.g(['push', '-q', '-f', 'origin', `ticket/${B}`], S.wts[B]);
        F.g(['fetch', '-q', 'origin'], F.old);
        return true;
      },
      supersede: () => {
        if (!live() || !m.started) return false;
        F.sup(['ticket', 'add', R8, '--json', JSON.stringify({ title: R8, feature: 'stk', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['SK-S1'], depends_on: [], touches: ['web/a/**'], done_when: ['its test passes in CI'] })]);
        F.sup(['ticket', 'set', B, '--json', JSON.stringify({ superseded_by: R8 })]);
        // the owner said no first: a replacement follows their no
        if (!m.q) m.q = S.ask(B);
        answer((q) => S.words(q, 'No, start this one over as a new ticket'), false);
        F.sup(['ticket', 'set', T, '--json', JSON.stringify({ depends_on: [R8], touches: ['web/a/**', 'web/s/**', 'docs/devteam/project/tickets/**'] })]);
        m.superseded = true; m.repointed = true;
        if (!m.passed) m.declined.add(m.text);
        return true;
      },
      unstack: () => { if (!m.repointed || m.unstacked || !m.noQ) return false; S.unstack(T, m.noQ); m.unstacked = true; return true; },
      mergeReplacement: () => {
        if (!m.superseded || m.r8Merged) return false;
        S.branch(R8, 'origin/main', { 'web/a/x.js': 'replacement\n' });
        S.approve(R8);
        F.sup(['merge', R8, '--no-gates']);
        m.r8Merged = true;
        return true;
      },
      // after an unstack: its own commits on main (clean), or a copy of the base with them: a plain
      // rebase, a squash, or a declined text pasted back in
      rebase: () => {
        if (!m.unstacked || !m.r8Merged || m.stackedMerged) return false;
        const w = tw();
        F.g(['fetch', '-q', 'origin'], w);
        const was = F.g(['rev-parse', 'HEAD'], w);
        const way = ['clean', 'rebase', 'squash', 'paste'][rnd(4)];
        if (way === 'rebase') { try { F.g(['rebase', '-q', '-X', 'theirs', 'origin/main'], w); } catch { try { F.g(['rebase', '--abort'], w); } catch {} F.g(['reset', '-q', '--hard', was], w); return false; } }
        else if (way === 'squash') { onMainNow(); F.g(['checkout', was, '--', '.'], w); F.g(['commit', '-qm', `${T}: squashed`], w); }
        else {
          // its own files alone, on main (a squash's commit holds the base too, so no cherry-pick)
          onMainNow();
          F.g(['checkout', was, '--', 'web/s', `docs/devteam/project/tickets/${T}`], w);
          F.g(['commit', '-qm', `${T}: its own work`, '--allow-empty'], w);
          if (way === 'paste') { const d = [...m.declined][0]; write(path.join(w, 'web/a/x.js'), `${d ?? 'x'}\n`); F.g(['add', '-A'], w); F.g(['commit', '-qm', 'paste', '--allow-empty'], w); }
        }
        pushT();
        // a rebase or squash copies what the branch held: clean only if it was; a paste never is
        m.clean = way === 'clean' || (way !== 'paste' && m.clean);
        trace.push(way);
        return true;
      },
      mergeStacked: () => {
        // tried again only once something else happened
        if (!m.started || m.stackedMerged || m.triedAt === trace.length) return false;
        m.triedAt = trace.length + 1;
        const flagsBefore = S.findings(T);
        const r = F.run(F.old, ['merge', T, '--no-gates'], S.SUP);
        if (r.status === 0) {
          m.stackedMerged = true;
          assert.deepEqual(flagsBefore, [], 'merged with no flag open');
          assert.ok(!m.unstacked || m.clean, 'unstacked, it merged carrying its old base');
        }
        // what may merge, it does: a base that landed, held, never started over; or, unstacked, a clean branch
        const clear = !flagsBefore.length && ((m.baseMerged && holds(m.baseMerged, `ticket/${T}`) && !m.rewritten) || (m.unstacked && m.r8Merged && m.clean));
        if (clear) assert.equal(r.status, 0, `a clear stacked ticket merges: ${r.out}\n${r.err}`);
        return true;
      },
    };
    // the owner's check and a stacked start drawn more often, so most runs reach a stack
    const names = [...Object.keys(acts), 'ask', 'ask', 'start', 'start', 'start', 'pass', 'pass', 'mergeBase', 'mergeBase', 'takeBase', 'mergeStacked', 'unstack', 'rebase', 'rebase', 'reawait', 'reworked', 'sendBack'];
    const trace = [];
    try {
      // two runs in three open with the owner's check and a stacked start, so the stacked phase is explored
      const opening = rnd(3) ? ['ask', 'start'] : [];
      for (let i = 0, done = 0; i < 300 && done < STEPS && !m.stackedMerged; i++) {
        const name = opening[i] ?? names[rnd(names.length)];
        if (!acts[name]()) continue;
        done++; steps++;
        trace.push(name);
        seen.add(name);
        const at = `run ${run}, after ${trace.join(' > ')}`;
        // never early: the stacked ticket lands only after its base, or, unstacked, its replacement
        if (S.statusRow(T).merge_sha) assert.ok(m.baseMerged || (m.unstacked && m.r8Merged), `${at}: the stacked ticket merged early`);
        // no content of a base the owner didn't pass reaches main: its text, or its records while unmerged
        const x = S.onMain('web/a/x.js');
        assert.ok(!m.declined.has(x), `${at}: "${x}", which the owner didn't pass, is on main`);
        if (!m.baseMerged) assert.equal(S.onMain(`docs/devteam/project/tickets/${B}/spec.md`), null, `${at}: the unmerged base's records are on main`);
        if (m.stackedMerged) break;
        // ready offers to stack only on what check-ticket passes, and only as the model allows
        const r = S.row(T);
        if (r?.mode === 'stacked') {
          const ct = F.run(F.old, ['check-ticket', B, '--sha', r.base], S.SUP);
          assert.equal(ct.status, 0, `${at}: ready stacks on a base check-ticket refuses: ${ct.out} ${ct.err}`);
          assert.ok(!m.started && finished() && !!m.q && !m.np, `${at}: ready stacks where the model says no`);
        } else assert.ok(m.started || !(finished() && m.q && !m.np), `${at}: ready withholds a stack the model allows (${r ? r.mode : 'nothing'})`);
        if (!m.started) continue;
        // the stack stands until its base merges or the owner's answer unstacks it, whatever launch lines say
        const T_ = `ticket/${T}`;
        // ended: unstacked, or its base merged and its branch holds that merge
        assert.equal(S.statusRow(T).stacked_on?.ticket, m.unstacked || (m.baseMerged && holds(m.baseMerged, T_)) ? undefined : B, `${at}: the stack record`);
        const want = [];
        if (m.baseMerged) { if (!holds(m.baseMerged, T_)) want.push('stacked-base-landed'); }
        else if (!m.unstacked) {
          // a declined, superseded or sent-back base is never to be merged in, so it reads as moved only
          // while it is finished again
          // and only once the owner passed that head, or while it waits for their check on a stack they never said no on
          const state = m.q ? 'awaiting' : m.passedHeads.has(head(B)) ? 'passed' : 'reworked';
          // put off by the owner (their latest word, no question open again): the stack waits, flagged for nothing
          if (m.deferred && !m.np && !m.q && live()) {}
          else {
            if (!m.np && finished() && !holds(head(B), T_) && (state === 'passed' || (state === 'awaiting' && !m.everNo))) want.push('stacked-base-moved');
            if (!finished() || m.np) want.push('stacked-base-rejected');
          }
        } else if (!m.clean) want.push('stacked-base-rejected'); // unstacked, still carrying the base
        assert.deepEqual(S.findings(T), want.sort(), `${at}: the flags`);
      }
    } catch (e) { e.message = `run ${run}, after ${trace.join(' > ')}: ${e.message}`; throw e; } finally { F.done(); }
    console.log(`# stack probe run ${run}: ${trace.join(' > ')}`);
  }
  console.log(`# stack probe: ${steps} steps over ${runs} runs; actions seen: ${[...seen].sort().join(', ')}`);
  assert.ok(steps >= runs * 6, `steps: ${steps}`);
});
