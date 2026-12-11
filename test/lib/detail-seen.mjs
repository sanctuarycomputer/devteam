// detail <qid> --applied-in names the question's own ticket, begun before the answer, so its worker hears the
// answer first (PR #961 round 17): a test that isn't about that tells it.
export function seenIn(F) {
  const run = F.runIn;
  const tell = (cwd, args, role) => { const i = args.indexOf('--applied-in'); if (args[0] === 'detail' && i > 0) run(cwd, ['send', args[i + 1], 'the owner answered: see the question'], role); return args; };
  F.runIn = (cwd, args, role, ...r) => run(cwd, tell(cwd, args, role), role, ...r);
  const ok = F.okIn;
  F.okIn = (cwd, args, role, ...r) => ok(cwd, tell(cwd, args, role), role, ...r);
  return F;
}
