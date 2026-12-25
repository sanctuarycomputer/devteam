// org-access A13 as a box, with the box's own standalone hub: every route's first GET.
// kit-1207: A13 in two parts on one fixture, made in a `before` (so it counts in part 1's time) and done in
// the matching `after`; each part its own sweep (a dashboard and the box's hub of its own) over a slice of
// the keys: part 1 the laptop's first two slices, part 2 its third, together PARTS.box[0] in order.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { PORTS } from './lib/kit.mjs';
import { envOf, getSafeFixture, operatorThreads, PARTS, sweep } from './lib/org-access-fixture.mjs';

const KEYS = [[...PARTS.laptop[0], ...PARTS.laptop[1]], PARTS.laptop[2]];
let F = null;
let box = null;
after(() => F?.done());
before(() => {
  F = getSafeFixture();
  // a box: the public name set (and previews served on it), so the box's own branches run, and the
  // hub the image's (DEVTEAM_IMAGE_HUB: the dashboard leaves it to `devteam.mjs hub`, started alone)
  box = envOf(F, { DEVTEAM_PUBLIC_URL: 'https://box.example.test', DEVTEAM_PREVIEWS: '1', PORT: String(PORTS + 41), DEVTEAM_IMAGE_HUB: String(PORTS) });
  operatorThreads(F);
});

test('org-access A13: no GET route of the dashboard or the hub changes durable state or starts a command that writes (box) (part 1 of 2: the dashboard\'s first 22 keys)', { timeout: 900000 }, async (t) => {
  assert.deepEqual(KEYS.flat(), PARTS.box[0], 'the two parts ask the box\'s keys, each once, in order');
  const failures = await sweep(t, F, 'box', box, KEYS[0]);
  assert.deepEqual(failures, [], 'every GET leaves durable state as it was, starts only reads and answers as it should');
});

test('org-access A13: no GET route of the dashboard or the hub changes durable state or starts a command that writes (box) (part 2 of 2: shots, artifacts, reviews, presence, the terminal and the hub)', { timeout: 900000 }, async (t) => {
  const failures = await sweep(t, F, 'box', box, KEYS[1]);
  assert.deepEqual(failures, [], 'every GET leaves durable state as it was, starts only reads and answers as it should');
});
