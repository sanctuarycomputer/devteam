// machine status's check-in, in parts (kit-221): the daily review, a dashboard down, a kit at the
// latest, and the box's alert on the hub's line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { hasTmux } from './lib/kit.mjs';
import { home, latestRelease, machine, statusFixture } from './lib/machine-fixture.mjs';

test('status says at a glance what a check-in needs, and reads no pane it needn\'t: the daily review, a dashboard down, a kit at the latest, and the box\'s alert', { skip: !hasTmux }, async () => {
  const S = await statusFixture();
  const { notes, r, rule, status } = S;
  try {
    // the review is done for the day once the notes have today's heading; an older one leaves it due
    fs.appendFileSync(notes, '\n## Review 2026-01-02\n');
    assert.match(status().stdout, /^machine: daily review due \(last 2026-01-02\)$/m);
    const today = new Date().toISOString().slice(0, 10);
    fs.appendFileSync(notes, `\n## Review ${today} (UTC)\n1. **${rule}**: the owner's ruling, stays\n`);
    // one reading for both: nothing changes between them
    const done = status();
    assert.match(done.stdout, new RegExp(`^machine: daily review done ${today}$`, 'm'));
    assert.match(done.stdout, /^statused .* new-knowledge=1 duties=- failed-sends=-$/m);
    assert.doesNotMatch(done.stdout, /^machine: hub \d+ failed-sends=/m, 'no hub failures: no hub line for them');
    // failed owner actions (action-failures.jsonl): the last 24 hours counted on the repo's line, the hub's on a line of its own
    const failLine = (agoMs, extra = {}) => `${JSON.stringify({ at: new Date(Date.now() - agoMs).toISOString(), source: 'server', action: 'thread-new', status: 400, error: 'missing or invalid fields', ...extra })}\n`;
    // each failure once: a page's report of a refusal the server answered (a status), or of a Send id a server line has, is that line again,
    // however late it came (an answer refused 30 hours ago, reported now)
    const cid = `c-${'a'.repeat(32)}`;
    fs.writeFileSync(path.join(r, 'docs/devteam/run/action-failures.jsonl'), failLine(30 * 3600000, { action: 'answer' }) + failLine(25 * 3600000) + failLine(3600000) + failLine(60000, { source: 'page', status: null }) + failLine(51000) + failLine(50000, { source: 'page' }) + failLine(45000, { source: 'page', action: 'answer', page_at: new Date(Date.now() - 30 * 3600000).toISOString() }) + failLine(40000, { client: cid }) + failLine(30000, { source: 'page', status: null, client: cid }));
    const hubFile = path.join(home, '.devteam', `hub-${process.env.DEVTEAM_HUB_PORT}-action-failures.jsonl`);
    fs.mkdirSync(path.dirname(hubFile), { recursive: true });
    fs.writeFileSync(hubFile, failLine(1000, { action: 'thread-say' }));
    const failedSt = status();
    assert.match(failedSt.stdout, /^statused .* duties=- failed-sends=4$/m, 'four in the last 24 hours, each once; the day-old one is not counted');
    assert.match(failedSt.stdout, new RegExp(`^machine: hub ${process.env.DEVTEAM_HUB_PORT} failed-sends=1 in the last 24h \\(devteam\\.mjs failures --hub\\)$`, 'm'));
    fs.rmSync(path.join(r, 'docs/devteam/run/action-failures.jsonl'));
    fs.rmSync(hubFile);
    // a dashboard's port nothing answers is down; a repo whose kit is at the latest isn't behind
    fs.writeFileSync(path.join(r, 'docs/devteam/run/dashboard-port'), '9\n');
    fs.writeFileSync(latestRelease, 'v0.1.0\n');
    // and an alert raised: one reading says all three (the alert is on the hub's line, not the repo's)
    machine(['machine', 'alert', '--', 'look at the disk']);
    const st3 = status();
    assert.match(st3.stdout, /^statused .*dash=9\/DOWN/m);
    assert.doesNotMatch(st3.stdout, /behind=/);
    assert.match(st3.stdout, /^machine: hub \d+ DOWN; alert: look at the disk$/m);
    assert.doesNotMatch(st3.stdout, /^attention: statused: /m, "the box's alert, folded into hello's alert, is not repeated as the repo's");
    machine(['machine', 'alert', '--', '--clear']);
    S.readNothing();
  } finally {
    S.done();
  }
});
