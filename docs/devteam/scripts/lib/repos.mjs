/* imports start */
import fs from 'node:fs';
import path from 'node:path';
import { FULL_SHA } from './base.mjs';
import { HOME_CWD } from './base.mjs';
import { LINK_KINDS } from './links.mjs';
import { ancestorOf } from './base.mjs';
import { batchedReads } from './base.mjs';
import { commitDateOf } from './base.mjs';
import { commonDir } from './state.mjs';
import { commonOf } from './state.mjs';
import { componentLink } from './links.mjs';
import { componentsOf } from './graph.mjs';
import { cwdCommon } from './state.mjs';
import { cwdGit } from './base.mjs';
import { cwdIsHome } from './state.mjs';
import { devteamLine } from './links.mjs';
import { die } from './base.mjs';
import { factGet } from './base.mjs';
import { factSet } from './base.mjs';
import { git } from './base.mjs';
import { gitCommonDirOf } from './base.mjs';
import { gitFacts } from './reviews.mjs';
import { gitOrDie } from './base.mjs';
import { gitReadCache } from './base.mjs';
import { gitRun } from './reviews.mjs';
import { gitStatus } from './base.mjs';
import { homeFacts } from './reviews.mjs';
import { isObj } from './canvas-command.mjs';
import { isRcTag } from './base.mjs';
import { kitRel } from './state.mjs';
import { linkLocation } from './links.mjs';
import { loadSettings } from './settings.mjs';
import { mainRef } from './log.mjs';
import { mainRoot } from './state.mjs';
import { mainSettings } from './reviews.mjs';
import { mainSha } from './log.mjs';
import { memo } from './graph.mjs';
import { out } from './base.mjs';
import { ownEntry } from './canvas-command.mjs';
import { prefetchAt } from './base.mjs';
import { projectDir } from './state.mjs';
import { projectInRepo } from './state.mjs';
import { projectRel } from './state.mjs';
import { readText } from './base.mjs';
import { realPath } from './state.mjs';
import { redactUrl } from './links.mjs';
import { releasedInAt } from './base.mjs';
import { remoteKey } from './links.mjs';
import { resolveCommit } from './log-sync.mjs';
import { rest } from './state.mjs';
import { setMainRefCache } from './log.mjs';
import { sh } from './base.mjs';
import { shallowOf } from './base.mjs';
import { showAt } from './base.mjs';
import { squash } from './panes.mjs';
import { tickets } from './graph.mjs';
import { warn } from './base.mjs';
/* imports end */
// Pure readers of a repo's main, shared by home's functions below and each repo link's (repo()).
// Each line `%H%x09%ct%x09%s`: the commit, when it was committed (ms) and its subject.
export const MAIN_LOG_FORMAT = '--format=%H%x09%ct%x09%s';
export const parseMainLog = (o) => (o ? o.split('\n') : []).filter(Boolean).map((l) => { const [sha, ct, ...r] = l.split('\t'); return { sha, at: Number(ct) * 1000, subject: r.join('\t') }; });
export const parseParents = (o) => (o ? o.split('\n') : []).filter(Boolean).map((l) => l.split(' '));
// The commit on main that landed a ticket, for any repo: a merge from ticket/<id>, a squash titled
// "<id>: …", or a merge whose second parent contains the branch tip and whose first parent does not.
export function findMergeSha(id, { log, parents, resolve, ancestor, ref, landings }) {
  const esc = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const fromBranch = new RegExp(`from \\S*ticket/${esc}$`);
  for (const { sha, subject } of log()) if (fromBranch.test(subject) || subject.startsWith(`${id}:`)) return sha;
  if (!ref) return null;
  const refSha = resolve(ref);
  for (const r of [`refs/heads/ticket/${id}`, `refs/remotes/origin/ticket/${id}`]) {
    const tip = resolve(r);
    if (!tip) continue;
    // a read-only command answers from one walk of main's history (mainLandings)
    const walked = landings?.(refSha);
    if (walked) {
      const by = walked.get(tip);
      if (by && parents().some(([sha, , p2]) => sha === by && p2)) return by;
      continue;
    }
    if (ancestor(tip, refSha) !== true) continue;
    for (const [sha, p1, p2] of parents()) {
      if (p2 && ancestor(tip, p2) === true && ancestor(tip, p1) !== true) return sha;
    }
  }
  return null;
}

