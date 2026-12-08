// What the done-elsewhere tests share: work landed on a fixture's main the way the kit lands it, so it
// is evidence `ticket done-elsewhere` takes.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { line, write } from './kit.mjs';

const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;

// A merge act as the kit logs it: "merged <branch> at <head>"
export function mergeAct(old, branch, head, { at = new Date(), by = 'supervisor', cls = branch.startsWith('ticket/') ? 'merge-word' : 'merge-chore' } = {}) {
  const dir = path.join(old, 'docs/devteam/run/log');
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, ['supervisor', 'owner'].includes(by) ? `${by}-${at.toISOString().slice(0, 7)}.jsonl` : `${by}.jsonl`), line({ op: 'new', ...(by === 'owner' ? { channel: 'cli' } : {}), type: 'act', class: cls, what: `merged ${branch} at ${head}`, refs: [branch.replace(/^ticket\//, '')], reversible: false, id: `a-${stamp(at)}-${by}`, at: at.toISOString(), by }));
}

// land(subject, file, iso): file written on a chore's branch and landed on main by the kit's own
// merge (forge git: its message, its two parents, its act), dated iso when given. Pushed. Returns the
// merge commit.
export function lander(F) {
  const { old, g } = F;
  let n = 0;
  return (subject, file, iso) => {
    const branch = `chore-land-${++n}`;
    const env = { ...process.env, ...(iso ? { GIT_COMMITTER_DATE: iso, GIT_AUTHOR_DATE: iso } : {}) };
    const git = (args) => execFileSync('git', args, { cwd: old, env, stdio: ['ignore', 'pipe', 'pipe'] });
    g(['checkout', '-q', '-b', branch], old);
    write(path.join(old, file), `${subject}\n`);
    g(['add', '-A', file], old);
    git(['commit', '-qm', subject]);
    const head = g(['rev-parse', 'HEAD'], old);
    g(['checkout', '-q', 'main'], old);
    git(['merge', '-q', '--no-ff', '-m', `${subject}\n\nMerged ${branch} at ${head}`, branch]);
    g(['branch', '-q', '-D', branch], old);
    g(['push', '-q', 'origin', 'main'], old);
    mergeAct(old, branch, head, iso ? { at: new Date(iso) } : {});
    return g(['rev-parse', 'HEAD'], old);
  };
}
