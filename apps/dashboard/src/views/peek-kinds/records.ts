// kit-998: an act's, a decision's, a retro's and a lesson's peek (index.html's peek-kinds lines 6332-6466).
import { pageTable } from '../autonomy';
import { sevBadge } from '../board';
import { ownerLesson } from '../data';
import { recordHref } from '../loop';
import { attrs, drawerFor, fmtObj, historySection, list, notFound, peekOf, psect, showDrawer, uniq } from '../peeks';
import { empty, esc, fmtDate, isDone } from '../shell';
import { shell } from '../shell/state';
import { actUnder, actView, allQuestions, answeredCard, authorityWords, dlink, fileHref, flink, linkify, scopeWords, ticketMap, tlink, when, who, words } from '../words';
import { wordsState } from '../words/state';
import { recBind } from './goal-peek';
import { lineageBlock } from './lineage';
// `Loose` is `any`: index.html's values have no declared types. A cast `(x as Loose)` or a `!` is a type only (SWC
// strips it; spec A4). Many are there because another view's stub returns `never`: the compiler reads the code
// after a call into one as unreachable and types its names `never`. That view's port makes them unneeded.
type Loose = any;


// ui-candidate: badge (apps-src@2: openAct writes HTML strings and src/shared/ui/'s components are React, so no component renders it)
export function openAct(id: Loose) {
  drawerFor('act', id);
  const a = ((shell.DATA as Loose).ooda.acts || []).find((x: Loose) => x.id === id);
  const p = peekOf('act', id);
  if (!a) return notFound('act', id, p, p?.error ? 'No such act.' : 'Older than the acts on the dashboard; its record is above.');
  const v = actView(a);
  const d = a.decision ? ((shell.DATA as Loose).ooda.decisions || []).find((x: Loose) => x.id === a.decision && x.kind === 'decision') : null;
  showDrawer(`<h2 id="drawer-title">${v.head}</h2>
    ${attrs({ id, peek: p, type: 'act', rec: a, computed: [
      ['Under', actUnder(a), 'What it carried out: a decision, your answer, a standing rule, or its own call.'],
    ] })}
    ${v.detail ? `<p class="ctx measure">${v.detail}</p>` : ''}
    ${lineageBlock(p)}
    ${knowledgeCited(p, 'What its instructions carried')}
    ${d ? psect('The decision it carried out', `<div>${dlink(d.id, d.what)}</div>${d.rationale ? `<div class="act-detail">${linkify(d.rationale)}</div>` : ''}<div class="meta">${authorityWords(d.under)} · ${esc(when(d.at))}${d.correction ? ` · <span class="badge high">corrected</span> ${esc(d.correction.reason)}` : ''}</div>`) : ''}
    ${citedBlock(p, a)}
    ${historySection(p, id)}`);
}
// What a call rested on, inline: your answer as you gave it, or the standing rule's words.
export function restsOn(approvedBy: Loose) {
  if (!approvedBy) return '';
  if (approvedBy.startsWith('q-')) { const q = allQuestions().find((x: Loose) => x.id === approvedBy); return q ? psect('The answer it rests on', answeredCard(q, { inPeek: true })) : ''; }
  const k = ((shell.DATA as Loose).ooda.knowledge || []).find((x: Loose) => x.id === approvedBy);
  return k ? psect('The standing rule it rests on', `<a class="linkish" href="#lesson/${encodeURIComponent(k.id)}">${esc(k.statement)}</a> <span class="muted">· ${esc(scopeWords(k.scope))}</span>`) : '';
}
// The knowledge a decision rests on (decide --on), or a start's prompt carried, in its own words
// (from its peek): what the call or the session had to go on.
export function knowledgeCited(p: Loose, title: Loose) {
  const ks = p?.record?.fields?.knowledge || [];
  return ks.length ? psect(title, `<ul>${ks.map((id: Loose) => { const x = p.cited?.[id]; return `<li>${linkify(id)}${x ? ` <span class="muted">${esc(words(x.kind ?? x.type))}${x.type === 'knowledge' && x.status && x.status !== 'accepted' ? `, ${esc(x.status)}` : ''}</span>${x.text ? `: ${linkify(String(x.text).slice(0, 160))}` : ''}` : ''}</li>`; }).join('')}</ul>`) : '';
}
// Records an object cites, in their own words (from its peek); what it rests on or was given has its own list.
export function citedBlock(p: Loose, o: Loose) {
  const given = new Set(p?.record?.fields?.knowledge || []);
  const c = Object.entries(p?.cited || {}).filter(([id]: Loose) => (!id.startsWith('q-') || !o?.approved_by || id !== o.approved_by) && !given.has(id));
  return c.length ? psect('What it cites', `<ul>${c.map(([id, x]: Loose) => `<li>${linkify(id)} <span class="muted">${esc(words(x.type))}${x.kind ? ` (${esc(words(x.kind))})` : ''}</span>${x.text ? `: ${linkify(String(x.text).slice(0, 160))}` : ''}</li>`).join('')}</ul>`) : '';
}
export function openDecision(id: Loose) {
  drawerFor('decision', id);
  const r = ((shell.DATA as Loose).ooda.decisions || []).find((x: Loose) => x.id === id && ['decision', 'act'].includes(x.kind));
  const p = peekOf('decision', id);
  if (!r) return notFound('decision', id, p, p?.error ? 'No such decision.' : 'Older than the decisions on the dashboard; its record is above.');
  const now = ((shell.DATA as Loose).ooda.trust || []).find((x: Loose) => x.class === r.class);
  const acts = r.kind === 'decision' ? r.acts.map((a: Loose) => ((shell.DATA as Loose).ooda.acts || []).find((y: Loose) => y.id === a) || { id: a }) : [];
  showDrawer(`<h2 id="drawer-title">${linkify(r.what)}</h2>
    ${attrs({ id, peek: p, type: r.kind, rec: r, computed: [
      ['Under', authorityWords(r.under), 'The trust it rested on when it was made.'],
      ['Its class now', now ? `${esc((wordsState.RUNG_WORDS as Loose)[now.rung])}${r.under?.rung && r.under.rung !== now.rung ? ` <span class="muted">(was ${esc((wordsState.RUNG_WORDS as Loose)[r.under.rung])} when decided)</span>` : ''}` : '', 'Where its kind of decision is on the trust ladder today, against when it was made.'],
    ] })}
    ${lineageBlock(p)}
    ${restsOn(r.under?.approved_by)}
    ${knowledgeCited(p, 'What it drew on (not its authority)')}
    ${r.kind === 'decision' && acts.length ? psect('Carried out by', `<ol class="tl">${acts.map((a: Loose) => `<li class="act"><time>${a.created_at ? esc(when(a.created_at)) : ''}</time><a class="linkish" href="#act/${encodeURIComponent(a.id)}">${a.what ? actView(a).head : esc(a.id)}</a></li>`).join('')}</ol>`) : ''}
    ${historySection(p, id)}`);
}
// A retro's own date is its write-up's (retros/<date>.md); the closing line can come a day later.
export const retroDate = (r: Loose) => { const m = /(\d{4}-\d{2}-\d{2})\.md$/.exec(r.file || ''); return fmtDate(m ? Date.parse(`${m[1]}T12:00:00Z`) : Date.parse(r.at)); };
// What a retro decided, in words where the log has them: a lesson's statement, an act's sentence.
export const retroRef = (x: Loose) => {
  const k = ((shell.DATA as Loose).ooda.knowledge || []).find((y: Loose) => y.id === x);
  if (k) return `<a class="linkish" href="#lesson/${encodeURIComponent(x)}">${esc(k.statement)}</a>`;
  const a = ((shell.DATA as Loose).ooda.acts || []).find((y: Loose) => y.id === x);
  if (a) return `${actView(a).head ?? esc(a.what)} <a class="linkish" href="#act/${encodeURIComponent(x)}">(the act)</a>`;
  const dd = ((shell.DATA as Loose).ooda.decisions || []).find((y: Loose) => y.id === x && y.kind === 'decision');
  if (dd) return `${dlink(x, dd.what)} (the decision)`;
  return linkify(x);
};
export function openRetro(id: Loose) {
  drawerFor('retro', id);
  const all = (shell.DATA as Loose).ooda.retro?.all || [];
  const i = all.findIndex((x: Loose) => x.id === id);
  const r = all[i];
  const p = peekOf('retro', id);
  if (!r) return notFound('retro', id, p, 'No such retro.');
  const file = r.file ? { title: `The write-up (${r.file.split('/').pop()})`, path: `docs/devteam/${r.file}` } : null;
  const nav = (x: Loose, w: Loose) => (x ? `<a class="linkish" href="#retro/${encodeURIComponent(x.id)}">${w} ${esc(retroDate(x))}</a>` : '');
  const nums = p?.numbers;
  const keys = nums?.now ? uniq([...Object.keys(nums.now), ...Object.keys(nums.prev || {})]) : [];
  const val = (v: Loose) => (v === null || v === undefined ? '–' : typeof v === 'object' ? fmtObj(v) || '–' : esc(v));
  showDrawer(`<h2 id="drawer-title">${esc(retroDate(r))}</h2>
    ${attrs({ id, peek: p, type: 'observation', computed: [
      ['What it decided', r.refs.length ? `<ul>${r.refs.map((x: Loose) => `<li>${retroRef(x)}</li>`).join('')}</ul>` : '', 'The lessons, decisions and acts it recorded, in words.'],
      ['Write-up', file ? `<a class="linkish" href="${esc(fileHref(file))}">${esc(file.title)}</a>` : '', 'The retro\'s document.'],
    ] })}
    <p class="ctx measure">${linkify(r.summary)}</p>
    ${keys.length ? psect('The numbers', `<div class="scroll"><table class="nums"><tr><th></th><th>This retro</th><th>The one before</th></tr>${keys.map((k: Loose) => `<tr><td>${esc(words(k))}</td><td>${val(nums.now[k])}</td><td>${val(nums.prev?.[k])}</td></tr>`).join('')}</table></div>`) : nums ? empty('None') : ''}
    <p class="meta">${[nav(all[i + 1], '← the one before,'), nav(all[i - 1], 'the next,')].filter(Boolean).join(' · ')}</p>
    ${historySection(p, id)}`);
}
// Which agents' instructions a piece of knowledge goes into, from its scope.
export function whoGets(k: Loose) {
  const sc = k.scope || 'project';
  const ts = [...ticketMap().values()].filter((t: Loose) => !isDone(t));
  if (sc === 'project') return 'every agent: the supervisor, planners and workers';
  if (sc.startsWith('component:')) { const c = sc.slice(10); const xs = ts.filter((t: Loose) => t.component === c); return `workers on component ${esc(c)}${xs.length ? `: now ${list(xs.map((t: Loose) => t.id), tlink)}` : ''}`; }
  if (sc.startsWith('feature:')) { const f = sc.slice(8); const xs = ts.filter((t: Loose) => t.feature === f); return `the planner and workers of ${flink(f)}${xs.length ? `: now ${list(xs.map((t: Loose) => t.id), tlink)}` : ''}`; }
  if (sc.startsWith('class:')) return `the supervisor, when it makes a ${esc(words(sc.slice(6)).toLowerCase())} call`;
  if (sc.startsWith('chore:')) return `the worker on the ${esc(sc.slice(6))} chore`;
  return esc(sc);
}
// ui-candidate: badge (apps-src@2: obsList writes HTML strings and src/shared/ui/'s components are React, so no component renders it)
export const obsList = (os: Loose) => (os?.length ? `<ul>${os.map((o: Loose) => `<li>${o.severity != null ? `<span class="badge ${sevBadge(o.severity)}">${esc(o.severity)}</span> ` : ''}${linkify(o.detail)} <span class="muted">· ${esc(words(o.kind))} · ${esc(who(o.by))} · ${esc(when(o.at))}</span></li>`).join('')}</ul>` : '');
// ui-candidate: loading (apps-src@2: openLesson writes HTML strings and src/shared/ui/'s components are React, so no component renders it)
export function openLesson(id: Loose) {
  drawerFor('lesson', id);
  const k = ((shell.DATA as Loose).ooda.knowledge || []).find((x: Loose) => x.id === id);
  const p = peekOf('lesson', id);
  if (!k) return notFound('knowledge', id, p, p?.error ? 'No such record.' : 'Retired, or older than the dashboard shows; its record is above.');
  const obs = p?.related || [];
  // its Evidence (what it names, from the peek's cited; an id the peek doesn't know stands alone) and Given to
  // (the starts whose prompts carried it, and how often its signal came back since), as tables the drawer's
  // one REC_BIND binds once a write
  const evidence = pageTable('lesson:evidence', ['What', 'Kind', 'When'], (k.evidence ?? p?.record?.fields?.evidence ?? []).map((eid: Loose) => {
    const x = p?.cited?.[eid];
    return x
      ? { cells: [esc(String(x.text ?? eid).slice(0, 160)), esc(words(x.kind ?? x.type)), esc(x.created_at ? when(x.created_at) : '')], sort: [undefined, undefined, x.created_at ?? null], open: recordHref(eid) }
      : { cells: [esc(eid), '', ''], open: recordHref(eid) };
  }));
  const since = (n: Loose) => (n == null ? 'no signal to follow' : n === 0 ? 'not seen since' : `seen again ${n} time${n === 1 ? '' : 's'} since`);
  const given = p === undefined ? '<p class="loading">Loading…</p>' : p?.error ? '' : pageTable('lesson:given', ['Session', 'Given', 'What changed after'], (p?.given_to || []).map((g: Loose) => ({
    cells: [esc(g.session), esc(g.at ? when(g.at) : ''), esc(since(g.since))], sort: [undefined, g.at ?? null, g.since ?? null], open: `#act/${encodeURIComponent(g.act)}`,
  })));
  recBind();
  showDrawer(`<h2 id="drawer-title">${esc(k.statement.length > 80 ? `${k.statement.slice(0, 80)}…` : k.statement)}</h2>
    ${attrs({ id, peek: p, type: 'knowledge', computed: [
      ['Goes to', k.status === 'accepted' ? whoGets(k) : `nobody yet: it is ${esc(k.status)}`, 'Whose instructions it is put into, from its scope; only accepted knowledge is.'],
    ] })}
    ${psect('Evidence', evidence)}
    ${given ? psect('Given to', given) : ''}
    ${k.plain ? `<p>${esc(k.plain)}</p>` : ''}
    ${ownerLesson(k) ? '<p><a class="linkish" href="#inbox">Keep or retire it in the Inbox</a></p>' : k.status === 'candidate' ? '<p class="muted">About how the agents work: the supervisor keeps or retires it itself.</p>' : ''}
    ${['candidate', 'accepted'].includes(k.status) && !ownerLesson(k) ? `<div class="row-inline"><button type="button" class="ghost" data-thread-on="${esc(`lesson:${k.id}`)}">Retire it</button></div>` : ''}
    ${lineageBlock(p)}
    ${obs.length ? psect('The signals it came from', obsList(obs)) : ''}
    ${citedBlock(p, k)}
    ${historySection(p, id)}`);
}
