// kit-239: thread ready on an artifact note refuses while main's copy of the artifact still has the
// fingerprint the owner's note recorded (subject.fp), so a proposal never sends the owner to a main
// that doesn't show the change. --no-change "<why>" proposes anyway: the reason joins the outcome on
// the owner's card, and the ready line carries noshot no-change and no picture. A thread with no
// artifact subject, or one the kit can't fingerprint at main, proposes as before: kit-239 adds no
// refusal, and the call ends as kit-147's picture alone ends it.
// Ports: none (no dashboard)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canDrive, chromePath } from './lib/chrome.mjs';
import { runNode } from './lib/cli.mjs';
import { threadsFixture, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SLUG = 'mock-pricing';
const REL = `docs/devteam/project/artifacts/${SLUG}`;
// no browser to be found: a picture, if one were attempted, could only fail, so no result here
// depends on the machine
const NO_CHROME = { CHROME_PATH: path.join(HERE, 'no-such-chrome') };
const NOT_ON_MAIN = /isn't on main yet/;
// kit-147's own refusals of a picture it can't take: no browser, or no copy of the artifact
const KIT147_REFUSAL = /needs Chrome to take its picture|nothing to picture/;

const logLines = (F) => fs.readdirSync(F.logDir).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
const readyLines = (F, T) => logLines(F).filter((o) => o.type === 'thread' && o.id === T && o.ready !== undefined);
const view = (F, T) => JSON.parse(F.owner(['thread', 'show', T, '--json']));
// thread ready as the supervisor, never with a browser unless the test gives one: { status, out }
const ready = (F, T, args, extra = NO_CHROME) => {
  const r = runNode(path.join(F.old, 'docs/devteam/scripts/devteam.mjs'), ['thread', 'ready', T, ...args], { cwd: F.old, env: F.env({ ...F.SUP, ...extra }) });
  return { status: r.status, out: `${r.stderr}\n${r.stdout}` };
};
// kit-239 adds no refusal: a proposal written, or kit-147's own refusal of the picture
function notRefusedHere(F, T, r, label) {
  assert.doesNotMatch(r.out, NOT_ON_MAIN, `${label}: not refused by kit-239: ${r.out}`);
  if (r.status === 0) {
    assert.match(r.out, /proposed resolving/, `${label}: proposed: ${r.out}`);
    assert.ok(readyLines(F, T).length > 0, `${label}: a ready line`);
  } else assert.match(r.out, KIT147_REFUSAL, `${label}: kit-147's own result: ${r.out}`);
}
// the artifact's page, committed to main in this clone and pushed to origin
function page(F, words, cwd = F.old) {
  write(path.join(cwd, REL, 'artifact.json'), `${JSON.stringify({ v: 1, title: 'Pricing', summary: 'The pricing page', by: 'owner', for: [] }, null, 2)}\n`);
  write(path.join(cwd, REL, 'index.html'), `<!doctype html><title>Pricing</title><p>${words}</p>\n`);
  F.g(['add', '-A', REL], cwd);
  F.g(['commit', '-qm', `artifact: ${words}`], cwd);
  F.g(['push', '-q', 'origin', 'HEAD:main'], cwd);
}
const mainFp = (F) => JSON.parse(F.owner(['artifact', 'describe', SLUG, '--json'])).main_fp;
// the owner's note on the artifact, as the viewer records it (its fingerprint when the owner wrote)
const note = (F, subject, words = 'The price reads $10; it should be $12') => F.owner(['thread', 'new', words, '--title', 'Pricing', '--subject', JSON.stringify(subject)]).split('\n')[0];
const artifactSubject = (F, extra = {}) => ({ kind: 'artifact', slug: SLUG, at: 'main', fp: mainFp(F), path: 'index.html', point: { x: 10, y: 20 }, ...extra });

test('kit-239 C1: an artifact note is refused while main still has the noted copy, and not refused once main differs (also when only origin has the change)', () => {
  const F = threadsFixture('kit239-c1');
  try {
    page(F, 'Price: $10');
    const T = note(F, artifactSubject(F));
    // C1a: refused, naming the artifact and saying the change isn't on main yet; nothing written
    const r = ready(F, T, ['--outcome', 'The price now reads $12']);
    assert.notEqual(r.status, 0, `C1a refused: ${r.out}`);
    assert.match(r.out, /mock-pricing/, `C1a names the artifact: ${r.out}`);
    assert.match(r.out, NOT_ON_MAIN, `C1a says the change isn't on main yet: ${r.out}`);
    assert.equal(readyLines(F, T).length, 0, 'C1a refused: no ready line');
    // C1b: main's copy changes (here, pushed from this clone): kit-239 no longer refuses
    page(F, 'Price: $12');
    notRefusedHere(F, T, ready(F, T, ['--outcome', 'The price now reads $12']), 'C1b');
    // C1c: a second note; its change lands on origin from another clone, so this clone's origin/main
    // is behind until thread ready fetches it
    const T2 = note(F, artifactSubject(F, { point: { x: 30, y: 40 } }), 'And the heading');
    const other = path.join(F.base, 'other');
    F.g(['clone', '-q', F.org, other], F.base);
    for (const [k, v] of [['user.email', 't@t'], ['user.name', 't']]) F.g(['config', k, v], other);
    page(F, 'Price: $12, per seat', other);
    notRefusedHere(F, T2, ready(F, T2, ['--outcome', 'The heading is fixed']), 'C1c');
  } finally { F.done(); }
});

test('kit-239 C1d: with a real browser, the note whose change is on main is proposed with its picture', { skip: canDrive ? false : 'needs Chrome and Node 22 (CHROME_PATH)' }, () => {
  const F = threadsFixture('kit239-c1d');
  const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'k239'));
  try {
    page(F, 'Price: $10');
    const T = note(F, artifactSubject(F));
    page(F, 'Price: $12');
    const r = ready(F, T, ['--outcome', 'The price now reads $12'], { HOME: F.home, TMPDIR: TMP, CHROME_PATH: chromePath, DEVTEAM_CHROME_NO_SANDBOX: '1' });
    assert.equal(r.status, 0, `C1d proposed: ${r.out}`);
    const [line] = readyLines(F, T);
    assert.ok(line?.shot, `C1d the ready line has its picture: ${JSON.stringify(line)}`);
  } finally { F.done(); fs.rmSync(TMP, { recursive: true, force: true }); }
});

