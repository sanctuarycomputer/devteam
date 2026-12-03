// kit-998: a goal's peek sections and Upkeep's (index.html's peek-kinds lines 5932-6151): the goal-peek block (its
// markers kept; the import-free job helpers are lib/peek-kinds-jobs.ts), Upkeep's peek, a job's and a built-in's.
import { REC_RESULT, recEvery, recKind, recTook, recWord } from '../../lib/peek-kinds-jobs';
import { badgeHtml } from '../../shared/ui/badge';
import { cardHtml } from '../../shared/ui/card';
import { loadingHtml } from '../../shared/ui/loading';
import { peekSectionHtml } from '../../shared/ui/peek-section';
import { timelineHtml } from '../../shared/ui/timeline';
import { bindPageTables, pageTable } from '../autonomy';
import { sevBadge } from '../board';
import { goalStepsOf, heartbeatDays } from '../goals';
import { lineChart } from '../loop';
import { attrRow, attrs, designBlock, drawerFor, fetchPeek, fmtDay, howItChanges, notFound, peekKey, peekOf, progressBlock, psect, redraw, showDrawer } from '../peeks';
import { peeksState } from '../peeks/state';
import { holdState } from '../review';
import { reviewState } from '../review/state';
import { empty, esc, heartbeat, props } from '../shell';
import { $ } from '../shell/page';
import { shell } from '../shell/state';
import { authorityWords, dlink, linkify, qlink, tlink, when } from '../words';
import { peekKindsState } from './state';
// `Loose` is `any`: index.html's values have no declared types. A cast `(x as Loose)` or a `!` is a type only (SWC
// strips it; spec A4). Many are there because another view's stub returns `never`: the compiler reads the code
// after a call into one as unreachable and types its names `never`. That view's port makes them unneeded.
type Loose = any;


