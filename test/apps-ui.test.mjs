// kit-1041: the shared UI components of apps/dashboard/src/shared/ui/ (apps-src@2, apps/dashboard/APPS.md).
// Each renders exactly the DOM today's markup has for the same input, so a port that renders one keeps every
// COMPAT.md item it covers. EXPECT holds, for every specimen of every component, the markup it must render:
// a shared helper's output (U2 runs the helper from index.html, in node:vm, and compares; in the package, with
// no index.html, the app's own helper), or a template's
// (its `from` is the template in index.html, and the html must match it with each ${…} as a wildcard).
// kit-1042 (the dashboard's sweep) adds 11 components, the views' renders of them (SWEEP), the CSS rules that
// moved into a component's own <name>.css (MOVED), and the string forms (STRING_FORMS, ruling
// d-20261203-032557515). kit-1043 (the hub's sweep) adds menu-pop, the hub's sites of the components
// (HUB_SWEEP, and per site the base's text that built it, HUB_GONE), and the hub's moved rules (HUB_MOVED).
// Always (main's CI too, nothing built): the components are the 41, each specimens file's titles are its
// EXPECT keys (U1); every entry is its helper's output or matches its template (U2); each component keeps the
// conventions: typed props, imports from react, a sibling or its own ./<name>.css only, no data, no API, no
// effect (U3); every class-like word it holds is styled by kit-988's shell CSS, by a component's own CSS, or by
// no CSS at all (U4); each site file of the sweep imports and renders its components and holds no marker (U6);
// each moved rule is in its component's CSS byte for byte and in no view's (U7); no hub view or shared module holds a
// marker, and each hub site renders its component (U10); each hub moved rule is in its component's CSS and not
// in hub-shell.css (U11). In the tree, with Chrome, one
// project, dashboard server and Chrome for the four (U12 too): the tree's built dashboard at /#design-system, where each
// specimen's DOM equals its EXPECT markup, parsed in the same page, node by node, and every class on it is
// kit-988's, an icon, a word of a component's source, or its specimen's (U5); every specimen of every component
// with a string form renders, through it, the DOM its React form does, and an exact one its EXPECT bytes (U8,
// the ui folder compiled by test/lib/ui-forms.mjs); on /, every rule of every component's own CSS loads after
// shell.css and before the view CSS it moved from, or, for compound-box (AFTER_VIEW), after its last rule (U9); on the hub's built page, every copy of each hub moved rule
// loads after layout.css and before hub-shell.css (U12).
// When index.html changes on main after kit-1041's base, an entry whose helper or template changed is a todo
// that names it (the sweeps, kit-1042/1043, reconcile), never a failure, and the file always loads.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import nodeModule, { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { canDrive, openChrome } from './lib/chrome.mjs';
import { PORTS, bareProject, startDashboard } from './lib/kit.mjs';
import { uiForms } from './lib/ui-forms.mjs';
import { cliRead } from './lib/cli-source.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(here, '..');
const DASH = path.join(ROOT, 'apps', 'dashboard');
const UI = path.join(DASH, 'src', 'shared', 'ui');
const INDEX = path.join(ROOT, 'docs', 'devteam', 'dashboard', 'index.html');
const HUB = path.join(ROOT, 'docs', 'devteam', 'dashboard', 'hub.html');
const read = (f) => cliRead(fs.readFileSync, fs, f, 'utf8');

export const NAMES = ['badge', 'button', 'card', 'card-head', 'card-menu', 'context', 'dot', 'empty', 'fleet-switch', 'gate-dot', 'heartbeat', 'hold-bar', 'loading', 'peek-section', 'pill', 'props-table', 'row-inline', 'row-line', 'rows', 'section', 'segmented', 'select', 'stat', 'table', 'tab-bar', 'text-area', 'timeline', 'title-link', 'attachment-pill', 'compound-box', 'down-banner', 'drawer-head', 'drop-box', 'file-chip', 'legend', 'meter', 'no-shell', 'phase-strip', 'stepper', 'menu-pop'].sort();

