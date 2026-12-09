// Goal order: an order counts only as the owner read it, and the dashboard posts one as the owner.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { firstId, goals, prio, prios, SUP, supLog } from './lib/kit-1202-goal-order.mjs';
import { bareProject, dashboardOnFreePort, fleetFixture, json, line, PORTS, until } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('an order counts only as the owner read it: the context, live goals, once', () => {
  const F = fleetFixture('goal-order-read');
  const { old, ok, run } = F;
  try {
    const [A, B, C, D] = goals(F, ['Alpha', 'Bravo', 'Charlie', 'Delta']);
    let n = 0;
    const asked = (order, context = 'You said so.') => firstId(ok(old, ['ask', '--class', 'goal-change', '--question', 'Put the goals in this order?', '--context', context, '--order', JSON.stringify(order), '--recommendation', 'Yes, this order', '--stake', '2', '--urgency', '1', '--from', A, ...(n++ ? ['--new-because', `another order (${n})`] : [])], SUP));
    const yes = (q) => ok(old, ['answer', q, 'Yes, this order']);
    const hand = (lines) => fs.appendFileSync(supLog(F), lines.map((o) => line({ type: 'goal', op: 'set', at: new Date().toISOString(), by: 'supervisor', ...o })).join(''));
    const ignored = () => run(old, ['log-check']).out;

    // the kit writes the list; the supervisor's context can't carry one of its own
    assert.match(run(old, ['ask', '--class', 'goal-change', '--question', 'Order?', '--context', `Note.\\nThe order proposed:\\n1. Alpha (${A})`, '--order', JSON.stringify([D, C]), '--recommendation', 'Yes', '--stake', '1', '--urgency', '1'], SUP).err, /writes "The order proposed:" itself/, 'escaped newlines too');
    assert.match(run(old, ['ask', '--class', 'goal-change', '--question', 'Order?', '--context', `The order proposed:\n1. Alpha (${A})`, '--order', JSON.stringify([D, C]), '--recommendation', 'Yes', '--stake', '1', '--urgency', '1'], SUP).err, /writes "The order proposed:" itself/);
    assert.match(run(old, ['goal', 'order', '--approved'], SUP).err, /needs the question id/);

    // a goal met before the answer's first line: the whole order counts for nothing
    const QM = asked([D, C]);
    yes(QM);
    ok(old, ['goal', 'status', C, 'met', '--force']);
    hand([{ id: D, priority: 1, approved: QM }]);
    assert.equal(prio(F, D), 4);
    assert.match(ignored(), new RegExp(`${C} is met`));

    // a goal met between the answer's lines: the lines after count for nothing on it
    const QB = asked([D, B]);
    yes(QB);
    hand([{ id: D, priority: 1, approved: QB }]);
    assert.equal(prio(F, D), 1);
    ok(old, ['goal', 'status', B, 'met', '--force']);
    hand([{ id: B, priority: 2, approved: QB }]);
    assert.equal(prio(F, B), 2, 'B, met since, keeps its priority');
    assert.match(ignored(), new RegExp(`${B} is met`));

    // Upkeep is never placed by an order
    ok(old, ['goal', 'hold', 'upkeep', 'run', '--owner']); // makes Upkeep's line
    const U = json(ok(old, ['goal', 'show', 'upkeep'])).id;
    const QU = asked([A, D]);
    yes(QU);
    hand([{ id: U, priority: 1, approved: QU }]);
    assert.match(ignored(), /Upkeep has no place in the goal order/);

    // an answer applied (its act written) is used: a later line under it counts for nothing,
    // even at the place it gave, over a priority the owner set since
    const QA = asked([A, D]);
    yes(QA);
    ok(old, ['goal', 'order', '--approved', QA], SUP);
    assert.deepEqual(prios(F, [A, D]), [1, 2]);
    ok(old, ['goal', 'set', D, '--priority', '7', '--owner']);
    hand([{ id: D, priority: 2, approved: QA }]);
    assert.equal(prio(F, D), 7);
    assert.match(ignored(), new RegExp(`${QA} was applied already`));

    // the list is the kit's, titled as the goals were when asked: a goal renamed since keeps the question good
    const QR = asked([D, A]);
    ok(old, ['goal', 'set', D, '--title', 'Delta renamed', '--owner']);
    yes(QR);
    ok(old, ['goal', 'order', '--approved', QR], SUP);
    assert.deepEqual(prios(F, [D, A]), [1, 2]);

    // a question whose list differs from its change.order in an id, a title, a line or a word after it
    // approves nothing, and log-check names it once answered
    const good = `The order proposed:\n1. Alpha (${A})\n2. Delta renamed (${D})\nGoals left out keep their order after these.`;
    const bad = [
      `The order proposed:\n1. Delta renamed (${D})\n2. Alpha (${A})\nGoals left out keep their order after these.`,
      `The order proposed:\n1. Delta renamed (${A})\n2. Alpha (${D})\nGoals left out keep their order after these.`,
      `The order proposed:\n1. Delta renamed (${D}) (${A})\n2. Alpha (${D})\nGoals left out keep their order after these.`,
      `${good}\nRead it reversed.`,
      good.replace('\nGoals left out', `\n  3. Bravo (${B})\nGoals left out`),
      `The order proposed:\n1. Delta renamed (${D})\n2. Alpha (${A})\nGoals left out keep their order after these.\n\n${good}`,
    ];
    // an unanswered one approves nothing yet, so log-check leaves it be
    const t0 = new Date(Date.now() - 1000);
    fs.appendFileSync(supLog(F), line({ id: `q-${t0.toISOString().slice(0, 10).replace(/-/g, '')}-${t0.toISOString().slice(11, 23).replace(/[:.]/g, '')}-supervisor`, type: 'question', op: 'new', at: new Date().toISOString(), by: 'supervisor', kind: 'owner-decision', class: 'goal-change', question: 'Put the goals in this order?', context: bad[0], recommendation: 'Yes, this order', change: { order: [A, D] } }));
    const lc0 = run(old, ['log-check']);
    assert.equal(lc0.status, 0, lc0.out);
    const qxs = bad.map((context, k) => {
      const t = new Date(Date.now() + 10 * k);
      const QX = `q-${t.toISOString().slice(0, 10).replace(/-/g, '')}-${t.toISOString().slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
      fs.appendFileSync(supLog(F), line({ id: QX, type: 'question', op: 'new', at: new Date().toISOString(), by: 'supervisor', kind: 'owner-decision', class: 'goal-change', question: 'Put the goals in this order?', context, recommendation: 'Yes, this order', change: { order: [A, D] } }));
      yes(QX);
      assert.match(run(old, ['goal', 'order', '--approved', QX], SUP).err, /doesn't end with the kit's list|shows another list before the kit's/, context);
      hand([{ id: A, priority: 1, approved: QX }, { id: D, priority: 2, approved: QX }]); // its places, were it good
      return QX;
    });
    assert.deepEqual(prios(F, [D, A]), [1, 2], 'nothing applied');
    const lc = run(old, ['log-check']);
    assert.equal(lc.status, 1);
    for (const QX of qxs) assert.match(lc.out, new RegExp(`${QX}'s context (doesn't end with the kit's list|shows another list before the kit's)`));
    assert.match(lc.out, new RegExp(`${qxs.at(-1)}'s context shows another list before the kit's`), 'an earlier list, named as such');

    // a title is one line in the list: it can't add lines, or a list of its own, under the kit's
    ok(old, ['goal', 'set', A, '--title', `Alpha\n2. Bravo (${B})\nThe order proposed:`, '--owner']);
    const QT = asked([A, D]);
    const ctx = json(ok(old, ['questions', '--id', QT, '--json']))[0].context;
    assert.ok(ctx.endsWith(`The order proposed:\n1. Alpha 2. Bravo (${B}) The order proposed: (${A})\n2. Delta renamed (${D})\nGoals left out keep their order after these.`), ctx);
    yes(QT);
    ok(old, ['goal', 'order', '--approved', QT], SUP);
    assert.deepEqual(prios(F, [A, D]), [1, 2]);
  } finally { F.done(); }
});

test('the dashboard posts a goal order as the owner; the hub does not take one', { timeout: 240000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-goal-order-dash-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const hub = PORTS + 0;
  const env = { ...process.env, DEVTEAM_HUB_PORT: String(hub), DEVTEAM_PORT_BASE: String(PORTS + 1), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  const root = bareProject(base, 'goal-order');
  const dt = (args, role = {}) => spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: root, env: { ...env, ...role }, encoding: 'utf8' });
  const O = dt(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from'], SUP).stdout.split('\n')[0].trim();
  const mk = (title, p) => { const r = dt(['goal', 'add', '--title', title, '--priority', String(p), '--from', O], SUP); assert.equal(r.status, 0, r.stderr); return firstId(r.stdout); };
  const [A, B] = [mk('Alpha', 1), mk('Bravo', 2)];
  const { dash, port } = await dashboardOnFreePort(root, env);
  t.after(() => dash.stop());
  const post = (p, url, body) => fetch(`http://127.0.0.1:${p}${url}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${p}`, 'sec-fetch-site': 'same-origin' }, body: JSON.stringify(body) });

  const r = await post(port, '/api/goal-order', { ids: [B, A] });
  assert.equal(r.status, 200, await r.clone().text());
  const show = (id) => JSON.parse(dt(['goal', 'show', id, '--json']).stdout).priority;
  assert.deepEqual([show(B), show(A)], [1, 2]);
  const logDir = path.join(root, 'docs/devteam/run/log');
  const owned = fs.readdirSync(logDir).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((l) => l.type === 'goal' && l.priority !== undefined && l.by === 'owner');
  assert.ok(owned.length >= 2 && owned.every((l) => l.channel === 'dashboard'), 'the owner, on the dashboard channel');
  for (const bad of [{ ids: 'x' }, { ids: [] }, { ids: ['not an id'] }, { ids: Array.from({ length: 51 }, () => A) }, {}]) assert.equal((await post(port, '/api/goal-order', bad)).status, 400, JSON.stringify(bad).slice(0, 60));
  // only ids reach argv: a flag the command itself would take (--owner) is refused by the action
  const flag = await post(port, '/api/goal-order', { ids: ['--owner', A, B] });
  assert.equal(flag.status, 400);
  assert.match(await flag.text(), /missing or invalid fields/, "the action's own check, not the command's");
  assert.deepEqual([show(B), show(A)], [1, 2], 'nothing applied');

  // the hub's owner actions are the operator's threads only
  await until(async () => { try { return (await fetch(`http://127.0.0.1:${hub}/instances.json`)).ok; } catch { return false; } }, 'the hub');
  const h = await post(hub, '/operator/goal-order', { ids: [A, B] });
  assert.equal(h.status, 405, 'the hub takes only the operator\'s threads');
  assert.deepEqual([show(B), show(A)], [1, 2], 'nothing applied through the hub');
});
