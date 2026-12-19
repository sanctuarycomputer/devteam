// kit-998: a thread's, a planner's and a question's peek (index.html's peek-kinds lines 6674-6756).
import { PEEK_FAIL, fetchPeek, peekKey } from '../../lib/peeks-cache';
import { DAY } from '../../lib/shell-page';
import { flash, unflash } from '../../shared/flash/flash';
import { badgeHtml } from '../../shared/ui/badge';
import { cardHtml } from '../../shared/ui/card';
import { attachmentsState } from '../attachments/state';
import { boardCols } from '../board';
import { ago } from '../goals';
import { PEEK_ART_CTX, peekArtSection, peekArtifacts } from '../library';
import { matchedWords } from '../loop';
import { attrRow, attrs, decisionTitle, depGraph, designBlock, drawerFor, historySection, notFound, peekOf, psect, reviewList, showDrawer, threadOn } from '../peeks';
import { peeksState } from '../peeks/state';
import { empty, esc } from '../shell';
import { $ } from '../shell/page';
import { shell } from '../shell/state';
import { talkPlanner } from '../thread-parts/answer-chip';
import { allQuestions, answeredCard, cap, choicesOf, dlink, flink, glink, linkOf, linkify, qblock, qinline, qlink, questionCard, ticketMap, tlink, when, who, words } from '../words';
// `Loose` is `any`: index.html's values have no declared types. A cast `(x as Loose)` or a `!` is a type only (SWC
// strips it; spec A4). Many are there because another view's stub returns `never`: the compiler reads the code
// after a call into one as unreachable and types its names `never`. That view's port makes them unneeded.
type Loose = any;


