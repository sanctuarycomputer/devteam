'use client';
// kit-990: words's client code (spec, The view). Its top level runs once when its chunk loads in the browser and
// registers words's 5 COMPAT globals, each the lib's own function: window.when shadows EventTarget.prototype.when,
// which the window only inherits. expose() registers nothing on the server. WordsClient renders nothing: words has
// no markup of its own in index.html.
import { expose } from '../../shared/compat';
import * as W from '../../lib/words-plain';
import './wire';
import { wordsState } from './state';
import { choicesOf } from '../../lib/words-plain';

expose('artNameLink', W.artNameLink);
expose('norm', W.norm);
expose('questionCard', W.questionCard);
expose('when', W.when);
expose('words', W.words);

export default function WordsClient(): null {
  return null;
}
// index.html's `function choicesOf` (:3264), read by test/goal-approval-choices.test.mjs
expose('choicesOf', choicesOf as never);
// kit-1128: index.html's `function qSubject` (its qt-subject region, kit-715), a carry-over: test/question-thread.test.mjs:144 calls it in the page
expose('qSubject', W.qSubject);
// index.html's top-level `const picks` (index.html:3380), read by test/dashboard.goals.test.mjs; a const's assignment throws
if (typeof window !== 'undefined') Object.defineProperty(window, 'picks', { get: () => wordsState.picks, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });
// kit-1675: index.html's top-level `const SECRET_DRAFTS` (:5688), a carry-over test/flash-dashboard-load.test.mjs's R2 sets in the page; a const's assignment throws
if (typeof window !== 'undefined') Object.defineProperty(window, 'SECRET_DRAFTS', { get: () => wordsState.SECRET_DRAFTS, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });
// index.html's top-level `const KIND_ICON` (index.html:3516), read by test/dashboard-question-peek.test.mjs; a const's assignment throws
if (typeof window !== 'undefined') Object.defineProperty(window, 'KIND_ICON', { get: () => wordsState.KIND_ICON, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });
// kit-1664: carry-overs test/flash-not-saved.test.mjs's press-held subtests read in the page (kit-1650): index.html's
// `function oaPaint` (assigned by the test: views/peeks/wire.ts calls it through window, so the wrap sees the call) and
// its top-level `const OA_PEEKS`; a const's assignment throws
expose('oaPaint', W.oaPaint);
if (typeof window !== 'undefined') Object.defineProperty(window, 'OA_PEEKS', { get: () => wordsState.OA_PEEKS, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });
