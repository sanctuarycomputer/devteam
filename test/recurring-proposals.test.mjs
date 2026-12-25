// Proposals (kit-165; design recurring-checks-and-chores-under-upkeep, C4 and "Proposals"): orient's
// recurring candidates, recurring propose, the memory of a decline (per change, and per name for an
// addition), the one way back through a thread the owner started after the decline (ruling
// a-20261122-223316699-supervisor: the cited turn goes in evidence, never about_turn, and lifts the
// decline only), the owner's recurring reopen, the dashboard's proposals and recurring-landing-stalled.
// Each test is a fixture repo with a bare origin (test/fixtures/recurring-registry/shared.mjs). The kit
// has no clock to set, so a line meant to be older is written as the kit writes it, at that time (raw),
// or moved back (backdate). Run with TMUX unset: no fixture here starts or stops a tmux server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json } from './lib/kit.mjs';
import { SUP, check, chore, setup, refused, passes } from './fixtures/recurring-registry/shared.mjs';
import { DAY, HOUR, LOG, OWNER, UID, ANY_ID, A_FLAG, DISK, DISK2, iso, raw, backdate, obs, question, observations, qidOf, plainOf, candidates, propose, ownerThread, askChange, threadAsk, declined, supervisorThread } from './fixtures/recurring-proposals/helpers.mjs';
import { cliRead } from './lib/cli-source.mjs';

// a line written by hand after a kit write by the same writer, dated after that writer's newest line: an id is its line's ms
// and its writer, and a second line with an id is dropped unseen. Fails naming the id if another line holds it
const rawAfter = (T, by, body) => {
  const lines = () => cliRead(fs.readFileSync, fs, path.join(T.old, LOG, `${by}-${new Date().toISOString().slice(0, 7)}.jsonl`), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  raw(T, by, body, Math.max(Date.now(), ...lines().map((l) => Date.parse(l.at) + 1)));
  const id = lines().at(-1).id;
  assert.equal(lines().filter((l) => l.id === id).length, 1, `${id}, written by hand, shares its id with another line`);
  return id;
};

test('A2: orient lists a signal on 3 distinct days that no job or sensor covers as a recurring candidate, with a draft propose line', () => {
  const T = setup('cand-signal');
  try {
    T.onMain(() => ({ 'ci-main': check() }));
    // the lines are laid out from the latest UTC noon at or before now, never now itself: the code counts
    // UTC calendar days, so a line at now - DAY + HOUR would cross midnight from 23:00Z and make a third day
    const now = Math.floor((Date.now() - DAY / 2) / DAY) * DAY + DAY / 2;
    const disk = [3, 2, 1].map((k) => raw(T, 'supervisor', obs('disk-full', 'box'), now - k * DAY));
    // three on two days: a signal, not a candidate
    for (const at of [now - 2 * DAY, now - DAY, now - DAY + HOUR]) raw(T, 'supervisor', obs('slow-login', 'web'), at);
    // covered: a job's own subject, and a sensor's line
    for (const k of [3, 2, 1]) raw(T, 'supervisor', obs('job-slow', 'recurring:ci-main'), now - k * DAY);
    for (const k of [3, 2, 1]) raw(T, 'supervisor', obs('latency', 'web', { detector: 'sensor', source: 'sensor' }), now - k * DAY);
    for (const k of [3, 2, 1]) raw(T, 'supervisor', obs('errors', 'sensor:api'), now - k * DAY);
    const c = candidates(T);
    assert.match(c, /^recurring candidates/, `orient has a Recurring candidates section:\n${T.ok(['orient'])}`);
    assert.match(c, /recurring propose disk-full-box --json '\{[^']*"kind":"check"[^']*\}' --why '[^']+' --evidence /, c);
    for (const id of disk) assert.ok(c.includes(id), `the draft cites ${id}:\n${c}`);
    assert.doesNotMatch(c, /slow-login/, 'two distinct days are not enough');
    assert.doesNotMatch(c, /job-slow|ci-main/, 'a job covers its own subject');
    assert.doesNotMatch(c, /latency/, 'a sensor covers its own line');
    assert.doesNotMatch(c, /errors/, 'a sensor: subject is a sensor\'s');
    // the draft as printed is never asked: its placeholders are the supervisor's to replace
    const draft = /propose disk-full-box --json '([^']*)'/.exec(c)[1];
    refused(propose(T, 'disk-full-box', ['--json', draft, '--why', 'The disk fills up']), /placeholder/);
    refused(propose(T, 'disk-full-box', ['--json', JSON.stringify(DISK), '--why', '<why, in plain words>']), /--why/);
    // already covered (spec-1 F11): its drafted name is a job on main, or a pending question's name,
    // or its ids are a pending question's evidence
    for (const k of [3, 2, 1]) raw(T, 'supervisor', obs('queue-stuck', 'jobs'), now - k * DAY);
    for (const k of [3, 2, 1]) raw(T, 'supervisor', obs('cache-cold', 'web'), now - k * DAY);
    const mail = [3, 2, 1].map((k) => raw(T, 'supervisor', obs('mail-bounce', 'smtp'), now - k * DAY));
    const before = candidates(T);
    for (const n of ['queue-stuck-jobs', 'cache-cold-web', 'mail-bounce-smtp']) assert.match(before, new RegExp(`propose ${n} `), `listed before it is covered: ${n}`);
    T.onMain((j) => ({ ...j, 'queue-stuck-jobs': check({ title: 'Queue', run: 'make queue' }) }));
    passes(askChange(T, { recurring: { 'cache-cold-web': check({ title: 'Cache', run: 'make cache' }) } }));
    passes(askChange(T, { recurring: { 'mail-job': check({ title: 'Mail', run: 'make mail' }) } }, ['--evidence', ...mail]));
    const after = candidates(T);
    for (const n of ['queue-stuck-jobs', 'cache-cold-web', 'mail-bounce-smtp']) assert.doesNotMatch(after, new RegExp(`propose ${n} `), `covered: ${n}`);
    assert.match(after, /propose disk-full-box /, 'the uncovered one stays');
  } finally { T.done(); }
});

test('A3: orient lists a chore slug stem started 3 times in 60 days, and chore tickets sharing their first five words', () => {
  const T = setup('cand-chore');
  try {
    const now = Date.now();
    const ymd = (ms) => iso(ms).slice(0, 10).replace(/-/g, '');
    const merged = (slug, at) => raw(T, 'supervisor', { type: 'act', class: 'merge-chore', what: `merged chore-${slug} at ${'a'.repeat(40)}`, refs: [`chore-${slug}`], reversible: false }, at);
    for (const k of [40, 25, 10]) merged(`tidy-${ymd(now - k * DAY)}`, now - k * DAY);
    for (const k of [20, 5]) merged(`clean-${ymd(now - k * DAY)}`, now - k * DAY);
    for (const k of [70, 20, 5]) merged(`prune-${ymd(now - k * DAY)}`, now - k * DAY);
    // kit-296's chore start record counts as a start too: its refs[0] is chore-<slug>
    const started = (slug, at) => raw(T, 'supervisor', { type: 'act', class: 'chore-start', what: 'Sweep the merged branches', refs: [`chore-${slug}`], reversible: true }, at);
    for (const k of [30, 15, 2]) started(`sweep-${iso(now - k * DAY).slice(0, 10)}`, now - k * DAY);
    // a slug counts by its first act: trim's oldest started 70 days ago, so its merge 5 days ago doesn't bring it in (task-5 review F4)
    started(`trim-${ymd(now - 70 * DAY)}`, now - 70 * DAY);
    merged(`trim-${ymd(now - 70 * DAY)}`, now - 5 * DAY);
    for (const k of [20, 10]) merged(`trim-${ymd(now - k * DAY)}`, now - k * DAY);
    const t = (id, title, dir) => T.ok(['ticket', 'add', id, '--json', JSON.stringify({ title, feature: 'chores', component: 'api', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`api/${dir}/**`], done_when: ['the api suite passes in CI'] })]);
    t('api-01-deps', 'Bump the api dependencies to latest, November', 'a');
    t('api-02-deps', 'Bump the api dependencies to latest, again', 'b');
    t('api-03-deps', 'Bump the api dependencies to latest for the patch', 'c');
    const c = candidates(T);
    assert.match(c, /recurring propose tidy --json '\{[^']*"kind":"chore"[^']*\}'/, `three tidy chores in 60 days:\n${c}`);
    assert.doesNotMatch(c, /propose clean\b/, 'two starts are not enough');
    assert.doesNotMatch(c, /propose prune\b/, 'one of the three is older than 60 days');
    assert.doesNotMatch(c, /propose trim\b/, 'one of the three was first started before the 60 days');
    assert.match(c, /recurring propose sweep --json '\{[^']*"kind":"chore"[^']*\}'/, `three chore-start acts in 60 days:\n${c}`);
    assert.match(c, /recurring propose bump-the-api-dependencies-to --json '\{[^']*"by":"worker"[^']*\}'/, `three chore tickets sharing their first five words:\n${c}`);
  } finally { T.done(); }
});