// For a read-only command: every commit in main's history, with the first-parent merge whose second
// parent brought it in (null for a commit on the first-parent line, or one only a later parent of an
// octopus brought). One rev-list in place of an ancestor check per ticket per merge. Null when git
// can't list it, and the caller asks commit by commit.
export let landingsMemo = null;
export function mainLandings(sha, cwd = HOME_CWD) {
  if (!gitReadCache || !FULL_SHA.test(sha ?? '')) return null;
  if (landingsMemo?.cache !== gitReadCache) landingsMemo = { cache: gitReadCache, m: new Map() };
  const k = `${gitCommonDirOf(cwd)}\0${sha}`;
  if (landingsMemo.m.has(k)) return landingsMemo.m.get(k);
  const o = git(['rev-list', '--parents', sha], cwd);
  let by = null;
  if (o !== null) {
    const ps = new Map(o.split('\n').filter(Boolean).map((l) => { const [c, ...p] = l.split(' '); return [c, p]; }));
    const line = [];
    for (let c = sha; c && ps.has(c); c = ps.get(c)[0]) line.push(c);
    by = new Map();
    const walk = (from, label) => {
      const todo = [from];
      while (todo.length) {
        const c = todo.pop();
        if (by.has(c) || !ps.has(c)) continue;
        by.set(c, label);
        todo.push(...ps.get(c));
      }
    };
    for (const c of line.reverse()) {
      by.set(c, null);
      const [, second, ...rest] = ps.get(c);
      if (second) walk(second, c);
      for (const x of rest) walk(x, null);
    }
  }
  landingsMemo.m.set(k, by);
  return by;
}
export let mainLogCache;
export function setMainLogCache(v) { return (mainLogCache = v); }
export function mainLog() {
  if (mainLogCache) return mainLogCache;
  const ref = mainRef();
  // First-parent only: merge and squash commits are on it; a branch's own commits are not.
  return (mainLogCache = parseMainLog(ref ? git(['log', ref, '--first-parent', MAIN_LOG_FORMAT]) : null));
}
export let mergeParentsCache;
export function mergeParents() {
  if (mergeParentsCache) return mergeParentsCache;
  const ref = mainRef();
  return (mergeParentsCache = parseParents(ref ? git(['log', ref, '--merges', '--first-parent', '-n', '500', '--format=%H %P']) : null));
}
export function homeTicketBranchRef(id) {
  for (const r of [`refs/heads/ticket/${id}`, `refs/remotes/origin/ticket/${id}`]) if (resolveCommit(r)) return r;
  return null;
}
export const mergeShaCache = new Map();
export function homeMergeShaFor(id) {
  if (mergeShaCache.has(id)) return mergeShaCache.get(id);
  const v = findMergeSha(id, { log: mainLog, parents: mergeParents, resolve: resolveCommit, ancestor: (a, b) => ancestorOf(a, b), ref: mainRef(), landings: (x) => mainLandings(x) });
  mergeShaCache.set(id, v);
  return v;
}
// When a finding first reached home's main: the commit time of the first commit on main whose kit
// script added its token (a sync chore's commit, in a project). A finding about merges reads only
// merges after it, so an upgrade raises nothing for history the kit couldn't have refused. Where main
// has never held the kit's code (it lives in the gitignored .kit/), it is when main first pinned a
// release that has the check (kit-1751). Null when main has neither.
export const upgradeAtCache = new Map();
// IT-1's widening of merged-without-merge to a push to main: raised only for commits after this
// token reached home's main, so an upgrade raises nothing for the history before it
export const PUSHED_TO_MAIN_TOKEN = 'merged-without-merge:pushed-to-main@1';
export function upgradeAt(token) {
  if (upgradeAtCache.has(token)) return upgradeAtCache.get(token);
  const ref = mainRef();
  // all of scripts/: in the package the code is in cli.mjs and lib/, and devteam.mjs is the launcher (kit-1745)
  const file = `${kitRel ? `${kitRel}/` : ''}scripts/`;
  // fixed for main's commit, so kept across processes (a search of main's whole history)
  const sha = ref && !kitRel.startsWith('..') ? mainSha() : null;
  // the first release with each check. Every token upgradeAt is asked about has one: for a new check, the
  // newest release's next patch version, which any release that carries the check is at or above (raised if
  // a release ships before the check merges, or the date could be that release's)
  const first = { 'merged-out-of-order': '0.20.1', 'merged-without-merge': '0.20.1', [PUSHED_TO_MAIN_TOKEN]: '0.116.0' }[token];
  // u2: an answer kept by a kit that read no pins is asked again
  const k = sha ? `u2\0${gitCommonDirOf()}\0${shallowOf()}\0${sha}\0${file}\0${token}\0${first}` : null;
  let at = k ? factGet(k) : null;
  if (k && at === undefined) {
    const r = gitStatus(['-c', 'log.showRoot=true', 'log', '--reverse', '--format=%ct', `-S${token}`, sha, '--', file]);
    const rows = r.status === 0 ? r.stdout.toString('utf8').split('\n').filter(Boolean) : null;
    at = rows?.length ? Number(rows[0]) * 1000 : null;
    let read = !!rows;
    if (rows && at === null && first && kitRel === 'docs/devteam') {
      // each landing on main that changed the pin, oldest first, with the version it pins
      const p = gitStatus(['-c', 'log.diffMerges=separate', '-c', 'log.showRoot=true', 'log', '--first-parent', '-m', '--reverse', '-p', '-U0', '--text', '--no-textconv', '--no-ext-diff', '--no-color', '--format=%x00%ct', sha, '--', ':(top)docs/devteam/package.json']);
      read = p.status === 0;
      const since = first.split('.').map(Number);
      for (const c of read ? p.stdout.toString('utf8').split('\0') : []) {
        const v = /^\+\s*"[^"]+": "(\d+)\.(\d+)\.(\d+)"/m.exec(c)?.slice(1).map(Number);
        if (v && (v[0] - since[0] || v[1] - since[1] || v[2] - since[2]) >= 0) { at = Number.parseInt(c, 10) * 1000; break; }
      }
    }
    if (read) factSet(k, at);
  }
  at ??= null;
  upgradeAtCache.set(token, at);
  return at;
}
export const mergedAtCache = new Map();
export function homeMergedAt(id) {
  if (!mergedAtCache.has(id)) {
    const sha = homeMergeShaFor(id);
    const t = sha ? commitDateOf(sha) : NaN;
    mergedAtCache.set(id, Number.isNaN(t) ? null : t);
  }
  return mergedAtCache.get(id);
}
export const homeReleasedIn = (sha, pattern) => releasedInAt(sha, pattern);
// Read a project file from a git ref (a ticket's branch, an exact head) or the working tree.
export function srcRead(src, rel) {
  if (src.repo && src.repo.name !== 'home') return src.repo.srcRead(src.ref ?? null, rel);
  if (src.ref && projectInRepo) { const sha = refAt(src.ref); return sha ? showAt(sha, `${projectRel}/${rel}`) : git(['show', `${src.ref}:${projectRel}/${rel}`]); }
  return readText(path.join(projectDir, rel));
}
// A ref as the commit it names, where that costs no git call of its own: a read-only command's ref
// listing, or a ref that is already a full sha. Else null, and the caller asks by name, as before.
export const refAt = (ref, resolve = resolveCommit) => (FULL_SHA.test(ref) ? ref : gitReadCache ? resolve(ref) : null);
// A folder listed at a ref: its files are read at once, all in one git call, at the commit the ref
// named (a dashboard refresh read each ticket branch's review files one call each).
export function listAndPrefetch(ref, dirPath, gitFn, cwd, resolve) {
  const sha = refAt(ref, resolve);
  // the index holds paths as git lists them; a link's project may be spelled ./docs/proj or .
  const index = sha && path.posix.normalize(dirPath) === dirPath ? treeIndexAt(sha, cwd) : null;
  if (index) {
    // every ticket's reviews at this commit in one read, the first time one ticket's are asked for
    const m = /^(.*\/tickets\/)[^/]+\/reviews$/.exec(dirPath);
    if (m && !index.fetched.has(m[1])) {
      index.fetched.add(m[1]);
      const inReviews = new RegExp(`^${m[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^/]+/reviews/[^/]+\\.md$`);
      prefetchAt(sha, [...index.paths].filter((p) => inReviews.test(p)), cwd, index.ids);
    }
    const names = index.children.get(dirPath) ?? [];
    if (names.length) prefetchAt(sha, names.map((n) => `${dirPath}/${n}`), cwd, index.ids);
    return names;
  }
  const names = (gitFn(['ls-tree', '--full-tree', '-z', '--name-only', `${ref}:${dirPath}`]) ?? '').split('\0').filter(Boolean);
  if (sha && names.length) prefetchAt(sha, names.map((n) => `${dirPath}/${n}`), cwd);
  return names;
}
// For a read-only command: a commit's whole tree from one ls-tree, built the second time a command
// asks about that commit (so a branch read once costs what it did). Null otherwise.
export let treeIndexes = null;
export function treeIndexAt(sha, cwd = HOME_CWD) {
  if (!gitReadCache) return null;
  if (treeIndexes?.cache !== gitReadCache) treeIndexes = { cache: gitReadCache, m: new Map() };
  const k = `${gitCommonDirOf(cwd)}\0${sha}`;
  const had = treeIndexes.m.get(k);
  if (had !== undefined && had !== 'seen') return had;
  if (had === undefined) { treeIndexes.m.set(k, 'seen'); return null; }
  const withIds = batchedReads();
  const o = git(['ls-tree', '--full-tree', '-r', '-t', '-z', ...(withIds ? [] : ['--name-only']), sha], cwd);
  let index = null;
  if (o !== null) {
    const ids = !withIds ? null : new Map(o.split('\0').filter(Boolean).map((e) => { const t = e.indexOf('\t'); const [, type, oid] = e.slice(0, t).split(' '); return [e.slice(t + 1), { oid, type }]; }));
    const paths = new Set(ids ? ids.keys() : o.split('\0').filter(Boolean));
    const children = new Map();
    for (const p of paths) {
      const at = p.lastIndexOf('/');
      if (at === -1) continue;
      const d = p.slice(0, at);
      if (!children.has(d)) children.set(d, []);
      children.get(d).push(p.slice(at + 1));
    }
    index = { ids, paths, children, fetched: new Set() };
  }
  treeIndexes.m.set(k, index);
  return index;
}
// Whether a path is in a commit, as `git cat-file -e <ref>:<path>` says: from the tree index once a
// read-only command has one.
export function hasPathAt(ref, p, cwd = HOME_CWD) {
  const sha = refAt(ref);
  const index = sha && path.posix.normalize(p) === p ? treeIndexAt(sha, cwd) : null;
  return index ? index.paths.has(p) : git(['cat-file', '-e', `${ref}:${p}`], cwd) !== null;
}
export function srcList(src, relDir) {
  if (src.repo && src.repo.name !== 'home') return src.repo.srcList(src.ref ?? null, relDir);
  if (src.ref && projectInRepo) return listAndPrefetch(src.ref, `${projectRel}/${relDir}`, (a) => git(a), HOME_CWD, resolveCommit);
  const p = path.join(projectDir, relDir);
  return fs.existsSync(p) ? fs.readdirSync(p) : [];
}
export const WORKTREE = { ref: null };
// A project file from this checkout, or main's copy when this checkout lacks it.
export const projectFileText = (rel) => readText(path.join(projectDir, rel)) ?? (projectInRepo && mainRef() ? git(['show', `${mainRef()}:${projectRel}/${rel}`]) : null);

