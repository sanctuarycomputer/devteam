// The page's one Back gate (lib/shell-pop.ts), the module src/instrumentation-client.ts names (apps-src@3):
// Next runs that file before it hydrates, so the gate's listener is added before Next's app router's, and
// Chrome runs window's listeners in the order they were added. The views register their popstate handlers
// with onPop and write history with replaceEntry; test/apps-dashboard-pop.test.mjs (G2d) keeps it so.
import { popGate, replaceEntry } from '../../lib/shell-pop';

const gate = popGate();
export const onPop = gate.onPop;
export { replaceEntry };

if (typeof window !== 'undefined') window.addEventListener('popstate', gate.run, true);