/* goal-peek start */
// The section cards under a goal's properties, and under Upkeep's (kit-90 spec §5): GOAL_PEEK names them
// in order, GOAL_PEEK_SECTIONS[id](g, ctx) draws each (a section card, or '' when it has nothing). The goal's
// History stays last, outside this block. recurring-upkeep (kit-166) adds Jobs, Built in and Proposed jobs to
// upkeep by editing only this block. ctx: what openGoal worked out (s, R, p, feats, items, readings, marks, unit,
// problems, calls); for Upkeep, { u, days }.
export const GOAL_PEEK = {
  goal: ['steps', 'readings', 'tldr', 'problems', 'decisions', 'progress'],
  upkeep: ['heartbeat', 'chores', 'jobs', 'builtin', 'proposals'],
};
// kit-166: Upkeep's jobs, from /api/data's upkeep.recurring (C5: entries, builtin, proposals; null before kit-168
// serves it), read by Upkeep's sections and Computed rows here and by the job and built-in peeks (openJob,
// openBuiltin). Every word the owner reads says job; the kit's name for them (recurring) is only in ids and hashes.
export const recData = () => { const r = typeof shell.DATA === 'undefined' ? null : (shell.DATA as Loose)?.upkeep?.recurring; return r && typeof r === 'object' && !Array.isArray(r) ? r : null; };
export const recList = (k: Loose) => { const v = recData()?.[k]; return Array.isArray(v) ? v.filter((x: Loose) => x && typeof x === 'object') : []; };
// a job's row in upkeep.recurring.entries, by name: what Next, Fails in a row, the held state and the signals are read from
export const recRow = (name: Loose) => recList('entries').find((e: Loose) => e.name === name) ?? null;
// a built-in duty's Next: when it is due (next_due, else the older next_at), and a badge once it is due or
// overdue, so a duty nothing forces still shows how late it is in Upkeep's Built in table
export const recBuiltinNext = (b: Loose) => {
  const at = b.next_due ?? b.next_at;
  const n = Number(b.overdue_days);
  const badge = b.state === 'overdue' && Number.isFinite(n) ? ` <span class="badge high">overdue ${n} day${n === 1 ? '' : 's'}</span>` : b.state === 'due' ? ' <span class="badge medium">due</span>' : '';
  return `${esc(at ? when(at) : '')}${badge}`;
};
export const recResult = (st: Loose) => { const [w, tone] = recWord(REC_RESULT, st) ?? [String(st ?? ''), '']; return `<span class="badge${tone ? ` ${tone}` : ''}">${esc(w)}</span>`; };
// Next: a chore waits while a fleet move holds Upkeep (drained or parked) (its row's state is held); a check never waits
export const recNext = (row: Loose) => (!row ? '' : row.kind === 'chore' && row.state === 'held' ? 'waits for Upkeep' : row.next_at ? when(row.next_at) : '');
export const recLast = (last: Loose) => (last ? `${recResult(last.status)} ${esc(last.at ? when(last.at) : '')}` : 'not run yet');
// the drawer's record tables bound once a draw (one REC_BIND on AFTER, however many tables): a header sorts and
// redraws the peek, a row opens its record
export const REC_BIND = () => bindPageTables($('drawer-body'), redraw);
export const recBind = () => { if (!peeksState.AFTER.includes(REC_BIND)) peeksState.AFTER.push(REC_BIND); };
// an open question, or a Yes not landed yet; an answered No lands nothing and is not listed
export const recProposals = () => recList('proposals').filter((x: Loose) => Object.hasOwn(peekKindsState.REC_PROPOSAL, x.status));
// Upkeep's Computed rows: Jobs and Proposed jobs, each only when it has any
export const upkeepJobsComputed = () => {
  if (!recData()) return [];
  const es = recList('entries'), ps = recProposals();
  const n = (states: Loose) => es.filter((e: Loose) => states.includes(e.state)).length;
  const out = [];
  if (es.length) out.push(['Jobs', esc(`${es.length} registered · ${n(['failing'])} failing · ${n(['due', 'overdue'])} due`), peeksState.KEY_TIPS.Jobs]);
  if (ps.length) {
    const k = (st: Loose) => ps.filter((x: Loose) => x.status === st).length;
    out.push(['Proposed jobs', esc([[k('open'), 'waiting on you'], [k('registering'), 'being registered'], [k('stopping'), 'being stopped']].filter(([c]: Loose) => c).map(([c, w]: Loose) => `${c} ${w}`).join(' · ')), peeksState.KEY_TIPS['Proposed jobs']]);
  }
  return out;
};
// each card names its id (data-gp), so the order can be read off the page
export const gpCard = (id: Loose, html: Loose) => String(html || '').replace(/<div class="card psect"/g, `<div class="card psect" data-gp="${id}"`);
export const GOAL_PEEK_SECTIONS: Record<string, (g: Loose, c: Loose) => string> = {
  steps: (g, c) => { const bar = goalStepsOf(g, c.s, c.R); return bar || c.s.next ? peekSectionHtml({ title: 'Steps', html: `${bar}${c.s.next ? `<p class="goal-next measure">${c.s.next}</p>` : ''}`, data: { gp: 'steps' } }) : ''; },
  readings: (g, c) => peekSectionHtml({ title: 'Readings', html: c.readings.length ? lineChart([{ name: g.measure?.description || 'the measure', points: c.readings }], { marks: c.marks, unit: c.unit }) : empty('None'), data: { gp: 'readings' } }),
  tldr: (g, c) => gpCard('tldr', designBlock(c.p?.design)),
  problems: (g, c) => (c.problems.length ? peekSectionHtml({ title: 'Problems that threaten it', html: c.problems.map((x: Loose) => cardHtml({ small: true, html: `${badgeHtml({ tone: sevBadge(x.severity), html: `sev ${esc(x.severity)}` })} <a class="linkish" href="#problem/${encodeURIComponent(x.id)}">${esc(x.title)}</a> <span class="muted">· ${esc(x.status)}${x.realized ? '' : ' · a risk'}</span>` })).join(''), data: { gp: 'problems' } }) : ''),
  decisions: (g, c) => (c.calls.length ? peekSectionHtml({ title: 'Decisions and acts', html: timelineHtml({ html: c.calls.slice(0, 30).map((x: Loose) => `<li class="act"><time>${esc(when(x.at))}</time>${x.kind === 'decision' ? dlink(x.id, x.what) : `<a class="linkish" href="#act/${encodeURIComponent(x.id)}">${esc(x.what)}</a>`} <span class="muted">· ${authorityWords(x.under)}</span></li>`).join('') }), data: { gp: 'decisions' } }) : ''),
  progress: (g, c) => (c.feats.length ? peekSectionHtml({ title: 'Progress', html: progressBlock(c.items), data: { gp: 'progress' } }) : ''),
  // Upkeep: the last days' heartbeat, then each day's items, newest first; the chores in flight
  heartbeat: (g, c) => {
    const days = heartbeatDays(c.days);
    if (!days.length) return '';
    const busy = days.filter((d: Loose) => d.items.length || d.failed).reverse();
    return peekSectionHtml({ title: 'Heartbeat', html: `${heartbeat(days)}${busy.length ? `<ul class="hb-days">${busy.map((d: Loose) => `<li><b>${fmtDay(d.day)}</b>${d.failed ? ` ${badgeHtml({ tone: 'high', html: 'failed' })}` : ''}${d.items.length ? `: ${d.items.map(esc).join('; ')}` : ''}</li>`).join('')}</ul>` : empty('None')}`, data: { gp: 'heartbeat' } });
  },
  // kit-166: the jobs (a row opens the job's peek), the kit's own built-ins, and the proposed jobs (a row opens its
  // question: an open one's Inbox card, an answered one's peek, as openQuestion routes every question link)
  jobs: (g, c) => {
    const es = recList('entries');
    if (!es.length) return '';
    recBind();
    const sect = peekSectionHtml({ title: 'Jobs', html: pageTable('upkeep:jobs', ['Job', 'Kind', 'Every', 'Last run', 'Next'], es.map((e: Loose) => ({
      cells: [esc(e.title || e.name), esc(recKind(e)), esc(recEvery(e, true)), recLast(e.last), esc(recNext(e))],
      sort: [undefined, undefined, undefined, e.last?.at ?? null, e.kind === 'chore' && e.state === 'held' ? null : e.next_at ?? null],
      open: `recurring/${encodeURIComponent(e.name)}`,
    }))) });
    // kit-169: the head links to the Jobs page (All jobs), after its label; the first match is the head's own
    return gpCard('jobs', sect.replace('<span class="grow">Jobs</span>', '<span class="grow">Jobs</span><a class="linkish" href="#jobs">All jobs</a>'));
  },
  builtin: (g, c) => {
    const bs = recList('builtin');
    if (!bs.length) return '';
    recBind();
    return peekSectionHtml({ title: 'Built in', html: pageTable('upkeep:builtin', ['Job', 'Every', 'Last', 'Next'], bs.map((b: Loose) => ({
      cells: [esc(recWord(peekKindsState.REC_BUILTIN, b.name) ?? b.name), esc(recEvery({ every: b.every }, true)), esc(b.last_at ? when(b.last_at) : ''), recBuiltinNext(b)],
      sort: [undefined, undefined, b.last_at ?? null, b.next_due ?? b.next_at ?? null],
      open: `builtin/${encodeURIComponent(b.name)}`,
    }))), data: { gp: 'builtin' } });
  },
  proposals: (g, c) => {
    const ps = recProposals();
    if (!ps.length) return '';
    recBind();
    return peekSectionHtml({ title: 'Proposed jobs', html: pageTable('upkeep:proposals', ['Proposed job', 'Status', 'Asked'], ps.map((x: Loose) => ({
      cells: [esc(x.title || x.name), badgeHtml({ tone: x.status === 'open' ? 'medium' : undefined, html: esc((peekKindsState.REC_PROPOSAL as Loose)[x.status]) }), esc(x.asked_at ? when(x.asked_at) : '')],
      sort: [undefined, undefined, x.asked_at ?? null],
      open: x.qid ? `q/${encodeURIComponent(x.qid)}` : null,
    }))), data: { gp: 'proposals' } });
  },
  chores: (g, c) => { const cs = c.u.chores || []; return cs.length ? peekSectionHtml({ title: 'Chores in flight', html: `<ul>${cs.map((x: Loose) => `<li><a class="linkish" href="#ticket/${encodeURIComponent(x.id)}">${esc(x.id)}</a>${x.title ? ` ${esc(x.title)}` : ''} <span class="muted">· ${esc((peeksState.STAGE_WORDS as Loose)[x.stage] || x.stage || '')}</span></li>`).join('')}</ul>`, data: { gp: 'chores' } }) : ''; },
};
/* goal-peek end */
export const UPKEEP_COVERS = 'Chores, CI fixes, research, retros, kit syncs and the improvement loop’s trials and proposals.';
// Upkeep's peek (#goal/upkeep; spec §5): its hold (never paused, so no control), why a move holds it, what it covers, its chores in
// flight and How it changes; then GOAL_PEEK.upkeep's sections.
export function openUpkeep() {
  drawerFor('goal', 'upkeep');
  const u = (shell.DATA as Loose).upkeep;
  if (!u) return notFound('goal', 'upkeep', null, 'This dashboard\'s data has no Upkeep.', { noRecord: true });
  const words = (reviewState.HOLD_STATE_WORDS as Loose)[holdState(u)] || u.state || 'running';
  const held = (u.mode || 'run') !== 'run';
  const chores = u.chores || [];
  const rows = [
    attrRow('ID', `<code>${esc(u.id || 'upkeep')}</code>`, `${peeksState.KEY_TIPS.ID} Copy ID copies exactly this.`),
    attrRow('Status', badgeHtml({ tone: u.mode === 'park' ? 'high' : held ? 'medium' : 'good', html: esc(words) })),
    // no Run, Drain or Park: the owner ruled on 2026-11-30 that Upkeep is never paused; only a fleet move holds it
    attrRow('Hold', `<span class="muted small">${held ? 'Held while the fleet moves; it runs again once the move ends' : 'Never paused: the owner ruled on 2026-11-30 that Upkeep always runs'}</span>`),
    held ? attrRow('Held because', u.reason ? linkify(u.reason) : u.fleet ? `the fleet is ${u.mode === 'park' ? 'parked' : 'draining'}` : '<span class="muted">No reason given</span>') : null,
    attrRow('What it covers', esc(UPKEEP_COVERS)),
    attrRow('Chores in flight', chores.length ? chores.map((x: Loose) => `<a class="linkish" href="#ticket/${encodeURIComponent(x.id)}">${esc(x.id)}</a>`).join(', ') : ''),
    howItChanges('goal', { id: 'upkeep' }),
  ].filter(Boolean);
  const ctx = { u, days: (shell.DATA as Loose).upkeep_days };
  const comp = (upkeepJobsComputed as Loose)(u);
  showDrawer(`<h2 id="drawer-title">Upkeep</h2>
    <section class="attrs">${props(rows)}${comp.length ? `<h4 class="attrs-h">Computed</h4>${props((comp as Loose))}` : ''}</section>
    ${GOAL_PEEK.upkeep.map((sid: Loose) => GOAL_PEEK_SECTIONS[sid](u, ctx)).join('')}`);
}
export function openJob(name: Loose) {
  // kit-166: a job's peek (#recurring/<name>, ID recurring.<name>): the entry and its last 20 runs from
  // peek recurring <name> (kit-168), its row in upkeep.recurring.entries joined by name (Next, Fails in a row, the
  // held state, its signals), so it agrees with Upkeep's Jobs. No control: it changes in a thread, with your yes.
  drawerFor('recurring', name);
  const p = peekOf('recurring', name);
  const row = recRow(name);
  const e = p && !p.error && p.entry && typeof p.entry === 'object' ? p.entry : null;
  // kit-166 final-1 F2: a 404 stored before the job's data existed is asked again while its row is in the
  // data, at most once every 10 s; the time is kept here, as fetchPeek replaces the stored peek on each answer
  if (p?.missing && row) {
    (openJob as Loose).retried ??= new Map();
    if (Date.now() - ((openJob as Loose).retried.get(name) ?? 0) > 10000) {
      (openJob as Loose).retried.set(name, Date.now());
      peeksState.PEEKS.delete(peekKey('recurring', name, {}));
      fetchPeek('recurring', name);
    }
  }
  // kit-166 final-1 F1: a job that isn't found has no History to show
  if (!row && !e) return showDrawer(p === undefined ? `<h2 id="drawer-title">${esc(name)}</h2>${loadingHtml({ html: 'Loading…' })}` : `<h2 id="drawer-title">${esc(name)}</h2>${attrs({ id: `recurring.${name}`, peek: p, type: 'recurring', noRecord: true })}${p?.transient ? `<p class="err">Could not load it just now (${esc(p.error)}); trying again.</p>` : '<p class="muted">No such job.</p>'}`);
  const j = { ...(row || {}), ...(e || {}), name };
  const check = j.kind === 'check';
  const runs = p && !p.error && Array.isArray(p.runs) ? p.runs.filter((r: Loose) => r && typeof r === 'object') : null;
  const F = j.fail && typeof j.fail === 'object' ? j.fail : { exit: 'nonzero' };
  const ll = F.last_line && typeof F.last_line === 'object' ? F.last_line : null;
  const failWords = check
    ? `${ll ? ('above' in ll ? `its last line is above ${ll.above}` : 'below' in ll ? `its last line is below ${ll.below}` : `its last line isn’t ${ll.is_not}`) : 'it exits with an error'}${Number(j.fail_after) > 1 ? `, ${j.fail_after} times in a row` : ''}; a timeout, or a command that can’t be run, is an error`
    : `not done within ${j.grace_days ?? (j.by === 'worker' ? 3 : 1)} day${(j.grace_days ?? (j.by === 'worker' ? 3 : 1)) === 1 ? '' : 's'} of coming due`;
  const front = [
    attrRow('Title', esc(j.title || name)),
    attrRow('Kind', esc(recKind(j)), 'A check runs a command; a chore is work the supervisor or a worker does.'),
    attrRow('Every', esc(recEvery(j))),
    attrRow('Runs', e ? (check ? `<code>${esc(j.run ?? '')}</code>` : `<p class="measure">${esc(j.prompt ?? '').replace(/\n/g, '<br>')}</p>`) : ''),
    attrRow('Runs as', check ? 'a command that only looks, in a clean checkout of main' : j.kind === 'chore' ? (j.by === 'worker' ? 'an Upkeep chore ticket for a worker' : 'an Upkeep chore the supervisor does in its tick') : ''),
    attrRow('Failing means', e ? esc(failWords) : ''),
    attrRow('Registered by', j.registered?.qid ? `${qlink(j.registered.qid, 'your yes')}${j.registered.at ? ` · ${esc(when(j.registered.at))}` : ''}` : ''),
    attrRow('Goal', '<a class="linkish" href="#goal/upkeep">Upkeep</a>', 'The goal it runs under.'),
  ].filter(Boolean);
  const last = runs?.[0] ?? row?.last ?? null;
  const computed = [
    ['Last run', recLast(last)],
    ['Next', esc(recNext(row ?? j))],
    ['Fails in a row', row ? esc(String(row.fails_in_a_row ?? 0)) : ''],
  ];
  const fixing = row && row.kind === 'check' && row.state === 'failing' && row.ticket ? psect('Being fixed', `<div>${tlink(row.ticket)}</div>`) : '';
  const sg = Array.isArray(row?.signals) ? row.signals.filter((x: Loose) => x && typeof x === 'object') : [];
  if (sg.length || runs?.length) recBind();
  const noticed = sg.length ? psect('What the loop noticed', pageTable('job:signals', ['Signal', 'Since', 'What it saw', 'What it may propose'], sg.map((x: Loose) => ({
    cells: [badgeHtml({ tone: 'medium', html: esc(recWord(peekKindsState.REC_SIGNAL_WORDS, x.kind) ?? x.kind ?? '') }), esc(x.since ? when(x.since) : ''), esc(x.text ?? ''), esc(x.may ?? '')],
    sort: [undefined, x.since ?? null], open: null,
  })))) : '';
  const runCols = ['Result', 'When', 'Took', check ? 'What it printed (shown as data)' : 'Its chore'];
  const recent = runs === null ? (p === undefined ? loadingHtml({ html: 'Loading…' }) : empty('None')) : runs.length ? pageTable('job:runs', runCols, runs.map((r: Loose) => ({
    cells: [recResult(r.status), esc(r.at ? when(r.at) : ''), esc(recTook(r.seconds)), check ? (r.excerpt != null ? `<code>${esc(r.excerpt)}</code>` : '') : (r.ref ? `<code>${esc(r.ref)}</code>` : '')],
    sort: [undefined, r.at ?? null, r.seconds ?? null], open: null,
  }))) : empty('None');
  showDrawer(`<h2 id="drawer-title">${esc(j.title || name)}</h2>
    ${attrs({ id: `recurring.${name}`, idTip: 'Its name among the jobs in project/recurring.json, as the kit writes it.', peek: p, noRecord: true, kind: 'recurring', front: front.map((r: Loose) => [r[0], r, true]), computed })}
    ${fixing}${noticed}${psect('Recent runs', recent)}`);
}
export function openBuiltin(name: Loose) {
  // kit-166: a built-in job's peek (#builtin/<name>, ID builtin.<name>), from its upkeep.recurring.builtin row only:
  // what it does, how often, and the setting that sets it (its value read from every, in the setting's own unit)
  drawerFor('builtin', name);
  peeksState.PEEKS.set(peekKey('builtin', name), { error: 'not a record', missing: true });
  const b = recList('builtin').find((x: Loose) => x.name === name);
  if (!b) return notFound('builtin', `builtin.${name}`, null, 'No such job.', { noRecord: true });
  const m = /^(\d+)(h|d)$/.exec(String(b.every ?? ''));
  const front = [
    attrRow('Title', esc(recWord(peekKindsState.REC_BUILTIN, b.name) ?? b.name)),
    attrRow('What it does', esc(b.note ?? '')),
    attrRow('Every', esc(recEvery({ every: b.every }))),
    attrRow('Set by', b.setting ? `<code>${esc(b.setting)}</code>${m ? `: ${esc(m[1])}` : ''}` : 'each sensor’s own settings, on <a class="linkish" href="#sensors">the Sensors page</a>'),
    attrRow('Goal', '<a class="linkish" href="#goal/upkeep">Upkeep</a>', 'The goal it runs under.'),
  ].filter(Boolean);
  showDrawer(`<h2 id="drawer-title">${esc(recWord(peekKindsState.REC_BUILTIN, b.name) ?? b.name)}</h2>
    ${attrs({ id: `builtin.${name}`, idTip: 'The kit’s own name for it.', noRecord: true, kind: 'builtin', front: front.map((r: Loose) => [r[0], r, true]), computed: [
      ['Last', esc(b.last_at ? when(b.last_at) : '')],
      ['Next', recBuiltinNext(b), 'When it next comes due.'],
    ] })}`);
}
