// kit-1207: browser-handover.close in seven parts over three files (browser-handover.close, .close.mid,
// .close.end), parts 5, 6 and 7; the checks are test/lib/kit-1207-handover-close.mjs's.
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

test('the close on cA, cB, cC and cD, four chains at once (C17: every ledger validates after each check) (part 5 of 7: KD5, KD6)', { skip, timeout: 280000, concurrency: 4 }, async (t) => { await slices(t, {'cA': ['KD5'], 'cB': ['KD6']}); });
test('the close on cA, cB, cC and cD, four chains at once (C17: every ledger validates after each check) (part 6 of 7: PC3, KD8, KD8b)', { skip, timeout: 280000, concurrency: 4 }, async (t) => { await slices(t, {'cB': ['PC3'], 'cC': ['KD8', 'KD8b']}); });
test('the close on cA, cB, cC and cD, four chains at once (C17: every ledger validates after each check) (part 7 of 7: KD3, KD4, KD9, KD10, KD11, T4-2, RL3)', { skip, timeout: 280000, concurrency: 4 }, async (t) => { await slices(t, {'cA': ['KD3', 'KD4', 'KD9', 'KD10', 'KD11'], 'cB': ['T4-2'], 'cC': ['RL3']}, { last: true }); });