// [component, specimen title, { html, helper?, args?, from?, prefix?, show?, fill? }]
// A template entry: `from` is the template, a substring of index.html. The html must match it whole, with each
// ${…} a wildcard; `prefix`: the html starts with it (the template goes on into the view's own content);
// `show`: the template's `hidden` dropped (the view shows it); `fill`: its empty content is a wildcard (the view
// fills it).
const ROWS = [
  ['badge', 'Default', { html: '<span class="badge" id="av-kind">Mock</span>', from: '<span class="badge" id="av-kind">Mock</span>' }],
  ['badge', 'Good', { html: '<span class="badge good" title="Enough answers went with its recommendation to ask you to raise it">ready to ask for more</span>', from: '<span class="badge good" title="Enough answers went with its recommendation to ask you to raise it">ready to ask for more</span>' }],
  ['badge', 'Low', { html: '<span class="badge low">now</span>', from: '<span class="badge low">now</span>' }],
  ['badge', 'High', { html: '<span class="badge high">flaky</span>', from: '<span class="badge high">flaky</span>' }],
  ['badge', 'Medium', { html: '<span class="badge medium">often fails</span>', from: '<span class="badge medium">often fails</span>' }],
  ['badge', 'Critical', { html: '<span class="badge critical">critical</span>', from: '<span class="badge ${esc(f.severity)}">${esc(f.severity)}</span>' }],
  ['badge', 'Hidden, with its own class', { html: '<span class="badge kit" id="kit" hidden></span>', from: '<span class="badge kit" id="kit" hidden></span>' }],
  ['button', 'Solid', { html: '<button data-post-secrets="q-1">Post</button>', from: '<button data-post-secrets="${esc(q.id)}">Post</button>' }],
  ['button', 'Ghost', { html: '<button class="ghost" data-dismiss-refused="q-1">Dismiss</button>', from: '<button class="ghost" data-dismiss-refused="${esc(q.id)}">Dismiss</button>' }],
  ['button', 'Icon', { html: '<button class="ghost icon-btn" id="drawer-close" aria-label="Close"><i class="icon-x" aria-hidden="true"></i></button>', from: '<button class="ghost icon-btn" id="drawer-close" aria-label="Close"><i class="icon-x" aria-hidden="true"></i></button>' }],
  ['button', 'Icon, pressed state and title', { html: '<button type="button" class="ghost icon-btn" id="tl-pinbtn" aria-pressed="false" aria-label="Pin" title="Point at something to start a thread: for a phone, or for a long look around"><i class="icon-map-pin" aria-hidden="true"></i></button>', from: '<button type="button" class="ghost icon-btn" id="tl-pinbtn" aria-pressed="false" aria-label="Pin" title="Point at something to start a thread: for a phone, or for a long look around"><i class="icon-map-pin" aria-hidden="true"></i></button>' }],
  ['button', 'Pressed', { html: '<button type="button" aria-pressed="true" data-limit-none="workers">No limit</button>', from: '<button type="button" aria-pressed="${v === null}" data-limit-none="${key}"${dis}>No limit</button>' }],
  ['button', 'Disabled', { html: '<button type="button" aria-pressed="false" data-limit-none="workers" disabled>No limit</button>', from: '<button type="button" aria-pressed="${v === null}" data-limit-none="${key}"${dis}>No limit</button>' }],
  ['button', 'A static tab', { html: '<button type="button" role="tab" data-tab="observe">Observe<span class="n" id="n-observe"></span></button>', from: '<button type="button" role="tab" data-tab="observe">Observe<span class="n" id="n-observe"></span></button>' }],
  ['button', 'Hidden, with its own class', { html: '<button type="button" class="mini" data-limit-save="workers" hidden>Save</button>', from: '<button type="button" class="mini" data-limit-save="${key}"${v === limitAsked(key) ? \' hidden\' : \'\'}${dis}>Save</button>' }],
  ['button', 'Out of the tab order', { html: '<button class="held" id="held" type="button" tabindex="-1">New data. Click to refresh</button>', from: '<button class="held" id="held" type="button" tabindex="-1" hidden>New data. Click to refresh</button>', show: true }],
  ['card', 'Default', { html: '<div class="card"><div class="card-head"><i class="icon-book-open" aria-hidden="true"></i><span class="grow">Stories</span></div><div id="w-stories"></div></div>', from: '<div class="card"><div class="card-head"><i class="icon-book-open" aria-hidden="true"></i><span class="grow">Stories</span></div><div id="w-stories"></div></div>' }],
  ['card', 'Flush', { html: '<div class="card flush"><div class="card-head"><i class="icon-eye" aria-hidden="true"></i>Observations<span class="grow" id="c-observe"></span></div><div id="observations"></div></div>', from: '<div class="card flush"><div class="card-head"><i class="icon-eye" aria-hidden="true"></i>Observations<span class="grow" id="c-observe"></span></div><div id="observations"></div></div>' }],
  ['card', 'Small', { html: '<div class="card small"><span class="badge high">sev 3</span> <a class="linkish" href="#problem/p-7">Disk fills up</a> <span class="muted">· open · a risk</span></div>', from: '<div class="card small"><span class="badge ${sevBadge(x.severity)}">sev ${esc(x.severity)}</span> <a class="linkish" href="#problem/${encodeURIComponent(x.id)}">${esc(x.title)}</a> <span class="muted">', prefix: true }],
  ['card', 'Opens a record', { html: '<div class="card c6 sensor-card" data-open="sensor/disk" tabindex="0" role="button" aria-label="Open the sensor disk"><div class="card-head"><i class="icon-activity" aria-hidden="true"></i>disk<span class="grow"><span class="badge good">ok</span></span></div><div class="sensor-src">every 5 minutes</div></div>', from: '<div class="card c6 sensor-card" data-open="sensor/${esc(encodeURIComponent(m.name))}" tabindex="0" role="button" aria-label="Open the sensor ${esc(m.name)}">${cardHead(\'activity\', esc(m.name), { extra: `<span class="badge ${tone}">${esc(label)}</span>` })}', prefix: true }],
  ['card-head', 'Title in the grow', { html: '<div class="card-head"><i class="icon-chart-line" aria-hidden="true"></i><span class="grow">Burn-up</span><span class="end" id="forecast"></span></div>', from: '<div class="card-head"><i class="icon-chart-line" aria-hidden="true"></i><span class="grow">Burn-up</span><span class="end" id="forecast"></span></div>' }],
  ['card-head', 'A grow with its id', { html: '<div class="card-head"><i class="icon-eye" aria-hidden="true"></i>Observations<span class="grow" id="c-observe"></span></div>', from: '<div class="card-head"><i class="icon-eye" aria-hidden="true"></i>Observations<span class="grow" id="c-observe"></span></div>' }],
  ['context', 'Default', { html: '<div class="ctx"><p>Asked after the v0.106 release failed its smoke test.</p></div>', from: '<div class="ctx">${qblock(q.context, q.links)}</div>' }],
  ['dot', 'Default', { html: '<span class="dot"></span>', from: '<span class="dot"></span>' }],
  ['dot', 'Green', { html: '<span class="dot green"></span>', from: '<span class="dot green"></span>' }],
  ['dot', 'Amber', { html: '<span class="dot amber"></span>', from: '<span class="dot amber"></span>' }],
  ['dot', 'Red', { html: '<span class="dot red"></span>', from: '<span class="dot ${SENSOR_LEVEL_DOT[l] || \'blue\'}"></span>' }],
  ['dot', 'Blue', { html: '<span class="dot blue"></span>', from: '<span class="dot ${SENSOR_LEVEL_DOT[l] || \'blue\'}"></span>' }],
  ['gate-dot', 'Passed', { html: '<span class="gate-dot ok">✓</span>', from: '<span class="gate-dot ${ok && bad ? \'flaky\' : last.ok ? \'ok\' : \'fail\'}">${ok && bad ? \'≈\' : last.ok ? \'✓\' : \'✗\'}</span>' }],
  ['gate-dot', 'Failed', { html: '<span class="gate-dot fail">✗</span>', from: '<span class="gate-dot ${ok && bad ? \'flaky\' : last.ok ? \'ok\' : \'fail\'}">${ok && bad ? \'≈\' : last.ok ? \'✓\' : \'✗\'}</span>' }],
  ['gate-dot', 'Flaky', { html: '<span class="gate-dot flaky">≈</span>', from: '<span class="gate-dot ${ok && bad ? \'flaky\' : last.ok ? \'ok\' : \'fail\'}">${ok && bad ? \'≈\' : last.ok ? \'✓\' : \'✗\'}</span>' }],
  ['loading', 'Default', { html: '<p class="loading">Loading…</p>', from: '<p class="loading">Loading…</p>' }],
  ['loading', 'With its id', { html: '<p class="loading" id="loading">Loading…</p>', from: '<p class="loading" id="loading">Loading…</p>' }],
  ['loading', 'Other words', { html: '<p class="loading">Loading the review…</p>', from: '<p class="loading">Loading the review…</p>' }],
  ['menu-pop', "The card's menu", { html: '<div class="menu-pop" data-root="/srv/beta" role="menu"><div class="mi"><div><span>root</span><b>/srv/beta</b></div><div><span>port</span><b>4321</b></div></div><button type="button" role="menuitem">Open its dashboard</button><button type="button" role="menuitem">Open in a new tab</button></div>', hub: "const m = el('div', 'menu-pop');", frame: '<div class="menu-pop-frame">' }],
  ['menu-pop', "A person's menu", { html: '<div class="menu-pop oa-menu" data-person="p-2" role="menu"><button type="button" role="menuitem">Rename</button><button type="button" class="red" role="menuitem">Remove</button></div>', hub: "const m = el('div', 'menu-pop oa-menu');", frame: '<div class="menu-pop-frame">' }],
  ['menu-pop', 'Text to escape', { html: '<div class="menu-pop" data-root="Fish &amp; &quot;chips&quot;, it&#39;s on" role="menu"><button type="button" role="menuitem">Open its dashboard</button></div>', hub: "const m = el('div', 'menu-pop');", frame: '<div class="menu-pop-frame">' }],
  ['pill', 'A card\'s pill, with a title', { html: '<span class="badge pill medium" title="Waiting on the owner since Nov 26">waiting</span>', from: '<span class="badge pill${tone ? ` ${tone}` : \'\'}" title="${esc(tip || label)}">${icon ? `<i class="icon-${icon}" aria-hidden="true"></i>` : \'\'}${esc(label)}</span>' }],
  ['pill', 'A card\'s pill, with an icon', { html: '<span class="badge pill good" title="Verified on Nov 27"><i class="icon-check" aria-hidden="true"></i>verified</span>', from: '<span class="badge pill${tone ? ` ${tone}` : \'\'}" title="${esc(tip || label)}">${icon ? `<i class="icon-${icon}" aria-hidden="true"></i>` : \'\'}${esc(label)}</span>' }],
  ['pill', 'A card\'s pill, no tone', { html: '<span class="badge pill">merged, not yet verified</span>', from: '<span class="badge pill">merged, not yet verified</span>' }],
  ['pill', 'A card\'s pill, regressed', { html: '<span class="badge pill high">regressed</span>', from: '<span class="badge pill high">regressed</span>' }],
  ['hold-bar', 'Hold', { html: '<div class="holdbar"><span class="seg2" role="group" aria-label="Hold"><button type="button" data-hold-id="g-1" data-mode="run" aria-pressed="true">Run</button><button type="button" data-hold-id="g-1" data-mode="drain" aria-pressed="false">Drain</button><button type="button" data-hold-id="g-1" data-mode="park" aria-pressed="false">Park</button></span><span class="err" id="e-hold-g-1"></span></div>', from: '<div class="holdbar"><span class="seg2" role="group" aria-label="Hold">${btn(\'run\', \'Run\')}${btn(\'drain\', \'Drain\')}${btn(\'park\', \'Park\')}${letGo ? btn(\'let-go\', sure ? \'Confirm let go\' : \'Let go\', sure ? \'confirm\' : \'\') : \'\'}</span>${fleet}<span class="err" id="e-hold-${esc(id)}"></span></div>' }],
  ['hold-bar', 'Restoring', { html: '<div class="holdbar"><span class="muted small">Restoring: it comes back parked…</span><span class="err" id="e-hold-g-1"></span></div>', from: '<div class="holdbar"><span class="muted small">Restoring: it comes back parked…</span><span class="err" id="e-hold-${esc(id)}"></span></div>' }],
  ['hold-bar', 'Mark met', { html: '<div class="holdbar"><button type="button" data-met-id="g-1">Mark met</button><span class="muted small">your yes marks it met</span><span class="err" id="e-met-g-1"></span></div>', from: '<div class="holdbar"><button type="button" data-met-id="${esc(g.id)}">Mark met</button><span class="muted small">${[\'repo\', \'prod\'].includes(g.measure?.source) ? \'its check runs again first\' : \'your yes marks it met\'}</span><span class="err" id="e-met-${esc(g.id)}"></span></div>' }],
  ['row-inline', 'Default', { html: '<div class="row-inline"><button data-know="k-1" data-status="accepted">Keep it</button><button class="ghost" data-know="k-1" data-status="retired">Retire it</button><span class="err" id="e-k-1"></span></div>', from: '<div class="row-inline"><button data-know="${esc(k.id)}" data-status="accepted">Keep it</button><button class="ghost" data-know="${esc(k.id)}" data-status="retired">Retire it</button><span class="err" id="e-${esc(k.id)}"></span></div>' }],
  ['row-line', 'Default', { html: '<div class="rowline"><span class="dot amber"></span><span class="t" title="Retried 3 times">Retried 3 times</span><span class="r">retries</span></div>', from: '<div class="rowline"${open}><span class="dot amber"></span><span class="t" title="${esc(w.detail)}">${linkify(w.detail)}</span><span class="r">${esc(k)}</span></div>' }],
  ['row-line', 'Opens a record', { html: '<div class="rowline" data-open="observation/o-1" tabindex="0" role="link"><span class="dot red"></span><span class="t">Disk at 91%</span><span class="r">Nov 27</span></div>', from: '<div class="rowline" data-open="${esc(open)}" tabindex="0" role="link"><span class="dot ${dot}"></span><span class="t">${esc(t)}</span><span class="r">${esc(r)}</span></div>' }],
  ['row-line', 'With its own class', { html: '<div class="rowline set-row" data-setting="workers"><span class="t"><span class="set-name">Workers</span> <code class="set-key">workers</code></span></div>', from: '<div class="rowline set-row${e.key === SET_MARK ? \' tl-marked\' : \'\'}" data-setting="${esc(e.key)}"><span class="t"><span class="set-name">${esc(e.name)}</span> <code class="set-key">${esc(e.key)}</code></span>', prefix: true }],
  ['rows', 'Default', { html: '<div class="rows"><div class="rowline"><span class="dot green"></span><span class="t">Nothing waiting</span></div></div>', from: '<div class="rows">', prefix: true }],
  ['rows', 'With its own class', { html: '<div class="rows sensor-rows"><div class="rowline"><span class="dot blue"></span><span class="t">Load is normal</span></div></div>', from: '<div class="rows sensor-rows">', prefix: true }],
  ['section', 'Default', { html: '<section class="sec"><div class="lbl">Score</div><div class="sec-b"><p class="empty">None</p></div></section>', from: '<section class="sec"><div class="lbl">${esc(label)}</div><div class="sec-b">${body}</div></section>' }],
  ['section', 'A group', { html: '<div class="sec"><div class="lbl">Workers</div><div class="rows"><div class="rowline"><span class="t">Limit</span></div></div></div>', from: '<div class="sec"><div class="lbl">${esc(g)}</div><div class="rows">${rows.map(settingRowHtml).join(\'\')}</div></div>' }],
  ['segmented', 'Default', { html: '<span class="seg" role="group" aria-label="Which threads"><button type="button" data-thf="open" aria-pressed="true">Open <span class="n">3</span></button><button type="button" data-thf="resolved" aria-pressed="false">Resolved <span class="n">12</span></button></span>', from: '<span class="seg" role="group" aria-label="Which threads">${[[\'open\', \'Open\', open.length], [\'resolved\', \'Resolved\', resolved.length]].map(([k, w, n]) => `<button type="button" data-thf="${k}" aria-pressed="${k === which}">${w} <span class="n">${n}</span></button>`).join(\'\')}</span>' }],
  ['segmented', 'Compact', { html: '<span class="seg2" role="group" aria-label="View"><button type="button" data-mdview="rendered" aria-pressed="true">Rendered</button><button type="button" data-mdview="raw" aria-pressed="false">Raw</button></span>', from: '<span class="seg2" role="group" aria-label="View"><button type="button" data-mdview="rendered" aria-pressed="${mode === \'rendered\'}">Rendered</button><button type="button" data-mdview="raw" aria-pressed="${mode === \'raw\'}">Raw</button></span>' }],
  ['segmented', 'One button', { html: '<span class="seg2" role="group" aria-label="Hold"><button type="button" data-hold-id="g-12" data-mode="restore">Restore (parked)</button></span>', from: '<span class="seg2" role="group" aria-label="Hold"><button type="button" data-hold-id="${esc(id)}" data-mode="restore">Restore (parked)</button></span>' }],
  ['select', 'Default', { html: '<select data-f="kind" aria-label="Kind"><option value="">Any kind</option><option value="bug">Bug</option><option value="feature">Feature</option></select>', from: '<select data-f="${k}" aria-label="${label}">${inner}</select>' }],
  ['select', 'A chosen option', { html: '<select data-impact="k-1" aria-label="What it is"><option value="4">4: it changed the outcome</option><option value="3">3: it saved real time</option><option value="2" selected>2: it helped a little</option><option value="1">1: no effect</option></select>', from: '<select data-impact="${esc(key)}" aria-label="What it is">', prefix: true }],
  ['stat', 'Default', { html: '<div class="stat"><span>calls since Nov 2</span><b>14</b></div>', from: '<div class="stat"><span>${esc(`${k} since ${since}`)}</span><b>${esc(v ?? 0)}</b></div>' }],
  ['stat', 'With a line under it', { html: '<div class="stat" title="What a point of work cost"><span class="k">Cost</span><b>$4.10</b><span class="dim">per point</span></div>', from: '<div class="stat"${tip(t)}><span class="k">${k}</span><b>${v}</b><span class="dim">${esc(s)}</span></div>' }],
  ['table', 'Numbers', { html: '<div class="scroll"><table class="nums"><tr><th></th><th>This retro</th><th>The one before</th></tr><tr><td>Tickets merged</td><td>12</td><td>9</td></tr><tr><td>Hours</td><td>31</td><td>40</td></tr></table></div>', from: '<div class="scroll"><table class="nums"><tr><th></th><th>This retro</th><th>The one before</th></tr>', prefix: true }],
  ['table', 'Gate runs', { html: '<div class="scroll"><table class="gates-table"><tr><th>Commit</th><th>test</th><th>lint</th></tr><tr><td><code>a1f984fc0fc5</code></td><td title="test at a1f984fc0fc5: passed, 41.2s"><span class="gate-dot ok">✓</span></td><td class="muted">–</td></tr></table></div>', from: '<div class="scroll"><table class="gates-table"><tr><th>Commit</th>', prefix: true }],
  ['table', 'With a data attribute', { html: '<div class="scroll"><table class="nums" data-learning-figures><tr><th></th><th>Figure</th><th>Count</th><th>What it counted</th></tr><tr><td>1</td><td>Lessons kept</td><td>14</td><td>lessons an agent read and followed</td></tr></table></div>', from: '<div class="scroll"><table class="nums" data-learning-figures><tr><th></th><th>Figure</th><th>Count</th><th>What it counted</th></tr>', prefix: true }],
  ['text-area', 'Default', { html: '<textarea data-q="q-1" rows="1" placeholder="Add a note (optional)"></textarea>', from: '<textarea data-q="${esc(q.id)}" rows="1" placeholder="Add a note (optional)">${esc(drafts[q.id] || \'\')}</textarea>' }],
  ['text-area', 'With a draft', { html: '<textarea data-q="q-1" rows="1" placeholder="Add a note (optional)">Ship it on Friday, after the release.</textarea>', from: '<textarea data-q="${esc(q.id)}" rows="1" placeholder="Add a note (optional)">${esc(drafts[q.id] || \'\')}</textarea>' }],
  ['text-area', 'Rows and a limit', { html: '<textarea data-know-note="k-1" rows="1" maxlength="600" placeholder="Add a note to refine it (optional): it goes with the lesson into every prompt"></textarea>', from: '<textarea data-know-note="${esc(k.id)}" rows="1" maxlength="600" placeholder="Add a note to refine it (optional): it goes with the lesson into every prompt">', prefix: true }],
  ['text-area', 'With an id', { html: '<textarea id="tl-c-text" rows="1" placeholder="Message"></textarea>', from: '<textarea id="tl-c-text" rows="1" placeholder="Message"></textarea>' }],
  ['timeline', 'Default', { html: '<ol class="tl"><li class="q"><time>Nov 26</time>Asked which release to cut</li><li class="act"><time>Nov 27</time>Released v0.107.0</li></ol>', from: '<ol class="tl">${items.map(([l, [c, h]]) => `<li class="${c}"><time>${when(l.at)}</time>${h}</li>`).join(\'\')}</ol>' }],
  ['timeline', 'Commits', { html: '<ol class="tl"><li><time>Nov 27</time>Merge kit-1040 <span class="muted">· reviewer · <code>a1f984fc0fc5</code></span></li></ol>', from: '<ol class="tl">${cs.map((c) => `<li><time>${esc(when(c.at))}</time>${esc(c.subject)} <span class="muted">· ${esc(c.author)} · <code>${esc(c.sha.slice(0, 12))}</code></span></li>`).join(\'\')}</ol>' }],
  ['title-link', 'Default', { html: '<a class="title-link" href="#goal/upkeep">Upkeep</a>', from: '<a class="title-link" href="#goal/upkeep">Upkeep</a>' }],
  ['title-link', 'A bold title', { html: '<a class="title-link" href="#ticket/kit-1041"><b>The first shared components</b></a>', from: '<a class="title-link" href="${esc(peekFor(\'ticket\', t.id))}"><b>${esc(t.title)}</b></a>' }],
  // kit-1042: the new optional props, markup in a markup prop, and a text prop holding & " ' (escaped as esc() does)
  ['button', 'Menu, expanded', { html: '<button type="button" class="ghost icon-btn" id="av-more" aria-haspopup="menu" aria-expanded="false" aria-label="More" title="More"><i class="icon-ellipsis" aria-hidden="true"></i></button>', from: '<button type="button" class="ghost icon-btn" id="av-more" aria-haspopup="menu" aria-expanded="false" aria-label="More" title="More"><i class="icon-ellipsis" aria-hidden="true"></i></button>' }],
  ['button', 'Text to escape', { html: '<button type="button" class="goal-grip" data-goal-grip="g-12" aria-label="Reorder Fish &amp; &quot;chips&quot;, it&#39;s on" title="Drag to reorder; or ↑ and ↓"><i class="icon-grip-vertical" aria-hidden="true"></i></button>', from: '<button type="button" class="goal-grip" data-goal-grip="${esc(g.id)}" aria-label="Reorder ${esc(g.title)}" title="Drag to reorder; or ↑ and ↓"><i class="icon-grip-vertical" aria-hidden="true"></i></button>' }],
  ['badge', 'Text to escape', { html: '<span class="badge good" title="Fish &amp; &quot;chips&quot;, it&#39;s on">Fish &amp; &quot;chips&quot;, it&#39;s on</span>', from: '<span class="badge ${s.tone}" title="${esc(s.label)}">${esc(s.label)}</span>' }],
  ['card', 'With markup', { html: '<div class="card c12 inc-card"><div class="card-head"><i class="icon-siren" aria-hidden="true"></i>Incidents<span class="grow"><span class="muted">2 open</span></span></div><div id="incidents"><p class="empty">None</p></div></div>', from: '<div class="card c12 inc-card">${cardHead(\'siren\', \'Incidents\', { extra: open ? `<span class="muted">${open} open</span>` : \'\' })}<div id="incidents">${incidentBoard(incs)}</div></div>' }],
  ['card', 'Text to escape', { html: '<div class="card c6 sensor-card" data-open="sensor/disk" tabindex="0" role="button" aria-label="Open the sensor Fish &amp; &quot;chips&quot;, it&#39;s on"><div class="card-head"><i class="icon-activity" aria-hidden="true"></i>disk<span class="grow"></span></div></div>', from: '<div class="card c6 sensor-card" data-open="sensor/${esc(encodeURIComponent(m.name))}" tabindex="0" role="button" aria-label="Open the sensor ${esc(m.name)}">${cardHead(\'activity\', esc(m.name), { extra: `<span class="badge ${tone}">${esc(label)}</span>` })}', prefix: true }],
  ['stat', 'With its grid span', { html: '<div class="c3 stat" title="Tickets merged in the last 7 days"><span class="k">Merged <i class="icon-info" aria-hidden="true"></i></span><b>12</b></div>', from: '<div class="${span} stat"${tip ? ` title="${esc(tip)}"` : \'\'}><span class="k">${esc(label)}${tip ? \' <i class="icon-info" aria-hidden="true"></i>\' : \'\'}</span><b>${esc(value)}</b>${extra}</div>' }],
  ['stat', 'Text to escape', { html: '<div class="stat" title="Fish &amp; &quot;chips&quot;, it&#39;s on"><span class="k">Cost</span><b>$4.10</b><span class="dim">per point</span></div>', from: '<div class="stat"${tip(t)}><span class="k">${k}</span><b>${v}</b><span class="dim">${esc(s)}</span></div>' }],
  ['row-line', 'A link', { html: '<a class="rowline" href="#q/q-1"><span class="dot amber"></span><span class="t">Which release to cut?</span><span class="r">Question</span></a>', from: '<a class="rowline" href="#q/${esc(encodeURIComponent(q.id))}"><span class="dot ${q.kind === \'one-way-door\' ? \'red\' : \'amber\'}"></span>${q.id === next ? \'<span class="chip-next">Next</span>\' : \'\'}<span class="t">${esc(q.question)}</span><span class="r">${esc(q.kind ? KIND_WORDS[q.kind] || words(q.kind) : \'Question\')}</span></a>' }],
  ['row-line', 'Text to escape', { html: '<div class="rowline" data-open="note/Fish &amp; &quot;chips&quot;, it&#39;s on" tabindex="0" role="link"><span class="dot blue"></span><span class="t">A note</span><span class="r">Nov 27</span></div>', from: '<div class="rowline" data-open="${esc(open)}" tabindex="0" role="link"><span class="dot ${dot}"></span><span class="t">${esc(t)}</span><span class="r">${esc(r)}</span></div>' }],
  ['section', 'With markup', { html: '<section class="sec"><div class="lbl">Needs you</div><div class="sec-b"><div class="rows"><a class="rowline" href="#q/q-1"><span class="dot amber"></span><span class="t">Which release to cut?</span><span class="r">Question</span></a></div></div></section>', from: '<section class="sec"><div class="lbl">${esc(label)}</div><div class="sec-b">${body}</div></section>' }],
  ['section', 'Text to escape', { html: '<section class="sec"><div class="lbl">Fish &amp; &quot;chips&quot;, it&#39;s on</div><div class="sec-b"><p class="empty">None</p></div></section>', from: '<section class="sec"><div class="lbl">${esc(label)}</div><div class="sec-b">${body}</div></section>' }],
  ['segmented', 'Text to escape', { html: '<span class="seg" role="group" aria-label="Fish &amp; &quot;chips&quot;, it&#39;s on: run, drain or park"><button type="button" data-fleet="run" aria-pressed="true">Run</button></span>', from: '<span class="seg" role="group" aria-label="${scope === \'machine\' ? \'Every fleet on this machine\' : scope === \'row\' ? \'This project\' : \'The whole fleet\'}: run, drain or park">${btns}</span>' }],
  ['title-link', 'Text to escape', { html: '<a class="title-link" href="#find/Fish &amp; &quot;chips&quot;, it&#39;s on"><b>Fish &amp; &quot;chips&quot;, it&#39;s on</b></a>', from: '<a class="title-link" href="${esc(peekFor(\'ticket\', t.id))}"><b>${esc(t.title)}</b></a>' }],
  ['table', 'A head cell with markup', { html: '<div class="scroll"><table class="gates-table"><tr><th>Commit</th><th><code>test</code></th></tr><tr><td><code>a1f984fc0fc5</code></td><td title="test at a1f984fc0fc5: passed, 41.2s"><span class="gate-dot ok">✓</span></td></tr></table></div>', from: '<div class="scroll"><table class="gates-table"><tr><th>Commit</th>${names.map((n) => `<th>${esc(n)}</th>`).join(\'\')}</tr>${shas.slice(0, 12).map((s) => `<tr><td><code>${esc(s.slice(0, 12))}</code></td>${names.map((n) => cell(s, n)).join(\'\')}</tr>`).join(\'\')}</table></div>' }],
  ['loading', 'Text to escape', { html: '<p class="loading" id="l-Fish &amp; &quot;chips&quot;, it&#39;s on">Loading…</p>', from: '<p class="loading"', prefix: true }],
  ['table', 'Text to escape', { html: '<div class="scroll"><table class="nums" data-figures="Fish &amp; &quot;chips&quot;, it&#39;s on"><tr><th></th><th>Count</th></tr><tr><td>1</td><td>14</td></tr></table></div>', from: '<div class="scroll"><table class="nums"', prefix: true }],
  // Loop's tab bar, as the view writes it (views/loop/index.tsx; index.html draws it with tabBar since)
  ['tab-bar', 'Plain, with count ids', { html: '<div class="tabbar" role="tablist" id="loop-tabs"><button type="button" role="tab" data-tab="observe">Observe<span class="n" id="n-observe"></span></button><button type="button" role="tab" data-tab="orient">Orient<span class="n" id="n-orient"></span></button><button type="button" role="tab" data-tab="decide">Decide<span class="n" id="n-decide"></span></button><button type="button" role="tab" data-tab="act">Act<span class="n" id="n-act"></span></button></div>', from: '<div class="tabbar" role="tablist" id="loop-tabs"><button type="button" role="tab" data-tab="observe">Observe<span class="n" id="n-observe"></span></button><button type="button" role="tab" data-tab="orient">Orient<span class="n" id="n-orient"></span></button><button type="button" role="tab" data-tab="decide">Decide<span class="n" id="n-decide"></span></button><button type="button" role="tab" data-tab="act">Act<span class="n" id="n-act"></span></button></div>' }],
  // kit-1042: the 11 new components, from their templates in index.html (drop-box's, which index.html no longer
  // holds, from views/attachments/pills.ts); a markup prop's React bytes as renderToStaticMarkup writes them
  ['legend', 'Default', { html: '<div class="legend" id="legend"><span><i class="done"></i>done</span><span><i class="scope"></i>scope</span><span><i class="fc"></i>forecast</span><span class="dim">points: S = 1, M = 2</span></div>', from: '<div class="legend" id="legend"><span><i class="done"></i>done</span><span><i class="scope"></i>scope</span><span><i class="fc"></i>forecast</span><span class="dim">points: S = 1, M = 2</span></div>' }],
  ['legend', 'With its own class', { html: '<div class="legend phase-legend"><span><i class="ph-make"></i>build 3.0h</span><span><i class="ph-wait"></i>final review 40m</span></div>', from: '<div class="legend phase-legend">${segs.map((s) => `<span><i class="ph-${tone(s.p)}"></i>${esc(PHASE_SHORT[s.p] || words(s.p))} ${esc(hrs(s.ms))}</span>`).join(\'\')}</div>' }],
  ['legend', 'Text to escape', { html: '<div class="legend" id="l-Fish &amp; &quot;chips&quot;, it&#39;s on"><span><i class="done"></i>done</span></div>', from: '<div class="legend"', prefix: true }],
  ['meter', 'Default', { html: '<div class="meter"><span style="width:40%"></span></div>', from: '<div class="meter"><span style="width:${pct(done, total)}%"></span></div>' }],
  ['meter', 'Empty', { html: '<div class="meter"><span style="width:0%"></span></div>', from: '<div class="meter"><span style="width:${pct(done, total)}%"></span></div>' }],
  ['meter', 'Full', { html: '<div class="meter"><span style="width:100%"></span></div>', from: '<div class="meter"><span style="width:${pct(done, total)}%"></span></div>' }],
  ['phase-strip', 'Default', { html: '<div class="phase-strip" role="img" aria-label="build 3.0h, final review 40m, blocked 1.2h"><span class="ph ph-make" style="width:61.64%" title="build: 3.0h"></span><span class="ph ph-wait" style="width:13.70%" title="final review: 40m"></span><span class="ph ph-stop" style="width:24.66%" title="blocked: 1.2h"></span></div>', from: '<div class="phase-strip" role="img" aria-label="${esc(segs.map((s) => `${PHASE_SHORT[s.p] || s.p} ${hrs(s.ms)}`).join(\', \'))}">${segs.map((s) => `<span class="ph ph-${tone(s.p)}" style="width:${s.w.toFixed(2)}%" title="${esc(`${PHASE_SHORT[s.p] || words(s.p)}: ${hrs(s.ms)}`)}"></span>`).join(\'\')}</div>' }],
  ['phase-strip', 'One phase', { html: '<div class="phase-strip" role="img" aria-label="build 2.5h"><span class="ph ph-make" style="width:100.00%" title="build: 2.5h"></span></div>', from: '<div class="phase-strip" role="img" aria-label="${esc(segs.map((s) => `${PHASE_SHORT[s.p] || s.p} ${hrs(s.ms)}`).join(\', \'))}">${segs.map((s) => `<span class="ph ph-${tone(s.p)}" style="width:${s.w.toFixed(2)}%" title="${esc(`${PHASE_SHORT[s.p] || words(s.p)}: ${hrs(s.ms)}`)}"></span>`).join(\'\')}</div>' }],
  ['phase-strip', 'Text to escape', { html: '<div class="phase-strip" role="img" aria-label="Fish &amp; &quot;chips&quot;, it&#39;s on 1.0h"><span class="ph ph-other" style="width:100.00%" title="Fish &amp; &quot;chips&quot;, it&#39;s on: 1.0h"></span></div>', from: '<div class="phase-strip" role="img" aria-label="${esc(segs.map((s) => `${PHASE_SHORT[s.p] || s.p} ${hrs(s.ms)}`).join(\', \'))}">${segs.map((s) => `<span class="ph ph-${tone(s.p)}" style="width:${s.w.toFixed(2)}%" title="${esc(`${PHASE_SHORT[s.p] || words(s.p)}: ${hrs(s.ms)}`)}"></span>`).join(\'\')}</div>' }],
  ['down-banner', 'Default', { html: '<div id="down-banner" class="down-banner" role="alert"><i class="icon-triangle-alert" aria-hidden="true"></i> <a href="#sensor/disk">disk</a> is down since Nov 27 (no answer on port 443)</div>', from: '<div id="down-banner" class="down-banner" role="alert" hidden></div>', show: true, fill: true }],
  ['down-banner', 'Hidden', { html: '<div id="down-banner" class="down-banner" role="alert" hidden></div>', from: '<div id="down-banner" class="down-banner" role="alert" hidden></div>' }],
  ['drawer-head', 'Default', { html: '<div class="drawer-head"><h2 id="drawer-bar-title"></h2><span class="end"><button class="ghost icon-btn" id="drawer-close" aria-label="Close"><i class="icon-x" aria-hidden="true"></i></button></span></div>', from: '<div class="drawer-head"><h2 id="drawer-bar-title"></h2><span class="end"><button class="ghost icon-btn" id="drawer-close" aria-label="Close"><i class="icon-x" aria-hidden="true"></i></button></span></div>' }],
  ['drawer-head', 'Nothing at the end', { html: '<div class="drawer-head"><h2 id="drawer-bar-title"></h2><span class="end"></span></div>', from: '<div class="drawer-head"><h2 id="drawer-bar-title"></h2><span class="end">', prefix: true }],
  ['no-shell', 'Default', { html: '<div class="no-shell"><p class="small muted">ETA Dec 9 at the recent 2.4 points a day · 3 of 8 tickets left</p></div>', from: '<div class="no-shell">', prefix: true }],
  ['no-shell', 'A section', { html: '<section id="review-view" class="no-shell" hidden><div id="rv-head"></div></section>', from: '<section id="review-view" class="no-shell" hidden>', prefix: true }],
  ['no-shell', 'A dialog', { html: '<div id="artifact-view" class="no-shell" role="dialog" aria-modal="true" aria-labelledby="av-title" hidden></div>', from: '<div id="artifact-view" class="no-shell" role="dialog" aria-modal="true" aria-labelledby="av-title" hidden>', prefix: true }],
  ['no-shell', 'The thread layer', { html: '<div id="tl" class="no-shell"></div>', from: '<div id="tl" class="no-shell">', prefix: true }],
  ['no-shell', 'A slot', { html: '<div id="th-card-slot" class="no-shell"></div>', from: '<div id="th-card-slot" class="no-shell"></div>' }],
  ['no-shell', 'Text to escape', { html: '<div class="no-shell" aria-label="Fish &amp; &quot;chips&quot;, it&#39;s on"><p class="empty">None</p></div>', from: '<div class="no-shell"', prefix: true }],
  ['stepper', 'Default', { html: '<span class="stepper"><button type="button" class="ghost" data-limit-step="-1" data-k="workers" aria-label="Fewer">−</button><b>4</b><button type="button" class="ghost" data-limit-step="1" data-k="workers" aria-label="More">+</button></span>', from: '<span class="stepper"><button type="button" class="ghost" data-limit-step="-1" data-k="${key}" aria-label="Fewer"${dis}>−</button><b>${v ?? \'–\'}</b><button type="button" class="ghost" data-limit-step="1" data-k="${key}" aria-label="More"${dis}>+</button></span>' }],
  ['stepper', 'No limit', { html: '<span class="stepper"><button type="button" class="ghost" data-limit-step="-1" data-k="workers" aria-label="Fewer">−</button><b>–</b><button type="button" class="ghost" data-limit-step="1" data-k="workers" aria-label="More">+</button></span>', from: '<span class="stepper"><button type="button" class="ghost" data-limit-step="-1" data-k="${key}" aria-label="Fewer"${dis}>−</button><b>${v ?? \'–\'}</b><button type="button" class="ghost" data-limit-step="1" data-k="${key}" aria-label="More"${dis}>+</button></span>' }],
  ['stepper', 'Disabled', { html: '<span class="stepper"><button type="button" class="ghost" data-limit-step="-1" data-k="workers" aria-label="Fewer" disabled>−</button><b>4</b><button type="button" class="ghost" data-limit-step="1" data-k="workers" aria-label="More" disabled>+</button></span>', from: '<span class="stepper"><button type="button" class="ghost" data-limit-step="-1" data-k="${key}" aria-label="Fewer"${dis}>−</button><b>${v ?? \'–\'}</b><button type="button" class="ghost" data-limit-step="1" data-k="${key}" aria-label="More"${dis}>+</button></span>' }],
  ['stepper', 'Text to escape', { html: '<span class="stepper"><button type="button" class="ghost" data-limit-step="-1" data-k="Fish &amp; &quot;chips&quot;, it&#39;s on" aria-label="Fewer">−</button><b>4</b><button type="button" class="ghost" data-limit-step="1" data-k="Fish &amp; &quot;chips&quot;, it&#39;s on" aria-label="More">+</button></span>', from: '<span class="stepper"><button type="button" class="ghost" data-limit-step="-1" data-k="${key}" aria-label="Fewer"${dis}>−</button><b>${v ?? \'–\'}</b><button type="button" class="ghost" data-limit-step="1" data-k="${key}" aria-label="More"${dis}>+</button></span>' }],
  ['drop-box', 'Default', { html: '<div class="dropbox" data-drop="tl:new-1"><textarea id="tl-c-text" rows="1" placeholder="Message"></textarea><div class="pills"></div></div>', from: '<div class="dropbox" data-drop="${esc(key)}">${textareaHtml}<div class="pills">${pillsHtml(key)}</div></div>', todo: 'index.html holds no dropBox (its boxes are compound boxes since kit-711): its template is views/attachments/pills.ts:31' }],
  ['drop-box', 'With pills', { html: '<div class="dropbox" data-drop="q:q-1"><textarea data-q="q-1" rows="1" placeholder="Add a note (optional)"></textarea><div class="pills"><span class="att-pill" data-pill-state="ok" data-pill-id="p-1"><i class="icon-file-text" aria-hidden="true"></i><span class="pill-name" title="notes.md">notes.md</span><span class="pill-size">1.2 KB</span><button type="button" data-pill-remove="" aria-label="Remove notes.md">×</button></span></div></div>', from: '<div class="dropbox" data-drop="${esc(key)}">${textareaHtml}<div class="pills">${pillsHtml(key)}</div></div>', todo: 'index.html holds no dropBox (its boxes are compound boxes since kit-711): its template is views/attachments/pills.ts:31' }],
  ['drop-box', 'Text to escape', { html: '<div class="dropbox" data-drop="Fish &amp; &quot;chips&quot;, it&#39;s on"><textarea id="tl-c-text" rows="1" placeholder="Message"></textarea><div class="pills"></div></div>', from: '<div class="dropbox" data-drop="${esc(key)}">${textareaHtml}<div class="pills">${pillsHtml(key)}</div></div>', todo: 'index.html holds no dropBox (its boxes are compound boxes since kit-711): its template is views/attachments/pills.ts:31' }],
  ['attachment-pill', 'Uploaded', { html: '<span class="att-pill" data-pill-state="ok" data-pill-id="p-1"><i class="icon-file-text" aria-hidden="true"></i><span class="pill-name" title="notes.md">notes.md</span><span class="pill-size">1.2 KB</span><button type="button" data-pill-remove aria-label="Remove notes.md">×</button></span>', from: '<span class="att-pill${p.state === \'refused\' ? \' refused\' : \'\'}" data-pill-state="${esc(p.state)}" data-pill-id="${esc(p.id)}"><i class="${fileIcon(p.name)}" aria-hidden="true"></i><span class="pill-name" title="${esc(name)}">${esc(name)}</span><span class="pill-size">${esc(fileSize(p.size))}</span>${p.state === \'up\' ? \'<span class="pill-up">uploading…</span>\' : \'\'}<button type="button" data-pill-remove aria-label="Remove ${esc(name)}">×</button>${p.state === \'refused\' ? `<span class="pill-why">${esc(p.why)}</span>` : \'\'}</span>' }],
  ['attachment-pill', 'Uploading', { html: '<span class="att-pill" data-pill-state="up" data-pill-id="p-2"><i class="icon-image" aria-hidden="true"></i><span class="pill-name" title="screenshot.png">screenshot.png</span><span class="pill-size">640.0 KB</span><span class="pill-up">uploading…</span><button type="button" data-pill-remove aria-label="Remove screenshot.png">×</button></span>', from: '<span class="att-pill${p.state === \'refused\' ? \' refused\' : \'\'}" data-pill-state="${esc(p.state)}" data-pill-id="${esc(p.id)}"><i class="${fileIcon(p.name)}" aria-hidden="true"></i><span class="pill-name" title="${esc(name)}">${esc(name)}</span><span class="pill-size">${esc(fileSize(p.size))}</span>${p.state === \'up\' ? \'<span class="pill-up">uploading…</span>\' : \'\'}<button type="button" data-pill-remove aria-label="Remove ${esc(name)}">×</button>${p.state === \'refused\' ? `<span class="pill-why">${esc(p.why)}</span>` : \'\'}</span>' }],
  ['attachment-pill', 'Refused', { html: '<span class="att-pill refused" data-pill-state="refused" data-pill-id="p-3"><i class="icon-file" aria-hidden="true"></i><span class="pill-name" title="build.log">build.log</span><span class="pill-size">3.4 MB</span><button type="button" data-pill-remove aria-label="Remove build.log">×</button><span class="pill-why">The upload was cut off: the file may be over this machine&#39;s limit, or the dashboard stopped.</span></span>', from: '<span class="att-pill${p.state === \'refused\' ? \' refused\' : \'\'}" data-pill-state="${esc(p.state)}" data-pill-id="${esc(p.id)}"><i class="${fileIcon(p.name)}" aria-hidden="true"></i><span class="pill-name" title="${esc(name)}">${esc(name)}</span><span class="pill-size">${esc(fileSize(p.size))}</span>${p.state === \'up\' ? \'<span class="pill-up">uploading…</span>\' : \'\'}<button type="button" data-pill-remove aria-label="Remove ${esc(name)}">×</button>${p.state === \'refused\' ? `<span class="pill-why">${esc(p.why)}</span>` : \'\'}</span>' }],
  ['attachment-pill', 'Long name', { html: '<span class="att-pill" data-pill-state="ok" data-pill-id="p-4"><i class="icon-file-text" aria-hidden="true"></i><span class="pill-name" title="the-release-notes-for-every-version-since-the-first-one-in-one-file.md">the-release-notes-for-every-version-since-the-first-one-in-one-file.md</span><span class="pill-size">48.0 KB</span><button type="button" data-pill-remove aria-label="Remove the-release-notes-for-every-version-since-the-first-one-in-one-file.md">×</button></span>', from: '<span class="att-pill${p.state === \'refused\' ? \' refused\' : \'\'}" data-pill-state="${esc(p.state)}" data-pill-id="${esc(p.id)}"><i class="${fileIcon(p.name)}" aria-hidden="true"></i><span class="pill-name" title="${esc(name)}">${esc(name)}</span><span class="pill-size">${esc(fileSize(p.size))}</span>${p.state === \'up\' ? \'<span class="pill-up">uploading…</span>\' : \'\'}<button type="button" data-pill-remove aria-label="Remove ${esc(name)}">×</button>${p.state === \'refused\' ? `<span class="pill-why">${esc(p.why)}</span>` : \'\'}</span>' }],
  ['attachment-pill', 'Text to escape', { html: '<span class="att-pill" data-pill-state="ok" data-pill-id="p-5"><i class="icon-file-text" aria-hidden="true"></i><span class="pill-name" title="Fish &amp; &quot;chips&quot;, it&#39;s on.md">Fish &amp; &quot;chips&quot;, it&#39;s on.md</span><span class="pill-size">3 B</span><button type="button" data-pill-remove aria-label="Remove Fish &amp; &quot;chips&quot;, it&#39;s on.md">×</button></span>', from: '<span class="att-pill${p.state === \'refused\' ? \' refused\' : \'\'}" data-pill-state="${esc(p.state)}" data-pill-id="${esc(p.id)}"><i class="${fileIcon(p.name)}" aria-hidden="true"></i><span class="pill-name" title="${esc(name)}">${esc(name)}</span><span class="pill-size">${esc(fileSize(p.size))}</span>${p.state === \'up\' ? \'<span class="pill-up">uploading…</span>\' : \'\'}<button type="button" data-pill-remove aria-label="Remove ${esc(name)}">×</button>${p.state === \'refused\' ? `<span class="pill-why">${esc(p.why)}</span>` : \'\'}</span>' }],
  ['file-chip', 'A file', { html: '<a class="file-chip" href="/upload/q-1/notes.md" download="notes.md" title="notes.md"><i class="icon-file-text" aria-hidden="true"></i><span class="chip-name">notes.md</span><span class="chip-size">1.2 KB</span></a>', from: '<a class="file-chip${gone ? \' gone\' : \'\'}" href="${esc(url)}" download="${esc(name)}" title="${esc(name)}">${inner}${gone ? \'<span class="chip-gone">gone</span>\' : \'\'}</a>' }],
  ['file-chip', 'An image', { html: '<button type="button" class="file-chip" data-file-open="/upload/q-1/screenshot.png" data-file-name="screenshot.png" title="screenshot.png"><i class="icon-image" aria-hidden="true"></i><span class="chip-name">screenshot.png</span><span class="chip-size">640.0 KB</span></button>', from: '<button type="button" class="file-chip" data-file-open="${esc(url)}" data-file-name="${esc(name)}" title="${esc(name)}">${inner}</button>' }],
  ['file-chip', 'Gone', { html: '<a class="file-chip gone" href="/upload/q-1/old.txt" download="old.txt" title="old.txt"><i class="icon-file-text" aria-hidden="true"></i><span class="chip-name">old.txt</span><span class="chip-size">12 B</span><span class="chip-gone">gone</span></a>', from: '<a class="file-chip${gone ? \' gone\' : \'\'}" href="${esc(url)}" download="${esc(name)}" title="${esc(name)}">${inner}${gone ? \'<span class="chip-gone">gone</span>\' : \'\'}</a>' }],
  ['file-chip', 'Not stored', { html: '<span class="file-chip" title="notes.md"><i class="icon-file-text" aria-hidden="true"></i><span class="chip-name">notes.md</span><span class="chip-size">0 B</span></span>', from: '<span class="file-chip" title="${esc(name)}">${inner}</span>' }],
  ['file-chip', 'Long name', { html: '<a class="file-chip" href="/upload/q-1/the-release-notes-for-every-version-since-the-first-one-in-one-file.md" download="the-release-notes-for-every-version-since-the-first-one-in-one-file.md" title="the-release-notes-for-every-version-since-the-first-one-in-one-file.md"><i class="icon-file-text" aria-hidden="true"></i><span class="chip-name">the-release-notes-for-every-version-since-the-first-one-in-one-file.md</span><span class="chip-size">48.0 KB</span></a>', from: '<a class="file-chip${gone ? \' gone\' : \'\'}" href="${esc(url)}" download="${esc(name)}" title="${esc(name)}">${inner}${gone ? \'<span class="chip-gone">gone</span>\' : \'\'}</a>' }],
  ['file-chip', 'Text to escape', { html: '<a class="file-chip" href="/upload/q-1/fish.md" download="Fish &amp; &quot;chips&quot;, it&#39;s on.md" title="Fish &amp; &quot;chips&quot;, it&#39;s on.md"><i class="icon-file-text" aria-hidden="true"></i><span class="chip-name">Fish &amp; &quot;chips&quot;, it&#39;s on.md</span><span class="chip-size">3 B</span></a>', from: '<a class="file-chip${gone ? \' gone\' : \'\'}" href="${esc(url)}" download="${esc(name)}" title="${esc(name)}">${inner}${gone ? \'<span class="chip-gone">gone</span>\' : \'\'}</a>' }],
  ['compound-box', 'Takes files', { html: '<div class="cb-row"><div class="dropbox cbox" data-drop="ov:q-1"><textarea data-overrule="q-1" rows="1" placeholder="Your answer instead"></textarea><div class="pills"></div><div class="cbar"><button type="button" class="ghost icon-btn" data-cb-clip="ov:q-1" aria-label="Attach files" title="Attach files"><i class="icon-paperclip" aria-hidden="true"></i></button><input type="file" multiple hidden data-cb-file><span class="cb-hint" title="Cmd+Enter sends; Enter adds a line">⌘↵ to send</span></div></div><button class="ghost" data-overrule-send="q-1">Overrule</button></div>', from: '<div class="cb-row"><div class="dropbox cbox"${take ? ` data-drop="${esc(key)}"` : \'\'}${secret ? ` data-cb-secret="${esc(secret)}"` : \'\'}>${field}${take ? `<div class="pills">${pillsHtml(key)}</div>` : \'\'}<div class="cbar">${clip}${chooser}<span class="cb-hint" title="${MAC ? \'Cmd\' : \'Ctrl\'}+Enter sends; Enter adds a line">${SEND_HINT}</span></div></div>${button}</div>' }],
  ['compound-box', 'Not on a Mac', { html: '<div class="cb-row"><div class="dropbox cbox" data-drop="ov:q-1"><textarea data-overrule="q-1" rows="1" placeholder="Your answer instead"></textarea><div class="pills"></div><div class="cbar"><button type="button" class="ghost icon-btn" data-cb-clip="ov:q-1" aria-label="Attach files" title="Attach files"><i class="icon-paperclip" aria-hidden="true"></i></button><input type="file" multiple hidden data-cb-file><span class="cb-hint" title="Ctrl+Enter sends; Enter adds a line">Ctrl+↵ to send</span></div></div><button class="ghost" data-overrule-send="q-1">Overrule</button></div>', from: '<div class="cb-row"><div class="dropbox cbox"${take ? ` data-drop="${esc(key)}"` : \'\'}${secret ? ` data-cb-secret="${esc(secret)}"` : \'\'}>${field}${take ? `<div class="pills">${pillsHtml(key)}</div>` : \'\'}<div class="cbar">${clip}${chooser}<span class="cb-hint" title="${MAC ? \'Cmd\' : \'Ctrl\'}+Enter sends; Enter adds a line">${SEND_HINT}</span></div></div>${button}</div>' }],
  ['compound-box', 'With pills', { html: '<div class="cb-row"><div class="dropbox cbox" data-drop="q:q-1"><textarea data-q="q-1" rows="1" placeholder="Add a note (optional)"></textarea><div class="pills"><span class="att-pill" data-pill-state="ok" data-pill-id="p-1"><i class="icon-file-text" aria-hidden="true"></i><span class="pill-name" title="notes.md">notes.md</span><span class="pill-size">1.2 KB</span><button type="button" data-pill-remove="" aria-label="Remove notes.md">×</button></span></div><div class="cbar"><button type="button" class="ghost icon-btn" data-cb-clip="q:q-1" aria-label="Attach files" title="Attach files"><i class="icon-paperclip" aria-hidden="true"></i></button><input type="file" multiple hidden data-cb-file><span class="cb-hint" title="Cmd+Enter sends; Enter adds a line">⌘↵ to send</span></div></div><button data-answer="q-1">Answer</button></div>', from: '<div class="cb-row"><div class="dropbox cbox"${take ? ` data-drop="${esc(key)}"` : \'\'}${secret ? ` data-cb-secret="${esc(secret)}"` : \'\'}>${field}${take ? `<div class="pills">${pillsHtml(key)}</div>` : \'\'}<div class="cbar">${clip}${chooser}<span class="cb-hint" title="${MAC ? \'Cmd\' : \'Ctrl\'}+Enter sends; Enter adds a line">${SEND_HINT}</span></div></div>${button}</div>' }],
  ['compound-box', 'No files', { html: '<div class="cb-row"><div class="dropbox cbox"><textarea data-q="q-1" rows="1" placeholder="What should change?"></textarea><div class="cbar"><span class="cb-hint" title="Cmd+Enter sends; Enter adds a line">⌘↵ to send</span></div></div></div>', from: '<div class="cb-row"><div class="dropbox cbox"${take ? ` data-drop="${esc(key)}"` : \'\'}${secret ? ` data-cb-secret="${esc(secret)}"` : \'\'}>${field}${take ? `<div class="pills">${pillsHtml(key)}</div>` : \'\'}<div class="cbar">${clip}${chooser}<span class="cb-hint" title="${MAC ? \'Cmd\' : \'Ctrl\'}+Enter sends; Enter adds a line">${SEND_HINT}</span></div></div>${button}</div>' }],
  ['compound-box', 'A text secret', { html: '<div class="cb-row"><div class="dropbox cbox" data-cb-secret="text"><textarea class="masked" rows="1" data-secret="s-1" aria-label="API_TOKEN" placeholder="Paste the value (several lines are fine)"></textarea><div class="cbar"><button type="button" class="ghost icon-btn" data-cb-clip="text" aria-label="Attach files" title="Attach files"><i class="icon-paperclip" aria-hidden="true"></i></button><input type="file" hidden data-cb-file><span class="cb-hint" title="Cmd+Enter sends; Enter adds a line">⌘↵ to send</span></div></div></div>', from: '<div class="cb-row"><div class="dropbox cbox"${take ? ` data-drop="${esc(key)}"` : \'\'}${secret ? ` data-cb-secret="${esc(secret)}"` : \'\'}>${field}${take ? `<div class="pills">${pillsHtml(key)}</div>` : \'\'}<div class="cbar">${clip}${chooser}<span class="cb-hint" title="${MAC ? \'Cmd\' : \'Ctrl\'}+Enter sends; Enter adds a line">${SEND_HINT}</span></div></div>${button}</div>' }],
  ['compound-box', 'A file secret', { html: '<div class="cb-row"><div class="dropbox cbox" data-cb-secret="file"><input type="file" hidden="" data-secret="s-2" aria-label="TLS_CERT"/><span class="cb-fname">None</span><div class="cbar"><button type="button" class="ghost icon-btn" data-cb-clip="file" aria-label="Attach files" title="Attach files"><i class="icon-paperclip" aria-hidden="true"></i></button><span class="cb-hint" title="Cmd+Enter sends; Enter adds a line">⌘↵ to send</span></div></div></div>', from: '<div class="cb-row"><div class="dropbox cbox"${take ? ` data-drop="${esc(key)}"` : \'\'}${secret ? ` data-cb-secret="${esc(secret)}"` : \'\'}>${field}${take ? `<div class="pills">${pillsHtml(key)}</div>` : \'\'}<div class="cbar">${clip}${chooser}<span class="cb-hint" title="${MAC ? \'Cmd\' : \'Ctrl\'}+Enter sends; Enter adds a line">${SEND_HINT}</span></div></div>${button}</div>' }],
  ['compound-box', 'Text to escape', { html: '<div class="cb-row"><div class="dropbox cbox" data-drop="Fish &amp; &quot;chips&quot;, it&#39;s on"><textarea id="tl-c-text" rows="1" placeholder="Message"></textarea><div class="pills"></div><div class="cbar"><button type="button" class="ghost icon-btn" data-cb-clip="Fish &amp; &quot;chips&quot;, it&#39;s on" aria-label="Attach files" title="Attach files"><i class="icon-paperclip" aria-hidden="true"></i></button><input type="file" multiple hidden data-cb-file><span class="cb-hint" title="Cmd+Enter sends; Enter adds a line">⌘↵ to send</span></div></div></div>', from: '<div class="cb-row"><div class="dropbox cbox"${take ? ` data-drop="${esc(key)}"` : \'\'}${secret ? ` data-cb-secret="${esc(secret)}"` : \'\'}>${field}${take ? `<div class="pills">${pillsHtml(key)}</div>` : \'\'}<div class="cbar">${clip}${chooser}<span class="cb-hint" title="${MAC ? \'Cmd\' : \'Ctrl\'}+Enter sends; Enter adds a line">${SEND_HINT}</span></div></div>${button}</div>' }],
  // the shared helpers' output (checks/helper-html.mjs wrote these; U2 checks each against its helper)
  ['card-head', 'Default', { helper: 'cardHead', args: ['target', 'Ship the hub', {}], html: '<div class="card-head"><i class="icon-target" aria-hidden="true"></i>Ship the hub<span class="grow"></span></div>' }],
  ['card-head', 'With extra', { helper: 'cardHead', args: ['activity', 'disk', { extra: '<span class="badge good">ok</span>' }], html: '<div class="card-head"><i class="icon-activity" aria-hidden="true"></i>disk<span class="grow"><span class="badge good">ok</span></span></div>' }],
  ['card-head', 'With its menu', { helper: 'cardHead', args: ['flag', 'Ship the hub', { id: 'g-12', open: 'goal/g-12' }], html: '<div class="card-head"><i class="icon-flag" aria-hidden="true"></i>Ship the hub<span class="grow"></span><details class="menu"><summary aria-label="Details"><i class="icon-ellipsis" aria-hidden="true"></i></summary><div class="pop"><div class="kv"><span>ID</span><code>g-12</code></div><button class="ghost" data-copy="g-12">Copy ID</button><button type="button" class="ghost" data-menu-open="goal/g-12">Open in side peek</button></div></details></div>' }],
  ['card-head', 'With a lead', { helper: 'cardHead', args: ['target', 'Ship the hub', { lead: '<button type="button" class="goal-grip" data-goal-grip="g-12" aria-label="Reorder Ship the hub" title="Drag to reorder; or ↑ and ↓"><i class="icon-grip-vertical" aria-hidden="true"></i></button>' }], html: '<div class="card-head"><button type="button" class="goal-grip" data-goal-grip="g-12" aria-label="Reorder Ship the hub" title="Drag to reorder; or ↑ and ↓"><i class="icon-grip-vertical" aria-hidden="true"></i></button><i class="icon-target" aria-hidden="true"></i>Ship the hub<span class="grow"></span></div>' }],
  ['card-menu', 'Default', { helper: 'menuOf', args: ['t-20261127-1', [], null], html: '<details class="menu"><summary aria-label="Details"><i class="icon-ellipsis" aria-hidden="true"></i></summary><div class="pop"><div class="kv"><span>ID</span><code>t-20261127-1</code></div><button class="ghost" data-copy="t-20261127-1">Copy ID</button></div></details>' }],
  ['card-menu', 'Rows and a peek', { helper: 'menuOf', args: ['g-12', [['Created', 'Nov 2'], ['By', 'owner']], 'goal/g-12'], html: '<details class="menu"><summary aria-label="Details"><i class="icon-ellipsis" aria-hidden="true"></i></summary><div class="pop"><div class="kv"><span>ID</span><code>g-12</code><span>Created</span><span>Nov 2</span><span>By</span><span>owner</span></div><button class="ghost" data-copy="g-12">Copy ID</button><button type="button" class="ghost" data-menu-open="goal/g-12">Open in side peek</button></div></details>' }],
  ['card-menu', 'A record card', { helper: 'cardMenu', args: ['ticket', 'kit-1041', [['Phase', 'build']]], html: '<details class="menu"><summary aria-label="Details"><i class="icon-ellipsis" aria-hidden="true"></i></summary><div class="pop"><div class="kv"><span>ID</span><code>kit-1041</code><span>Phase</span><span>build</span></div><button class="ghost" data-copy="kit-1041">Copy ID</button><button type="button" class="ghost" data-menu-open="ticket/kit-1041">Open in side peek</button></div></details>' }],
  ['card-menu', 'Extra actions', { helper: 'menuOf', args: [null, [['Moved', 'by the owner']], null, '<button type="button" class="ghost" data-move="up">Move up</button>'], html: '<details class="menu"><summary aria-label="Details"><i class="icon-ellipsis" aria-hidden="true"></i></summary><div class="pop"><div class="kv"><span>Moved</span><span>by the owner</span></div><button type="button" class="ghost" data-move="up">Move up</button></div></details>' }],
  ['empty', 'Default', { helper: 'empty', args: ['None'], html: '<p class="empty">None</p>' }],
  ['empty', 'With code', { helper: 'empty', args: ['No sensors yet: add one with <code>devteam sensor add</code>.'], html: '<p class="empty">No sensors yet: add one with <code>devteam sensor add</code>.</p>' }],
  ['empty', 'Long text', { helper: 'empty', args: ['Nothing has been learned yet. Lessons appear here once the supervisor turns repeated observations into a rule the next sessions read, and you accept it.'], html: '<p class="empty">Nothing has been learned yet. Lessons appear here once the supervisor turns repeated observations into a rule the next sessions read, and you accept it.</p>' }],
  ['fleet-switch', 'Run', { helper: 'fleetSwitch', args: [{ scope: 'project', mode: 'run' }], html: '<div class="fleet-switch" data-scope="project" data-mode="run"><span class="k"><span class="dot green"></span>Fleet</span><span class="seg" role="group" aria-label="The whole fleet: run, drain or park"><button type="button" data-fleet="run" title="Workers start and continue tickets" aria-pressed="true">Run</button><button type="button" data-fleet="drain" title="Workers finish what they have; nothing new starts" aria-pressed="false">Drain</button><button type="button" data-fleet="park" title="Every session stops where it is" aria-pressed="false">Park</button></span></div>' }],
  ['fleet-switch', 'Drain', { helper: 'fleetSwitch', args: [{ scope: 'project', mode: 'drain' }], html: '<div class="fleet-switch" data-scope="project" data-mode="drain"><span class="k"><span class="dot amber"></span>Fleet</span><span class="seg" role="group" aria-label="The whole fleet: run, drain or park"><button type="button" data-fleet="run" title="Workers start and continue tickets" aria-pressed="false">Run</button><button type="button" data-fleet="drain" title="Workers finish what they have; nothing new starts" aria-pressed="true">Drain</button><button type="button" data-fleet="park" title="Every session stops where it is" aria-pressed="false">Park</button></span></div>' }],
  ['fleet-switch', 'Park, confirming', { helper: 'fleetSwitch', args: [{ scope: 'project', mode: 'run', confirming: true }], html: '<div class="fleet-switch" data-scope="project" data-mode="run" data-confirming="1"><span class="k"><span class="dot green"></span>Fleet</span><span class="seg" role="group" aria-label="The whole fleet: run, drain or park"><button type="button" data-fleet="run" title="Workers start and continue tickets" aria-pressed="true">Run</button><button type="button" data-fleet="drain" title="Workers finish what they have; nothing new starts" aria-pressed="false">Drain</button><button type="button" data-fleet="park" class="confirm" data-confirm="1" title="Every session stops where it is" aria-pressed="false">Confirm park</button></span></div>' }],
  ['fleet-switch', 'Machine, mixed', { helper: 'fleetSwitch', args: [{ scope: 'machine', mode: 'mixed', counts: { running: 2, draining: 1, parked: 1 }, confirming: true }], html: '<div class="fleet-switch" data-scope="machine" data-mode="mixed" data-confirming="1"><span class="k"><span class="dot amber"></span>Mixed: 2 running, 1 draining, 1 parked</span><span class="seg" role="group" aria-label="Every fleet on this machine: run, drain or park"><button type="button" data-fleet="run" title="Workers start and continue tickets" aria-pressed="false">Run</button><button type="button" data-fleet="drain" title="Workers finish what they have; nothing new starts" aria-pressed="false">Drain</button><button type="button" data-fleet="park" class="confirm" data-confirm="1" title="Every session stops where it is" aria-pressed="false">Park 3 projects?</button></span></div>' }],
  ['fleet-switch', 'A hub row', { helper: 'fleetSwitch', args: [{ scope: 'row', mode: 'park' }], html: '<div class="fleet-switch" data-scope="row" data-mode="park"><span class="k"><span class="dot "></span></span><span class="seg" role="group" aria-label="This project: run, drain or park"><button type="button" data-fleet="run" title="Workers start and continue tickets" aria-pressed="false">Run</button><button type="button" data-fleet="drain" title="Workers finish what they have; nothing new starts" aria-pressed="false">Drain</button><button type="button" data-fleet="park" title="Every session stops where it is" aria-pressed="true">Park</button></span></div>' }],
  ['fleet-switch', 'Busy', { helper: 'fleetSwitch', args: [{ scope: 'project', mode: 'drain', busy: 'Draining…' }], html: '<div class="fleet-switch" data-scope="project" data-mode="drain"><span class="k"><span class="dot amber"></span>Fleet</span><span class="seg" role="group" aria-label="The whole fleet: run, drain or park"><button type="button" data-fleet="run" title="Workers start and continue tickets" aria-pressed="false" disabled>Run</button><button type="button" data-fleet="drain" title="Workers finish what they have; nothing new starts" aria-pressed="true" disabled>Drain</button><button type="button" data-fleet="park" title="Every session stops where it is" aria-pressed="false" disabled>Park</button></span><span class="msg">Draining…</span></div>' }],
  ['fleet-switch', 'Error', { helper: 'fleetSwitch', args: [{ scope: 'project', mode: 'run', error: 'The kit refused: not the host' }], html: '<div class="fleet-switch" data-scope="project" data-mode="run"><span class="k"><span class="dot green"></span>Fleet</span><span class="seg" role="group" aria-label="The whole fleet: run, drain or park"><button type="button" data-fleet="run" title="Workers start and continue tickets" aria-pressed="true">Run</button><button type="button" data-fleet="drain" title="Workers finish what they have; nothing new starts" aria-pressed="false">Drain</button><button type="button" data-fleet="park" title="Every session stops where it is" aria-pressed="false">Park</button></span><span class="err">The kit refused: not the host</span></div>' }],
  ['heartbeat', 'Two weeks', { helper: 'heartbeat', args: [[{ day: '2026-11-14' }, { day: '2026-11-15', items: ['metrics'] }, { day: '2026-11-16', items: ['metrics', 'lessons'] }, { day: '2026-11-17' }, { day: '2026-11-18', items: ['a', 'b', 'c'] }, { day: '2026-11-19', items: ['a', 'b', 'c', 'd', 'e'] }, { day: '2026-11-20', failed: true, items: ['metrics'] }, { day: '2026-11-21' }, { day: '2026-11-22', items: ['metrics'] }, { day: '2026-11-23' }, { day: '2026-11-24', items: ['release'] }, { day: '2026-11-25' }, { day: '2026-11-26', items: ['metrics', 'lessons'] }, { day: '2026-11-27', items: ['metrics'] }]], html: '<div class="heartbeat" role="img" aria-label="Upkeep, the last 14 days" style="--hb-n:14"><i class="" title="Nov 14: quiet"></i><i class="l1" title="Nov 15: metrics"></i><i class="l2" title="Nov 16: metrics, lessons"></i><i class="" title="Nov 17: quiet"></i><i class="l3" title="Nov 18: a, b, c"></i><i class="l4" title="Nov 19: a, b, c, d, e"></i><i class="bad" title="Nov 20: metrics"></i><i class="" title="Nov 21: quiet"></i><i class="l1" title="Nov 22: metrics"></i><i class="" title="Nov 23: quiet"></i><i class="l1" title="Nov 24: release"></i><i class="" title="Nov 25: quiet"></i><i class="l2" title="Nov 26: metrics, lessons"></i><i class="l1" title="Nov 27 (today): metrics"></i></div><div class="hb-labels"><span>Nov 14</span><span>today</span></div>' }],
  ['heartbeat', 'A failed day', { helper: 'heartbeat', args: [[{ day: '2026-11-26' }, { day: '2026-11-27', failed: true }]], html: '<div class="heartbeat" role="img" aria-label="Upkeep, the last 2 days" style="--hb-n:2"><i class="" title="Nov 26: quiet"></i><i class="bad" title="Nov 27 (today): quiet"></i></div><div class="hb-labels"><span>Nov 26</span><span>today</span></div>' }],
  ['heartbeat', 'No days', { helper: 'heartbeat', args: [[]], html: '<div class="heartbeat" role="img" aria-label="Upkeep, the last 0 days" style="--hb-n:1"></div><div class="hb-labels"><span></span><span>today</span></div>' }],
  ['peek-section', 'Default', { helper: 'psect', args: ['Observations it made', '<p class="empty">None</p>'], html: '<div class="card psect"><div class="card-head"><span class="grow">Observations it made</span></div><div class="psect-body"><p class="empty">None</p></div></div>' }],
  ['peek-section', 'With rows', { helper: 'psect', args: ['Incidents', '<div class="rows sensor-rows"><div class="rowline" data-open="problem/p-7" tabindex="0" role="link"><span class="dot amber"></span><span class="t">Disk fills up</span><span class="r">Nov 27</span></div></div>'], html: '<div class="card psect"><div class="card-head"><span class="grow">Incidents</span></div><div class="psect-body"><div class="rows sensor-rows"><div class="rowline" data-open="problem/p-7" tabindex="0" role="link"><span class="dot amber"></span><span class="t">Disk fills up</span><span class="r">Nov 27</span></div></div></div></div>' }],
  ['pill', 'Building', { helper: 'statusPill', args: ['building'], html: '<span class="pill green">Building</span>' }],
  ['pill', 'Moving', { helper: 'statusPill', args: ['moving'], html: '<span class="pill blue">Moving</span>' }],
  ['pill', 'Waiting on you', { helper: 'statusPill', args: ['waiting'], html: '<span class="pill amber">Waiting on you</span>' }],
  ['pill', 'Fully blocked', { helper: 'statusPill', args: ['blocked'], html: '<span class="pill red">Fully blocked</span>' }],
  ['pill', 'Idle', { helper: 'statusPill', args: ['idle'], html: '<span class="pill">Idle</span>' }],
  ['props-table', 'Default', { helper: 'props', args: [[['Ticket', 'kit-1041'], ['Phase', 'spec']]], html: '<dl class="props"><dt>Ticket</dt><dd>kit-1041</dd><dt>Phase</dt><dd>spec</dd></dl>' }],
  ['props-table', 'With tips', { helper: 'props', args: [[['Risk', 'normal', 'How likely the change breaks something'], ['Size', 'M']]], html: '<dl class="props"><dt title="How likely the change breaks something" tabindex="0">Risk</dt><dd>normal</dd><dt>Size</dt><dd>M</dd></dl>' }],
  ['props-table', 'An empty value', { helper: 'props', args: [[['Owner', null]]], html: '<dl class="props"><dt>Owner</dt><dd></dd></dl>' }],
  ['props-table', 'No rows', { helper: 'props', args: [[]], html: '<dl class="props"></dl>' }],
  ['tab-bar', 'Default', { helper: 'tabBar', args: [{ tabs: [{ id: 'open', label: 'Open', count: 3 }, { id: 'resolved', label: 'Resolved', count: 12 }], selected: 'open', panel: 'th-list' }], html: '<div class="tabbar" role="tablist"><button type="button" role="tab" data-tab="open" id="tab-th-list-open" aria-controls="th-list" aria-selected="true" tabindex="0">Open <span class="n">3</span></button><button type="button" role="tab" data-tab="resolved" id="tab-th-list-resolved" aria-controls="th-list" aria-selected="false" tabindex="-1">Resolved <span class="n">12</span></button></div>' }],
  ['tab-bar', 'A count waiting', { helper: 'tabBar', args: [{ tabs: [{ id: 'inbox', label: 'Inbox', count: 2, waiting: true }, { id: 'all', label: 'All' }], selected: 'all' }], html: '<div class="tabbar" role="tablist"><button type="button" role="tab" data-tab="inbox" aria-selected="false" tabindex="-1">Inbox <span class="n blue">2</span></button><button type="button" role="tab" data-tab="all" aria-selected="true" tabindex="0">All</button></div>' }],
  ['tab-bar', 'A disabled tab', { helper: 'tabBar', args: [{ tabs: [{ id: 'active', label: 'Active' }, { id: 'blocked', label: 'Blocked', disabled: true }], selected: 'blocked' }], html: '<div class="tabbar" role="tablist"><button type="button" role="tab" data-tab="active" aria-selected="true" tabindex="0">Active</button><button type="button" role="tab" data-tab="blocked" aria-selected="false" tabindex="-1" aria-disabled="true">Blocked</button></div>' }],
  ['tab-bar', 'Sub', { helper: 'tabBar', args: [{ tabs: [{ id: 'day', label: 'Day' }, { id: 'week', label: 'Week' }], selected: 'week', size: 'sub' }], html: '<div class="tabbar sub" role="tablist"><button type="button" role="tab" data-tab="day" aria-selected="false" tabindex="-1">Day</button><button type="button" role="tab" data-tab="week" aria-selected="true" tabindex="0">Week</button></div>' }],
  ['tab-bar', 'No tabs', { helper: 'tabBar', args: [{ tabs: [] }], html: '<div class="tabbar" role="tablist"></div>' }],
  // kit-1042: markup in a markup prop, and a text prop holding & " '
  ['empty', 'With markup', { helper: 'empty', args: ['Nothing yet: <a href="#goals">set a goal</a>.'], html: '<p class="empty">Nothing yet: <a href="#goals">set a goal</a>.</p>' }],
  ['props-table', 'A markup value', { helper: 'props', args: [[['Ticket', '<code>kit-1042</code>']]], html: '<dl class="props"><dt>Ticket</dt><dd><code>kit-1042</code></dd></dl>' }],
  ['props-table', 'Text to escape', { helper: 'props', args: [[['Fish & "chips", it\'s on', 'yes', 'Fish & "chips", it\'s on']]], html: '<dl class="props"><dt title="Fish &amp; &quot;chips&quot;, it&#39;s on" tabindex="0">Fish &amp; &quot;chips&quot;, it&#39;s on</dt><dd>yes</dd></dl>' }],
  ['peek-section', 'Text to escape', { helper: 'psect', args: ['Fish & "chips", it\'s on', '<p class="empty">None</p>'], html: '<div class="card psect"><div class="card-head"><span class="grow">Fish &amp; &quot;chips&quot;, it&#39;s on</span></div><div class="psect-body"><p class="empty">None</p></div></div>' }],
];
export const EXPECT = {};
for (const [c, t, e] of ROWS) (EXPECT[c] ??= {})[t] = e;

