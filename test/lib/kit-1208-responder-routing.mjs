// kit-1208: what test/responder-routing*.test.mjs's parts share beyond test/lib/responder-routing.mjs: each part's
// start (its own F.up() fixture, as the one test began) and the findings section's helpers the answering part reads too.
import { fixture, helpers } from './responder-routing.mjs';

export function start(t) {
  const F = fixture('responder-routing');
  t.after(() => F.done());
  F.up();
  return { F, ...helpers(F, t) };
}

export function findings(F) {
  // the supervisor's thread ask as the kit would have written it agoMs ago: the question, and its turn
  const inboxQuestion = (T, agoMs) => {
    const Q = F.hand('supervisor', { type: 'question', kind: 'decision', question: 'Which colour?', goal: F.goal, thread: T, stake: 1, urgency: 1 }, agoMs);
    F.writerTurn('supervisor', T, agoMs, { question: Q });
    return Q;
  };
  const overdueIn = (T) => F.metrics().find((f) => f.kind === 'responder-overdue' && f.subject === T);
  return { inboxQuestion, overdueIn };
}
