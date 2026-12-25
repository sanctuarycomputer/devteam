// kit-998: a ticket's peek (index.html's peek-kinds lines 5892-5931): openTicket and its impact block.
import { badgeHtml } from '../../shared/ui/badge';
import { compoundBox } from '../attachments';
import { PEEK_ART_CTX, peekArtSection, peekArtifacts } from '../library';
import { attrs, depGraph, drawerFor, gateTable, historySection, list, notFound, peekOf, phaseStrip, psect, reviewList, showDrawer, spendChart } from '../peeks';
import { peeksState } from '../peeks/state';
import { empty, esc } from '../shell';
import { shell } from '../shell/state';
import { cap, dlink, linkOf, linkify, rlink, ticketMap, tlink, when, wlink } from '../words';
import { wordsState } from '../words/state';
// `Loose` is `any`: index.html's values have no declared types. A cast `(x as Loose)` or a `!` is a type only (SWC
// strips it; spec A4). Many are there because another view's stub returns `never`: the compiler reads the code
// after a call into one as unreachable and types its names `never`. That view's port makes them unneeded.
type Loose = any;


// ---- the openers ----
export async function openTicket(id: Loose) {
  drawerFor('ticket', id);
  const p = peekOf('ticket', id);
  if (!p || p.error) return notFound('ticket', id, p, p?.error ? 'No such ticket.' : '');
  const pt = ((shell.DATA as Loose).progress?.tickets || []).find((x: Loose) => x.id === id);
  const t = { ...p.ticket, ...(pt || {}) };
  const all = [...ticketMap().values()];
  const near = [t, ...all.filter((x: Loose) => (p.deps.waits_on || []).includes(x.id) || (p.deps.blocks || []).includes(x.id))];
  showDrawer(`<h2 id="drawer-title">${esc(t.title)}</h2>
    ${attrs({ id, peek: p, type: 'ticket', computed: [
      ['Status', `${pt?.done_elsewhere ? '<span class="badge medium">done elsewhere</span> closed by the supervisor: it merged nothing, so its close skipped merge\'s gates and reviews' : esc(cap((peeksState.STAGE_WORDS as Loose)[t.stage] || t.stage))}${t.phase && !peeksState.DONE_STAGES.includes(t.stage) ? ` · agent ${esc((wordsState.PHASE_WORDS as Loose)[t.phase] || t.phase)}` : ''}${t.waiting ? ` · ${badgeHtml({ tone: 'high', html: t.waiting.kind === 'limit' ? 'usage limit' : 'waiting on a prompt' })} ${esc(t.waiting.line)}` : ''}`, 'Where it is now, from its approvals, its agent\'s last phase and its merge.'],
      ['Documents', p.files.length ? `<div class="links">${p.files.map(linkOf).join('')}</div>` : '', 'Its spec, plan and verification, from its branch until it merges, then from main.'],
      ['Reviews', reviewList(p.reviews), 'Each review of its spec, plan and code, and its verdict.'],
      ['Blocks', list(p.deps.blocks, tlink), 'Tickets that wait on this one.'],
      ['Wave', pt?.wave ? wlink(pt.wave) : '', 'The batch of tickets that can run at the same time once the waves before them merge.'],
      ['Ships in', pt?.target_release ? rlink(pt.target_release) : '', 'The release its stories target.'],
      ['Spent', ticketMap().get(id)?.usd ? `$${esc(ticketMap().get(id).usd.toFixed(2))} so far (its worker and reviewers)` : '', 'What its worker and reviewers have spent, from their session logs.'],
      ['Branch', t.branch ? `<code>${esc(t.branch.replace(/^refs\/(heads|remotes\/origin)\//, ''))}</code>` : '', 'Where its work is.'],
      ['Merged', t.merge_sha ? `<code>${esc(t.merge_sha.slice(0, 12))}</code>${pt?.done_elsewhere ? ` · done elsewhere${pt.done_elsewhere.pr ? ` (#${esc(pt.done_elsewhere.pr)})` : ''}: ${esc(pt.done_elsewhere.why)}` : ''}` : '', 'The commit it landed as on main (closed done elsewhere: the commit the supervisor named as doing its work).'],
    ] })}
    ${p.handoff ? psect('Handoff', `<div class="handoff"><pre>${esc(p.handoff.text)}</pre><div class="meta">${esc(p.handoff.where)}</div></div>`) : ''}
    ${phaseStrip(p.history, t.merged_at)}
    ${gateTable(p.history)}
    ${spendChart(p.spend)}
    ${near.length > 1 ? psect('Dependencies', depGraph(near, { focus: id })) : ''}
    ${peekArtSection(peekArtifacts(shell.DATA, `ticket:${id}`, PEEK_ART_CTX()))}
    ${historySection(p, id)}`);
}
// A goal's impact: the words, why, who said so, and the owner's way to give it another value (a
// correction of the goal-impact decision that carries the impact the owner gives; it stands).
export function impactBlock(g: Loose) {
  const i = g.impact;
  if (!i) return ['ready', 'draft'].includes(g.status) ? empty('None') : '';
  const key = `imp:${i.decision}`;
  return `<b>${esc(cap(i.words))}</b> <span class="muted">(${esc(i.level)} of 4)</span>${i.rationale ? `<div>${linkify(i.rationale)}</div>` : ''}
    <div class="muted">${i.by === 'owner' ? 'You set it' : 'Judged by the supervisor'} ${esc(when(i.at))} · ${dlink(i.decision, 'the decision')} · <a class="linkish" href="#file?path=docs%2Fdevteam%2Fproject%2Fstrategy.md&amp;title=Strategy">the strategy</a>${i.rejudge ? ` · corrected (${esc(i.correction)}); the supervisor is judging it again` : ''}</div>
    <button class="ghost" data-correct="${esc(key)}">${i.by === 'owner' ? 'Change it' : 'Wrong?'}</button>
    <div class="row-inline" hidden data-correct-form="${esc(key)}"><select data-impact="${esc(key)}" aria-label="What it is">${[4, 3, 2, 1].map((n: Loose) => `<option value="${n}"${n === i.level ? ' selected' : ''}>${n}: ${esc((shell.DATA as Loose).ooda.impact_words[n])}</option>`).join('')}</select>${compoundBox({ key: `c:${key}`, field: `<textarea data-reason="${esc(key)}" rows="1" placeholder="Why (the supervisor keeps it as a lesson)"></textarea>`, button: `<button class="ghost" data-correct-send="${esc(key)}">Send</button>` })}<span class="err" id="e-${esc(key)}"></span></div>`;
}