// ---- always ----

const componentsIn = (ui) => (fs.existsSync(ui) ? fs.readdirSync(ui).filter((f) => f.endsWith('.tsx') && !f.endsWith('.specimens.tsx')).map((f) => f.slice(0, -4)).sort() : []);
// a specimens file's titles
const titlesIn = (file) => [...read(file).matchAll(/\btitle:\s*(['"])((?:\\.|(?!\1).)*)\1/g)].map((m) => m[2].replace(/\\(.)/g, '$1'));
const pascal = (n) => n.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join('');

test(`U1 the components in src/shared/ui/ are the ${NAMES.length}, each with its specimens file, whose titles are its EXPECT entries`, () => {
  const got = componentsIn(UI);
  assert.deepEqual({ missing: NAMES.filter((n) => !got.includes(n)), extra: got.filter((n) => !NAMES.includes(n)) }, { missing: [], extra: [] }, `the components in src/shared/ui/ are the ${NAMES.length}`);
  for (const n of NAMES) {
    const s = path.join(UI, `${n}.specimens.tsx`);
    assert.ok(fs.existsSync(s), `${n}.tsx has ${n}.specimens.tsx beside it`);
    assert.deepEqual([...titlesIn(s)].sort(), Object.keys(EXPECT[n] ?? {}).sort(), `${n}.specimens.tsx's titles are EXPECT's ${n} entries`);
  }
});

// kit-1042: the dashboard's sweep. SWEEP: each site file of the sweep (under src/views/) with the components it
// renders from src/shared/ui/; the PR body lists the same (U6). MOVED: each CSS rule the sweep moved, unchanged,
// from a view's CSS into the component's own <name>.css, as [component, from (under src/views/), its text at the
// base] (U7).
export const SWEEP = {
  'attachments/chips.ts': ['file-chip'],
  'attachments/compound-box.ts': ['compound-box'],
  'attachments/pills.ts': ['attachment-pill', 'drop-box'],
  'board/index.tsx': ['card', 'card-head', 'legend'],
  'board/progress.ts': ['meter'],
  'goals/cards.ts': ['badge', 'card', 'hold-bar', 'segmented', 'title-link'],
  'goals/order.ts': ['empty'],
  'loop/index.tsx': ['card', 'tab-bar'],
  'overview/render.ts': ['badge', 'empty', 'row-line', 'rows', 'section', 'stat'],
  'peek-kinds/files.ts': ['loading'],
  'peek-kinds/goal-peek.ts': ['badge', 'card', 'loading', 'peek-section', 'timeline'],
  'peek-kinds/goals.ts': ['badge', 'gate-dot'],
  'peek-kinds/lineage.ts': ['badge', 'card', 'loading'],
  'peek-kinds/messages.ts': ['badge', 'card'],
  'peek-kinds/records.ts': ['badge', 'loading'],
  'peek-kinds/tickets.ts': ['badge'],
  'peeks/history.ts': ['loading', 'timeline'],
  'peeks/index.tsx': ['button', 'drawer-head'],
  'peeks/pieces.ts': ['card', 'gate-dot', 'legend', 'no-shell', 'phase-strip', 'table'],
  'peeks/props.ts': ['button', 'peek-section', 'props-table'],
  'review/index.tsx': ['no-shell'],
  'settings/jobs.ts': ['card'],
  'settings/page.ts': ['card', 'stepper'],
  'threads-panel/index.tsx': ['button', 'no-shell'],
  'viewer/index.tsx': ['button', 'no-shell'],
};
export const MOVED = [
  ["legend", "board/board.css", ".legend { display: flex; flex-wrap: wrap; gap: 6px 16px; font-size: 12px; color: var(--fg-2); margin-bottom: 6px; }"],
  ["legend", "board/board.css", ".legend i { display: inline-block; width: 18px; height: 0; border-top: 2px solid var(--muted); vertical-align: middle; margin-right: 6px; }"],
  ["legend", "board/board.css", ".legend i.done { border-top-color: var(--series-1); } .legend i.scope { border-top-style: dashed; } .legend i.fc { border-top-color: var(--series-1); border-top-style: dotted; }"],
  ["meter", "board/board.css", ".meter { height: 6px; background: var(--well); border-radius: 3px; overflow: hidden; }"],
  ["meter", "board/board.css", ".meter span { display: block; height: 100%; background: var(--series-1); border-radius: 3px; }"],
  ["stepper", "settings/settings.css", ".stepper { display: inline-flex; align-items: center; } .seg .stepper { border-left: 1px solid var(--line-2); }"],
  ["stepper", "settings/settings.css", ".stepper button { height: 28px; width: 28px; padding: 0; margin: 0; border: 0; border-radius: 0; }"],
  ["drop-box", "attachments/attachments.css", ".dropbox { margin-top: 8px; border: 1px solid var(--line-2); border-radius: 6px; background: var(--surface); min-width: 0; }"],
  ["drop-box", "attachments/attachments.css", ".dropbox textarea, .tl-compose .dropbox textarea { display: block; margin: 0; border: 0; border-radius: 6px; background: transparent; }"],
  ["drop-box", "attachments/attachments.css", ".dropbox textarea:focus { box-shadow: none; border: 0; }"],
  ["drop-box", "attachments/attachments.css", ".dropbox:focus-within { border-color: var(--blue); box-shadow: 0 0 0 3px color-mix(in srgb, var(--blue) 18%, transparent); }"],
  ["drop-box", "attachments/attachments.css", ".dropbox.drop-over { border: 1px dashed var(--blue); }"],
  ["drop-box", "attachments/attachments.css", ".dropbox > .pills { display: flex; flex-wrap: wrap; gap: 4px; padding: 0 8px; min-width: 0; }"],
  ["drop-box", "attachments/attachments.css", ".dropbox > .pills:not(:empty) { padding-bottom: 8px; }"],
  ["attachment-pill", "attachments/attachments.css", ".att-pill { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px; max-width: 100%; min-width: 0; font-size: 11px; font-weight: 500; line-height: 18px; padding: 0 2px 0 7px; border-radius: 999px; white-space: nowrap;\n    --c: var(--fg-2); color: var(--c); background: color-mix(in srgb, var(--c) 9%, transparent); border: 1px solid color-mix(in srgb, var(--c) 22%, transparent); }"],
  ["attachment-pill", "attachments/attachments.css", ".att-pill i { flex: none; }"],
  ["attachment-pill", "attachments/attachments.css", ".att-pill .pill-name { min-width: 0; max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--fg); }"],
  ["attachment-pill", "attachments/attachments.css", ".att-pill .pill-size, .att-pill .pill-up { flex: none; color: var(--muted); }"],
  ["attachment-pill", "attachments/attachments.css", ".att-pill button[data-pill-remove] { flex: none; height: 18px; width: 18px; margin: 0; padding: 0; border: 0; border-radius: 50%; background: none; color: inherit; line-height: 18px; font-size: 13px; }"],
  ["attachment-pill", "attachments/attachments.css", ".att-pill button[data-pill-remove]:hover { background: var(--hover); opacity: 1; }"],
  ["attachment-pill", "attachments/attachments.css", ".att-pill.refused { --c: var(--red-fg); white-space: normal; border-radius: 9px; padding-right: 7px; }"],
  ["attachment-pill", "attachments/attachments.css", ".att-pill.refused .pill-why { flex: 1 0 100%; min-width: 0; overflow-wrap: anywhere; padding-bottom: 2px; }"],
  ["file-chip", "attachments/attachments.css", ".file-chips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; min-width: 0; }"],
  ["file-chip", "attachments/attachments.css", ".file-chip { display: inline-flex; align-items: center; gap: 4px; max-width: 100%; min-width: 0; height: auto; margin: 0; padding: 0 7px; border-radius: 999px; font: inherit; font-size: 11px; font-weight: 500; line-height: 18px; white-space: nowrap; text-decoration: none; cursor: pointer;\n    --c: var(--fg-2); color: var(--c); background: color-mix(in srgb, var(--c) 9%, transparent); border: 1px solid color-mix(in srgb, var(--c) 22%, transparent); }"],
  ["file-chip", "attachments/attachments.css", ".file-chip:hover { opacity: 1; background: color-mix(in srgb, var(--c) 16%, transparent); }"],
  ["file-chip", "attachments/attachments.css", "span.file-chip { cursor: default; }"],
  ["file-chip", "attachments/attachments.css", "span.file-chip:hover { background: color-mix(in srgb, var(--c) 9%, transparent); }"],
  ["file-chip", "attachments/attachments.css", ".file-chip i { flex: none; }"],
  ["file-chip", "attachments/attachments.css", ".file-chip .chip-name { min-width: 0; max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--fg); }"],
  ["file-chip", "attachments/attachments.css", ".file-chip .chip-size { flex: none; color: var(--muted); }"],
  ["file-chip", "attachments/attachments.css", ".file-chip.gone { --c: var(--red-fg); cursor: default; }"],
  ["file-chip", "attachments/attachments.css", ".file-chip.gone .chip-name { color: var(--muted); text-decoration: line-through; }"],
  ["file-chip", "attachments/attachments.css", ".file-chip .chip-gone { flex: none; }"],
  ["compound-box", "attachments/attachments.css", ".cb-row { display: flex; align-items: flex-end; gap: 8px; margin-top: 8px; min-width: 0; }"],
  ["compound-box", "attachments/attachments.css", ".cb-row > .cbox { flex: 1; min-width: 0; margin: 0; }"],
  ["compound-box", "attachments/attachments.css", ".cb-row > button { flex: none; margin: 0; }"],
  ["compound-box", "attachments/attachments.css", ".cb-row > .cbox > textarea { display: block; box-sizing: border-box; width: 100%; margin: 0; border: 0; border-radius: 6px; background: transparent; resize: none; padding: 8px 10px 4px; line-height: 1.45; min-height: 34px; max-height: 160px; overflow-y: hidden; }"],
  ["compound-box", "attachments/attachments.css", ".cb-row > .cbox > textarea::placeholder { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }"],
  ["compound-box", "attachments/attachments.css", ".cbox > .cbar { display: flex; align-items: center; gap: 6px; padding: 0 6px 4px; min-width: 0; }"],
  ["compound-box", "attachments/attachments.css", ".cbox > .cbar [data-cb-clip] { flex: none; height: 24px; width: 26px; font-size: 14px; border: 0; background: none; color: var(--muted); }"],
  ["compound-box", "attachments/attachments.css", ".cbox > .cbar [data-cb-clip]:hover { background: var(--hover); color: var(--fg); }"],
  ["compound-box", "attachments/attachments.css", ".cbox > .cbar .cb-hint { flex: none; margin-left: auto; padding: 0 4px; font-size: 11.5px; line-height: 24px; color: var(--muted); white-space: nowrap; }"],
  ["compound-box", "attachments/attachments.css", ".cbox > .cb-fname { display: block; padding: 8px 10px 4px; font-size: 13px; line-height: 1.45; min-width: 0; overflow-wrap: anywhere; color: var(--fg-2); }"],
];
// The string forms (ruling d-20261203-032557515; the spec's string-forms table): each component a .ts view
// renders exports `<camel>Html` beside its default. `children` is always markup, as `html`; `markup` names the
// other props the string form writes as given (markup), every other prop being text (escaped by the form). A
// markup entry is a prop name, then `[]` for each item of an array and `.<key>` for an item's field (`head[]`:
// each head cell; `rows[].1`: each row's value), then `:<name>` where the string form takes it under another name
// (`value:html`). `exact`: the string form writes its template's bytes exactly (S11, S22), so U8 compares it,
// byte for byte, with the specimen's EXPECT html too.
export const STRING_FORMS = {
  badge: { markup: [] }, button: { markup: [] }, card: { markup: [] }, loading: { markup: [] }, empty: { markup: [] },
  stat: { markup: [] }, 'row-line': { markup: [] }, rows: { markup: [] }, 'hold-bar': { markup: [] }, timeline: { markup: [] },
  'no-shell': { markup: [] }, legend: { markup: [] },
  section: { markup: [] }, segmented: { markup: [] }, 'title-link': { markup: [] },
  'gate-dot': { markup: [] },
  table: { markup: ['head[]'] },
  'props-table': { markup: ['rows[].1'] },
  'peek-section': { markup: [], exact: true },
  'phase-strip': { markup: [] },
  meter: { markup: [] },
  stepper: { markup: ['value:html'], exact: true },
  'drop-box': { markup: ['field', 'pills'], exact: true },
  'attachment-pill': { markup: [], exact: true },
  'file-chip': { markup: [], exact: true },
  'compound-box': { markup: ['field', 'button', 'pills'], exact: true },
  'menu-pop': { markup: [], exact: true },
};

const VIEWS = path.join(DASH, 'src', 'views');
const filesUnder = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesUnder(path.join(d, e.name)) : [path.join(d, e.name)])) : []);
const camel = (n) => n.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());

