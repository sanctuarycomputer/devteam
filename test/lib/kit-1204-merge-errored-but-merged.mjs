// kit-1204: the module-level code of test/merge-errored-but-merged.test.mjs that every part reads (its :21 to
// :145 and :312 to :318), moved as written into setup(): each part calls it.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { multiFixture, write, json, review } from './kit.mjs';
import { readyInHome, recordsFixture } from './multirepo-home-fixture.mjs';
import { cliRead } from './cli-source.mjs';


export async function setup() {
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  const VERIF = '| Done-when | Command | Result |\n|---|---|---|\n| s | t | pass |\n';
  const REFUSED = /gh pr merge refused \(did the head move\?\); verify from the start/;
  // A gh that never answers hangs this long, far past the bound merge is given here (GH_BOUND, through
  // DEVTEAM_GH_TIMEOUT_MS); a merge that waits on it can't finish inside WITHIN, so an unbounded call
  // turns the check red at about HANG_MS rather than hanging the suite. Twelve such reds (nine hung gh
  // calls, three hung fetches) wait ~24 minutes, so on CI a regressed bound shows as the 300 s watchdog stopping this file, not as named not-ok lines:
  // run the file here to see which check failed. The same holds for the hung fetches after a landing
  // (C11, R9, R10, kit-791; their bound is DEVTEAM_GIT_TIMEOUT_MS). The knob counts only while
  // DEVTEAM_TEST is set (kit-793), so GH_BOUND sets both.
  const HANG_MS = 120000;
  const GH_BOUND = { DEVTEAM_TEST: '1', DEVTEAM_GH_TIMEOUT_MS: '5000' };
  const WITHIN = 60000;
  const timed = (fn) => { const t0 = Date.now(); const r = fn(); return { ...r, ms: Date.now() - t0 }; };

  // A gh first on PATH. pr view answers the file pr.json; pr list answers no merged PR. pr merge runs
  // merge.sh when it exists (the merge GitHub makes: into the bare origin), marks the PR merged-at-gh,
  // prints an error and exits 1, as a gh that errored. Each pr view after that logs its working
  // directory to views.log and its time in milliseconds to times.log and, once `lag` such reads have
  // answered as before, copies after.json over pr.json (what GitHub says once it has finished); with
  // fail-views-after, every pr view after it fails. With hangs-merge, pr merge marks the PR
  // merged-at-gh and then never answers (it exits 1 after HANG_MS, far past the bound merge is given);
  // with hangs-views-after, so does each pr view after it. With hangs-on, any call whose arguments hold
  // one of its lines never answers, from the start (kit-793: the reads before and in the gates). Each
  // hang is an exec of node, so the kill at merge's timeout reaches the process that hangs; it ignores
  // SIGTERM, so only merge's SIGKILL ends it.
  function ghStandIn(F, pr) {
    const dir = path.join(F.base, 'gh-stand-in');
    const bin = path.join(dir, 'bin');
    const log = path.join(dir, 'gh.log');
    const views = path.join(dir, 'views.log');
    const times = path.join(dir, 'times.log');
    const prFile = path.join(dir, 'pr.json');
    const after = path.join(dir, 'after.json');
    const lag = path.join(dir, 'lag');
    const mergedAt = path.join(dir, 'merged-at-gh');
    const failAfter = path.join(dir, 'fail-views-after');
    const mergeSh = path.join(dir, 'merge.sh');
    const hangsMerge = path.join(dir, 'hangs-merge');
    const hangsViews = path.join(dir, 'hangs-views-after');
    const hangsOn = path.join(dir, 'hangs-on');
    const hang = `exec "${process.execPath}" -e "process.on('SIGTERM', () => {}); setTimeout(() => process.exit(1), ${HANG_MS})"`;
    write(prFile, JSON.stringify(pr));
    write(path.join(bin, 'gh'), [
      '#!/bin/sh',
      `echo "$@" >> "${log}"`,
      `if [ -f "${hangsOn}" ] && echo "$*" | grep -qF -f "${hangsOn}"; then ${hang}; fi`,
      'case "$1 $2" in',
      '  "pr view")',
      `    if [ -f "${mergedAt}" ]; then`,
      `      pwd >> "${views}"`,
      `      "${process.execPath}" -p "Date.now()" >> "${times}"`,
      `      [ -f "${failAfter}" ] && exit 1`,
      `      [ -f "${hangsViews}" ] && ${hang}`,
      `      n=$(cat "${lag}" 2>/dev/null || echo 0)`,
      `      if [ "$n" -gt 0 ]; then echo $((n - 1)) > "${lag}"; elif [ -f "${after}" ]; then cp "${after}" "${prFile}"; fi`,
      '    fi',
      `    exec cat "${prFile}" ;;`,
      `  "pr list") echo '[]'; exit 0 ;;`,
      '  "pr merge")',
      `    if [ -f "${mergeSh}" ]; then sh "${mergeSh}" >/dev/null 2>&1 || exit 2; fi`,
      `    touch "${mergedAt}"`,
      `    [ -f "${hangsMerge}" ] && ${hang}`,
      '    echo "GraphQL: something went wrong" >&2; exit 1 ;;',
      'esac',
      'exit 1',
      '',
    ].join('\n'));
    fs.chmodSync(path.join(bin, 'gh'), 0o755);
    const calls = () => (fs.existsSync(log) ? cliRead(fs.readFileSync, fs, log, 'utf8').split('\n').filter(Boolean) : []);
    return {
      env: { PATH: `${bin}${path.delimiter}${process.env.PATH}` },
      calls,
      prMerges: () => calls().filter((c) => c.startsWith('pr merge ')),
      // the working directory of each pr view after the merge (the state reads)
      stateReads: () => (fs.existsSync(views) ? cliRead(fs.readFileSync, fs, views, 'utf8').split('\n').filter(Boolean) : []),
      // when each of those reads ran, in milliseconds
      readTimes: () => (fs.existsSync(times) ? cliRead(fs.readFileSync, fs, times, 'utf8').split('\n').filter(Boolean).map(Number) : []),
      // after pr merge, GitHub answers this PR, once `lagReads` reads have answered as before
      answersAfter: (p, lagReads = 0) => { write(after, JSON.stringify(p)); write(lag, `${lagReads}\n`); },
      // after pr merge, every pr view fails (GitHub can't be read)
      failsAfter: () => write(failAfter, ''),
      // pr merge never answers (GitHub took the call and went quiet)
      hangsMerge: () => write(hangsMerge, ''),
      // after pr merge, every pr view never answers
      hangsAfter: () => write(hangsViews, ''),
      // every call whose arguments hold one of these never answers (kit-793)
      hangsOn: (...parts) => write(hangsOn, `${parts.join('\n')}\n`),
      // pr merge really merges origin's `from` onto origin's `onto`, in a clone of `bare` of its own
      merges: (bare, onto, from) => {
        const clone = path.join(dir, 'github');
        F.g(['clone', '-q', bare, clone], F.base);
        const g = `git -C '${clone}' -c user.email=gh@example.test -c user.name=github`;
        write(mergeSh, `set -e\n${g} fetch -q origin ${onto} ${from}\n${g} checkout -q -B ${onto} origin/${onto}\n${g} merge -q --no-ff -m 'Merge pull request from ${from}' origin/${from}\n${g} push -q origin HEAD:refs/heads/${onto}\n`);
      },
    };
  }
  const tipOf = (F, co, branch) => { F.g(['fetch', '-q', 'origin'], co); return F.g(['rev-parse', `origin/${branch}`], co); };
  const landedOn = (F, co, sha, branch) => { F.g(['fetch', '-q', 'origin'], co); try { F.g(['merge-base', '--is-ancestor', sha, `origin/${branch}`], co); return true; } catch { return false; } };
  const acts = (F) => json(F.okIn(F.old, ['log', '--type', 'act', '--json']));
  const mergeActs = (F, id) => acts(F).filter((a) => a.class === 'merge-word' && (a.refs ?? []).includes(id));
  const recordsActs = (F, id) => acts(F).filter((a) => a.class === 'merge-word' && String(a.what).startsWith(`merged home's ticket/${id} at `));

  // console on forge github: a ticket ready to merge, records with its code, and an open, clean PR #7
  // at its head as the stand-in's pr view answers it.
  function readyOnGithub(F, id, prExtra = {}, gates = { test: 'true' }) {
    const links = json(F.okIn(F.old, ['settings'])).links;
    F.lines({ ...F.STD, console: { link: 'console' }, companion: { link: 'companion' } }, { links: { ...links, console: { ...links.console, forge: 'github', gates } } });
    F.ticket(id, { touches: ['src/**'] });
    const w = path.join(F.old, '.worktrees', id);
    F.g(['worktree', 'add', '-q', '-b', `ticket/${id}`, w, 'origin/trunk'], F.console);
    const tdir = path.join(w, `docs/devteam/project/tickets/${id}`);
    write(path.join(tdir, 'spec.md'), '# spec\n');
    write(path.join(tdir, 'plan.md'), '# plan\n\n## TL;DR\n\n- x\n');
    write(path.join(tdir, 'verification.md'), VERIF);
    write(path.join(w, 'src/main.js'), 'changed\n');
    F.g(['add', '-A'], w); F.g(['commit', '-qm', `${id}: work`], w);
    write(path.join(tdir, 'reviews/final-1.md'), review('reviewer-b', F.g(['rev-parse', 'HEAD'], w)));
    F.g(['add', '-A'], w); F.g(['commit', '-qm', 'review'], w); F.g(['push', '-q', 'origin', `ticket/${id}`], w);
    F.okIn(F.old, ['act', '--class', 'approve-spec', '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'ok'], SUP);
    F.okIn(F.old, ['act', '--class', 'approve-plan', '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'ok'], SUP);
    const sha = F.g(['rev-parse', 'HEAD'], w);
    const pr = { number: 7, headRefOid: sha, title: `${id}: work`, body: '## One-way doors\n\nNone.\n', isDraft: false, mergeStateStatus: 'CLEAN', state: 'OPEN', url: 'https://example.test/pr/7', statusCheckRollup: [], ...prExtra };
    return { sha, pr, gh: ghStandIn(F, pr) };
  }

  // Records in home with home on forge github and console on forge git: the stand-in answers home's
  // records PR #9 (open, clean, at the records head) and its pr merge can really merge home's
  // ticket/<id> into home's main.
  function recordsOnGithub(F, id) {
    const links = json(F.okIn(F.old, ['settings'])).links;
    F.lines({ ...F.STD, console: { link: 'console' }, companion: { link: 'companion' } }, { forge: 'github', links: { ...links, console: { ...links.console, records: 'home', forge: 'git', gates: { test: 'true' } } } });
    const r0 = readyInHome(F, id);
    const pr = { number: 9, headRefOid: r0.head, isDraft: false, mergeStateStatus: 'CLEAN', state: 'OPEN', statusCheckRollup: [] };
    return { r0, pr, gh: ghStandIn(F, pr) };
  }
  return { SUP, VERIF, REFUSED, HANG_MS, GH_BOUND, WITHIN, timed, ghStandIn, tipOf, landedOn, acts, mergeActs, recordsActs, readyOnGithub, recordsOnGithub };
}
