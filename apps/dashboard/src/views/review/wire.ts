// kit-999: wires review's two libs once (spec, The view): the real state objects, so the libs and every other view
// read one value, and the 30 functions review's lines call from outside them. Wiring is assignment, not work: no
// fetch, poll, socket or listener (client.tsx adds the listeners, in an effect). Another view's function is passed
// as an arrow that looks it up at call time, so an import cycle can't hand a lib a binding not yet set; until that
// view is ported its stub throws `not ported: <view>`. index.tsx and client.tsx both import this module, so the
// libs are wired on the server's prerender and in the browser before any view calls them.
import { sha256Js, wireBridge } from '../../lib/review-bridge';
import { onBridge, renderReviewPreview, wireReview } from '../../lib/review-page';
import { shell } from '../shell/state';
import { reviewState } from './state';
import { peeksState } from '../peeks/state';
import { viewerState } from '../viewer/state';
import { goalsState } from '../goals/state';
import { wordsState } from '../words/state';
import { $ } from '../shell/page';
import { empty, esc, subj } from '../../lib/shell-page';
import { rankRow } from '../../lib/words-plain';
import { cardHead, linkOf, nextChip, nextTime, qblock, qinline, qplain, rankWhy, tlink, when, who, words } from '../words';
import { answerPress, cardFields, press, putBackCard, reportFailure } from '../data';
import { compoundBox, markAnswered, seenHash, sendable } from '../attachments';
import { Q_WORDS_MAX, qTooLong } from '../../lib/question-detail';
import { peekHide } from '../peeks';
import { openFile } from '../peek-kinds';
import { qAnswer, qRiskAge, qSubject } from '../words';
import { flash, unflash } from '../../shared/flash/flash';

// each other view's function goes as an arrow typed by that function's own parameters, which spreads its args whole

wireBridge({ reviewState, renderReviewPreview, onBridge });

wireReview({
  shell,
  reviewState,
  peeksState,
  viewerState,
  goalsState,
  wordsState,
  $: (...a: Parameters<typeof $>) => $(...a),
  esc,
  subj,
  empty,
  cardHead: (...a: Parameters<typeof cardHead>) => cardHead(...a),
  nextChip: (...a: Parameters<typeof nextChip>) => nextChip(...a),
  nextTime: (...a: Parameters<typeof nextTime>) => nextTime(...a),
  rankWhy: (...a: Parameters<typeof rankWhy>) => rankWhy(...a),
  tlink: (...a: Parameters<typeof tlink>) => tlink(...a),
  when: (...a: Parameters<typeof when>) => when(...a),
  who: (...a: Parameters<typeof who>) => who(...a),
  words: (...a: Parameters<typeof words>) => words(...a),
  qplain: (...a: Parameters<typeof qplain>) => qplain(...a),
  qinline: (...a: Parameters<typeof qinline>) => qinline(...a),
  qblock: (...a: Parameters<typeof qblock>) => qblock(...a),
  linkOf: (...a: Parameters<typeof linkOf>) => linkOf(...a),
  rankRow,
  press: (...a: Parameters<typeof press>) => press(...a),
  cardFields: (...a: Parameters<typeof cardFields>) => cardFields(...a),
  putBackCard: (...a: Parameters<typeof putBackCard>) => putBackCard(...a),
  answerPress: (...a: Parameters<typeof answerPress>) => answerPress(...a),
  markAnswered: (...a: Parameters<typeof markAnswered>) => markAnswered(...a),
  seenHash: (...a: Parameters<typeof seenHash>) => seenHash(...a),
  peekHide: (...a: Parameters<typeof peekHide>) => peekHide(...a),
  openFile: (...a: Parameters<typeof openFile>) => openFile(...a),
  sha256Js,
  compoundBox: (...a: Parameters<typeof compoundBox>) => compoundBox(...a),
  // kit-1128: kit-715's question view, its words part
  qSubject: (...a: Parameters<typeof qSubject>) => qSubject(...a),
  qRiskAge: (...a: Parameters<typeof qRiskAge>) => qRiskAge(...a),
  qAnswer: (...a: Parameters<typeof qAnswer>) => qAnswer(...a),
  // kit-1539: kit-735's review messages are flash@1's; toast is looked up on window at call time, as index.html's
  // one script calls its global toast, so a test's wrap of window.toast sees the call (kit-1103's rule)
  flash,
  unflash,
  toast: (...a: unknown[]) => (window as unknown as { toast: (...b: unknown[]) => unknown }).toast(...a),
  // kit-1759: #967's limit on the note and its words (real), and #928's files sent with it
  Q_WORDS_MAX,
  qTooLong,
  sendable: (...a: Parameters<typeof sendable>) => sendable(...a),
  // kit-1706: a draft that stops saving is reported for the operator
  reportFailure: (...a: Parameters<typeof reportFailure>) => reportFailure(...a),
});
