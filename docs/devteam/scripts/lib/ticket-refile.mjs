/* imports start */
import { CHORES } from './state.mjs';
import { UNSAFE_TEXT } from './links.mjs';
import { activeWorker } from './graph.mjs';
import { citing } from './questions.mjs';
import { decideAndAppend } from './engine/guard.mjs';
import { decisionFor } from './questions.mjs';
import { die } from './base.mjs';
import { doneElsewhereSha } from './graph.mjs';
import { features } from './graph.mjs';
import { flagStr } from './state.mjs';
import { flags } from './state.mjs';
import { fleetModeOf } from './holds.mjs';
import { holdWords } from './holds.mjs';
import { isActive } from './graph.mjs';
import { isHeld } from './graph.mjs';
import { isObj } from './canvas-command.mjs';
import { lineFits } from './log-sync.mjs';
import { listFlag } from './state.mjs';
import { logGet } from './log-sync.mjs';
import { logObjects } from './log-sync.mjs';
import { logWriter } from './log.mjs';
import { mergeShaFor } from './repos.mjs';
import { notSaved } from './answers.mjs';
import { nowIso } from './base.mjs';
import { onWholeLog } from './engine/answer.mjs';
import { out } from './base.mjs';
import { planners } from './panes.mjs';
import { questionView } from './log-sync.mjs';
import { supervisorOnly } from './log.mjs';
import { ticketGoals } from './holds.mjs';
import { ticketMode } from './holds.mjs';
import { tickets } from './graph.mjs';
import { upkeepOrVirtual } from './holds.mjs';
import { warn } from './base.mjs';
import { writerClass } from './log.mjs';
/* imports end */
/* ticket-refile start */
// ticket refile (kit-2064): the one way a ticket's feature changes. Its id, dependencies, touches, hold and
// earlier lines stay; its goals, priority and pause become the new feature's, which every reader takes from there.

