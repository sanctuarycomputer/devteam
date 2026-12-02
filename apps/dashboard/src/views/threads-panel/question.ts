// kit-1128: a question's view (kit-715, 36c3fc12): index.html's qt-question region, its view part, exported. The
// region's words part (qDoor, qBadge, qRiskAge, qAnswer) is lib/words-plain.ts's, between the same markers. Words
// reaches qvAskWords through its wire (an arrow that looks it up at call time); index.html's TL is
// threadsPanelState.TL.
import { threadsPanelState } from './state';
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

/* qt-question start */
// A question's own thread: the one whose subject is question:<qid>, the open one first (kit-97 keeps one per subject),
// else the newest resolved; null when it has none
export function qvThread(qid: Loose) {
  const all = (threadsPanelState.TL.threads || []).filter((t: Loose) => t.subject?.kind === 'item' && t.subject.ref === `question:${qid}`);
  return all.find((t: Loose) => t.status === 'open') ?? all.filter((t: Loose) => t.status === 'resolved').sort((a: Loose, b: Loose) => (b.resolved_at || '').localeCompare(a.resolved_at || ''))[0] ?? null;
}
// Ask about this's words: with the thread's own turns counted (a proposal, drawn as a turn, is not one)
export function qvAskWords(qid: Loose) {
  const n = qvThread(qid)?.turns?.length ?? 0;
  return n ? `Ask about this · ${n}` : 'Ask about this';
}
/* qt-question end */
