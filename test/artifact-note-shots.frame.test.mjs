// The kit's own picture of an artifact note's spot (kit-147): what thread ready takes and records, who
// may withdraw a mark, the page's frame, the /api/shot/ route, and which copy of the artifact is pictured.
// Each test is named by its check in the ticket's spec. Real Chrome, over the kit's DevTools pipe: this
// file never skips, and fails its first test when the machine has none.
// Run: node --test test/artifact-note-shots.test.mjs
// kit-1206: split from test/artifact-note-shots.test.mjs (whole tests)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import './lib/chrome.mjs';
import { dashboardOnFreePort, until, write } from './lib/kit.mjs';
import { SRC, TMP, body, pageNote, said, seenFile, shotKit, worktree } from './fixtures/artifact-shots/kit.mjs';


test('a note the owner wrote on while its picture is taken gets no proposal', async () => {
  const k = shotKit();
  const id = await k.note(k.subject({ path: 'slow.html' }));
  const hook = seenFile();
  const going = k.ready(id, { DEVTEAM_TEST_SHOT_SEEN: hook });
  await until(() => k.seen(hook).includes('page'), 'the picture to have begun');
  assert.equal((await k.run(['thread', 'say', id, '--', 'Wait, not yet'])).status, 0);
  const r = await going;
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /changed while its picture was taken/);
  assert.equal(r.line, undefined);
  assert.deepEqual(k.files(id), []);
});

test('a named pipe in a draft is not read', async () => {
  const k = shotKit();
  const wt = worktree(k, 'chore-artifact-piped', 'piped', 'Chore');
  try {
    assert.equal(spawnSync('mkfifo', [path.join(wt.dir, 'pipe.js')]).status, 0);
    write(path.join(wt.dir, 'index.html'), '<!doctype html><button id="buy">Chore</button><script src="pipe.js"></script>\n');
    const started = Date.now();
    const r = await Promise.race([k.readyOn(pageNote(k, { slug: 'piped', at: 'chore-artifact-piped' })), new Promise((x) => setTimeout(() => x(null), 30000).unref())]);
    // a reader that waits is let go, so the run ends
    if (!r) fs.closeSync(fs.openSync(path.join(wt.dir, 'pipe.js'), fs.constants.O_RDWR));
    assert.ok(r, 'it waited on the pipe');
    assert.equal(r.status, 0, said(r));
    assert.ok(Date.now() - started < 25000);
  } finally { wt.remove(); }
});

test('C10a C10c thread new --frame: recorded, and every bound held', async () => {
  const k = shotKit();
  const frame = { w: 900, h: 700, hash: '#tab2' };
  const id = await k.noteByCommand(k.subject(), { frame });
  const started = k.last((o) => o.type === 'thread' && o.op === 'new' && o.id === id);
  assert.deepEqual(started.frame, frame);
  assert.equal(started.by, 'owner');
  const was = k.logBytes();
  const bad = async (what, text, subject, want) => {
    const r = await k.run(['thread', 'new', '--title', 'A bad frame', `--subject=${JSON.stringify(subject)}`, `--frame=${text}`, '--', 'Words']);
    assert.equal(r.status, 1, what);
    assert.match(r.out, want, what);
    assert.equal(k.logBytes(), was, `${what}: no line`);
  };
  for (const [what, f] of [['w 319', { w: 319, h: 700, hash: '' }], ['w 3841', { w: 3841, h: 700, hash: '' }], ['w 900.5', { w: 900.5, h: 700, hash: '' }], ['w text', { w: '900', h: 700, hash: '' }], ['h 239', { w: 900, h: 239, hash: '' }], ['h 2161', { w: 900, h: 2161, hash: '' }], ['hash tab2', { w: 900, h: 700, hash: 'tab2' }], ['hash 201 bytes', { w: 900, h: 700, hash: `#${'x'.repeat(200)}` }], ['hash 203 bytes, 102 characters', { w: 900, h: 700, hash: `#${'é'.repeat(101)}` }], ['hash bidi', { w: 900, h: 700, hash: '#a\u202eb' }], ['hash newline', { w: 900, h: 700, hash: '#a\nb' }], ['no hash', { w: 900, h: 700 }], ['an extra key', { w: 900, h: 700, hash: '', x: 1 }], ['a list', [900, 700, '']], ['null', null]]) await bad(what, JSON.stringify(f), k.subject(), /--frame/);
  await bad('not JSON', '{w:900}', k.subject(), /--frame/);
  await bad('an item subject', JSON.stringify(frame), { kind: 'item', ref: `goal:${k.F.goal}` }, /--frame goes with an artifact subject/);
  for (const f of [{ w: 320, h: 240, hash: '' }, { w: 3840, h: 2160, hash: `#${'x'.repeat(199)}` }]) { const at = await k.noteByCommand(k.subject(), { frame: f }); assert.deepEqual(k.last((o) => o.type === 'thread' && o.op === 'new' && o.id === at).frame, f); }
});