const refileUsage = 'usage: ticket refile <id> --feature <feature> --serves <story>… --why "<why>" [--decision <d-…|q-…>] [--approved <q-…>]   |   ticket refile <id> --keep --why "<why>" [--decision <d-…|q-…>]';
const UPKEEP_KINDS = ['chore', 'spike', 'fix'];
const WHY_MAX = 300;
// What ticket add and ticket set may not be given: a judgement, a filing or another feature written by hand would
// have none of its command's checks.
export function handWritten(sub, id, body) {
  if (!isObj(body)) return;
  if ('judged' in body) die('judged is written by its own command: ticket judge <id> "<name>" --why "<why>" [--doc]');
  if ('filed' in body) die(`filed is written by its own command: ticket refile ${id} --feature <feature> --serves <story>… --why "<why>", or ticket refile ${id} --keep --why "<why>"`);
  // --decision here cites what settled a filing; anything else it does for a ticket (an incident's fix, an act) is the supervisor's
  const files = body.kind !== 'fix' && body.feature !== CHORES && !(Array.isArray(body.serves) && body.serves.length);
  if (sub === 'add' && citing() && !files && (/^q-/.test(citing()) || writerClass(logWriter()) !== 'supervisor')) die(`--decision: ${id} is ${body.kind === 'fix' ? 'a fix' : body.feature === CHORES ? `in ${CHORES}` : 'serving a story'}, so there is no filing to decide${writerClass(logWriter()) === 'supervisor' ? '' : ', and anything else it decides is the supervisor\'s'}`);
  if (sub === 'set' && 'feature' in body) die(`a ticket's feature changes by its own command: ticket refile ${id} --feature <feature> --serves <story>… --why "<why>"`);
}
const whyGiven = () => {
  const why = flagStr('why')?.trim();
  if (!why || why.length > WHY_MAX || UNSAFE_TEXT.test(why)) die(`--why "<why>" is one line of plain text, 1 to ${WHY_MAX} characters`);
  return why;
};
// The decision that says where ticket id belongs, in feature: one of the supervisor's that stands, or the owner's own Yes to a
// question of this command's class about this ticket, in that feature: its scope says so, or with no scope the one feature its
// words name. An answer about anything else decided nothing here.
function decisionGiven(id, feature) {
  if (flags.decision === undefined) return null;
  const cited = flagStr('decision') ?? '', o = logGet(cited), no = (why) => die(`--decision ${cited}: ${why}`);
  if (o?.type === 'decision') return decisionFor(cited).id;
  if (o?.type !== 'question') no('no such decision or question in the log');
  const v = questionView(o), about = scopeFeature(v);
  if (v.class !== 'refile-ticket' || v.ticket !== id) no(`that question doesn't ask where ${id} belongs (it was asked ${askedAs(v)})`);
  if (v.status !== 'answered') no(`that question is ${v.status}, so ${v.status === 'defaulted' ? 'the owner decided nothing by it' : 'it decided nothing'}`);
  if (!plainYes(v)) no(`the owner answered ${answerGiven(v)}, and only their own Yes to a recommended Yes decides where ${id} belongs`);
  if (about && about !== feature) no(`that question asks about ${about}, not ${feature}`);
  const names = about ? [about] : v.scope ? [] : [CHORES, ...features().keys()].filter((f) => tellsOf(v, f));
  if (names.length !== 1 || names[0] !== feature) no(`${v.scope ? `its --scope (${v.scope}) names no feature` : `it has no --scope, and its words name ${names.join(', ') || 'no feature'}`}, so it doesn't say that ${id} belongs in ${feature}: ask with --scope feature:${feature}`);
  const since = yesEnded(v, logGet(id) ?? { id, feature }, feature);
  if (since) no(`after it, ${since.id} ${heardAs(since)}, so it no longer decides where ${id} belongs`);
  return cited;
}
// The decision a ticket command's act carries out: a question's answer is kept in filed, and is no decision line.
export const actDecision = () => (/^q-/.test(citing() ?? '') ? undefined : citing());
// What ticket add keeps of why a ticket outside Upkeep serves no story; without both flags it only warns.
export function filedOnAdd(id, body) {
  if (body.feature === CHORES || body.kind === 'fix' || (Array.isArray(body.serves) && body.serves.length)) return {};
  const decision = decisionGiven(id, body.feature);
  if (!decision || !flagStr('why')) {
    warn(`${id} serves no story of ${body.feature}, and ${decision ? `${decision} is not kept as what decided that, with no --why beside it` : 'nothing says who decided that'}: the supervisor says so (ticket refile ${id} --keep --why "<why>" --decision ${decision ?? '<d-…|q-…>'}), or moves it where it belongs (ticket refile ${id} --feature <feature> --serves <story>… --why "<why>"). ticket add takes --decision and --why too`);
    return {};
  }
  return { filed: { feature: body.feature, why: whyGiven(), at: nowIso(), decision } };
}