// ===== 4b. repos: home and each repo link, one object each =====

// The repo a sibling's GitHub CLI call names (-R): owner/name, or host/owner/name on GitHub
// Enterprise; null for a remote gh can't name (a path, a non-GitHub host), where gh then runs in
// the checkout. Home's calls name none: gh resolves home as it always has (gh repo set-default,
// else the only remote), which need not be origin.
export const ghSpec = (remote) => {
  const k = remoteKey(remote ?? '');
  if (/^[\w.-]+\/[\w.-]+$/.test(k)) return k;
  const m = /^https:\/\/([^/@]+)\/([\w.-]+\/[\w.-]+?)(?:\.git)?$/.exec(String(remote ?? ''));
  return m ? `${m[1]}/${m[2]}` : null;
};
// One object per repo, made once. Home's is the module's own helpers, so a single-repo project
// runs exactly today's code; a link's binds git and gh to its checkout and keeps its own caches.
export const repoMemo = new Map();
export function repo(name = 'home') {
  if (!repoMemo.has(name)) repoMemo.set(name, name === 'home' ? homeRepo() : linkRepo(name));
  return repoMemo.get(name);
}
// Home's object is homeFacts (name, the three tree reads, mainRef, devteamLine, settings)
// plus the rest, so every coverage helper that defaulted to homeFacts gets the same answers.
export function homeRepo() {
  return Object.assign(Object.create(homeFacts), {
    root: mainRoot, commonDir, projectRel, projectInRepo,
    get remote() { return git(['config', '--get', 'remote.origin.url']); },
    resolveCommit,
    git: (args, cwd) => git(args, cwd),
    gitOrDie: (args, cwd) => gitOrDie(args, cwd),
    gh: (args, opts = {}) => sh('gh', args, opts),
    mergeShaFor: homeMergeShaFor, mergedAt: homeMergedAt, ticketBranchRef: homeTicketBranchRef, releasedIn: homeReleasedIn, mainLog,
    srcRead: (ref, rel) => srcRead({ ref }, rel), srcList: (ref, relDir) => srcList({ ref }, relDir),
    resetCaches: () => { setMainRefCache((undefined)); mainLogCache = undefined; mergeParentsCache = undefined; mergeShaCache.clear(); mergedAtCache.clear(); },
  });
}
export function linkRepo(id) {
  const s = loadSettings();
  const l = ownEntry(s.links, id);
  if (!l || !LINK_KINDS[l.kind]?.hostsComponents) die(`no repo link "${id}" in settings links (devteam.mjs links)`);
  const at = linkLocation(id);
  if (!fs.existsSync(at)) die(`repo ${id}: no checkout at ${at}; clone ${redactUrl(l.remote)} there, set its path, or name this machine's in run/links.local.json`);
  const origin = git(['config', '--get', 'remote.origin.url'], at);
  if (!origin || remoteKey(origin) !== remoteKey(l.remote)) die(`repo ${id}: ${at} is a checkout of ${origin ? redactUrl(origin) : 'nothing'}, not ${redactUrl(l.remote)}`);
  const common = commonOf(at);
  const root = path.dirname(common);
  const settings = LINK_KINDS[l.kind].effectiveSettings(l, s);
  const rel = settings.project;
  const g = (args, cwd = root) => git(args, cwd);
  const c = { mainRef: undefined, log: null, parents: null, mergeSha: new Map(), mergedAt: new Map() };
  const resolve = (ref) => resolveCommit(ref, root);
  const mainRefR = () => { if (c.mainRef === undefined) c.mainRef = [`origin/${settings.main_branch}`, settings.main_branch].find((r) => resolve(r)) ?? null; return c.mainRef; };
  const log = () => (c.log ??= parseMainLog(mainRefR() ? g(['log', mainRefR(), '--first-parent', MAIN_LOG_FORMAT]) : null));
  const parents = () => (c.parents ??= parseParents(mainRefR() ? g(['log', mainRefR(), '--merges', '--first-parent', '-n', '500', '--format=%H %P']) : null));
  const R = {
    name: id, root, commonDir: common, remote: l.remote, settings, projectRel: rel, projectInRepo: true,
    mainRef: mainRefR, resolveCommit: resolve, mainLog: log,
    // the same three tree reads home has (gitFacts), bound to this checkout
    ...gitFacts(g, (args) => gitRun(args, root)),
    git: g, gitOrDie: (args, cwd = root) => gitOrDie(args, cwd),
    // gh api takes no -R: GH_REPO fills its {owner}/{repo}
    gh: (args, opts = {}) => { const spec = ghSpec(l.remote); const api = args[0] === 'api'; return sh('gh', [...args, ...(spec && !api ? ['-R', spec] : [])], { cwd: root, ...(spec && api ? { env: { ...process.env, GH_REPO: spec } } : {}), ...opts }); },
    mergeShaFor: (tid) => { if (!c.mergeSha.has(tid)) c.mergeSha.set(tid, findMergeSha(tid, { log, parents, resolve, ancestor: (a, b) => ancestorOf(a, b, root), ref: mainRefR(), landings: (x) => mainLandings(x, root) })); return c.mergeSha.get(tid); },
    mergedAt: (tid) => { if (!c.mergedAt.has(tid)) { const sha = R.mergeShaFor(tid); const t = sha ? commitDateOf(sha, root) : NaN; c.mergedAt.set(tid, Number.isNaN(t) ? null : t); } return c.mergedAt.get(tid); },
    ticketBranchRef: (tid) => [`refs/heads/ticket/${tid}`, `refs/remotes/origin/ticket/${tid}`].find((r) => resolve(r)) ?? null,
    releasedIn: (sha, pattern) => releasedInAt(sha, pattern, root),
    srcRead: (ref, relPath) => { const at = ref ?? mainRefR(); if (!at) return null; const sha = refAt(at, resolve); return sha ? showAt(sha, `${rel}/${relPath}`, root) : g(['show', `${at}:${rel}/${relPath}`]); },
    srcList: (ref, relDir) => (ref ?? mainRefR() ? listAndPrefetch(ref ?? mainRefR(), `${rel}/${relDir}`, g, root, resolve) : []),
    resetCaches: () => { c.mainRef = undefined; c.log = null; c.parents = null; c.mergeSha.clear(); c.mergedAt.clear(); },
    // in another repo the kit's line is only its project folder, where tickets keep their records
    devteamLine: () => [`${rel}/**`],
  };
  return R;
}
// The components that route a ticket to its repo: main's, committed.
export const committedComponents = () => memo('committedComponents', () => mainSettings(null) ?? loadSettings());
// Two routers. By name, for views: never touches a checkout, never fails.
export const repoOfTicketLink = (t) => componentLink(componentsOf(t)[0], committedComponents());
// Whether a repo can be read on this machine, without failing: home always; a link when its
// checkout is where it says and of its remote (the repo kind's reachable, memoized per process).
export const repoReadable = (name) => {
  if (name === 'home') return true;
  // kept with the read phase's git answers, so dropped with them: it read links.local.json for every ticket, over 100,000 times a metrics run
  const k = `\0readable\0${name}`;
  const kept = batchedReads();
  if (kept && gitReadCache.has(k)) return gitReadCache.get(k);
  const l = ownEntry(loadSettings().links, name);
  const ok = !!LINK_KINDS[l?.kind]?.hostsComponents && !LINK_KINDS[l.kind].reachable(l, name);
  if (kept) gitReadCache.set(k, ok);
  return ok;
};
// By object, for acts on one ticket: fails fast with one message when the checkout is wrong.
export const repoOfTicket = (t) => repo(repoOfTicketLink(t));
export const repoOfTicketId = (id) => { const t = tickets().get(id); return t ? repoOfTicket(t) : repo('home'); };
// Whether a ticket's repo link says records "home". Read from main's committed settings, like the
// routing above, so a working tree's edit changes nothing until it lands.
export function recordsHomeSetting(t) {
  const name = t ? repoOfTicketLink(t) : 'home';
  if (name === 'home') return false;
  const s = committedComponents();
  const l = ownEntry(s.links, name);
  return LINK_KINDS[l?.kind]?.effectiveSettings(l, s)?.records === 'home';
}
// The ticket folders in a project's tickets/ at a ref: one ls-tree per log read, not one cat-file
// per ticket (a dashboard asks for every ticket).
export const ticketFoldersAt = (ref, rel, g) => new Set(ref ? (g(['ls-tree', '--full-tree', '-z', '--name-only', `${ref}:${rel}/tickets`]) ?? '').split('\0').filter(Boolean) : []);
export const homeTicketFolders = (ref) => memo(`homeTicketFolders:${ref}`, () => ticketFoldersAt(ref, projectRel, git));
export const linkTicketFolders = (R) => memo(`linkTicketFolders:${R.name}`, () => ticketFoldersAt(R.mainRef(), R.projectRel, R.git));
// A ticket of a records-"home" link whose records were left in the link, written before the link
// said "home": home has no folder for it (main, local or origin ticket/<id>; a records branch with
// no commit yet has none), and the link has <project>/tickets/<id>/ at `at` (the commit judged),
// else its ticket branch, else its main. Such a ticket is read as records "repo" until home has
// some; then home wins. A link this machine can't read has none left in it. Refs only, memoized
// per log read, so a dashboard re-decides on its next read.
export function recordsLeftInRepo(t, at) {
  if (!t || !recordsHomeSetting(t)) return false;
  const name = repoOfTicketLink(t);
  if (!repoReadable(name)) return false;
  // git cat-file -e at a commit, asked once per repo, commit and path per log read: a ref is read as
  // the commit it names now, so a ref that moved is asked again
  const has = (repoName, g, commit, p) => !!commit && memo(`cat-file-e:${repoName}:${commit}:${p}`, () => g(['cat-file', '-e', `${commit}:${p}`]) !== null);
  return memo(`leftInRepo:${t.id}:${at ?? ''}`, () => {
    if (homeTicketFolders(mainRef()).has(t.id)) return false;
    const own = `${projectRel}/tickets/${t.id}`;
    if ([`refs/heads/ticket/${t.id}`, `refs/remotes/origin/ticket/${t.id}`].some((r) => has('home', git, resolveCommit(r), own))) return false;
    const R = repo(name);
    const ref = at ?? R.ticketBranchRef(t.id) ?? R.mainRef();
    if (!ref) return false;
    return ref === R.mainRef() ? linkTicketFolders(R).has(t.id) : has(name, R.git, R.resolveCommit(ref), `${R.projectRel}/tickets/${t.id}`);
  });
}
// Whether a ticket keeps its records in home (its repo link's records is "home", and none were left
// in the link): spec, plan, verification and reviews on home's ticket/<id>, in home's project
// folder, while its code is on its repo's ticket/<id>. Reads refs, never a working tree. `at` is
// the link commit a command judges; views pass none (the link's ticket branch, else its main).
export function recordsInHome(t, { at } = {}) { return recordsHomeSetting(t) && !recordsLeftInRepo(t, at); }
export const recordsInHomeId = (id, opts) => recordsInHome(tickets().get(id), opts);
// Said once per process per ticket (merge and check-pr run checkTicket inside them).
export const leftWarned = new Set();
export function warnLeftInRepo(t, R) {
  if (leftWarned.has(t.id)) return;
  leftWarned.add(t.id);
  warn(`${t.id}: records read from ${R.name} (${R.projectRel}/tickets/${t.id}/), left from before links.${R.name}.records was "home"; move them to home's ${projectRel}/tickets/${t.id}/ once merged`);
}
// The repo that holds a ticket's records: home for records in home, else the ticket's own (an act).
export const recordsRepo = (id) => (recordsInHomeId(id) ? repo('home') : repoOfTicketId(id));
// Can this machine read a ticket's records? recordsRepo dies (process.exit, past any try) when not.
export const recordsReadable = (id) => recordsInHomeId(id) || !!factsRepo(id);
// Home's ticket/<id>, where a records-in-home ticket's records are: the local branch (the worker's
// committed state), else origin's.
export const homeRecordsRef = (id) => homeTicketBranchRef(id);
// A ticket's git facts come from its own repo. Views ask by name, through factsRepo,
// which is null for a repo this machine can't read: its tickets read as unmerged and branchless
// while link-unreachable says why. Home's methods are today's functions.
export const factsRepo = (id) => { const t = tickets().get(id); const name = t ? repoOfTicketLink(t) : 'home'; return repoReadable(name) ? repo(name) : null; };
export const mergeShaFor = (id) => factsRepo(id)?.mergeShaFor(id) ?? null;
export const mergedAt = (id) => factsRepo(id)?.mergedAt(id) ?? null;
export const ticketBranchRef = (id) => factsRepo(id)?.ticketBranchRef(id) ?? null;
// A release of a repo: the component's tag pattern, else v*; home's by default.
export const releasedIn = (sha, { repo: R = repo('home'), pattern } = {}) => R.releasedIn(sha, pattern);
// Where a ticket's release is read: its repo's tags, matching its component's pattern.
// A merge sha is non-null only when factsRepo found the repo; undefined lets releasedIn's default
// (home) apply rather than a null.
export const releaseOf = (t, name = t.component) => { const c = committedComponents().components?.[name]; return { repo: factsRepo(t.id) ?? undefined, pattern: isObj(c?.release) ? c.release.tag : undefined }; };
// The release a ticket's merge is in, null until a release of every component it names holds it; named
// by its first component's.
export const ticketReleasedIn = (t, sha) => { const tags = componentsOf(t).map((c) => releasedIn(sha, releaseOf(t, c))); return tags.every(Boolean) ? tags[0] : null; };

