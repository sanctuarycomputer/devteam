// kit-1005: wires thread's two lib modules once, at load (kit-1003's and kit-1004's pattern): the state objects as
// the same objects, and each function wrapped in an arrow, so an import cycle can't hand a lib an unset binding (cast:
// their parameters are fixed, and a spread into them is TS2556, ruling m-20261128-054038815). index.tsx and client.tsx
// import this file.
import { tlDraftKey, wireThreadRules } from '../../lib/thread-rules';
import { wireThreadSend } from '../../lib/thread-send';
import { filesWords, moveAttach, putAttach, sendable, takeAttach } from '../attachments';
import { press } from '../data';
import { lsDel } from '../review';
import { tBytes, tLine, tPendId, tPendingTurn, tWhere } from '../threads-core';
import { threadsCoreState } from '../threads-core/state';
import { qvRef, tHad, tlEl, tlRefresh, tlRelay } from '../threads-panel';
import { threadsPanelState } from '../threads-panel/state';
import { viewerState } from '../viewer/state';
import { esc } from '../shell';
import { words } from '../words';
import { tAnswering, tlChip, tlChipBack, tlChipHeld, tlChipMove, tlChipSent } from '../thread-parts/answer-chip';
import { headU, uDrop } from '../thread-parts/links';
import { wireSessionLine } from '../thread-parts/session-line';
import { wireSubjectHead } from '../thread-parts/subject-card';
import { tlTyping } from './bar';
import { threadState } from './state';
import { tlBytes, tlDraftSet, tlDraw, tsFrame } from './thread';
import { tClientId, tShown, tTooLong } from '../viewer/notes';
// `Loose` is `any`: index.html's values have no declared types.
type Loose = any;

wireThreadRules({
  threadsPanelState,
  threadState,
  viewerState,
});
wireThreadSend({
  filesWords: (...a: Loose[]) => (filesWords as Loose)(...a),
  lsDel: (...a: Loose[]) => (lsDel as Loose)(...a),
  moveAttach: (...a: Loose[]) => (moveAttach as Loose)(...a),
  press: (...a: Loose[]) => (press as Loose)(...a),
  putAttach: (...a: Loose[]) => (putAttach as Loose)(...a),
  sendable: (...a: Loose[]) => (sendable as Loose)(...a),
  takeAttach: (...a: Loose[]) => (takeAttach as Loose)(...a),
  tBytes: (...a: Loose[]) => (tBytes as Loose)(...a),
  tHad: (...a: Loose[]) => (tHad as Loose)(...a),
  threadsCoreState,
  threadsPanelState,
  threadState,
  tlBytes: (...a: Loose[]) => (tlBytes as Loose)(...a),
  tlDraftKey: (...a: Loose[]) => (tlDraftKey as Loose)(...a),
  tlDraftSet: (...a: Loose[]) => (tlDraftSet as Loose)(...a),
  tlDraw: (...a: Loose[]) => (tlDraw as Loose)(...a),
  tlEl: (...a: Loose[]) => (tlEl as Loose)(...a),
  tLine: (...a: Loose[]) => (tLine as Loose)(...a),
  tlRefresh: (...a: Loose[]) => (tlRefresh as Loose)(...a),
  tlRelay: (...a: Loose[]) => (tlRelay as Loose)(...a),
  tPendId: (...a: Loose[]) => (tPendId as Loose)(...a),
  tPendingTurn: (...a: Loose[]) => (tPendingTurn as Loose)(...a),
  tsFrame: (...a: Loose[]) => (tsFrame as Loose)(...a),
  viewerState,
  // kit-1128: kit-715's adopt, beside a question's view's i
  qvRef: (...a: Loose[]) => (qvRef as Loose)(...a),
  // kit-1758: the Send's own words and id, and thread-parts' stubs
  tShown: (...a: Loose[]) => (tShown as Loose)(...a),
  tClientId: (...a: Loose[]) => (tClientId as Loose)(...a),
  tTooLong: (...a: Loose[]) => (tTooLong as Loose)(...a),
  tlChip: (...a: Loose[]) => (tlChip as Loose)(...a),
  tAnswering: (...a: Loose[]) => (tAnswering as Loose)(...a),
  tlChipHeld: (...a: Loose[]) => (tlChipHeld as Loose)(...a),
  tlChipMove: (...a: Loose[]) => (tlChipMove as Loose)(...a),
  tlChipBack: (...a: Loose[]) => (tlChipBack as Loose)(...a),
  tlChipSent: (...a: Loose[]) => (tlChipSent as Loose)(...a),
  headU: (...a: Loose[]) => (headU as Loose)(...a),
  uDrop: (...a: Loose[]) => (uDrop as Loose)(...a),
});
wireSessionLine({ tlTyping: (...a: Loose[]) => (tlTyping as Loose)(...a) });
// kit-1758: what the thread's head needs while the subject card is a stub (views/thread-parts/subject-card.ts)
wireSubjectHead({
  esc: (...a: Loose[]) => (esc as Loose)(...a),
  words: (...a: Loose[]) => (words as Loose)(...a),
  tWhere: (...a: Loose[]) => (tWhere as Loose)(...a),
});
