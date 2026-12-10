// merge's pin check (kit-957; kit-sync@2's checks, kit-install@1). Checks are numbered as in the
// ticket's spec (M1 to M9). Each test is a fixture instance (the kit copied in, init, main pushed to a
// bare origin, forge "git", upstream_base v0.100.0, main pinned to 0.100.0) merging chore PRs as the
// supervisor, against test/lib/fake-registry.mjs (a loopback registry, a fake npm first on PATH, and
// statements signed by the fake's own test CA) and a fake upstream of this file's: the kit at v0.100.0,
// v0.101.0 (one governance file changed) and v1.0.0 (the launcher's marker as devteam.mjs's second
// line), all on its main, reached through url.insteadOf in the registry's HOME.
// This part: the pair's version and bytes, and the .kit path.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { setup } from './lib/kit-1204-merge-pin-check.mjs';

const { g, packagePinPair, pairOf, editSettings, instance, sync } = await setup();

test('M4 a pin of another version than the head\'s upstream_base, and a deleted pair, are refused with both fixes', async () => {
  const I = await instance('m4');
  const q = I.answered();
  const fixes = /restore main's pair \(git checkout origin\/main -- docs\/devteam\/package\.json docs\/devteam\/package-lock\.json, which needs no registry\) or run devteam\.mjs package pin v0\.10[01]\.0/;
  const A = I.pr('wrong-version', { pin: '0.101.0' });
  const a = I.dt([...A.args, '--approved', q, '--dry-run']);
  assert.notEqual(a.status, 0, 'M4 another version: refused');
  assert.match(a.out, /pins @sanctuarycomputer\/devteam@0\.101\.0, but upstream_base at its head is "v0\.100\.0"/, 'M4 another version: named');
  assert.match(a.out, fixes, 'M4 another version: both fixes');
  for (const [slug, opts] of [['deleted', { pin: 'delete' }], ['sync-deleted', { pin: 'delete', set: 'v0.101.0', tag: 'v0.101.0', files: ['governance/quality.md'] }]]) {
    const D = I.pr(slug === 'sync-deleted' ? 'devteam-sync-v0.101.0' : slug, opts);
    const d = I.dt([...D.args, '--approved', q, '--dry-run']);
    assert.notEqual(d.status, 0, `M4 ${slug}: refused`);
    assert.match(d.out, /deletes the pin pair \(docs\/devteam\/package\.json, docs\/devteam\/package-lock\.json missing at its head\)/, `M4 ${slug}: named`);
    assert.match(d.out, fixes, `M4 ${slug}: both fixes`);
  }
  // a pair whose fields are right but whose bytes aren't packagePinPair's: refused, the registry up or not
  const odd = Object.fromEntries(Object.entries(pairOf('0.101.0')).map(([k, t]) => [k, k === 'package.json' ? t.replace('\n}\n', ',\n  "scripts": {}\n}\n') : t]));
  const J = await instance('m4-unreachable', { fail: 'unreachable' });
  for (const [X, label] of [[J, 'registry unreachable'], [I, 'registry up']]) {
    const B = X.pr('odd-bytes', { pin: odd, set: 'v0.101.0' });
    const b = X.dt([...B.args, '--approved', X === I ? q : X.answered(), '--dry-run']);
    assert.notEqual(b.status, 0, `M4 other bytes, ${label}: refused`);
    assert.match(b.out, /its pin isn't a pin of @sanctuarycomputer\/devteam, main's package_name \(its bytes are not packagePinPair's\)/, `M4 other bytes, ${label}: named`);
  }
  // an upstream_base that isn't a string, in a sync: a refusal line, never a stack trace (plan-2 P2-2)
  const T = I.pr('devteam-sync-v0-101-0', { tag: 'v0.101.0', files: ['governance/quality.md'], pin: '0.101.0', edit: (w) => editSettings(w, (x) => ({ ...x, upstream_base: 5 })) });
  const t = I.dt([...T.args, '--approved', q, '--dry-run']);
  assert.notEqual(t.status, 0, 'M4 a number upstream_base: refused');
  assert.doesNotMatch(t.out, /TypeError|    at /, `M4 a number upstream_base: no throw (${t.out.slice(0, 600)})`);
  assert.match(t.out, /pins @sanctuarycomputer\/devteam@0\.101\.0, but upstream_base at its head is 5/, 'M4 a number upstream_base: named');
  // a DEVTEAM_NPM_REGISTRY npmRun refuses (not http://127.0.0.1:<port>/): the merge is refused, never a layout-1 skip (final-1 F2)
  const X = I.pr('pin-bad-registry', { pin: '0.101.0', set: 'v0.101.0' });
  const x = I.dt([...X.args, '--approved', q, '--dry-run'], { DEVTEAM_NPM_REGISTRY: 'http://localhost:1/' });
  assert.notEqual(x.status, 0, `M4 a bad DEVTEAM_NPM_REGISTRY: refused (${x.out})`);
  assert.match(x.out, /can't check the pin @sanctuarycomputer\/devteam@0\.101\.0: .*DEVTEAM_NPM_REGISTRY/, 'M4 a bad DEVTEAM_NPM_REGISTRY: named');
  assert.doesNotMatch(x.out, /pin: can't verify/, 'M4 a bad DEVTEAM_NPM_REGISTRY: not a skip');
  // a branch with no merge base with main: refused, never unchecked
  const w = path.join(path.dirname(I.root), 'wt-orphan');
  g(['worktree', 'add', '-q', '--detach', w, 'origin/main'], I.root);
  g(['checkout', '-q', '--orphan', 'chore-orphan'], w);
  g(['commit', '-qm', 'orphan'], w);
  g(['push', '-q', 'origin', 'chore-orphan'], w);
  const o = I.dt(['merge', '--chore', 'orphan', '--title', 'chore-orphan: orphan', '--body-file', path.join(path.dirname(I.root), 'body.md'), '--approved', q, '--dry-run']);
  assert.notEqual(o.status, 0, 'M4 no merge base: refused, exit');
  assert.match(o.out, /can't find where [0-9a-f]{12} meets origin\/main, so its pin and docs\/devteam\/\.kit can't be checked/, 'M4 no merge base: refused');
});

test('M8 a PR that adds or changes a path under docs/devteam/.kit is refused, whatever the approval, naming the path', async () => {
  const I = await instance('m8');
  const q = I.answered();
  for (const p of ['docs/devteam/.kit/x', 'docs/devteam/.KIT/x', 'docs/devteam/.kit./x', 'docs/DevTeam/.kit/x', 'docs/devteam/KIT~1/x', 'docs/devteam/.k\u200cit/x', 'docs/devteam/.kit', 'docs/devteam/.kit:x', 'docs/devteam/.kit::$INDEX_ALLOCATION/x', 'docs/devteam/.kit\\x', 'docs/DEVTEA~1/.kit/x']) {
    const slug = `kit-${crypto.createHash('sha1').update(p).digest('hex').slice(0, 8)}`;
    const P = I.pr(slug, { edit: (w) => { fs.mkdirSync(path.dirname(path.join(w, p)), { recursive: true }); fs.writeFileSync(path.join(w, p), 'x\n'); g(['add', '-f', '--', p], w); } });
    const r = I.dt([...P.args, '--approved', q, '--dry-run']);
    assert.notEqual(r.status, 0, `M8 ${JSON.stringify(p)}: refused`);
    assert.ok(r.out.includes(`adds or changes ${p}: docs/devteam/.kit holds this machine's installs and is never committed`), `M8 ${JSON.stringify(p)}: named (${r.out})`);
  }
  const P = I.pr('kitten', { edit: (w) => { fs.mkdirSync(path.join(w, 'docs/devteam/.kitten'), { recursive: true }); fs.writeFileSync(path.join(w, 'docs/devteam/.kitten/x'), 'x\n'); } });
  const kr = I.dt([...P.args, '--approved', q, '--dry-run']);
  assert.equal(kr.status, 0, `M8 .kitten merges (${kr.out})`);
  assert.doesNotMatch(kr.out, /never committed/, 'M8 .kitten is not .kit');
  // a path under .kit main holds already (committed before this rule): a PR that deletes it is not refused for it
  fs.mkdirSync(path.join(I.root, 'docs/devteam/.kit'), { recursive: true });
  fs.writeFileSync(path.join(I.root, 'docs/devteam/.kit/old'), 'x\n');
  g(['add', '-f', 'docs/devteam/.kit/old'], I.root);
  g(['commit', '-qm', 'a .kit path from before'], I.root);
  g(['push', '-q', 'origin', 'HEAD:main'], I.root);
  const D = I.pr('kit-gone', { edit: (w) => g(['rm', '-q', 'docs/devteam/.kit/old'], w) });
  const dr = I.dt([...D.args, '--approved', q, '--dry-run']);
  assert.equal(dr.status, 0, `M8 deleting a .kit path merges (${dr.out})`);
  assert.doesNotMatch(dr.out, /never committed/, 'M8 deleting a .kit path is not refused');
  // a path with a newline is named quoted, never as two lines (task-1 T1-8)
  const nl = 'docs/devteam/.kit/a\nb';
  const NL = I.pr('kit-newline', { edit: (w) => { fs.mkdirSync(path.join(w, 'docs/devteam/.kit'), { recursive: true }); fs.writeFileSync(path.join(w, nl), 'x\n'); g(['add', '-f', '--', nl], w); } });
  const nr = I.dt([...NL.args, '--approved', q, '--dry-run']);
  assert.notEqual(nr.status, 0, 'M8 a newline path: refused');
  assert.ok(nr.out.includes(`adds or changes ${JSON.stringify(nl)}: docs/devteam/.kit`), `M8 a newline path: named quoted (${nr.out})`);
});