const goalsSaid = (t) => ticketGoals(t).map((g) => `${g.id}${typeof g.priority === 'number' ? ` (priority ${g.priority})` : ''}`).join(', ') || 'no goal';
// When any of keys was last set on a log object, or when it was made.
const lastSet = (o, ...keys) => (o?.updates ?? []).filter((u) => keys.some((k) => u[k] !== undefined)).at(-1)?.at ?? o?.created_at ?? '';
// When the hold over this ticket began: after each thing that could have let it run before. That is the last change of
// its feature, of that feature's goals, and of each goal's hold or status (one since met may have been running). A
// feature that names no goal follows the fleet, so every goal counts there. Too late only means asking again.
const goalsOver = (t) => { const own = ticketGoals(t); return own.length ? own : [upkeepOrVirtual(), ...logObjects('goal')]; };
const holdBegan = (t) => [lastSet(t, 'feature'), lastSet(logGet(t.feature), 'goals'), ...goalsOver(t).map((g) => lastSet(g, 'hold', 'status'))].sort().at(-1);
// Whether the hold on a goal is the owner's. The last line's writer doesn't say: a fleet operation of the supervisor's goes over
// a hold of theirs, and its undo puts that back in the supervisor's name. So it is followed from line to line.
function ownersHold(g) {
  const under = new Map(), lines = (g.updates ?? []).filter((u) => u.hold);
  // held before its first line: in the line that made it, which only a hand writes
  let own = !lines.length || (lines[0].hold.prior?.mode ?? 'run') !== 'run';
  for (const { hold: h, by } of lines) {
    const on = h.mode !== 'run' || !!h.pause;
    if (h.undoes) own = on && (under.get(h.undoes) ?? true);
    else {
      if (h.fleet && !under.has(h.fleet)) under.set(h.fleet, own);
      own = on && (own || writerClass(by) === 'owner');
    }
  }
  return own;
}
// Whether all that holds a ticket is a drain the supervisor set, which is theirs to lift.
function supervisorsDrain(t) {
  // a feature with no goal follows the fleet (fleetMode), which a goal that holds itself is no part of
  const over = ticketGoals(t).length ? (g) => g.status !== 'met' : (g) => g.hold?.fleet && !['met', 'abandoned'].includes(g.status);
  const held = goalsOver(t).filter((g) => over(g) && fleetModeOf(g) !== 'run');
  return held.length > 0 && held.every((g) => fleetModeOf(g) === 'drain' && !ownersHold(g));
}
// Titles go in a command the supervisor can paste, so what a shell reads in quotes is dropped, here and where they are compared.
const unquoted = (x) => String(x ?? '').replace(/["`$\\]/g, '').replace(/\s+/g, ' ').trim();
const clipped = (x) => (unquoted(x).length > 90 ? `${unquoted(x).slice(0, 89).trimEnd()}…` : unquoted(x));
const featureTitle = (id) => (id === CHORES ? 'Upkeep' : logGet(id)?.title ?? id);
const namedIn = (text, words) => {
  const t = unquoted(text).toLowerCase(), w = unquoted(words).toLowerCase();
  for (let i = w ? t.indexOf(w) : -1; i >= 0; i = t.indexOf(w, i + 1)) if (!/[\p{L}\p{N}_-]/u.test(t[i - 1] ?? ' ') && !/[\p{L}\p{N}_-]/u.test(t[i + w.length] ?? ' ')) return true;
  return false;
};
// The command that asks the owner for a move: short whatever the titles, with the whole of them in its context. again: why it is
// asked again, when an earlier yes doesn't do.
const askForMove = (t, to, again, goes = ticketMode({ ...t, feature: to })) => `ask --class refile-ticket --scope feature:${to} --ticket ${t.id} --reasons goals-conflict --question "May the ticket ${clipped(t.title)} move to ${clipped(featureTitle(to))}? ${{ run: 'That would start it', drain: 'That would let it go on' }[goes] ?? 'It would wait there under that feature\'s hold'}." --context "The ticket: ${unquoted(t.title)}. It is in ${unquoted(featureTitle(t.feature))}, whose goal (${ticketGoals(t).map((g) => unquoted(g.title ?? 'Upkeep')).join(', ') || 'every goal'}) is ${holdWords(ticketMode(t))}. It would move to ${unquoted(featureTitle(to))}, whose work is ${holdWords(goes)}${{ run: '', drain: ': what was started before goes on there, and nothing new starts' }[goes] ?? ': it starts once that hold ends'}." --recommendation Yes${again ? ` --new-because "${again}"` : ''}`;
const askedAs = (v) => `${v.class ? `in class ${v.class}` : 'with no class'}, about ${v.ticket ?? 'no ticket'}`;
// An answer for a message, with all they gave beside it. One the supervisor recorded from chat or a thread has the owner's own
// words: of a thread, the whole turn, whatever part of it was recorded.
const ownWords = (v) => (v.turn ? logGet(v.turn)?.text : null) ?? v.said;
const asOneWord = (x) => String(x).trim().toLowerCase();
const answerGiven = (v, most = 80) => {
  const cut = (x) => String(x).replace(/\s+/g, ' ').trim().slice(0, most);
  return `"${cut(v.answer)}"${ownWords(v) && asOneWord(ownWords(v)) !== asOneWord(v.answer) ? `, in their words "${cut(ownWords(v))}"` : ''}${v.standing_rule ? `, with the rule "${cut(v.standing_rule)}"` : ''}${v.files?.length ? `, with a file (${cut(v.files.map((f) => f.name).join(', '))})` : ''}`;
};
// The owner's own Yes to a question that recommended Yes, never the supervisor's reading of an answer. "Yes — <note>" is that
// choice with a note, and a Yes recorded from chat or a thread is one as recorded: the move prints the note, their words, and a rule or file given with it.
// Other words that start with yes are not.
const asksYes = (v) => String(v.recommendation).trim().toLowerCase() === 'yes';
const plainYes = (v) => v.status === 'answered' && asksYes(v) && v.agreed_by_owner === true;
// Whether the owner answered a question, and not with a yes: words of their own that say neither are no yes.
const turnedDown = (v) => v.status === 'answered' && !/^yes\b/i.test(String(v.label ?? v.answer).trim());
// The feature a question's --scope names, or null: a scope that is missing, or names none of the log, says nothing about where.
const scopeFeature = (v) => {
  const id = /^feature:(.+)$/.exec(v.scope ?? '')?.[1];
  return id && (id === CHORES || logGet(id)?.type === 'feature') ? id : null;
};
const tellsOf = (v, f) => [f, featureTitle(f)].some((w) => namedIn(`${v.question}\n${v.context}`, w));
// Whether a question is surely about another move of its ticket. A scope typed wrong must not hide a no to this one, so it isn't
// when its words tell of this destination, nor when the scope is the feature the ticket is in now and it was asked since the ticket came there.
const askedElsewhere = (v, t, to) => {
  const id = scopeFeature(v);
  return !!id && id !== to && !tellsOf(v, to) && !(id === t.feature && v.asked_at > lastSet(t, 'feature'));
};
// An answer recorded from a thread was said when the owner wrote that turn, not when it was recorded.
const saidLastAt = (v) => (v.turn && logGet(v.turn)?.created_at) || (v.answered_at ?? v.asked_at);
// Whether v was said after a yes, or may have been. A yes from chat has no time but the one it was recorded at, and
// may have been given as soon as it was asked, so whatever was recorded since then may be later.
const saidSince = (v, yes) => (yes.channel === 'chat' ? (v.answered_at ?? v.asked_at) >= yes.asked_at : saidLastAt(v) >= saidLastAt(yes));
const heardAs = (v) => (v.status === 'open' ? 'asks the owner again' : `was answered ${answerGiven(v)}`);
// The owner's questions about where ticket t belongs, open or answered, in the order of their last word; of two at the same
// instant the one that is no yes comes last.
const askedAbout = (t) => logObjects('question').filter((q) => q.class === 'refile-ticket' && q.ticket === t.id).map(questionView).filter((v) => ['open', 'answered'].includes(v.status)).sort((a, b) => saidLastAt(a).localeCompare(saidLastAt(b)) || plainYes(b) - plainYes(a));
// Whether a question asks to take a ticket from where it is, with the feature it would go to in its words as in its scope: for a
// yes to keep it there, a no to that is the same answer, though every such question names the feature it is in.
const asksToLeave = (v, t, to) => {
  const id = scopeFeature(v);
  return to === t.feature && !!id && id !== to && [id, featureTitle(id)].some((w) => namedIn(v.question, w));
};
// The owner's plain no to another move, which says nothing against this one: the word alone, in the answer and in
// their own words where it was recorded from them, with no rule and no file, since any of those may say more. Any other word of
// theirs about another move does: a yes takes the ticket there, words of their own may, and a question still open may yet.
const plainNo = (v) => v.status === 'answered' && !v.standing_rule && !v.files?.length && [v.answer, ownWords(v) ?? v.answer].every((x) => asOneWord(x) === 'no');
const noElsewhere = (v, t, to) => plainNo(v) && (askedElsewhere(v, t, to) || asksToLeave(v, t, to));
// What ends a yes to have t in feature to: the last thing said of t since that isn't a yes to the same, or a plain no to another
// move. The same is this move's scope and words that tell of it, as for the yes itself. So a yes to keep it where it is, or to
// take it elsewhere, ends it as a no does, and a question still open does until it is answered.
const yesEnded = (yes, t, to, asked = askedAbout(t)) => asked.filter((v) => v.id !== yes.id && saidSince(v, yes) && !(plainYes(v) ? v.scope === `feature:${to}` && tellsOf(v, to) : noElsewhere(v, t, to))).at(-1);
// Why question qid is not the owner's yes to this move, or null. open: it waits for an
// answer that would do. again: why they may be asked once more.
function notTheYes(qid, t, to) {
  const no = (why, more = {}) => ({ why: `${qid} ${why}`, ...more });
  const o = logGet(qid);
  if (o?.type !== 'question') return no('is no question in the log');
  const v = questionView(o), answered = v.status === 'answered', again = (why) => (answered ? { again: why } : {});
  if (v.class !== 'refile-ticket' || v.ticket !== t.id) return no(`doesn't ask to re-file ${t.id} (it was asked ${askedAs(v)})`);
  if (v.scope !== `feature:${to}`) return no(`asks for a move to ${scopeFeature(v) ?? 'no feature it names with --scope'}, not to ${to}`, again(scopeFeature(v) ? 'the earlier question was asked as a move to another feature' : 'the earlier question did not say where the ticket goes'));
  if (answered && !plainYes(v)) return no(`recommended "${v.recommendation}" and the owner answered ${answerGiven(v)}: only their own Yes to a recommended Yes moves it`, turnedDown(v) ? {} : again('your earlier answer was not a plain yes to this move'));
  if (!asksYes(v)) return no(`recommends "${v.recommendation}", and only the owner's Yes to a recommended Yes moves it`);
  if (!tellsOf(v, to)) return no(`doesn't tell the owner it moves to ${to}: neither its question nor its context names it`, again('the earlier question did not say where the ticket goes'));
  const used = logObjects('act').find((a) => a.approved_by === qid);
  if (used) return no(`already approved ${used.id}`, again('your earlier yes was used for an earlier move, and the ticket is on hold again'));
  if (!(o.created_at > holdBegan(t))) return no(`was asked before the hold over ${t.id} as it stands now (since ${holdBegan(t)})`, again('the hold over this ticket changed after your earlier yes'));
  if (answered && !(saidLastAt(v) > holdBegan(t))) return no(`was answered from words the owner wrote before the hold over ${t.id} as it stands now (since ${holdBegan(t)})`, again('the hold over this ticket changed after your earlier yes'));
  return answered ? null : no(`is ${v.status}, not answered by the owner`, { open: v.status === 'open' });
}
// Why approved (or nothing) doesn't allow a move out of a hold, and what to do about it; null when it does. The owner's latest
// word decides: a yes counts until they say anything else of this ticket but a plain no to another move (yesEnded).
function notAllowed(t, to, approved) {
  const asked = askedAbout(t);
  // one that doesn't say where, or says it two ways, can't be a yes to this move, but it can be a no
  const mine = asked.filter((v) => !noElsewhere(v, t, to));
  const gap = approved ? notTheYes(approved, t, to) : null;
  const stop = approved && !gap ? yesEnded(questionView(logGet(approved)), t, to, asked) : null;
  if (approved && !gap && !stop) return null;
  const why = gap?.why ?? (stop ? `after ${approved}, ${stop.id} ${heardAs(stop)}` : 'no --approved was given');
  const yes = mine.filter((v) => !yesEnded(v, t, to, asked) && !notTheYes(v.id, t, to)).at(-1);
  if (yes) return `${why}. ${yes.id} is the owner's yes to it: give --approved ${yes.id}`;
  const open = mine.filter((v) => v.status === 'open').at(-1), last = mine.filter((v) => v.status === 'answered').at(-1);
  // a last answer that would do, and doesn't count, gives way to the one that ends it
  const heard = last && !notTheYes(last.id, t, to) ? yesEnded(last, t, to, asked) : last;
  if (open) {
    const lacks = notTheYes(open.id, t, to);
    return `${why}. ${lacks.open ? `${open.id} asks the owner for it already: wait for their answer, or withdraw it` : `${lacks.why}: ${askedElsewhere(open, t, to) ? 'wait for their answer, or ' : ''}withdraw it`}, then run this again`;
  }
  const stays = heard && plainYes(heard) && scopeFeature(heard) === t.feature;
  if (heard && (turnedDown(heard) || stays)) return `${why}. ${why.includes(heard.id) ? '' : `${heard.id} ${heardAs(heard)}. `}Their answer stands${heard.scope === `feature:${to}` ? '' : ', unless it was about another move: then ask about this one yourself'}`;
  const again = heard ? notTheYes(heard.id, t, to)?.again : asked.length ? 'the earlier question was about moving this ticket somewhere else' : undefined;
  return `${why}. Ask: ${askForMove(t, to, again)}, then ticket refile … --approved <q-…>`;
}
// Every check of a re-file or a keep, on the log as it is read now. It refuses by die, or gives what to write and say.
function refiled(id) {
  const t = logGet(id);
  if (t?.type !== 'ticket') die(`no ticket ${id}`);
  const closed = !isActive(t) ? (t.dropped ? 'dropped' : `superseded by ${t.superseded_by}`) : mergeShaFor(id) ? 'merged' : doneElsewhereSha(id) ? 'done elsewhere' : null;
  if (closed) die(`${id} is ${closed}: a closed ticket keeps its feature`);
  const why = whyGiven(), from = t.feature, decision = decisionGiven(id, flags.keep !== undefined ? from : flagStr('feature')?.trim());
  if (flags.keep !== undefined) {
    const had = t.filed?.feature === from ? t.filed.decision : undefined;
    return { set: {}, filed: { feature: from, why, keep: true, decision: decision ?? had }, what: `kept ticket ${id} in ${from}: ${why}`, refs: [id, from], said: [`kept ${id} in ${from}`] };
  }
  const to = flagStr('feature')?.trim(), f = to === CHORES ? null : logGet(to);
  // none says no story on purpose; the flag left out, or with no value, says nothing
  const stories = [undefined, true].includes(flags.serves) ? [] : listFlag('serves').flatMap((s) => String(s).split(',')).map((s) => s.trim()).filter(Boolean);
  const serves = [...new Set(stories.filter((s) => s !== 'none'))];
  if (to === from) die(`${id} is in ${to} already: ticket set ${id} changes what it serves, and ticket refile ${id} --keep --why "<why>" says it fits`);
  if (to !== CHORES && f?.type !== 'feature') die(`no feature "${to}" in the log`);
  if (to === CHORES && !UPKEEP_KINDS.includes(t.kind)) die(`${id} is a ${t.kind} ticket: ${CHORES} takes only chore, spike and fix tickets`);
  if (to !== CHORES && t.kind === 'fix') die(`${id} is a fix ticket: those stay in ${CHORES}`);
  const moved = { ...t, feature: to, serves }, goals = ticketGoals(moved);
  if (to !== CHORES && goals.length && goals.every((g) => ['met', 'abandoned'].includes(g.status))) die(`every goal of ${to} is met or let go (${goals.map((g) => g.id).join(', ')}): work filed there would never run`);
  if (serves.length && stories.includes('none')) die('--serves none says it serves no story: name the stories, or none, not both');
  if (!stories.length && to !== CHORES) die(`say which stories of ${to} it serves: --serves <story>…, or --serves none`);
  const lacks = serves.filter((s) => !(f?.stories ?? []).some((x) => x.id === s));
  if (lacks.length) die(`${to} has no story ${lacks.join(', ')}${f?.stories?.length ? ` (it has ${f.stories.map((x) => x.id).join(', ')})` : to === CHORES ? ': leave --serves out' : ''}`);
  if (!serves.length && !UPKEEP_KINDS.includes(t.kind)) die(`a ${t.kind} ticket serves at least one story of ${to}: --serves <story>…`);
  if (!serves.length && !t.notes) die(`${id} would serve no story and has no notes saying why: ticket set ${id} --json '{"notes": "<why>"}' first`);
  if (!serves.length && to !== CHORES && !decision) die(`${id} would serve no story of ${to}: name who decided that, --decision <d-…|q-…> (a q-… is the owner's Yes to: ask --class refile-ticket --ticket ${id} --scope feature:${to} --reasons goals-conflict --recommendation Yes …)`);
  const others = [...tickets().values()].filter((x) => x.id !== id && x.feature === from && isActive(x));
  const bare = (features().get(from)?.stories ?? []).map((s) => s.id).filter((s) => (t.serves ?? []).includes(s) && !others.some((x) => (x.serves ?? []).includes(s)));
  if (bare.length) die(`${id} is the last ticket serving ${bare.join(', ')} of ${from}, and a story no ticket serves fails validate on every branch: re-plan that story first`);
  const was = ticketMode(t), now = ticketMode(moved), approved = flagStr('approved')?.trim();
  if (now !== 'run' && activeWorker(id)) die(`${id} has a worker in flight and ${to}'s work is ${holdWords(now)}: the move would strand it. End or park the worker first`);
  // wherever it goes: another hold may be one the supervisor lifts alone, and a drain lets started work go on
  const leaves = was !== 'run' && !supervisorsDrain(t);
  if (flags.approved !== undefined && !leaves) die(`this move needs no yes of the owner's, so it takes no --approved (${from} is ${holdWords(was)}, ${to} is ${holdWords(now)})`);
  if (leaves) {
    const no = notAllowed(t, to, approved);
    if (no) die(`${from}'s work is ${holdWords(was)} and ${to}'s is ${holdWords(now)}, so this move needs the owner's yes: ${no}`);
  }
  const planner = planners().some((p) => p.feature === from);
  return {
    set: { feature: to, serves }, approved: leaves ? approved : undefined,
    filed: { feature: to, why, decision: decision ?? undefined },
    what: `re-filed ticket ${id} from ${from} to ${to}: ${why}`, refs: [id, from, to],
    said: [
      `re-filed ${id}: ${from} -> ${to}`,
      `  serves: ${(t.serves ?? []).join(', ') || 'no story'} -> ${serves.join(', ') || 'no story'}`,
      `  goals: ${goalsSaid(t)} -> ${goalsSaid(moved)}`,
      `  its work: ${holdWords(was)} -> ${holdWords(now)}${isHeld(t) ? '; its own hold stays' : ''}`,
      ...(leaves ? [`  the owner's answer to ${approved}: ${answerGiven(questionView(logGet(approved)), 2000)}`] : []),
      ...(planner ? [`  plan-${from} can no longer change ${id}: a line it writes from now on changes nothing (its branch plan/${from} is open, so tell it)`] : []),
    ],
  };
}
export function ticketRefile(id) {
  supervisorOnly('ticket refile');
  const keep = flags.keep !== undefined;
  if (!id || flagStr('why') === undefined || (keep ? flags.keep !== true || ['feature', 'serves', 'approved'].some((k) => flags[k] !== undefined) : !flagStr('feature')?.trim())) die(refileUsage);
  let plan, saved;
  // the ticket and its features, the goals and their holds, who works on it, the owner's answer and its one use
  const watch = (l) => ['ticket', 'feature', 'goal', 'question', 'decision', 'act', 'phase'].includes(l.type);
  const lines = (p, now) => [
    { type: 'ticket', op: 'set', id, ...p.set, filed: { ...p.filed, at: new Date(now).toISOString() } },
    { type: 'act', class: 'refile-ticket', decision: actDecision(), what: p.what, refs: p.refs, reversible: true, approved_by: p.approved },
  ];
  const check = () => {
    plan = refiled(id);
    if (lines(plan, 0).some((l) => !lineFits(l, 'supervisor'))) die('its log lines would be too long: shorten --why, or name fewer stories');
    return plan;
  };
  try { saved = decideAndAppend({ ...onWholeLog(watch), by: 'supervisor', check, lines }); } catch (e) { return notSaved(e); }
  if (saved.missing.length) warn(`${id} is ${keep ? 'kept' : 're-filed'}, but the act that records it is not saved (${saved.why})`);
  out(plan.said.join('\n'));
}
/* ticket-refile end */
