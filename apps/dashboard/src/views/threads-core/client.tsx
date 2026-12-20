'use client';
// kit-1003: threads-core's client code (spec, The view). Its top level runs once when its chunk loads in the
// browser and registers threads-core's 9 COMPAT globals, each the lib's own function. expose() registers nothing
// on the server. ThreadsCoreClient renders nothing: threads-core has no markup of its own in index.html.
import { expose } from '../../shared/compat';
import * as C from '../../lib/threads-core-rules';
import './wire';
import { tPins } from '../../lib/threads-core-rules';
import { TH_MARK } from '../../lib/threads-panel-rules';

expose('tCardState', C.tCardState);
expose('tFrameOn', C.tFrameOn);
expose('tKey', C.tKey);
expose('tLensMessage', C.tLensMessage);
expose('tOverlay', C.tOverlay);
expose('tPendingThread', C.tPendingThread);
expose('tPlace', C.tPlace);
expose('tSubjectAt', C.tSubjectAt);
expose('tWhere', C.tWhere);

export default function ThreadsCoreClient(): null {
  return null;
}
// index.html's `function tPins` (:10049), read by test/dashboard-threads-sidebar.test.mjs
expose('tPins', tPins as never);
// kit-1782: index.html's top-level `const T_LENS_SAYS` and `const TH_MARK` (the libs' own), read by
// test/artifact-pages.test.mjs and test/artifact-handover-reminder.card.test.mjs; a const's assignment throws
if (typeof window !== 'undefined') Object.defineProperty(window, 'T_LENS_SAYS', { get: () => C.T_LENS_SAYS, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });
if (typeof window !== 'undefined') Object.defineProperty(window, 'TH_MARK', { get: () => TH_MARK, set: () => { throw new TypeError('Assignment to constant variable.'); }, configurable: false });
