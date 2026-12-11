// next-move@1's shape checker (kit-287, kit-570), as next-moves.test.mjs holds the contract comment
// above nextMoves() to it; shared so any test can hold a live moves --json to the same checker.
// The contract's closed lists, as the checker knows them.
export const FIELDS = ['subject', 'move', 'words', 'holder', 'ref', 'title', 'since', 'command', 'covered_by', 'quiet', 'via', 'flag', 'rung', 'chore', 'wait', 'chain'];
// next-move@1 as kit-287 landed it, and the waits goal's additions (kit-570)
export const FIRST_SUBJECT_KINDS = ['goal:', 'ticket:', 'planner:', 'chore:'];
export const SUBJECT_KINDS = [...FIRST_SUBJECT_KINDS, 'follow-up:', 'thread:', 'answer:', 'duty:', 'record:'];
export const HOLDERS = ['owner', 'supervisor', 'planner', 'worker', 'nobody'];
export const FIRST_REF_KINDS = ['q', 'm', 'ticket', 'goal', 'chore', 'pr'];
export const REF_KINDS = [...FIRST_REF_KINDS, 'o', 't', 'a'];
export const QUIET = [null, 'hold', 'drain', 'queue'];
export const VIA_KINDS = [null, 'ticket:', 'planner:', 'goal:', 'chore:'];
export const FLAGS = [null, 'owed', 'stalled', 'none', 'waiting'];
export const RUNGS = [0, 1, 2];
export const CHORE_KEYS = ['branch', 'ahead', 'pr', 'for', 'goal'];
// goal (kit-176) is optional: a reader takes a chore move without it, as an older writer made it
export const CHORE_OPTIONAL = ['goal'];
export const WAIT_STATES = ['open', 'resolved', 'failed'];
export const ALWAYS = FIELDS.filter((f) => f !== 'chore' && f !== 'wait' && f !== 'chain');
export const LISTS = { fields: FIELDS, subject: SUBJECT_KINDS, holder: HOLDERS, 'ref.kind': REF_KINDS, quiet: QUIET, via: VIA_KINDS, flag: FLAGS, rung: RUNGS, chore: CHORE_KEYS, 'wait.state': WAIT_STATES };

export const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
export const isIso = (s) => typeof s === 'string' && ISO.test(s) && !Number.isNaN(Date.parse(s));
export const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const kindOf = (s) => (typeof s === 'string' ? (s.match(/^(goal|ticket|planner|chore|follow-up|thread|answer|duty|record):\S+$/)?.[1] ?? null) : null);
export const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export const nonEmpty = (s) => typeof s === 'string' && s.trim() !== '';