export async function openThread(mid: Loose) {
  drawerFor('thread', mid);
  const by = mid.replace(/^m-\d{8}-\d{9}-/, '');
  const open = ((shell.DATA as Loose).open_messages || []).find((m: Loose) => m.id === mid);
  const ticket = ticketMap().has(by) ? by : ticketMap().has(open?.to) ? open.to : null;
  const p = peekOf('thread', mid);
  const tp = ticket ? peekOf('ticket', ticket) : null;
  if (ticket) (peeksState.DRAWER as Loose).deps = [['ticket', ticket, {}]];
  const msgs = (tp?.history || []).filter((l: Loose) => l.type === 'message' && l.op === 'new');
  const byId = new Map(msgs.map((m: Loose) => [m.id, m]));
  let root = byId.get(mid);
  while ((root as Loose)?.re && byId.has((root as Loose).re)) root = byId.get((root as Loose).re);
  const inThread = (m: Loose) => { let x = m; while (x) { if (x.id === (root as Loose)?.id) return true; x = x.re ? byId.get(x.re) : null; } return false; };
  const thread = root ? msgs.filter(inThread).sort((a: Loose, b: Loose) => a.at.localeCompare(b.at)) : [];
  // its ticket's peek failed (kit-739): the thread's place is left empty and an error flash under the peek's head
  // says why, with Retry reading it again; flashed again only when the error changes, cleared once it loads
  const said = ((openThread as Loose).said ??= new Map()), key = `thread-load:${mid}`;
  if (tp?.error) {
    if (said.get(key) !== tp.error) {
      said.set(key, tp.error);
      flash({ key, tone: 'error', clears: 'fix', at: 'peek', text: 'Could not load the thread:', detail: String(tp.error), action: { label: 'Retry', run: async () => {
        const pk = peekKey('ticket', ticket, {});
        PEEK_FAIL.delete(pk);
        await fetchPeek('ticket', ticket, {});
        if (peeksState.PEEKS.has(pk) && !(peeksState.PEEKS.get(pk) as Loose).error) { said.delete(key); unflash(key); }
      } } });
    }
  } else if (tp) { said.delete(key); unflash(key); }
  showDrawer(`<h2 id="drawer-title">${ticket ? `Thread on ${tlink(ticket)}` : 'Message'}</h2>
    ${attrs({ id: mid, peek: p, type: 'message', computed: [['From', esc(who(by)), 'Who sent it.']] })}
    ${!ticket ? '<p class="muted">Its thread is on the ticket\'s timeline.</p>' : tp === undefined ? '<p class="muted">Loading the thread…</p>' : tp.error ? '' : thread.length ? psect('The thread', thread.map((m: Loose) => cardHtml({ small: true, className: m.id === mid ? 'qcard' : undefined, html: `<div class="meta">${esc(who(m.by))} → ${esc(who(m.to))} · ${esc(words(m.kind || 'message'))} · ${esc(when(m.at))}</div><div>${linkify(m.text)}</div>` })).join('')) : `<p class="muted">Not on ${esc(ticket)}'s timeline.</p>`}
    ${ticket ? peekArtSection(peekArtifacts(shell.DATA, `ticket:${ticket}`, PEEK_ART_CTX())) : ''}
    ${historySection(p, mid)}`);
}
export function openPlanner(feature: Loose) {
  drawerFor('planner', feature);
  const pl = ((shell.DATA as Loose).planners || []).find((x: Loose) => x.feature === feature);
  const p = peekOf('planner', feature);
  const idTip = 'The planner\'s name: plan- and the feature it plans. Its tmux window and log file use it.';
  if (!pl) return showDrawer(`<h2 id="drawer-title">${esc(feature)}</h2>${attrs({ id: `plan-${feature}`, idTip, peek: p, noRecord: true, rec: { id: feature } })}${empty('None')}${historySection(p, `plan-${feature}`)}`);
  const draft = (p?.draft || []).map((t: Loose) => ({ ...t, stage: 'planned', depends_on: t.depends_on || [] }));
  showDrawer(`<h2 id="drawer-title">Planning ${esc(pl.title)}</h2>
    ${attrs({ id: `plan-${pl.feature}`, idTip, peek: p, noRecord: true, rec: { id: feature }, computed: [
      ['Status', `${esc(cap(ago(pl.minutes_silent)))}${pl.waiting ? ` · ${badgeHtml({ tone: 'high', html: pl.waiting.kind === 'limit' ? 'usage limit' : 'waiting on a prompt' })} ${esc(pl.waiting.line)}` : ''}${!pl.window ? ` · ${badgeHtml({ tone: 'medium', html: 'window gone' })} ${esc(pl.problem || '')}` : ''}`, 'How long since it last did anything, and whether it is stuck.'],
      ['Feature', flink(pl.feature), 'The feature it is planning.'],
      ['For goal', pl.goals.map(glink).join(', '), 'The goals the feature serves.'],
      ['Tickets so far', esc(pl.tickets), 'Tickets it has written into its plan.'],
      ['Waiting on you', (pl.waiting_on_owner || []).length ? `<ul>${pl.waiting_on_owner.map((x: Loose) => `<li>${qlink(x)}</li>`).join('')}</ul>` : '', 'Your open questions it is waiting on.'],
      ['Asked the supervisor', pl.waiting_on_supervisor.length ? `<ul>${pl.waiting_on_supervisor.map((m: Loose) => `<li>${esc((peeksState.MSG_WORDS as Loose)[m.kind] || m.kind)}: ${linkify(m.text)}</li>`).join('')}</ul>` : '', 'Messages to the supervisor it has had no reply to.'],
      ['Plan reviews', p?.plan_reviews ? reviewList(p.plan_reviews) || 'none yet' : '', 'Reviews of its plan so far.'],
      ['Branch', `<code>${esc(pl.branch)}</code>`, 'Where its plan is being written.'],
    ] })}
    <div class="row-inline">${talkPlanner(pl)}</div>
    ${designBlock(p?.design, 'Its design')}
    ${draft.length ? psect('Its draft', `<div class="board board-peek" style="--cols:1">${boardCols(draft, new Set(), { only: true, inert: true })}</div>${draft.length > 1 ? depGraph(draft) : ''}`) : ''}
    ${historySection(p, `plan-${feature}`)}`);
}
export function openQuestion(id: Loose) {
  const q = allQuestions().find((x: Loose) => x.id === id);
  drawerFor('q', id);
  const p = peekOf('q', id);
  if (!q) return notFound('question', id, p, p?.error ? 'No such question.' : '');
  const list2 = choicesOf(q);
  const used = ((shell.DATA as Loose).ooda.decisions || []).find((x: Loose) => x.kind === 'answer' && x.id === id)?.acts || [];
  const blocked = (q.blocks || []).map((b: Loose) => ticketMap().get(b) ? `${tlink(b)} <span class="muted">· ${esc((peeksState.STAGE_WORDS as Loose)[ticketMap().get(b).stage] || ticketMap().get(b).stage)}</span>` : linkify(b));
  const took = q.answered_at && q.asked_at ? Date.parse(q.answered_at) - Date.parse(q.asked_at) : null;
  // open: the Inbox's own card (kit-766), or, for a review or a secret, whose page or form stays in the Inbox, where to
  // answer it. Pressed, it says so until the data does.
  const open = q.status === 'open';
  const here = open && q.kind !== 'review' && !(q.secrets || []).length && !attachmentsState.ANSWERED.has(id);
  const said = open && attachmentsState.ANSWERED.has(id) ? cardHtml({ small: true, className: 'done', html: `<div class="answered-note"><i class="icon-circle-check" aria-hidden="true"></i> Answered: <b>${esc(attachmentsState.ANSWERED.get(id))}</b></div>` }) : '';
  const answer = !open ? answeredCard(q, { inPeek: true }) : said || (here ? questionCard(q, (shell.DATA as Loose).ooda, Object.fromEntries(((shell.DATA as Loose).ooda.reasons || []).map((r: Loose) => [r.id, r.means])), 'peek') : `<p class="meta"><a class="linkish" href="#inbox" data-q-inbox="${esc(id)}">Answer it in the Inbox</a>${q.kind === 'review' ? ', where its page is' : ', where its form is'}.</p>`);
  // the card's rule and trust boxes aren't in its HTML: a redraw puts them back
  const was = $('drawer-body')!.querySelector(`#p-q-${CSS.escape(id)}`);
  if (was && here) {
    const rule = !!(was.querySelector('input[data-rulebox]') as Loose)?.checked, auto = (was.querySelector('input[data-auto]:checked') as Loose)?.value;
    peeksState.AFTER.push(() => {
      const c = $('drawer-body')!.querySelector(`#p-q-${CSS.escape(id)}`);
      const rb = c?.querySelector('input[data-rulebox]');
      if (rb) (rb as Loose).checked = rule;
      if (auto !== undefined) { const r = [...(c?.querySelectorAll('input[data-auto]') ?? [])].find((x: Loose) => x.value === auto); if (r) (r as Loose).checked = true; }
    });
  }
  showDrawer(`<h2 id="drawer-title">${qinline(q.question, q.links)}</h2>
    ${attrs({ id, peek: p, type: 'question', front: open ? [['How it changes', attrRow('How it changes', attachmentsState.ANSWERED.has(id) ? 'Answered' : `${here ? 'Answer it below' : 'Answer it in the Inbox'}, or ${threadOn('q', id)}`, peeksState.KEY_TIPS['How it changes']), true]] : [], computed: [
      ['Status', esc(q.status), 'open, answered, defaulted or withdrawn.'],
      ['Settled', q.answered_at ? `${esc(when(q.answered_at))}${q.answered_by ? ` by ${esc(q.answered_by === 'owner' ? 'you' : q.answered_by)}` : ''}` : '', 'When it was answered, defaulted or withdrawn, and by whom.'],
      ['Took', took != null && ['answered', 'defaulted'].includes(q.status) ? esc(took < 3600e3 ? `${Math.max(1, Math.round(took / 60e3))} minutes` : took < 2 * DAY ? `${(took / 3600e3).toFixed(1)} hours` : `${(took / DAY).toFixed(1)} days`) : '', 'From asking to the answer.'],
      ['Matched', matchedWords(q), 'Whether your answer was its recommendation; only your own pick is evidence for more trust, never the supervisor’s reading of your words.'],
    ] })}
    ${!here && q.context ? `<div class="ctx measure">${qblock(q.context, q.links)}</div>` : ''}
    ${!here && list2.length ? `<ul class="measure">${list2.map((c: Loose) => `<li><b>${esc(c.label)}</b>${c.rec ? ' <span class="tag muted">(recommended)</span>' : ''}${c.detail ? (/\n/.test(c.detail) ? `<div class="ctx">${qblock(c.detail, q.links)}</div>` : ` · ${qinline(c.detail, q.links)}`) : ''}${c.effect ? (/\n/.test(c.effect) ? `<div class="ctx">For users:${qblock(c.effect, q.links)}</div>` : ` · For users: ${qinline(c.effect, q.links)}`) : ''}</li>`).join('')}</ul>` : ''}
    ${!here && (q.links || []).length ? `<div class="links">${q.links.map(linkOf).join('')}</div>` : ''}
    ${answer}
    ${blocked.length ? psect(open ? 'What it holds up' : 'What it held up', `<ul>${blocked.map((b: Loose) => `<li>${b}</li>`).join('')}</ul>`) : ''}
    ${used.length ? psect('What used it', `<ul>${used.map((x: Loose) => `<li>${x.startsWith('d-') ? dlink(x, decisionTitle(x)) : linkify(x)}</li>`).join('')}</ul>`) : ''}
    ${historySection(p, id)}`);
}
