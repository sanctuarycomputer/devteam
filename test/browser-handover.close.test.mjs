// kit-1207: browser-handover.close in seven parts over three files (browser-handover.close, .close.mid,
// .close.end), parts 1 and 2; the checks are test/lib/kit-1207-handover-close.mjs's.
// The browser handover's close (kit-67): what happens once the owner hands the browser back, and the
// repeated-site warning. Each check is the spec's
// (docs/devteam/project/tickets/kit-67-browser-handover/spec.md, home), named by its id. Every check
// needs Chrome and skips without canDrive; the mustRun guard fails the file instead on CI's Node 22+.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { closeFile, slices } from './lib/kit-1207-handover-close.mjs';
closeFile();

// CI's Node 22 and 24 jobs have Chrome: there the file must run, never skip.
const mustRun = !!process.env.CI && Number(process.versions.node.split('.')[0]) >= 22;
const skip = canDrive ? false : 'needs Chrome and Node 22+';
if (mustRun && !canDrive) test('Chrome is needed on CI\'s Node 22+', () => assert.fail('Chrome is needed on CI\'s Node 22+: this file must run there, not skip'));

test('the close on cA, cB, cC and cD, four chains at once (C17: every ledger validates after each check) (part 1 of 7: C23, C18, C24, C12, C13)', { skip, timeout: 280000, concurrency: 4 }, async (t) => { await slices(t, {'cA': ['C23'], 'cB': ['C18'], 'cC': ['C24'], 'cD': ['C12', 'C13']}); });
test('the close on cA, cB, cC and cD, four chains at once (C17: every ledger validates after each check) (part 2 of 7: C15, C20, W1, C21, KD11b, C19, T6-3, RF2, RL0, C14, KD1)', { skip, timeout: 280000, concurrency: 4 }, async (t) => { await slices(t, {'cA': ['C15', 'C20', 'W1', 'C21', 'KD11b'], 'cB': ['C19'], 'cC': ['T6-3', 'RF2', 'RL0'], 'cD': ['C14', 'KD1']}, { last: true }); });