test('A4: recurring propose asks one recurring-edit question: Yes and No, recommends Yes, the exact change, plain words calling it a job', () => {
  const T = setup('propose');
  try {
    const ev = raw(T, 'supervisor', obs('disk-full', 'box'), Date.now() - DAY);
    const r = propose(T, 'disk', ['--json', JSON.stringify(DISK), '--why', 'The disk filled up three times this month and nobody saw it coming', '--evidence', ev]);
    passes(r);
    const qs = json(T.ok(['log', '--type', 'question', '--json'])).filter((q) => q.class === 'recurring-edit');
    assert.equal(qs.length, 1, 'one question');
    const q = qs[0];
    assert.deepEqual(q.choices.map((x) => x.label), ['Yes', 'No']);
    assert.equal(q.recommendation, 'Yes');
    assert.deepEqual(q.change, { recurring: { disk: DISK } });
    assert.deepEqual(q.evidence, [ev]);
    const plain = plainOf(q);
    assert.match(q.question, /^Should I add a job that .*\?$/, q.question);
    assert.ok(plain.includes('make check-disk'), `names what it runs:\n${plain}`);
    assert.match(plain, /every 6 hours/, `says how often:\n${plain}`);
    assert.match(plain, /fails when its command exits with an error/, `says what failing means:\n${plain}`);
    assert.doesNotMatch(plain, A_FLAG, `no flags:\n${plain}`);
    assert.doesNotMatch(plain, ANY_ID, `no ids:\n${plain}`);
    // the --why is the owner's to read: plain words only
    refused(propose(T, 'disk2', ['--json', JSON.stringify(DISK2), '--why', 'see o-20261101-000000000-supervisor']), /--why/);
    refused(propose(T, 'disk3', ['--json', JSON.stringify(DISK2), '--why', 'run it with --force']), /--why/);
    // the title and what are the owner's to read too (task-4 review F2)
    refused(propose(T, 'disk4', ['--json', JSON.stringify({ ...DISK2, title: 'Run make --force' }), '--why', 'The disk fills']), /title is plain words/);
    refused(propose(T, 'disk5', ['--json', JSON.stringify({ ...DISK2, what: 'like o-20261101-000000000-supervisor' }), '--why', 'The disk fills']), /what is plain words/);
    // the guards (task-4 review F3)
    refused(propose(T, 'disk6', ['--json', JSON.stringify(DISK2), '--stop', '--why', 'Both']), /usage: recurring propose/);
    refused(propose(T, 'disk7', ['--why', 'Neither']), /usage: recurring propose/);
    refused(propose(T, 'disk8', ['--json', JSON.stringify(DISK2), '--why', 'A turn', '--turn', 'u-20261101-000000000-owner']), /--turn goes with --thread/);
    refused(propose(T, 'disk9', ['--json', '{"kind":"check","kind":"chore"}', '--why', 'Twice']), /appears twice/);
    refused(propose(T, 'gone', ['--stop', '--why', 'Not there']), /main has no such job/);
    // each template's words (task-4 review F3)
    const asked = (name, entry) => { const x = propose(T, name, ['--json', JSON.stringify(entry), '--why', 'Plain reasons']); passes(x); return question(T, qidOf(x)); };
    const daily = asked('load', check({ title: 'Load is low', what: 'the load stays low', every: '1d', at: '02:00', run: 'make load', fail: { last_line: { above: 90 } }, fail_after: 3, timeout_s: 60 }));
    assert.match(daily.question, /^Should I add a job that checks this every day at 02:00 UTC: Load is low\?$/, daily.question);
    for (const w of [/the last line it prints is a number above 90, or it runs out of time or can't run/, /after 3 failing runs in a row, I get a finding/, /stops it after 60 seconds/]) assert.match(plainOf(daily), w, plainOf(daily));
    assert.match(plainOf(asked('low', check({ title: 'Free', what: 'free space', every: '1w', on: 'mon', run: 'make free', fail: { last_line: { below: 5 } } }))), /every week on Monday[^]*a number below 5/);
    assert.match(plainOf(asked('word', check({ title: 'Word', what: 'it says ok', every: '1mo', on: 15, run: 'make ok', fail: { last_line: { is_not: 'ok' } } }))), /every month on day 15[^]*its last line is not "ok"/);
    const sweep = asked('sweep', chore({ title: 'Sweep the branches', what: 'merged branches are gone', every: '1w', by: 'worker', component: 'ops', touches: ['ops/**'], done_when: ['no merged branches'] }));
    assert.match(sweep.question, /^Should I add a job that does this every week: Sweep the branches\?$/, sweep.question);
    assert.match(plainOf(sweep), /A worker does it as a chore ticket every week: merged branches are gone\. If it isn't started within 3 days of being due, I get a finding\./, plainOf(sweep));
    T.onMain(() => ({ 'ci-main': check() }));
    const edit = asked('ci-main', check({ every: '12h' }));
    assert.match(edit.question, /^Should I change the job that checks "CI on main"\?$/, edit.question);
    assert.match(plainOf(edit), /^[^]*\nIt would change how often\. It runs "gh run list --limit 1" in a fresh copy of main every 12 hours/, plainOf(edit));
  } finally { T.done(); }
});

test('A5: a name with an open or landing question is refused; a declined change is refused however it is spelled; a declined addition blocks the name; a declined edit leaves other edits and a stop askable', () => {
  const T = setup('declines');
  try {
    const open = qidOf(askChange(T, { recurring: { disk: DISK } }));
    refused(propose(T, 'disk', ['--json', JSON.stringify(DISK2), '--why', 'A slower schedule is enough']), new RegExp(`${open}[^\\n]*open`));
    T.run(['withdraw', open, '--reason', 'asked again below']);
    const yes = qidOf(askChange(T, { recurring: { tidy: chore() } }));
    T.answer(yes, 'Yes');
    refused(propose(T, 'tidy', ['--json', JSON.stringify(chore({ every: '2w' })), '--why', 'Every two weeks is enough']), new RegExp(`${yes}[^\\n]*not landed`));
    // a declined addition: the same change, its keys in another order, even with --new-because, and any entry under its name
    const no = declined(T, { recurring: { disk: DISK } });
    const shuffled = Object.fromEntries(Object.entries(DISK).reverse());
    refused(askChange(T, { recurring: { disk: shuffled } }, ['--new-because', 'it filled up again']), new RegExp(`${no}[^\\n]*declined`));
    refused(propose(T, 'disk', ['--json', JSON.stringify(DISK2), '--why', 'A slower schedule is enough']), new RegExp(`${no}[^\\n]*declined`));
    // a declined edit to a live job: another edit, and a stop, are new questions
    T.onMain(() => ({ 'ci-main': check() }));
    const edit = declined(T, { recurring: { 'ci-main': check({ every: '12h' }) } });
    refused(askChange(T, { recurring: { 'ci-main': check({ every: '12h' }) } }, ['--new-because', 'more runs failed']), new RegExp(`${edit}[^\\n]*declined`));
    // a default spelled out is the same job: the declined edit, and disk's declined entry under a new name (final-1b F1)
    refused(askChange(T, { recurring: { 'ci-main': check({ every: '12h', timeout_s: 120 }) } }), new RegExp(`${edit}[^\\n]*declined`));
    refused(propose(T, 'disk-defaults', ['--json', JSON.stringify({ ...DISK, timeout_s: 120, fail: { exit: 'nonzero' }, fail_after: 1, severity: 2 }), '--why', 'The disk keeps filling up']), new RegExp(`${no}[^\\n]*declined`));
    // the declined edit with its keys in another order: an edit, so only the value compare refuses it (C9)
    refused(askChange(T, { recurring: { 'ci-main': Object.fromEntries(Object.entries(check({ every: '12h' })).reverse()) } }), new RegExp(`${edit}[^\\n]*declined`));
    const other = propose(T, 'ci-main', ['--json', JSON.stringify(check({ every: '24h' })), '--why', 'Once a day is enough']);
    passes(other);
    // a stop after the declined edit (spec-1 F3), once the other edit is out of the way
    passes(T.run(['withdraw', qidOf(other), '--reason', 'a stop instead'], SUP));
    const stop = propose(T, 'ci-main', ['--stop', '--why', 'It has never failed']);
    passes(stop);
    T.run(['withdraw', qidOf(stop), '--reason', 'next case'], SUP);
    // a later question for the name supersedes the declined one, and lifts nothing (F4)
    refused(askChange(T, { recurring: { 'ci-main': check({ every: '12h' }) } }, ['--new-because', 'superseded since']), new RegExp(`${edit}[^\\n]*declined`));
    // the same declined entry under another name (F2)
    const twin = propose(T, 'disk-check', ['--json', JSON.stringify(DISK), '--why', 'The disk keeps filling up']);
    refused(twin, new RegExp(`${no}[^\\n]*declined`));
    // its way back is disk's reopen, the name the owner declined (task-2 review F1)
    assert.match(twin.text, /recurring reopen disk(?![a-z-])/, twin.text);
    assert.doesNotMatch(twin.text, /reopen disk-check/, twin.text);
    const wrong = T.run(['recurring', 'reopen', 'disk-check'], OWNER);
    refused(wrong, /nothing declined for disk-check/);
    assert.doesNotMatch(wrong.text, /asked about now/);
    passes(T.run(['recurring', 'reopen', 'disk'], OWNER));
    passes(propose(T, 'disk-check', ['--json', JSON.stringify(DISK), '--why', 'The disk keeps filling up']));
    // a decline of several jobs is per name (F9): aa an edit of a job on main, bb an addition
    T.onMain(() => ({ 'ci-main': check(), aa: check({ title: 'A job', run: 'make a' }) }));
    const both = declined(T, { recurring: { aa: check({ title: 'A job', run: 'make a', every: '12h' }), bb: chore({ title: 'B job' }) } });
    refused(askChange(T, { recurring: { aa: check({ title: 'A job', run: 'make a', every: '12h' }) } }), new RegExp(`${both}[^\\n]*declined`));
    refused(askChange(T, { recurring: { bb: chore({ title: 'B job', every: '2w' }) } }), new RegExp(`${both}[^\\n]*declined`));
    passes(T.run(['recurring', 'reopen', 'aa'], OWNER));
    refused(askChange(T, { recurring: { bb: chore({ title: 'B job', every: '2w' }) } }), new RegExp(`${both}[^\\n]*declined`), 'a reopen of aa leaves bb declined');
    passes(askChange(T, { recurring: { aa: check({ title: 'A job', run: 'make a', every: '12h' }) } }));
  } finally { T.done(); }
});

test('A6: a declined change is asked again only in a thread the owner started after the decline, citing their own later turn there; the turn lifts the decline and never answers it', () => {
  const T = setup('reask');
  try {
    const no = declined(T, { recurring: { disk: DISK } });
    const now = Date.now();
    const { t, u } = ownerThread(T);
    // refused: a thread the supervisor started, a thread older than the decline, the supervisor's turn,
    // a turn from another thread, and the owner's turn from before the decline
    const supT = supervisorThread(T, no, 'About the disk');
    const supU = UID.exec(T.run(['thread', 'say', supT, 'Yes, ask me'], OWNER).out)[0];
    refused(threadAsk(T, supT, { recurring: { disk: DISK } }, ['--turn', supU]), /the supervisor started|started by the supervisor/);
    const oldT = raw(T, 'owner', { type: 'thread', title: 'Earlier' }, now - 2 * DAY);
    const oldU = rawAfter(T, 'owner', { type: 'turn', thread: oldT, text: 'Ask me about the disk' });
    refused(threadAsk(T, oldT, { recurring: { disk: DISK } }, ['--turn', oldU]), new RegExp(`${oldT}[^\\n]*before[^\\n]*${no}`));
    // the supervisor's own turn, in an owner thread of its own, so u stays the owed turn in t (F7)
    const third = ownerThread(T, 'The disk again');
    const mine = rawAfter(T, 'supervisor', { type: 'turn', thread: third.t, text: 'Shall I ask again?' });
    refused(threadAsk(T, third.t, { recurring: { disk: DISK } }, ['--turn', mine]), new RegExp(`${mine}[^\\n]*the supervisor's`));
    const other = ownerThread(T, 'Something else entirely');
    refused(threadAsk(T, t, { recurring: { disk: DISK } }, ['--turn', other.u]), new RegExp(`${other.u}[^\\n]*${other.t}, not ${t}`));
    // a well-formed turn id that is in no log line: check 3, no such turn
    const ghost = 'u-20200101-000000001-owner';
    refused(threadAsk(T, t, { recurring: { disk: DISK } }, ['--turn', ghost]), new RegExp(`${ghost}[^\\n]*no such turn`));
    const early = raw(T, 'owner', { type: 'turn', thread: t, text: 'Yes' }, now - DAY);
    refused(threadAsk(T, t, { recurring: { disk: DISK } }, ['--turn', early]), new RegExp(`${early}[^\\n]*before[^\\n]*${no}`));
    // asked: through recurring propose, into that thread; the turn is evidence, not about_turn
    const r = propose(T, 'disk', ['--json', JSON.stringify(DISK), '--why', 'You asked for it again', '--thread', t, '--turn', u]);
    passes(r);
    const q = question(T, qidOf(r));
    assert.equal(q.thread, t);
    assert.ok(q.evidence.includes(u), JSON.stringify(q.evidence));
    assert.equal(q.about_turn, undefined, 'never about_turn (ruling a-20261122-223316699)');
    // the cited turn is no answer: the re-asked question needs the owner's fresh Yes
    refused(T.run(['answer', q.id, 'Yes', '--from-turn', u], SUP), new RegExp(`the turn is older than ${q.id}`));
    assert.equal(question(T, q.id).answer, undefined, 'still open');
    // the owner's own fresh Yes approves it
    T.answer(q.id, 'Yes');
    assert.deepEqual(json(T.ok(['recurring', 'list', '--json'])).pending.map((p) => [p.qid, p.status]), [[q.id, 'registering']]);
  } finally { T.done(); }
});

test('A7: the owner\'s own recurring reopen lifts the block; the supervisor running it is refused', () => {
  const T = setup('reopen');
  try {
    const no = declined(T, { recurring: { disk: DISK } });
    refused(T.run(['recurring', 'reopen', 'disk'], SUP), /owner/);
    refused(askChange(T, { recurring: { disk: DISK } }, ['--new-because', 'again']), new RegExp(no));
    passes(T.run(['recurring', 'reopen', 'disk'], OWNER));
    passes(askChange(T, { recurring: { disk: DISK } }));
  } finally { T.done(); }
});

test('A8: a declined name or signal key is not a candidate until reopened; a stop says "stop the job", Yes and No, recommends Yes, and Yes approves it', () => {
  const T = setup('cand-declined');
  try {
    const now = Date.now();
    const ids = [3, 2, 1].map((k) => raw(T, 'supervisor', obs('disk-full', 'box'), now - k * DAY));
    assert.match(candidates(T), /propose disk-full-box /);
    const r = propose(T, 'disk-full-box', ['--json', JSON.stringify(DISK), '--why', 'The disk keeps filling up', '--evidence', ...ids]);
    passes(r);
    T.answer(qidOf(r), 'No');
    assert.doesNotMatch(candidates(T), /disk-full-box|disk-full/, 'the declined name and its signal key are not listed');
    passes(T.run(['recurring', 'reopen', 'disk-full-box'], OWNER));
    assert.match(candidates(T), /propose disk-full-box /, 'listed again once reopened');
    // a signal declined under a name of its own: only its key keeps it out (task-5 review F2)
    const mail = [3, 2, 1].map((k) => raw(T, 'supervisor', obs('mail-bounce', 'smtp'), now - k * DAY));
    assert.match(candidates(T), /propose mail-bounce-smtp /);
    const mw = propose(T, 'mail-watch', ['--json', JSON.stringify(check({ title: 'Mail', run: 'make mail' })), '--why', 'Mail keeps bouncing', '--evidence', ...mail]);
    passes(mw);
    T.answer(qidOf(mw), 'No');
    assert.doesNotMatch(candidates(T), /mail-bounce/, 'its key is declined');
    passes(T.run(['recurring', 'reopen', 'mail-watch'], OWNER));
    assert.match(candidates(T), /propose mail-bounce-smtp /, 'listed again once its name is reopened');
    // a stop
    T.onMain(() => ({ 'ci-main': check() }));
    const s = propose(T, 'ci-main', ['--stop', '--why', 'It has passed every run for a year']);
    passes(s);
    const q = question(T, qidOf(s));
    assert.deepEqual(q.change, { recurring: { 'ci-main': null } });
    assert.match(plainOf(q), /stop the job/);
    assert.deepEqual(q.choices.map((x) => x.label), ['Yes', 'No']);
    assert.equal(q.recommendation, 'Yes');
    T.answer(q.id, 'Yes');
    const pend = json(T.ok(['recurring', 'list', '--json'])).pending;
    assert.deepEqual(pend.map((p) => [p.qid, p.status]), [[q.id, 'stopping']], 'a Yes approves it');
  } finally { T.done(); }
});

test('A9: dashboard-data upkeep.recurring.proposals lists open, registering and stopping questions until they land; recurring-landing-stalled after 2 running days, held days not counted', () => {
  const T = setup('dash');
  try {
    T.onMain(() => ({ 'ci-main': check() }));
    // two names, asked in reverse name order: rows are by name within a question (task-6-2 F1)
    const open = qidOf(askChange(T, { recurring: { disk: DISK, backup: check({ title: 'Backups run', run: 'make backup' }) } }));
    const reg = qidOf(askChange(T, { recurring: { tidy: chore() } }));
    T.answer(reg, 'Yes');
    const stop = qidOf(askChange(T, { recurring: { 'ci-main': null } }));
    T.answer(stop, 'Yes');
    const props = () => json(T.ok(['dashboard-data'])).upkeep.recurring.proposals;
    const p = props();
    const at = (q) => question(T, q).created_at.replace(/\.\d{3}Z$/, 'Z');
    assert.deepEqual(p.map((x) => [x.qid, x.name, x.title, x.asked_at, x.status]), [
      [open, 'backup', 'Backups run', at(open), 'open'],
      [open, 'disk', DISK.title, at(open), 'open'],
      [reg, 'tidy', chore().title, at(reg), 'registering'],
      [stop, 'ci-main', check().title, at(stop), 'stopping'],
    ], 'in the order asked');
    T.jobsChore('recurring', (j) => { j.tidy = chore(); });
    passes(T.merge('recurring', ['--approved', reg]));
    assert.ok(!props().some((x) => x.qid === reg), 'dropped once its chore PR merged');
    // not landed after 2 days of Upkeep running: a finding; 3 days with 1.5 held: none
    const findings = () => json(T.ok(['metrics', '--json'])).findings.filter((f) => f.kind === 'recurring-landing-stalled');
    assert.deepEqual(findings(), [], 'nothing yet');
    const now = Date.now();
    backdate(T, (o) => o.id === stop && o.op !== 'set', now - 2.5 * DAY - HOUR);
    backdate(T, (o) => o.id === stop && o.op === 'set' && o.by === 'owner', now - 2.5 * DAY);
    const f = findings();
    assert.deepEqual(f.map((x) => [x.severity, x.subject]), [['medium', stop]], JSON.stringify(f));
    // no clock in its words (ruling d-20261203-184428568): the owner's ack holds as it waits
    assert.equal(f[0].detail, `answered Yes on ${iso(now - 2.5 * DAY).slice(0, 10)}; ci-main not landed after more than 2 days of Upkeep running`);
    assert.equal(f[0].suggestion, `recurring apply ${stop}; chore pr recurring --title "…"; merge --chore recurring --approved ${stop}`);
    // held days are counted as the fold holds Upkeep, never from its raw lines (PR #892, review 27 F2).
    // An owner's park line on Upkeep alone (an old kit's) holds nothing: the fold sets it aside, and the
    // finding stands
    passes(T.run(['goal', 'hold', 'upkeep', 'run', '--owner'], OWNER));
    const upId = json(T.ok(['log', '--type', 'goal', '--json'])).find((g) => g.kind === 'upkeep').id;
    backdate(T, (o) => o.type === 'goal' && o.id === upId, now - 2.5 * DAY + HOUR / 2);
    raw(T, 'owner', { type: 'goal', op: 'set', id: upId, hold: { mode: 'park', reason: 'an old kit' } }, now - 2.47 * DAY);
    assert.match(T.ok(['log-check']), new RegExp(`ignored: \\S+ ${upId}: `), 'the fold sets the park aside');
    assert.deepEqual(findings().map((x) => x.subject), [stop], 'a park the fold sets aside holds nothing');
    // a move holds Upkeep only up to its bound: one standing 22 hours counts 6, so 54 of the 60 hours
    // since the Yes ran, and the finding stands
    const mv = T.run(['fleet', 'park', '--move'], SUP);
    passes(mv);
    const op = /\((f-\d{8}-\d{9})\)/.exec(mv.out)[1];
    passes(T.run(['fleet', 'resume'], SUP));
    const moveAt = (from, to) => {
      backdate(T, (o) => o.type === 'goal' && o.op === 'set' && o.hold?.fleet === op && !o.hold.undoes, from);
      backdate(T, (o) => o.type === 'goal' && o.op === 'set' && o.hold?.undoes === op, to);
    };
    moveAt(now - 2.5 * DAY + 2 * HOUR, now - 1.5 * DAY);
    assert.deepEqual(findings().map((x) => x.subject), [stop], 'a move past its bound counts as held only up to it');
    // and within the bound its hours are not counted: Yes 52.8 hours ago, 6 of them held, 46.8 ran
    backdate(T, (o) => o.id === stop && o.op === 'set' && o.by === 'owner', now - 2.2 * DAY);
    moveAt(now - 2.1 * DAY, now - 1.5 * DAY);
    assert.deepEqual(findings(), [], 'the held hours, up to the bound, are not counted');
  } finally { T.done(); }
});

test('A10: plain ask and thread ask apply the same rules: a declined change and a pending name are refused, with the owner-thread exception; a supervisor-started thread is refused', () => {
  const T = setup('ask-rules');
  try {
    const no = declined(T, { recurring: { disk: DISK } });
    refused(askChange(T, { recurring: { disk: DISK } }, ['--new-because', 'it filled up again']), new RegExp(`${no}[^\\n]*declined[^\\n]*thread ask`));
    const open = qidOf(askChange(T, { recurring: { tidy: chore() } }));
    refused(askChange(T, { recurring: { tidy: chore({ every: '2w' }) } }), new RegExp(open));
    const { t, u } = ownerThread(T);
    refused(threadAsk(T, t, { recurring: { disk: DISK } }), new RegExp(`${no}[^\\n]*declined`));
    const r = threadAsk(T, t, { recurring: { disk: DISK } }, ['--turn', u]);
    passes(r);
    assert.equal(question(T, qidOf(r)).thread, t);
    const no2 = declined(T, { recurring: { 'tidy-two': chore() } });
    const supT = supervisorThread(T, no2, 'About tidy');
    const supU = UID.exec(T.run(['thread', 'say', supT, 'Yes, ask me'], OWNER).out)[0];
    refused(threadAsk(T, supT, { recurring: { 'tidy-two': chore() } }, ['--turn', supU]), new RegExp(`started by the supervisor|the supervisor started[^\\n]*|${no2}`));
    assert.match(threadAsk(T, supT, { recurring: { 'tidy-two': chore() } }, ['--turn', supU]).text, /the supervisor started|started by the supervisor/);
    // --turn with nothing declined stays refused (kit-162 final-12b F1)
    const plainT = ownerThread(T, 'A new job please');
    // an entry of its own: tidy-two's declined chore() with a new title would be the same job (C28)
    refused(threadAsk(T, plainT.t, { recurring: { fresh: chore({ title: 'Fresh', every: '2w' }) } }, ['--turn', plainT.u]), /--turn only cites the owner's turn when asking a declined job again, and nothing here is declined/);
  } finally { T.done(); }
});

test('A11: the owner\'s recurring reopen writes one owner recurring-reopen observation; the same line from the supervisor or a ticket session lifts nothing', () => {
  const T = setup('reopen-line');
  try {
    const no = declined(T, { recurring: { disk: DISK } });
    const now = Date.now();
    raw(T, 'supervisor', { type: 'observation', kind: 'recurring-reopen', subject: 'recurring:disk', source: 'owner', detail: 'reopened disk' }, now + 1000);
    raw(T, 'kit-9-x', { type: 'observation', kind: 'recurring-reopen', subject: 'recurring:disk', source: 'owner', detail: 'reopened disk' }, now + 2000);
    refused(askChange(T, { recurring: { disk: DISK } }), new RegExp(no));
    const before = observations(T).filter((o) => o.kind === 'recurring-reopen').length;
    passes(T.run(['recurring', 'reopen', 'disk'], OWNER));
    const mine = observations(T).filter((o) => o.kind === 'recurring-reopen' && o.created_by === 'owner');
    assert.equal(observations(T).filter((o) => o.kind === 'recurring-reopen').length, before + 1, 'one line');
    assert.equal(mine.length, 1);
    assert.equal(mine[0].subject, 'recurring:disk');
    assert.equal(mine[0].source, 'owner');
    passes(askChange(T, { recurring: { disk: DISK } }));
  } finally { T.done(); }
});

test('A12: after a reopen, a re-ask and a second decline, a further re-ask waits for a newer reopen; orient never groups recurring-reopen lines', () => {
  const T = setup('cycle');
  try {
    declined(T, { recurring: { disk: DISK } });
    passes(T.run(['recurring', 'reopen', 'disk'], OWNER));
    const again = declined(T, { recurring: { disk: DISK } });
    refused(askChange(T, { recurring: { disk: DISK } }, ['--new-because', 'still filling up']), new RegExp(`${again}[^\\n]*declined`));
    passes(T.run(['recurring', 'reopen', 'disk'], OWNER));
    passes(askChange(T, { recurring: { disk: DISK } }));
    // three owner reopen lines on three days, on one key, are never a signal
    const now = Date.now();
    const ids = [5, 4, 3].map((k) => raw(T, 'owner', { type: 'observation', kind: 'recurring-reopen', subject: 'recurring:quiet', source: 'owner', detail: 'reopened quiet', source_key: 'recurring-reopen:quiet' }, now - k * DAY));
    const cl = json(T.ok(['orient', '--json']));
    assert.ok(!cl.some((c) => (c.ids ?? []).some((i) => ids.includes(i))), JSON.stringify(cl));
  } finally { T.done(); }
});

test('A13: supervisor.md documents candidates, proposals and reopening in the Orient step and under Recurring jobs', () => {
  const md = cliRead(fs.readFileSync, fs, new URL('../docs/devteam/process/supervisor.md', import.meta.url), 'utf8');
  const orient = md.slice(md.indexOf('**Orient**'), md.indexOf('### Monitoring'));
  assert.match(orient, /Recurring candidates/);
  assert.match(orient, /recurring propose/);
  assert.match(orient, /recurring reopen/);
  const jobs = md.slice(md.indexOf('## Recurring jobs'), md.indexOf('## 4.'));
  for (const w of [/recurring propose <name> --json/, /--stop/, /--thread <t-id> --turn <u-id>/, /recurring reopen <name>/, /recurring-landing-stalled/, /doesn't record/, /don't withdraw and re-ask/]) assert.match(jobs, w);
});

test('A14: a No is remembered however the kit can record it: an answer starting with No, a No said in its thread before a withdraw, and an answer a later line voided; other words are no decline', () => {
  const T = setup('nos');
  // each part its own job: the same declined entry under another name is refused (C28), so each name runs its own command (spec-3 F3-1)
  const own = (n) => ({ ...DISK, run: `make check-${n}` });
  try {
    // (b) the owner's No in other words
    const words = qidOf(askChange(T, { recurring: { aa: DISK } }));
    T.answer(words, 'No, not now');
    refused(askChange(T, { recurring: { aa: DISK } }, ['--new-because', 'it filled up again']), new RegExp(`${words}[^\\n]*declined`));
    // (a) a No said in the question's thread: the kit can't record it, the supervisor withdraws, and that is the decline
    const { t } = ownerThread(T, 'About a disk job');
    const shown = threadAsk(T, t, { recurring: { bb: DISK2 } });
    passes(shown);
    const q = qidOf(shown);
    passes(T.run(['thread', 'say', t, 'No, I do not want that one'], OWNER));
    passes(T.run(['withdraw', q, '--reason', 'the owner said no in the thread'], SUP));
    refused(askChange(T, { recurring: { bb: DISK2 } }, ['--new-because', 'asking again']), new RegExp(`${q}[^\\n]*declined`));
    // a question withdrawn before the owner wrote anything is no decline
    const quiet = qidOf(askChange(T, { recurring: { cc: own('cc') } }));
    passes(T.run(['withdraw', quiet, '--reason', 'not yet'], SUP));
    passes(askChange(T, { recurring: { cc: own('cc') } }));
    // (d) a No that a later line voided (a rewritten question reads open again) still counts
    const voided = qidOf(askChange(T, { recurring: { dd: own('dd') } }));
    T.answer(voided, 'No');
    // voided as kit-162's rewrite helper does it: the question's first line edited in place (spec-2 F2-3)
    const dir = path.join(T.old, LOG);
    for (const name of fs.readdirSync(dir).filter((x) => x.startsWith('supervisor-'))) {
      const p = path.join(dir, name);
      fs.writeFileSync(p, cliRead(fs.readFileSync, fs, p, 'utf8').split('\n').map((l) => { const o = l ? JSON.parse(l) : null; return o?.type === 'question' && o.op === 'new' && o.id === voided ? JSON.stringify({ ...o, question: 'Should I add this job after all?' }) : l; }).join('\n'));
    }
    passes(T.run(['withdraw', voided, '--reason', 'reworded'], SUP));
    refused(askChange(T, { recurring: { dd: own('dd') } }, ['--new-because', 'reworded']), new RegExp(`${voided}[^\\n]*declined`));
    // words that don't start with No are no decline: --new-because asks again, as today (spec-2 F2-1, F2-2)
    const maybe = qidOf(askChange(T, { recurring: { ee: own('ee') } }));
    T.ok(['answer', maybe, 'maybe, let me think', '--in-words'], OWNER);
    passes(askChange(T, { recurring: { ee: own('ee') } }, ['--new-because', 'they asked to think']));
    // --turn with nothing declined keeps today's refusal words (answer.test.mjs:132)
    const fresh = ownerThread(T, 'A fresh job');
    refused(threadAsk(T, fresh.t, { recurring: { ff: own('ff') } }, ['--turn', fresh.u]), /thread ask --turn: a recurring-edit question is never asked about an earlier turn/);
  } finally { T.done(); }
});
