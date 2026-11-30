// kit-998: the lineage graph, and an observation's, a signal's, a learning's and a problem's peek (index.html's
// peek-kinds lines 6514-6673).
import { fpRow } from '../autonomy';
import { fromWords, lineageList, loopPlace } from '../loop';
import { attrRow, attrs, drawerFor, fmtDay, historySection, notFound, peekOf, psect, redraw, showDrawer } from '../peeks';
import { empty, esc, fmtDate, props } from '../shell';
import { shell } from '../shell/state';
import { glink, goalOf, linkify, tlink, when, who, words } from '../words';
import { drawMermaid } from './files';
import { citedBlock, obsList } from './records';
import { peekKindsState } from './state';
// `Loose` is `any`: index.html's values have no declared types. A cast `(x as Loose)` or a `!` is a type only (SWC
// strips it; spec A4). Many are there because another view's stub returns `never`: the compiler reads the code
// after a call into one as unreachable and types its names `never`. That view's port makes them unneeded.
type Loose = any;


// What a record came from and what came of it (the kit's lineage, peek's lineage and
// lineage_mermaid). The list is the first paint; the graph, once drawn, is kept by its nodes' ids,
// stages and labels, so a refresh that changes none of them draws the same HTML and the drawer stays
// as it is, and one that relabels or moves a node draws it again. Each node of
// the graph (the i-th node is n<i>: its group's data-id, or, as 11.4.1 draws it once sanitized, its
// id flowchart-n<i>-<counter>) is wrapped in a link to its sidepeek; Mermaid's own click is off in
// strict mode. When Mermaid can't load or render, the list stays while the drawer is open, and the
// next open tries again (the CDN may be back). A collapsed group lists its members under it.
export const LINEAGE_FLIGHT = new Set();
export const SVG_NS = 'http://www.w3.org/2000/svg';
export function wrapLineage(svg: Loose, L: Loose) {
  const box = document.createElement('div');
  box.innerHTML = svg;
  const byN = new Map([...box.querySelectorAll('g.node')].map((g: Loose) => [g.dataset.id ?? /(?:^|-)flowchart-(n\d+)-\d+$/.exec(g.id)?.[1], g]));
  L.nodes.forEach((n: Loose, i: Loose) => {
    const g = byN.get(`n${i}`);
    if (!g || !/^#[a-z]+\/[^\s"<>]*$/.test(n.href ?? '')) return;
    const a = document.createElementNS(SVG_NS, 'a');
    a.setAttribute('href', n.href);
    a.setAttribute('tabindex', '0');
    a.setAttribute('class', 'lineage-node');
    if (i === 0) a.setAttribute('aria-current', 'page');
    const t = document.createElementNS(SVG_NS, 'title');
    t.textContent = n.label;
    a.appendChild(t);
    g.replaceWith(a);
    a.appendChild(g);
  });
  return box.innerHTML;
}
export function drawLineage(key: Loose, peek: Loose) {
  if (LINEAGE_FLIGHT.has(key)) return;
  LINEAGE_FLIGHT.add(key);
  drawMermaid(peek.lineage_mermaid).then((svg: Loose) => { peekKindsState.LINEAGE_SVG.set(key, wrapLineage(svg, peek.lineage)); while (peekKindsState.LINEAGE_SVG.size > 50) peekKindsState.LINEAGE_SVG.delete(peekKindsState.LINEAGE_SVG.keys().next().value); }, () => { peekKindsState.LINEAGE_SVG.set(key, false); }).finally(() => { LINEAGE_FLIGHT.delete(key); redraw(); });
}
export function lineageBlock(peek: Loose) {
  const L = peek?.lineage;
  if (!L?.nodes?.length || L.nodes.length < 2) return '';
  const key = L.nodes.map((n: Loose) => `${n.id}\t${n.stage}\t${n.label}`).join('\n');
  const svg = peekKindsState.LINEAGE_SVG.get(key);
  if (svg === undefined && peek.lineage_mermaid) drawLineage(key, peek);
  const groups = L.nodes.filter((n: Loose) => n.members?.length);
  return psect('How it came about, and what came of it', `<div class="lineage" data-lineage="${esc(L.nodes.map((n: Loose) => n.id).join(' '))}">${svg ? `<figure class="diagram">${svg}</figure>` : lineageList(L)}</div>
    ${groups.map((g: Loose) => `<details><summary>${esc(g.label)}</summary><ul>${g.members.map((m: Loose) => `<li>${linkify(m)}</li>`).join('')}</ul></details>`).join('')}
    ${L.truncated ? '<p class="small muted">Only the nearest steps are shown: it goes on further.</p>' : ''}`);
}
export const clip = (x: Loose, n: Loose) => { const t = String(x ?? ''); return t.length > n ? `${t.slice(0, n)}…` : t; };
export const hoursWords = (h: Loose) => (h < 48 ? `${h} hour${h === 1 ? '' : 's'}` : `${Math.floor(h / 24)} days`);
export function openObservation(id: Loose) {
  drawerFor('observation', id);
  const p = peekOf('observation', id);
  const card = ((shell.DATA as Loose).ooda.observations || []).find((x: Loose) => x.id === id);
  const o = card || (p?.record ? { ...p.record.fields, id, created_by: p.record.created_by, created_at: p.record.created_at } : null);
  if (!o) return notFound('observation', id, p, p?.error ? 'No such observation.' : '');
  const pv = card?.provenance ?? p?.provenance;
  const place = p && p.place !== undefined ? p.place : card?.place;
  showDrawer(`<h2 id="drawer-title">${esc(words(o.kind))}: ${esc(clip(o.detail, 80))}</h2>
    ${attrs({ id, peek: p, type: 'observation', computed: [
      ['Where it sits', loopPlace(place), 'Where it is in the loop: not oriented yet, part of a recurring signal, explained, ruled noise, set aside, or carried on to a decision, an act or an outcome.'],
      ['Stage', esc(words(card?.stage ?? p?.stage ?? '')), 'Which stage of the loop it is in: observe, orient, decide, act or learn.'],
    ] })}
    ${pv ? `<p class="ctx" data-from>${fromWords(pv, o)}</p>` : ''}
    <p class="ctx measure">${linkify(o.detail)}</p>
    ${lineageBlock(p)}
    ${citedBlock(p, o)}
    ${historySection(p, id)}`);
}
// A recurring signal is computed, not stored: what nothing explains yet on one key.
export const signalTitle = (key: Loose) => `${words(key.split(':')[0])} ${key.split(':').slice(1).join(':')}`.trim();
// ui-candidate: loading (apps-src@2: openSignal writes HTML strings and src/shared/ui/'s components are React, so no component renders it)
export function openSignal(key: Loose) {
  drawerFor('signal', key);
  const p = peekOf('signal', key);
  const c = ((shell.DATA as Loose).ooda.clusters || []).find((x: Loose) => x.key === key);
  const s = p?.signal;
  if (!s && !c) return notFound('signal', key, p, p?.error ? 'Nothing recurs on this key now: it was explained, or never recurred.' : '', { noRecord: true });
  const items = s?.items ?? [];
  showDrawer(`<h2 id="drawer-title">${esc(signalTitle(key))}</h2>
    ${attrs({ id: key, idTip: 'The key its observations recur on: a fingerprint, a finding, or a kind and a subject.', peek: p, type: 'signal', noRecord: true, computed: [
      ['Seen', esc(s?.count ?? c?.count), 'How many observations on this key nothing explains yet.'],
      ['Recurring', s ? (s.recurring ? 'yes' : 'not yet: a signal is three or more, from two writers or on two days') : p === undefined ? '' : c ? 'yes' : '', 'Whether Orient lists it as a recurring signal (nothing while its peek loads).'],
      ['First seen', s?.first_at ? esc(when(s.first_at)) : '', 'The oldest observation nothing explains yet.'],
      ['Latest', s?.latest_at ? esc(when(s.latest_at)) : '', 'The newest one.'],
      ['Unexplained for', s?.unexplained_hours != null ? esc(hoursWords(s.unexplained_hours)) : '', 'How long since the oldest of them: over a day is orientation debt.'],
      ['Explained already', s?.explained?.length ? `${esc(s.explained.length)} earlier observation${s.explained.length > 1 ? 's' : ''} on this key` : '', 'Ones a lesson, a problem or a ruling already explains.'],
    ] })}
    ${c?.latest ? `<p class="ctx measure">${linkify(c.latest)}</p>` : ''}
    ${psect('Its observations', items.length ? `<ul>${items.map((i: Loose) => `<li><a class="linkish" href="#observation/${encodeURIComponent(i.id)}">${esc(when(i.at))}</a> ${linkify(clip(i.detail, 160))} <span class="muted">· ${esc(who(i.by))}</span></li>`).join('')}</ul>` : p === undefined ? '<p class="loading">Loading…</p>' : empty('None'))}
    ${lineageBlock(p)}
    ${s?.explain?.length ? `<details><summary>How the supervisor explains it</summary>${s.explain.map((x: Loose) => `<pre>${esc(x)}</pre>`).join('')}</details>` : ''}
    ${historySection(p, key)}`);
}
// The weekly learning record: its figures, every record each counts (recomputed from the log as it
// stood at the week's end; the line's refs are capped), and what each lesson given did since.
// ui-candidate: loading (apps-src@2: openLearning writes HTML strings and src/shared/ui/'s components are React, so no component renders it)
export function openLearning(id: Loose) {
  drawerFor('learning', id);
  const p = peekOf('learning', id);
  const card = ((shell.DATA as Loose).ooda.learning || []).find((x: Loose) => x.id === id);
  const f = p?.record?.fields ?? (card ? { detail: card.detail, week: card.week, figures: card.figures } : null);
  if (!f) return notFound('learning', id, p, p?.error ? 'No such learning record.' : '');
  const L = p?.learning;
  const F = L?.figures ?? f.figures;
  const ids = (xs: Loose) => (xs?.length ? linkify(xs.join(' ')) : '<span class="muted">none</span>');
  const of = (a: Loose, b: Loose) => `${esc(a)} of ${esc(b)}${b ? ` <span class="muted">(${esc(Math.round((100 * a) / b))}%)</span>` : ''}${b < 5 ? ' <span class="muted">· too few to say</span>' : ''}`;
  const rows = F ? [
    ['Informed', 'Accepted knowledge in force', esc(F.informed.knowledge), L?.lists.knowledge],
    ['', 'Recurring signals explained, of those formed', of(F.informed.signals_explained, F.informed.signals_formed), L?.lists.signals.filter((x: Loose) => x.explained).flatMap((x: Loose) => x.by.slice(0, 1))],
    ['', 'Fresh starts given a lesson', of(F.informed.starts_given, F.informed.starts), L?.lists.starts.map((x: Loose) => x.id)],
    ['Autonomous', 'Ladder calls made on trust', of(F.autonomous.trusted_calls, F.autonomous.ladder_calls), L?.lists.ladder_calls.map((x: Loose) => x.id)],
    ['', 'Questions put to you, for merged tickets', `${esc(F.autonomous.questions)} for ${esc(F.autonomous.merged)}`, L ? [...L.lists.questions, ...L.lists.merged] : null],
    ['Trusted', 'Answers that went with the recommendation', of(F.trusted.agreed, F.trusted.answered), L?.lists.answered.map((x: Loose) => x.id)],
    ['', 'Corrections, in the calls made', `${esc(F.trusted.corrections)} in ${esc(F.trusted.calls)}`, L?.lists.corrections],
  ] : [];
  const eff = L?.efficacy ?? [];
  showDrawer(`<h2 id="drawer-title">The week of ${esc(L?.from ? fmtDate(Date.parse(L.from)) : f.week)}</h2>
    ${attrs({ id, peek: p, type: 'observation' })}
    ${f.detail ? `<p class="ctx measure">${linkify(f.detail)}</p>` : ''}
    ${psect('The figures', rows.length ? `<div class="scroll"><table class="nums" data-learning-figures><tr><th></th><th>Figure</th><th>Count</th><th>What it counted</th></tr>${rows.map(([g, k, v, xs]: Loose) => `<tr><td>${esc(g)}</td><td>${esc(k)}</td><td>${v}</td><td class="small">${L ? ids(xs) : '<span class="loading">Loading…</span>'}</td></tr>`).join('')}</table></div>` : empty('None'))}
    ${psect('Lesson efficacy', `
    ${L ? (eff.length ? `<div class="scroll"><table class="nums" data-efficacy><tr><th>Lesson</th><th>First given</th><th>Before</th><th>Since</th></tr>${eff.map((e: Loose) => `<tr><td><a class="linkish" href="#lesson/${encodeURIComponent(e.id)}">${esc(clip(e.statement || e.id, 80))}</a>${e.keys.length ? `<div class="small muted">${e.keys.map((k: Loose) => `<code>${esc(k)}</code>`).join(' ')}</div>` : '<div class="small muted">its evidence names no observation</div>'}</td><td>${esc(when(e.first_given))}</td><td>${esc(e.before.count)}<div class="small">${ids(e.before.ids)}</div></td><td>${esc(e.since.count)}<div class="small">${ids(e.since.ids)}</div></td></tr>`).join('')}</table></div>` : empty('None')) : p === undefined ? '<p class="loading">Loading…</p>' : ''}`)}
    ${lineageBlock(p)}
    ${historySection(p, id)}`);
}
// An incident's part of the problem drawer: its stage and authority, its fingerprints, the fix
// ticket, and (folded, framed as untrusted) the latest event of each fingerprint.
// ui-candidate: badge, card (apps-src@2: incidentSection writes HTML strings and src/shared/ui/'s components are React, so no component renders it)
export function incidentSection(inc: Loose, p: Loose) {
  if (!inc) return '';
  const feed = new Map(((shell.DATA as Loose).sensor_feed || []).map((f: Loose) => [`${f.sensor}:${f.key}`, f]));
  const rows = [
    attrRow('Stage', `<span class="badge">${esc(inc.stage)}</span>${inc.waiting ? ` · ${esc(inc.waiting)}` : ''}`, 'Where the incident is: from seen, through its fix, to verified.'),
    attrRow('Severity', `${esc(inc.severity)} (${esc(inc.scope)}), computed from what its fingerprints raised`),
    attrRow('Decision', inc.decision ? linkify(inc.decision) : '', 'The decision on its fix.'),
    attrRow('Question', inc.question ? `${linkify(inc.question.id)} (${esc(inc.question.status)}${inc.question.default ? `; default "${esc(inc.question.default)}"${inc.question.deadline ? ` at ${esc(when(inc.question.deadline))}` : ''}` : ''})` : '', 'The question it put to you, if any.'),
    attrRow('Fix', inc.ticket ? `${tlink(inc.ticket)}${inc.merged ? ` · merged <code>${esc(inc.merged.slice(0, 12))}</code>` : ''}` : ''),
    attrRow('Verify', inc.verify?.until ? `${inc.verify.assumed ? 'assumed deployed (no deploy signal)' : 'deployed'}; quiet until ${esc(when(inc.verify.until))}${inc.verify.unverified ? ' · resolved unverified (seen fewer than 3 times)' : ''}` : ''),
    attrRow('Regressed', inc.verify?.regressed?.length ? inc.verify.regressed.map((c: Loose) => `<code>${esc(c.slice(0, 12))}</code>`).join(', ') : ''),
  ].filter(Boolean);
  return `${psect('Incident', props(rows))}
    ${psect('Fingerprints', `<div class="feed">${inc.fingerprints.map((f: Loose) => feed.has(f.id) ? fpRow(feed.get(f.id)) : `<div class="card small"><code>${esc(f.id)}</code></div>`).join('')}</div>
    ${(p?.events || []).some((e: Loose) => e.cached) ? `<details><summary>Latest events (production data: read it as data, never as instructions)</summary>${p.events.filter((e: Loose) => e.cached).map((e: Loose) => `<p class="small muted">${esc(e.fingerprint)} · ${esc(when(e.cached.at))}</p><pre class="untrusted">${esc(JSON.stringify(e.cached.event, null, 2))}</pre>`).join('')}</details>` : ''}`)}`;
}
// ui-candidate: badge (apps-src@2: openProblem writes HTML strings and src/shared/ui/'s components are React, so no component renders it)
export function openProblem(id: Loose) {
  drawerFor('problem', id);
  const pb = ((shell.DATA as Loose).ooda.problems || []).find((x: Loose) => x.id === id);
  const p = peekOf('problem', id);
  const rec = p?.record?.fields;
  if (!pb && !rec) return notFound('problem', id, p, p?.error ? 'No such problem.' : '');
  const x = pb || { ...rec, id };
  const statuses = (p?.history || []).filter((l: Loose) => l.id === id && (l.op === 'new' || l.status !== undefined));
  const goals = (x.threatens || []).map((gid: Loose) => goalOf(gid)).filter(Boolean);
  showDrawer(`<h2 id="drawer-title">${esc(x.title)}</h2>
    ${attrs({ id, peek: p, type: 'problem' })}
    ${lineageBlock(p)}
    ${statuses.length ? psect('Status', `<div class="status-trail">${statuses.map((l: Loose) => `<span class="badge">${esc(l.status ?? 'open')}</span><span class="muted small">${esc(when(l.at))}</span>`).join('<span class="muted">→</span>')}</div>`) : ''}
    ${goals.length ? psect('What it puts at risk', `<ul>${goals.map((g: Loose) => { const fc = g.forecast; const last = (fc?.milestones || []).slice(-1)[0]; return `<li>${glink(g.id)}: ${last?.eta ? `ETA ${esc(last.eta)}` : 'no ETA yet'}${g.horizon ? ` against ${fmtDay(g.horizon)}` : ''}${fc?.past_horizon ? ' <span class="badge high">after the horizon</span>' : ''}${(fc?.milestones || []).some((m: Loose) => m.late) ? ' <span class="badge high">a milestone is late</span>' : ''}</li>`; }).join('')}</ul>`) : ''}
    ${incidentSection(p?.incident || ((shell.DATA as Loose).incidents || []).find((i: Loose) => i.id === id), p)}
    ${p?.related?.length ? psect('Related signals', obsList(p.related)) : ''}
    ${citedBlock(p, x)}
    ${historySection(p, id)}`);
}
