/* imports start */
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { ARTIFACTS_REL } from './state.mjs';
import { ARTIFACT_FILE_MAX } from './artifacts.mjs';
import { ENTRY } from './state.mjs';
import { LINK_ID } from './links.mjs';
import { REPO_PATH } from './state.mjs';
import { REVIEW_MAX } from './lens.mjs';
import { REVIEW_ROWS_MAX } from './lens.mjs';
import { allArtifacts } from './artifact-notes.mjs';
import { ancestorOf } from './base.mjs';
import { appendLog } from './log-sync.mjs';
import { artifactProblems } from './artifacts.mjs';
import { asList } from './state.mjs';
import { canonical } from './settings.mjs';
import { choreBranch } from './goals.mjs';
import { choreDropHolding } from './goals.mjs';
import { choreDropWords } from './goals.mjs';
import { choreRecord } from './goals.mjs';
import { choreSlug } from './goals.mjs';
import { choreTipMerged } from './goals.mjs';
import { choreWorktree } from './goals.mjs';
import { commitReachable } from './lens.mjs';
import { commonDir } from './state.mjs';
import { currentTicketId } from './log.mjs';
import { cwdGit } from './base.mjs';
import { die } from './base.mjs';
import { diskEntries } from './artifacts.mjs';
import { draftArtifacts } from './artifacts.mjs';
import { draftDirOk } from './artifacts.mjs';
import { fetchLinkMain } from './log-sync.mjs';
import { firstLine } from './reviews.mjs';
import { flagStr } from './state.mjs';
import { flags } from './state.mjs';
import { git } from './base.mjs';
import { gitBlob } from './lens.mjs';
import { gitOrDie } from './base.mjs';
import { gitRun } from './reviews.mjs';
import { here } from './state.mjs';
import { json } from './base.mjs';
import { jsonFlag } from './decide.mjs';
import { landedArtifacts } from './artifacts.mjs';
import { loadSettings } from './settings.mjs';
import { logGet } from './log-sync.mjs';
import { logWriter } from './log.mjs';
import { mainRef } from './log.mjs';
import { mainRoot } from './state.mjs';
import { mainSha } from './log.mjs';
import { nowIso } from './base.mjs';
import { openPr } from './chore-idle.mjs';
import { out } from './base.mjs';
import { ownDashboardPort } from './sessions.mjs';
import { ownerWriter } from './log.mjs';
import { parseArtifactManifest } from './artifacts.mjs';
import { pidLive } from './hub/health-pool.mjs';
import { positional } from './state.mjs';
import { projectDir } from './state.mjs';
import { projectInRepo } from './state.mjs';
import { questionView } from './log-sync.mjs';
import { quoteData } from './links.mjs';
import { readText } from './base.mjs';
import { redactUrl } from './links.mjs';
import { repo } from './repos.mjs';
import { repoRoot } from './state.mjs';
import { report } from './log-sync.mjs';
import { resolveCommit } from './log-sync.mjs';
import { reviewDraftFile } from './lens.mjs';
import { reviewResultFile } from './lens.mjs';
import { reviewResultRel } from './lens.mjs';
import { runDir } from './state.mjs';
import { schemaErrors } from './log.mjs';
import { setGitReadCache } from './base.mjs';
import { sha256 } from './lens.mjs';
import { slug } from './base.mjs';
import { spawn } from 'node:child_process';
import { spawnSync } from 'node:child_process';
import { supervisorOnly } from './log.mjs';
import { warn } from './base.mjs';
import { within } from './recover.mjs';
/* imports end */
// canvas new|edit|show|check (kit-655; design-canvas "Where a canvas lives, who commits it"). A
// canvas is an artifact folder holding canvas.json (canvas-doc@1), edited on its own chore branch,
// chore-canvas-<slug>, in .worktrees/chore-canvas-<slug>, so the chore machinery (merge --chore
// canvas-<slug>, the tick's tidy) works on it unchanged; landing is kit-1240's (canvas land).
// index.html is the document's static page (canvas.mjs staticPage), written by new, and refused
// past the artifact check's 8 MB a file (kit-654 final-2 F2-1: a nesting chain can make one). A
// landed canvas is marked in run/canvas/<slug>.landed ({ at, head }) by land (kit-1240) until edit
// --reopen; edit and show read it, and so do the session tickets.
// Merged: the branch's tip in main, or merged at its head (choreTipMerged: git cherry, or merge
// --chore's act), so a merge commit and a squash merge both count. The canvas module is loaded here,
// not at the top, so no other command pays for it. artifact check calls this with { check: dir, slug }
// for each folder holding canvas.json, and gets { errors, warnings } back.
export async function cmdCanvas(ask = null) {
  // by the scripts folder's path, which the cutover tree's split rewrites (a relative specifier would
  // resolve against the module cmdCanvas lands in there: plan-1 P1-1), as a file URL, so a checkout
  // path holding # or % is not read as a fragment or an escape (final-1 F2)
  const { pathToFileURL } = await import('node:url');
  const C = await import(pathToFileURL(path.join(path.dirname(ENTRY), 'canvas.mjs')).href);
  const branchOf = (s) => `chore-canvas-${s}`;
  const wtOf = (s) => path.join(mainRoot, '.worktrees', branchOf(s));
  const folderIn = (root, s) => path.join(root, ARTIFACTS_REL, s);
  const landedFile = (s) => path.join(runDir, 'canvas', `${s}.landed`);
  const landedMark = (s) => { try { const m = JSON.parse(fs.readFileSync(landedFile(s), 'utf8')); return isObj(m) ? m : null; } catch { return null; } };
  // a folder's problems as a canvas: the document against canvas-doc@1 (its images and the folder's
  // other bytes counted), then the page it makes against the 8 MB a file; html is that page
  const problems = (dir, s) => {
    const errors = [];
    const warnings = [];
    let text;
    try { text = fs.readFileSync(path.join(dir, 'canvas.json'), 'utf8'); } catch { return { errors: [`${s}: no canvas.json, so not a canvas`], warnings, doc: null, html: null }; }
    let doc;
    try { doc = JSON.parse(text); } catch (e) { return { errors: [`${s}/canvas.json: not JSON (${e.message})`], warnings, doc: null, html: null }; }
    const entries = diskEntries(dir);
    const images = entries.filter((e) => e.mode === '100644' && /^images\/[^/]+$/.test(e.path)).map((e) => e.path.slice('images/'.length));
    // every byte of the folder but canvas.json's, as canvas-doc@1 counts it (index.html included)
    const folderBytes = entries.filter((e) => e.path !== 'canvas.json').reduce((n, e) => n + e.size, 0);
    for (const e of C.validate(doc, { images, folderBytes })) errors.push(`${s}/canvas.json: ${e.rule} (${e.code}) at ${e.where}: ${e.message}`);
    if (errors.length) return { errors, warnings, doc, html: null };
    const page = C.staticPage(doc);
    if (!page.ok) return { errors: page.errors.map((e) => `${s}/canvas.json: ${e.rule} at ${e.where}: ${e.message}`), warnings, doc, html: null };
    const bytes = Buffer.byteLength(page.html);
    if (bytes > ARTIFACT_FILE_MAX) errors.push(`${s}: the page canvas.json makes is ${bytes} bytes, over the artifact limit of 8 MB a file (${ARTIFACT_FILE_MAX} bytes); make the canvas smaller (fewer or shorter nested instances, texts or paths) before it lands`);
    else {
      let have = null;
      try { have = fs.readFileSync(path.join(dir, 'index.html'), 'utf8'); } catch {}
      if (have !== page.html) warnings.push(`${s}/index.html is not the page canvas.json makes`);
    }
    return { errors, warnings, doc, html: bytes > ARTIFACT_FILE_MAX ? null : page.html };
  };
  if (ask?.check) return problems(ask.check, ask.slug);
  const [sub, s] = positional;
  const usage = 'usage: canvas new <slug> --title t --summary s [--for json] | canvas edit <slug> [--reopen] [--owner] | canvas land <slug> [--title t] | canvas show <slug> [--json] [--node <id>] | canvas check [<slug>…]';
  // save is the dashboard's own: what a canvas's session asks its child for (canvasSession)
  if (!['new', 'edit', 'land', 'show', 'check', 'save'].includes(sub)) die(usage);
  if (sub === 'check') {
    const here = path.join(repoRoot, ARTIFACTS_REL);
    let slugs = positional.slice(1);
    // a slug's own worktree first, where it is edited; this checkout's folder otherwise
    const dirOf = (x) => (fs.existsSync(path.join(folderIn(wtOf(x), x), 'canvas.json')) ? folderIn(wtOf(x), x) : path.join(here, x));
    if (!slugs.length) { try { slugs = fs.readdirSync(here).filter((x) => fs.existsSync(path.join(here, x, 'canvas.json'))); } catch { slugs = []; } }
    let bad = 0;
    for (const x of slugs) {
      if (!LINK_ID.test(x)) { process.stderr.write(`devteam: ${x}: a slug is lowercase words joined by -\n`); bad++; continue; }
      const p = problems(dirOf(x), x);
      for (const w of p.warnings) warn(w);
      for (const e of p.errors) { process.stderr.write(`devteam: ${e}\n`); bad++; }
    }
    if (bad) process.exit(1);
    return out(`${slugs.length} canvas${slugs.length === 1 ? '' : 'es'} pass`);
  }
  if (!LINK_ID.test(s ?? '')) die(`${usage}\n(a slug is lowercase words joined by -)`);
  choreSlug(`canvas-${s}`);
  const wt = wtOf(s);
  // the canvas's open session, asked through the dashboard's local route (canvas@1 §8): its answer, or null
  // with no session open. A dashboard that holds the canvas (run/canvas/<slug>.lock) and doesn't answer is
  // { error }: what it holds may not be on disk
  const editorsFile = path.join(runDir, 'canvas', `${s}.editors`);
  const heldFile = path.join(runDir, 'canvas', `${s}.held`);
  const askSession = async (what) => {
    const key = readText(path.join(runDir, 'canvas-token'))?.trim();
    const port = key ? ownDashboardPort() : null;
    const http = await import('node:http');
    const got = port === null ? null : await new Promise((resolve) => {
      const req = http.request({ host: '127.0.0.1', port, agent: false, method: 'POST', path: `/api/canvas/local?slug=${s}`, headers: { 'content-type': 'application/json', 'x-devteam-canvas-token': key }, timeout: what === 'show' ? 5000 : 200000 }, (res) => {
        const parts = [];
        res.on('data', (d) => parts.push(d));
        res.on('error', () => resolve(null));
        res.on('end', () => { let body = null; try { body = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch {} resolve({ status: res.statusCode, body }); });
      });
      req.on('error', () => resolve(null));
      req.on('timeout', () => req.destroy());
      req.end(JSON.stringify({ by: logWriter(), do: what }));
    });
    if (got?.status === 200 && isObj(got.body)) return got.body;
    if (got?.status === 409) return { error: got.body?.why === 'paused' ? `saving is paused, with edits not yet in .worktrees/${branchOf(s)} (canvas show ${s} says why)` : `its edits couldn't be committed (canvas show ${s} says why)` };
    let held = null;
    try { held = JSON.parse(fs.readFileSync(path.join(runDir, 'canvas', `${s}.lock`), 'utf8')); } catch {}
    return isObj(held) && pidLive(held.pid, held.start) ? { error: `a dashboard (process ${held.pid}) has it open and didn't answer` } : null;
  };
  const mainHasCanvas = () => { const ref = mainRef(); return !!ref && git(['cat-file', '-e', `${ref}:${ARTIFACTS_REL}/${s}/canvas.json`], mainRoot) !== null; };
  // history, and origin, as origin has them (final-9 F1, final-9b F1, final-10 F1, final-10b F1, F2): config,
  // refs and the repository's auxiliary files are any session's to write, and plain git follows them. So every
  // git from here ignores replace refs (the env, which git 2.39's cherry needs, and the config's false, which its
  // merge-base needs against a config's true: kit-778), reads no commit-graph, runs no hook, fsmonitor or signing
  // program or filter, and takes attributes from the tree alone. Pinned before show too, whose read of origin
  // (choreBranch's ls-remote and fetch) would otherwise run maintenance here (kit-1297, kit-655 final-15 F1)
  process.env.GIT_NO_REPLACE_OBJECTS = '1';
  const pinned = [
    ['core.useReplaceRefs', 'false'],
    ['core.commitGraph', 'false'],
    ['core.hooksPath', '/dev/null'],
    ['core.fsmonitor', 'false'],
    ['core.attributesFile', '/dev/null'],
    ['commit.gpgSign', 'false'],
    // and no signature verified while a log is read (kit-1240 spec-2 F1): log.showSignature runs gpg.program, from
    // any config the session can write, before a line is read
    ['log.showSignature', 'false'],
    // no submodule fetched along with a read of origin (final-13b F2, a-20261205-140730484): its repository in the
    // common dir is any session's to write, and its own config (a transport program, a url rewrite) would run
    ['fetch.recurseSubmodules', 'false'],
    ['submodule.recurse', 'false'],
    // no maintenance after a fetch (final-14 F1, a-20261206-012541855): every fetch runs maintenance run --auto,
    // then gc --auto, repack and prune, by the repository's own config (gc.auto, gc.autoPackLimit), and from git
    // 2.42 prune runs gc.recentObjectsHook, a session's command, mid-run
    ['maintenance.auto', 'false'],
    ['gc.auto', '0'],
    // and every filter driver a config defines runs nothing (an empty command is no filter)
    ...(git(['config', '-z', '--name-only', '--get-regexp', '^filter\\..*\\.(clean|smudge|process)$'], mainRoot) ?? '').split('\0').filter(Boolean).map((k) => [k, '']),
  ];
  const callerCfg = Number(process.env.GIT_CONFIG_COUNT) || 0;
  const pin = (list) => {
    const cfgAt = Number(process.env.GIT_CONFIG_COUNT) || 0;
    list.forEach(([k, v], i) => Object.assign(process.env, { [`GIT_CONFIG_KEY_${cfgAt + i}`]: k, [`GIT_CONFIG_VALUE_${cfgAt + i}`]: v }));
    process.env.GIT_CONFIG_COUNT = String(cfgAt + list.length);
  };
  pin(pinned);
  if (sub === 'show') {
    const there = fs.existsSync(path.join(folderIn(wt, s), 'canvas.json'));
    // the open session first: it can hold the canvas while the worktree is gone or on another branch
    const open = await askSession('show');
    let text = null;
    if (open?.doc) text = JSON.stringify(open.doc);
    else if (there) text = fs.readFileSync(path.join(folderIn(wt, s), 'canvas.json'), 'utf8');
    else if (mainHasCanvas()) text = git(['show', `${mainRef()}:${ARTIFACTS_REL}/${s}/canvas.json`], mainRoot);
    if (text === null && open?.error) die(`canvas ${s}: ${open.error}`);
    if (text === null) die(`no canvas ${s}: not in .worktrees/${branchOf(s)} and not on main`, 3);
    let doc = null;
    try { doc = JSON.parse(text); } catch {}
    const errs = doc ? C.validate(doc).map((e) => `${e.rule} at ${e.where}: ${e.message}`) : ['canvas.json is not JSON'];
    const b = commonDir ? choreBranch(`canvas-${s}`) : { tip: null };
    const session = !open ? null : open.error ? { error: open.error } : { id: open.session, rev: open.rev, saved: open.saved, paused: open.paused, commit: open.commit, people: open.people };
    const landed = landedMark(s);
    const state = there || open?.doc ? (landed ? 'landed' : 'editing') : 'on main';
    const r = { slug: s, state, at: open?.doc ? 'session' : there ? 'worktree' : 'main', worktree: there ? wt : null, branch: branchOf(s), tip: b.tip, merged: b.tip ? choreTipMerged(`canvas-${s}`, b.tip) : null, landed, rev: Number.isSafeInteger(doc?.rev) ? doc.rev : null, session, problems: errs, doc };
    const nodeId = flagStr('node');
    if (flags.node !== undefined) {
      const n = isObj(doc?.nodes) && Object.prototype.hasOwnProperty.call(doc.nodes, nodeId ?? '') ? doc.nodes[nodeId] : null;
      if (!n) die(`${s}: no node ${JSON.stringify(nodeId ?? '')}`);
      if (flags.json) return json({ ...r, doc: undefined, node: { id: nodeId, ...n } });
      return out(JSON.stringify({ id: nodeId, ...n }, null, 2));
    }
    if (flags.json) return json(r);
    const pages = Array.isArray(doc?.pages) ? doc.pages.length : 0;
    const nodes = isObj(doc?.nodes) ? Object.keys(doc.nodes).length : 0;
    out(`canvas ${s}: ${state}${there ? ` in .worktrees/${branchOf(s)}` : open?.doc ? ', held by the dashboard' : ' (read-only; canvas edit opens it)'}, rev ${r.rev ?? '?'}, ${pages} page${pages === 1 ? '' : 's'}, ${nodes} node${nodes === 1 ? '' : 's'}`);
    if (b.tip) out(`${branchOf(s)} at ${b.tip}: ${r.merged ? 'merged' : 'not merged'}`);
    if (landed) out(`landed ${landed.at}${landed.head ? ` at ${landed.head}` : ' (its commit not pushed yet: land is running, or stopped)'}: read-only until merged (or canvas edit --reopen ${s} once its PR is closed)`);
    if (session?.error) out(`open: ${session.error}`);
    else if (session) {
      const why = { 'branch-moved': `.worktrees/${branchOf(s)} is off ${branchOf(s)} (check it out there), or its canvas.json was changed by something else: keep what you need of that change, then delete .worktrees/${branchOf(s)}/${ARTIFACTS_REL}/${s}/canvas.json, and the canvas writes its own; or, to keep the file and drop what people drew since, stop the dashboard, delete docs/devteam/run/canvas/${s}.held and ${s}.editors, and start it`, 'worktree-gone': `.worktrees/${branchOf(s)} is gone or can't be written`, 'index-dirty': fs.existsSync(path.join(commonDir, 'worktrees', branchOf(s), 'index.lock')) ? `a git has held .worktrees/${branchOf(s)}'s index.lock for a while: if no git is running there, it was left by one that stopped; delete ${path.relative(mainRoot, path.join(commonDir, 'worktrees', branchOf(s), 'index.lock'))}, and saving resumes` : `.worktrees/${branchOf(s)} has something outside the canvas staged, a merge midway, or is a partial clone` }[session.paused?.why];
      out(`open: ${session.people.length} ${session.people.length === 1 ? 'person' : 'people'} on it, rev ${session.rev}, ${session.saved === session.rev ? 'all saved' : `saved to rev ${session.saved}`}${why ? `; saving is paused: ${why}` : ''}`);
      if (session.commit.error) out(`its last ${session.commit.head && session.commit.pushed === false ? 'push' : 'commit'} failed: ${session.commit.error}`);
    }
    for (const e of errs) out(`problem: ${e}`);
    return;
  }
  // the commands that write: the supervisor's, and edit the owner's too (the Library's Edit, --owner);
  // the chore-start act is the supervisor's record, so the owner's edit logs none (the log takes no such
  // act from the owner): its branch and worktree are the record
  // save takes what the dashboard that holds the canvas sends it: { token, text, rev, editors, push }
  const given = sub === 'save' ? (() => { try { return JSON.parse(fs.readFileSync(0, 'utf8')); } catch { return null; } })() : null;
  if (sub === 'save') { if (!given?.token || given.token !== readText(path.join(runDir, 'canvas-token'))?.trim()) die('canvas save: the dashboard runs this'); } else if (sub === 'edit' && flags.owner) ownerWriter(); else supervisorOnly(`canvas ${sub}`);
  const writer = sub === 'edit' && flags.owner ? 'owner' : 'supervisor';
  if (!commonDir || !projectInRepo) die('canvases need a git checkout with the project folder inside it');
  if (repoRoot !== mainRoot) die(`run this from the main checkout (${mainRoot})`);
  // and every filter any .gitattributes names runs nothing, whichever config defines it: the canvas's worktree may
  // see config the main checkout doesn't (includeIf onbranch, its own config.worktree), and its checkout smudges
  // and its add cleans (final-11 F2). Read as git reads them (final-12 F1, final-12b F1): each .gitattributes in
  // every folder of the commit about to be checked out, and of the main checkout's working tree, binary or not,
  // a name ending only at a space, tab, CR or LF (or a NUL, which no config key can hold). Any filter= at all, not
  // only after a blank (git reads one right after a quoted pattern), and an empty name too, which git honours
  // (final-13 F1, final-13b F1): pinning more than git applies does no harm
  const filterNames = (buf, where) => [...buf.toString('latin1').matchAll(/filter=([^ \t\r\n\0]*)/g)].map((m) => {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(m[1], 'latin1')); } catch { return die(`${where} names a filter that isn't UTF-8: canvas ${sub} can't turn it off; changed nothing`); }
  });
  const pinTreeFilters = (commit) => {
    const names = [];
    for (const e of gitOrDie(['ls-tree', '-r', '-z', '--full-tree', commit], mainRoot).split('\0').filter(Boolean)) {
      const [meta, p] = [e.slice(0, e.indexOf('\t')), e.slice(e.indexOf('\t') + 1)];
      if (meta.split(' ')[1] !== 'blob' || !(p === '.gitattributes' || p.endsWith('/.gitattributes'))) continue;
      const blob = spawnSync('git', ['cat-file', 'blob', meta.split(' ')[2]], { cwd: mainRoot, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
      if (blob.status !== 0) die(`could not read ${p} at ${commit.slice(0, 8)}; canvas ${sub} changed nothing`);
      names.push(...filterNames(blob.stdout, `${p} at ${commit.slice(0, 8)}`));
    }
    for (const p of gitOrDie(['ls-files', '-z', '--cached', '--others', '--', ':(glob)**/.gitattributes'], mainRoot).split('\0').filter(Boolean)) {
      let buf; try { buf = fs.readFileSync(path.join(mainRoot, p)); } catch { continue; }
      names.push(...filterNames(buf, p));
    }
    pin([...new Set(names)].flatMap((n) => [...['clean', 'smudge', 'process'].map((x) => [`filter.${n}.${x}`, '']), [`filter.${n}.required`, 'false']]));
  };
  // the auxiliary files no setting turns off: refused while they are there
  const aux = [
    ['info/grafts', 'it rewrites history, so whether a branch is merged can\'t be told'],
    ['objects/info/alternates', 'another repository\'s objects would count as this one\'s'],
    ['info/attributes', 'it changes how the canvas\'s files are committed'],
  ];
  // one origin url, the one read and the one pushed (final-10 F1, final-10b F2): no push url beside it, no url
  // rewriting, no transport program or proxy, and no certificate of its own, any of which could answer the
  // read from one repository and take the push to another; every scope read, includes followed. Checked first,
  // and again before each read of origin and before the push (final-12b F1, a-20261205-081425543): a program
  // that runs meanwhile (a filter, a credential helper) could have written any of it
  let url = null;
  // the one url.<scratch>.insteadOf canvas pins itself (design change T18), once the scratch repository is made
  let isoPin = null;
  // a key or url as a message names it: a url's credentials stripped (final-14b F1): a key's subsection can be a
  // url holding user:token@, as a machine token's insteadOf does
  const shown = (k) => redactUrl(k);
  const setKeys =(re, type = []) => (git(['config', ...type, '-z', '--get-regexp', re], mainRoot) ?? '').split('\0').filter(Boolean).map((e) => e.split('\n'));
  const trusted = (done = 'changed nothing') => {
    for (const [f, why] of aux) if (fs.existsSync(path.join(commonDir, f))) die(`${path.join(commonDir, f)} is there: ${why}; remove it; canvas ${sub} ${done}`);
    const urls = (git(['config', '-z', '--get-all', 'remote.origin.url'], mainRoot) ?? '').split('\0').filter(Boolean);
    if (urls.length !== 1) die(`origin has ${urls.length} urls (git config --get-all remote.origin.url): canvas ${sub} reads and pushes one; keep one; ${done}`);
    if (url !== null && urls[0] !== url) die(`origin's url changed while canvas ${sub} ran (it read ${shown(url)}, it is now ${shown(urls[0])}): ${done}`);
    url = urls[0];
    if (/^(ext|fd)::/i.test(url)) die(`origin's url runs a command (${url.split('::')[0]}::): canvas ${sub} reads and pushes a repository's url; ${done}`);
    const bent = [
      ...setKeys('^remote\\.origin\\.(pushurl|uploadpack|receivepack|vcs|proxy)$'),
      ...setKeys('^url\\..*\\.(insteadof|pushinsteadof)$').filter(([k, v]) => !(isoPin && k === isoPin && v === url)),
      ...setKeys('^core\\.(sshcommand|gitproxy)$'),
      ...setKeys('^http\\..*(sslcainfo|sslcapath)$'),
      ...setKeys('^http\\..*sslverify$', ['--type=bool']).filter(([, v]) => v === 'false'),
    ].map(([k]) => k);
    if (bent.length) die(`${[...new Set(bent)].map(shown).join(', ')} set (git config --show-origin --get-regexp <key>): it can answer canvas ${sub}'s read from one repository and take its push to another; unset it; ${done}`);
    // no remote but origin (final-11 F1, final-11b F1): git applies remote.<name>.* to a read or push by url when
    // the name is that url, so another remote's push url, url or program could take canvas's read or push
    const others = (git(['config', '-z', '--name-only', '--get-regexp', '^remote\\..*\\.'], mainRoot) ?? '').split('\0').filter(Boolean)
      .filter((k) => k.slice('remote.'.length, k.lastIndexOf('.')) !== 'origin');
    // no attr.tree: from git 2.43 it gives the checkout and the add attributes from a tree the pin never read
    // (final-13b F5)
    if (setKeys('^attr\\.tree$').length) die(`attr.tree set (git config --show-origin attr.tree): git would take the canvas's attributes from that tree, whose filters canvas ${sub} hasn't turned off; unset it; ${done}`);
    if (others.length) die(`${[...new Set(others)].map(shown).join(', ')} set (git config --show-origin --get-regexp '^remote\\.'): git applies a remote's config to a read or push by url when its name is the url, so it can send canvas ${sub}'s read or push somewhere other than origin; canvas ${sub} allows no remote but origin; remove it; ${done}`);
    // no credential helper or askpass program from this repository's own config (final-12 F3, final-12b F2): a
    // session can write it, and it runs on every authenticated read; the user's and the system's stay
    const own = (git(['config', '--show-scope', '-z', '--get-regexp', '^(credential\\..*helper|core\\.askpass)$'], mainRoot) ?? '').split('\0').filter(Boolean)
      .reduce((acc, e, i, all) => (i % 2 === 0 && ['local', 'worktree'].includes(e) && (all[i + 1] ?? '').split('\n')[1] ? [...acc, all[i + 1].split('\n')[0]] : acc), []);
    if (own.length) die(`${[...new Set(own)].map(shown).join(', ')} set in this repository's config (git config --show-scope --show-origin --get-regexp <key>): a session could have set it, and it runs while canvas ${sub} reads origin; set it in your user config (git config --global) instead; ${done}`);
    // and git's own word for it: the url fetched from and the one pushed to are that url as written (once the
    // scratch repository is pinned, that folder: the main checkout reads origin nowhere else)
    for (const push of [[], ['--push']]) if (git(['remote', 'get-url', ...push, '--all', 'origin'], mainRoot) !== (isoPin ? iso.repoDir : url)) die(`git remote get-url ${push.length ? '--push ' : ''}--all origin is not origin's url as configured: canvas ${sub} reads and pushes one url; ${done}`);
  };
  // (save commits first, on this machine alone, then checks and pushes)
  if (sub !== 'save') trusted();
  // land's own refusals before anything is made (kit-1240): a worktree to land, no landing marked already (one
  // landed, or one running or stopped before its push), and no shallow cut, which hides history land must read
  if (sub === 'land') {
    if (!fs.existsSync(wt)) die(`no .worktrees/${branchOf(s)}: canvas ${s} isn't open for editing, so there is nothing to land`);
    if (fs.existsSync(landedFile(s))) {
      const was = landedMark(s);
      die(was?.head ? `canvas ${s} landed already at ${was.head}: read-only until merged (merge --chore canvas-${s}), or canvas edit --reopen ${s} once its PR is closed` : `canvas ${s} is being landed, or a land stopped before its push: if no canvas land runs, remove ${path.relative(mainRoot, landedFile(s))} and land again`);
    }
    // the title is the message's first line: one line of plain text, so it can add no line (an Edited-by) below
    if (/[\u0000-\u001f\u007f]/.test(flagStr('title') ?? '')) die(`canvas land: --title is one line of plain text (no newline or control character); nothing landed`);
    if (flagStr('title') != null && !flagStr('title').trim()) die(`canvas land: --title is empty: give it words, or leave it out for "canvas ${s}"; nothing landed`);
    if (fs.existsSync(path.join(commonDir, 'shallow'))) die(`${path.join(commonDir, 'shallow')} is there: a shallow repository cuts history short, so canvas land can't read all that ${branchOf(s)} carries; git fetch --unshallow first; nothing landed`);
    // the caller's object folder (kit-1376; kit-1240 final-14b M3): this checkout's fetch of the landed commit would
    // put it there alone, where the worktree's git, and the reset land advises, run without it, can't read it
    if (process.env.GIT_OBJECT_DIRECTORY !== undefined) die('canvas land: your environment sets GIT_OBJECT_DIRECTORY (a git hook\'s?): the landed commit would be fetched into that object folder alone, where git run without it can\'t read it; land again without it. Nothing landed');
  }
  // the pages open on it stay open through land's checks: what they drew is written and committed now, and
  // nothing pushed meanwhile; the session closes once the canvas is marked landed
  if (sub === 'new' && fs.existsSync(heldFile)) die(`canvas new: edits to an earlier canvas ${s} are kept in ${path.relative(mainRoot, heldFile)}: open that one again (canvas edit ${s}), or drop them (stop the dashboard, delete that file and ${s}.editors, start it). Nothing made`);
  const live = sub === 'land' ? await askSession('save') : null;
  if (live?.error) die(`canvas land: ${live.error}; nothing landed`);
  // Design change T18 (a-20261205-155805929, a-20261205-160254069, approved a-20261205-160803647): no git that
  // reads origin with a credential, or pushes, runs in this repository, whose config, attributes, hooks and
  // modules any session can write. A scratch bare repository of this run's own does: a fresh 0700 folder,
  // gone on exit, every GIT_* variable cleared, no system config, a global file holding only the user's
  // credential helper entries (names and commands, never a credential), and config the kit writes. Objects
  // come in from here by path; origin is read and fetched there, the new commit made there with plumbing and
  // the push made there. This repository reads that folder alone, by path, through a url.<folder>.insteadOf
  // pinned at command scope, so fetchLinkMain, choreBranch and choreWorktree read it unchanged
  const mb = loadSettings().main_branch;
  const br = branchOf(s);
  const iso = (() => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-canvas-'));
    process.once('exit', () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} });
    // and when a signal ends this process (final-14 F2, a-20261206-012541855), which skips 'exit': a detached
    // watcher removes the folder once this pid is gone. A handler here would wait out a running git (spawnSync
    // blocks the loop), and the run would go on to push after it was told to stop; and first the process group of
    // land's worktree git running then, named in git.pgid (kit-1376)
    try {
      spawn(process.execPath, ['-e', "const [p, d] = process.argv.slice(1); const fs = require('fs'); setInterval(() => { if (!fs.existsSync(d)) process.exit(0); try { process.kill(Number(p), 0); } catch (e) { if (e.code === 'ESRCH') { try { const g = Number(fs.readFileSync(require('path').join(d, 'git.pgid'), 'utf8')); if (Number.isInteger(g) && g > 1) process.kill(-g, 'SIGKILL'); } catch {} try { fs.rmSync(d, { recursive: true, force: true }); } catch {} process.exit(0); } } }, 500);", String(process.pid), dir], { detached: true, stdio: 'ignore', env: {} }).unref();
    } catch {}
    const repoDir = path.join(dir, 'origin.git');
    const globalFile = path.join(dir, 'global.gitconfig');
    fs.mkdirSync(path.join(dir, 'hooks'));
    fs.writeFileSync(globalFile, '');
    const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))), GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: globalFile, GIT_TERMINAL_PROMPT: '0' };
    const run = (args, { cwd = repoDir, input, extra = {} } = {}) => {
      const r = spawnSync('git', args, { cwd, env: { ...env, ...extra }, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024, timeout: 130000, killSignal: 'SIGKILL' });
      return { status: r.status ?? 1, out: String(r.stdout ?? '').trim(), err: String(r.stderr ?? '').trim() || (r.error ? r.error.message : '') };
    };
    const must = (args, opts) => { const r = run(args, opts); if (r.status !== 0) die(`git ${args[0]} in canvas ${sub}'s scratch repository failed (${redactUrl(firstLine(r.err)) || `exit ${r.status}`}); canvas ${sub} changed nothing`); return r.out; };
    return { dir, repoDir, globalFile, hooks: path.join(dir, 'hooks'), run, must };
  })();
  // the user's global config, read as git reads it here: GIT_CONFIG_GLOBAL or ~/.gitconfig and the XDG file, its
  // include.path and includeIf followed (final-14b F3); entries as [name, value]
  const userGlobal = (re) => (git(['config', '--includes', '--show-scope', '-z', '--get-regexp', re], mainRoot) ?? '').split('\0').filter(Boolean)
    .reduce((acc, e, i, all) => (i % 2 === 0 && e === 'global' && all[i + 1] !== undefined ? [...acc, all[i + 1].includes('\n') ? [all[i + 1].slice(0, all[i + 1].indexOf('\n')), all[i + 1].slice(all[i + 1].indexOf('\n') + 1)] : [all[i + 1], '']] : acc), []);
  const helpers = userGlobal('^credential\\..*helper$');
  // a read or push that fails names what the scratch repository doesn't carry, a known limit (a-20261205-160803647,
  // final-14 F3, final-14b F3): the user's global settings that can reach it (an insteadOf, a CA or a false
  // sslVerify is refused before any read), the caller's GIT_SSH_COMMAND, GIT_SSH and GIT_ASKPASS, and no helper
  const notCarried = () => {
    const ks = [...new Set(userGlobal('^(http\\..*(proxy|sslcert|sslkey|sslverify)|credential\\..*(usehttppath|username))$').map(([k]) => shown(k)))];
    const vs = ['GIT_SSH_COMMAND', 'GIT_SSH', 'GIT_ASKPASS'].filter((k) => process.env[k] !== undefined);
    return `${ks.length ? `; your global git config sets ${ks.join(', ')}, which canvas's scratch repository doesn't carry (it takes the credential helper alone: a known limit)` : ''}${vs.length ? `; your environment sets ${vs.join(', ')}, which canvas's scratch repository clears (a known limit)` : ''}${helpers.length ? '' : '; no credential helper came from your global git config (a system one, such as osxkeychain, isn\'t carried: a known limit)'}`;
  };
  const startIso = () => {
    iso.must(['init', '--quiet', '--bare', '--template=', '-b', mb, iso.repoDir], { cwd: iso.dir });
    for (const [k, v] of helpers) iso.must(['config', '--file', iso.globalFile, '--add', k, v], { cwd: iso.dir });
    // a local path is the main checkout's: git reads a relative one from where it runs
    const originAt = /^[a-z][a-z0-9+.-]*:\/\//i.test(url) || /^[^/]+:/.test(url) ? url : path.resolve(mainRoot, url);
    for (const [k, v] of [['remote.origin.url', originAt], ['core.hooksPath', iso.hooks], ['fetch.recurseSubmodules', 'false'], ['submodule.recurse', 'false'], ['uploadpack.allowAnySHA1InWant', 'true']]) iso.must(['config', k, v]);
  };
  if (sub !== 'save') startIso();
  // what this checkout already holds of origin's main, by path, into a ref of its own, so the fetch from origin
  // offers it (a fetch's haves come from refs: final-14b F2) and brings only what's new (index-pack hashes every
  // object it takes; a seed that fails costs only time, and one origin doesn't know is a have it ignores)
  const seed = sub === 'save' ? null : git(['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${mb}^{commit}`], mainRoot);
  if (seed) iso.run(['fetch', '--quiet', '--no-tags', '--no-write-fetch-head', mainRoot, `${seed}:refs/devteam/seed`]);
  const isoOrigin = (args, what) => {
    const r = iso.run(args);
    if (r.status !== 0) die(`could not ${what} origin from canvas ${sub}'s scratch repository (${redactUrl(firstLine(r.err)) || `exit ${r.status}`})${notCarried()}; canvas ${sub} changed nothing`);
    return r.out;
  };
  const isoHeads = () => Object.fromEntries(isoOrigin(['ls-remote', 'origin', `refs/heads/${mb}`, `refs/heads/${br}`], 'read').split('\n').filter(Boolean).map((l) => l.split('\t').reverse()));
  if (sub !== 'save') {
    const first = isoHeads();
    if (!first[`refs/heads/${mb}`]) die(`origin has no ${mb}; canvas ${sub} changed nothing`);
    isoOrigin(['fetch', '--quiet', '--no-tags', 'origin', ...Object.keys(first).map((r) => `+${r}:${r}`)], 'fetch from');
    // the checks again before this checkout reads it, then the pin: origin, here, is that folder
    trusted();
    isoPin = `url.${iso.repoDir}.insteadof`;
    pin([[`url.${iso.repoDir}.insteadOf`, url]]);
  }
  // gh finds GitHub in origin's url as git reads it, so it runs with the one pin that makes origin the scratch
  // repository taken out and the others kept (kit-1240 spec-2 F3): land's openPr, and edit --reopen's PR lookup
  // (kit-1299). From the main checkout, whose config trusted() reads; the pins as they were put back after
  const cfgVars = () => Object.keys(process.env).filter((k) => /^GIT_CONFIG_(COUNT$|KEY_|VALUE_)/.test(k));
  const withoutIsoPin = (fn) => {
    const pinsWere = Object.fromEntries(cfgVars().map((k) => [k, process.env[k]]));
    const keep = [];
    for (let i = 0; i < (Number(pinsWere.GIT_CONFIG_COUNT) || 0); i++) {
      const k = pinsWere[`GIT_CONFIG_KEY_${i}`] ?? '';
      if (k.toLowerCase() !== String(isoPin).toLowerCase()) keep.push([k, pinsWere[`GIT_CONFIG_VALUE_${i}`] ?? '']);
    }
    for (const k of cfgVars()) delete process.env[k];
    pin(keep);
    try { return fn(); } finally { for (const k of cfgVars()) delete process.env[k]; Object.assign(process.env, pinsWere); }
  };
  // choreBranch reads origin (the scratch repository): the checks again first
  const branchAt = () => { trusted(); return choreBranch(`canvas-${s}`); };
  // origin itself read again from the scratch repository, after every check: main and the branch must be what
  // they judged
  const atUrl = (at, b) => {
    trusted();
    const got = isoHeads();
    if (got[`refs/heads/${mb}`] !== at.main || (got[`refs/heads/${br}`] ?? null) !== (b.origin ?? null)) die(`origin at its url has ${mb} at ${got[`refs/heads/${mb}`]?.slice(0, 8) ?? 'nothing'} and ${br} at ${got[`refs/heads/${br}`]?.slice(0, 8) ?? 'nothing'}, not what was judged (${at.main.slice(0, 8)}, ${b.origin?.slice(0, 8) ?? 'nothing'}): it moved meanwhile; try again; canvas ${sub} changed nothing`);
  };
  // pushed from the scratch repository, by the commit's sha (which it holds: it made it, or fetched main), so no
  // ref moved meanwhile is what goes, leased on origin's tip as read
  const pushTo = (head, b) => {
    trusted(`pushed nothing (.worktrees/${br} is left as it is)`);
    // the one ref alone: no tag followed, no submodule pushed (kit-1240; the scratch repository holds neither)
    const r = iso.run(['push', '--quiet', '--no-follow-tags', '--no-recurse-submodules', `--force-with-lease=refs/heads/${br}:${b.origin ?? ''}`, 'origin', `${head}:refs/heads/${br}`]);
    return r.status === 0 ? r : { ...r, err: `${redactUrl(firstLine(r.err)) || `exit ${r.status}`}${notCarried()}` };
  };
  function worktreeGit() {
    // the worktree's git is the one git made for it (spec-2 F2): its .git a plain file naming the admin folder whose
    // gitdir names it back, and no core.worktree sending its checkout elsewhere; and every git there runs with both
    // given (GIT_DIR, GIT_WORK_TREE), so neither the .git file nor the config can move it meanwhile
    const real = (f) => { try { return fs.realpathSync(f); } catch { return null; } };
    const adm = (() => {
      let names = [];
      try { names = fs.readdirSync(path.join(commonDir, 'worktrees')); } catch {}
      for (const n of names) {
        const d = path.join(commonDir, 'worktrees', n);
        let back = null;
        try { back = fs.readFileSync(path.join(d, 'gitdir'), 'utf8').trim(); } catch {}
        if (back && real(path.dirname(path.resolve(d, back))) === real(wt)) return d;
      }
      return null;
    })();
    const gitFile = (() => { try { return fs.lstatSync(path.join(wt, '.git')).isFile() ? fs.readFileSync(path.join(wt, '.git'), 'utf8') : null; } catch { return null; } })();
    const named = /^gitdir: (.+)\n?$/.exec(gitFile ?? '')?.[1];
    if (!adm || !named || real(path.resolve(wt, named)) !== real(adm)) die(`canvas ${sub}: .worktrees/${br}/.git doesn't name the git folder git made for this worktree${adm ? ` (${path.relative(mainRoot, adm)})` : ''}; land reads and moves that worktree alone: git worktree repair puts it back. Nothing landed`);
    // its commondir names this repository's git folder (spec-3 F1): git takes config, refs, objects, attributes,
    // grafts and shallow from there, so one naming another folder would put every check above beside the point
    let cdNamed = null;
    try { cdNamed = fs.readFileSync(path.join(adm, 'commondir'), 'utf8').trim(); } catch {}
    if (!cdNamed || real(path.resolve(adm, cdNamed)) !== real(commonDir)) die(`canvas ${sub}: ${path.relative(mainRoot, adm)}/commondir doesn't name this repository's git folder (${commonDir}); land reads that worktree through this repository alone: git worktree repair puts it back. Nothing landed`);
    // and the common folder given too; no lazy fetch of a missing object, where git knows the variable (2.44)
    // the caller's own git variables dropped (a hook's GIT_INDEX_FILE, an object folder, alternates, a graft file),
    // config and land's pins kept: the worktree's git is its own alone (final-12 F1)
    // and of config only which files git reads (global, system) and land's own pins, renumbered: a caller's git -c
    // (GIT_CONFIG_PARAMETERS) would beat the pins, GIT_CONFIG would make both config views one file (final-13 M2, 13b M1)
    const landPins = () => { const at = Number(process.env.GIT_CONFIG_COUNT) || 0; const e = {}; for (let i = callerCfg; i < at; i++) { e[`GIT_CONFIG_KEY_${i - callerCfg}`] = process.env[`GIT_CONFIG_KEY_${i}`]; e[`GIT_CONFIG_VALUE_${i - callerCfg}`] = process.env[`GIT_CONFIG_VALUE_${i}`]; } e.GIT_CONFIG_COUNT = String(Math.max(0, at - callerCfg)); return e; };
    // and no optional lock taken (kit-1376; kit-1240 final-14 M1): a status killed while it reads would leave the
    // index.lock it took for a refresh, and the next land would refuse the worktree as midway
    const wtEnv = () => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_') || ['GIT_NO_REPLACE_OBJECTS', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_SYSTEM', 'GIT_CONFIG_NOSYSTEM'].includes(k))), ...landPins(), GIT_DIR: adm, GIT_WORK_TREE: wt, GIT_COMMON_DIR: path.resolve(commonDir), GIT_NO_LAZY_FETCH: '1', GIT_OPTIONAL_LOCKS: '0' });
    const wtN = Number(process.env.DEVTEAM_CANVAS_GIT_MS);
    const wtMs = Number.isInteger(wtN) && wtN > 0 ? wtN : 130000;
    const wtLocks = () => [path.join(adm, 'index.lock'), path.join(commonDir, 'refs', 'heads', `${br}.lock`)].filter((f) => { try { fs.lstatSync(f); return true; } catch { return false; } });
    const wtRun = (args, input = null, extra = {}) => {
      // a git that waits for good (a FIFO it opens) is killed, and its call fails as any other (final-13b F1); in a
      // process group of its own, killed whole (kit-1376; final-14b M4): a git on PATH that wraps the real one leaves
      // no real git behind. The group's id is written in the scratch folder first, where the folder's watcher reads
      // it: land ended by a signal meanwhile takes the group with it, as a terminal's Ctrl-C did
      const had = new Set(wtLocks());
      const group = path.join(iso.dir, 'git.pgid');
      const r = spawnSync('/bin/sh', ['-c', 'echo $$ > "$0" && exec git "$@"', group, ...args], { cwd: wt, env: { ...wtEnv(), ...extra }, detached: true, encoding: 'utf8', ...(input === null ? { stdio: ['ignore', 'pipe', 'pipe'] } : { input, stdio: ['pipe', 'pipe', 'pipe'] }), maxBuffer: 64 * 1024 * 1024, timeout: wtMs, killSignal: 'SIGKILL' });
      if (r.error?.code === 'ETIMEDOUT') { try { process.kill(-r.pid, 'SIGKILL'); } catch {} }
      try { fs.rmSync(group, { force: true }); } catch {}
      if (r.error?.code !== 'ETIMEDOUT') return { status: r.status ?? -1, out: (r.stdout ?? '').replace(/\n$/, ''), err: r.stderr || r.error?.message || '' };
      // a lock the killed git took and left (a write's index.lock, update-ref's), named where git keeps it
      const stale = wtLocks().filter((f) => !had.has(f)).map((f) => path.relative(mainRoot, f));
      return { status: -1, out: '', err: `no answer in ${Math.round(wtMs / 1000)} s, killed (git ${args.find((a) => !a.startsWith('-'))})${stale.length ? `, which left ${stale.join(' and ')}: remove it, once no git runs there` : ''}` };
    };
    return { adm, landPins, wtRun };
  }
  // save (kit-657): the canvas's text as its session wrote it, the page it makes and its images, committed on
  // the worktree's head with a trailer per editor, then pushed from the scratch repository. Plumbing with an
  // index of its own: no hook, filter or attribute applies, and no other file in the folder is taken. Each
  // step done is a line of JSON on stdout
  if (sub === 'save') {
    const own = `${ARTIFACTS_REL}/${s}/`;
    const { adm, wtRun } = worktreeGit();
    const must = (args, input, extra) => { const r = wtRun(args, input, extra); if (r.status !== 0) die(`git ${args[0]} failed (${redactUrl(firstLine(r.err)) || `exit ${r.status}`})`); return r.out.trim(); };
    // before any object is read: a repository that fetches missing ones could run a remote's program
    if (wtRun(['config', '--get-regexp', '^(remote\\..*\\.(promisor|partialclonefilter)|extensions\\.partialclone)$']).status !== 1) die('the repository is a partial clone, or its config could not be read');
    if (must(['symbolic-ref', '-q', 'HEAD']) !== `refs/heads/${br}`) die(`.worktrees/${br} is not on ${br}`);
    let head = must(['rev-parse', '--verify', 'HEAD^{commit}']);
    if (given.text !== null) {
      if (!draftDirOk(wt, s)) die(`${own} is a link or not a folder`);
      const files = diskEntries(folderIn(wt, s)).filter((e) => e.mode === '100644' && /^images\/[0-9a-f]{16}\.(png|jpg|webp|gif)$/.test(e.path));
      const doc = JSON.parse(given.text);
      const bad = C.validate(doc, { images: files.map((e) => e.path.slice(7)) })[0];
      if (bad) die(`the document breaks canvas-doc@1 (${bad.rule} at ${bad.where})`);
      const page = C.staticPage(doc);
      const html = page.ok && Buffer.byteLength(page.html) <= ARTIFACT_FILE_MAX ? page.html : null; // too big a page: the last one stays (canvas land refuses it)
      const idx = { GIT_INDEX_FILE: path.join(iso.dir, 'save.index') };
      const blob = (buf, f) => `100644 ${must(['hash-object', '-w', '--no-filters', '--stdin'], buf)}\t${own}${f}`;
      const has = new Set(must(['ls-tree', '-r', '-z', '--name-only', head, '--', own]).split('\0'));
      // an image's name is its content's hash, so one committed already is the same
      const rows = [blob(given.text, 'canvas.json'), ...(html === null ? [] : [blob(html, 'index.html')]), ...files.filter((e) => !has.has(`${own}${e.path}`)).map((e) => { const b = e.read(); return b ? blob(b, e.path) : die(`couldn't read ${e.path}`); })].map((x) => `${x}\0`).join('');
      must(['read-tree', head], null, idx);
      must(['update-index', '-z', '--index-info'], rows, idx);
      const tree = must(['write-tree'], null, idx);
      if (tree !== must(['rev-parse', `${head}^{tree}`])) {
        if (must(['diff-tree', '-r', '-z', '--no-renames', '--name-only', head, tree]).split('\0').some((f) => f && !f.startsWith(own))) die(`the commit would change files outside ${own}`);
        // a name is one line: no control character, line or paragraph separator; the person's id if nothing is left
        const names = given.editors.map((e) => e.map((x) => String(x).replace(/[\p{Cc}\u2028\u2029]/gu, ' ').replace(/ +/g, ' ').trim())).map(([id, name]) => name || id);
        const me = { GIT_AUTHOR_NAME: 'devteam canvas', GIT_AUTHOR_EMAIL: 'canvas@devteam.invalid', GIT_COMMITTER_NAME: 'devteam canvas', GIT_COMMITTER_EMAIL: 'canvas@devteam.invalid' };
        const commit = must(['commit-tree', tree, '-p', head, '-F', '-'], `canvas ${s}: rev ${given.rev}\n${names.length ? `\n${names.map((x) => `Edited-by: ${x}`).join('\n')}\n` : ''}`, me);
        must(['update-ref', '-m', `canvas ${s}: rev ${given.rev}`, `refs/heads/${br}`, commit, head]);
        head = commit;
        // a test can hold the save here, to move the branch inside this window (DEVTEAM_TEST alone, at most 10 s)
        const holdMs = Number(process.env.DEVTEAM_TEST ? process.env.DEVTEAM_TEST_CANVAS_SAVE_HOLD_MS : 0) || 0;
        if (holdMs > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.min(holdMs, 10000));
        // the worktree's own index and page follow, for the files committed, only while it is still on the branch
        // with no git at work in it: a checkout since this began leaves that checkout alone (final-1 F1). The
        // commit on the branch stands either way.
        const still = wtRun(['symbolic-ref', '-q', 'HEAD']);
        const onBranch = still.status === 0 && still.out === `refs/heads/${br}` && !fs.existsSync(path.join(adm, 'index.lock'));
        if (onBranch) wtRun(['update-index', '-z', '--index-info'], rows);
        const pageAt = path.join(folderIn(wt, s), 'index.html');
        if (onBranch && html !== null && draftDirOk(wt, s) && readText(pageAt) !== html) { const tmp = path.join(folderIn(wt, s), `.canvas-${crypto.randomBytes(8).toString('hex')}.tmp`); try { fs.writeFileSync(tmp, html, { flag: 'wx' }); fs.renameSync(tmp, pageAt); } catch { fs.rmSync(tmp, { force: true }); } }
      }
    }
    out(JSON.stringify({ head }));
    if (!given.push) return undefined;
    // pushed: only commits that touch the folder alone, over origin's branch as this one has it, or over a
    // merged one (an edit whose own push failed). The scratch repository reads this one's objects in place
    trusted('not pushed');
    startIso();
    fs.writeFileSync(path.join(iso.repoDir, 'objects', 'info', 'alternates'), `${path.join(path.resolve(commonDir), 'objects')}\n`);
    for (const [k, v] of [['core.commitGraph', 'false'], ['core.useReplaceRefs', 'false']]) iso.must(['config', k, v]);
    const heads = isoHeads();
    const [main, tip] = [heads[`refs/heads/${mb}`], heads[`refs/heads/${br}`] ?? null];
    if (!main) die(`origin has no ${mb}; not pushed`);
    if (tip !== head) {
      isoOrigin(['fetch', '--quiet', '--no-tags', 'origin', ...Object.keys(heads).map((r) => `+${r}:${r}`)], 'fetch from');
      const within = (x, y) => iso.run(['merge-base', '--is-ancestor', x, y]).status === 0;
      const merged = () => { if (within(tip, main)) return true; const ch = iso.run(['cherry', main, tip]); return (ch.status === 0 && !/^\+/m.test(ch.out)) || choreTipMerged(`canvas-${s}`, tip); };
      if (tip && !within(tip, head) && !merged()) die(`origin's ${br} is at ${tip}, which .worktrees/${br} lacks; not pushed`);
      const stray = iso.must(['log', '-z', '--no-show-signature', '--root', '--format=', '--name-only', '--no-renames', '--cc', `${main}..${head}`]).split('\0').map((f) => f.replace(/^\n+/, '')).filter((f) => f && !f.startsWith(own));
      if (stray.length) die(`${br} has commits that change files outside ${own} (${[...new Set(stray)].slice(0, 5).join(', ')}); not pushed`);
      if (landedMark(s)) return undefined;
      const r = pushTo(head, { origin: tip });
      if (r.status !== 0) die(`the push failed (${firstLine(r.err)})`);
    }
    return out(JSON.stringify({ pushed: true }));
  }
  // origin's main read by sha before anything is judged against main (final-7 F1, final-8 F1):
  // origin/main is any session's to set, and a fetch under a blanked remote.origin.fetch leaves it.
  // fetchLinkMain sets it by sha; every merged and on-main check after reads mainRef(), so that must
  // name the same commit (a branch called origin/<main> would shadow the tracking ref)
  const originMain = (refusing) => {
    const at = fetchLinkMain(repo('home'), refusing, { start: branchOf(s) });
    if (mainSha() !== at.main) die(`main here reads ${mainRef() ?? 'nothing'} at ${mainSha()?.slice(0, 8) ?? 'no commit'}, not origin's ${at.main.slice(0, 8)}: another ref shadows refs/remotes/origin/${loadSettings().main_branch} (git for-each-ref refs/heads/origin refs/tags/origin refs/origin); remove it; ${refusing}`);
    return at;
  };
  if (sub === 'new') {
    const manifest = { v: 1, title: flagStr('title') ?? die('canvas new needs --title'), summary: flagStr('summary') ?? die('canvas new needs --summary'), by: writer, for: jsonFlag('for') ?? [] };
    const m = parseArtifactManifest(Buffer.from(JSON.stringify(manifest)));
    if (m.error) die(`canvas new: ${m.error}`);
    if (fs.existsSync(wt)) die(`.worktrees/${branchOf(s)} is there already: canvas ${s} is being edited`);
    const at = originMain('refusing to start a canvas on a stale main');
    const landed = landedArtifacts();
    if (landed.some((a) => a.slug === s)) die(`${s} is on main already: ${mainHasCanvas() ? `canvas edit ${s} opens it for editing` : 'an artifact, not a canvas; pick another slug'}`);
    // what main holds at the slug's path that is no folder (a file, a link, a gitlink): landedArtifacts
    // lists folders only, and the made worktree's folder guard would call it landed meanwhile (final-9 F2)
    const entry = /^(\d{6}) /.exec(git(['ls-tree', at.main, '--', `${ARTIFACTS_REL}/${s}`], mainRoot) ?? '')?.[1];
    if (entry && entry !== '040000') die(`${ARTIFACTS_REL}/${s} on main is ${entry === '160000' ? 'a gitlink' : entry === '120000' ? 'a link' : 'a file'}, not an artifact's folder: pick another slug`);
    const drawn = draftArtifacts(landed).filter((a) => a.slug === s).map((a) => a.at);
    if (drawn.length) die(`${s} is being drawn in ${drawn.join(', ')}; pick another slug`);
    // a branch left by an earlier canvas: an unmerged one is that canvas's work; a merged one (or one
    // left at main by a new cut short) starts again from main, -B
    const b = branchAt();
    if (b.diverged) die(`${branchOf(s)} differs here (${b.local}) and on origin (${b.origin}): bring them together first; canvas new changed nothing`);
    if (b.tip && !choreTipMerged(`canvas-${s}`, b.tip)) die(`${branchOf(s)} is there already at ${b.tip}, not merged: it is another canvas's work (canvas edit ${s} --reopen opens it, once its PR is closed)`);
    atUrl(at, b);
    pinTreeFilters(at.main);
    const doc = { canvas: 1, rev: 0, tokens: {}, pages: [{ id: `${crypto.randomBytes(4).readUInt32BE(0).toString(36).padStart(6, '0').slice(-6)}-1`, name: 'Page 1', children: [] }], nodes: {} };
    // the folder made in the scratch folder (not in any worktree: nothing is written through a link there) and
    // checked there; then committed in the scratch repository with plumbing, as written: no attribute, filter,
    // encoding or hook applies to hash-object --no-filters, mktree or commit-tree
    const stage = path.join(iso.dir, 'folder');
    fs.mkdirSync(stage);
    fs.writeFileSync(path.join(stage, 'canvas.json'), `${JSON.stringify(doc, null, 2)}\n`);
    fs.writeFileSync(path.join(stage, 'artifact.json'), `${JSON.stringify(manifest, null, 2)}\n`);
    const p = problems(stage, s);
    if (p.html !== null) fs.writeFileSync(path.join(stage, 'index.html'), p.html);
    const a = artifactProblems(s, diskEntries(stage));
    const errs = [...p.errors, ...a.errors];
    if (errs.length) die(`canvas new: ${errs.join('; ')} (nothing committed or pushed)`);
    const leaf = iso.must(['mktree', '-z'], { input: `${['canvas.json', 'artifact.json', 'index.html'].map((f) => `100644 blob ${iso.must(['hash-object', '-w', '--no-filters', '--stdin'], { input: fs.readFileSync(path.join(stage, f)) })}\t${f}`).join('\0')}\0` });
    // main's tree with the folder put in, each folder on the way rebuilt; on main, each must be a folder
    const put = (tree, parts, done) => {
      const entries = tree ? iso.must(['ls-tree', '-z', tree]).split('\0').filter(Boolean) : [];
      const at2 = entries.findIndex((e) => e.slice(e.indexOf('\t') + 1) === parts[0]);
      const [, type, sha] = at2 < 0 ? [] : entries[at2].slice(0, entries[at2].indexOf('\t')).split(' ');
      const here = [...done, parts[0]].join('/');
      if (at2 >= 0 && parts.length === 1) die(`${ARTIFACTS_REL}/${s} is on main now (it landed meanwhile): nothing written`);
      if (at2 >= 0 && type !== 'tree') die(`canvas new: ${ARTIFACTS_REL}/${s} is under a link, a file or a gitlink on main (${here}): nothing written`);
      const entry = `040000 tree ${parts.length === 1 ? leaf : put(sha ?? null, parts.slice(1), [...done, parts[0]])}\t${parts[0]}`;
      return iso.must(['mktree', '-z'], { input: `${(at2 < 0 ? [...entries, entry] : entries.map((e, i) => (i === at2 ? entry : e))).join('\0')}\0` });
    };
    const tree = put(`${at.main}^{tree}`, [...ARTIFACTS_REL.split('/'), s], []);
    const who = Object.fromEntries(['name', 'email'].map((k) => [k, git(['config', `user.${k}`], mainRoot)]));
    if (!who.name || !who.email) die(`canvas new commits as you: git config user.name and user.email are needed; nothing written`);
    const head = iso.must(['commit-tree', tree, '-p', at.main, '-m', `canvas ${s}: new`], { extra: { GIT_AUTHOR_NAME: who.name, GIT_AUTHOR_EMAIL: who.email, GIT_COMMITTER_NAME: who.name, GIT_COMMITTER_EMAIL: who.email } });
    // the checks again before this checkout reads the commit from the scratch repository, by its sha; then the
    // worktree checks it out (under the filter pin)
    trusted();
    gitOrDie(['fetch', '--quiet', '--no-tags', '--no-write-fetch-head', '--refmap=', 'origin', head], mainRoot);
    const made = choreWorktree(`canvas-${s}`, { start: head });
    // checked out as committed: no filter or encoding the tree's attributes name, whose program or table a
    // session's config defines (final-10's hunt)
    const files = ['canvas.json', 'artifact.json', 'index.html'].map((f) => path.join(ARTIFACTS_REL, s, f));
    const attrs = gitOrDie(['check-attr', '-z', 'filter', 'working-tree-encoding', '--', ...files], made).split('\0');
    for (let i = 0; i + 2 < attrs.length; i += 3) if (!['unspecified', 'unset'].includes(attrs[i + 2])) die(`canvas new: ${attrs[i]} has ${attrs[i + 1]}=${attrs[i + 2]} from the tree's .gitattributes: a canvas's files are committed as written; nothing pushed; remove .worktrees/${branchOf(s)} (git worktree remove)`);
    const push = pushTo(head, b);
    choreRecord(`canvas-${s}`, `canvas ${s}: ${manifest.title}`, manifest.for.filter((x) => typeof x === 'string'));
    if (push.status !== 0) die(`canvas ${s}: committed at ${head} in .worktrees/${branchOf(s)}, but the push failed (${firstLine(push.err) || `exit ${push.status}`}): nothing reached origin. Don't push from that worktree: git there runs this repository's config, hooks and helpers, which canvas doesn't trust. Once origin is reachable, start again: git worktree remove --force .worktrees/${branchOf(s)}, git branch -D ${branchOf(s)}, then canvas new ${s}`);
    return out(`${made}\ncanvas ${s}: ${branchOf(s)} at ${head}, pushed; canvas.json, artifact.json and index.html`);
  }
  if (sub === 'edit') {
    const landed = landedMark(s);
    if (flags.reopen) {
      // merged judged on origin's main, not on what this checkout last fetched (final-9b F2)
      originMain('refusing to reopen a canvas on a stale main');
      const b = branchAt();
      if (!b.tip) die(`no ${branchOf(s)} locally or on origin: canvas edit ${s} opens it from main`);
      if (b.diverged) die(`${branchOf(s)} differs here (${b.local}) and on origin (${b.origin}): bring them together first; canvas edit changed nothing`);
      if (choreTipMerged(`canvas-${s}`, b.tip)) die(`${branchOf(s)} is merged at ${b.tip}: canvas edit ${s} (without --reopen) opens it again from main`);
      if (!landed && fs.existsSync(wt)) die(`canvas ${s} is open for editing already, in .worktrees/${branchOf(s)}`);
      // its PR closed: an open one is under review, and nothing is edited after the commit reviewed
      if (loadSettings().forge === 'git') {
        if (fs.existsSync(path.join(runDir, 'pr', `${branchOf(s)}.md`))) die(`${branchOf(s)}'s PR text is waiting in run/pr/${branchOf(s)}.md: remove it (the PR closed) before canvas edit --reopen ${s}`);
      } else {
        const pr = withoutIsoPin(() => repo('home').gh(['pr', 'list', '--head', branchOf(s), '--state', 'open', '--json', 'url', '--jq', '.[0].url'], { cwd: mainRoot }));
        if (pr === null) die(`canvas edit --reopen: gh couldn't say whether ${branchOf(s)}'s PR is closed; nothing changed`);
        if (pr) die(`${branchOf(s)}'s PR is open (${pr}): it is under review; close it first, or merge it and canvas edit ${s}`);
      }
      pinTreeFilters(b.tip);
      const made = fs.existsSync(wt) ? wt : choreWorktree(`canvas-${s}`, { start: b.tip });
      const head = git(['rev-parse', 'HEAD'], made);
      if (head !== b.tip) die(`.worktrees/${branchOf(s)} is at ${head}, not ${branchOf(s)}'s tip ${b.tip}: bring them together first`);
      try { fs.rmSync(landedFile(s), { force: true }); } catch {}
      if (writer === 'supervisor') appendLog({ type: 'act', class: 'chore-start', what: `canvas ${s}: reopened ${branchOf(s)} at ${b.tip}, its PR closed`, refs: [branchOf(s)], reversible: true }, writer);
      return out(`${made}\ncanvas ${s}: reopened at ${b.tip}, editable again`);
    }
    const at = originMain('refusing to open a canvas on a stale main');
    if (fs.existsSync(wt)) {
      const wtAt = git(['rev-parse', '--verify', '--quiet', 'HEAD^{commit}'], wt);
      if (landed && wtAt && choreTipMerged(`canvas-${s}`, wtAt)) die(`canvas ${s} is merged at ${wtAt}: canvas edit ${s} opens it again once .worktrees/${branchOf(s)} is gone (the tick's tidy removes it, or git worktree remove .worktrees/${branchOf(s)})`);
      die(`.worktrees/${branchOf(s)} is there: canvas ${s} is ${landed ? `landed and waiting to merge (its PR open or closed: canvas edit --reopen ${s} once it is closed)` : 'open for editing already'}`);
    }
    const b = branchAt();
    if (b.diverged) die(`${branchOf(s)} differs here (${b.local}) and on origin (${b.origin}): bring them together first; canvas edit changed nothing`);
    if (b.tip && !choreTipMerged(`canvas-${s}`, b.tip)) die(`${branchOf(s)} at ${b.tip} is not merged: its PR is open or was closed; canvas edit --reopen ${s} reopens it as it stands once its PR is closed`);
    if (!mainHasCanvas()) die(`no canvas ${s} on main: canvas new ${s} makes one`);
    atUrl(at, b);
    pinTreeFilters(at.main);
    // afresh from main (-B), pushed over the merged tip
    const made = choreWorktree(`canvas-${s}`, { start: at.main });
    const head = gitOrDie(['rev-parse', 'HEAD'], made);
    const push = pushTo(head, b);
    try { fs.rmSync(landedFile(s), { force: true }); } catch {}
    if (writer === 'supervisor') appendLog({ type: 'act', class: 'chore-start', what: `canvas ${s}: open for editing, ${branchOf(s)} from main at ${head}`, refs: [branchOf(s)], reversible: true }, writer);
    if (push.status !== 0) die(`canvas ${s}: open in .worktrees/${branchOf(s)} at ${head}, but the push failed (${firstLine(push.err) || `exit ${push.status}`}); the next commit's push carries it`);
    return out(`${made}\ncanvas ${s}: open for editing, ${branchOf(s)} from main at ${head}`);
  }
  // land (kit-1240; design "Landing"): the last commit, built in the scratch repository from the canvas folder as
  // it is on disk, on origin's main read by sha, with that main as its one parent: nothing of the branch's history,
  // and nothing outside the folder, reaches origin. Pushed from the scratch repository over the branch, the PR
  // opened, the canvas marked landed and its worktree moved to the commit. The branch's own history is read first,
  // only to refuse work outside the folder that the squash would otherwise leave behind unseen
  const own = `${ARTIFACTS_REL}/${s}/`;
  const listed = (o) => o.split('\0').filter(Boolean);
  const some = (xs) => `${xs.slice(0, 5).join(', ')}${xs.length > 5 ? ', …' : ''}`;
  const { adm, landPins, wtRun } = worktreeGit();
  // every git read in the worktree fails closed
  const rd = (args) => {
    const r = wtRun(args);
    if (r.status !== 0) die(`canvas land: git ${args[0]} failed (${redactUrl(firstLine(r.err)) || `exit ${r.status}`}); nothing landed`);
    return r.out;
  };
  const at = originMain('refusing to land on a stale main');
  const elsewhere = wtRun(['config', '--get', 'core.worktree']);
  if (elsewhere.status === 0) die(`canvas land: .worktrees/${br} sets core.worktree (${elsewhere.out}): its checkout would be elsewhere; unset it (git -C .worktrees/${br} config --worktree --unset core.worktree). Nothing landed`);
  if (elsewhere.status !== 1) die(`canvas land: git config failed (${redactUrl(firstLine(elsewhere.err)) || `exit ${elsewhere.status}`}); nothing landed`);
  // no remote, url, transport or credential setting that the worktree's git sees and this checkout's doesn't
  // (config.worktree, an includeIf onbranch): trusted() judged this checkout's view alone, and a read there that
  // meets a missing object fetches it from a promisor remote, running that remote's uploadpack (spec-3 F2)
  // (and attr.tree, which from git 2.43 takes attributes from a tree land never reads for filter names: spec-4 F1);
  // each such key's values compared in order, so a last-one-wins value the worktree adds again is seen too
  const view = (r) => {
    if (r.status !== 0) return null;
    const m = new Map();
    for (const e of listed(r.out)) {
      const k = e.split('\n')[0].toLowerCase();
      if (/^(remote|url|extensions|credential|http|protocol|transfer|fetch|uploadpack|submodule|attr)\.|^core\.(sshcommand|gitproxy|askpass)$/.test(k)) m.set(k, [...(m.get(k) ?? []), e.slice(e.indexOf('\n') + 1)]);
    }
    return m;
  };
  // this checkout's view read as the worktree's is (kit-1376; kit-1240 final-14b M2): the caller's own pairs, git -c
  // and GIT_CONFIG dropped here too, land's pins kept, so a caller's pair on a key the repository sets is no
  // difference the worktree's config made
  const mainCfg = () => {
    const r = spawnSync('git', ['config', '-z', '--list'], { cwd: mainRoot, env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_CONFIG(_COUNT|_KEY_\d+|_VALUE_\d+|_PARAMETERS)?$/.test(k))), ...landPins() }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
    return { status: r.status ?? -1, out: (r.stdout ?? '').replace(/\n$/, ''), err: r.stderr || r.error?.message || '' };
  };
  // a merge, cherry-pick, revert or rebase midway in the worktree (final-9b F1): the move keeps its state (only
  // reset --hard clears MERGE_HEAD), so the next commit there would carry it; refused here and again before the swap
  const midway = (tags) => {
    const ops = [['MERGE_HEAD', 'a merge'], ['CHERRY_PICK_HEAD', 'a cherry-pick'], ['REVERT_HEAD', 'a revert'], ['rebase-merge', 'a rebase'], ['rebase-apply', 'a rebase or git am'], ['sequencer', 'a cherry-pick or revert sequence'], ['index.lock', 'a git holding the index (index.lock)']]
      .filter(([f]) => { try { fs.lstatSync(path.join(adm, f)); return true; } catch (e) { return e.code !== 'ENOENT'; } }).map(([, w]) => w);
    const unmerged = [...new Set(tags.filter((l) => l.startsWith('M ')).map((l) => l.slice(2)))];
    return [...new Set(ops), ...(unmerged.length ? [`unmerged ${some(unmerged)}`] : [])].join(', ');
  };
  // no filter runs while the worktree is read (status cleans a changed file to compare it)
  // a .gitattributes git would open and wait on (a FIFO, a socket, a device) in any folder of the worktree: git lists
  // none of them untracked, and its first read there would never return (final-13b F1)
  // and a folder land can't list (kit-1376; kit-1240 final-14b M1), named as a folder: git can still open a
  // .gitattributes in one it can enter, so only the 130 s kill would end that read
  // (one it can't enter either holds nothing git can open: passed over, spec-1 F2)
  const enters = (rel) => { try { fs.accessSync(rel ? path.join(wt, rel) : wt, fs.constants.X_OK); return true; } catch { return false; } };
  const oddAttrs = () => {
    const odd = [];
    const shut = [];
    const walk = (rel) => {
      let es;
      try { es = fs.readdirSync(rel ? path.join(wt, rel) : wt, { withFileTypes: true }); } catch (e) { if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR' && enters(rel)) shut.push(`${rel || '.'}/`); return; }
      for (const e of es) {
        const r = rel ? `${rel}/${e.name}` : e.name;
        if (e.name === '.gitattributes' && (e.isFIFO() || e.isSocket() || e.isCharacterDevice() || e.isBlockDevice())) odd.push(r);
        else if (e.isDirectory() && r !== '.git') walk(r);
      }
    };
    walk('');
    return { odd, shut };
  };
  // and every filter a .gitattributes in the canvas's worktree names, tracked or not (ignored ones too: ls-files
  // --others with no exclude lists them): the worktree's own config (config.worktree, includeIf onbranch) can
  // define one the main checkout never sees, and status and the reset below would run it (spec-1 F1)
  // (read again before the worktree is moved: one written meanwhile, spec-2 F4)
  // a file read as land takes it: no link followed, no FIFO waited on, a regular file alone (final-4b F2)
  const readPlain = (abs) => {
    let fd;
    try { fd = fs.openSync(abs, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK); return fs.fstatSync(fd).isFile() ? fs.readFileSync(fd) : null; } catch { return null; } finally { if (fd !== undefined) fs.closeSync(fd); }
  };
  const pinWorktree = (read = rd) => {
    const wtNames = [];
    for (const f of listed(read(['ls-files', '-z', '--cached', '--others', '--', ':(glob)**/.gitattributes']))) {
      const buf = readPlain(path.join(wt, f));
      if (!buf) continue;
      wtNames.push(...filterNames(buf, `.worktrees/${br}/${f}`));
    }
    pin([...new Set(wtNames)].flatMap((n) => [...['clean', 'smudge', 'process'].map((x) => [`filter.${n}.${x}`, '']), [`filter.${n}.required`, 'false']]));
  };
  // a path origin's main added since the branch left it, outside the folder: the move after the push writes it, and
  // reset --hard takes whatever untracked file or folder is there, an ignored one included, which no status read
  // lists (final-3b F1); a path under a tracked file main removes is the reset's to replace
  const inWayOf = (ns) => {
    const f = listed(ns);
    const added = [];
    const gone = new Set();
    for (let i = 0; i + 1 < f.length; i += 2) { if (f[i] === 'A') added.push(f[i + 1]); else if (f[i] === 'D') gone.add(f[i + 1]); }
    // the folder's own path or one above it is refused later, where the tree built would change it (C9d)
    return added.filter((p) => !p.startsWith(own) && !own.startsWith(`${p}/`)).filter((p) => {
      const parts = p.split('/');
      for (let i = 1; i <= parts.length; i++) {
        const rel = parts.slice(0, i).join('/');
        let st;
        try { st = fs.lstatSync(path.join(wt, rel)); } catch { return false; }
        if (i === parts.length) return true;
        if (!st.isDirectory()) return !gone.has(rel);
      }
      return false;
    });
  };
  let head = null;
  // everything land refuses in the worktree and the branch, read afresh: origin's branch as judged
  const judge = () => {
    // a shallow cut made while the session was saving (spec: every check again on what will land)
    if (fs.existsSync(path.join(commonDir, 'shallow'))) die(`${path.join(commonDir, 'shallow')} is there: a shallow repository cuts history short, so canvas land can't read all that ${branchOf(s)} carries; git fetch --unshallow first; nothing landed`);
    const mainView = view(mainCfg());
    const wtView = view(wtRun(['config', '-z', '--list']));
    if (!mainView || !wtView) die('canvas land: git config --list failed; nothing landed');
    const onlyWt = [...wtView.keys()].filter((k) => JSON.stringify(wtView.get(k)) !== JSON.stringify(mainView.get(k)));
    if (onlyWt.length) die(`canvas land: .worktrees/${br}'s own config sets ${some(onlyWt.map(shown))}, which this checkout's doesn't: a read there could follow it; unset it (git -C .worktrees/${br} config --worktree --unset <key>). Nothing landed`);
    head = rd(['rev-parse', '--verify', 'HEAD^{commit}']);
    const midwayAt = midway(listed(rd(['ls-files', '-v', '-z'])));
    if (midwayAt) die(`canvas land: .worktrees/${br} is midway (${midwayAt}): finish or abort it there first (git -C .worktrees/${br} merge --abort, cherry-pick --abort, revert --abort, rebase --abort or am --abort; a sequence of picks ends with cherry-pick --quit; a stale index.lock, once no git runs there, is removed); nothing landed`);
    const oddAt = oddAttrs();
    if (oddAt.odd.length) die(`canvas land: .worktrees/${br} holds ${some(oddAt.odd)}, not a regular file: git opens every .gitattributes and would wait on it for good; remove it. Nothing landed`);
    if (oddAt.shut.length) die(`canvas land: .worktrees/${br} holds ${some(oddAt.shut)}, a folder land can't list: git can still open a .gitattributes in it and might wait on it for good, and land can't look; make it listable (chmod u+r) or move it out. Nothing landed`);
    pinTreeFilters(head);
    pinWorktree();
    if (!draftDirOk(wt, s)) die(`canvas land: ${own.slice(0, -1)} in .worktrees/${br} is a link or not a folder, or a link is on its path; a canvas lands its own folder alone. Nothing landed`);
    const onRef = wtRun(['symbolic-ref', '-q', 'HEAD']);
    if (onRef.status !== 0 && onRef.status !== 1) die(`canvas land: git symbolic-ref failed (${redactUrl(firstLine(onRef.err)) || `exit ${onRef.status}`}); nothing landed`);
    const onBranch = onRef.status === 0 ? onRef.out.trim() : null;
    if (onBranch !== `refs/heads/${br}`) die(`canvas land: .worktrees/${br} is on ${onBranch ? onBranch.replace(/^refs\/heads\//, '') : 'a detached HEAD'}, not ${br}: land judges and moves ${br} alone; check it out there first. Nothing landed`);
    const b = branchAt();
    if (b.diverged) die(`${br} differs here (${b.local}) and on origin (${b.origin}): bring them together first (if a land stopped after its push, origin's ${b.origin} is that landing: git -C .worktrees/${br} reset --hard ${b.origin} once you have kept what you need of the folder); nothing landed`);
    if (b.origin && b.origin !== head && ancestorOf(b.origin, head) !== true && !choreTipMerged(`canvas-${s}`, b.origin)) die(`canvas land: ${br} on origin is at ${b.origin} and has commits this head (${head}) lacks: bring them in first (git -C .worktrees/${br} merge --ff-only ${b.origin}); nothing landed`);
    const dropped = choreTipMerged(`canvas-${s}`, head) ? null : choreDropHolding(`canvas-${s}`, head);
    if (dropped) die(`canvas land: ${choreDropWords(`canvas-${s}`, head, dropped, true)}; nothing landed`);
    // the worktree and the branch's history, as git keeps them (replace refs off, above; a grafts file refused by
    // trusted(), a shallow cut before anything was made): any path outside the folder, uncommitted (each side of a
    // rename), changed since the branch left main, or touched by any commit since origin's main, a root commit's
    // own files included whatever log.showRoot says
    const fork = rd(['merge-base', at.main, head]);
    const stray = [...new Set([
      ...listed(rd(['status', '--porcelain', '-z', '--untracked-files=all', '--no-renames', '--ignore-submodules=all'])).map((l) => l.slice(3)),
      ...listed(rd(['diff', '--name-only', '-z', '--no-renames', fork, head])),
      ...listed(rd(['log', '-z', '--no-show-signature', '--root', '--format=', '--name-only', '--no-renames', '--cc', `${at.main}..${head}`])).map((f) => f.replace(/^\n+/, '')),
    ])].filter((f) => f && !f.startsWith(own));
    if (stray.length) die(`canvas land: .worktrees/${br} has changes outside ${own}: ${some(stray)}; a canvas lands its own folder alone. Nothing landed`);
    // an entry outside the folder marked skip-worktree or assume-unchanged hides its file's edit from status, and the
    // move after the push would reset that edit away (final-2 F1)
    const tagged = listed(rd(['ls-files', '-v', '-z']));
    const masked = tagged.filter((l) => /^(?:[a-z]|S) /.test(l)).map((l) => l.slice(2)).filter((f) => !f.startsWith(own));
    // a file in the folder marked skip-worktree and not on disk (a sparse checkout): whether it was removed can't be
    // told, and landing the disk would drop it unseen (final-4b F3)
    const unseen = tagged.filter((l) => /^[Ss] /.test(l)).map((l) => l.slice(2)).filter((f) => f.startsWith(own)).filter((f) => { try { fs.lstatSync(path.join(wt, f)); return false; } catch { return true; } });
    if (unseen.length) die(`canvas land: ${some(unseen)} in .worktrees/${br} ${unseen.length === 1 ? 'is' : 'are'} marked skip-worktree and not on disk (a sparse checkout?), so land can't tell whether ${unseen.length === 1 ? 'it was' : 'they were'} removed: check ${unseen.length === 1 ? 'it' : 'them'} out (git -C .worktrees/${br} update-index --no-skip-worktree -- <path>, then git -C .worktrees/${br} checkout -- <path>), or remove ${unseen.length === 1 ? 'it' : 'them'} with git rm. Nothing landed`);
    const inWay = inWayOf(rd(['diff-tree', '-r', '-z', '--name-status', '--no-renames', head, at.main]));
    const folderAt = (p) => { try { return fs.lstatSync(path.join(wt, p)).isDirectory(); } catch { return false; } };
    if (inWay.length) die(`canvas land: .worktrees/${br} holds ${some(inWay.map((p) => (folderAt(p) ? `${p} (a folder)` : p)))} where origin's main has added a file since the branch left it, and the move after landing would overwrite it (an untracked or ignored file, or a folder, tracked or not). Move it aside, or bring origin's main in first (git -C .worktrees/${br} fetch origin main, then merge FETCH_HEAD there). Nothing landed`);
    if (masked.length) die(`canvas land: .worktrees/${br} marks ${some(masked)} skip-worktree or assume-unchanged, outside ${own}: git status can't show an edit there, and land would reset it away. Clear the marks (git -C .worktrees/${br} update-index --no-skip-worktree --no-assume-unchanged -- <path>, one flag at a time) and look. Nothing landed`);
    // the folder replaces main's whole: a change main made to it since the branch left is brought in first, never
    // reverted unseen
    if (ancestorOf(at.main, head) !== true) {
      const mainMoved = listed(rd(['diff', '--name-only', '-z', '--no-renames', fork, at.main, '--', own]));
      if (mainMoved.length) die(`canvas land: main changed ${own} since ${br} left it (${some(mainMoved)}): bring main in first (git -C .worktrees/${br} merge ${at.main}); nothing landed`);
    }
    return b;
  };
  let b = judge();
  // marked from here, so nothing is taken after the commit reviewed; made exclusively, so a second land at once is
  // refused; taken away again on any refusal until the push has landed
  fs.mkdirSync(path.dirname(landedFile(s)), { recursive: true });
  try { fs.writeFileSync(landedFile(s), `${JSON.stringify({ at: nowIso(), head: null })}\n`, { flag: 'wx' }); } catch (e) { die(e.code === 'EEXIST' ? `canvas ${s} is being landed by another canvas land; nothing landed` : `canvas land: couldn't write ${path.relative(mainRoot, landedFile(s))} (${e.code ?? e.message}); nothing landed`); }
  let marked = false;
  // and kept once the push has landed, whatever stops land after it: land again then refuses, naming the file
  let pushed = false;
  process.once('exit', () => { if (!marked && !pushed) { try { fs.rmSync(landedFile(s), { force: true }); } catch {} } });
  // the open session closed, its last edits written and committed: every check is made
  // again on the head and worktree that will land, as anything put there meanwhile was never judged
  const closed = await askSession('land');
  if (closed?.error) die(`canvas land: ${closed.error}; nothing landed`);
  // held edits that are what canvas.json has are in the landing; any others would be left behind
  const heldDoc = readText(heldFile) === null ? null : (() => { try { return JSON.stringify(JSON.parse(readText(heldFile)).doc, null, 2); } catch { return ''; } })();
  if (heldDoc !== null && heldDoc !== readText(path.join(folderIn(wt, s), 'canvas.json'))?.trim()) die(`canvas land: edits kept in run/canvas/${s}.held are not in .worktrees/${br} yet: start the dashboard, which writes them, then land again. Nothing landed`);
  // a file a save was making when its process died
  if (draftDirOk(wt, s)) for (const f of fs.readdirSync(folderIn(wt, s))) if (/^\.canvas-[0-9a-f]{16}\.tmp$/.test(f)) try { fs.rmSync(path.join(folderIn(wt, s), f), { force: true }); } catch {} // anything else by that name: judge refuses it
  const now = rd(['rev-parse', '--verify', 'HEAD^{commit}']);
  if (live || closed || now !== head) b = judge();
  // the folder from disk, never the index: each plain file copied into the scratch folder (read without
  // following a link), the page made there, and the copy checked
  const dir = folderIn(wt, s);
  // opened without following a link and without blocking (a FIFO), and taken only if it is a regular file
  const entries = diskEntries(dir);
  const odd = entries.filter((e) => e.mode !== '100644').map((e) => `${own}${e.path}`);
  if (odd.length) die(`canvas land: ${some(odd)} ${odd.length === 1 ? 'is' : 'are'} not a plain file (a link, or a folder whose name starts with a dot); a canvas lands plain files alone. Nothing landed`);
  const stage = path.join(iso.dir, 'land');
  const taken = new Map();
  for (const e of entries) {
    const buf = readPlain(e.abs);
    if (buf === null) die(`canvas land: couldn't read ${own}${e.path} as a plain file; nothing landed`);
    taken.set(e.path, buf);
    fs.mkdirSync(path.dirname(path.join(stage, e.path)), { recursive: true });
    fs.writeFileSync(path.join(stage, e.path), buf);
  }
  fs.mkdirSync(stage, { recursive: true });
  const p = problems(stage, s);
  if (p.html !== null) fs.writeFileSync(path.join(stage, 'index.html'), p.html);
  const a = artifactProblems(s, diskEntries(stage));
  const errs = [...p.errors, ...a.errors];
  if (errs.length) die(`canvas land: ${errs.join('; ')}; nothing landed`);
  // the files land makes in the folder (index.html, the static page): the move writes them, as the disk lacks them
  const landMade = diskEntries(stage).filter((e) => { const t = taken.get(e.path); return !t || !fs.readFileSync(e.abs).equals(t); }).map((e) => `${own}${e.path}`);
  // the tree, in the scratch repository with an index of its own: origin's main, its folder taken out and the
  // copy put in, each file hashed as it is (no filter)
  const idx = { GIT_INDEX_FILE: path.join(iso.dir, 'land.index') };
  const blobs = diskEntries(stage).map((e) => `100644 ${iso.must(['hash-object', '-w', '--no-filters', '--stdin'], { input: fs.readFileSync(e.abs) })}\t${own}${e.path}`);
  iso.must(['read-tree', at.main], { extra: idx });
  const onMain = listed(iso.must(['ls-tree', '-r', '-z', '--name-only', at.main, '--', own]));
  iso.must(['update-index', '-z', '--index-info'], { extra: idx, input: [...onMain.map((f) => `0 ${'0'.repeat(at.main.length)}\t${f}`), ...blobs].map((x) => `${x}\0`).join('') });
  const tree = iso.must(['write-tree'], { extra: idx });
  // main's tree with the folder alone changed: a file or link main holds on the folder's path would be replaced
  const beyond = listed(iso.must(['diff-tree', '-r', '-z', '--no-renames', '--name-only', at.main, tree])).filter((f) => !f.startsWith(own));
  if (beyond.length) die(`canvas land: the commit built would change ${some(beyond)}, outside ${own} (main holds a file or link on the folder's path?); nothing landed`);
  if (tree === iso.must(['rev-parse', `${at.main}^{tree}`])) die(`canvas land: nothing to land: ${own} in .worktrees/${br} is as origin's main has it; edit the canvas first`);
  // origin's branch holding this very tree on this main already (a landing whose mark was removed by hand): a
  // commit pushed again would move the PR's head for nothing (final-1b F2)
  if (b.origin && iso.must(['rev-parse', `${b.origin}^{tree}`]) === tree && iso.must(['rev-list', '--parents', '-n', '1', b.origin]).split(' ').slice(1).join(' ') === at.main) die(`canvas land: nothing new to land: origin's ${br} at ${b.origin} is this folder on origin's main already; nothing landed`);
  // one commit on origin's main, as you, carrying each Edited-by trailer of the branch's commits (design line 208:
  // the session names each person who edited), so the squash keeps who edited it
  const who = Object.fromEntries(['name', 'email'].map((k) => [k, git(['config', `user.${k}`], mainRoot)]));
  if (!who.name || !who.email) die('canvas land commits as you: git config user.name and user.email are needed; nothing landed');
  // as canvas save names them: the name, or the id with none; a malformed entry is left out
  const unnamed = (() => { try { return JSON.parse(fs.readFileSync(editorsFile, 'utf8')).filter((e) => Array.isArray(e) && e.length === 2 && e.every((x) => typeof x === 'string')).map(([id, name]) => name.trim() || id); } catch { return []; } })();
  const editors = [...new Set([...unnamed, ...listed(rd(['log', '-z', '--no-show-signature', '--format=%(trailers:key=Edited-by,valueonly,separator=%x00)', `${at.main}..${head}`]))].map((x) => x.replace(/[\p{Cc}\u2028\u2029]/gu, ' ').trim()))].filter(Boolean);
  const title = flagStr('title') ?? `canvas ${s}`;
  const commit = iso.must(['commit-tree', tree, '-p', at.main, '-m', `${br}: ${title}${editors.length ? `\n\n${editors.map((x) => `Edited-by: ${x}`).join('\n')}` : ''}`], { extra: { GIT_AUTHOR_NAME: who.name, GIT_AUTHOR_EMAIL: who.email, GIT_COMMITTER_NAME: who.name, GIT_COMMITTER_EMAIL: who.email } });
  // the folder on disk still what was taken (the page aside, which land makes): an edit meanwhile is not in the commit
  const kept = [...taken.keys()].filter((k) => k !== 'index.html');
  const asTaken = () => {
    const now = draftDirOk(wt, s) ? diskEntries(dir).filter((e) => e.path !== 'index.html') : null;
    return !!now && now.length === kept.length && now.every((e) => taken.has(e.path) && e.mode === '100644' && (readPlain(e.abs)?.equals(taken.get(e.path)) ?? false));
  };
  if (!asTaken()) die(`canvas land: ${own} in .worktrees/${br} changed while land read it; nothing landed: land it again`);
  atUrl(at, b);
  const push = pushTo(commit, b);
  if (push.status !== 0) die(`canvas land: the push failed (${firstLine(push.err) || `exit ${push.status}`}); nothing landed, and .worktrees/${br} is as it was`);
  pushed = true;
  // from here a refusal in any words (shared code's included) is said again as what it is: landed, not moved
  let settled = false;
  let advised = false;
  process.once('exit', (code) => { if (code !== 0 && !settled) { try { process.stderr.write(`canvas ${s}: ${commit} is pushed to ${br}${marked ? ' and marked landed' : `, but ${path.relative(mainRoot, landedFile(s))} still says head null`}; .worktrees/${br}: ${advised ? 'as said above' : `was not moved to it: git -C .worktrees/${br} reset --hard ${commit} moves it`}\n`); } catch {} } });
  // gh from the main checkout (never the canvas's worktree), the scratch redirect taken out (withoutIsoPin)
  const pr = withoutIsoPin(() => openPr(mainRoot, br, `${br}: ${title}`, title));
  fs.writeFileSync(landedFile(s), `${JSON.stringify({ at: nowIso(), head: commit })}\n`);
  marked = true;
  for (const f of [editorsFile, heldFile]) fs.rmSync(f, { force: true });
  out(`pushed ${br}${pr ? `: ${pr}` : ' (no PR opened: open it by hand)'}`);
  // the worktree moved to the landed commit (its folder holds that content already), so edit, --reopen and the
  // tidy read the commit under review: fetched from the scratch repository by sha, checked out under the filter pin
  trusted(`landed at ${commit}, but left .worktrees/${br} where it was: git -C .worktrees/${br} reset --hard ${commit} moves it`);
  // the main checkout fetches the landed commit and pins the filters its tree names; then, last of all and right
  // before the move, the worktree is read again, every read before any write (final-6 F1, F2; final-6b F1-F3): a
  // save, an edit or a commit there while land pushed, opened the PR or fetched is seen, and the worktree is left
  // where it is, its marks too
  const fetched = gitRun(['fetch', '--quiet', '--no-tags', '--no-write-fetch-head', '--refmap=', 'origin', commit], mainRoot);
  if (fetched.status !== 0) advised = true;
  if (fetched.status !== 0) die(`canvas ${s}: landed at ${commit}, but .worktrees/${br} couldn't be moved to it (${redactUrl(firstLine(fetched.err)) || `exit ${fetched.status}`}): git -C .worktrees/${br} reset --hard ${commit} moves it, once nothing else writes there`);
  pinTreeFilters(commit);
  const left = (why, then = `once that is cleared, git -C .worktrees/${br} reset --hard ${commit} moves it`) => { advised = true; die(`canvas ${s}: landed at ${commit}, but .worktrees/${br} ${why}, so it is left where it was${then ? `: ${then}` : ''}`); };
  const again = (args) => { const r = wtRun(args); if (r.status !== 0) left(`couldn't be read again (git ${args.find((a) => !a.startsWith('-'))} failed: ${redactUrl(firstLine(r.err)) || `exit ${r.status}`})`); return r.out; };
  // its own config: no remote, url, attr or transport key this checkout's doesn't set, written since the read
  // (an attr.tree there would name filters the pins never saw; final-6b F3)
  const mainNow = view(mainCfg());
  const wtNow = view(wtRun(['config', '-z', '--list']));
  if (!mainNow || !wtNow) left("couldn't be read again (git config --list failed)");
  const onlyNow = [...wtNow.keys()].filter((k) => JSON.stringify(wtNow.get(k)) !== JSON.stringify(mainNow.get(k)));
  if (onlyNow.length) left(`now sets ${some(onlyNow.map(shown))} in its own config, which this checkout's doesn't`, `unset it (git -C .worktrees/${br} config --worktree --unset <key>), then git -C .worktrees/${br} reset --hard ${commit}`);
  // the canvas's branch at the head land read: a commit or a checkout there since is left, and the reset never
  // moves another branch or drops a commit (final-5b F1)
  const onNow = wtRun(['symbolic-ref', '-q', 'HEAD']);
  if (onNow.status !== 0 && onNow.status !== 1) left(`couldn't be read again (git symbolic-ref failed: ${redactUrl(firstLine(onNow.err)) || `exit ${onNow.status}`})`);
  const tipNow = again(['rev-parse', '--verify', '-q', 'HEAD^{commit}']).trim();
  if (onNow.status !== 0 || onNow.out.trim() !== `refs/heads/${br}` || tipNow !== head) left(`is now ${onNow.status === 0 ? `on ${onNow.out.trim().replace(/^refs\/heads\//, '')}` : 'detached'} at ${tipNow}, not ${br} at ${head} as land read it`, `keep what was made there, then git -C .worktrees/${br} checkout ${br} and git -C .worktrees/${br} reset --hard ${commit}`);
  // the filters a .gitattributes there names, read again; then nothing written since land read it: the folder as
  // taken (a session's save), and nothing else changed (an edit, a staged file; spec-1 F8)
  // a .gitattributes git would wait on, or a folder land can't list, put there since: looked for before the reads
  // again too (kit-1376), since with no optional lock a status there reads every racily clean file's attributes
  const oddLeft = () => {
    const o = oddAttrs();
    if (o.odd.length) left(`now holds ${some(o.odd)}, not a regular file (git would wait on it for good)`, `remove it, then git -C .worktrees/${br} reset --hard ${commit}`);
    if (o.shut.length) left(`now holds ${some(o.shut)}, a folder land can't list (git might wait on a .gitattributes there for good)`, `make it listable or move it out, then git -C .worktrees/${br} reset --hard ${commit}`);
  };
  oddLeft();
  pinWorktree(again);
  const since = again(['status', '--porcelain', '-z', '--untracked-files=all', '--no-renames', '--ignore-submodules=all']);
  if (!asTaken()) left(`changed after land read it (${own} is not as landed: a save since?)`, `keep the save, then git -C .worktrees/${br} reset --hard ${commit}`);
  const changed = listed(since).map((l) => l.slice(3)).filter((f) => !f.startsWith(own));
  if (changed.length) left(`changed after land read it (${some(changed)})`, `keep or drop those changes, then git -C .worktrees/${br} reset --hard ${commit}`);
  // an entry marked assume-unchanged or skip-worktree outside the folder, set since: its file's edit is left
  const tagsNow = listed(again(['ls-files', '-v', '-z']));
  const midwayNow = midway(tagsNow);
  if (midwayNow) left(`is now midway (${midwayNow})`, `finish or abort it there, then git -C .worktrees/${br} reset --hard ${commit}`);
  const flagged = tagsNow.filter((l) => l[0] !== 'H').map((l) => l.slice(2));
  const outside = flagged.filter((f) => !f.startsWith(own));
  if (outside.length) left(`now marks ${some(outside)} outside ${own}`, `clear the marks, keep or drop the edits there, then git -C .worktrees/${br} reset --hard ${commit}`);
  // a file put since where the move writes one
  const ahead = again(['diff-tree', '-r', '-z', '--name-status', '--no-renames', head, commit]);
  const lateWay = inWayOf(ahead);
  if (lateWay.length) left(`now holds ${some(lateWay)} where the landed commit has a file`, `move it aside, then git -C .worktrees/${br} reset --hard ${commit}`);
  // the move, compare-and-swap (final-7 F1): the branch goes from the head land read to the landed commit only if
  // no commit came since, whenever it came; then the index takes the commit's tree, and on disk land writes only
  // what origin's main changed outside the folder (the folder on disk is the commit's already), so a save in the
  // folder at any moment is kept, a change against the landed commit
  const mainMade = [];
  const mainTook = [];
  for (let i = 0, f = listed(ahead); i + 1 < f.length; i += 2) if (!f[i + 1].startsWith(own)) (f[i] === 'D' ? mainTook : mainMade).push(f[i + 1]);
  // what origin's main changed outside the folder, the move writes: one of those files edited since the reads is
  // left, and the worktree with it, as git reset --keep would (final-7b F1)
  const mains = new Set([...mainMade, ...mainTook]);
  // against the head land read, index and disk both: a staged edit counts as one (final-11b F1)
  const touched = mains.size ? listed(again(['--literal-pathspecs', 'diff-index', '--name-only', '-z', head])).filter((f) => mains.has(f)) : [];
  if (touched.length) left(`changed after land read it (${some(touched)})`, `keep or drop those changes, then git -C .worktrees/${br} reset --hard ${commit}`);
  oddLeft();
  const cas = wtRun(['update-ref', '-m', `canvas land: ${commit}`, `refs/heads/${br}`, commit, head]);
  if (cas.status !== 0) {
    const t = wtRun(['rev-parse', '--verify', '-q', `refs/heads/${br}`]);
    // the branch still where land read it: the update itself failed (a stale ref lock, say), said as git says it (final-11 F3)
    if (t.status === 0 && t.out.trim() === head) left(`couldn't be moved: git update-ref failed (${redactUrl(firstLine(cas.err)) || `exit ${cas.status}`})`, `clear what stops it (a stale lock: ${path.join(path.relative(mainRoot, commonDir), 'refs', 'heads', `${br}.lock`)}, once no git runs there), then git -C .worktrees/${br} reset --hard ${commit}`);
    left(`is now on ${br} at ${t.status === 0 ? t.out.trim() : 'a commit git could not read'}, not ${br} at ${head} as land read it`, `keep what was made there, then git -C .worktrees/${br} reset --hard ${commit}`);
  }
  const onAfter = wtRun(['symbolic-ref', '-q', 'HEAD']);
  if (onAfter.status !== 0 || onAfter.out.trim() !== `refs/heads/${br}`) advised = true;
  if (onAfter.status !== 0 || onAfter.out.trim() !== `refs/heads/${br}`) die(`canvas ${s}: landed at ${commit} and ${br} moved to it, but .worktrees/${br} is now ${onAfter.status === 0 ? `on ${onAfter.out.trim().replace(/^refs\/heads\//, '')}` : 'detached'}, so its files are left as they were: git -C .worktrees/${br} checkout ${br} takes the landed commit there`);
  // the folder's marks go (they would stop the files' update; the folder's files are the commit's): one mark a
  // call, as given both, update-index keeps only the last (probes/probe2.sh)
  const noSkip = flagged.length ? wtRun(['update-index', '--no-skip-worktree', '--', ...flagged]) : { status: 0 };
  const unflagged = noSkip.status === 0 && flagged.length ? wtRun(['update-index', '--no-assume-unchanged', '--', ...flagged]) : noSkip;
  const indexed = unflagged.status === 0 ? wtRun(['read-tree', '--reset', commit]) : unflagged;
  const writes = [...mainMade, ...landMade];
  const moved = indexed.status === 0 && writes.length ? wtRun(['checkout-index', '-f', '-u', '-z', '--stdin'], writes.map((f) => `${f}\0`).join('')) : indexed;
  const stuck = [];
  // a path main deleted that is now a folder main added under (a file replaced by a folder) is written already; one
  // under a link (a folder swapped for one since diff-files read it) is not removed, but named (final-10 F2, 10b 3, 5)
  const linked = (p) => { const parts = p.split('/'); for (let i = 1; i < parts.length; i++) { try { if (fs.lstatSync(path.join(wt, ...parts.slice(0, i))).isSymbolicLink()) return true; } catch { return false; } } return false; };
  if (moved.status === 0) for (const p of mainTook) {
    if (mainMade.some((f) => f.startsWith(`${p}/`))) continue;
    if (linked(p)) { stuck.push(p); continue; }
    try { fs.rmSync(path.join(wt, p), { force: true }); } catch { stuck.push(p); continue; }
    for (let d = path.dirname(p); d !== '.'; d = path.dirname(d)) { try { fs.rmdirSync(path.join(wt, d)); } catch { break; } }
  }
  if (moved.status !== 0) advised = true;
  if (moved.status !== 0) die(`canvas ${s}: landed at ${commit} and ${br} moved to it, but .worktrees/${br}'s index and files did not follow (${redactUrl(firstLine(moved.err)) || `exit ${moved.status}`}): its index may still be ${head}'s, so git status there shows the landed change reversed. To bring them in and keep a save in ${own}: git -C .worktrees/${br} read-tree --reset ${commit}, then git -C .worktrees/${br} checkout -- . ':(exclude)${own.replace(/\/$/, '')}'${mainTook.length ? `, then remove ${some(mainTook)}, which main deleted` : ''}`);
  // HEAD read once more, after the index moved (final-9 M1): a commit made between the swap and read-tree would
  // leave the index on the landed tree under a head that is not
  const onEnd = wtRun(['symbolic-ref', '-q', 'HEAD']);
  const tipEnd = wtRun(['rev-parse', '--verify', '-q', 'HEAD']);
  if (onEnd.status !== 0 || onEnd.out.trim() !== `refs/heads/${br}` || tipEnd.out.trim() !== commit) advised = true;
  if (onEnd.status !== 0 || onEnd.out.trim() !== `refs/heads/${br}` || tipEnd.out.trim() !== commit) die(`canvas ${s}: landed at ${commit} and .worktrees/${br}'s files moved to it, but its head is now ${onEnd.status === 0 ? onEnd.out.trim().replace(/^refs\/heads\//, '') : 'detached'} at ${tipEnd.status === 0 ? tipEnd.out.trim() : 'a commit git could not read'}, a commit made during the move, and its index holds the landed tree: git -C .worktrees/${br} read-tree --reset HEAD puts the index back on that head`);
  settled = true;
  return out(`canvas ${s}: landed at ${commit}; read-only until merged (merge --chore canvas-${s}), then canvas edit ${s} opens it again${stuck.length ? `. Main deleted ${some(stuck)}, which land couldn't remove from .worktrees/${br}: remove it there` : ''}`);
}
export function cmdArtifacts() {
  setGitReadCache((new Map()));
  const all = allArtifacts();
  if (flags.json) return json(all);
  if (!all.length) return out('no artifacts');
  for (const a of all) out(`${a.slug} [${a.at === 'main' ? 'landed' : `draft in ${a.at}`}] ${a.archived ? '[archived] ' : ''}${a.error ? `(broken: ${a.error})` : quoteData(a.title)}${a.for.length ? ` for ${a.for.join(', ')}` : ''}`);
}
// The starter page: the dashboard's light and dark tokens copied inline, since an artifact can't
// load the dashboard's files.
export const escHtml = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]);
export const artifactStarter = (title) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escHtml(title)}</title>
<style>
  :root { color-scheme: light dark; --bg: #fafafa; --surface: #ffffff; --fg: #171717; --fg-2: #666666; --muted: #8f8f8f; --line: #ebebeb; --blue: #0070f3;
    --sans: ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif; --mono: ui-monospace, SFMono-Regular, Menlo, monospace; }
  @media (prefers-color-scheme: dark) { :root { --bg: #000000; --surface: #0a0a0a; --fg: #ededed; --fg-2: #a1a1a1; --muted: #7d7d7d; --line: #1f1f1f; --blue: #52a8ff; } }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 32px; background: var(--bg); color: var(--fg); font: 15px/1.5 var(--sans); }
</style>
</head>
<body>
<h1>${escHtml(title)}</h1>
<!-- An artifact shows an idea. It loads its own files, and libraries pinned to an exact version (name@x.y.z) from cdnjs.cloudflare.com, cdn.jsdelivr.net or unpkg.com; nothing else. Never put owner data or secrets in it. -->
</body>
</html>
`;

// The JSON schema keywords schemaErrors checks; anything else in a result schema would be ignored
// silently, so review check refuses it.
export const SCHEMA_CHECKED = ['type', 'enum', 'const', 'pattern', 'minLength', 'maxLength', 'minimum', 'maximum', 'minItems', 'maxItems', 'uniqueItems', 'items', 'properties', 'required', 'additionalProperties'];
export const SCHEMA_NOTES = ['description', 'title', '$schema', '$id', '$comment', 'examples', 'default'];
export function schemaSubsetErrors(s, where) {
  if (!s || typeof s !== 'object' || Array.isArray(s)) return [`${where} is not a schema object`];
  const errs = [];
  for (const k of Object.keys(s)) if (!SCHEMA_CHECKED.includes(k) && !SCHEMA_NOTES.includes(k)) errs.push(`${where}.${k}: not a keyword the kit checks (${SCHEMA_CHECKED.join(', ')})`);
  for (const t of asList(s.type)) if (!['object', 'array', 'string', 'number', 'integer', 'boolean', 'null'].includes(t)) errs.push(`${where}.type: "${t}" is not a JSON type`);
  if (s.pattern !== undefined) {
    if (typeof s.pattern !== 'string') errs.push(`${where}.pattern is a string`);
    else try { new RegExp(s.pattern); } catch (e) { errs.push(`${where}.pattern: ${e.message}`); }
  }
  for (const k of ['minLength', 'maxLength', 'minimum', 'maximum', 'minItems', 'maxItems']) if (s[k] !== undefined && typeof s[k] !== 'number') errs.push(`${where}.${k} is a number`);
  if (s.enum !== undefined && !Array.isArray(s.enum)) errs.push(`${where}.enum is an array`);
  if (s.required !== undefined && !(Array.isArray(s.required) && s.required.every((x) => typeof x === 'string'))) errs.push(`${where}.required is an array of names`);
  if (s.additionalProperties !== undefined && typeof s.additionalProperties !== 'boolean') errs.push(`${where}.additionalProperties is true or false (a schema there is not checked)`);
  if (s.items !== undefined) errs.push(...schemaSubsetErrors(s.items, `${where}.items`));
  if (s.properties !== undefined) {
    if (!s.properties || typeof s.properties !== 'object' || Array.isArray(s.properties)) errs.push(`${where}.properties is an object of schemas`);
    else for (const [k, v] of Object.entries(s.properties)) errs.push(...schemaSubsetErrors(v, `${where}.properties.${k}`));
  }
  return errs;
}

// A review's data: an object; rows (if any) with unique string ids and object proposals; options
// (if any) as lists with unique ids. How rows relate to options is the page's business: a value
// may name any number of options and an option may sit on any number of rows.
export function reviewDataCheck(data) {
  const errs = [];
  let rows = 0, proposals = 0;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { errs: ['is not a JSON object'], rows, proposals };
  if (data.rows !== undefined) {
    if (!Array.isArray(data.rows)) errs.push('rows is not an array');
    else {
      rows = data.rows.length;
      if (rows > REVIEW_ROWS_MAX) errs.push(`has ${rows} rows; at most ${REVIEW_ROWS_MAX}`);
      const seen = new Set();
      data.rows.forEach((r, i) => {
        if (!r || typeof r !== 'object' || Array.isArray(r)) return void errs.push(`rows[${i}] is not an object`);
        if (typeof r.id !== 'string' || !r.id) errs.push(`rows[${i}] has no string id`);
        else if (seen.has(r.id)) errs.push(`rows[${i}]: id "${r.id}" is repeated`);
        else seen.add(r.id);
        if (r.proposal === undefined) return;
        if (!r.proposal || typeof r.proposal !== 'object' || Array.isArray(r.proposal)) errs.push(`rows[${i}].proposal is an object of values, like a result row's values`);
        else proposals++;
      });
    }
  }
  if (data.options !== undefined) {
    if (!data.options || typeof data.options !== 'object' || Array.isArray(data.options)) errs.push('options is an object of option lists');
    else for (const [k, list] of Object.entries(data.options)) {
      if (!Array.isArray(list)) { errs.push(`options.${k} is not an array`); continue; }
      if (list.length > REVIEW_ROWS_MAX) errs.push(`options.${k} has ${list.length} options; at most ${REVIEW_ROWS_MAX}`);
      const seen = new Set();
      list.forEach((o, i) => {
        const oid = o && typeof o === 'object' ? o.id : o;
        if (typeof oid !== 'string' && typeof oid !== 'number') errs.push(`options.${k}[${i}] has no id`);
        else if (seen.has(oid)) errs.push(`options.${k}[${i}]: id "${oid}" is repeated`);
        else seen.add(oid);
      });
    }
  }
  return { errs, rows, proposals };
}

// Where a page may load from or point at: relative paths inside its own folder, data: and blob:
// URLs, and committed files through /api/file. Anything else would be refused by the dashboard's
// CSP anyway; this says so before the owner sees a broken page.
export function reviewTargetOk(raw) {
  const v = raw.replace(/[\u0000- \u007f]/g, '');
  if (v === '' || v.startsWith('#') || /^(data|blob):/i.test(v)) return true;
  if (/^\/api\/file\?/.test(v)) return !v.includes('..');
  if (/^[a-z][a-z0-9+.-]*:/i.test(v) || v.startsWith('/') || v.startsWith('\\')) return false;
  return !v.split(/[?#]/)[0].split(/[\\/]/).includes('..');
}
// The static checks on a review page and its files: { errors, warnings } as "file:line: text",
// plus the data's counts. `files` is { page: { name, buf }, data?, schema? }.
export function reviewChecks(files) {
  const errors = [], warnings = [];
  let rows = 0, proposals = 0, schema = null, data = null;
  const big = (f) => f.buf.length > REVIEW_MAX && errors.push(`${f.name}: ${f.buf.length} bytes; at most ${REVIEW_MAX} (4 MB)`);
  const { page } = files;
  if (!big(page)) {
    const text = page.buf.toString('utf8');
    const nl = [];
    for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) nl.push(i);
    const lineOf = (at) => { let lo = 0, hi = nl.length; while (lo < hi) { const m = (lo + hi) >> 1; if (nl[m] < at) lo = m + 1; else hi = m; } return lo + 1; };
    const at = (i) => `${page.name}:${lineOf(i)}`;
    const each = (re, fn) => { for (const m of text.matchAll(re)) fn(m); };
    if (!/^﻿?\s*<!doctype\s+html\s*>/i.test(text)) errors.push(`${page.name}:1: not a complete HTML document (start it with <!doctype html>)`);
    const htmls = [...text.matchAll(/<html[\s>]/gi)];
    if (htmls.length !== 1) errors.push(`${htmls.length > 1 ? at(htmls[1].index) : `${page.name}:1`}: a page is one <html> document (found ${htmls.length})`);
    const target = (m, what, value) => { if (!reviewTargetOk(value)) errors.push(`${at(m.index)}: ${what} "${value.slice(0, 80)}" leaves the page; use a path beside the page, a data: or blob: URL, or /api/file?… for a committed file`); };
    each(/\s(src|href|action|formaction|poster|background|xlink:href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi, (m) => target(m, m[1], m[2] ?? m[3] ?? m[4]));
    each(/\ssrcset\s*=\s*(?:"([^"]*)"|'([^']*)')/gi, (m) => { for (const part of (m[1] ?? m[2]).split(',')) target(m, 'srcset', part.trim().split(/\s+/)[0] ?? ''); });
    each(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]*))\s*\)/gi, (m) => target(m, 'url(', m[1] ?? m[2] ?? m[3]));
    each(/@import\s+(?:url\(\s*)?(?:"([^"]*)"|'([^']*)'|([^\s;)]+))/gi, (m) => target(m, '@import', m[1] ?? m[2] ?? m[3]));
    each(/<\s*(form|iframe|frame|frameset|object|embed|base)\b/gi, (m) => errors.push(`${at(m.index)}: <${m[1].toLowerCase()}> is not allowed in a review page${m[1].toLowerCase() === 'form' ? ' (the answer goes through devteam.propose, and the owner submits it outside the page)' : ''}`));
    each(/<meta\b[^>]*http-equiv\s*=\s*["']?\s*(refresh|content-security-policy)/gi, (m) => errors.push(`${at(m.index)}: <meta http-equiv="${m[1]}"> is not allowed (the dashboard's header is the page's policy)`));
    const WARN = [
      [/\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|\bEventSource\b|\bsendBeacon\b/g, 'the page has no network; pass what it needs in data.json'],
      [/\b(localStorage|sessionStorage|indexedDB)\b/g, 'the page has no storage; devteam.draft saves progress'],
      [/\bdocument\.cookie\b/g, 'the page has no cookies'],
      [/\bwindow\.top\b|\bwindow\.parent\b|\bparent\.postMessage\b/g, 'talk to the dashboard only through devteam.*'],
    ];
    for (const [re, why] of WARN) each(re, (m) => warnings.push(`${at(m.index)}: ${m[0].trim()}: ${why}`));
    const secretish = (s) => /(?<![a-z])(key|secret|token|password|passwd|passphrase)s?(?![a-z])/i.test(s) || /[a-z](Key|Secret|Token|Password)(?![a-z])/.test(s);
    // one warning per line is enough to point at the field
    const secretWhy = 'looks like a field for a secret; ask for secrets with --secrets on an owner-action question, never in a page';
    const secretLines = new Set();
    const secretWarn = (i, what) => { const w = at(i); if (!secretLines.has(w)) { secretLines.add(w); warnings.push(`${w}: ${what} ${secretWhy}`); } };
    each(/\stype\s*=\s*["']?password\b/gi, (m) => secretWarn(m.index, 'a password field'));
    each(/\b(name|id|placeholder|aria-label|label|key|title)\s*[:=]\s*(["'`])([^"'`\n]{1,120})\2/gi, (m) => { if (secretish(m[3])) secretWarn(m.index, `${m[1]} "${m[3]}"`); });
    each(/<label\b[^>]*>([^<]{1,120})</gi, (m) => { if (secretish(m[1])) secretWarn(m.index, `label "${m[1].trim()}"`); });
  }
  const parse = (f) => { try { return JSON.parse(f.buf.toString('utf8')); } catch (e) { errors.push(`${f.name}: not valid JSON: ${e.message}`); return undefined; } };
  if (files.data && !big(files.data)) {
    data = parse(files.data);
    if (data !== undefined) {
      const c = reviewDataCheck(data);
      errors.push(...c.errs.map((e) => `${files.data.name}: ${e}`));
      ({ rows, proposals } = c);
    }
  }
  if (files.schema && !big(files.schema)) {
    schema = parse(files.schema);
    if (schema !== undefined) errors.push(...schemaSubsetErrors(schema, 'schema').map((e) => `${files.schema.name}: ${e}`));
  }
  return { errors, warnings, rows, proposals, data, schema };
}

// ask --kind review: read each file at the commit --ref names, check it, pin its bytes.
export function pinReview() {
  const ref = flagStr('ref') ?? die('a review question pins its files to a commit: --ref <branch|sha>');
  if (!/^[A-Za-z0-9._/-]+$/.test(ref)) die(`--ref ${ref} is not a branch or commit name`);
  const commit = resolveCommit(ref) ?? die(`--ref ${ref} does not resolve to a commit`);
  if (!commitReachable(commit)) die(`${commit.slice(0, 12)} is on no branch or tag; commit the page on the branch whose PR carries it`);
  const read = (flag) => {
    const p = flagStr(flag);
    if (p === undefined) return null;
    if (!REPO_PATH.test(p)) die(`--${flag} ${p}: a path inside the repo, relative, without ".."`);
    if (git(['cat-file', '-t', `${commit}:${p}`]) !== 'blob') die(`--${flag} ${p} is not a file at ${ref} (${commit.slice(0, 12)}); commit it first`);
    const size = Number(git(['cat-file', '-s', `${commit}:${p}`]));
    if (size > REVIEW_MAX) die(`--${flag} ${p} is ${size} bytes; at most ${REVIEW_MAX} (4 MB)`);
    return { name: p, buf: gitBlob(commit, p) ?? die(`cannot read ${p} at ${commit.slice(0, 12)}`) };
  };
  if (flagStr('page') === undefined) die('a review question needs --page <repo path to its page.html>');
  const files = { page: read('page'), data: read('data'), schema: read('result-schema') };
  const c = reviewChecks(files);
  for (const w of c.warnings) warn(w);
  if (c.errors.length) die(`the review page does not pass its checks (devteam.mjs review check):\n  - ${c.errors.join('\n  - ')}`);
  const pin = (f) => (f ? { path: f.name, sha256: sha256(f.buf), bytes: f.buf.length } : undefined);
  const titleOf = typeof c.data?.title === 'string' ? c.data.title : files.page.buf.toString('utf8').match(/<title[^>]*>([^<]*)<\/title>/i)?.[1];
  return {
    title: titleOf?.trim() ? titleOf.trim().slice(0, 200) : undefined, commit, ref,
    page: pin(files.page), data: files.data ? { ...pin(files.data), rows: c.rows, proposals: c.proposals } : undefined,
    result_schema: pin(files.schema), allow_partial: !!flags['allow-partial'],
  };
}

// Whether a review's pinned files still are what the owner was shown: each one's status
// (verified, tampered: the bytes at the commit don't hash to the line, missing: unreadable or on
// no branch or tag), where its verified bytes are read from (`at`), and the worst of them.
// A squash-merged PR leaves the pinned commit on no branch once its branch is deleted, but its
// files are then on main at their paths: bytes there that hash to the line are the very files the
// owner was shown, landed, so the file is verified at main (`landed`).
export const pinMemo = new Map();
export function pinStatus(commit, f) {
  const key = `${commit}:${f.path}:${f.sha256}`;
  if (!pinMemo.has(key)) { const buf = gitBlob(commit, f.path); pinMemo.set(key, buf === null ? 'missing' : sha256(buf) === f.sha256 ? 'verified' : 'tampered'); }
  return pinMemo.get(key);
}
export function reviewPins(rv) {
  // readers skip the schema walk, so a hand-made line without a page or commit pins nothing
  if (!/^[0-9a-f]{40}([0-9a-f]{24})?$/.test(rv?.commit ?? '') || !rv.page?.path || !rv.page?.sha256) return { status: 'missing', reachable: false, landed: false, files: [] };
  const reachable = commitReachable(rv.commit);
  const main = mainRef() ? resolveCommit(mainRef()) : null;
  const files = [['page', rv.page], ['data', rv.data], ['result_schema', rv.result_schema]].filter(([, f]) => f).map(([role, f]) => {
    const pinned = { role, path: f.path, sha256: f.sha256, bytes: f.bytes };
    const st = reachable ? pinStatus(rv.commit, f) : 'missing';
    if (st !== 'missing') return { ...pinned, status: st, at: rv.commit, landed: false };
    if (main && pinStatus(main, f) === 'verified') return { ...pinned, status: 'verified', at: main, landed: true };
    return { ...pinned, status: 'missing', at: null, landed: false };
  });
  const status = files.some((f) => f.status === 'missing') ? 'missing' : files.some((f) => f.status === 'tampered') ? 'tampered' : 'verified';
  return { status, reachable, landed: files.some((f) => f.landed), files };
}
// A pinned file's verified bytes (null unless it verifies).
export const pinnedBlob = (pins, role) => { const f = pins.files.find((x) => x.role === role); return f?.status === 'verified' ? gitBlob(f.at, f.path) : null; };
// A review's status as the inbox shows it: declined, or the pinned files' status, and once
// answered the result file's too (missing, or tampered when it no longer hashes to the owner's line).
// The owner's result bytes: this machine's run/questions copy, else the permanent copy committed
// in the PR that asked (on main once it landed, or on the asking branch): a clone elsewhere (a moved
// fleet) shows and verifies the same answer.
export const resultBytesMemo = new Map();
export function reviewResultBytes(q) {
  try { return fs.readFileSync(reviewResultFile(q.id)); } catch {}
  if (resultBytesMemo.has(q.id)) return resultBytesMemo.get(q.id);
  let found = null;
  const ticket = q.review?.ref?.startsWith('ticket/') ? q.review.ref.slice('ticket/'.length) : null;
  for (const r of [mainRef(), q.review?.ref && `refs/remotes/origin/${q.review.ref}`].filter((x) => x && resolveCommit(x))) {
    for (const rel of [reviewResultRel(q.id, ticket), reviewResultRel(q.id, null)]) { found = gitBlob(r, rel); if (found) break; }
    if (found) break;
  }
  resultBytesMemo.set(q.id, found);
  return found;
}
export function reviewStatus(q, result, declined) {
  if (declined) return 'declined';
  const pins = reviewPins(q.review);
  if (pins.status !== 'verified' || !result) return pins.status;
  const buf = reviewResultBytes(q);
  if (!buf) return 'missing';
  return sha256(buf) === result.sha256 ? 'verified' : 'tampered';
}

export function readJsonInput(src, what) {
  let buf;
  if (src === '-') {
    try { buf = fs.readFileSync(0); } catch (e) { die(`${what}: cannot read stdin: ${e.message}`); }
  } else {
    const st = fs.statSync(src, { throwIfNoEntry: false });
    if (!st?.isFile()) die(`${what}: no file ${src}`);
    if (st.size > REVIEW_MAX) die(`${what}: ${src} is ${st.size} bytes; at most ${REVIEW_MAX} (4 MB)`);
    buf = fs.readFileSync(src);
  }
  if (buf.length > REVIEW_MAX) die(`${what} is ${buf.length} bytes; at most ${REVIEW_MAX} (4 MB)`);
  try { return { value: JSON.parse(buf.toString('utf8')), buf }; } catch (e) { return die(`${what} is not valid JSON: ${e.message}`); }
}
export const emptyValue = (x) => x === null || x === undefined || x === '' || (Array.isArray(x) ? !x.length : typeof x === 'object' && !Object.keys(x).length);
export const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
// o[k] for a key that comes from settings, the log or the command line: only o's own entry, so a
// name like constructor, toString or __proto__ is never mistaken for one (Object.prototype's).
export const ownEntry = (o, k) => (o !== null && typeof o === 'object' && Object.hasOwn(o, k) ? o[k] : undefined);

// The owner's process accepts a review result: the pinned files still hash to the question line,
// the result names them, satisfies the question's schema and, in the standard shape (data rows and
// result rows), answers only known rows, each once, leaving rows undecided only when the question
// allows it. kept and the counts are recomputed here, never taken from the page. Returns the
// fields of the owner's answer line, after writing run/questions/<qid>/result.json.
export function acceptReviewResult(v, src, channel) {
  const rv = v.review;
  const pins = reviewPins(rv);
  if (pins.status === 'missing') die(`${v.id}: the page's commit ${rv.commit.slice(0, 12)} (${rv.ref}) is gone or on no branch, and its files are not on main, so nothing can be answered on it; tell the supervisor to ask again`);
  if (pins.status === 'tampered') die(`${v.id}: ${pins.files.filter((f) => f.status === 'tampered').map((f) => f.path).join(', ')} no longer hash to the question; the page the owner saw is not the page on record. Ask again`);
  const { value: result } = readJsonInput(src, 'the review result');
  if (!isObj(result)) die('the review result is a JSON object');
  if (result.v !== 1) die('the review result says "v": 1');
  if (result.question !== v.id) die(`the review result is for ${result.question ?? 'no question'}, not ${v.id}`);
  if (result.review_sha256 !== rv.page.sha256) die(`the review result names page ${String(result.review_sha256 ?? 'none').slice(0, 12)}, not the page asked (${rv.page.sha256.slice(0, 12)})`);
  if (rv.data ? result.data_sha256 !== rv.data.sha256 : result.data_sha256 !== undefined) die(`the review result names data ${String(result.data_sha256 ?? 'none').slice(0, 12)}, not the data asked (${rv.data ? rv.data.sha256.slice(0, 12) : 'none'})`);
  if (rv.result_schema) {
    const schema = JSON.parse(pinnedBlob(pins, 'result_schema').toString('utf8'));
    const errs = schemaErrors(schema, result, 'result');
    if (errs.length) die(`the review result does not satisfy ${rv.result_schema.path}:\n  - ${errs.slice(0, 20).join('\n  - ')}${errs.length > 20 ? `\n  (+${errs.length - 20} more)` : ''}`);
  }
  const data = rv.data ? JSON.parse(pinnedBlob(pins, 'data').toString('utf8')) : null;
  const stored = { ...result };
  for (const k of ['answered_at', 'channel', 'summary']) delete stored[k];
  let summary = null;
  if (Array.isArray(data?.rows) && result.rows !== undefined) {
    if (!Array.isArray(result.rows)) die('result.rows is an array of { "id", "decided", "values" }');
    const byId = new Map(data.rows.map((r) => [r.id, r]));
    const seen = new Set();
    const c = { rows: data.rows.length, decided: 0, proposed: data.rows.filter((r) => isObj(r.proposal)).length, kept: 0, changed: 0, cleared: 0, undecided: 0 };
    const notPartial = `asked without --allow-partial, so every row is decided`;
    stored.rows = result.rows.map((r, i) => {
      if (!isObj(r)) die(`result.rows[${i}] is not an object`);
      if (!byId.has(r.id)) die(`result.rows[${i}]: "${r.id}" is not a row of ${rv.data.path}`);
      if (seen.has(r.id)) die(`result.rows[${i}]: "${r.id}" is answered twice`);
      seen.add(r.id);
      if (typeof r.decided !== 'boolean') die(`result.rows[${i}] (${r.id}): decided is true or false`);
      const { kept: _claimed, ...row } = r;
      if (!r.decided) {
        if (!rv.allow_partial) die(`result.rows[${i}] (${r.id}) is undecided; ${v.id} was ${notPartial}`);
        c.undecided++;
        return row;
      }
      if (r.values !== undefined && !isObj(r.values)) die(`result.rows[${i}] (${r.id}): values is an object`);
      const values = r.values ?? {};
      const proposal = byId.get(r.id).proposal;
      const kept = isObj(proposal) && canonical(values) === canonical(proposal);
      c.decided++;
      if (kept) c.kept++;
      else if (Object.values(values).every(emptyValue)) c.cleared++;
      else c.changed++;
      return { ...row, kept };
    });
    const left = data.rows.filter((r) => !seen.has(r.id));
    if (left.length && !rv.allow_partial) die(`${left.length} row(s) of ${rv.data.path} are not in the result (${left.slice(0, 5).map((r) => r.id).join(', ')}${left.length > 5 ? ', …' : ''}); ${v.id} was ${notPartial}`);
    c.undecided += left.length;
    summary = c;
    stored.summary = c;
  }
  stored.answered_at = nowIso();
  stored.channel = channel;
  const text = `${JSON.stringify(stored, null, 2)}\n`;
  const file = reviewResultFile(v.id);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
  const hash = sha256(Buffer.from(text));
  const bytes = Buffer.byteLength(text);
  const answer = summary
    ? `Reviewed ${summary.rows} row${summary.rows === 1 ? '' : 's'}: ${summary.kept} kept, ${summary.changed} changed, ${summary.cleared} set to none, ${summary.undecided} undecided`
    : `Answered: ${bytes} bytes, sha256 ${hash.slice(0, 12)}`;
  return { answer, result: { sha256: hash, bytes, ...(summary ?? {}) } };
}

export function reviewQuestion(id) {
  const q = logGet(id ?? '');
  if (q?.type !== 'question' || q.kind !== 'review' || !q.review) die(`${id ?? '(no id)'} is not a review question`);
  return { q, v: questionView(q) };
}
// The owner's stored result, after its hashes verify; dies (exit 1) otherwise.
export function verifiedResult(v) {
  if (v.declined) die(`${v.id} was sent back: ${v.answer}`);
  if (v.status !== 'answered' || !v.result) die(`${v.id} has no result (${v.status})`);
  if (v.result_status !== 'verified') die(`${v.id}: the result is ${v.result_status}${v.result_status === 'tampered' ? ` (${reviewResultFile(v.id)} no longer hashes to the owner's answer, sha256 ${v.result.sha256.slice(0, 12)})` : v.result_status === 'missing' ? ' (the result file or the pinned page is gone)' : ''}`);
  const text = reviewResultBytes(logGet(v.id)).toString('utf8');
  return { text, result: JSON.parse(text) };
}
export const tsvCell = (x) => (x === undefined || x === null ? '' : Array.isArray(x) && x.every((y) => typeof y !== 'object') ? x.join(',') : typeof x === 'object' ? JSON.stringify(x) : String(x)).replace(/[\t\n\r]/g, ' ');

export function cmdReview() {
  const [sub, id, file] = positional;
  if (sub === 'check') {
    if (!id) die('usage: review check <page.html> [--data d.json] [--result-schema s.json] [--json]');
    const local = (p) => {
      if (p === undefined) return null;
      const st = fs.statSync(p, { throwIfNoEntry: false });
      if (!st?.isFile()) die(`no file ${p}`);
      return { name: p, buf: fs.readFileSync(p) };
    };
    const c = reviewChecks({ page: local(id), data: local(flagStr('data')), schema: local(flagStr('result-schema')) });
    if (flags.json) { json({ ok: !c.errors.length, errors: c.errors, warnings: c.warnings, rows: c.rows, proposals: c.proposals }); if (c.errors.length) process.exit(1); return; }
    for (const w of c.warnings) out(`warning: ${w}`);
    for (const e of c.errors) out(`error: ${e}`);
    if (c.errors.length) process.exit(1);
    return out(`ok: ${id}${flagStr('data') ? `, ${flagStr('data')} (${c.rows} rows, ${c.proposals} with a proposal)` : ''}${flagStr('result-schema') ? `, ${flagStr('result-schema')}` : ''}${c.warnings.length ? ` (${c.warnings.length} warning${c.warnings.length > 1 ? 's' : ''})` : ''}`);
  }
  if (sub === 'show') {
    const { q, v } = reviewQuestion(id);
    const pins = reviewPins(q.review);
    const df = reviewDraftFile(v.id);
    const st = fs.statSync(df, { throwIfNoEntry: false });
    const draft = st ? { path: df, bytes: st.size, saved_at: st.mtime.toISOString() } : null;
    const shown = { id: v.id, status: v.status, result_status: v.result_status, review: v.review, files: pins.files, reachable: pins.reachable, landed: pins.landed, result: v.result, declined: v.declined, answer: v.answer, result_file: v.result ? reviewResultFile(v.id) : null, draft };
    // --contents (what the dashboard's review view loads): the question's words, and the files
    // themselves, each only when it verifies: the data at the pinned commit, the owner's draft, and
    // the owner's stored result.
    if (flags.json && flags.contents) {
      const parsed = (buf) => { try { return buf === null ? null : JSON.parse(buf.toString('utf8')); } catch { return null; } };
      const dataPin = pins.files.find((f) => f.role === 'data');
      const draftDoc = draft ? parsed(Buffer.from(readText(df) ?? 'null')) : null;
      return json({
        ...shown, question: v.question, context: v.context, links: v.links, ticket: v.ticket, blocks: v.blocks, class: v.class, why_asked: v.why_asked,
        asked_at: v.asked_at, asked_by: q.created_by, answered_at: v.answered_at, channel: v.channel,
        data: dataPin?.status === 'verified' ? parsed(pinnedBlob(pins, 'data')) : null,
        draft: draft && draftDoc ? { saved_at: typeof draftDoc.saved_at === 'string' ? draftDoc.saved_at : draft.saved_at, bytes: draft.bytes, state: draftDoc.state ?? null } : null,
        result_doc: v.result && v.result_status === 'verified' ? parsed(reviewResultBytes(logGet(v.id))) : null,
      });
    }
    if (flags.json) return json(shown);
    out(`${v.id}  [review, ${v.status}]  ${v.result_status}\n  ${v.question}`);
    out(`  pinned at ${String(q.review.commit).slice(0, 12)} (${q.review.ref})${pins.reachable ? '' : pins.landed ? ', which no branch holds any more (squash-merged): its files are on main' : ', which no branch or tag contains any more'}`);
    for (const f of pins.files) out(`  ${f.role.padEnd(13)} ${f.path}  ${f.sha256.slice(0, 12)}  ${f.bytes} bytes  ${f.status}${f.landed ? ' on main' : ''}${f.role === 'data' ? `  (${q.review.data.rows} rows, ${q.review.data.proposals} with a proposal)` : ''}`);
    out(`  partial answers ${q.review.allow_partial ? 'allowed' : 'not allowed'}`);
    if (v.answer) out(`  answer: ${v.answer}`);
    if (v.result) out(`  result: ${reviewResultFile(v.id)}  sha256 ${v.result.sha256.slice(0, 12)}  ${v.result_status}`);
    if (draft) out(`  draft saved ${draft.saved_at} (${draft.bytes} bytes; a draft is not an answer)`);
    return;
  }
  if (sub === 'result') {
    const { q, v } = reviewQuestion(id);
    const { text, result } = verifiedResult(v);
    if (flags.commit) {
      // The owner's bytes, verified, into the PR that asked; check-pr holds the copy to the hash on
      // the owner's line, so a copy changed by anyone never lands.
      if (!projectInRepo) die(`project/ is not inside this repo (${projectDir}); there is no PR to carry the result`);
      const branch = cwdGit(['rev-parse', '--abbrev-ref', 'HEAD']);
      if (branch && branch !== 'HEAD' && q.review.ref && !/^[0-9a-f]{40}$/.test(q.review.ref) && branch !== q.review.ref) warn(`${v.id} was asked on ${q.review.ref}, and this worktree is on ${branch}; its result belongs in the PR that asked it`);
      const rel = reviewResultRel(v.id, currentTicketId());
      const dest = path.join(repoRoot, ...rel.split('/'));
      const buf = reviewResultBytes(q);
      if (!buf || sha256(buf) !== v.result.sha256) die(`${v.id}: the result is tampered (${reviewResultFile(v.id)} no longer hashes to the owner's answer)`);
      const had = fs.existsSync(dest) ? fs.readFileSync(dest) : null;
      if (had && sha256(had) === v.result.sha256) return out(`${rel} is already the owner's result (sha256 ${v.result.sha256.slice(0, 12)})\n  git add ${rel}`);
      if (had) warn(`${rel} was not the owner's result; replaced it with the owner's`);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, buf);
      if (sha256(fs.readFileSync(dest)) !== v.result.sha256) die(`${rel} does not hash to the owner's answer after copying; nothing to commit`);
      return out(`copied the owner's result for ${v.id} (sha256 ${v.result.sha256.slice(0, 12)}, ${buf.length} bytes) to ${rel}\n  git add ${rel}`);
    }
    if (flags.json) return process.stdout.write(text);
    if (flags.tsv) {
      if (!Array.isArray(result.rows)) die(`${v.id}'s result is not in the rows shape; read it with --json`);
      const keys = [...new Set(result.rows.flatMap((r) => Object.keys(r.values ?? {})))];
      out(['id', 'decided', 'kept', ...keys, 'note'].join('\t'));
      for (const r of result.rows) out([r.id, r.decided, r.kept ?? '', ...keys.map((k) => r.values?.[k]), r.note].map(tsvCell).join('\t'));
      return;
    }
    out(`${v.id}: ${v.answer}`);
    out(`  ${reviewResultFile(v.id)}  sha256 ${v.result.sha256.slice(0, 12)}  verified`);
    for (const r of result.rows ?? []) out(`  ${r.id}  ${!r.decided ? 'undecided' : r.kept ? 'kept' : Object.values(r.values ?? {}).every(emptyValue) ? 'none' : 'changed'}  ${r.decided ? JSON.stringify(r.values ?? {}) : ''}${r.note ? `  note: ${r.note}` : ''}`);
    return;
  }
  if (sub === 'draft') {
    const { v } = reviewQuestion(id);
    const df = reviewDraftFile(v.id);
    if (file === undefined) {
      const t = readText(df);
      if (t === null) die(`no draft for ${v.id}`);
      warn('a draft is partial progress, never an answer');
      return process.stdout.write(t.endsWith('\n') ? t : `${t}\n`);
    }
    ownerWriter();
    if (v.status !== 'open') die(`${v.id} is ${v.status}; a draft is for an open review`);
    const { buf } = readJsonInput(file, 'the draft');
    fs.mkdirSync(path.dirname(df), { recursive: true });
    const tmp = `${df}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, df);
    return out(`saved a draft for ${v.id} (partial progress, not an answer)`);
  }
  if (sub === 'verify') {
    const { v } = reviewQuestion(id);
    const appliedFile = flagStr('applied') ?? die('usage: review verify <qid> --applied <file>   (rows as [{ "id", "values", "evidence" }, …])');
    const { result } = verifiedResult(v);
    if (!Array.isArray(result.rows)) die(`${v.id}'s result is not in the rows shape; there are no rows to verify`);
    const { value } = readJsonInput(appliedFile, 'the applied file');
    const applied = Array.isArray(value) ? value : value?.rows;
    if (!Array.isArray(applied) || !applied.every(isObj)) die('the applied file is an array of { "id", "values", "evidence" } (or { "rows": […] })');
    const fails = [];
    const byId = new Map();
    for (const a of applied) { if (byId.has(a.id)) fails.push(`${a.id}: applied twice`); byId.set(a.id, a); }
    const decided = result.rows.filter((r) => r.decided);
    for (const r of decided) {
      const a = byId.get(r.id);
      if (!a) fails.push(`${r.id}: decided ${JSON.stringify(r.values ?? {})}, not applied`);
      else if (canonical(a.values ?? {}) !== canonical(r.values ?? {})) fails.push(`${r.id}: decided ${JSON.stringify(r.values ?? {})}, applied ${JSON.stringify(a.values ?? {})}`);
    }
    const ok = new Set(decided.map((r) => r.id));
    for (const a of applied) if (!ok.has(a.id)) fails.push(`${a.id}: applied, but the owner did not decide it`);
    return report(fails, `${decided.length} row(s) applied as the owner decided them (${v.id}, result sha256 ${v.result.sha256.slice(0, 12)})`);
  }
  die('usage: review check <page.html> [--data d] [--result-schema s] | review show <qid> [--json] | review result <qid> [--json|--tsv|--commit] | review verify <qid> --applied <file> | review draft <qid> [<file|->]');
}