// The problems with one move, each "<rule>: <detail>".
export function moveErrors(m) {
  const e = [];
  const no = (rule, detail) => e.push(`${rule}: ${detail}`);
  if (!isObj(m)) return ['field-missing: not an object'];
  for (const f of ALWAYS) if (!(f in m)) no('field-missing', f);
  for (const f of Object.keys(m)) if (!FIELDS.includes(f)) no('field-unknown', f);
  const kind = kindOf(m.subject);
  if ('subject' in m && !kind) no('subject', String(m.subject));
  if ('move' in m && !(typeof m.move === 'string' && KEBAB.test(m.move))) no('move', String(m.move));
  if ('words' in m && !nonEmpty(m.words)) no('words', 'empty');
  if ('holder' in m && !HOLDERS.includes(m.holder)) no('holder', String(m.holder));
  if ('ref' in m && m.ref !== null) {
    if (!isObj(m.ref)) no('ref', 'not an object or null');
    else {
      if (!REF_KINDS.includes(m.ref.kind)) no('ref-kind', String(m.ref.kind));
      if (m.ref.kind === 'pr') {
        if (!(Number.isInteger(m.ref.id) && m.ref.id > 0)) no('ref-id', `a pr ref's id is the PR number: ${JSON.stringify(m.ref.id)}`);
        if (!nonEmpty(m.ref.url)) no('ref-url', 'a pr ref has no url');
      } else {
        if (!nonEmpty(m.ref.id)) no('ref-id', JSON.stringify(m.ref.id));
        if ('url' in m.ref) no('ref-url', `a ${m.ref.kind} ref has a url`);
      }
      for (const k of Object.keys(m.ref)) if (!['kind', 'id', 'url'].includes(k)) no('ref', `unknown key ${k}`);
    }
  }
  if ('title' in m && !nonEmpty(m.title)) no('title', 'empty');
  if ('since' in m && !isIso(m.since)) no('since', String(m.since));
  if ('command' in m && !(m.command === null || nonEmpty(m.command))) no('command', JSON.stringify(m.command));
  if ('covered_by' in m) {
    if (!Array.isArray(m.covered_by)) no('covered-by', 'not an array');
    else for (const c of m.covered_by) if (!isObj(c) || !nonEmpty(c.kind) || !nonEmpty(c.subject) || Object.keys(c).length !== 2) no('covered-by', JSON.stringify(c));
  }
  if ('quiet' in m && !QUIET.includes(m.quiet)) no('quiet', String(m.quiet));
  if ('via' in m && m.via !== null && !VIA_KINDS.includes(`${kindOf(m.via)}:`)) no('via', String(m.via));
  if ('flag' in m && !FLAGS.includes(m.flag)) no('flag', String(m.flag));
  if ('rung' in m && !RUNGS.includes(m.rung)) no('rung', JSON.stringify(m.rung));
  // C4 by its move (kit-176, kit-177): C1b, C2 and C2b with no PR are owed like any supervisor move
  const c4 = kind === 'chore' && isObj(m.chore) && m.chore.pr === null && !['apply-drop', 'land-or-close', 'ask-idle'].includes(m.move);
  if (m.quiet && m.flag !== null) no('quiet-flag', `a quiet move is never flagged (${m.flag})`);
  if (m.quiet && m.rung !== 0) no('quiet-rung', `a quiet move stays at rung 0 (${m.rung})`);
  if (m.flag === 'owed' && m.holder !== 'supervisor') no('owed-holder', `owed is the supervisor's (${m.holder})`);
  if (m.flag === 'owed' && ![1, 2].includes(m.rung)) no('owed-rung', `an owed move is at rung 1 or 2 (${m.rung})`);
  if (m.flag === 'owed' && c4) no('owed-c4', 'a chore with no PR (C4) is never owed');
  if (m.flag === 'stalled' && m.rung !== 2) no('stalled-rung', `a stalled move is at rung 2 (${m.rung})`);
  if (m.flag === 'none' && m.holder !== 'nobody') no('none-holder', `no next move is nobody's (${m.holder})`);
  if (kind === 'chore' && !('chore' in m)) no('chore-missing', 'a chore move carries chore');
  if (kind && kind !== 'chore' && 'chore' in m) no('chore-extra', `a ${kind} move carries no chore`);
  if ('wait' in m && kind !== 'ticket') no('wait-extra', `a ${kind} move carries no wait`);
  if ('wait' in m && kind === 'ticket') {
    const w = m.wait;
    if (!isObj(w) || Object.keys(w).sort().join() !== 'causes,until' || !Array.isArray(w.causes) || !w.causes.length || !(w.until === null || (typeof w.until === 'string' && DATE.test(w.until)))) no('wait-shape', JSON.stringify(w));
    else for (const c of w.causes) if (!isObj(c) || Object.keys(c).sort().join() !== 'ref,state,words' || !nonEmpty(c.ref) || !nonEmpty(c.words) || !WAIT_STATES.includes(c.state)) no('wait-cause', JSON.stringify(c));
  }
  if (kind === 'chore' && 'chore' in m) {
    const c = m.chore;
    if (!isObj(c) || Object.keys(c).some((k) => !CHORE_KEYS.includes(k)) || CHORE_KEYS.some((k) => !CHORE_OPTIONAL.includes(k) && !(k in c))) no('chore-keys', JSON.stringify(c));
    if (isObj(c)) {
      if (c.branch !== `chore-${m.subject.slice('chore:'.length)}`) no('chore-branch', `${c.branch} for ${m.subject}`);
      if (!(Number.isInteger(c.ahead) && c.ahead >= 0)) no('chore-ahead', JSON.stringify(c.ahead));
      if (!(c.pr === null || (isObj(c.pr) && Number.isInteger(c.pr.number) && c.pr.number > 0 && nonEmpty(c.pr.url) && Object.keys(c.pr).length === 2))) no('chore-pr', JSON.stringify(c.pr));
      if (!(Array.isArray(c.for) && c.for.every(nonEmpty))) no('chore-for', JSON.stringify(c.for));
      if ('goal' in c && !nonEmpty(c.goal)) no('chore-goal', JSON.stringify(c.goal));
    }
  }
  return e;
}

// The problems with a fixture file's wrapper: moves (moves --json), cache (run/cache/next-moves.json),
// pulse (pulse.next: one move).
export function wrapperErrors(kind, o) {
  const e = [];
  const no = (rule, detail) => e.push(`${rule}: ${detail}`);
  if (kind === 'pulse') {
    if (!isObj(o)) no('pulse-one', 'pulse.next is one move object');
    return e;
  }
  if (!isObj(o)) return ['wrap-keys: not an object'];
  if (o.next_move !== 1) no('wrap-version', JSON.stringify(o.next_move));
  if (!Array.isArray(o.moves)) no('wrap-moves', 'moves is not an array');
  const keys = kind === 'cache' ? ['next_move', 'at', 'moves'] : ['next_move', 'moves'];
  if (Object.keys(o).join() !== keys.join()) no('wrap-keys', `${Object.keys(o).join()} (want ${keys.join()})`);
  if (kind === 'cache') {
    if (!isIso(o.at)) no('cache-at', String(o.at));
    if (Array.isArray(o.moves)) for (const m of o.moves) if (kindOf(m?.subject) !== 'goal') no('cache-goal', `the cache holds goals' moves only: ${m?.subject}`);
  }
  return e;
}
