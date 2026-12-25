// kit-863: the names rule, exterior-drift, version 1 and what exterior show prints.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { EXT, EXTERIOR, lines, STRAT, withProject, world2 } from './lib/kit-1202-exterior-plain.mjs';
import { json, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const world = (f) => cliRead(fs.readFileSync, fs, new URL(`./fixtures/world/${f}`, import.meta.url), 'utf8');

// a rival the strategy doesn't name, with its page: free on a private repo, held on any other
const ZORBLY = `${EXTERIOR.replace('## Vendors', '### Zorbly\n\nIt syncs notes too. [Its page](https://zorbly.example/plans) says how (read 2026-11-20).\n\n## Vendors')}`;
test('N the names rule: free on a private repo; on any other, over every pushed version, against origin main\'s files', withProject('x-names', {}, async (W, check) => {
  await check('N1 on a private repo a draft naming a rival the strategy doesn\'t passes exterior check and chore pr', () => {
    W.setVisibility('private');
    write(path.join(W.old, EXT), ZORBLY);
    const r = W.run(['exterior', 'check']);
    assert.equal(r.status, 0, `N1 exterior check passes\n${r.text}`);
    assert.doesNotMatch(r.out, /Zorbly|zorbly/, `N1 no name line\n${r.out}`);
    fs.rmSync(path.join(W.old, EXT));
    const p = W.chorePr('priv', (w) => write(path.join(w, EXT), ZORBLY));
    assert.equal(p.status, 0, `N1 chore pr pushes\n${p.text}`);
    assert.ok(p.pushed(), 'N1 pushed');
  });
  await check('N2 on a public repo the heading is refused and never cleared by naming it; on an unknown one too, saying so', () => {
    for (const v of ['public', 'unknown']) {
      W.setVisibility(v);
      write(path.join(W.old, EXT), ZORBLY);
      const r = W.run(['exterior', 'check']);
      assert.equal(r.status, 1, `N2 ${v}: exterior check exits 1\n${r.text}`);
      assert.match(r.out, /^error: exterior\.md: "Zorbly" \(a ### heading\) is not named whole in origin main's strategy\.md or its dependency names/m, `N2 ${v}: refused\n${r.out}`);
      fs.rmSync(path.join(W.old, EXT));
      const p = W.chorePr(`pub-${v}`, (w) => write(path.join(w, EXT), ZORBLY), ['--names-checked', 'Zorbly,zorbly.example']);
      assert.notEqual(p.status, 0, `N2 ${v}: chore pr refuses with the names checked\n${p.text}`);
      assert.match(p.text, /"Zorbly" \(a ### heading\)/, `N2 ${v}: names the heading\n${p.text}`);
      if (v === 'unknown') assert.match(p.text, /visibility is unknown/, 'N2 unknown: says so');
      assert.ok(!p.pushed(), `N2 ${v}: nothing pushed`);
    }
  });
  await check('N3 every pushed version: a heading and a word an earlier commit carries, gone at the head, still hold, naming the commit', () => {
    W.setVisibility('public');
    const w = W.wtOf('hist');
    W.ok(['chore', 'start', 'hist']);
    write(path.join(w, EXT), ZORBLY.replace('It syncs notes too.', 'It syncs notes too, as Brindle does.'));
    W.g(['add', '-A'], w);
    W.g(['commit', '-qm', 'hand'], w);
    const hand = W.g(['rev-parse', 'HEAD'], w).slice(0, 12);
    write(path.join(w, EXT), EXTERIOR);
    const p = W.run(['chore', 'pr', 'hist', '--title', 'hist']);
    assert.notEqual(p.status, 0, `N3 chore pr refuses\n${p.text}`);
    assert.match(p.text, new RegExp(`"Zorbly" \\(a ### heading\\)[^\\n]*commit ${hand} carries it`), `N3 the heading, in ${hand}\n${p.text}`);
    assert.match(p.text, new RegExp(`"Brindle" \\(word\\) in ${hand}`), `N3 the word, in ${hand}\n${p.text}`);
    assert.match(p.text, new RegExp(`"zorbly\\.example" \\(link host\\) in ${hand}`), `N3 the host, in ${hand}\n${p.text}`);
    const sha = W.commitOn('hist2', (x) => write(path.join(x, EXT), ZORBLY.replace('It syncs notes too.', 'It syncs notes too, as Brindle does.')));
    const sha2 = W.commitOn('hist2', (x) => write(path.join(x, EXT), EXTERIOR));
    const c = W.checkPr('chore-hist2', sha2);
    assert.match(lines(c.out, 'fail').join('\n'), new RegExp(`"Zorbly" \\(a ### heading\\)[^\\n]*commit ${sha.slice(0, 12)} carries it`), `N3 check-pr fails the earlier version's heading\n${c.out}`);
    assert.match(lines(c.out, 'fail').join('\n'), /names "zorbly\.example" \(link host\) in /, `N3 check-pr fails its host\n${c.out}`);
    assert.match(lines(c.out, 'fail').join('\n'), new RegExp(`names "Brindle" \\(word\\) in ${sha.slice(0, 12)}`), `N3 check-pr fails the earlier version's word, naming its commit\n${c.out}`);
  });
  await check('N4 the branch\'s own strategy allows nothing; origin main\'s does, a heading named whole', () => {
    W.setVisibility('public');
    const own = W.chorePr('own', (w) => { write(path.join(w, STRAT), `${world2('strategy.md')}\nZorbly is a rival.\n`); write(path.join(w, EXT), ZORBLY); });
    assert.notEqual(own.status, 0, `N4 the branch's strategy allows nothing\n${own.text}`);
    assert.match(own.text, /"Zorbly" \(a ### heading\)/, 'N4 refused');
    const sha = W.commitOn('own2', (w) => { write(path.join(w, STRAT), `${world2('strategy.md')}\nZorbly is a rival; its page is zorbly.example.\n`); write(path.join(w, EXT), ZORBLY); });
    assert.match(lines(W.checkPr('chore-own2', sha).out, 'fail').join('\n'), /"Zorbly" \(a ### heading\)/, 'N4 check-pr: the branch\'s strategy allows nothing');
    W.onMain({ [STRAT]: `${world2('strategy.md')}\nZorbly is a rival; its page is zorbly.example.\n` });
    write(path.join(W.old, EXT), ZORBLY);
    const r = W.run(['exterior', 'check']);
    assert.equal(r.status, 0, `N4 named on origin main: passes\n${r.text}`);
    assert.doesNotMatch(r.out, /Zorbly|zorbly/, `N4 no name line\n${r.out}`);
    fs.rmSync(path.join(W.old, EXT));
  });
  await check('N5 a draft holding nothing asks gh nothing, at exterior check, chore pr and check-pr, and leaves the visibility record as it was', () => {
    W.setVisibility('public');
    const rec = path.join(W.old, 'docs/devteam/run/repo-visibility.json');
    const before = fs.existsSync(rec) ? cliRead(fs.readFileSync, fs, rec, 'utf8') : null;
    W.clearGh();
    write(path.join(W.old, EXT), EXTERIOR);
    const r = W.run(['exterior', 'check']);
    assert.equal(r.status, 0, `N5 exterior check passes\n${r.text}`);
    fs.rmSync(path.join(W.old, EXT));
    const p = W.chorePr('clean', (w) => write(path.join(w, EXT), EXTERIOR.replace('The most important come first.', 'The most important come first, always.')));
    assert.equal(p.status, 0, `N5 chore pr pushes\n${p.text}`);
    const sha = W.commitOn('clean2', (x) => write(path.join(x, EXT), EXTERIOR.replace('The most important come first.', 'The most important come first; the rest follow.')));
    const c = W.checkPr('chore-clean2', sha);
    assert.doesNotMatch(c.out, /exterior\.md (breaks|names)|\(a ### heading\)/, `N5 check-pr has no exterior line\n${c.out}`);
    assert.deepEqual(W.visCalls(), [], 'N5 no gh repo view');
    assert.equal(fs.existsSync(rec) ? cliRead(fs.readFileSync, fs, rec, 'utf8') : null, before, 'N5 the visibility record unchanged');
  });
}));

test('D exterior-drift from headings, only where the repo was last known public', withProject('x-drift', { exterior: world2('exterior.md') }, async (W, check) => {
  const drift = () => W.findings(['exterior-drift']).map((f) => [f.key, f.severity, f.subject]);
  await check('D1 a heading main\'s strategy no longer names: one exterior-drift, keyed by it; a body word dropped raises none', () => {
    W.record('public');
    assert.deepEqual(drift(), [], 'D1 none while named');
    W.onMain({ [STRAT]: world2('strategy.md').replace('Notes stay plain text, where Ledgerpad locks them in. Its page is ledgerpad.example.', 'Notes stay plain text.').replace('It follows the Open Notes Format.', 'It follows an open format.') });
    assert.deepEqual(drift().sort(), [['ledgerpad', 'low', 'exterior'], ['open notes format', 'low', 'exterior']], 'D1 once per heading');
    W.ok(['observe-metrics']);
    W.ok(['observe-metrics']);
    assert.equal(W.logLines().filter((x) => x.type === 'observation' && x.kind === 'exterior-drift').length, 2, 'D1 one observation per name');
  });
  await check('D2 last known private, unknown, or no record: none', () => {
    for (const v of ['private', 'unknown']) { W.record(v); assert.deepEqual(drift(), [], `D2 ${v}`); }
    fs.rmSync(path.join(W.old, 'docs/devteam/run/repo-visibility.json'));
    assert.deepEqual(drift(), [], 'D2 no record');
  });
  await check('D3 a dependency name allows a heading', () => {
    W.record('public');
    W.onMain({ [EXT]: world2('exterior.md').replace('### Ledgerpad', '### inkwell-sync'), [STRAT]: world2('strategy.md') });
    assert.deepEqual(drift(), [], 'D3 none');
  });
}));

test('M version 1 on main, and a version 1 draft', withProject('x-v1', { strategy: world('strategy.md'), self: world('self.md'), exterior: world('exterior.md'), files: { 'app/main.js': 'a\n', 'app/plugins/api.js': 'a\n', 'sync/server.js': 's\n', 'deploy/sync.yml': 'd\n' } }, async (W, check) => {
  await check('M1 validate says nothing of a version 1 exterior.md on main', () => {
    const r = W.run(['validate']);
    assert.doesNotMatch(r.text, /exterior\.md/, `M1 validate\n${r.text}`);
  });
  await check('M2 one exterior-drift (exterior@1) and nothing else, even public with the strategy moved', () => {
    W.record('public');
    W.onMain({ [STRAT]: `${world('strategy.md')}\nA new aim.\n` });
    assert.deepEqual(W.findings(['exterior-drift', 'exterior-stale']).map((f) => [f.kind, f.key, f.severity]), [['exterior-drift', 'exterior@1', 'low']], 'M2 one drift');
    assert.match(W.findings(['exterior-drift'])[0].suggestion, /plain document/, 'M2 asks for the plain version');
  });
  await check('M3 a version 1 draft is refused by exterior check, chore pr and check-pr', () => {
    const draft = `${world('exterior.md')}\nOne more line.\n`;
    write(path.join(W.old, EXT), draft);
    const r = W.run(['exterior', 'check']);
    assert.equal(r.status, 1, `M3 exterior check\n${r.text}`);
    assert.match(r.out, /^error: exterior\.md: exterior\.md holds a fenced exterior block at line \d+: a plain document has none/m, `M3 exterior check names the block\n${r.out}`);
    W.g(['checkout', '--', EXT], W.old);
    const p = W.chorePr('v1', (w) => write(path.join(w, EXT), draft));
    assert.notEqual(p.status, 0, `M3 chore pr refuses\n${p.text}`);
    assert.match(p.text, /fenced exterior block/, `M3 chore pr names the block\n${p.text}`);
    const sha = W.commitOn('v1b', (w) => write(path.join(w, EXT), draft));
    assert.match(lines(W.checkPr('chore-v1b', sha).out, 'fail').join('\n'), /exterior\.md breaks exterior@2 at [0-9a-f]{12}: exterior\.md holds a fenced exterior block/, 'M3 check-pr fails it');
  });
  await check('M3b a block the version 1 reader can\'t see (~~~, or in a list item) gets the block error from validate', () => {
    for (const [what, block] of [['~~~', '~~~exterior\n{ "exterior": 1 }\n~~~\n'], ['in a list item', '- An item.\n\n  ```exterior\n  { "exterior": 1 }\n  ```\n']]) {
      write(path.join(W.old, EXT), `${world2('exterior.md')}\n${block}`);
      const v = W.run(['validate']);
      assert.match(v.out, /exterior\.md: exterior\.md holds a fenced exterior block at line \d+: a plain document has none/, `M3b ${what}: validate\n${v.text}`);
    }
    W.g(['checkout', '--', EXT], W.old);
  });
  await check('M4 exterior show prints a version 1 document whole, exit 0', () => {
    write(path.join(W.old, EXT), world2('exterior.md'));
    const r = W.run(['exterior', 'show']);
    assert.equal(r.status, 0, r.text);
    assert.equal(r.out, `Exterior: ${EXT} on main\n\n${world('exterior.md').trimEnd()}`, `M4 the whole document, main's (the working tree holds a plain draft)\n${r.out}`);
    W.g(['checkout', '--', EXT], W.old);
  });
  await check('M5 a plain version landing on main clears the drift', () => {
    W.onMain({ [EXT]: world2('exterior.md') });
    W.record('private');
    assert.deepEqual(W.findings(['exterior-drift']), [], 'M5 none');
  });
}));

test('V exterior show and dashboard-data for a plain file; show takes no --json', withProject('x-show', { exterior: world2('exterior.md') }, async (W, check) => {
  await check('V1 exterior show prints main\'s plain document whole, exit 0', () => {
    const r = W.run(['exterior', 'show']);
    assert.equal(r.status, 0, r.text);
    assert.equal(r.out, `Exterior: ${EXT} on main\n\n${world2('exterior.md').trimEnd()}`, 'V1 the document');
    write(path.join(W.old, EXT), `${world2('exterior.md')}\nA draft line main lacks.\n`);
    assert.equal(W.ok(['exterior', 'show']), `Exterior: ${EXT} on main\n\n${world2('exterior.md').trimEnd()}`, 'V1 main\'s, not the working tree\'s draft');
    W.g(['checkout', '--', EXT], W.old);
  });
  await check('V2 exterior show takes no --json, and dashboard-data has no exterior key (kit-868)', () => {
    const j = W.run(['exterior', 'show', '--json']);
    assert.deepEqual([j.status, j.out], [1, ''], `V2 exterior show --json refuses, printing nothing\n${j.text}`);
    write(path.join(W.old, EXT), world('exterior.md'));
    assert.ok(!Object.hasOwn(json(W.ok(['dashboard-data'])), 'exterior'), 'V2 dashboard-data has no exterior key, a version 1 draft in the working tree or not');
    W.g(['checkout', '--', EXT], W.old);
  });
  await check('V3 validate passes a plain exterior.md on main and in the working tree', () => {
    write(path.join(W.old, EXT), `${world2('exterior.md')}\nAnother line.\n`);
    const r = W.run(['validate']);
    assert.doesNotMatch(r.text, /exterior\.md/, `V3 validate\n${r.text}`);
    W.g(['checkout', '--', EXT], W.old);
  });
}));