test('kit-239 C2/C5: --no-change "<why>" proposes an unchanged artifact note, the reason on the card, noshot no-change and no picture', () => {
  const F = threadsFixture('kit239-c2');
  try {
    page(F, 'Price: $10');
    const T = note(F, artifactSubject(F));
    const r = ready(F, T, ['--outcome', 'Answered in the Inbox', '--no-change', 'the owner asked a question; nothing to draw']);
    // C2a: proposed anyway, with no browser: no picture is attempted (C5c)
    assert.equal(r.status, 0, `C2a proposed: ${r.out}`);
    assert.match(r.out, /proposed resolving/, `C2a proposed: ${r.out}`);
    // C2b: the reason shows on the owner's card (the card draws ready.outcome)
    const v = view(F, T);
    assert.match(v.ready?.outcome ?? '', /the owner asked a question; nothing to draw/, `C2b the reason is on the card: ${JSON.stringify(v.ready)}`);
    // C5a: the ready line carries noshot no-change and no picture
    const [line] = readyLines(F, T);
    assert.equal(line.noshot, 'no-change', 'C5a noshot on the ready line');
    assert.equal(line.shot, undefined, 'C5a no picture');
    // C5b: the view's check and noshot, as kit-143 reads them
    assert.deepEqual([v.check, v.noshot, v.shot], ['ready', 'no-change', null], 'C5b check ready, noshot no-change, no shot');
  } finally { F.done(); }
});

test('kit-239 C3/C6: threads with no artifact subject, or one main can\'t fingerprint, are not refused by kit-239; --no-change\'s own refusals write nothing', () => {
  const F = threadsFixture('kit239-c3');
  try {
    page(F, 'Price: $10');
    const done = (T) => ready(F, T, ['--outcome', 'Done']);
    // C3a: no subject
    const plain = F.owner(['thread', 'new', 'Narrow this to the EU', '--title', 'EU']).split('\n')[0];
    const a = done(plain);
    assert.equal(a.status, 0, `C3a no subject: proposed: ${a.out}`);
    assert.match(a.out, /proposed resolving/, `C3a no subject: proposed: ${a.out}`);
    // C3b: an item subject
    const item = note(F, { kind: 'item', ref: `goal:${F.goal}` }, 'About this goal');
    const b = done(item);
    assert.equal(b.status, 0, `C3b item subject: proposed: ${b.out}`);
    assert.match(b.out, /proposed resolving/, `C3b item subject: proposed: ${b.out}`);
    // C3c: an artifact subject that recorded no fingerprint
    const nofp = note(F, { kind: 'artifact', slug: SLUG, at: 'main', path: 'index.html', point: { x: 1, y: 2 } }, 'No fingerprint');
    notRefusedHere(F, nofp, done(nofp), 'C3c no fp');
    // C3d: an artifact that isn't on main (a draft's, never landed)
    const gone = note(F, { kind: 'artifact', slug: 'mock-elsewhere', at: 'main', fp: 'a'.repeat(64), path: 'index.html', point: { x: 1, y: 2 } }, 'Not on main');
    notRefusedHere(F, gone, done(gone), 'C3d not on main');
    // C6: --no-change's refusals, each writing no line
    const T = note(F, artifactSubject(F));
    const before = logLines(F).length;
    const refused = (args, label) => { const r = ready(F, args[0], args.slice(1)); assert.notEqual(r.status, 0, `${label} refused: ${r.out}`); return r.out; };
    assert.match(refused([T, '--outcome', 'Done', '--no-change', '  '], 'C6a'), /say why the note needed no change/, 'C6a an empty reason is refused');
    assert.match(refused([T, '--outcome', 'Done', '--no-change'], 'C6b'), /say why the note needed no change/, 'C6b a bare --no-change is refused');
    assert.match(refused([item, '--outcome', 'Done', '--no-change', 'nothing to draw'], 'C6c'), /--no-change is for a thread on an artifact/, 'C6c not an artifact thread');
    assert.match(refused([T, '--outcome', 'x'.repeat(200), '--no-change', 'y'.repeat(150)], 'C6d'), /at most 300 bytes/, 'C6d outcome and reason over the cap');
    assert.equal(logLines(F).length, before, 'C6 refusals wrote nothing');
  } finally { F.done(); }
});

test('kit-239 C4: supervisor.md\'s thread section says an artifact thread is proposed ready only once the change is on main', () => {
  const md = cliRead(fs.readFileSync, fs, path.join(HERE, '..', 'docs/devteam/process/supervisor.md'), 'utf8');
  const s6 = md.slice(md.indexOf('\n## 6. Questions to the owner'), md.indexOf('\n## 7. '));
  assert.match(s6, /propose a thread on an artifact ready only once the change is on main/i, 'C4a the rule is in §6');
  assert.match(s6, /--no-change "<why>"/, 'C4b §6 names --no-change');
});
