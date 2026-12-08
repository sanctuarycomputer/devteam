import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture } from './kit.mjs';

// The helpers test/validate-parts.test.mjs and its split files share, moved verbatim from test/validate-parts.test.mjs
// (kit-1205).

export const SUP = { DEVTEAM_ROLE: 'supervisor' };

// A project whose main lists split files, with chore tickets on them. A ticket's touches are set
// with ticket set; validate and ready are the supervisor's.
export const editSettings = (dir, fn) => {
  const f = path.join(dir, 'docs/devteam/project/settings.md');
  const txt = fs.readFileSync(f, 'utf8');
  const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
  const j = JSON.parse(m[1]);
  fn(j);
  fs.writeFileSync(f, txt.replace(m[1], () => JSON.stringify(j, null, 2)));
};

export function partsProject(name, split) {
  const F = fleetFixture(name);
  F.split = (list) => {
    editSettings(F.old, (j) => { j.split_files = list; });
    F.g(['commit', '-qam', `split_files ${list.length}`], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
  };
  F.split(split);
  F.ticket = (id, touches, extra = {}) => F.ok(F.old, ['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'chores', component: 'app', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches, done_when: ['the part is changed'], notes: 'a test ticket', ...extra })], SUP);
  F.touches = (id, touches) => F.ok(F.old, ['ticket', 'set', id, '--json', JSON.stringify({ touches })], SUP);
  F.validate = (env = {}) => { const r = F.run(F.old, ['validate'], { ...SUP, ...env }); return `${r.out}\n${r.err}`; };
  // D4's line for a pair: they share a footprint (a warning: they take turns, or both running, they can collide)
  F.d4 = (a, b, env) => F.validate(env).split('\n').filter((l) => [`${a} and ${b}`, `${b} and ${a}`].some((p) => l.includes(`${p} share `) || l.includes(`${p} are both running and share `)));
  return F;
}

export const DT = 'docs/devteam/scripts/devteam.mjs';
