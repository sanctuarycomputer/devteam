// kit-600: the fold test's project, on wait-trace's fixture: a log of 20,000 lines and more, a retro
// due (work started on 2026-01-01, no retro yet), a recurring check on main that ran in its slot, and
// open messages to the supervisor dated in January, so what `messages` prints of them is the same on
// every run (expected-*.{json,txt} beside this file, printed by the kit at main before kit-600).
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { line, write } from '../../lib/kit.mjs';
import { TICKET, fixture } from '../../lib/wait-trace.mjs';
import { cliRead } from '../../lib/cli-source.mjs';

export const FILLER = 20000;
export const YN = JSON.stringify([{ label: 'Yes' }, { label: 'No' }]);
// the fold trace's lines (DEVTEAM_TEST_FOLD_TRACE), none while the file isn't there
export const folds = (file) => { try { return cliRead(fs.readFileSync, fs, file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const HERE = path.dirname(new URL(import.meta.url).pathname);
const at = (ms) => new Date(Date.parse('2026-01-01T00:00:00.000Z') + ms).toISOString();
const stamp = (iso) => `${iso.slice(0, 10).replace(/-/g, '')}-${iso.slice(11, 23).replace(/[:.]/g, '')}`;

// the open messages (and one info, which --open leaves out), from the ticket's worker, in January
export const OLD_MESSAGES = [
  ['blocked', 'blocked on the fixture'],
  ['review-request', 'spec ready for review'],
  ['info', 'an info line, never open'],
  ['design-change', 'a file outside touches'],
];

export function foldFixture(name) {
  const X = fixture(name);
  const { F } = X;
  const g = (args) => execFileSync('git', args, { cwd: F.old, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  // an open message wakes no wait again (owed_message_minutes 0), so January's stay quiet; a 1d check on main
  const sf = path.join(F.old, 'docs/devteam/project/settings.md');
  fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"gates": {', '"owed_message_minutes": 0, "gates": {'));
  write(path.join(F.old, 'docs/devteam/project/recurring.json'), `${JSON.stringify({ ci: { kind: 'check', title: 'A check', what: 'runs on a schedule', every: '1d', run: 'true' } }, null, 2)}\n`);
  g(['add', '-A']);
  const back = new Date(Date.now() - 3 * 86400000).toISOString();
  execFileSync('git', ['commit', '-qm', 'main: settings and a check'], { cwd: F.old, stdio: 'ignore', env: { ...process.env, GIT_COMMITTER_DATE: back, GIT_AUTHOR_DATE: back } });
  g(['push', '-q', 'origin', 'main']);
  g(['fetch', '-q', 'origin']);
  const logDir = path.join(F.old, 'docs/devteam/run/log');
  // the ticket's January: its first phase, then its messages, before what fixture() wrote now
  const tf = path.join(logDir, `${TICKET}.jsonl`);
  const jan = [line({ id: `h-${stamp(at(0))}-${TICKET}`, type: 'phase', op: 'new', at: at(0), by: TICKET, from: null, to: 'starting' })];
  OLD_MESSAGES.forEach(([kind, text], i) => {
    const t = at(86400000 * (i + 1));
    jan.push(line({ id: `m-${stamp(t)}-${TICKET}`, type: 'message', op: 'new', at: t, by: TICKET, to: 'supervisor', kind, text, re: null, sha: null, ticket: TICKET }));
  });
  fs.writeFileSync(tf, jan.join('') + cliRead(fs.readFileSync, fs, tf, 'utf8'));
  // the bulk: the supervisor's notes, a tenth of a second apart on 2026-01-10
  const filler = [];
  for (let i = 0; i < FILLER; i++) {
    const t = at(9 * 86400000 + i * 100);
    filler.push(line({ id: `o-${stamp(t)}-supervisor`, type: 'observation', op: 'new', at: t, by: 'supervisor', subject: 'web', kind: 'note', detail: `filler ${i}`, severity: 1, valence: 0 }));
  }
  fs.writeFileSync(path.join(logDir, 'supervisor-2026-01.jsonl'), filler.join(''));
  // the check ran in its slot just now, so none is due while the waits run
  const env = { ...F.env({ DEVTEAM_ROLE: 'supervisor' }) };
  delete env.DEVTEAM_TICKET;
  const kit = (args, extra = {}) => { const r = spawnSync(process.execPath, [X.DT, ...args], { cwd: F.old, env: { ...env, ...extra }, encoding: 'utf8' }); return { status: r.status, out: r.stdout, err: r.stderr }; };
  const due = JSON.parse(kit(['recurring', 'due', '--json']).out);
  const slot = due.checks[0].slot;
  const t = new Date().toISOString();
  fs.appendFileSync(path.join(logDir, `supervisor-${t.slice(0, 7)}.jsonl`), line({ id: `o-${stamp(t)}-supervisor`, type: 'observation', op: 'new', at: t, by: 'supervisor', source: 'recurring', kind: 'recurring-run', subject: 'recurring:ci', detector: 'recurring', detail: 'ci: pass', severity: 0, valence: 0, source_key: `recurring:ci:${slot}:fixture`, run: { status: 'pass', slot, seconds: 0 } }));
  // the due retro's draft, in hand before any wait: a wait still starts `retro --auto` while it is due,
  // which then writes nothing (a retro is in hand)
  const drafted = kit(['retro', '--auto']);
  if (!/drafted and pushed/.test(drafted.out)) throw new Error(`retro --auto: ${drafted.out}${drafted.err}`);
  // January's open message and the due retro are stalled moves: acked, so the waits start quiet
  const highs = () => JSON.parse(kit(['metrics', '--json']).out).findings.filter((f) => f.severity === 'high');
  const by = new Date(Date.now() + 5 * 86400000).toISOString();
  // an ack moves a stalled move on to its next step, which is a stalled move of its own: a few rounds
  let left = highs();
  for (let round = 0; round < 4 && left.length; round++) {
    for (const f of left) F.sup(['ack', f.kind, f.subject, '--reason', 'test', ...(f.kind === 'move-stalled' ? ['--next', 'the test ends', '--by', by] : [])]);
    left = highs();
  }
  if (left.length) throw new Error(`high findings still open: ${JSON.stringify(left)}`);
  const lines = fs.readdirSync(logDir).filter((f) => f.endsWith('.jsonl')).reduce((n, f) => n + cliRead(fs.readFileSync, fs, path.join(logDir, f), 'utf8').split('\n').filter(Boolean).length, 0);
  return { ...X, kit, lines, logDir };
}