test('C5i a capability in frame.hash is cut', async () => {
  const k = shotKit();
  const cap = '/c/1763164800000.abcdefghijklmnop.abcdefghijklmnopqrstuv';
  const id = await k.noteByCommand(k.subject(), { frame: { w: 900, h: 700, hash: `#${cap}` } });
  const { hash } = k.last((o) => o.type === 'thread' && o.op === 'new' && o.id === id).frame;
  assert.ok(hash.includes('[link removed]') && !hash.includes('abcdefghijklmnop'), hash);
});

test('C10b the thread-new POST carries the frame, and refuses a bad one', async () => {
  const k = shotKit();
  const { dash, port } = await dashboardOnFreePort(k.F.old, k.childEnv());
  try {
    const post = (b) => fetch(`http://127.0.0.1:${port}/api/thread-new`, { method: 'POST', headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}`, 'sec-fetch-site': 'same-origin' }, body: JSON.stringify(b) });
    const named = (title) => k.last((o) => o.type === 'thread' && o.op === 'new' && o.title === title);
    const frame = { w: 900, h: 700, hash: '' };
    const good = await post({ title: 'A framed note', text: 'Words', subject: k.subject(), frame });
    assert.equal(good.status, 200, await good.text());
    assert.deepEqual(named('A framed note').frame, frame);
    const bad = await post({ title: 'A badly framed note', text: 'Words', subject: k.subject(), frame: { w: 100 } });
    assert.equal(bad.status, 400);
    assert.equal(named('A badly framed note'), undefined);
    // refused before a command is spawned, and what is spawned carries no capability
    const action = /\n    'thread-new': \(b\) => \{[\s\S]*?\n    \},\n/.exec(SRC)?.[0] ?? '';
    assert.ok(action.includes('!frameProblem(frame, subject)') && /frame[^;]*uncapped\(|uncapped\([^;]*frame/.test(action), action.slice(0, 80));
    const none = await post({ title: 'A note with no frame', text: 'Words', subject: k.subject() });
    assert.equal(none.status, 200);
    assert.ok(!('frame' in named('A note with no frame')));
  } finally { await dash.stop(); }
});

test('the pictures go only in their own folder: a symlinked one is refused', async () => {
  const k = shotKit();
  const id = await k.note(k.subject());
  const away = fs.mkdtempSync(path.join(TMP, 'away'));
  fs.mkdirSync(k.shots, { recursive: true });
  fs.symlinkSync(away, path.join(k.shots, id));
  const r = await k.ready(id);
  assert.equal(r.status, 1, said(r));
  assert.equal(r.line, undefined);
  assert.deepEqual(fs.readdirSync(away), []);
  fs.unlinkSync(path.join(k.shots, id));
});

test('a thread resolved while its picture is taken gets no proposal', async () => {
  const k = shotKit();
  const id = await k.note(k.subject({ path: 'slow.html' }));
  const hook = seenFile();
  const going = k.ready(id, { DEVTEAM_TEST_SHOT_SEEN: hook });
  await until(() => k.seen(hook).includes('page'), 'the picture to have begun');
  assert.equal((await k.run(['thread', 'resolve', id])).status, 0);
  const r = await going;
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /is resolved/);
  assert.equal(r.line, undefined);
  assert.deepEqual(k.files(id), []);
});
