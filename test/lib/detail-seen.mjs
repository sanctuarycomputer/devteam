// detail <qid> takes --seen, what it showed the supervisor (PR #961 round 16). A test that isn't about
// --seen looks first, as the supervisor does, and passes on what it saw.
import fs from 'node:fs';
import path from 'node:path';
export const SEEN = /--seen (s-[0-9a-f]{12})/;
export function seenIn(F) {
  const run = F.runIn;
  const look = (cwd, args, role) => {
    if (args[0] !== 'detail' || args.length < 3 || args.includes('--seen') || args.includes('--help')) return args;
    const s = SEEN.exec(run(cwd, args.slice(0, 2), role).out)?.[1];
    return s ? [...args, '--seen', s] : args;
  };
  // --applied-in needs its worker told first (round 17): a test that isn't about that tells it
  const tell = (cwd, args, role) => { const i = args.indexOf('--applied-in'); if (args[0] === 'detail' && i > 0) run(cwd, ['send', args[i + 1], 'the owner answered: see the question'], role); return look(cwd, args, role); };
  F.seen = look;
  F.runIn = (cwd, args, role, ...r) => run(cwd, tell(cwd, args, role), role, ...r);
  const ok = F.okIn;
  F.okIn = (cwd, args, role, ...r) => ok(cwd, tell(cwd, args, role), role, ...r);
  return F;
}
export const owedIds = (out) => [...out.matchAll(/^ {2}owed (w-[0-9a-f]{12}): /gm)].map((m) => m[1]);
// the owner's log file on this machine, and a line of theirs held back as if written on another one
export const ownerLog = (F) => { const d = path.join(F.old, 'docs/devteam/run/log'); return path.join(d, fs.readdirSync(d).filter((f) => /^owner.*\.jsonl$/.test(f)).sort().pop()); };
export const elsewhere = (F, write) => { const f = ownerLog(F); const was = fs.readFileSync(f, 'utf8'); write(); const line = fs.readFileSync(f, 'utf8').slice(was.length); fs.writeFileSync(f, was); return () => fs.appendFileSync(f, line); };
