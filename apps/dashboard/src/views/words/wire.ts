// kit-990: wires words's lib once (spec, The view): the real state objects, so the lib and every other view read
// one value, and the 19 functions words's lines call from outside them. Wiring is assignment, not work: no fetch,
// poll, socket or listener. Another view's function is passed as an arrow that looks it up at call time, so an
// import cycle can't hand the lib a binding not yet set; until that view is ported its stub throws
// `not ported: <view>`. index.tsx and client.tsx both import this module, so the lib is wired on the server's
// prerender and in the browser before any view calls it.
import { choicesOf, tlink, wireWords } from '../../lib/words-plain';
import { copyLinkButton, permalinkHead, permalinkPrefixes } from '../../lib/copy-link';
import { wireQuestionDetail } from '../../lib/question-detail';
import { plannerAsked, plannerOfQ, talkPlanner } from '../thread-parts/answer-chip';
import { qHasSubject, sjCard, wireSubjectCard } from '../thread-parts/subject-card';
import { ATTACH } from '../attachments/pills';
import { shell } from '../shell/state';
import { wordsState } from './state';
import { attachmentsState } from '../attachments/state';
import { dataState } from '../data/state';
import { esc, subj } from '../../lib/shell-page';
import { ownerLesson } from '../../lib/data-inbox';
import { chipsHtml, compoundBox, dropBox, isFilled, qcardOf } from '../attachments';
import { previewHere, previewLinkHtml } from '../library';
import { focusBack, focusMark, peekOf } from '../peeks';
import { reviewCard } from '../review';
import { NEXT_ID } from '../overview';
import { artViewer, pvViewer } from '../viewer';
import { qvAskWords } from '../threads-panel';
import { thAgo } from '../../lib/threads-panel-rules';

// `Loose` is `any`: the stubs take unknown[] and the ported views' own types differ; the lib's seams are untyped
type Loose = any;

wireWords({
  shell,
  wordsState,
  attachmentsState,
  dataState,
  esc,
  subj,
  ownerLesson,
  dropBox: (...a: Loose[]) => dropBox(...a),
  compoundBox: (...a: Loose[]) => compoundBox(...a),
  chipsHtml: (...a: Loose[]) => chipsHtml(...a),
  isFilled: (...a: Loose[]) => isFilled(...a),
  qcardOf: (...a: Loose[]) => qcardOf(...a),
  previewHere: (...a: Loose[]) => previewHere(...a),
  previewLinkHtml: (...a: Loose[]) => previewLinkHtml(...a),
  focusMark: (...a: Loose[]) => focusMark(...a),
  focusBack: (...a: Loose[]) => focusBack(...a),
  peekOf: (...a: Loose[]) => peekOf(...a),
  reviewCard: (...a: Loose[]) => reviewCard(...a),
  NEXT_ID: (...a: Loose[]) => NEXT_ID(...a),
  artViewer: (...a: Loose[]) => artViewer(...a),
  pvViewer: (...a: Loose[]) => pvViewer(...a),
  // kit-1128: kit-715's question view
  qvAskWords: (...a: Parameters<typeof qvAskWords>) => qvAskWords(...a),
  thAgo,
  // kit-1759: page-parts@1's (each a stub until its port fills it) and the files each box holds, its map read at
  // call time: pills.ts is in an import cycle with this module, so its ATTACH isn't set yet when this runs
  ATTACH: { get: (key: string) => ATTACH.get(key) },
  copyLinkButton,
  permalinkPrefixes,
  permalinkHead,
  qHasSubject,
  sjCard,
  plannerAsked,
  plannerOfQ,
  talkPlanner,
});
// kit-1759: the two stubs that read the page's own words: today's subject line, and what an answer sends
wireSubjectCard({ esc, tlink, data: () => shell.DATA });
wireQuestionDetail({ choicesOf, shell, wordsState });
