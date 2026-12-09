import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { hasTmux, write } from './kit.mjs';
import { cliRead } from './cli-source.mjs';

// The helpers test/session-start-from-origin.test.mjs and its split files share, moved verbatim from test/session-start-from-origin.test.mjs
// (kit-1205).

export const SUP = { DEVTEAM_ROLE: 'supervisor' };

export const tmux = { skip: !hasTmux && 'no tmux' };

export const git = (args, cwd, input) => execFileSync('git', args, { cwd, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();

// a branch's upstream, or null when it has none (git exits 128)
export const upstream = (cwd, b) => { try { return git(['rev-parse', '--abbrev-ref', `${b}@{u}`], cwd); } catch { return null; } };

export const hasRef = (cwd, ref) => { try { git(['rev-parse', '--verify', '--quiet', ref], cwd); return true; } catch { return false; } };

export const marker = (dir) => cliRead(fs.readFileSync, fs, path.join(dir, 'marker.txt'), 'utf8');

// marker.txt says "real" on a new commit of branch, pushed to origin
export function markReal(cwd, branch) {
  write(path.join(cwd, 'marker.txt'), 'real\n');
  git(['add', 'marker.txt'], cwd);
  git(['commit', '-qm', 'marker'], cwd);
  git(['push', '-q', 'origin', branch], cwd);
  return git(['rev-parse', 'HEAD'], cwd);
}

// a local commit on parent whose marker.txt says what, never pushed: what a session can plant
export function planted(cwd, parent, what = 'planted') {
  const blob = git(['hash-object', '-w', '--stdin'], cwd, `${what}\n`);
  const entries = git(['ls-tree', parent], cwd).split('\n').filter((l) => l.split('\t')[1] !== 'marker.txt');
  entries.push(`100644 blob ${blob}\tmarker.txt`);
  return git(['commit-tree', git(['mktree'], cwd, `${entries.join('\n')}\n`), '-p', parent, '-m', what], cwd);
}

// the start's act lines, from the live log
export const acts = (old) => fs.readdirSync(path.join(old, 'docs/devteam/run/log')).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(old, 'docs/devteam/run/log', f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((x) => x.type === 'act').map((x) => x.what);

// a window's name from "made worker <id> in <session:window> at …", closed on the fixture's own tmux server
export const closeWindow = (F, made) => execFileSync('tmux', ['kill-window', '-t', `=${/ in (\S+) at /.exec(made)[1]}`], { env: F.env({}), stdio: 'ignore' });

export const ticketJson = (id) => JSON.stringify({ title: id, feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`ch/${id}/**`], done_when: ['the tidy check passes in CI'] });