test('U6 each site file of the sweep imports each of its components from src/shared/ui/ and renders it (JSX <Pascal in a .tsx, <camel>Html( in a .ts), and holds no marker', () => {
  const wrong = [];
  for (const [rel, names] of Object.entries(SWEEP)) {
    const f = path.join(VIEWS, rel);
    if (!fs.existsSync(f)) { wrong.push(`views/${rel} is missing`); continue; }
    const src = read(f), c = noComments(src);
    if (/ui-candidate/.test(src)) wrong.push(`views/${rel} still holds a ui-candidate marker`);
    for (const n of names) {
      if (!NAMES.includes(n)) wrong.push(`SWEEP's ${n} is no component`);
      if (!new RegExp(`\\bfrom\\s+['"](?:\\.\\./)+shared/ui/${n}['"]`).test(c)) wrong.push(`views/${rel} imports no shared/ui/${n}`);
      const call = rel.endsWith('.tsx') ? new RegExp(`<${pascal(n)}[\\s/>]`) : new RegExp(`\\b${camel(n)}Html\\(`);
      if (!call.test(c)) wrong.push(`views/${rel} renders no ${n} (${rel.endsWith('.tsx') ? `<${pascal(n)}` : `${camel(n)}Html(`})`);
    }
  }
  assert.deepEqual(wrong, [], 'every site file renders each of its components from src/shared/ui/');
});

test('U7 each rule MOVED names is in its component\'s own <name>.css byte for byte, and in no CSS of the views', () => {
  const viewCss = filesUnder(VIEWS).filter((f) => f.endsWith('.css')).map((f) => [path.relative(VIEWS, f).split(path.sep).join('/'), read(f)]);
  const wrong = [];
  for (const [n, from, text] of MOVED) {
    const own = path.join(UI, `${n}.css`);
    if (!fs.existsSync(own) || !read(own).includes(text)) wrong.push(`${n}.css lacks ${JSON.stringify(text.slice(0, 60))}`);
    for (const [f, css] of viewCss) if (css.includes(text)) wrong.push(`views/${f} still holds ${JSON.stringify(text.slice(0, 60))} (from ${from})`);
  }
  assert.deepEqual(wrong, [], 'every moved rule is in its component\'s CSS and in no view\'s');
});

// kit-1043: the hub's sweep (ruling d-20261203-092153998). HUB_SWEEP: each hub site file (under apps/hub/src/views/)
// with the components it renders from @shared/ui/ (htmlEl(<camel>Html(…)) in a .ts, <Pascal in a .tsx); the PR body
// lists the same (U10). HUB_MOVED: each rule the sweep moved, unchanged, from the hub's CSS into a component's own
// <name>.css, as [component, from (under apps/hub/src/views/), its text at the base] (U11, U12).
const HUB_SRC = path.join(ROOT, 'apps', 'hub', 'src');
const HUB_VIEWS = path.join(HUB_SRC, 'views');
export const HUB_SWEEP = {
  'hub-overview/cards.ts': ['button', 'menu-pop'],
  'hub-settings/access.ts': ['badge', 'button', 'menu-pop'],
  'hub-shell/index.tsx': ['button'],
  'hub-threads/card.ts': ['button'],
};
// HUB_GONE: per site, the text that built it at the base (e2db8b5d), which must be gone from its file: so each site,
// not only each file, renders its component (spec-1 F2)
export const HUB_GONE = {
  'hub-overview/cards.ts': ["el('div', 'menu-pop')", "el('button', '', 'Open its dashboard')", "el('button', '', 'Open in a new tab')"],
  'hub-settings/access.ts': ["el('button', cls, words)", "el('span', 'badge green', 'Owner')", "el('span', 'badge blue', 'Admin')", "el('span', 'badge', 'invited')", "el('span', 'badge amber', 'View only')", "el('span', 'badge', 'Full')", "el('div', 'menu-pop oa-menu')", "el('button', a === 'remove' || a === 'revoke' ? 'red' : '', oaWord(x, a))"],
  'hub-shell/index.tsx': ['<button type="button" className="btn ghost" id="tl-pinbtn"', '<button type="button" className="btn ghost" id="tl-new">', '<button type="button" id="tl-pill"'],
  'hub-threads/card.ts': ["el('button', 'btn ghost x', '×')", "el('button', 'btn', 'Send')", "el('button', 'btn ghost', acts)", "b = document.createElement('button')", "el('button', 'btn ghost', 'Start the operator')", "el('button', 'tl-row')"],
};
export const HUB_MOVED = [
  ["menu-pop", "hub-shell/hub-shell.css", ".menu-pop { position: fixed; z-index: 45; min-width: 200px; max-width: calc(100vw - 16px); background: var(--raised); border: 1px solid var(--line-2); border-radius: 8px; box-shadow: 0 8px 28px rgba(0,0,0,.18); padding: 4px; display: flex; flex-direction: column; }"],
  ["menu-pop", "hub-shell/hub-shell.css", ".menu-pop .mi { padding: 6px 10px 8px; border-bottom: 1px solid var(--line); margin-bottom: 4px; font-size: 12px; display: grid; gap: 2px; }"],
  ["menu-pop", "hub-shell/hub-shell.css", ".menu-pop .mi div { display: flex; justify-content: space-between; gap: 12px; }"],
  ["menu-pop", "hub-shell/hub-shell.css", ".menu-pop .mi span { color: var(--muted); font-family: var(--mono); font-size: 11px; }"],
  ["menu-pop", "hub-shell/hub-shell.css", ".menu-pop .mi b { font-weight: 500; overflow-wrap: anywhere; text-align: right; }"],
  ["menu-pop", "hub-shell/hub-shell.css", ".menu-pop button { all: unset; padding: 6px 10px; border-radius: 6px; font-size: 12.5px; cursor: pointer; }"],
  ["menu-pop", "hub-shell/hub-shell.css", ".menu-pop button:hover, .menu-pop button:focus-visible { background: var(--hover); }"],
];

test('U10 no ui-candidate marker is left under apps/hub/src/ or apps/dashboard/src/shared/, and each hub site file imports each of its components from @shared/ui/ and renders it (htmlEl(<camel>Html( in a .ts, <Pascal in a .tsx)', () => {
  const wrong = [];
  for (const d of [HUB_SRC, path.join(DASH, 'src', 'shared')]) {
    for (const f of filesUnder(d)) if (/\.(?:tsx?|css)$/.test(f) && /ui-candidate/.test(read(f))) wrong.push(`${path.relative(ROOT, f).split(path.sep).join('/')} still holds a ui-candidate marker`);
  }
  for (const [rel, names] of Object.entries(HUB_SWEEP)) {
    const f = path.join(HUB_VIEWS, rel);
    if (!fs.existsSync(f)) { wrong.push(`hub views/${rel} is missing`); continue; }
    const c = noComments(read(f));
    for (const n of names) {
      if (!NAMES.includes(n)) wrong.push(`HUB_SWEEP's ${n} is no component`);
      if (!new RegExp(`\\bfrom\\s+['"]@shared/ui/${n}['"]`).test(c)) wrong.push(`hub views/${rel} imports no @shared/ui/${n}`);
      const call = rel.endsWith('.tsx') ? new RegExp(`<${pascal(n)}[\\s/>]`) : new RegExp(`\\bhtmlEl\\(\\s*${camel(n)}Html\\(`);
      if (!call.test(c)) wrong.push(`hub views/${rel} renders no ${n} (${rel.endsWith('.tsx') ? `<${pascal(n)}` : `htmlEl(${camel(n)}Html(`})`);
    }
    for (const g of HUB_GONE[rel] ?? []) if (c.includes(g)) wrong.push(`hub views/${rel} still builds a site as at the base: ${g}`);
  }
  for (const rel of Object.keys(HUB_GONE)) if (!HUB_SWEEP[rel]) wrong.push(`HUB_GONE's ${rel} is not in HUB_SWEEP`);
  assert.deepEqual(wrong, [], 'no marker left, and every hub site file renders each of its components from @shared/ui/');
});

test('U11 each rule HUB_MOVED names is in its component\'s own <name>.css byte for byte, and in no CSS of the hub\'s views', () => {
  const hubCss = filesUnder(HUB_VIEWS).filter((f) => f.endsWith('.css')).map((f) => [path.relative(HUB_VIEWS, f).split(path.sep).join('/'), read(f)]);
  const wrong = [];
  for (const [n, from, text] of HUB_MOVED) {
    const own = path.join(UI, `${n}.css`);
    if (!fs.existsSync(own) || !read(own).includes(text)) wrong.push(`${n}.css lacks ${JSON.stringify(text.slice(0, 60))}`);
    for (const [f, css] of hubCss) if (css.includes(text)) wrong.push(`hub views/${f} still holds ${JSON.stringify(text.slice(0, 60))} (from ${from})`);
  }
  assert.deepEqual(wrong, [], 'every moved rule is in its component\'s CSS and in no hub view\'s');
});

// A template, as a pattern: its literal text exact, each ${…} (braces balanced) a lazy wildcard. Inside an
// attribute's quoted value the wildcard holds no quote and no angle bracket, so it can't add an attribute or a
// tag (spec-2 F2-5); elsewhere in a tag (a template's `${dis}>`, which adds its own attributes) it holds no angle
// bracket; in text it holds anything (a view's content is markup).
export const templateRe = (from, { prefix = false, show = false, fill = false } = {}) => {
  let f = from;
  if (show) f = f.replace(/ hidden(?=[ >])/, '');
  if (fill) f = f.replace(/><\//, '>${…}</');
  let re = '', inTag = false, inQuote = false;
  for (let i = 0; i < f.length;) {
    if (f.startsWith('${', i)) {
      let depth = 0, j = i + 1;
      for (; j < f.length; j++) { if (f[j] === '{') depth++; else if (f[j] === '}' && --depth === 0) break; }
      re += inQuote ? '[^"<>]*?' : inTag ? '[^<>]*?' : '[\\s\\S]*?';
      i = j + 1;
    } else {
      const ch = f[i];
      if (inTag && ch === '"') inQuote = !inQuote;
      else if (!inQuote && ch === '<') inTag = true;
      else if (!inQuote && ch === '>') inTag = false;
      re += ch.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'); i++;
    }
  }
  return new RegExp(`^${re}${prefix ? '' : '$'}`);
};

// index.html's shared helpers, as U2 runs them: the devteam-shell-js block, and esc, empty, menuOf, cardMenu,
// psect, cardHead by name. Each helper, with what it reaches, is pinned at kit-1041's base by its hash: when it
// has changed since, or is gone, that helper's entries are a todo (the sweeps reconcile), not a failure.
const BASE = 'a1f984fc';
const HELPERS = ['tabBar', 'props', 'heartbeat', 'statusPill', 'fleetSwitch', 'empty', 'menuOf', 'cardMenu', 'psect', 'cardHead'];
export const helperSources = (src) => {
  const block = (name) => { const a = src.indexOf(`/* ${name} start */`), b = src.indexOf(`/* ${name} end */`); return a >= 0 && b > a ? src.slice(a, b) : null; };
  const line = (re) => src.match(re)?.[0] ?? null;
  const fn = (name) => { const a = src.search(new RegExp(`^function ${name}\\(`, 'm')); return a < 0 ? null : src.slice(a, src.indexOf('\n}\n', a) + 3); };
  const shell = block('devteam-shell-js');
  const pick = (re) => (shell ? (shell.match(re)?.[0] ?? null) : null);
  return {
    code: [shell, line(/^const esc = .*$/m), line(/^const empty = .*$/m), line(/^const menuOf = .*$/m), line(/^const cardMenu = .*$/m), line(/^const psect = .*$/m), fn('cardHead')],
    own: {
      tabBar: pick(/^function tabBar\([\s\S]*?\n\}\n/m), props: pick(/^const props = .*$/m), heartbeat: pick(/^function heartbeat\([\s\S]*?\n\}\n/m),
      statusPill: pick(/^const PULSE_STATES = [\s\S]*?^const statusPill = .*$/m), fleetSwitch: pick(/^const FLEET_MODES = [\s\S]*?^function fleetSwitch\([\s\S]*?\n\}\n/m),
      empty: line(/^const empty = .*$/m), menuOf: line(/^const menuOf = .*$/m), cardMenu: line(/^const cardMenu = .*$/m), psect: line(/^const psect = .*$/m), cardHead: fn('cardHead'),
    },
  };
};
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 16);
// A helper with everything it reaches: the code U2 runs, cut into its top-level declarations (a declaration runs
// to the next one; comment lines dropped), and from the helper's own, each declaration whose name it holds, and so
// on. Its pin is the hash of those declarations' texts, so a change to what a helper calls (tabSelected, TAB_ID,
// escHtml, …) makes its entries a todo too (spec-2 F2-2).
const DECL = /^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)|^(?:const|let|var)\s+([A-Za-z_$][\w$]*)/;
const declsOf = (code) => {
  const d = new Map();
  for (const chunk of code.filter((x) => x !== null)) {
    let name = null, body = [];
    const flush = () => { if (name) d.set(name, body.filter((l) => !/^\s*\/\//.test(l)).join('\n').trimEnd()); };
    for (const l of chunk.split('\n')) {
      const m = l.match(DECL);
      if (m) { flush(); name = m[1] ?? m[2]; body = [l]; } else if (name) body.push(l);
    }
    flush();
  }
  return d;
};
export const reach = (H, helper) => {
  const d = declsOf(H.code);
  if (!d.has(helper)) return null;
  const seen = new Set([helper]), todo = [helper];
  while (todo.length) {
    const text = d.get(todo.pop());
    for (const w of new Set(text.match(/[A-Za-z_$][\w$]*/g) ?? [])) if (d.has(w) && !seen.has(w)) { seen.add(w); todo.push(w); }
  }
  return [...seen].sort().map((n) => `${n}\n${d.get(n)}`).join('\n\n');
};
// each helper with what it reaches (reach), at the base, by hash (checks/pin.mjs)
export const PINNED = { tabBar: '4f34a0daca4605e2', props: '157001bb2111398c', heartbeat: '3e59745a34475233', statusPill: '43b0fc9bb0048b17', fleetSwitch: '0872d013524b093f', empty: '1604d441f8ca5936', menuOf: '649881e9615d4211', cardMenu: '408ef3d8926ef3d0', psect: '5598f6273097f702', cardHead: 'a209ccd2d151a81f' };
const hasIndex = fs.existsSync(INDEX);
// The helpers, run in a context of their own; null where one can't be had (its source gone, or the code no
// longer runs on its own): never a throw at load.
const loadHelpers = (H) => {
  try {
    const c = vm.createContext({ URLSearchParams, location: { pathname: '/', search: '' } });
    vm.runInContext(`${H.code.filter((x) => x !== null).join('\n')}\n;globalThis.H = { ${HELPERS.map((h) => `${h}: typeof ${h} === 'function' ? ${h} : null`).join(', ')} };`, c, { timeout: 5000 });
    return c.H;
  } catch (e) { return { error: e }; }
};

// kit-1778: in the tree (the package: no index.html, no hub.html), U2 runs each helper entry against the app's own
// helper, as the app has it: shared/shell/shell.ts's tabBar, props, heartbeat, statusPill and fleetSwitch;
// lib/shell-page.ts's empty; lib/words-plain.ts's menuOf, cardMenu and cardHead, wired with shell-page's esc as
// views/words/wire.ts wires it (its optional seams, the copy-link button among them, unwired: EXPECT has none);
// and views/peeks/props.ts's psect line, its types stripped, run with the ui folder's peekSectionHtml (props.ts
// imports views, so it can't load on Node; uiForms compiles the ui folder, as U8 does). The template and hub
// entries make no part there: what they compare with isn't in the package, and U5 checks each specimen's markup
// in the tree (test/split/ledger/retired/apps-ui.test.mjs.json retires them, naming it). A helper the app no
// longer has fails its parts, naming what is missing.
const appHelpers = async () => {
  const src = path.join(DASH, 'src');
  const load = (f) => import(pathToFileURL(path.join(src, f)).href);
  const out = {};
  const missing = {};
  const take = async (names, get) => { try { Object.assign(out, await get()); } catch (e) { for (const n of names) missing[n] = e.message; } };
  await take(['tabBar', 'props', 'heartbeat', 'statusPill', 'fleetSwitch'], async () => { const m = await load('shared/shell/shell.ts'); return { tabBar: m.tabBar, props: m.props, heartbeat: m.heartbeat, statusPill: m.statusPill, fleetSwitch: m.fleetSwitch }; });
  await take(['empty', 'menuOf', 'cardMenu', 'cardHead'], async () => {
    const page = await load('lib/shell-page.ts'), words = await load('lib/words-plain.ts');
    words.wireWords({ esc: page.esc });
    return { empty: page.empty, menuOf: words.menuOf, cardMenu: words.cardMenu, cardHead: words.cardHead };
  });
  await take(['psect'], async () => {
    const line = read(path.join(src, 'views', 'peeks', 'props.ts')).match(/^export const psect = (.*)$/m);
    if (!line) throw new Error('views/peeks/props.ts holds no `export const psect = …` line');
    // closed once psect is built (its modules stay loaded), before U8 compiles the folder again
    const ui = await uiForms(DASH);
    try { return { psect: new Function('peekSectionHtml', `return ${nodeModule.stripTypeScriptTypes(line[1])}`)(ui.forms.peekSectionHtml) }; } finally { ui.close(); }
  });
  return { out, missing };
};
const U2_SKIP = hasIndex ? false : !process.features?.typescript || typeof nodeModule.stripTypeScriptTypes !== 'function' ? 'no docs/devteam/dashboard/index.html here, and this Node strips no TypeScript types (22.18+, 23.6+), so the app\'s helpers can\'t load' : false;

test('U2 each helper entry is its helper\'s output, and each template entry matches its template in index.html (a changed one a todo)', { skip: U2_SKIP }, async (t) => {
  if (!hasIndex) {
    const { out, missing } = await appHelpers();
    for (const [c, title, e] of ROWS) {
      if (!e.helper) continue;
      await t.test(`${c} · ${title}: ${e.helper}`, () => {
        assert.equal(typeof out[e.helper], 'function', `${c} · ${title}: the app has ${e.helper} (${missing[e.helper] ?? 'not exported'})`);
        assert.equal(out[e.helper](...e.args), e.html, `${c} · ${title}: the html is the app's ${e.helper}'s output`);
      });
    }
    return;
  }
  const src = read(INDEX);
  const H = helperSources(src);
  const helpers = loadHelpers(H);
  for (const [c, title, e] of ROWS) {
    if (e.helper) {
      const fn = helpers[e.helper];
      const reached = H.own[e.helper] === null ? null : reach(H, e.helper);
      const why = reached === null ? 'is gone' : sha(reached) !== PINNED[e.helper] ? 'or what it calls changed' : typeof fn !== 'function' ? `no longer runs on its own (${helpers.error?.message ?? 'not defined'})` : null;
      await t.test(`${c} · ${title}: ${e.helper}`, { todo: why ? `index.html's ${e.helper} ${why} since ${BASE}: the sweeps reconcile ${c}` : false }, () => {
        assert.equal(fn?.(...e.args), e.html, `${c} · ${title}: the html is ${e.helper}'s output`);
      });
    } else if (e.hub) {
      // kit-1043: a hub component's row: its source is the hub.html line that builds it (no template there), so
      // the line gone is a failure, not a todo; the row's html holds the element the line's el('<tag>', '<class>')
      // builds (a specimen's frame, if it has one, is the row's frame, not its html)
      await t.test(`${c} · ${title}: its hub.html line`, () => {
        assert.ok(fs.existsSync(HUB) && read(HUB).includes(e.hub), `${c} · ${title}: hub.html holds its line ${e.hub}`);
        const m = e.hub.match(/el\('([a-z]+)', '([^']*)'\)/);
        assert.ok(m, `${c} · ${title}: its line builds an element with el('<tag>', '<class>')`);
        assert.ok(e.html.startsWith(`<${m[1]} class="${m[2]}"`), `${c} · ${title}: the html opens with <${m[1]} class="${m[2]}", the element its line builds`);
      });
    } else {
      const there = typeof e.from === 'string' && src.includes(e.from);
      await t.test(`${c} · ${title}: its template`, { todo: e.todo ?? (there ? false : `index.html no longer holds this template, as it did at ${BASE}: the sweeps reconcile ${c} (${String(e.from).slice(0, 60)}…)`) }, () => {
        assert.match(e.html, templateRe(e.from, e), `${c} · ${title}: the html matches its template`);
      });
    }
  }
});

// a component's code with comments blanked, and the bodies of strings and templates blanked (for U3)
const noComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
const code = (src) => noComments(src).replace(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"/g, (q) => `${q[0]}${q.slice(1, -1).replace(/./g, ' ')}${q[0]}`);
const FORBIDDEN = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'setInterval', 'setTimeout', 'localStorage', 'sessionStorage', 'document', 'window', 'location', 'useEffect', 'useLayoutEffect', 'useInsertionEffect', 'useState', 'useReducer', 'useSyncExternalStore', 'useTransition', 'useOptimistic', 'useActionState', 'requestAnimationFrame', 'requestIdleCallback', 'queueMicrotask', 'navigator', 'self', 'globalThis'];

test('U3 every component: its props type exported and its default export typed by it, imports from react (or a sibling component, or its own ./<name>.css) alone, no any, no data, no API, no effect', () => {
  for (const n of componentsIn(UI)) {
    const f = path.join(UI, `${n}.tsx`), src = read(f), c = code(src), P = `${pascal(n)}Props`;
    assert.match(src, new RegExp(`^export (?:type ${P} = \\{|interface ${P} \\{)`, 'm'), `${n}.tsx: export type ${P} = { … }`);
    assert.match(src, new RegExp(`^export default function ${pascal(n)}\\(\\{[^)]*\\}: ${P}\\)`, 'm'), `${n}.tsx: export default function ${pascal(n)}({ … }: ${P})`);
    // kit-1042: a component's own CSS (`import './<name>.css';`), in its own file only
    for (const m of src.matchAll(/^import\s[^'"]*['"]([^'"]+)['"]/gm)) assert.ok(m[1] === 'react' || m[1] === `./${n}.css` || (/^\.\/[a-z][a-z0-9-]*$/.test(m[1]) && NAMES.includes(m[1].slice(2))), `${n}.tsx imports from react, a sibling component or its own ./${n}.css only: ${m[1]}`);
    assert.doesNotMatch(c, /\bany\b/, `${n}.tsx: no any`);
    for (const w of FORBIDDEN) assert.doesNotMatch(c, new RegExp(`\\b${w}\\b`), `${n}.tsx uses ${w}`);
    assert.doesNotMatch(c, /\buse[A-Z]\w*\s*\(/, `${n}.tsx calls a hook (a component holds no state and no effect)`);
    assert.doesNotMatch(c, /\bimport\s*\(/, `${n}.tsx imports at run time (import())`);
    assert.doesNotMatch(c, /\brequire\s*\(/, `${n}.tsx calls require()`);
    assert.doesNotMatch(src, /\/api\//, `${n}.tsx names /api/`);
  }
});

// The classes CSS names: a stylesheet's selectors, comments and `:not(…)` dropped (a class named only inside
// :not() isn't styled by that rule).
const SHARED_REGIONS = ['css-base', 'css-common', 'css-chrome', 'css-misc', 'css-view-only'];
const selectorClasses = (css) => {
  const sel = [...css.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/:not\((?:[^()]|\([^()]*\))*\)/g, '').matchAll(/([^{}]+)\{/g)].map((m) => m[1]).join(' ');
  return new Set([...sel.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((m) => m[1]));
};
// the shell's stylesheets: kit-1075 split shell.css's regions over these five, which views/shell/regions.css loads
// where index.html has each region
const SHELL_FILES = ['shell.css', 'common.css', 'chrome.css', 'misc.css', 'view-only.css'].map((f) => path.join(DASH, 'src', 'views', 'shell', f));
// kit-988's shell CSS (ruling m-20261127-202634922): layout.css, and the shared regions of the shell's stylesheets
export const sharedClasses = () => {
  const texts = SHELL_FILES.map(read);
  const parts = [read(path.join(DASH, 'src', 'shared', 'layout', 'layout.css'))];
  for (const r of SHARED_REGIONS) {
    const holders = texts.filter((t) => t.includes(`/* ${r} start */`));
    assert.equal(holders.length, 1, `exactly one of the shell's stylesheets holds its ${r} region`);
    const t = holders[0], a = t.indexOf(`/* ${r} start */`), b = t.indexOf(`/* ${r} end */`);
    assert.ok(a >= 0 && b > a, `the shell's ${r} region is closed`);
    parts.push(t.slice(a, b));
  }
  return selectorClasses(parts.join('\n'));
};
// every class any CSS names: index.html's and hub.html's <style> blocks, and every .css of both apps' src/
export const anyCssClasses = () => {
  const out = new Set();
  const styles = (f) => (fs.existsSync(f) ? [...read(f).matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n') : '');
  const walk = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.css') ? [path.join(d, e.name)] : [])) : []);
  for (const css of [styles(INDEX), styles(HUB), ...[...walk(path.join(DASH, 'src')), ...walk(path.join(ROOT, 'apps', 'hub', 'src'))].map(read)]) for (const c of selectorClasses(css)) out.add(c);
  return out;
};
// The classes a base rule of another region styles (spec-3 F3-3): a rule of one class alone (`:where()` and
// pseudos dropped; no combinator, no id, no second class) in a region of index.html's <style> blocks that isn't
// kit-988's (devteam-layout and the five), or in a .css of the dashboard's views but the shell stylesheets' shared regions
// (and but the browser and canvas views, out of the sweeps).
// Such a class (`.dropbox`, `.qcard`) belongs to its view's sweep even where kit-988's CSS names it in passing.
// (The hub's own <style> isn't read: the hub renders neither of the two it restyles, `.badge` and `a.pill`, S14.)
const OURS = new Set(['devteam-layout', ...SHARED_REGIONS]);
const baseRuleClasses = (css) => {
  const out = new Set();
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/:not\((?:[^()]|\([^()]*\))*\)/g, '').matchAll(/([^{}]+)\{/g)) for (const one of m[1].split(',')) {
    // a :where(…) that stands alone is an ancestor (`:where(.no-shell) .seg` styles a .seg outside the shell, not
    // every .seg); one attached to a compound only lowers its weight
    const bare = one.trim().replace(/(^|\s):where\((?:[^()]|\([^()]*\))*\)(?=\s)/g, '$1W').replace(/:where\((?:[^()]|\([^()]*\))*\)/g, '').replace(/::?[a-z-]+(\([^()]*\))?/g, '').trim();
    if (!bare || /^@/.test(bare) || /[\s>+~#]/.test(bare) || (bare.match(/\./g) || []).length !== 1) continue;
    for (const c of bare.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) out.add(c[1]);
  }
  return out;
};
const regionsOfCss = (text) => {
  const out = [], stack = [];
  let buf = [];
  const flush = () => { if (buf.length) out.push([stack[stack.length - 1] ?? null, buf.join('\n')]); buf = []; };
  for (const l of text.split('\n')) {
    const st = l.match(/\/\* ([a-z0-9-]+) start \*\//), en = l.match(/\/\* ([a-z0-9-]+) end \*\//);
    if (st) { flush(); stack.push(st[1]); continue; }
    if (en && stack[stack.length - 1] === en[1]) { flush(); stack.pop(); continue; }
    buf.push(l);
  }
  flush();
  return out;
};
export const foreignClasses = () => {
  const out = new Set();
  const add = (css) => { for (const c of baseRuleClasses(css)) out.add(c); };
  if (fs.existsSync(INDEX)) for (const [r, css] of regionsOfCss([...read(INDEX).matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n'))) if (r !== null && !OURS.has(r)) add(css);
  const walk = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.css') ? [path.join(d, e.name)] : [])) : []);
  const layoutCss = path.join(DASH, 'src', 'shared', 'layout', 'layout.css');
  for (const f of walk(path.join(DASH, 'src', 'views'))) {
    if (SHELL_FILES.includes(f)) { for (const [r, css] of regionsOfCss(read(f))) if (r !== null && !OURS.has(r)) add(css); continue; }
    // the browser and canvas views are their own routes with their own stylesheets, out of the sweeps (the design)
    if (/[\\/]views[\\/](?:browser|canvas)[\\/]/.test(f)) continue;
    if (f !== layoutCss) add(read(f));
  }
  return out;
};
// the class-like words of a component: every word of every string literal (and template literal's text) whose
// words are all lowercase names, type unions included
// (a JSX attribute's value other than className's, role="group", and a typeof's type are not); NOT_CLASS: the few literals a
// component compares or types that aren't classes, each with why
export const NOT_CLASS = { 'fleet-switch': { row: 'its scope (a hub row): FleetSwitch writes no class from it' }, 'compound-box': { text: 'a secret\'s kind, written to data-cb-secret: CompoundBox writes no class from it' } };
export const literalWords = (src) => {
  const s = noComments(src).replace(/\b(?!className=)[a-zA-Z-]+=(["'])[^"'\n]*\1/g, ' ').replace(/\btypeof\s+[\w.]+\s*[!=]==?\s*(['"])\w+\1/g, ' ');
  const lits = [...s.matchAll(/'((?:\\.|[^'\\\n])*)'|"((?:\\.|[^"\\\n])*)"|`((?:\\.|[^`\\])*)`/g)].map((m) => (m[1] ?? m[2] ?? m[3].replace(/\$\{[^}]*\}/g, ' ')));
  return [...new Set(lits.filter((l) => /^\s*[a-z][a-z0-9-]*(?:\s+[a-z][a-z0-9-]*)*\s*$/.test(l)).flatMap((l) => l.trim().split(/\s+/)))];
};

// kit-1042: every class a selector of a component's own CSS (src/shared/ui/*.css) names: its base rule moved
// with it (U7), so it is the component's, not another region's
export const uiCssClasses = () => selectorClasses(fs.existsSync(UI) ? fs.readdirSync(UI).filter((f) => f.endsWith('.css')).map((f) => read(path.join(UI, f))).join('\n') : '');

test('U4 every class-like word a component holds is styled by kit-988\'s shell CSS (layout.css and shell.css\'s shared regions), by a component\'s own CSS, or by no CSS at all, and by no base rule of another region', () => {
  const known = sharedClasses(), any = anyCssClasses(), foreign = foreignClasses(), own = uiCssClasses();
  for (const n of componentsIn(UI)) {
    const words = literalWords(read(path.join(UI, `${n}.tsx`))).filter((w) => !Object.hasOwn(NOT_CLASS[n] ?? {}, w));
    const bad = words.filter((w) => !known.has(w) && !own.has(w) && any.has(w));
    assert.deepEqual(bad, [], `${n}.tsx holds ${bad.map((w) => `.${w}`).join(', ')}, which a CSS other than kit-988's or a component's own styles`);
    const theirs = words.filter((w) => foreign.has(w) && !own.has(w));
    assert.deepEqual(theirs, [], `${n}.tsx holds ${theirs.map((w) => `.${w}`).join(', ')}, which a base rule of another region styles (its view's sweep moves it)`);
  }
});

// ---- in the tree, in Chrome ----

const KIT = path.join(ROOT, 'docs', 'devteam');
const inTree = fs.existsSync(path.join(KIT, 'scripts', 'cli.mjs')) && fs.existsSync(path.join(KIT, 'apps', 'dashboard', 'csp-hashes.json'));
const skipChrome = !inTree ? 'not in the tree: its CLI serves the built dashboard (node test/split/apps-try.mjs test/apps-ui.test.mjs)' : !canDrive ? 'no Chrome here' : false;
const freePort = () => new Promise((resolve, reject) => { const s = net.createServer(); s.on('error', reject); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const until = async (f, what, ms = 30000) => {
  const end = Date.now() + ms;
  for (;;) {
    let v = null, err = null;
    try { v = await f(); } catch (e) { err = e; }
    if (v) return v;
    if (Date.now() > end) assert.fail(`timed out: ${what}${err ? ` (${err.message})` : ''}`);
    await new Promise((r) => setTimeout(r, 100));
  }
};

// In the page: two node lists compared node by node, after normalize() joins adjacent text nodes. An element by
// its name and attributes (class as a set, style by declaration, and value, checked and selected by property on
// a form control); a text node exactly, whitespace too; only whitespace-only text at a list's own edge is
// dropped. `list` returns null or the first difference with its path. (U5 and U8 share it.)
const DOM_DIFF = `
  const FORM = new Set(['value', 'checked', 'selected']);
  const kids = (n) => { n.normalize(); return [...n.childNodes].filter((k) => k.nodeType === 1 || k.nodeType === 3); };
  const edge = (ks) => ks.filter((k, i) => !(k.nodeType === 3 && k.data.trim() === '' && (i === 0 || i === ks.length - 1)));
  const name = (e) => e.localName + (e.classList && e.classList.length ? '.' + [...e.classList].join('.') : '');
  const attrs = (e) => {
    const out = {};
    for (const a of e.attributes) {
      if (FORM.has(a.name) && /^(input|textarea|select|option)$/.test(e.localName)) continue;
      out[a.name] = a.name === 'class' ? [...e.classList].sort().join(' ') : a.name === 'style' ? [...e.style].map((p) => p + ':' + e.style.getPropertyValue(p).trim()).sort().join(';') : a.value;
    }
    for (const p of FORM) if (/^(input|textarea|select|option)$/.test(e.localName) && p in e) out['.' + p] = String(e[p]);
    return out;
  };
  const diff = (a, b, at) => {
    if (a.nodeType !== b.nodeType) return at + ': a ' + (a.nodeType === 1 ? 'element' : 'text ' + JSON.stringify(a.data)) + ' where ' + (b.nodeType === 1 ? 'an element' : 'text ' + JSON.stringify(b.data)) + ' is';
    if (a.nodeType === 3) return a.data === b.data ? null : at + ': text ' + JSON.stringify(a.data) + ', not ' + JSON.stringify(b.data);
    if (a.localName !== b.localName) return at + ': <' + a.localName + '>, not <' + b.localName + '>';
    const x = attrs(a), y = attrs(b);
    for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) if (x[k] !== y[k]) return at + ' ' + name(b) + ': ' + k + ' ' + JSON.stringify(x[k] ?? null) + ', not ' + JSON.stringify(y[k] ?? null);
    return list(kids(a), kids(b), at + (at ? ' > ' : '') + name(b));
  };
  const list = (as, bs, at) => {
    for (let i = 0; i < Math.max(as.length, bs.length); i++) {
      if (!as[i]) return at + ': missing ' + (bs[i].nodeType === 1 ? '<' + name(bs[i]) + '>' : 'text ' + JSON.stringify(bs[i].data));
      if (!bs[i]) return at + ': an extra ' + (as[i].nodeType === 1 ? '<' + name(as[i]) + '>' : 'text ' + JSON.stringify(as[i].data));
      const d = diff(as[i], bs[i], at);
      if (d) return d;
    }
    return null;
  };
  const parsed = (html) => { const t = document.createElement('template'); t.innerHTML = html; return t.content; };
`;
// U5, in the page: each node of a specimen's stage against its expected markup parsed by a <template> (DOM_DIFF).
// And every class on the stage's elements is kit-988's, an icon, a class-like word of a component's own source
// (which U4 vets where index.html is: the tree has no index.html, so no CSS of the views), or one the specimen
// passed in (args.ok). Returns, per entry, null or the first difference with its path.
const COMPARE = `((expect, ok) => {${DOM_DIFF}
  const out = {}, classes = {};
  for (const [c, specimens] of Object.entries(expect)) for (const [title, html] of Object.entries(specimens)) {
    const stage = document.querySelector('[data-ds-component="' + c + '"] [data-ds-specimen="' + CSS.escape(title) + '"] .ds-stage');
    if (!stage) { out[c + ' · ' + title] = 'no specimen on the page'; continue; }
    out[c + ' · ' + title] = list(edge(kids(stage)), edge(kids(parsed(html))), '');
    const bad = [...new Set([...stage.querySelectorAll('[class]')].flatMap((e) => [...e.classList]))].filter((w) => !/^icon-/.test(w) && !ok.shared.includes(w) && !ok.words.includes(w) && !(ok.passed[c] || []).includes(w));
    if (bad.length) classes[c + ' · ' + title] = bad;
  }
  out.__classes = classes;
  out.__unexpected = [...document.querySelectorAll('[data-ds-component]')].flatMap((e) => [...e.querySelectorAll('[data-ds-specimen]')].map((f) => e.dataset.dsComponent + ' · ' + f.dataset.dsSpecimen)).filter((k) => { const [c, ...t] = k.split(' · '); return !(expect[c] && Object.hasOwn(expect[c], t.join(' · '))); });
  return out;
})`;
// U8, in the page: per key, [string form's html, React's html], both parsed by a <template> and compared
// (DOM_DIFF); null or the first difference.
const PAIRS = `((pairs) => {${DOM_DIFF}
  const out = {};
  for (const [k, [a, b]] of Object.entries(pairs)) out[k] = list(edge(kids(parsed(a))), edge(kids(parsed(b))), '');
  return out;
})`;
// U9, in the page: a key for every rule of the page's stylesheets, in order; and each named source parsed by the
// page (new CSSStyleSheet().replaceSync), so both sides are the browser's own serialisation. A style rule's key is
// its selectorText and its declarations as a set (the build's minifier reorders them): each property its style
// names (its longhands, and the shorthands its cssText writes, which hold a value with var()) with
// getPropertyValue and getPropertyPriority, sorted; so two keys are equal when the rules declare the same
// properties with the same values, in any order. A grouping rule (@media) keys its head and its rules' keys;
// any other rule its cssText. A pin [selector, property, value, token] (MINIFIED's, one side's value) puts token
// in place of the property and its longhands (the ones it sets, so not background-blend-mode), priority kept, when
// the rule has that selector and the property that value, as the running Chrome prints it (RULES' says).
const RULE_KEY = `const ruleKey = (r, pins = []) => {
    if (r.style && r.selectorText !== undefined) {
      const names = new Set([...r.style]);
      let depth = 0, at = 0;
      const text = r.style.cssText;
      for (let i = 0; i <= text.length; i++) {
        const c = text[i];
        if (c === '(') depth++;
        else if (c === ')') depth--;
        else if ((c === ';' && depth === 0) || i === text.length) { const d = text.slice(at, i); const n = d.slice(0, d.indexOf(':')).trim(); if (n) names.add(n); at = i + 1; }
      }
      const pinned = [];
      for (const [sel, prop, [value, longhands], token] of pins) {
        if (sel !== r.selectorText || r.style.getPropertyValue(prop) !== value) continue;
        for (const n of [prop, ...longhands]) names.delete(n);
        pinned.push(prop + ': ' + token + (r.style.getPropertyPriority(prop) ? ' !' + r.style.getPropertyPriority(prop) : ''));
      }
      const decls = [...[...names].map((n) => n + ': ' + r.style.getPropertyValue(n) + (r.style.getPropertyPriority(n) ? ' !' + r.style.getPropertyPriority(n) : '')), ...pinned].sort();
      return r.selectorText + ' { ' + decls.join('; ') + ' }';
    }
    if (r.cssRules) return r.cssText.slice(0, r.cssText.indexOf('{')).trim() + ' { ' + [...r.cssRules].map((x) => ruleKey(x, pins)).join(' ') + ' }';
    return r.cssText;
  };`;
// says: a declaration's value as the running Chrome prints it, and the longhands it sets, parsed the way the sources are: versions differ
// (kit-1882: `background: transparent` is `transparent` in Chrome 158 and `none` in 159).
// page and sources: the keys with MINIFIED's pins (the page's with each built value, the sources' with each source
// value); pagePlain and sourcesPlain: the keys without them.
const RULES = `((files, minified) => {
  ${RULE_KEY}
  const says = (prop, value) => { const s = new CSSStyleSheet(); s.replaceSync('x { ' + prop + ': ' + value + ' }'); const d = s.cssRules[0].style, v = d.getPropertyValue(prop); if (!v) throw new Error('MINIFIED: this Chrome prints nothing for ' + prop + ': ' + value); return [v, [...d]]; };
  const builtPins = minified.map(([sel, prop, , built], i) => [sel, prop, says(prop, built), '<minified ' + i + '>']);
  const sourcePins = minified.map(([sel, prop, source], i) => [sel, prop, says(prop, source), '<minified ' + i + '>']);
  const texts = (rules, pins) => [...rules].map((r) => ruleKey(r, pins));
  const page = [], pagePlain = [];
  for (const s of document.styleSheets) { try { page.push(...texts(s.cssRules, builtPins)); pagePlain.push(...texts(s.cssRules)); } catch {} }
  const sources = {}, sourcesPlain = {};
  for (const [k, css] of Object.entries(files)) { const sheet = new CSSStyleSheet(); sheet.replaceSync(css); sources[k] = texts(sheet.cssRules, sourcePins); sourcesPlain[k] = texts(sheet.cssRules); }
  return { page, sources, pagePlain, sourcesPlain };
})`;
// The build's minifier rewrites `background: none` or `transparent` to `0 0` in these four moved rules, the same
// bytes it wrote before the move: [selector, property, source value, built value], as the CSS writes them. U9
// allows a value difference only where it is one of these, exactly, each as the running Chrome prints it (RULES' says).
export const MINIFIED = [
  ['.att-pill button[data-pill-remove]', 'background', 'none', '0 0'],
  ['.cb-row > .cbox > textarea', 'background', 'transparent', '0 0'],
  ['.cbox > .cbar [data-cb-clip]', 'background', 'none', '0 0'],
  ['.dropbox textarea, .tl-compose .dropbox textarea', 'background', 'transparent', '0 0'],
];
// the classes a specimens file passes in (its className literals): a view's own, on the elements it gives
const passedClasses = (n) => {
  const f = path.join(UI, `${n}.specimens.tsx`);
  const s = fs.existsSync(f) ? read(f) : '';
  return [...new Set([...s.matchAll(/className=(?:\{)?(["'`])([^"'`]*)\1/g)].flatMap((m) => m[2].split(/\s+/)).filter(Boolean))];
};

// The file's time, under test.yml's 300 s watchdog for a file: U5's bound (the harness's start included), U8's,
// U9's, U12's, and the shared teardown's. main's CI time for the file, nothing built, is under a second (test/timings.json).
const WATCHDOG = 300000, U5_TIMEOUT = 150000, U8_TIMEOUT = 60000, U9_TIMEOUT = 30000, U12_TIMEOUT = 15000, TEARDOWN_MAX = 15000;
const budget = () => assert.ok(U5_TIMEOUT + U8_TIMEOUT + U9_TIMEOUT + U12_TIMEOUT + TEARDOWN_MAX < WATCHDOG, 'U5, U8, U9, U12 and their teardown fit the file watchdog');

// One harness for U5, U8, U9 and U12, started once by the first of them to run: the tree's kit in a project of its
// own, its dashboard server, and Chrome with one page. Torn down once, after the file's tests, newest first,
// within TEARDOWN_MAX; every step runs, the first error is thrown.
const TEARDOWN = [];
const later = (f) => { TEARDOWN.push(f); };
after(async () => {
  let first = null;
  for (const f of TEARDOWN.splice(0).reverse()) { try { await f(); } catch (e) { first ??= e; } }
  if (first) throw first;
}, { timeout: TEARDOWN_MAX });
let HARNESS = null;
const harness = (t, who) => (HARNESS ??= startHarness((what) => { if (t.signal.aborted) throw new Error(`${who} is out of time: not starting ${what}`); }));
async function startHarness(live) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'apps-ui-u5-'));
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEVTEAM_') && !['TMUX', 'TMUX_PANE'].includes(k)));
  const env = { ...clean, HOME: base, DEVTEAM_OWN_KIT: '1', DEVTEAM_HUB_PORT: String(PORTS + 6), DEVTEAM_PORT_BASE: String(PORTS + 7), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  // the tree's kit, in a project of its own, serving the tree's own built dashboard
  const root = bareProject(base, 'ui');
  assert.ok(fs.existsSync(path.join(root, 'docs', 'devteam', 'apps', 'dashboard', 'csp-hashes.json')), 'the project serves the tree\'s built dashboard');
  const port = await freePort();
  live('the dashboard server');
  // through the kit's launcher (DEVTEAM_OWN_KIT: the cli.mjs beside it), in a process group of its own, as
  // startDashboard starts every test's dashboard: its watcher ends that group when this process dies by any
  // means, a run killed at its timeout (TERM, then KILL) too, so no dashboard outlives the run
  const dash = startDashboard(root, env, ['--port', String(port)]);
  // the group, by the PID it started, ended and waited for
  later(() => dash.stop());
  await until(() => /dashboard on http/.test(dash.out()) || dash.p.exitCode !== null, 'the dashboard server', 60000);
  assert.match(dash.out(), /dashboard on http/, `the dashboard server started: ${dash.out().slice(-600)}`);
  live('Chrome');
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  return { port, p };
}

test('U5 in the tree: on /#design-system every specimen renders exactly its EXPECT markup, every class on it kit-988\'s, an icon, a word of a component\'s source or its specimen\'s, and every specimen has an entry', { skip: skipChrome, timeout: U5_TIMEOUT }, async (t) => {
  budget();
  const { port, p } = await harness(t, 'U5');
  await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/#design-system` });
  await until(() => p.ev("document.querySelectorAll('[data-view=\"design-system\"] [data-ds-component]').length > 0"), 'the design-system view drawn with its components');
  // a framed row (kit-1043, d-20261203-095116036): the specimen draws its component inside one element, `frame`
  const expect = Object.fromEntries(Object.entries(EXPECT).map(([c, s]) => [c, Object.fromEntries(Object.entries(s).map(([title, e]) => [title, e.frame ? `${e.frame}${e.html}</${e.frame.match(/^<([a-z]+)/)[1]}>` : e.html]))]));
  const ok = { shared: [...sharedClasses()], words: [...new Set(componentsIn(UI).flatMap((n) => literalWords(read(path.join(UI, `${n}.tsx`)))))], passed: Object.fromEntries(NAMES.map((n) => [n, passedClasses(n)])) };
  const got = await p.ev(`${COMPARE}(${JSON.stringify(expect)}, ${JSON.stringify(ok)})`);
  assert.deepEqual(got.__unexpected, [], 'every specimen on the page has an EXPECT entry');
  assert.deepEqual(got.__classes, {}, 'every class on a specimen is kit-988\'s, an icon, a word of a component\'s source, or its specimen\'s');
  delete got.__unexpected;
  delete got.__classes;
  const differ = Object.entries(got).filter(([, d]) => d !== null).map(([k, d]) => `${k}: ${d}`);
  assert.deepEqual(differ, [], 'every specimen renders exactly its expected markup');
});

// A specimen's props as its string form takes them (the spec's string-forms table): handlers dropped; `children`
// to static markup, as `html`; each STRING_FORMS markup prop (or its items, or their field) to static markup,
// under its string-form name; every other prop as it is (text: an element there fails U8).
export const formProps = (n, props, toMarkup) => {
  const out = {};
  for (const [k, v] of Object.entries(props ?? {})) {
    if (typeof v === 'function') continue;
    if (k === 'children') { if (v !== undefined) out.html = toMarkup(v); continue; }
    out[k] = v;
  }
  const at = (v, steps) => {
    if (!steps.length) return toMarkup(v);
    if (v === null || v === undefined) return v;
    const [s, ...rest] = steps;
    if (s === '[]') return Array.isArray(v) ? v.map((x) => at(x, rest)) : v;
    const copy = Array.isArray(v) ? [...v] : { ...v };
    copy[s] = at(v[s], rest);
    return copy;
  };
  for (const m of STRING_FORMS[n]?.markup ?? []) {
    const [, prop, path_, as] = m.match(/^([A-Za-z_$][\w$]*)((?:\[\]|\.\w+)*)(?::([A-Za-z_$][\w$]*))?$/) ?? [];
    if (!prop) throw new Error(`STRING_FORMS ${n}: a markup entry ${JSON.stringify(m)} is no prop path`);
    if (!Object.hasOwn(out, prop)) continue;
    const v = at(out[prop], [...path_.matchAll(/\[\]|\.(\w+)/g)].map((x) => (x[0] === '[]' ? '[]' : x[1])));
    if (as && as !== prop) delete out[prop];
    out[as ?? prop] = v;
  }
  return out;
};

test('U8 in the tree: every specimen of every component with a string form renders, through <camel>Html, the DOM its React form does, and an exact one its EXPECT bytes', { skip: skipChrome, timeout: U8_TIMEOUT }, async (t) => {
  budget();
  const ui = await uiForms(DASH);
  later(() => ui.close());
  const { renderToStaticMarkup } = createRequire(path.join(DASH, 'package.json'))('react-dom/server');
  const toMarkup = (v) => renderToStaticMarkup(v);
  const wrong = [], pairs = {}, compared = {};
  for (const n of Object.keys(ui.components).sort()) {
    const form = ui.forms[`${camel(n)}Html`];
    if (!form) continue;
    if (!STRING_FORMS[n]) { wrong.push(`${n} has ${camel(n)}Html but no STRING_FORMS entry`); continue; }
    compared[n] = 0;
    for (const s of ui.specimens[n] ?? []) {
      const k = `${n} · ${s.title}`;
      try {
        const drawn = s.render(() => () => {});
        // a framed specimen (its row's `frame`): the component is the frame's one child
        const el = EXPECT[n]?.[s.title]?.frame ? drawn?.props?.children : drawn;
        if (el?.type !== ui.components[n]) { wrong.push(`${k}: render returns no <${pascal(n)}> element`); continue; }
        const html = form(formProps(n, el.props, toMarkup));
        if (typeof html !== 'string') { wrong.push(`${k}: ${camel(n)}Html returns no string`); continue; }
        pairs[k] = [html, renderToStaticMarkup(el)];
        compared[n]++;
        // an exact form's bytes: its EXPECT row's html (a specimen without its row yet: U1 names it)
        const row = EXPECT[n]?.[s.title];
        if (STRING_FORMS[n].exact && row && html !== row.html) wrong.push(`${k}: ${camel(n)}Html writes ${JSON.stringify(html)}, not its template's bytes ${JSON.stringify(row.html)}`);
      } catch (e) { wrong.push(`${k}: ${e.message}`); }
    }
  }
  // every string form is compared on at least one specimen: none compared is a failure, never a silent pass
  for (const [n, c] of Object.entries(compared)) if (!c) wrong.push(`${n}: ${camel(n)}Html is compared on no specimen`);
  if (!Object.keys(compared).length) wrong.push('no component exports a string form');
  if (Object.keys(pairs).length) {
    const { p } = await harness(t, 'U8');
    const got = await p.ev(`${PAIRS}(${JSON.stringify(pairs)})`);
    for (const [k, d] of Object.entries(got)) if (d !== null) wrong.push(`${k}: the string form's DOM differs from React's: ${d}`);
  }
  assert.deepEqual(wrong, [], 'every string form renders its React form\'s DOM for every specimen');
});

// a component whose rules close its region after the view CSS it moved from, so they load after that file's last
// rule, not before its first (kit-1075): compound-box-css follows css-attachments in index.html (1255, 1290-)
const AFTER_VIEW = { 'compound-box': 'compound-box-css closes after css-attachments in index.html, so its rules load after attachments.css\'s last rule (kit-1075, spec S6)' };
test('U9 in the tree: on /, every rule of every component\'s own CSS loads after shell.css, and before the first rule of the view CSS it moved from, or, for compound-box (AFTER_VIEW), after its last rule', { skip: skipChrome, timeout: U9_TIMEOUT }, async (t) => {
  budget();
  // the hub's moved components aside (kit-1043): their rules' order is the hub page's, U12's
  const own = (fs.existsSync(UI) ? fs.readdirSync(UI) : []).filter((f) => f.endsWith('.css')).map((f) => f.slice(0, -4)).filter((n) => !HUB_MOVED.some(([c]) => c === n)).sort();
  const fromOf = Object.fromEntries(MOVED.map(([n, from]) => [n, from]));
  const files = { 'views/shell/shell.css': read(path.join(VIEWS, 'shell', 'shell.css')) };
  for (const n of own) files[`ui/${n}.css`] = read(path.join(UI, `${n}.css`));
  for (const from of new Set(Object.values(fromOf))) if (fs.existsSync(path.join(VIEWS, from))) files[`views/${from}`] = read(path.join(VIEWS, from));
  const { port, p } = await harness(t, 'U9');
  await p.ev('window.__u9before = true');
  await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
  await until(() => p.ev('!window.__u9before && document.readyState === \'complete\' && document.styleSheets.length > 0'), 'the page at / loaded with its stylesheets');
  const { page, sources, pagePlain, sourcesPlain } = await p.ev(`${RULES}(${JSON.stringify(files)}, ${JSON.stringify(MINIFIED)})`)
    .catch((e) => { throw new Error(e.message.match(/Error: (MINIFIED: .*)/)?.[1] ?? e.message); }); // says' own words first: ev puts the whole script before them
  // shell.css's rules in the page, in order (a rule the build dropped or merged is passed over): its last one's index
  let shellEnd = -1;
  for (const r of sources['views/shell/shell.css']) { const i = page.indexOf(r, shellEnd + 1); if (i >= 0) shellEnd = i; }
  assert.ok(shellEnd >= 0, 'shell.css\'s rules are on /');
  const ownRules = new Set(own.flatMap((n) => sources[`ui/${n}.css`]));
  // a view file's first rule on the page after shell.css (its rules that are a component's own aside)
  const viewStart = (from) => {
    for (const r of (sources[`views/${from}`] ?? []).filter((x) => !ownRules.has(x))) { const i = page.indexOf(r, shellEnd + 1); if (i >= 0) return i; }
    return -1;
  };
  // a view file's last rule on the page after shell.css (its rules that are a component's own aside)
  const viewEnd = (from) => {
    let last = -1;
    for (const r of (sources[`views/${from}`] ?? []).filter((x) => !ownRules.has(x))) { const i = page.indexOf(r, shellEnd + 1); if (i > last) last = i; }
    return last;
  };
  const wrong = [];
  for (const n of own) {
    const from = fromOf[n], after = from && AFTER_VIEW[n];
    const end = from ? (after ? viewEnd(from) : viewStart(from)) : Infinity;
    if (from && end < 0) { wrong.push(`views/${from}'s rules are not on / after shell.css`); continue; }
    for (const r of sources[`ui/${n}.css`]) {
      const i = page.indexOf(r, shellEnd + 1);
      // not on / as it is: a rule of / with its selector names what the build made of it (merged, split, changed)
      const like = page.filter((x) => x.startsWith(`${r.slice(0, r.indexOf(' { '))} { `));
      if (i < 0) wrong.push(`${n}.css's ${JSON.stringify(r.slice(0, 60))} ${page.includes(r) ? 'loads before shell.css\'s last rule' : `is not on /${like.length ? `; / has its selector as ${like.map((x) => JSON.stringify(x)).join(', ')}` : ''}`}`);
      else if (after ? i < end : i > end) wrong.push(`${n}.css's ${JSON.stringify(r.slice(0, 60))} loads ${after ? 'before the last' : 'after the first'} rule of views/${from}, which it moved from${after ? ` (${AFTER_VIEW[n]})` : ''}`);
    }
  }
  // each MINIFIED entry is still needed: its rule, in a component's own CSS, is not on / as it is without the entry
  for (const [sel, prop, source, built] of MINIFIED) {
    const plain = own.flatMap((n) => sourcesPlain[`ui/${n}.css`]).filter((x) => x.startsWith(`${sel} { `));
    if (!plain.length) wrong.push(`MINIFIED's ${sel} names no rule of a component's own CSS`);
    for (const r of plain) if (pagePlain.includes(r)) wrong.push(`MINIFIED's ${sel} (${prop}: ${source} -> ${built}) is not needed: the rule is on / as it is`);
  }
  // the rules first, each without what / has in its place: the parity report keeps only an error's first 200 characters
  assert.deepEqual(wrong, [], `${wrong.length} wrong: ${wrong.map((w) => w.split('; / has its selector as ')[0]).join('; ')}\nevery component rule loads on / after shell.css and before the view CSS it left (after it, for AFTER_VIEW's)`);
});

// kit-1043: the hub's built page, docs/devteam/apps/hub/index.html in the tree: its stylesheets, in document order,
// each a file of the hub's export (its href's path, the base path aside)
const HUB_OUT = path.join(KIT, 'apps', 'hub');
const hubSheets = () => {
  const html = read(path.join(HUB_OUT, 'index.html'));
  const out = [];
  for (const m of html.matchAll(/<link\b[^>]*>/g)) {
    if (!/\brel="stylesheet"/.test(m[0])) continue;
    const href = m[0].match(/\bhref="([^"]+)"/)?.[1];
    if (!href) continue;
    const parts = new URL(href, 'http://h/').pathname.split('/').filter(Boolean);
    let file = null;
    for (let i = 0; i < parts.length && !file; i++) { const f = path.join(HUB_OUT, ...parts.slice(i)); if (fs.existsSync(f)) file = f; }
    assert.ok(file, `the hub's stylesheet ${href} is a file of its export`);
    out.push(read(file));
  }
  return out;
};

test('U12 in the tree: on the hub\'s built page, every copy of every rule HUB_MOVED names loads after layout.css\'s last rule and before hub-shell.css\'s first', { skip: skipChrome, timeout: U12_TIMEOUT }, async (t) => {
  budget();
  const sheets = hubSheets();
  assert.ok(sheets.length > 0, 'the hub\'s built index.html links its stylesheets');
  const files = {};
  sheets.forEach((css, i) => { files[`built:${String(i).padStart(3, '0')}`] = css; });
  files['layout.css'] = read(path.join(DASH, 'src', 'shared', 'layout', 'layout.css'));
  files['hub-shell.css'] = read(path.join(HUB_SRC, 'views', 'hub-shell', 'hub-shell.css'));
  HUB_MOVED.forEach(([, , rule], i) => { files[`moved:${i}`] = rule; });
  const { p } = await harness(t, 'U12');
  const { sources } = await p.ev(`${RULES}(${JSON.stringify(files)}, [])`);
  // the page: the built sheets' rules, in order
  const page = Object.keys(sources).filter((k) => k.startsWith('built:')).sort().flatMap((k) => sources[k]);
  let layoutEnd = -1;
  for (const r of sources['layout.css']) { const i = page.indexOf(r, layoutEnd + 1); if (i >= 0) layoutEnd = i; }
  assert.ok(layoutEnd >= 0, 'layout.css\'s rules are on the hub\'s page');
  let hubStart = -1;
  for (const r of sources['hub-shell.css']) { const i = page.indexOf(r, layoutEnd + 1); if (i >= 0 && (hubStart < 0 || i < hubStart)) hubStart = i; }
  assert.ok(hubStart >= 0, 'hub-shell.css\'s rules are on the hub\'s page after layout.css');
  const wrong = [];
  HUB_MOVED.forEach(([n, from], j) => {
    for (const r of sources[`moved:${j}`]) {
      const at = page.flatMap((x, i) => (x === r ? [i] : []));
      const sel = r.slice(0, r.indexOf(' { '));
      const like = page.filter((x) => x.startsWith(`${sel} { `));
      if (!at.length) wrong.push(`${n}.css's ${JSON.stringify(r.slice(0, 60))} is not on the hub's page${like.length ? `; the page has its selector as ${like.map((x) => JSON.stringify(x)).join(', ')}` : ''}`);
      for (const i of at) if (i <= layoutEnd || i >= hubStart) wrong.push(`${n}.css's ${JSON.stringify(r.slice(0, 60))} has a copy at rule ${i}, not after layout.css's last (${layoutEnd}) and before ${from}'s first (${hubStart})`);
    }
  });
  assert.deepEqual(wrong, [], 'every copy of every hub moved rule loads between layout.css and hub-shell.css');
});
