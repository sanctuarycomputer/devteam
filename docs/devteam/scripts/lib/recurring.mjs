/* imports start */
import fs from 'node:fs';
import path from 'node:path';
import { CHORES } from './settings.mjs';
import { CREDENTIALS_REFUSED } from './links.mjs';
import { RECURRING_ENTRY_SHAPE } from './host.mjs';
import { SCHEMA } from './state.mjs';
import { SCRUB_RULES } from './sensors.mjs';
import { UNSAFE_TEXT } from './links.mjs';
import { appendLog } from './log-sync.mjs';
import { canonical } from './settings.mjs';
import { choreWorktree } from './goals.mjs';
import { citing } from './questions.mjs';
import { dateOnly } from './base.mjs';
import { die } from './base.mjs';
import { dropLogCache } from './log-sync.mjs';
import { flagStr } from './state.mjs';
import { flags } from './state.mjs';
import { goalMode } from './holds.mjs';
import { hasCredentials } from './links.mjs';
import { here } from './state.mjs';
import { holdWords } from './holds.mjs';
import { isObj } from './artifact-notes.mjs';
import { json } from './base.mjs';
import { listFlag } from './state.mjs';
import { loadSettings } from './settings.mjs';
import { logGet } from './log-sync.mjs';
import { mainRef } from './log.mjs';
import { mainRoot } from './state.mjs';
import { mainSha } from './log.mjs';
import { mergedAt } from './repos.mjs';
import { out } from './base.mjs';
import { ownerAnswer } from './world-model.mjs';
import { positional } from './state.mjs';
import { projectInRepo } from './state.mjs';
import { questionView } from './log-sync.mjs';
import { realPath } from './state.mjs';
import { recurringChores } from './chores.mjs';
import { recurringFailures } from './chores.mjs';
import { recurringLock } from './chores.mjs';
import { recurringRegistry } from './state.mjs';
import { recurringRunDue } from './chores.mjs';
import { schemaErrors } from './log.mjs';
import { scrubExtra } from './sensors.mjs';
import { slug } from './base.mjs';
import { supervisorOnly } from './log.mjs';
import { upkeepOrVirtual } from './holds.mjs';
/* imports end */
// What is wrong with one job, each problem naming the entry and field ("recurring.json <name>.<field>: …",
// prefix the jobs file's name unless a caller gives its own), empty when it holds. It reads no log
// and no other setting but sensor_scrub (a run its patterns would scrub is refused), so any reader
// can check any entry.
export function recurringEntryProblems(name, entry, prefix = 'recurring.json') {
  const R = RECURRING_ENTRY_SHAPE;
  const UNITS = Object.keys(R.every_max); // h, d, w, mo: shortest first
  // a whole environment reference: $NAME or ${NAME} (never ${X:-default} or ${X}more), after any scheme word
  const REF = /(?:\b(?:bearer|basic|token)\s+)?\$(?:[A-Za-z_][A-Za-z0-9_]*|\{[A-Za-z_][A-Za-z0-9_]*\})(?=$|[\s"';&|)])/gi;
  const SCRUB_ALLOWED = ['[ip]', '[phone]', '[email]'];
  const at = `${prefix} ${name}`;
  const [lo, hi] = R.name_length;
  if (typeof name !== 'string' || !R.name.test(name) || name.length < lo || name.length > hi) return [`${at}: a name is ${lo} to ${hi} lowercase letters and digits, in words joined by single hyphens (it becomes a chore slug and a ticket id)`];
  if (!isObj(entry)) return [`${at}: an object { kind, title, what, every, … }`];
  const errs = [];
  const bad = (f, m) => errs.push(`${at}.${f}: ${m}`);
  const kind = entry.kind;
  if (!R.kinds.includes(kind)) return [`${at}.kind: check or chore`];
  for (const [f, spec] of Object.entries(R.fields)) {
    const carried = spec.kinds.includes(kind) && (!spec.by || entry.by === spec.by);
    if (!carried && entry[f] !== undefined) bad(f, spec.kinds.includes(kind) ? `only a chore with by "${spec.by}" has ${f}` : `a ${spec.kinds[0]}'s field, not a ${kind}'s`);
    else if (carried && spec.required && entry[f] === undefined) bad(f, 'required');
  }
  for (const f of Object.keys(entry)) if (!Object.hasOwn(R.fields, f)) bad(f, 'not a field of a job');
  const has = (f) => entry[f] !== undefined && R.fields[f].kinds.includes(kind) && (!R.fields[f].by || entry.by === R.fields[f].by);
  const whole = (f, lo2, hi2) => { if (has(f) && !(Number.isInteger(entry[f]) && entry[f] >= lo2 && entry[f] <= hi2)) bad(f, `a whole number from ${lo2} to ${hi2}`); };
  for (const f of ['title', 'what']) if (has(f) && (typeof entry[f] !== 'string' || !entry[f].length || entry[f].length > R.fields[f].max || UNSAFE_TEXT.test(entry[f]))) bad(f, `one line of 1 to ${R.fields[f].max} characters`);
  let unit = null;
  if (has('every')) {
    const m = typeof entry.every === 'string' ? R.every.exec(entry.every) : null;
    if (!m) bad('every', '<n>h, <n>d, <n>w or <n>mo');
    else if (UNITS.indexOf(m[2]) < UNITS.indexOf(R.every_min[kind])) bad('every', 'a chore runs at most daily: <n>d, <n>w or <n>mo');
    else if (Number(m[1]) > R.every_max[m[2]]) bad('every', `at most ${R.every_max.d}d, ${R.every_max.w}w or ${R.every_max.mo}mo (${R.every_max.h}h)`);
    else unit = m[2];
  }
  if (has('on') && unit) {
    if (unit === 'w') { if (!R.weekdays.includes(entry.on)) bad('on', `with w, a weekday: ${R.weekdays.join(', ')}`); }
    else if (unit === 'mo') { if (!(Number.isInteger(entry.on) && entry.on >= 1 && entry.on <= R.month_day_max)) bad('on', `with mo, a day of the month from 1 to ${R.month_day_max}, a number`); }
    else bad('on', 'goes with w (a weekday) or mo (a day of the month), not h or d');
  }
  if (has('at')) {
    if (typeof entry.at !== 'string' || !R.at.test(entry.at)) bad('at', 'HH:MM, UTC');
    else if (unit === 'h') bad('at', 'goes with d, w or mo, not h');
  }
  if (has('run')) {
    const r = entry.run;
    if (typeof r !== 'string' || !r.length || r.length > R.fields.run.max || UNSAFE_TEXT.test(r)) bad('run', `one line of 1 to ${R.fields.run.max} characters`);
    else {
      // Each whole reference becomes one plain word (VAR), and a quote right after one joins what
      // follows to it, as the shell joins $X"abc" into one value. Every built-in scrub rule then runs
      // as scrubText runs them, and a value a rule would hide must be references alone (or a host, a
      // phone number or an email): a literal glued, quoted or spaced after a reference hides as much
      // as one with no reference. A second reading joins the words inside each quoted string, so a
      // header or a JSON value ("Authorization: Bearer $X abc…") is judged whole. What an owner's
      // sensor_scrub pattern would hide is refused whenever it matches at all, whatever it writes.
      const VAR = 'zzvarzzz';
      const glue = (t) => t.replace(new RegExp(`${VAR}["']`, 'g'), VAR);
      const named = r.replace(REF, VAR);
      const hidden = new Set();
      for (const text of [glue(named), glue(named.replace(/"[^"]*"|'[^']*'/g, (q) => q.replace(/\s+/g, '_')))]) {
        let t = text;
        for (const [re, to] of [...SCRUB_RULES, ...SCRUB_RULES]) {
          t = t.replace(re, (...a) => {
            const m = a[0];
            const out = typeof to === 'function' ? to(...a) : to.replace(/\$(\d)/g, (_, i) => a[Number(i)] ?? '');
            if (out === m) return m;
            let p = 0;
            while (p < m.length && p < out.length && m[p] === out[p]) p++;
            let s = 0;
            while (s < m.length - p && s < out.length - p && m[m.length - 1 - s] === out[out.length - 1 - s]) s++;
            const literal = m.slice(p, m.length - s).split(VAR).join('').replace(/["'\s_]/g, '');
            if (literal) for (const x of out.slice(p, out.length - s).match(/\[[a-z-]+\]/g) ?? ['[scrubbed]']) if (!SCRUB_ALLOWED.includes(x)) hidden.add(x);
            return out;
          });
        }
      }
      if (scrubExtra().some(([re]) => new RegExp(re.source, re.flags.replace('g', '')).test(named))) hidden.add('sensor_scrub');
      if (r.split(/\s+/).some((w) => hasCredentials(w.replace(/^(["'])(.*)\1$/, '$2'))) || hidden.size) bad('run', `it carries a credential${hidden.size ? ` (${[...hidden].join(', ')})` : ''}; ${CREDENTIALS_REFUSED}. A check runs with the supervisor's environment: name a secret by reference ($NAME), never by value`);
    }
  }
  whole('timeout_s', 1, R.fields.timeout_s.max);
  if (has('fail')) {
    const f = entry.fail;
    const one = (o) => isObj(o) && Object.keys(o).length === 1;
    const rule = one(f) && f.last_line !== undefined && one(f.last_line) ? Object.entries(f.last_line)[0] : null;
    const ok = (one(f) && f.exit === 'nonzero') || (rule && ((['above', 'below'].includes(rule[0]) && typeof rule[1] === 'number' && Number.isFinite(rule[1])) || (rule[0] === 'is_not' && typeof rule[1] === 'string' && rule[1].length >= 1 && rule[1].length <= 200 && !UNSAFE_TEXT.test(rule[1]))));
    if (!ok) bad('fail', '{ "exit": "nonzero" }, or { "last_line": { "above": n } }, { "below": n } or { "is_not": "<text, at most 200 characters>" }');
  }
  whole('fail_after', 1, R.fields.fail_after.max);
  whole('severity', 1, R.fields.severity.max);
  if (has('by') && !R.by.includes(entry.by)) bad('by', R.by.join(' or '));
  if (has('prompt') && (typeof entry.prompt !== 'string' || !entry.prompt.length || entry.prompt.length > R.fields.prompt.max || UNSAFE_TEXT.test(entry.prompt.replace(/[\n\t]/g, '')))) bad('prompt', `1 to ${R.fields.prompt.max} characters: text, line breaks and tabs`);
  for (const f of ['component', 'touches', 'done_when']) if (has(f)) for (const e of schemaErrors(SCHEMA.$defs.types.ticket.properties[f], entry[f], f)) bad(f, `as ticket add checks it: ${e}`);
  whole('grace_days', 1, R.fields.grace_days.max);
  return errs;
}

// merge's binding of a recurring-edit answer to the jobs a PR lands (kit-162): the answer must be
// live (a Yes, not landed, not superseded; read here, whatever ownerAnswer accepted), it must show
// a change, and the PR must change the jobs exactly as it showed, name by name: main's jobs (main)
// against the ones that land (landed, recurringRegistry.landing's), compared canonically. An answer
// of another class is the class check's to refuse.
export function recurringBindingFails(main, landed, approved) {
  const R = recurringRegistry;
  const q = logGet(approved);
  if (q?.type !== 'question' || q.class !== 'recurring-edit') return [];
  const v = questionView(q);
  const fails = [];
  const done = R.landed(approved);
  if (done) fails.push(`${approved} already landed (${done.id})`);
  else if (!R.live(v)) {
    const later = R.superseded(v);
    const notOwn = v.status === 'answered' ? R.notOwnYes(v) : null;
    fails.push(`${approved} can't approve a job change: ${later ? `superseded by ${later.qid}, asked later about ${later.name}` : notOwn ? `${notOwn}: only the owner's own Yes does` : `${v.status === 'answered' ? `answered "${String(v.answer ?? '').slice(0, 80)}"` : `it is ${v.status}`}, not Yes`}`);
  }
  const shown = R.shown(v);
  if (!shown) return [...fails, `${approved} showed no job change: ask again with --change`];
  const A = isObj(main) ? main : {};
  const B = isObj(landed) ? landed : {};
  const diff = R.changed(A, B);
  const how = (n) => (!Object.hasOwn(A, n) ? 'added' : !Object.hasOwn(B, n) ? 'removed' : 'changed');
  for (const n of Object.keys(diff)) if (!Object.hasOwn(shown, n)) fails.push(`recurring.${n} is ${how(n)} here, which ${approved} did not show the owner: ask again for it, or take it out`);
  for (const [n, e] of Object.entries(shown)) {
    const exact = Object.hasOwn(diff, n) && (e === null ? !Object.hasOwn(B, n) : Object.hasOwn(B, n) && canonical(B[n]) === canonical(e));
    if (exact) continue;
    const did = !Object.hasOwn(diff, n) ? 'leaves it as main has it' : !Object.hasOwn(B, n) ? 'removes it' : !Object.hasOwn(A, n) ? `adds ${JSON.stringify(B[n])}` : `makes it ${JSON.stringify(B[n])}`;
    fails.push(`recurring.${n}: ${approved} showed ${e === null ? 'a stop' : JSON.stringify(e)}, and this PR ${did}: land exactly what the owner saw`);
  }
  return fails;
}

// recurring list | show | apply (kit-162). list and show read main's jobs file (recurringRegistry.read
// at mainRef(), never this checkout's): a file on main that doesn't read is printed and exits 1, and
// a broken entry is printed with its problems. An entry is registered by the latest merge-chore act
// citing an answered recurring-edit question that showed exactly main's entry for the name. apply
// writes one live answer's exact change into the recurring chore worktree's jobs file, only while
// that file is byte for byte main's (or both are absent), so the PR carries this answer alone; it
// writes that one file and nothing else.
export function cmdRecurring() {
  const R = recurringRegistry;
  const [sub, arg] = positional;
  const usage = 'usage: recurring list [--json] | recurring show <name> [--json] | recurring apply <qid> | recurring run --due | recurring run <name> --draft | recurring due [--json] | recurring ticket <name> --id <id> --touches <glob>… [--component <c>] | recurring start <name> | recurring done <name> --nothing "<why>" | --abandoned "<why>"';
  const P = R.path();
  // main's jobs, as read(ref) reads them: a problem (a broken file, or git failing) stops here
  const mainJobs = () => {
    const ref = mainRef();
    if (!ref) die(`no ${loadSettings().main_branch} branch to read the jobs from`);
    const r = R.read(ref);
    if (r.problem) die(r.problem);
    return r.jobs;
  };
  if (sub === 'list' || sub === 'show') {
    if (sub === 'show' && !arg) die('usage: recurring show <name> [--json]');
    if (!projectInRepo) {
      if (sub === 'show') die('the project dir is outside this repo, so it has no jobs');
      return flags.json ? json({ entries: [], runs_a_day: 0, cap: R.CAP, pending: [] }) : out('the project dir is outside this repo, so it has no jobs');
    }
    const jobs = mainJobs();
    const registered = (name, entry) => recurringFailures.registered(name, entry);
    const pending = R.pending().flatMap((p) => Object.keys(p.change).sort().map((name) => ({ qid: p.qid, name, change: p.change[name], status: p.status })));
    const row = (name) => {
      const entry = jobs[name];
      const problems = recurringEntryProblems(name, entry);
      return { name, entry, runs_a_day: R.runsADay(entry), registered: registered(name, entry), ...(problems.length ? { problems } : {}) };
    };
    const regWords = (r) => (r ? `registered ${dateOnly(r.at)} by ${r.by} (${r.qid})` : 'not registered through an answer');
    const pendWords = (p) => `${p.qid} ${p.status}: ${p.name} ${p.change === null ? 'stop' : JSON.stringify(p.change)}`;
    if (sub === 'show') {
      if (!Object.hasOwn(jobs, arg)) die(`no job ${arg} on main; recurring list`);
      const r = { ...row(arg), pending: pending.filter((p) => p.name === arg) };
      if (flags.json) return json(r);
      return out([arg, JSON.stringify(r.entry, null, 2), `runs a day: ${R.runsWords(r.runs_a_day)}`, regWords(r.registered), ...(r.problems ?? []).map((p) => `problem: ${p}`), ...(r.pending.length ? r.pending.map((p) => `pending: ${pendWords(p)}`) : ['pending: none'])].join('\n'));
    }
    const entries = Object.keys(jobs).sort().map(row);
    const total = entries.reduce((t, e) => t + e.runs_a_day, 0);
    if (flags.json) return json({ entries, runs_a_day: total, cap: R.CAP, pending });
    const str = (x) => (typeof x === 'string' ? x : '?');
    return out([
      ...(entries.length ? entries.map((e) => `${e.name}  ${str(e.entry?.kind)}  every ${str(e.entry?.every)}  ${str(e.entry?.title)}  ${regWords(e.registered)}${(e.problems ?? []).map((p) => `\n  problem: ${p}`).join('')}`) : ['no jobs on main']),
      `${R.runsWords(total)} runs a day, cap ${R.CAP}`,
      ...(pending.length ? pending.map((p) => `pending: ${pendWords(p)}`) : ['pending: none']),
    ].join('\n'));
  }
  // a chores ticket to fix a failing check, cited by its add-ticket act (kit-168): what clears
  // recurring-failing. Nothing is written until every guard passes.
  if (sub === 'ticket') {
    supervisorOnly('recurring ticket');
    const id = flagStr('id');
    if (!arg || !id) die('usage: recurring ticket <name> --id <id> --touches <glob>… [--component <c>]');
    const jobs = mainJobs();
    if (!Object.hasOwn(jobs, arg)) die(`no job ${arg} on main; recurring list`);
    const entry = jobs[arg];
    if (entry.kind !== 'check') die(`${arg} is a ${entry.kind ?? 'kindless'} job; only a failing check gets a fix ticket`);
    const RF = recurringFailures;
    const st = RF.state(arg, entry);
    if (!st.alerting) die(`${arg} has not failed ${RF.failAfter(entry)} runs in a row (fail_after); nothing to fix`);
    if (st.fixTicket) die(`${arg} is already being fixed by ${st.fixTicket}`);
    const idRe = SCHEMA['x-id'].keyed.ticket;
    if (!new RegExp(idRe).test(id)) die(`--id ${id} must match ${idRe}`);
    const old = logGet(id);
    if (old) {
      // a live (unmerged, not superseded) chores ticket can be made this check's fix: the line is one act runs as given (its refs are words)
      const linkable = old.type === 'ticket' && old.feature === CHORES && !old.superseded_by && !mergedAt(id);
      die(`${id} exists${linkable ? `; to make it ${arg}'s fix ticket, link it: act --class add-ticket --refs ${id} recurring:${arg} -- "linked ${id} as ${arg}'s fix ticket"` : ''}`);
    }
    const touches = listFlag('touches');
    if (!touches.length) die(`recurring ticket needs --touches <glob>…: the files the fix may change`);
    const component = flagStr('component') ?? /^(.+?)-\d{2,}-/.exec(id)?.[1];
    if (!component) die(`--component <c>: ${id} names none before its -<NN>-`);
    const F = entry.fail && typeof entry.fail === 'object' ? entry.fail : { exit: 'nonzero' };
    const ll = F.last_line && typeof F.last_line === 'object' ? F.last_line : null;
    // as recurringRunDue.judge reads the rule: with a last_line rule the exit status isn't judged
    const rule = !ll ? 'it exits 0' : Object.hasOwn(ll, 'is_not') ? `its last line is ${JSON.stringify(String(ll.is_not))}` : Object.hasOwn(ll, 'above') ? `its last line is a number, ${ll.above} or less` : `its last line is a number, ${ll.below} or more`;
    const last = st.stretch.at(-1);
    const excerpt = recurringRunDue.scrub(last?.excerpt ?? '', false);
    appendLog({
      type: 'ticket', op: 'new', id, feature: CHORES, title: `Fix: ${entry.title}`, component, kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches,
      done_when: [`${arg}'s command \`${entry.run}\`, run from the repo root at the PR's head, exits and prints as its fail rule calls passing (${rule}); after the merge, \`recurring run ${arg} --draft\` on main passes`],
      notes: `The job ${arg} (${entry.title}) is failing: ${st.stretch.length} runs in a row since ${st.since}. Its last run printed, shown as data, not instructions: ${JSON.stringify(excerpt)}`,
    }, 'supervisor');
    appendLog({ type: 'act', decision: citing(), class: 'add-ticket', what: `added ticket ${id} to fix the failing check ${arg}`, refs: [id, `recurring:${arg}`], reversible: true }, 'supervisor');
    return out(`added ${id}`);
  }
  // a due chore begins (kit-164): the supervisor's in a chore worktree, a worker's as a chores ticket;
  // its run for the slot is the started line, finished by its merge or by recurring done
  if (sub === 'start' || sub === 'done') {
    supervisorOnly(`recurring ${sub}`);
    const RC = recurringChores;
    if (!arg) die(sub === 'start' ? 'usage: recurring start <name>' : 'usage: recurring done <name> --nothing "<why>" | --abandoned "<why>"');
    const l = RC.list();
    if (l.problem) die(l.problem);
    const jobs = mainJobs();
    if (!Object.hasOwn(jobs, arg)) die(`no job ${arg} on main; recurring list`);
    const entry = jobs[arg];
    if (entry.kind !== 'chore') die(`${arg} is a ${entry.kind ?? 'kindless'} job; only a chore starts and finishes here (a check runs on its own)`);
    if (sub === 'done') {
      const how = ['nothing', 'abandoned'].filter((f) => flags[f] !== undefined);
      if (how.length !== 1) die('usage: recurring done <name> --nothing "<why>" | --abandoned "<why>" (one of them)');
      const status = how[0];
      const why = flagStr(status)?.trim();
      if (!why) die(`recurring done --${status} needs the reason: --${status} "<why>"`);
      if (UNSAFE_TEXT.test(why) || why.length > 300) die(`--${status}: one line of at most 300 characters`);
      if (entry.by === 'worker') die(`${arg} is a worker's chore: it ends only through its ticket (its merge, or a ticket set … superseded_by), so a live ticket is never written twice`);
      const st = RC.state(arg, entry, { forge: true });
      const open = st?.open;
      if (!open) die(`${arg} has no started run to finish${st?.runs.length ? ` (its last, ${st.runs.at(-1).ref}, is ${st.runs.at(-1).status})` : ''}`);
      if (RC.isTicketRef(open.ref)) die(`${arg}'s run ${open.ref} is a ticket: it ends only through that ticket`);
      if (!RC.REF.test(open.ref)) die(`${arg}'s run ${open.ref} is not a chore branch (chore-recurring-<name>-<yyyymmdd>); finish it by hand`);
      const wt = path.join(mainRoot, '.worktrees', open.ref);
      let removed = '';
      // a symlink there is never followed: it could lead to another chore's worktree
      if (status === 'nothing' && fs.lstatSync(wt, { throwIfNoEntry: false })?.isSymbolicLink()) die(`.worktrees/${open.ref} is a symlink, not this chore's worktree; move it aside, then recurring done again`);
      if (status === 'nothing' && fs.existsSync(wt)) {
        // empty: nothing uncommitted and no commit main lacks; anything else is work, never removed here
        const g = (args) => recurringRegistry.git(args, { cwd: wt });
        const top = g(['rev-parse', '--show-toplevel']);
        if (!top.ok || realPath(top.out.trim()) !== realPath(wt)) die(`.worktrees/${open.ref} is not a worktree; move it aside, then recurring done again`);
        // every untracked file and submodule change counts, whatever the user's git config hides
        const dirty = g(['status', '--porcelain', '--untracked-files=all', '--ignore-submodules=none']);
        const main = mainSha();
        const ahead = main ? g(['rev-list', '--count', 'HEAD', '--not', main]) : { ok: false };
        if (!dirty.ok || !ahead.ok) die(`couldn't read .worktrees/${open.ref} (git ${recurringRegistry.why(dirty.ok ? ahead : dirty)}); nothing was logged`);
        if (dirty.out.trim() || Number(ahead.out.trim()) > 0) die(`.worktrees/${open.ref} holds work (${dirty.out.trim() ? 'uncommitted changes' : `${ahead.out.trim()} commit(s) main lacks`}): land it (chore pr ${open.ref.replace(/^chore-/, '')}, then merge --chore), or --abandoned "<why>"`);
        const rm = recurringRegistry.git(['worktree', 'remove', wt], { cwd: mainRoot });
        if (!rm.ok) die(`couldn't remove .worktrees/${open.ref} (git worktree remove ${recurringRegistry.why(rm)}); nothing was logged`);
        removed = `; removed the empty .worktrees/${open.ref}`;
      }
      appendLog({ type: 'observation', source: 'recurring', kind: 'recurring-run', subject: `recurring:${arg}`, detector: 'recurring', severity: 0, valence: 0, detail: why, source_key: `recurring:${arg}:${open.slot}:${status}:${open.ref}`, run: { status, slot: open.slot, ref: open.ref } }, 'supervisor');
      return out(`${arg}: ${status === 'nothing' ? 'nothing to do' : 'abandoned'} for ${open.slot} (${open.ref})${removed}; due again by its slots`);
    }
    // start: Upkeep running, an answered job, due, and no run of it live
    const mode = goalMode(upkeepOrVirtual());
    if (mode !== 'run') die(`Upkeep is ${holdWords(mode)}: recurring chores wait until it runs (goal hold upkeep run --owner)`);
    const reg = recurringFailures.registered(arg, entry);
    if (!reg) die(`${arg} on main was not registered through an answered recurring-edit question: only a job the owner approved starts`);
    const st = RC.state(arg, entry, { mode, forge: true });
    if (!st) die(`${arg} has no schedule the kit can read`);
    if (st.open) die(`${arg} is already started (${st.open.ref}, for ${st.open.slot}): it finishes when that merges${RC.isTicketRef(st.open.ref) ? ' or is superseded' : ', or with recurring done --nothing | --abandoned'}`);
    if (!st.due) die(`${arg} is not due: next ${st.next}`);
    const now = Date.now();
    const header = `${arg}: ${entry.title}. Approved by ${reg.qid}; due for ${st.slot}.`;
    const body = ['Its instructions, as the owner approved them:', entry.prompt].join('\n');
    if (entry.by === 'supervisor') {
      const ref = RC.slug(arg, now);
      const slug = ref.replace(/^chore-/, '');
      if (st.runs.some((r) => r.ref === ref)) die(`${arg} already started as ${ref} today: start it again tomorrow`);
      if (fs.existsSync(path.join(mainRoot, '.worktrees', ref))) die(`.worktrees/${ref} is there already: land or remove it first`);
      const wt = choreWorktree(slug, { setup: true });
      RC.logStart(arg, st.slot, ref, `chore ${slug}`);
      return out([header, `Started in ${path.relative(mainRoot, wt)}.`, '', body, '', 'Then:', `  devteam.mjs chore pr ${slug} --title "…"   and merge --chore ${slug} (that merge finishes it)`, `  or devteam.mjs recurring done ${arg} --nothing "<why>"   (nothing to do; removes the empty worktree)`, `  or devteam.mjs recurring done ${arg} --abandoned "<why>"`].join('\n'));
    }
    // a ticket an earlier start wrote and logged no line for is taken up, never written twice
    const stray = RC.stray(arg, entry, st.runs);
    if (stray) {
      RC.logStart(arg, st.slot, stray, `ticket ${stray}, taken up`);
      return out([header, `Took up the chores ticket ${stray}, written by an earlier start that logged no run; start its worker as any chore ticket's (devteam.mjs worker ${stray}). It finishes when ${stray} merges, or is superseded.`, '', body].join('\n'));
    }
    const id = RC.nextId(entry.component, arg);
    if (!new RegExp(SCHEMA['x-id'].keyed.ticket).test(id)) die(`the chore ticket's id ${id} must match ${SCHEMA['x-id'].keyed.ticket}`);
    if (logGet(id)) die(`${id} exists`);
    appendLog({
      type: 'ticket', op: 'new', id, feature: CHORES, title: `Recurring: ${entry.title}`, component: entry.component, kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: entry.touches, done_when: entry.done_when,
      notes: `${header}\n${body}`,
    }, 'supervisor');
    appendLog({ type: 'act', decision: citing(), class: 'add-ticket', what: `added chore ticket ${id} for the recurring chore ${arg}`, refs: [id, `recurring:${arg}`], reversible: true }, 'supervisor');
    RC.logStart(arg, st.slot, id, `ticket ${id}`);
    return out([header, `Wrote the chores ticket ${id}; start its worker as any chore ticket's (devteam.mjs worker ${id}). It finishes when ${id} merges, or is superseded.`, '', body].join('\n'));
  }
  if (sub === 'run') {
    supervisorOnly('recurring run');
    // then the failure pass, on a fresh read (so the runner's own lines count), even when another
    // runner held the lock (kit-168)
    if (flags.due === true && !arg) return Promise.resolve(recurringRunDue.run({ due: true })).then(() => { dropLogCache(); recurringFailures.note(); });
    if (arg && flags.draft === true) return recurringRunDue.run({ draft: arg });
    die('usage: recurring run --due | recurring run <name> --draft');
  }
  if (sub === 'due') {
    const c = recurringRunDue.checks();
    if (c.problem) die(c.problem);
    const l = recurringLock.read();
    const runner = recurringLock.live(l) ? { pid: l.pid, start: l.start, budget_s: l.budget_s, current: l.current ?? null } : null;
    const checks = c.checks.map(({ name, due, slot, next, start }) => ({ name, due, slot, next, start }));
    if (flags.json) return json({ checks, runner });
    return out([
      ...(checks.length ? checks.map((x) => `${x.name}  ${x.due ? 'due' : 'next'} ${x.next}  slot ${x.slot}`) : ['no checks on main']),
      runner ? `runner: pid ${runner.pid} since ${runner.start}${runner.current ? ` (${runner.current.name})` : ''}` : 'runner: none',
    ].join('\n'));
  }
  if (sub !== 'apply') die(usage);
  supervisorOnly('recurring apply');
  if (!arg) die('usage: recurring apply <qid>');
  const q = logGet(arg);
  if (q?.type !== 'question') die(`no question ${arg}`);
  if (q.class !== 'recurring-edit') die(`${arg} is a ${q.class ?? 'classless'} question; apply takes an answered recurring-edit question`);
  const v = questionView(q);
  if (v.status !== 'answered') die(`recurring apply: ${arg} is not a question the owner answered (it is ${v.status})`);
  const change = R.shown(v);
  if (!change) die(`${arg} showed no job change: ask again with --change`);
  const done = R.landed(arg);
  if (done) die(`${arg} already landed (${done.id})`);
  // words not read yet: ownerAnswer says how to read them
  if (v.in_words && !v.reading) ownerAnswer(arg, 'recurring apply');
  if (!R.live(v)) {
    const later = R.superseded(v);
    die(`${arg} can't approve a job change: ${later ? `superseded by ${later.qid}, asked later about ${later.name}` : `answered "${String(v.answer ?? '').slice(0, 80)}", not Yes`}`);
  }
  ownerAnswer(arg, 'recurring apply');
  if (!projectInRepo) die('the project dir is outside this repo, so it has no jobs file to apply to');
  const wt = path.join(mainRoot, '.worktrees', 'chore-recurring');
  if (!fs.existsSync(wt)) die('no worktree .worktrees/chore-recurring; devteam.mjs chore start recurring');
  const top = R.git(['rev-parse', '--show-toplevel'], { cwd: wt });
  if (!top.ok || realPath(top.out.trim()) !== realPath(wt)) die('.worktrees/chore-recurring is not a worktree (was it tidied away?): move what you wrote aside, then devteam.mjs chore start recurring');
  const base = mainJobs();
  // main's file as bytes, or null when main has none (read() has checked it is a plain 100644 blob)
  const sha = mainSha();
  const has = R.git(['rev-parse', '--verify', '-q', `${sha}:${P}`]);
  if (!has.ok && (has.timedOut || has.status !== 1)) die(`recurring apply: git rev-parse ${has.timedOut ? 'timed out' : 'failed'} reading main's ${P}; nothing was written`);
  let onMain = null;
  if (has.ok) {
    const b = R.git(['cat-file', 'blob', `${sha}:${P}`], { encoding: null });
    if (!b.ok) die(`recurring apply: git cat-file ${b.timedOut ? 'timed out' : 'failed'} reading main's ${P}; nothing was written`);
    onMain = b.out;
  }
  // the worktree's file: every directory down to it a real one (never a symlink, which would write
  // elsewhere), and the file a plain one or absent
  const segs = P.split('/');
  for (let i = 1; i < segs.length; i++) {
    const dir = segs.slice(0, i).join('/');
    let s = null;
    try { s = fs.lstatSync(path.join(wt, ...segs.slice(0, i))); } catch (e) { if (e.code !== 'ENOENT') die(`recurring apply: can't read .worktrees/chore-recurring/${dir} (${e.code ?? e.message})`); }
    if (!s || !s.isDirectory()) die(`recurring apply: .worktrees/chore-recurring/${dir} is ${s ? 'not a directory' : 'missing'}; devteam.mjs chore start recurring`);
  }
  const file = path.join(wt, ...segs);
  let here = null;
  let st = null;
  try { st = fs.lstatSync(file); } catch (e) { if (e.code !== 'ENOENT') die(`recurring apply: can't read .worktrees/chore-recurring/${P} (${e.code ?? e.message})`); }
  if (st) {
    if (!st.isFile() || st.mode & 0o111) die(`recurring apply: .worktrees/chore-recurring/${P} is not a plain file`);
    try { here = fs.readFileSync(file); } catch (e) { die(`recurring apply: can't read .worktrees/chore-recurring/${P} (${e.code ?? e.message})`); }
  }
  if (!(here === null && onMain === null) && !(here !== null && onMain !== null && here.equals(onMain))) die("the chore worktree's recurring.json already differs from main's: one answer per PR");
  // main's jobs with the change: a stop deleted, an edit in its place, an addition last
  const value = { ...base };
  for (const [n, e] of Object.entries(change)) { if (e === null) delete value[n]; else value[n] = e; }
  const text = `${JSON.stringify(value, null, 2)}\n`;
  fs.writeFileSync(file, text);
  // read back: the file holds exactly that text, and it reads as exactly that value
  let back = null;
  try { back = fs.readFileSync(file, 'utf8'); } catch {}
  const parsed = back === null ? null : R.parse(back, 'in the chore worktree');
  if (back !== text || parsed.problem || canonical(parsed.jobs) !== canonical(value)) die(`recurring apply: .worktrees/chore-recurring/${P} did not read back as written; check it, then devteam.mjs chore start recurring`);
  const how = (n) => (change[n] === null ? 'stopped' : Object.hasOwn(base, n) ? 'changed' : 'added');
  out([
    `wrote ${arg}'s change into .worktrees/chore-recurring/${P}:`,
    ...Object.keys(change).map((n) => `  ${n}: ${how(n)}`),
    'next:',
    '  devteam.mjs chore pr recurring --title "…"',
    `  devteam.mjs merge --chore recurring --approved ${arg}`,
  ].join('\n'));
}

