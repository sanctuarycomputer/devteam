// kit-1202: what ack-budget's test files share; each importer is its own process and gets its own copy.
import { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { elapse } from './kit-1202-shared.mjs';
import { fleetFixture, json } from './kit.mjs';

const FROM = new URL('../ack-budget.test.mjs', import.meta.url).href;

const here = path.dirname(fileURLToPath(FROM));
const SRC = fs.readFileSync(path.join(here, '..', 'docs', 'devteam', 'scripts', 'devteam.mjs'), 'utf8');
const SUP = { DEVTEAM_ROLE: 'supervisor' };
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const H = 3600000;
const DAY = 24 * H;
const fixtures = [];
after(() => { for (const F of fixtures) F.done(); });

// A definition's own text from devteam.mjs: a function up to its closing brace, a const to its end
const fnText = (name) => { const i = SRC.indexOf(`\nfunction ${name}(`); assert.ok(i >= 0, `devteam.mjs defines ${name}`); return SRC.slice(i, SRC.indexOf('\n}\n', i) + 2); };
const constText = (name, end) => { const i = SRC.indexOf(`\nconst ${name} = `); assert.ok(i >= 0, `devteam.mjs defines ${name}`); return SRC.slice(i, SRC.indexOf(end, i) + end.length); };
const now = Date.parse('2026-11-20T12:00:00Z');
const at = (ago) => new Date(now - ago).toISOString();

// The owner's ruling from the Inbox (ask --acks): ackFacts, ownerSaysYes and ownerRuling, alone,
// over a question view given.
// others: later or earlier --acks questions, each { id, acks, created_at, view: { status } }
function loadRuling(view, others = []) {
  const asked = { type: 'question', id: view?.id, acks: view?.acks, created_at: at(3 * H) };
  const ctx = vm.createContext({
    DAY: 864e5, isObj: (x) => !!x && typeof x === 'object' && !Array.isArray(x), writerClass: (by) => by,
    logGet: (id) => (id === view?.id ? asked : null), questionView: (q) => (q.id === view?.id ? view : q.view),
    logObjects: (type) => (type === 'question' ? [asked, ...others] : []),
  });
  return vm.runInContext(`${constText('OWNER_ACK_DAYS', ';\n')}${constText('OWNER_ACK_DAYS_MAX', ';\n')}${constText('sameAnswer', '};\n')}${constText('MEASURED_DURATION', ';\n')}${constText('COUNTDOWN', ';\n')}${constText('ackFacts', ';\n')}${constText('SEV_RANK', ';\n')}${constText('rulingHolds', '\n};\n')}${constText('ACK_LENGTHS', ';\n')}${constText('ownerSaysYes', '\n};\n')}${constText('ownerAckDays', '\n};\n')}${constText('acksList', ';\n')}${constText('ackCanChange', ';\n')}${fnText('ownerRuling')}\n;({ ackFacts, rulingHolds, ownerSaysYes, ownerRuling })`, ctx);
}

// kit-1202: the fixture each part of ack-budget's fourth-ack test builds: the original's lines, its waits as
// elapse, so a part reaches its state without the real clock.
function moveFixture(name) {
  // stalled after nine seconds; an ack lapses after about eleven, room for a dozen slow CLI calls
  const F = fleetFixture(name);
  fixtures.push(F);
  const { old, ok, g, run } = F;
  const fails = (args, role) => { const r = run(old, args, role); assert.notEqual(r.status, 0, `${args.join(' ')} should fail: ${r.out}`); return `${r.err}\n${r.out}`; };
  const sf = path.join(old, 'docs/devteam/project/settings.md');
  fs.writeFileSync(sf, fs.readFileSync(sf, 'utf8').replace('"forge": "git"', '"forge": "git", "next_move_stall_hours": 0.0025, "finding_ack_hours": 0.003'));
  g(['add', '-A'], old); g(['commit', '-qm', 'settings'], old); g(['push', '-q', 'origin', 'main'], old);
  const sup = (args) => ok(old, args, SUP);
  const O = sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from']).split('\n')[0].trim();
  const G = sup(['goal', 'add', '--title', 'Building', '--outcome', 'Building holds', '--measure', 'the owner says it holds', '--target', '1', '--unit', 'attested', '--direction', 'up', '--source', 'owner', '--question', 'Does it hold?', '--non-goals', 'none', '--preconditions', 'first part', 'second part', '--priority', '1', '--from', O]).split('\n')[0].trim();
  sup(['goal', 'set', G, '--milestones', JSON.stringify([{ title: 'all of it', target: 1, preconditions: [1, 2], tickets: 2 }])]);
  ok(old, ['goal', 'decide', G, 'approve', '--force']);
  sup(['feature', 'add', 'building', '--json', JSON.stringify({ title: 'Feature building', goals: [G], preconditions: [`${G}#1`, `${G}#2`], stories: [{ id: 'B-S1', text: 'it works', release: 'v1.0.0' }] })]);
  const phase = (id, to) => ok(old, ['phase', to], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id });
  for (const id of ['ch-01-one', 'ch-02-two']) {
    sup(['ticket', 'add', id, '--json', JSON.stringify({ title: `Ticket ${id}`, feature: 'building', component: 'ch', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`${id}/**`], done_when: ['its check passes in CI'] })]);
    phase(id, 'build');
  }
  elapse(old, 9500);
  const one = 'ticket:ch-01-one build:';
  const two = 'ticket:ch-02-two build:';
  const open = (s) => json(ok(old, ['metrics', '--json'])).findings.find((x) => x.kind === 'move-stalled' && x.subject === s);
  // until its ack has lapsed, however slow the runner; a dated ack (ack --next --by, kit-297) lasts
  // until its until, so a finding-ack's until goes back 8 days too, past ACK_BY_MAX_DAYS (a hold's keeps its own)
  const back = (s) => {
    elapse(old, 12000);
    const dir = path.join(old, 'docs/devteam/run/log');
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.jsonl'))) {
      const p = path.join(dir, f);
      fs.writeFileSync(p, fs.readFileSync(p, 'utf8').split('\n').map((l) => (l.includes('"kind":"finding-ack"') ? l.replace(/"until":"([^"]+)"/, (_, t) => `"until":"${new Date(Date.parse(t) - 8 * DAY).toISOString()}"`) : l)).join('\n'));
    }
    assert.ok(open(s), `${s} back once its ack lapsed`);
  };
  return { F, old, ok, g, run, fails, sup, phase, one, two, open, back };
}

export { at, constText, DAY, fixtures, fnText, H, loadRuling, moveFixture, now, sleep, SRC, SUP };