// ---- the changelog (Progress's Changelog tab): read from each repo's first-parent log, which finding a
// ticket's merge reads already, and one listing of its tags; no git call per ticket or per merge ----
// A merge's PR number, from its subject: GitHub's "Merge pull request #N from …", or a squash's "… (#N)".
export const prOfSubject = (s) => { const m = /^Merge pull request #(\d+) /.exec(s ?? '') ?? /\(#(\d+)\)$/.exec(s ?? ''); return m ? Number(m[1]) : null; };
// each repo's main log by commit, made once per read of it
export const logBySha = new WeakMap();
export const mainCommitOf = (R, sha) => {
  const log = R.mainLog();
  if (!logBySha.has(log)) logBySha.set(log, new Map(log.map((c) => [c.sha, c])));
  return logBySha.get(log).get(sha) ?? null;
};
// The PR that landed a ticket's merge commit, when its subject names one; else null.
export const prOfMerge = (R, sha) => (R && sha ? prOfSubject(mainCommitOf(R, sha)?.subject) : null);
// What a merge with no ticket is, by its branch, in plain words; a branch the kit doesn't name is "other".
export const choreKind = (b) => (/^chore-devteam-sync-/.test(b) ? 'kit update' : /^chore-secret-/.test(b) ? 'secret posting' : /^chore-retro-/.test(b) ? 'retro' : /^revert-\d+-/.test(b) ? 'revert'
  : /^(dependabot|renovate)\//.test(b) ? 'dependency update' : /^chore[-/]/.test(b) ? 'chore' : /^plan\//.test(b) ? 'plan' : /^release-prep-/.test(b) ? 'release prep'
  : /^operator\//.test(b) ? 'operator change' : /^(fix|hotfix|bugfix)[-/]/.test(b) ? 'fix' : /^docs?[-/]/.test(b) ? 'docs' : /^ci[-/]/.test(b) ? 'ci'
  : /^build[-/]/.test(b) ? 'build' : 'other');
// A squash's "<slug>: " prefix, as the kit's chore pr titles one (its branch, which is gone; dots as in
// chore-devteam-sync-v0.98.0), or null.
export const squashSlug = (s) => /^([a-z][a-z0-9]*(?:[-.][a-z0-9]+)*): /.exec(s ?? '')?.[1] ?? null;
// A conventional commit's type ("fix: …", "docs(readme)!: …"), lower-cased, or null.
export const ccType = (s) => /^([a-z]+)(\([^)]*\))?!?: /i.exec(s ?? '')?.[1].toLowerCase() ?? null;
// A conventional type's kind; a type it doesn't name (feat, refactor, test, …) is none.
export const CC_KINDS = { fix: 'fix', hotfix: 'fix', bugfix: 'fix', docs: 'docs', doc: 'docs', chore: 'chore', ci: 'ci', build: 'build', deps: 'dependency update', revert: 'revert', secret: 'secret posting', secrets: 'secret posting', retro: 'retro' };
// A squash merge's kind: by its slug, as a merge's by its branch, when that names one; else by its title (a kit
// sync's "Kit sync: devteam vX", "Sync kit vX -> vY" or "Adopt devteam vX", a revert, a dependency bump, a conventional
// commit's type ("secrets: add …" a secret posting), a retro's "retro …").
export const squashKind = (s) => {
  const k = squashSlug(s) ? choreKind(squashSlug(s)) : 'other';
  return k !== 'other' ? k : /^Revert "/.test(s) ? 'revert' : /^((build|chore|fix|ci)\(deps(-dev)?\)|deps\b)|^Bump \S+ from \S+ to \S+/i.test(s) ? 'dependency update'
    : /^(Kit sync|Sync kit|Adopt devteam)\b/i.test(s) ? 'kit update' : CC_KINDS[ccType(s)] ?? (/^chore\b/i.test(s) ? 'chore' : /^plan\b/i.test(s) ? 'plan' : /^retro\b/i.test(s) ? 'retro' : 'other');
};
// A repo's release tags: each of the patterns (its components' release.tag, else v*), not a release candidate,
// by when it was made, newest first (the caller sorts those of one second), by the name git tag lists (strip=2: short
// says tags/<name> when a branch has that name too). Every tag, as a ticket's release (git tag
// --contains) counts every one: a tag on a branch never merged back is a release of the main commits it holds; one
// that holds none is dropped by the caller.
export function releasesOn(R, patterns = ['v*']) {
  const ref = R.mainRef();
  // Tags made in one second are in name order, but each component's own are in version order among the places they
  // hold there, as releasedInAt has them (those on one commit together, by name). Each one's at is a fraction of a
  // millisecond past the one before it, which tagFirst compares and an ISO date drops.
  const o = ref ? R.git(['-c', 'versionsort.suffix=-', 'for-each-ref', '--sort=version:refname', '--sort=-creatordate', '--format=%(refname:strip=2)%09%(creatordate:unix)%09%(objectname)%09%(*objectname)', ...patterns.map((p) => `refs/tags/${p}`)]) : null;
  const tags = (o ? o.split('\n') : []).filter(Boolean).map((l) => { const [tag, ct, obj, peeled] = l.split('\t'); return { tag, at: Number(ct) * 1000, commit: peeled || obj }; }).filter((t) => !isRcTag(t.tag));
  // a tag's second and component: its pattern's fixed start (the longest that fits) and what follows, up to a digit
  const starts = patterns.map((p) => p.replace(/[*?[].*/, '')).sort((a, b) => b.length - a.length);
  const own = new Map(tags.map((t) => { const s = starts.find((x) => t.tag.startsWith(x)) ?? ''; return [t, `${t.at} ${s}${t.tag.slice(s.length).replace(/\d.*/, '')}`]; }));
  const byName = [...tags].sort((a, b) => (a.tag < b.tag ? -1 : 1));
  const turns = new Map(); // each component's commits in a second, in version order, then each commit's tags, by name
  for (const t of tags) { if (!turns.has(own.get(t))) turns.set(own.get(t), new Map()); turns.get(own.get(t)).set(t.commit, []); }
  for (const t of byName) turns.get(own.get(t)).get(t.commit).push(t);
  for (const [k, m] of turns) turns.set(k, [...m.values()].flat().values());
  const nth = new Map(); // how many of each second's places are filled
  for (const [t, at] of byName.map((x) => [turns.get(own.get(x)).next().value, x.at])) { nth.set(at, (nth.get(at) ?? -1) + 1); t.at = at + nth.get(at) / 1000; }
  return tags;
}
// The tags of the patterns that hold any commit of main's first-parent line: those that hold its oldest (a tag that
// holds a line commit holds every older one). One git call for them all (git tag --contains walks each history once),
// so a checkout holding another history's tags (the kit's own, fetched into a project) pays no rev-list each. null
// when the ask failed: the caller then asks tagJoin of each.
export function tagsOnLine(R, log, patterns) {
  if (!log.length) return new Set();
  const o = R.git(['tag', '--list', ...patterns, '--contains', log.at(-1).sha, '--format=%(refname:strip=2)']);
  return typeof o === 'string' ? new Set(o.split('\n').filter(Boolean)) : null;
}
// Which of two tags a commit both hold is its release: the one made first. Tags made in one second have their order
// in at (releasesOn): with one tag pattern, the order a ticket's release is picked in (releasedInAt).
export const tagFirst = (a, b) => a.at - b.at || (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0);
// Where a tag off main's first-parent line joins it (merged later, or never): the index in log (newest first) of the
// newest commit on the line the tag holds, or null when it holds none. The line's commits a tag holds are always its
// oldest ones, so one rev-list of those it doesn't hold counts them. Kept as a fact by the tag's commit and main's
// head: main moving onto commits the tag holds (a fast-forward onto its branch) moves where it joins. Asked only of
// the tags tagsOnLine finds, so it is rare (stacks has one). A failed rev-list is no answer: not kept, asked again.
export function tagJoin(R, log, at, commit) {
  if (!log.length) return null;
  const k = `cl-join\0${R.commonDir}\0${shallowOf(R.root)}\0${log[0].sha}\0${commit}`;
  const kept = factGet(k);
  if (kept !== undefined && (kept === null || at.has(kept))) return kept === null ? null : at.get(kept);
  const out = R.git(['rev-list', '--first-parent', '--count', log[0].sha, `^${commit}`]);
  const n = typeof out === 'string' && /^\d+$/.test(out.trim()) ? Number(out.trim()) : NaN;
  if (!Number.isInteger(n)) return null;
  const sha = n < log.length ? log[n].sha : null;
  factSet(k, sha);
  return sha === null ? null : n;
}
export const CHANGELOG_RELEASES = 20;
// What lists a repo's merges with no ticket: GitHub's merge commits ("Merge pull request #N from owner/branch"),
// a squash project's "<title> (#N)" commits that land no ticket, or nothing (a rebase project's commits name no
// PR; a plain-git forge has none).
export const choresBy = (S) => (S?.forge === 'git' ? 'none' : S?.merge_method === 'rebase' ? 'rebase' : S?.merge_method === 'squash' ? 'squash' : 'merge');
// The tab's data beside progress's tickets (each with its merged_at, released_in and pr): every repo's last
// releases (and each older one a ticket is in, marked maint: false), the merges with no ticket (chores) that are
// unreleased (every one) or in those last releases, how each repo's
// chores are found (chores_by), where each repo's PRs are on GitHub, and the repos with no release tag on their main
// (untagged: a tag that holds none of main's commits, as another history's, is none; their merges stay unreleased, so
// the page says why). A repo's tags are those of its tickets' components' release.tag patterns (v* when none). A commit on main's first-parent line is
// in the first (tagFirst) of the tags that hold it, as a ticket's merge is: a tag on the line holds it and every
// older commit; one off the line, those from where it joins (tagJoin). One walk of the log, no git call per merge.
export function changelogData(items) {
  const repos = new Map(), ticketPrs = new Map(), unread = new Set();
  const comps = committedComponents().components ?? {};
  for (const t of items) {
    if (unread.has(t.repo)) continue;
    if (!repos.has(t.repo)) { if (!repoReadable(t.repo)) { unread.add(t.repo); continue; } repos.set(t.repo, new Set()); }
    for (const c of componentsOf(t).map((n) => comps[n])) repos.get(t.repo).add(isObj(c?.release) ? c.release.tag : 'v*');
  }
  for (const t of items) if (t.pr) { if (!ticketPrs.has(t.repo)) ticketPrs.set(t.repo, new Set()); ticketPrs.get(t.repo).add(t.pr); }
  if (!repos.has('home')) repos.set('home', new Set(['v*']));
  const releases = [], chores = [], pr_base = {}, chores_by = {}, untagged = [];
  // a squash titled "<id>: …" is a ticket's when id is one of this project's tickets (the kit's own chore slugs,
  // chore-secret-<stamp> or chore-retro-<date>, have a ticket id's shape too)
  const ids = tickets();
  for (const [name, pats] of repos) {
    const patterns = [...pats].sort();
    const R = repo(name);
    const spec = ghSpec(R.remote);
    // a host other than github.com is a GitHub only when the project says its forge is one (forge: 'git' is
    // plain git, whose PRs and tags have no GitHub pages)
    const onHost = !!spec && spec.split('/').length === 3;
    pr_base[name] = spec && !(onHost && R.settings?.forge === 'git') ? `https://${onHost ? '' : 'github.com/'}${spec}` : null;
    const by = (chores_by[name] = choresBy(R.settings));
    const log = R.mainLog();
    const at = new Map(log.map((c, i) => [c.sha, i]));
    // one tag a commit: two on one commit are one release (the first, as a ticket's); and any other a ticket names
    // (two components' tags on one commit: a ticket's is its own component's). A merge is still in the first only.
    const named = new Set(items.filter((t) => t.repo === name && t.released_in).map((t) => t.released_in));
    const one = new Map();
    const all = releasesOn(R, patterns);
    for (const t of all) { const o = one.get(t.commit); if (!o || tagFirst(t, o) < 0) one.set(t.commit, t); }
    const sent = all.filter((t) => one.get(t.commit) === t || named.has(t.tag));
    // each tag by where it joins the line; one holding none of main's commits is no release of this repo's (asked of
    // git once for them all, then where each tag off the line joins it)
    const onLine = sent.some((t) => !at.has(t.commit)) ? tagsOnLine(R, log, patterns) : null;
    const joined = sent.map((t) => ({ t, i: at.has(t.commit) ? at.get(t.commit) : onLine && !onLine.has(t.tag) ? null : tagJoin(R, log, at, t.commit) })).filter((x) => x.i !== null);
    if (!joined.length) untagged.push(name);
    const tags = joined.map((x) => x.t).sort((a, b) => -tagFirst(a, b));
    const kept = new Set(tags.slice(0, CHANGELOG_RELEASES).map((t) => t.tag));
    // and an older release a ticket names, with when it was tagged but not its merges with no ticket (maint: false), so
    // its card says when it was released and that its maintenance is not listed (sending every old release's would
    // grow the data with each release)
    for (const t of tags) if (kept.has(t.tag)) releases.push({ repo: name, tag: t.tag, at: new Date(t.at).toISOString() }); else if (named.has(t.tag)) releases.push({ repo: name, tag: t.tag, at: new Date(t.at).toISOString(), maint: false });
    // newest first; walking the log back, the tags holding a commit only grow
    const joins = joined.sort((a, b) => a.i - b.i);
    const ticketPr = ticketPrs.get(name) ?? new Set();
    let j = 0, rel = null, found = false;
    for (let i = 0; i < log.length; i++) {
      for (; j < joins.length && joins[j].i <= i; j++) if (!rel || tagFirst(joins[j].t, rel) < 0) rel = joins[j].t;
      const c = log[i];
      let chore = null;
      const m = /^Merge pull request #(\d+) from [^/\s]+\/(\S+)$/.exec(c.subject);
      // not a ticket's branch, nor the PR that landed one (a ticket merged into another branch, landed by its PR)
      if (m && !m[2].startsWith('ticket/') && !ticketPr.has(Number(m[1]))) chore = { id: m[2], kind: choreKind(m[2]), pr: Number(m[1]) };
      else if (!m && (by === 'squash' || by === 'merge')) {
        // a squash that lands no ticket: not a ticket's PR, nor titled with one of this project's ticket ids (a merge
        // project squashes too: a PR merged by squash, as a maintenance PR often is, lands as one "<title> (#N)")
        const q = /^(.+) \(#(\d+)\)$/.exec(c.subject);
        if (q && !ticketPr.has(Number(q[2])) && !ids.has(squashSlug(q[1]))) chore = { id: q[1], kind: squashKind(q[1]), pr: Number(q[2]), squash: true };
      }
      if (!chore) continue;
      found = true;
      if (rel && !kept.has(rel.tag)) continue;
      chores.push({ ...chore, repo: name, merged_at: new Date(c.at).toISOString(), released_in: rel ? rel.tag : null });
    }
    // merges that name their PR were found after all: a repo's setting doesn't say what its history holds
    if (found && (by === 'rebase' || by === 'none')) chores_by[name] = 'merge';
  }
  releases.sort((a, b) => b.at.localeCompare(a.at));
  return { releases, chores, pr_base, chores_by, untagged };
}
// The head a check of R reads: --sha, else this checkout's HEAD when it is a checkout of R, else
// R's main checkout's.
export const headIn = (R, shaArg) => (shaArg ? R.resolveCommit(shaArg) : cwdRepo() === R ? cwdGit(['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']) : R.resolveCommit('HEAD'));
// The repo of the checkout this command runs in (home, or a repo link's), by its git common dir.
export function cwdRepo() {
  if (cwdIsHome) return repo('home');
  if (!cwdCommon) return null;
  for (const [id, l] of Object.entries(loadSettings().links ?? {})) {
    if (!LINK_KINDS[l.kind]?.hostsComponents || !repoReadable(id)) continue;
    if (realPath(commonOf(linkLocation(id)) ?? '') === realPath(cwdCommon)) return repo(id);
  }
  return null;
}

// ===== 5. the graph (tickets and features, folded from the log) =====

