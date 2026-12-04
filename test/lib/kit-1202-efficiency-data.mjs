// kit-1202: what efficiency-data's test files share; each importer is its own process and gets its own copy.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, json, line, write } from './kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const HOUR = 3600000, DAY = 24 * HOUR, WEEK = 7 * DAY;
const mondayOf = (ms) => { const d = new Date(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - ((d.getUTCDay() + 6) % 7) * DAY; };
const stamp = (ms) => { const s = new Date(ms).toISOString(); return `${s.slice(0, 10).replace(/-/g, '')}-${s.slice(11, 23).replace(/[:.]/g, '')}`; };

// A project with helpers that put each event at a time the case picks. Week k is 0 (oldest) to 11
// (this week); ticket i's merge in week k is mergeAt(k, i): a Thursday hour in an earlier week, and
// for this week a whole second between Monday 00:00 and now, so nothing lands in the future.
function effFixture(name) {
  const F = fleetFixture(name);
  const { old, ok, g } = F;
  const thisMonday = mondayOf(Date.now());
  const span = Date.now() - thisMonday;
  const weekStart = (k) => thisMonday - (11 - k) * WEEK;
  const mergeAt = (k, i) => (k < 11 ? weekStart(k) + 3 * DAY + i * HOUR : thisMonday + Math.floor((span * (0.5 + 0.01 * i)) / 1000) * 1000);
  const logDir = path.join(old, 'docs/devteam/run/log');
  let n = 0;
  const PREFIX = { phase: 'h', spend: 's', observation: 'o', act: 'a' };
  const hand = (by, o, atMs) => {
    const id = o.id ?? `${PREFIX[o.type]}-${stamp(atMs + n++)}-${by}`;
    const file = ['owner', 'supervisor'].includes(by) ? `${by}-${new Date(atMs).toISOString().slice(0, 7)}.jsonl` : `${by}.jsonl`;
    fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(path.join(logDir, file), line({ op: 'new', ...o, id, at: new Date(atMs).toISOString(), by }));
    return id;
  };
  const addTicket = (id, size = 'S', risk = 'normal') => ok(old, ['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'eff', component: 'eff', kind: 'build', size, risk, serves: ['EFF-S1'], depends_on: [], touches: ['src/**'], done_when: ['the src test passes in CI'] })], SUP);
  ok(old, ['feature', 'add', 'eff', '--json', JSON.stringify({ title: 'Eff', goals: ['g-20260101-000000000-supervisor'], stories: [{ id: 'EFF-S1', text: 'it works', release: 'v1.0.0' }] })], SUP);
  const phase = (id, to, atMs) => hand(id, { type: 'phase', from: null, to }, atMs);
  const spend = (id, { role = 'worker', phase: ph = 'build', usd, input = 0, output = 0, cache_read = 0, cache_write = 0, model = 'claude-opus-5-5', atMs }) =>
    hand('supervisor', { type: 'spend', who: id, role, phase: ph, through: new Date(atMs).toISOString(), usd, input_tokens: input, output_tokens: output, cache_read_tokens: cache_read, cache_write_tokens: cache_write, by_model: { [model]: { usd, output_tokens: output } } }, atMs);
  // a merge is a commit on main whose subject starts "<id>:", dated atMs (mergedAt reads its committer date)
  const merges = [];
  const merge = (id, atMs) => merges.push([id, atMs]);
  const reviewFile = (id, name, verdict) => write(path.join(old, 'docs/devteam/project/tickets', id, 'reviews', name), `- Reviewer: r\n\n| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n${verdict ? `\nVerdict: ${verdict} ${'a'.repeat(40)}\n` : ''}`);
  // one ticket, merged in week k as the i-th of the week, with its phase line `hours` before the merge
  // and its spend lines just before the merge (in the merge's week)
  const shipped = (id, k, i, { size = 'S', risk = 'normal', hours = 1, spends = [] } = {}) => {
    addTicket(id, size, risk);
    const m = mergeAt(k, i);
    phase(id, 'build', m - hours * HOUR);
    for (const s of spends) spend(id, { ...s, atMs: m - (k < 11 ? 60000 : Math.max(1000, Math.floor(span / 1000))) });
    merge(id, m);
    return m;
  };
  const land = () => {
    for (const [id, at] of merges.sort((a, b) => a[1] - b[1])) {
      const date = new Date(at).toISOString();
      execFileSync('git', ['commit', '-q', '--allow-empty', '-m', `${id}: work`], { cwd: old, env: { ...process.env, GIT_COMMITTER_DATE: date, GIT_AUTHOR_DATE: date } });
    }
    merges.length = 0;
    g(['push', '-q', 'origin', 'main'], old);
  };
  const data = (env = {}) => json(ok(old, ['dashboard-data'], env));
  return { ...F, thisMonday, span, weekStart, mergeAt, hand, addTicket, phase, spend, merge, reviewFile, shipped, land, data };
}
// the fixture's weeks still are the kit's: a run that crossed Monday 00:00 UTC since the fixture
// was built, or one built in the first minutes of a week, can't check this week's answers
const weekMoved = (E, eff) => eff.weeks[11].starts_at !== new Date(E.thisMonday).toISOString();
const tooEarly = (E) => E.span < 10 * 60000;

export { DAY, effFixture, HOUR, tooEarly, weekMoved };
