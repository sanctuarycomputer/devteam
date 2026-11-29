// kit-998: a goal's, a feature's, a story's, a release's, a wave's and a milestone's peek (index.html's peek-kinds
// lines 6197-6331).
import { filterTickets } from '../board';
import { ago, goalState, holdControl, planningFor } from '../goals';
import { PEEK_ART_CTX, peekArtSection, peekArtifacts } from '../library';
import { lineChart } from '../loop';
import { attrRow, attrs, depGraph, designBlock, drawerFor, historySection, list, notFound, peekKey, peekOf, progressBlock, psect, reviewList, showDrawer, uniq, unitOf } from '../peeks';
import { peeksState } from '../peeks/state';
import { empty, esc, fmtDate, isDone } from '../shell';
import { shell } from '../shell/state';
import { featureTitle, fileHref, flink, glink, goalOf, linkify, milestonesOf, mlink, qlink, rlink, slink, tlink, when, wlink, words } from '../words';
import { GOAL_PEEK, GOAL_PEEK_SECTIONS, openUpkeep } from './goal-peek';
import { impactBlock } from './tickets';
// `Loose` is `any`: index.html's values have no declared types. A cast `(x as Loose)` or a `!` is a type only (SWC
// strips it; spec A4). Many are there because another view's stub returns `never`: the compiler reads the code
// after a call into one as unreachable and types its names `never`. That view's port makes them unneeded.
type Loose = any;


// ui-candidate: badge (apps-src@2: openGoal writes HTML strings and src/shared/ui/'s components are React, so no component renders it)
export function openGoal(id: Loose) {
  if (id === 'upkeep') return openUpkeep();
  drawerFor('goal', id);
  const g = ((shell.DATA as Loose).ooda.goals || []).find((x: Loose) => x.id === id);
  const p = peekOf('goal', id);
  if (!g) return notFound('goal', id, p, 'It is not among the goals on the dashboard.');
  const R = (shell.DATA as Loose).ooda.roadmap;
  const s = goalState(g, R, (shell.DATA as Loose).questions || []);
  const r = R.goals.find((x: Loose) => x.id === id);
  const feats = (r?.features || []).map((f: Loose) => R.features[f]).filter(Boolean);
  const goalTickets = new Set(((shell.DATA as Loose).progress?.tickets || []).filter((t: Loose) => feats.some((f: Loose) => f.feature === t.feature)).map((t: Loose) => t.id));
  const asks = [...((shell.DATA as Loose).questions || []), ...((shell.DATA as Loose).ooda.answered || [])].filter((q: Loose) => q.goal === id || goalTickets.has(q.ticket) || (q.blocks || []).some((b: Loose) => goalTickets.has(b)) || (q.kind === 'goal-definition' && q.question.toLowerCase().includes(String(g.title).toLowerCase().split(':')[0])));
  const design = s.ask?.links?.[0] ?? (['ready', 'met'].includes(g.status) && g.check.design ? { title: 'The design', path: `docs/devteam/${g.check.design}` } : null);
  const verdicts = (g.updates || []).filter((u: Loose) => u.decision).map((u: Loose) => u.decision);
  const problems = ((shell.DATA as Loose).ooda.problems || []).filter((x: Loose) => (x.threatens || []).includes(id));
  const featIds = new Set(feats.map((f: Loose) => f.feature));
  // judgment calls only: acts under the constitution (merges, sessions started, tickets edited) are in the history
  const calls = ((shell.DATA as Loose).ooda.decisions || []).filter((x: Loose) => ['decision', 'act'].includes(x.kind) && !(x.kind === 'act' && x.under?.authority === 'constitution') && (x.refs || []).some((ref: Loose) => ref === id || goalTickets.has(ref) || featIds.has(ref)));
  const unit = g.measure?.unit === '%' ? '%' : '';
  const readings = (g.readings || []).map((x: Loose) => [Date.parse(x.at), x.value]);
  const marks = [...(g.forecast?.milestones || []).map((m: Loose) => ({ value: m.target, label: `${m.title} (${m.target}${unit})` })), ...(g.measure?.target != null ? [{ value: g.measure.target, label: `target ${g.measure.target}${unit}`, strong: true }] : [])];
  const items = filterTickets((shell.DATA as Loose).progress, `goal:${id}`);
  // the properties in the done-when's order (spec §5): Hold is the control (with why it is held), Why it
  // matters the impact block; the record's own Status, Priority, Milestones and Measured by move up (from
  // the dashboard's copy of the goal while the record loads)
  const reason = g.hold_view?.reason ?? p?.record?.fields?.hold?.reason ?? null;
  const hold = holdControl(g.id, g.hold_view, { status: g.status, restoring: g.restoring });
  const fmt = peeksState.ATTR!.goal.fmt;
  const front = [
    ['Status', attrRow('Status', esc(g.status ?? ''))],
    ['Hold', attrRow('Hold', hold || reason ? `${hold}${reason && g.hold_view?.mode !== 'run' ? `<div class="muted">${linkify(reason)}</div>` : ''}` : ''), true],
    ['Priority', attrRow('Priority', g.priority != null ? esc(g.priority) : '')],
    ['Why it matters', attrRow('Why it matters', impactBlock(g), 'How much the goal matters to the project, 1 to 4, judged by the supervisor against the strategy. It orders your Inbox, never the work: the goal\'s priority does that. If it is wrong, say what it is: your value stands.'), true],
    ['Milestones', attrRow('Milestones', (g.milestones || []).length ? fmt.milestones(g.milestones, { id }) : '')],
    ['Measured by', attrRow('Measured by', g.measure?.description ? fmt.measure(g.measure) : '')],
    ['Opened', null],
    ['How it changes', null],
  ];
  const ctx = { s, R, p, feats, items, readings, marks, unit, problems, calls };
  showDrawer(`<h2 id="drawer-title">${esc(g.title)}</h2>
    ${attrs({ id, peek: p, type: 'goal', rename: { Created: 'Opened' }, front, ctx: { unplanned: g.status === 'ready' ? (r?.unplanned || []).map((u: Loose) => u.n) : [] }, computed: [
      ['State', `<span class="badge ${s.tone}">${esc(s.label)}</span>`, 'Where the goal is: defining, waiting for your approval, planning, building, measuring, met, held or let go.'],
      ['Design', design ? `<a href="${esc(fileHref({ ...design, title: design.title || 'The design' }))}">${esc(design.title || 'The design')}</a>` : '', 'The design document its features implement.'],
      ['Forecast', (g.forecast?.milestones || []).length ? `<ol>${g.forecast.milestones.map((m: Loose) => `<li>${mlink(g.id, m.n, m.title)}: ${esc(m.target)}${unitOf(g.measure?.unit)}${m.by ? ` by ${esc(m.by)}` : ''} <span class="badge ${m.status === 'met' ? 'good' : m.late ? 'high' : m.status === 'current' ? 'low' : 'medium'}">${esc(m.status === 'met' ? 'met' : m.late ? 'late' : m.status)}</span><br><span class="muted">${m.status === 'met' ? 'reached' : `${m.features.length ? `${esc(m.points_left)} points left` : `about ${esc(m.estimate_tickets)} tickets, not planned yet`}${m.eta ? ` · ETA ${esc(m.eta)}` : ''}`}</span></li>`).join('')}</ol>${g.forecast.past_horizon ? '<span class="badge high">forecast after the horizon</span>' : ''}${g.forecast.rate_points_per_day > 0 ? '' : '<div class="muted">No measured rate yet</div>'}` : '', 'Each milestone: points left and an ETA at the recent rate.'],
      ['Features', feats.length ? `<ul>${feats.map((v: Loose) => `<li>${flink(v.feature)}: ${v.points_total - v.points_left} of ${v.points_total} points${v.done ? ', done' : ''}</li>`).join('')}</ul>` : '', 'The features planned for it, and how far each is.'],
      ['Planners', planningFor(g).length ? planningFor(g).map((x: Loose) => `<a href="#planner/${encodeURIComponent(x.feature)}">${esc(x.title)}</a> (${esc(ago(x.minutes_silent))})`).join(', ') : '', 'Planners working on its features now.'],
      ['Your verdicts', verdicts.length ? `<ul>${verdicts.map((d: Loose) => `<li><b>${esc(words(d.verdict))}</b>${d.notes ? `: ${esc(d.notes)}` : ''}</li>`).join('')}</ul>` : '', 'Every verdict you gave on its design, oldest first.'],
      ['Questions', asks.length ? `<ul>${asks.map((q: Loose) => `<li>${qlink(q.id, q.question)}${q.status === 'open' ? ' <span class="badge medium">open</span>' : ''}</li>`).join('')}</ul>` : '', 'Questions asked for it, or about its tickets.'],
    ] })}
    ${GOAL_PEEK.goal.map((sid: Loose) => GOAL_PEEK_SECTIONS[sid](g, ctx)).join('')}
    ${peekArtSection(peekArtifacts(shell.DATA, `goal:${id}`, PEEK_ART_CTX()))}
    ${historySection(p, id)}`);
}
export function openTicketSet({ kind, id, title, sub, computed = [], items, attr = {}, extra = '', q = {} }: Loose) {
  drawerFor(kind, id);
  (peeksState.DRAWER as Loose).q = { ...q, tickets: items.map((t: Loose) => t.id).join(',') };
  const p = peekOf(kind, id, (peeksState.DRAWER as Loose).q);
  showDrawer(`<h2 id="drawer-title">${title}</h2>
    ${attrs({ id, peek: p, type: kind, ...attr, computed })}
    ${sub ? `<p class="ctx measure">${sub}</p>` : ''}
    ${extra}
    ${psect('Progress', progressBlock(items))}
    ${historySection(p, id)}`);
}
export function openFeature(f: Loose) {
  const pr = (shell.DATA as Loose).progress, R = (shell.DATA as Loose).ooda.roadmap, rf = R.features[f];
  if (!rf && !pr.features.includes(f)) { drawerFor('feature', f); return notFound('feature', f, peekOf('feature', f), 'Not on the roadmap.'); }
  const items = pr.tickets.filter((t: Loose) => t.feature === f);
  const ms = ((shell.DATA as Loose).ooda.goals || []).flatMap((g: Loose) => milestonesOf(g).filter((m: Loose) => (m.features || []).includes(f)).map((m: Loose) => mlink(g.id, m.n, m.title)));
  const p = peeksState.PEEKS.get(peekKey('feature', f));
  const waves = uniq(items.map((t: Loose) => t.wave)).sort((a: Loose, b: Loose) => a - b);
  const live = items.filter((t: Loose) => t.stage !== 'superseded');
  openTicketSet({ kind: 'feature', id: f, title: esc(featureTitle(f)), sub: f === 'chores' ? 'Upkeep: tickets that serve no story.' : '', items, attr: { idTip: 'The feature\'s slug; its tickets\' ids start with their component.', noRecord: f === 'chores' }, computed: [
    ['Status', esc(rf?.status ?? ''), 'planned, building or done, from its tickets.'],
    ['Milestones', ms.join('<br>'), 'The goal milestones it counts toward.'],
    ['Releases', uniq([...(rf?.releases || []), ...items.map((t: Loose) => t.target_release)]).sort().map(rlink).join(', '), 'Releases its stories and tickets target.'],
    ['Waves', uniq(items.filter((t: Loose) => !isDone(t)).map((t: Loose) => t.wave)).sort((a: Loose, b: Loose) => a - b).map(wlink).join(', '), 'Waves its unfinished tickets are in.'],
    ['Planner', ((shell.DATA as Loose).planners || []).some((x: Loose) => x.feature === f) ? `<a class="linkish" href="#planner/${encodeURIComponent(f)}">planning now</a>` : '', 'A planner working on it now.'],
    ['Plan reviews', p?.plan_reviews ? reviewList(p.plan_reviews) || 'none yet' : '', 'Reviews of its plan PR while it is being planned.'],
  ], extra: `${designBlock(p?.design)}${live.length > 1 && f !== 'chores' ? psect('Dependencies', depGraph(live, { groups: waves.map((w: Loose) => [w ? `Wave ${w}` : 'No wave', live.filter((t: Loose) => t.wave === w)]) })) : ''}${peekArtSection(peekArtifacts(shell.DATA, `feature:${f}`, PEEK_ART_CTX()))}` });
}
export function openStory(sid: Loose) {
  const pr = (shell.DATA as Loose).progress, st = pr.stories[sid];
  if (!st) { drawerFor('story', sid); return notFound('story', sid, null, 'No such story.', { noRecord: true }); }
  openTicketSet({ kind: 'story', id: sid, title: esc(st.text ?? sid), items: pr.tickets.filter((t: Loose) => t.serves.includes(sid)), q: st.feature && st.feature !== 'chores' ? { rec: st.feature } : {},
    attr: { docType: 'feature', prefix: 'stories[].', pick: (fs: Loose) => { const x = (fs.stories || []).find((y: Loose) => y.id === sid); if (!x) return null; const { id: _, ...rest } = x; return rest; }, idTip: 'The story\'s id, stored on its feature.' },
    computed: [['Feature', st.feature ? flink(st.feature) : '', 'The feature the story belongs to.']] });
}
// ui-candidate: badge, gate-dot (apps-src@2: openRelease writes HTML strings and src/shared/ui/'s components are React, so no component renders it)
export function openRelease(r: Loose) {
  const pr = (shell.DATA as Loose).progress;
  const items = pr.tickets.filter((t: Loose) => t.target_release === r);
  const stories = Object.entries(pr.stories).filter(([, s]: Loose) => s.release === r).map(([id]: Loose) => id);
  const tagged = pr.tickets.some((t: Loose) => t.released_in === r);
  const storyDone = (s: Loose) => { const ts = pr.tickets.filter((t: Loose) => t.serves.includes(s)); return ts.length && ts.every(isDone); };
  const open = stories.filter((s: Loose) => !storyDone(s));
  const merged = items.filter(isDone).sort((a: Loose, b: Loose) => (b.merged_at || '').localeCompare(a.merged_at || ''));
  const p = peeksState.PEEKS.get(peekKey('release', r));
  const gates = p?.gates || [];
  openTicketSet({ kind: 'release', id: r, title: `Release ${esc(r)}`, items, attr: { idTip: 'The release\'s name; it is tagged once every story in it is done.', noRecord: true }, computed: [
    ['Tagged', tagged ? 'yes' : 'not yet', 'Whether the release has been tagged.'],
    ['Stories', stories.map((x: Loose) => `${slink(x)} ${esc(String(pr.stories[x].text ?? '').slice(0, 90))}${storyDone(x) ? ' <span class="badge good">done</span>' : ''}`).join('<br>'), 'Stories that target it.'],
    ['Features', uniq([...items.map((t: Loose) => t.feature), ...stories.map((x: Loose) => pr.stories[x].feature)]).map(flink).join(', '), 'Features with work in it.'],
  ], extra: `${psect('Readiness', `<ul>
      <li>${open.length ? `${open.length} of ${stories.length} stor${stories.length === 1 ? 'y' : 'ies'} still open: ${open.map(slink).join(', ')}` : stories.length ? `every story is done${tagged ? '' : ': ready to tag'}` : 'no stories target it'}</li>
      <li>${items.filter((t: Loose) => !isDone(t)).length} ticket${items.filter((t: Loose) => !isDone(t)).length === 1 ? '' : 's'} not merged</li>
      ${gates.length && !tagged ? `<li>checks at the last merge into it (${p.last_merge?.ticket ? tlink(p.last_merge.ticket) : 'a ticket'}, <code>${esc(String(p.last_merge?.sha ?? '').slice(0, 12))}</code>): ${gates.map((g: Loose) => `<span class="gate-dot ${g.ok ? 'ok' : 'fail'}">${g.ok ? '✓' : '✗'}</span> ${esc(g.gate)}`).join(' · ')}</li>` : ''}
    </ul>`)}
    ${psect('Changelog', merged.length ? `<ul>${merged.map((t: Loose) => `<li>${tlink(t.id)} <span class="muted">· merged ${esc(when(t.merged_at))}</span></li>`).join('')}</ul>` : empty('None'))}` });
}
export function openWave(w: Loose) {
  const items = (shell.DATA as Loose).progress.tickets.filter((t: Loose) => String(t.wave) === String(w));
  const before = (shell.DATA as Loose).progress.tickets.filter((t: Loose) => t.wave && t.wave < Number(w) && !isDone(t));
  openTicketSet({ kind: 'wave', id: String(w), title: `Wave ${esc(w)}`, sub: 'Tickets that can run at the same time once the waves before them have merged.', items, attr: { idTip: 'The wave\'s number: the waves before it merge first.', noRecord: true }, computed: [
    ['Features', uniq(items.map((t: Loose) => t.feature)).map(flink).join(', '), 'Features with tickets in it.'],
    ['Waiting on', before.length ? list(before.map((t: Loose) => t.id), tlink) : '', 'Unmerged tickets in earlier waves.'],
  ] });
}
// ui-candidate: badge (apps-src@2: openMilestone writes HTML strings and src/shared/ui/'s components are React, so no component renders it)
export function openMilestone(key: Loose) {
  const i = key.lastIndexOf(':');
  const gid = key.slice(0, i), n = Number(key.slice(i + 1));
  const g = goalOf(gid), m = milestonesOf(g).find((x: Loose) => x.n === n);
  if (!m) { drawerFor('milestone', key); return notFound('milestone', key, null, 'No such milestone.', { noRecord: true }); }
  const fs = new Set(m.features || []);
  const unit = g.measure?.unit === '%' ? '%' : '';
  const readings = (g.readings || []).map((x: Loose) => [Date.parse(x.at), x.value]);
  openTicketSet({ kind: 'milestone', id: key, title: `${esc(m.title)}`, sub: `Milestone ${n} of ${glink(gid)}`, items: (shell.DATA as Loose).progress.tickets.filter((t: Loose) => fs.has(t.feature)), q: { rec: gid },
    attr: { docType: 'goal', prefix: 'milestones[].', pick: (gf: Loose) => (gf.milestones || [])[n - 1] ?? null, idTip: 'Its goal\'s id and its number among the goal\'s milestones.' },
    computed: [
      ['Goal', glink(gid), 'The goal it is a milestone of.'],
      ['Status', esc(m.status ?? ''), 'met, current or later, from the goal\'s measure and its features.'],
      ['Forecast', m.eta ? `${esc(fmtDate(Date.parse(m.eta)))}${m.late ? ' <span class="badge high">late</span>' : ''}` : '', 'When it should be reached at the recent rate.'],
      ['Features', [...fs].map(flink).join(', '), 'Features planned toward it.'],
    ],
    extra: readings.length ? psect('Readings', lineChart([{ name: g.measure?.description || 'the measure', points: readings }], { marks: [{ value: m.target, label: `this milestone (${m.target}${unit})`, strong: true }], unit })) : '' });
}
