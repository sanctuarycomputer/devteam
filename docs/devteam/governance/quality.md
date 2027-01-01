# Quality

What must be true before code merges: the definition of done, the gates, the review standard, how a merge happens, how releases are cut, and the shape of the documents the work leaves behind.

`code-style.md` says what good code is. This file says how it is checked.

## 1. Definition of done

A ticket may merge only when all of these hold at the PR's exact head.

`devteam.mjs check-ticket <id>` checks the ones a machine can. `merge` runs it, then the gates, then merges.

1. **Done-whens.** Every done-when in the ticket is met and shown by a command or a test in `verification.md`, not by a claim.
2. **Spec and plan.** `project/tickets/<id>/spec.md` and `plan.md` exist at the head, and the supervisor has logged `approve-spec` and `approve-plan` acts for the ticket.
3. **Verification.** `project/tickets/<id>/verification.md` has a table row per done-when: the done-when, the command, the result.
4. **Final review.** A final review record says `Verdict: APPROVE <full sha>` at a commit that holds at the head (§3). It is by a named reviewer who is not the author, and no Critical or Important finding is undispositioned. `risk: high` needs two, from two sessions.
5. **Gates.** Every gate in the settings passes at the head (`merge` runs them in a clean worktree).
6. **Names.** The PR title is `<ticket-id>: <one line a user could read>`. The branch is `ticket/<ticket-id>`.
7. **Rulings.** Every ruling and owner answer the worker received is in the spec's or plan's Rulings section.
8. **Suppressions.** No new bare lint suppression. Every suppression is `doctrine-exception(<rule-id>): <reason>` (`code-style.md` §16).
9. **Files touched.** Every changed file is in one of these two places:
   - inside the ticket's `touches` and, once components draw lines, also inside its component's line, or the line of any one it names in `components` or `touches_components`
   - in its own `project/tickets/<id>/` folder, in the ticket's repo (another repo's project folder holds only `tickets/`)
10. **One-way doors.** The PR body's `## One-way doors` section is `None.` or links the owner's answer (a `q-…` id). It can't say `None.` when the ticket lists one.

Who checks each point:

| Points | Checked by |
|---|---|
| 2, 3, 4, 6, 9, 10 | mechanical |
| 1, 7, 8 | the final reviewer |
| 5 | the gates |

## 2. Gates

A rule is real only when a gate runs it.

### Defining a gate

The project's gates live in `project/settings.md` as `gates`. Each entry takes one of two forms:

```
gates: { "<name>": "<command>" }
gates: { "<name>": { "cmd": …, "junit": "<report path>", "paths": ["<glob>", …] } }
```

A gate with `paths` runs only on PRs that change a matching file. Use it for a monorepo's per-app gates.

### Where gates run

- **`merge`** runs every gate at the PR head before merging, except a gate `covered_by` the forge's green checks at that exact head ([Covered by the forge](#covered-by-the-forge)). It uses a fresh worktree of the PR head.
- **`devteam.mjs gate --all`** runs every gate in the current checkout. In a repo link's checkout it runs that repo's gates, and its gate lines name the repo. At adoption, run it on `main` to see which gates already fail.
- **`devteam.mjs gate <name> -- <command>`** is how workers run gates locally. It records time, result and (with `--junit`) each test, so slow and flaky tests show up in the metrics.

`merge` sets two variables, so a compiled stack doesn't rebuild from scratch:

- `DEVTEAM_MAIN`: the main checkout
- `DEVTEAM_CACHE`: a gitignored cache folder

For example:

| Stack | Use of the cache |
|---|---|
| Cargo | `CARGO_TARGET_DIR=$DEVTEAM_CACHE/target cargo test` |
| CMake | `cmake -B $DEVTEAM_CACHE/build` |
| Maven | `mvn -Dmaven.repo.local=$DEVTEAM_CACHE/m2` |
| Bundler | `bundle config set --local path $DEVTEAM_CACHE/bundle` |

### Gates run gently

The box gates run on is shared with every agent session, and often with other fleets. So every gate the kit runs gets low CPU and IO priority, and node's own test runner is told to start fewer processes. That covers `gate`, `gate --all`, `merge`'s gates and its ratchet rerun at the base, and a gate a PR adds. Agent sessions keep normal priority.

**Settings**

| Setting | What it is | Values |
|---|---|---|
| `review_build_nice` | the niceness added | default 10; 0 is normal priority |
| `review_build_ionice` | the IO class | `low` (the default: best-effort level 7), `idle` or `off` |
| `review_build_jobs` | how many processes one run may start | see below |

Where `nice` or `ionice` is missing or refuses (a Mac has no `ionice`), the gate runs without it. A refusal is probed again after ten minutes.

**How `review_build_jobs` is read**

- **Unset:** a quarter of the cores its cgroup may use (`cpu.max`, else the host's), at least 1. This is halved (rounded up) while the host's 1-minute load is above twice the host's CPUs.
- **A number:** that many.
- **0:** passes nothing.

The count is never passed when it is not fewer than the cores.

**Which runners get a process count**

The count reaches only a runner whose worker count the kit fully decides. A `gate -- node --test ...` gets `--test-concurrency=N` (node's default is the cores less one) where that node takes it, unless the command sets its own or names a config file.

Nothing else is told a number, in env or flags. A project's own worker choice can live where the kit can't see it, and a flag or env would beat it:

- jest and vitest take a pin from a spread base config, `mergeConfig`, `extends` or a preset.
- Rails skips its 50-test threshold when `PARALLEL_WORKERS` is set.
- make and node-gyp are serial by default, so `MAKEFLAGS` or `JOBS` would raise them.

For those, the gentle part is the priority alone. Nothing edits a project's own files.

**The kit's own background work**

The same two priority settings apply to:

- the children of the supervisor's `wait` loop: `metrics`, `messages`, the sensor poll and stream collectors
- the dashboard's periodic ones: `hello`, and a `dashboard-data` build no page read waits on

What the owner waits on keeps normal priority:

- any command typed by the owner or the supervisor
- an owner action from the dashboard
- a `dashboard-data` build a page read waits on (one that finds a background build already running waits for that one, at most 20 s)
- the dashboard's `accounts-tick`, which can relaunch sessions: a tmux server it started would hold every later window at its priority, and no process can lower its niceness again

**What is recorded**

Each gate line records the cores, the host's 1-minute load at the run's start and end, and the host CPUs that load is set against. (`/proc/loadavg` is the host's inside a container, so a cgroup's cores would read every tenant's load as this box's.)

A gate line's `nice` is the niceness added, not the niceness reached. A gate run from an already-niced shell ends higher, at most 19.

`metrics --json` compares the failure rate above twice those CPUs with the rest, as `gates.load_vs_failure`. It includes how many failed runs had a test that timed out, read from `--junit`. Pre-existing failures count as passes, and runs on uncommitted code don't count at all.

It raises `load-failures` (medium) when all of these hold:

- there are ten runs or more a side
- there are at least three high-load failures
- high load fails at least twice as often, and ten points more (compared in whole numbers)

### Gates for every project, day one

| Gate | Fails on | Law |
|---|---|---|
| format | unformatted code (autofix first) | `L-ERG-2` |
| lint | any lint error | `L-ERG-1` |
| typecheck | any type error (typed stacks) | `L-LOGIC-3`, `-5` |
| test | any failing test, random order on | `L-TEST-1`, `-4` |
| coverage | branch coverage under the floor in the settings, on `domain/**` | `L-TEST-3` |
| dead-code | unused exports, files or dependencies | |
| duplication | copy-paste over the threshold in the settings | |
| secrets | any secret detected | `L-SEC-8` |
| lockfile | install not frozen, or a dependency younger than the cooldown | `L-SEC-6`, `-8` |
| escape-hatch | a bare suppression comment | `L-ESC-1` |
| devteam | `devteam.mjs validate` fails | |

Add accessibility and lab performance once there is a UI, and evals with thresholds once there is an AI feature.

### Default tools

| Stack | Tools |
|---|---|
| TypeScript | Biome (or ESLint + Prettier), `tsc --noEmit`, vitest (`sequence.shuffle`), knip, jscpd |
| Ruby | RuboCop, RSpec `--order random`, SimpleCov, debride, flay |
| Python | ruff, pyright, pytest + pytest-randomly, coverage.py, vulture |
| Go | gofmt + golangci-lint, `go test -shuffle on -cover`, staticcheck, dupl |
| Rust | rustfmt + clippy, nextest, cargo-llvm-cov, cargo-machete |
| Everywhere | gitleaks, for secrets |

Record the choice in the settings.

### Component lines (invariant C)

Once `settings.components` draws lines, every tracked file in home belongs to exactly one component's `owns`. The kit's own files (`docs/devteam/**`, the project folder) belong to the computed `devteam` line, which is set aside before any component is asked.

**Who checks what**

| Check | What it does |
|---|---|
| `validate` | checks main |
| `check-pr` and `merge` | check the tree that would land, and refuse what a PR adds outside every line |
| `observe-metrics` | raises `unowned-files` and starts no new ticket until a chore extends a line |
| `check-ticket` | refuses a file outside the ticket's line |

**The tree that would land**

`check-pr` and `merge` get it from `git merge-tree --write-tree` of the head onto main, on every forge.

- They fetch main first, so a push from another clone counts. When that fetch fails they refuse the run, dry runs included.
- A checkout with no `origin` remote fetches nothing and judges its own main.
- A conflict, or a git older than 2.38, fails closed. `validate` warns of an older git in the same words once lines are declared.

**Which settings are read**

All four checks above (`validate`, `check-pr` and `merge`, `observe-metrics`, `check-ticket`) read committed settings:

- For a ticket PR, and for any PR that leaves `settings.md` alone: main's.
- For a plan or chore that changes `settings.md`: the settings it would land. `check-pr` and `merge` also validate these as `validate` would (an unknown link kind, a component on a link that can't hold one).

With no lines on main or at the head, those settings are read from `settings.md` itself, never from a merged tree, so url links alone need no git 2.38. Base, head and main are read by `git show` and merged key by key and link by link. A key or link entry that both main and the branch changed, and differently, is refused until main is merged into the branch.

`validate` run in a `chore-<slug>` checkout that changes `settings.md` judges that chore's landing tree the same way. Anywhere else, it judges main's tree under main's settings.

**Empty globs and gaps**

- A glob that matches nothing is a `line-empty` warning. It excludes nothing, so it never refuses a PR or blocks a ticket.
- A gap on main also blocks plan PRs. Their `validate --strict` reports it as an error, so the chore that extends a line lands first.

### Secrets

gitleaks scans the history, run from the repository root, and the history holds the kit's log.

**Why the kit ships a config.** gitleaks' `generic-api-key` rule reads the log's `source_key` as a key when its value has a digit in it. (`source_key` is the key that groups repeats of one signal, a slug such as `spend-spike-nov9-10`.) So the kit ships `docs/devteam/gitleaks.toml`: gitleaks' default rules, plus one allowlist on that rule for a `source_key` whose value is a slug, matched on the JSON key.

**What still fails**

- a real secret anywhere else on a log line (its `detail`, a sensor's `sample`)
- a `source_key` value that isn't a slug
- anything the other rules catch: they all still see `source_key`

**Setting it up**

- **No `.gitleaks.toml` in the project:** `init` writes one that extends the kit's. A kit sync adds that file where main has none (`supervisor.md` §9).
- **A `.gitleaks.toml` already there:** extend the kit's from it, beside its own rules and allowlists:

  ```toml
  [extend]
  path = "docs/devteam/gitleaks.toml"
  ```

  That replaces `useDefault = true`, which the kit's file already sets (gitleaks takes one `[extend]`).
- **One whose `[extend]` already names another file:** copy the kit's `[[rules]]` block instead.
- **A gate that passes `--config`:** name `.gitleaks.toml` or the kit's file.

Allowlist nothing else for the log. A finding there is a secret until shown otherwise.

**Evidence.** Allowlist nothing else for evidence either. A red run's evidence file, a test proof's `.tap` and `.json` (`reviews/proofs/`) and any output a record quotes are scanned like every other file.

- No raw command, test or log output is committed verbatim as evidence. Commit only a summary or the lines that prove the point, read for secrets first.
- The one exception is a test proof's `.tap`, the whole output by design. It is read before it is committed, and deleted with its `.json` if it holds a secret (`worker.md` §6, No secrets in evidence).

### Modes

| Mode | A gate in this mode fails when |
|---|---|
| **enforced** | there is any violation |
| **ratchet** | the violation count rises, or a changed line violates |

- A tool with its own baseline (`rubocop --auto-gen-config`, a brakeman ignore file, a coverage floor) ratchets itself.
- For a pass/fail command, put `"mode": "ratchet"` in the gate. `merge` then reruns a failing gate at the merge base, and lets the PR through, with a warning, if it fails there too.

**Adopting an existing codebase**

1. Turn each gate on in ratchet mode, with its count recorded in the settings.
2. Open one chore ticket per component to bring it to green.
3. Flip the gate to enforced when that lands.

Workers bring the legacy lines they change up to the code rules and leave the rest.

### Covered by the forge

A gate the forge's CI already runs can say so:

| Value | Trusts |
|---|---|
| `"covered_by": "ci"` | every check the forge reports |
| `"covered_by": ["<check name>", …]` | those checks |

It is trust in those checks at the exact head sha `merge` is landing, never at an earlier commit. `merge` reads the PR again and skips the gate only when every one of them is complete and green at that sha.

The gate runs as usual when any of these is true:

- a check is missing, failed, pending, skipped or neutral
- the head moved
- the PR changes `.github/`
- the forge has no checks

**Prefer the list form,** and use it when a PR has many checks. Under `"ci"`, a check that never reported can't be seen; the list form can see it. In the list, name CI jobs (check runs): a commit status of the same name can be posted by anyone with push access.

`merge` says which gates it trusted, and its act records them. `covered_by` is the owner's gate field (gate-change).

### Comments and readability

These are the reviewer's. Each of the following is a Minor finding:

- a non-obvious decision with no comment saying why
- a name that needs a comment
- a comment that restates the code

## 3. Review

Adversarial review is the main defect filter between an agent's first pass and `main`.

### What a reviewer does

- **Non-author.** For spec, plan and task reviews, a fresh subagent the author starts counts. A final review comes from a reviewer that has not seen the build:
  - on a normal ticket, a fresh subagent
  - on `risk: high`, two, from two sessions other than the worker's, ideally different models
- **Adversarial.** The job is to find the defect. Default verdict: not approved. Approve only after looking and failing to find a Critical or Important issue.
- **Against the rules, not taste.** A finding cites a Law id, a spec line, a contract clause, a gate, or a value or refusal of the project (`V<n>`, `R<n>` in `project/strategy.md`). A finding that cites nothing is a suggestion and never blocks.
- **Scoped.** Read the diff and what it cites. Where a test can't prove a property, mutate the code in a scratch copy and check a test fails.
- **Re-runs a red check (spec reviewer).** Re-run at least one `red seen` cell and see its line fail. Its evidence file (`worker.md` §4) holds the mutation to apply in a scratch copy and the command to run. An empty cell (not `deferred: plan task N`) is a `weak-check` finding.
- **Keeps secrets out of records.** A reviewer quoting output in a record trims it to the lines that prove the point, and reads its own proof files for secrets before handing them over, as a worker does (`worker.md` §6, No secrets in evidence). A reviewer can't change the test, so for a proof that holds a secret it reports the leak and hands over no proof.

### At an exact head: when a verdict still holds

A verdict names the commit it reviewed. It still holds at a later head only if every commit since does nothing but these:

- **Adds new review-record files.** A test proof under `reviews/proofs/` is one when `test-proof verify` finds it well formed (`worker.md` §6). Editing any byte of a proof voids the verdict.
- **Fills in a record,** in one of three ways:
  - an empty Disposition cell filled
  - a missing `- Reviewer:` line added
  - a missing `- Records:` line added to a record written after that commit
- **Cancels out.** A commit and its exact revert count as no change, unless either adds or deletes a record.

Any other edit to a record, deleting one, or changing anything else voids the verdict. A dissent can't be edited away.

An unnamed record counts for nothing, and fails the ticket only while it is the latest in its track.

A final reviewer reads and runs that commit in `devteam.mjs review-worktree <ticket> <sha> [--name <suffix>]`. This is a detached tree under `.worktrees/`, seeded like a worker's. The reviewer removes it afterwards with `review-worktree --remove <path>`.

### Test proofs

Instead of rerunning the full suite, a final reviewer may cite a current, full, passing test proof: one `test-proof verify` prints a cite line for (`worker.md` §6). The reviewer puts that line in the record. It names the proof by file and sha256:

```
- Test proof: <file> sha256:<hex> …
```

**What counts as full.** Only a run of the `test` gate as merge runs it.

**When a later run cancels a proof**

- A newer `test-proof` run of the same command at the same code that did not pass (failed or inconclusive) supersedes a pass, whether or not its proof was committed. A plain `gate` run does not.
- Once that happens, a cite of the earlier pass is dead, even after a still newer pass, and the ticket needs a new final review.
- That newer pass is citable in its turn, so a flaky suite rerun until it passes yields a citable proof.
- A newer pass never supersedes an earlier pass.

**Who checks the cite**

- `check-pr` only warns, wherever it runs, about a cited proof whose run is not in the log it reads. On a forge's CI it reads only the landed log.
- `check-ticket`, and so merge, reads the live log on the box and fails it.

**What the reviewer still runs.** At least one test command itself, and the mutations it owes, as the spec reviewer re-runs a `red seen` cell. This is stated, not checked, since `check-ticket` can't tell the reviewer's run from the worker's.

**What a proof is worth.** A proof is evidence that a run happened, not a signature. A proof the record doesn't name is no evidence the reviewer relied on. CI and the merge gates still run at merge.

### Stages

The stages are design (before the feature is planned), graph (before any ticket starts), spec, plan, contract (before the stage word), task (before the next task) and final (before the merge).

These stages are for tickets and plans. A session PR (§4) has none unless the owner asks for one.

**Values and refusals** are checked at design, graph and spec review, where what gets built is decided. The reviewer reads `project/strategy.md` and answers each value's and refusal's check for the work in front of it. A crossed refusal is Critical.

**The design reviewer** also checks the spine's Neighbouring goals (`planning.md` §2) against the roadmap and the other open goals' designs. An overlap they show that the design misses is CHANGES.

**Task and final reviews** hold the code to the spec and don't reopen values and refusals.

### Passes

1. **Pass 1** is adversarial. The author then fixes.
2. **Pass 2** is a cold confirm, diff-only, by someone who is neither author nor fixer. A new Critical here forces pass 3.
3. **Pass 3:** a Critical here stops the ticket, which goes to the supervisor as `blocked`.

### Review depth (a trial)

Each pass costs a reviewer's whole read, so a lighter depth may be tried. It is never a standing rule, and it needs the owner's yes for that trial. A yes to one trial, or to this rule, is never a yes to the next.

**Which tickets are eligible**

A ticket is eligible only when all of these hold:

- it is `size: S`
- it is `risk: normal`
- it is not `uncertainty: high`
- it provides and consumes no contract
- it has no one-way door

Every ticket not eligible keeps every stage above: `size: M`, `risk: high`, `uncertainty: high`, a contract, a one-way door, or a goal-level door to cite in a plan review.

**Before any ticket runs lighter**

1. The supervisor asks the owner in the Inbox: `ask --class improvement-trial`, reason `owner-only`, no default. The question names:
   - the slice (one feature, component, or the next N eligible tickets)
   - the measures
   - the length
   - the end condition below
2. On the owner's yes, the supervisor records the trial as `act --class improvement-trial --approved <qid>`. The kit refuses this for an answer to another class or one already used. The trial covers that slice only.

**During the trial**

- Every other eligible ticket in the slice runs lighter and the rest keep full depth, so the two halves are alike.
- As each lighter ticket is picked, the supervisor marks it with an act citing the trial: `--refs <ticket> <the trial's decision or act>`.
- The kit refuses a mark worded as lowering review depth when the mark:
  - names no ticket, or more than one
  - says the trial grows or stays
  - cites no trial the owner said yes to (answered, never defaulted), or one they corrected
- The order of work is unchanged: a ticket builds only after `approve-plan`.

**What changes on a lighter ticket**

| Review step | On a lighter ticket |
|---|---|
| separate spec, plan and task reviews | skipped |
| final review | covers every task at the head, stays adversarial and is never skipped |
| pass 2, the cold confirm | runs only when pass 1 found a Critical or Important issue |

On every other ticket the Passes rule above is unchanged.

What the skipped reviews checked moves to the supervisor's own read, before `approve-spec` and `approve-plan`. The supervisor:

1. reads the whole spec and plan, not only the TL;DR
2. answers each value's and refusal's check (`project/strategy.md`)
3. writes those answers in the approval act's text (after `--`)

**When the trial ends**

- **Normally:** when at least 10 lighter tickets have merged and at least 4 weeks have passed.
- **At once,** with every ticket back at full depth, on either of these:
  - any escaped defect traced to a lighter ticket
  - a final-review rejection rate more than 10 points above the full-depth half's

**Comparing the two halves**

The supervisor splits the halves by hand at the end, from `metrics --json`'s per-ticket rows and the review records. The comparison covers final-review first-pass rejection, escaped defects, and dollars and hours per point.

The supervisor then reports the numbers to the owner. Keeping the lighter depth, or widening it, is a new question with those numbers, never a carry-on.

### Severity

| Severity | Means | Blocks |
|---|---|---|
| **Critical** | wrong behaviour, data loss, a security hole, a broken contract, a Law violated without a marker | yes |
| **Important** | a real defect or missing test with a plausible failure path; Doctrine ignored with no reason | yes |
| **Minor** | correct but worse than it should be | no |
| **Suggestion** | taste, or no rule cited | no |

A gap outside the ticket's done-whens and contracts is Minor: a missing check or undecided edge on behaviour none of them names. A real defect, a crossed strategy refusal (`R<n>`) or a violated Law keeps its severity.

### The record

One markdown file per pass, committed where the work is reviewed:

```
project/tickets/<id>/reviews/<stage>-<pass>[<track>].md     spec, plan, contract, task, final (on the ticket branch)
project/tickets/<id>/reviews/task-<n>-<pass>[<track>].md     a later review pass on task <n>
project/reviews/<feature>/graph-<pass>[<track>].md            graph (on the plan branch)
project/reviews/<design-slug>/design-<pass>[<track>].md       design (on the plan branch)
```

`<track>` is empty for the first independent review, and `b`, `c` for further ones (`final-1.md`, `final-1b.md`).

The file has:

- **A `- Reviewer:` line.**
- **A `- Date:` line:** when the review was made, in UTC (`2026-11-20T19:40Z`). With it, `metrics` can tell this week's first passes from all time, and show whether a change to how specs and plans are written worked.
- **A findings table,** described below.
- **The verdict,** as its last line, with the full 40-character SHA.

For example:

```markdown
# Final review, pass 1

- Reviewer: reviewer-b (fresh subagent, claude-opus)
- Date: 2026-11-20T19:40Z
- Reviewed: 3f2a…e91c (the whole branch)

| Id | Severity | Rule | Where | Finding | Disposition |
|---|---|---|---|---|---|
| F1 | Important | L-LOGIC-3 | src/domain/session.ts:41 | defect: error returned as a string, not the typed sum | fixed |
| F2 | Minor | spec §3 | src/domain/session.ts:70 | other: expiry comment restates the code | fixed |

Verdict: APPROVE 3f2a9c1e0d7b4a6f8c2e1d0b9a8f7e6d5c4b3a2e
```

**Finding ids.** Each is a capital prefix and a number: `F1`, `R2`, `CR3`, or per pass, `F4-1`.

**Finding categories.** Each Finding opens with one category word and a colon, so findings can be counted by kind:

| Category | Means |
|---|---|
| `weak-check` | passes when broken, or never seen red |
| `code-fact` | wrong about code or tools |
| `undecided` | an open choice the spec or plan leaves |
| `defect` | wrong behaviour |
| `contradicts` | disagrees with the spec, a contract or another doc |
| `coverage` | no check |
| `harness` | flaky or unsafe test |
| `untraced` | no task owns it |
| `tldr` | the TL;DR doesn't match the plan |
| `touches` | outside the ticket's touches |
| `other` | none of these |

**Dispositions.** The reviewer leaves the `Disposition` column empty. The author fills it in with this command, which keeps the row's shape:

```
devteam.mjs dispose <ticket> <record.md> <F-id> "<disposition>"
```

| Disposition | Means |
|---|---|
| `fixed` | |
| `wont-fix <reason>` | with the reviewer's agreement |
| `disputed` | goes to the supervisor |
| `wrong` | the reviewer agrees it was a false positive |

### Records in home

A ticket's records can be in home while its code is in a linked repo (its records are on home's `ticket/<id>`). Each final review record then has one more line, `- Records: <full sha>`: the home commit of the records the reviewer read.

```markdown
- Reviewer: reviewer-b (fresh subagent, claude-opus)
- Date: 2026-11-20T19:40Z
- Records: 08fc4e37ef2c671724b0312a007428463aced147
- Reviewed: 3f2a…e91c in the linked repo, records at 08fc…a147 in home
```

- **Two commits.** The verdict names the code's commit in the linked repo. The `- Records:` line names the records' commit in home, and that commit must hold at the records head by the same rule.
- **Required.** `check-ticket`, `merge` and `merge --landed` refuse a final without it.
- **Which commit to name.** The one the reviewer read, from before the record itself was committed (the records SHA its `- Reviewed:` line gives, for example). Never the branch head that holds the record.
- **Adding a missing line.** A record written without the line can have it added on home's `ticket/<id>` before the records land. That is a fill-in, which keeps the verdict, when it names a commit where the record did not exist yet.
- **A malformed line.** A `- Records:` line that names no full 40-character SHA (a short one, or words beside it) can't be corrected in place, since only a missing line may be filled in. A new final pass in that track, with the line right, takes its place.

### One-way doors in a plan review

**The owner answered at goal level** (a `one-way-door` question asked with `--goal`, not `--ticket`). The plan review checks that the plan does nothing the answer didn't cover. If so, it says it on its own line:

```
- Goal-level door: <qid> covers this plan
```

`act --class approve-plan --approved <qid>` refuses unless the latest approving plan review has that line for that qid. A plan that goes further needs its own `one-way-door` question for the ticket.

**The owner picked a door's marked alternative** (a choice the door question marked `"approves": true`, not its recommendation). A plan built on that pick carries this line:

```
- One-way door <qid>: <choice>
```

The plan review checks two things:

1. The choice is a real way to go ahead, not a no in other words ("keep things as they are", "park it"). A no approves nothing, so the verdict is CHANGES, and the review says so.
2. The plan really is built on that choice, not on the recommendation.

When both hold, it approves with the same line in the review. `act --class approve-plan` needs the line in both.

### What fails `check-ticket` and `validate`

`check-ticket` fails when any of these is true:

- no final review was made at the head
- the latest final review in any track says `CHANGES`
- fewer named reviewers approved than the risk needs
- any Critical or Important finding lacks a disposition

`validate` fails a landed feature whose latest graph or design review is missing or not `APPROVE`.

### Probes and remediation scripts

**A probe** (`project/sensors/<name>.mjs`, `supervisor.md` Monitoring) gets these checks on top:

- **Reads only.** Every call it makes reads. A production write belongs in a remediation, on its own ladder class.
- **No credential output.** It never prints, logs or echoes a credential, and doesn't pass one in argv to a CLI. The kit redacts what it knows, but a transformed value (reversed, split, hashed) gets past it.
- **Fingerprints that group.** Fingerprints and templates leave out ids, numbers, emails and timestamps, so one cause is one fingerprint. Use the provider's own fingerprint where it has one.
- **Bounded.** It reads from `DEVTEAM_SINCE`, pages within the 2 MB and 5,000-event caps, and prints a cursor last.
- **Tested.** Its verification has a `sensor test <name>` run with no invalid lines. A revision's has the old and new probes against the same window (`--since`).

**A remediation script** (`project/remediations/<name>.mjs`) gets the probe's checks, except the first, because it writes. Instead:

- It does exactly its one action (a restart, a scale, a rollback to `DEVTEAM_PARAMS.to`).
- It prints what it did, and exits non-zero when it didn't.
- It has an undo named in settings, or says why it can't.
- It reads its target from params, never from production text.

### Measuring reviews

`metrics` reports:

- **First-pass rejection per stage.** A healthy fleet rejects 20 to 30% of first passes. Near zero means the reviewer prompt went soft.
- **The share of findings dispositioned `wrong`.** High means taste: tighten the rules.
- **First passes' blocking findings by category word** (`none` for a finding without one).
- **Escaped defects:** defects found after merge, logged as observations of kind `escaped-defect`.

Two of these numbers use different windows:

| Name | What it counts |
|---|---|
| `escaped_defects`, the count | `metrics`' whole window (all time by default) |
| `escaped-defects`, the high finding | only those since the last retro, or in the last 14 days when that is shorter or there is no retro |

The finding counts only that window, so a defect the retro already worked through stops raising it. It also says which window it counted. Its subject is the all-time total, which only goes up, so an ack never hides a new defect. The owner's Inbox Yes on it holds until a new defect (a new subject), not when the window's count or retro date moves.

The supervisor proposes prompt or rule changes from these at retros.

## 4. Merging

Only the supervisor merges, and only with `devteam.mjs merge`:

| Command | Lands |
|---|---|
| `merge <ticket-id>` | a ticket PR |
| `merge <ticket-id> --landed` | nothing: it checks a ticket merged outside `merge`, and logs the act |
| `merge --plan <feature>` | a plan PR |
| `merge --chore <slug>` | a chore PR (log, retro, design, architecture) |
| `merge --session <thread>` | a session PR (branch `session/<thread>`, home only) |

`--dry-run` runs every check and gate and stops before the merge.

The head must be up to date with `main`. A head that moves after the request is a new request. The supervisor still reads the diff: `merge` proves the shape, the supervisor judges the content.

### Ticket PRs

`merge <ticket-id>` does these in order:

1. runs `check-ticket` at the exact head
2. checks the log rule
3. runs every gate in a clean worktree at that head, except one `covered_by` the forge's green checks there (§2)
4. runs `gh pr merge --match-head-commit`
5. logs the act

**It works in the ticket's repo.** It uses that repo's PR, `merge_method`, forge, `ignored_checks` and gates. Gates are never inherited from home: a repo with no `gates` is refused, just as home is when it has none. `merge` first fetches home's main and that repo's, and refuses if either fetch fails. The `gate` and `act` lines land in home's log with a `repo` field.

**Dependencies merge first.** A ticket merges only after every ticket in its `depends_on` has merged, in whatever repo each is, since across repos neither the branch nor the gates can see a provider that hasn't landed.

- `merge` and `check-pr` refuse it otherwise, dry runs included.
- A dependency whose repo this machine can't read or fetch fails closed: "cannot confirm <dep> is merged".
- A ticket that reaches main before a dependency anyway (merged by hand or in the forge's UI) is the `merged-out-of-order` finding.

**Other repos.** Plan and chore PRs are always home's. A chore that must change another repo is a ticket of kind `chore` in that repo's component. `check-pr --repo <id> [--path <checkout>]` runs the same checks, minus the gates and the approval acts, for a PR in another repo, in its checkout or the one `--path` names.

The kit installs no forge workflow in any repo: `merge` is where these checks are enforced.

### Tickets merged outside `merge`

`merge <ticket-id> --landed` is for a ticket merged by a merge commit of its exact head, with nothing else in it. It runs the same checks and gates at that head, onto the main it landed on. Nothing lands, and the act is logged only if all pass.

- It is refused while records in home haven't landed.
- It is refused for a merge that moves a submodule pointer, since no check reaches the code behind a submodule. Use a linked repo component with records "home" instead.
- It is allowed under a merge hold, since it lands nothing.

### Plan PRs

`merge --plan <feature>` needs `validate --strict` at the head, design and graph reviews holding, and the log rule.

### Chore PRs

`merge --chore <slug>` checks the log rule, and these limits on what the PR changes:

- **Never:** anything under `project/log` or `project/tickets`. The exception is `chore-log`, which changes `project/log` and nothing else.
- **With `--approved <qid>`:** anything outside `project/`. The `<qid>` is an owner answer. When the PR changes a real kit file, the answer must be in a `governance-edit`, `process-edit` or `gate-change` question (chat counts).

Some files under `project/` have rules of their own: see [Settings the owner owns](#settings-the-owner-owns), [Repo links](#repo-links), [Url links](#url-links) and [The jobs file](#the-jobs-file).

A real kit file is one under the kit's own path, other than `project/` and `run/`. The encrypted stores a `chore-secret-<n>` lands with the answer that posted them are not real kit files.

**Kit syncs are the exception to that second limit.** A `chore-devteam-sync-<tag>` needs no `--approved` for what it changes outside `project/` in either of these cases:

- **Under `settings.upstream_sync` `"adopt"`,** when all of these hold:
  - it is a whole upstream release newer than main's `upstream_base`, at main's tip
  - its tag is on upstream's default branch
  - each kit file is byte-identical to the tag
  - it changes exactly the kit files that release changed
- **Under an owner's standing rule scoped `chore:devteam-sync`,** when every changed kit file is byte-identical to the tag, on upstream's default branch.

### Session PRs

A session PR is the work of an owner thread's session (`process/thread.md`). It has no review unless the owner asks for one.

`merge --session <thread>` checks:

- the log rule
- every gate in a clean worktree at the exact head, as for a ticket
- the forge's checks, which must be green where the repo has CI (none reported is refused there)

There are no spec, plan or review records.

It is refused:

- while a ticket's PR is up to date with a final at its head or an open merge request (30 minutes at most)
- with no `--approved` to lift it, if it touches a protected path

**Protected paths**

Since a session PR has no review unless the owner asks for one, `merge --session` refuses a head that adds, changes or deletes any of these:

| Kind | Paths |
|---|---|
| The kit | anything under `docs/devteam/` except `docs/devteam/project/artifacts/` |
| Repo root | a dotfile or dot-folder at the repo root, or the root `scripts/` |
| Agent config | `AGENTS.md`, `CLAUDE.md` or `.claude/` at any depth |
| Packages | a package manifest or lockfile |
| Test config and setup | test-runner config and setup files (`*.setup.*`, `setupTests.*`, `conftest.py`, `pytest.ini`, `tox.ini`, `setup.cfg`, `Makefile`), or a file named `*flaky*` or `*quarantine*` |
| Review and CI | `CODEOWNERS`, `renovate.json*`, `codecov.yml`, and CI files (`Jenkinsfile`, `*-pipelines.y*ml`, `cloudbuild.y*ml`) |
| Lint, type-check and format config | `eslint*`, `tsconfig*`, `.prettier*`, `biome.json*` |
| Deploy config | `Dockerfile*`, `render.yaml`, `fly.toml`, `vercel.json`, `netlify.toml`, `wrangler.*`, `Procfile`, `lefthook.yml` |
| Secret files | `*.enc.*`, `.env*`, a `secrets/` folder |
| Named in a command | any file a gate's or `release`'s command names |

It also refuses a head that deletes a test file. Those changes take a ticket, or a chore with the owner's answer.

**When a repo has CI.** A repo has CI where the forge reports any check on main's head, or main has a `.github/workflows/` file or one of the CI files above. There, a head with no checks reported is refused. On a repo with no CI, its gates are the whole check.

### Settings the owner owns

A ticket, plan or chore PR that changes a setting the owner owns needs `--approved <qid>`, an answered question of that setting's class. `gates` has two exceptions, adding a gate and moving a gate's ceiling or floor, both below the table.

| Class | Settings |
|---|---|
| `gate-change` | `gates`, `worktree_setup`, `worktree_files` (they decide what a gate run sees) |
| `governance-edit` | `autonomy_ceilings`, `agent_command`, `agent_trust_command`, `resume_command`, `responder_command`, `worker_compact_window`, `worker_denied_commands`, `forge`, `main_branch`, `merge_method`, `merge_admin`, `upstream_repo`, `upstream_sync`, `package_name`, `package_source`, `release`, `secret_commands`, `incident_slots`, `remediations`, and `project`, which names every public link |
| per entry | `links` ([Repo links](#repo-links)) |

The rest of `project/settings.md` (caps, timings, components) is the supervisor's.

**Adding a gate**

A chore PR that only adds gates needs no `gate-change` answer for them. It is class `gate-add`, the supervisor's. It counts as only adding when all of these hold:

- the new entries come after main's
- each new entry is a lowercase name with only `cmd`, `paths`, `junit` or `mode`
- every gate main has is identical as JSON, field order included, and in its order (reordering main's gates alone is a change too)
- no key is repeated under `gates`

`merge` runs the new gates at the PR's head, and records them as their own `gate-add` act. A failing new gate is refused unless it is in ratchet mode.

A plan PR's gate is the owner's.

**Moving a gate's ceiling or floor**

A gate's ceiling or floor can also move with no `gate-change` answer, under the owner's rule scoped `gate:<name>`, by at most 2, or 5% of the old value when that is more.

Neither exception, adding a gate or moving its ceiling or floor, covers `worktree_setup` or `worktree_files`, since both act on the checkout before every gate runs.

**Trialling `worker_compact_window`**

A trial is asked as one `governance-edit` question. The question:

- names both its chores (`--approves chore-<start>,chore-<end>`)
- shows both values, the measures, the length and the end condition

The end chore lands under that same answer, never a second question and never also an `improvement-trial` (`supervisor.md` §9).

### Repo links

For a `repo` link in `links`:

| Change | Class |
|---|---|
| adding, removing or re-kinding the link | `governance-edit` |
| its `remote`, `main_branch`, `forge`, `merge_method`, `release`, `project`, `title`, `notes`, `for` or `source` | `governance-edit` |
| its `gates`, `worktree_setup`, `worktree_files` or `ignored_checks` | `gate-change` |
| its `path` | not the owner's |

Each repo link entry the PR changes lands only as an act of the `--approved` answer wrote it. `link add|set|rm --approved` logs one act per entry its question showed, with the entry that lands and the one main had. So one answer never lands an entry its question didn't show.

### Url links

Nothing on a `url` link is the owner's. Url links are the supervisor's, and `merge` lands a change to one only as a `registry-edit` act wrote it.

**The acts must lead from main's entry to the new one.** This holds for each url link whose entry on main differs from the one that would land. `link add|set|rm` logs an act naming the link, and each act records two hashes:

- `prior_hash`: the entry it replaced (null for an add)
- `entry_hash`: the entry it wrote (null for a removal)

The first act must have replaced exactly the entry main has, and the last must have written exactly the entry that lands. That can be one act, or an add then a set between landings.

**Stale acts never match.**

- An act made from an entry main has since changed never matches. So a stale `link set` never reverts a newer entry, and an old `link rm` never removes a link added again since.
- An act without `prior_hash` (written before it existed) never matches.

**Only acts logged since main last changed that link's entry count.** That point is found from the last 200 commits on main's first-parent line that touched `settings.md`.

- An owner's hand-revert of a link on main expires the older acts for that link, and only that link. An old act made from the entry main has again can't carry its entry back over the revert.
- A change to another link or another setting expires nothing.
- There is no time window, so an unrelated settings landing expires no act.
- A link already as main has it needs no act.

**`link land`** carries an entry into the chore on the same terms, and refuses one main changed since its act: "main's links.<id> changed since <act>; re-run link set".

**What this check is worth.** Only `merge` checks these acts, never `check-pr` (the forge's check can't read the supervisor's live log). It is a process check, not an authority boundary (`registry-edit` is constitutional): a url link lands through `link add|set|rm` and its act, not a stray edit.

### The jobs file

The jobs file, `docs/devteam/project/recurring.json`, is the owner's: a `recurring-edit` question. It lands only in a chore PR of its own, with `--approved <qid>` for an answer that showed exactly its change. `merge` refuses a head that is behind a main whose jobs changed.

### Which main a merge lands on

`merge` lands onto the main its checks judged:

- **Forge git:** a lease push.
- **GitHub:** a re-fetch just before `gh pr merge`, which leaves the call itself as the one window.
- **Records in home** land on GitHub's current main, with no re-fetch, and their branch never touches the jobs file.

### With no forge CLI

With no forge CLI (no `gh`, a self-hosted git remote), set `forge: "git"`. The PR is then a file, `run/pr/<branch>.md`: a `# <title>` line, then the body (or `--title` and `--body-file`).

`merge` checks it as it would a PR, merges the exact verified sha with `--no-ff` onto the main its checks judged, with no git hooks, and pushes with a lease on that main. If main moved, the push fails, which is the same guard as `--match-head-commit`.

### Workers never merge

A worker never merges. Where the agent CLI supports it (Claude Code), `devteam.mjs worker` and `planner` launch the session with a settings file in `run/agent/`. The file is per session. It denies `worker_denied_commands` and installs the `stop-ok` hook.

**What this is worth.** It is a convenience, not a wall. It binds only workers and planners, never the supervisor, and doesn't depend on the repo's own agent config. The supervisor's `merge` is where devteam's checks are enforced. The kit installs no forge workflow of its own, so a merge done on the forge's own button skips them. A project's CI (its gates, from the Baseline goal) is its own.

**What is denied by default**

- `gh pr merge`
- `gh api`
- any forced push
- any push that names `main` as a whole ref, meaning `main` comes:
  - after a space, a quote, `:`, `{`, `}`, `)`, a backtick, `;`, `\` or another character no ticket or plan branch holds
  - or after `/`, at the end or before such a character (`$` and `{` among them)
  - or after `heads/`, followed by anything (a pattern refspec such as `refs/heads/main*`)

**How the push rules match**

- The rules are globs over the command's text, not a parse of its refspecs.
- A push rule with a space next to `main` also gets a copy with a tab, a newline and a carriage return there (a setting holds no control character).
- A push rule that names `main` also names the main branch of the repo the session works in. A sibling on `trunk` gets `git push* trunk*` and the rest too.
- A branch that only holds the word (`ticket/client-140-remaining`, `plan/maintenance`) pushes under the default.
- A bare `maintenance` or `HEAD:maintenance` is refused with `main`. This fails closed: workers push `ticket/` and `plan/` branches.

**Names the rules would block**

Since those rules match a push's whole text, a session could not push its own branch by name if they matched its ticket id or planner feature. A worker would be stuck at `git push -u origin ticket/<id>`. Examples:

- under an owner's broader rule such as `git push*main*`, an id with `main` in it, like `domain` or `maintain`
- under the default, a planner feature named `main`

So such a name is caught early:

| Where | What happens | Fix |
|---|---|---|
| `ticket add`, `feature add`, `recurring ticket`, a plan's merge, `validate` on a plan branch (for the plan's new tickets), a planner's first start | refused | rename it: a new ticket, the old one superseded |
| `recurring start`, for a job whose name holds such a word (a recurring worker chore's ticket is named for its job) | refused; `validate` warns of it up front | the owner renames the job |
| `validate` and `worker`, for one already on main | only a warning | the supervisor supersedes it with a renamed ticket, or pushes the branch for it |

`metrics`' `recurring-failing` suggests a fix id without such a word.

**Catching a merge made without `merge`**

Since the rules are a convenience, `metrics` raises `merged-without-merge` (high) for a merge on any repo's main that no merge act made. That is either:

- a ticket that reads merged with no `merge-word` act
- a merge commit whose branch head no merge act names

Only merges after the finding reached home's main count. That start date is the time of the commit that brought the kit's code with the check to home's main or, where main has never held that code, when main first pinned a release with it.

With no start date, one medium finding (`merged-without-merge`, subject `start-date`) says that this check and `merged-out-of-order` can't judge, and why, once main has a merge to judge.

### The log rule

Checked on every PR. A PR may change `project/log/<X>.jsonl` only if one of these holds:

- it is the `plan/<feature>` PR and X is `plan-<feature>`
- it is `chore-log`

Either way, it may only append lines that are valid, in time order, in their month, and not in the future.

## 5. Releases

Every release is a tag on `main` with a GitHub Release whose body is the changelog. The supervisor prepares it.

Shipping it to production is a ladder class (`release-production`, constitution §2):

| Rung | The supervisor |
|---|---|
| 1 | asks |
| 2 | asks with a default |
| 3 | releases and reports |

At any rung it releases only when every gate passes at the tagged commit.

### Cutting a release

1. **Draft.** `devteam.mjs notes <previous-tag>` groups the tickets merged since by the stories they served ("completed", "advanced", "other"). The supervisor adds what users will notice and any migration steps. Below rung 3 it asks a `release-production` question with the tag it proposes (`vX.Y.Z`, semver from what changed) and the notes.
2. **Tag and release.** On the owner's yes, or on its own at rung 3, the supervisor runs:

   ```
   git tag -a vX.Y.Z <sha> -m vX.Y.Z && git push origin vX.Y.Z
   gh release create vX.Y.Z --verify-tag --notes-file <notes>
   ```

   It logs this as an act of class `release-production` (with `--approved <qid>` when it asked). A rollback-safe production migration is the same, class `production-migration`. A candidate is `vX.Y.Z-rcN` with `--prerelease`.
3. **Promote.** Promotion is whatever the project already does, recorded in the settings as `release` ([below](#the-release-setting)).
4. **Roll back** by promoting the previous tag the same way. On a `branch` release this needs `--force`; where the forge refuses force pushes, release a revert as a new tag instead. Fix forward otherwise. A migration that is not rollback-safe is a one-way door.
5. **Per repo.** `release` is per repo: a repo link has its own, and a component may set its own tag pattern (`release: { "tag": "web/v*" }`).
   - Release, staging and production acts name their repo (`act … --repo <link>`), and `notes … --repo <link>` reads that repo's history.
   - A ticket is released when its merge is in a release of its own repo and component. One with several `components` is released when a release of every one holds it.
6. **Changelog file.** If the project keeps a `CHANGELOG.md`, the release PR (a `chore-release-<tag>` PR merged before tagging) prepends the same notes to it.

Two rules apply throughout:

- The PR title is the unit of the changelog: `<ticket-id>: <one line a user could read>`.
- Cut releases on a schedule, not by scope. A feature's release map says where a story is expected; the notes record where it landed.

### The `release` setting

| Value | How production is reached |
|---|---|
| `"tag"` (the default) | deploy from the tag |
| `{ "branch": "production" }` | push the tagged commit to that branch: `git push origin vX.Y.Z^{commit}:refs/heads/production` |
| `"merge"` | the project deploys whenever `main` changes (Heroku's automatic deploys, a deploy-on-push workflow) |
| `{ "on": "merge", "paths": ["app/**"] }` | the same, when only some paths deploy |

**With `"tag"` or a branch,** the tag and the release exist first, so every production state has a name and notes. A release always fast-forwards the branch, so this works where the forge refuses force pushes.

**With `"merge"`, or its `paths` form,** every merge that changes what deploys is a release, so `merge` needs `release-production`'s authority. Tags are then names given after the fact. That authority is either:

- the class on rung 3
- a `release-production` decision for that ticket: `decide --class release-production --refs <ticket>`, then `merge <ticket> --decision <d-id>`

`merge` logs the release as an act. A decision on the owner's answer releases only the targets that question named (its `--ticket`, or its `--approves` for a batch), each once.

**What counts as deploying, with `paths`:**

- The kit's own folder never deploys.
- Common build files count as deploying even outside `paths`, since a platform rebuilds when they change: `Procfile`, `Aptfile`, `.slugignore`, `bin/pre_compile`, `.profile.d/`, `Dockerfile*`, `package.json`, lockfiles, `.npmrc`, `.yarnrc.yml`, `.yarn/`, `tsconfig.json`, `next.config.*`, `vite.config.*`, `app.json`, `fly.toml` and the like. The full list is `DEPLOY_MANIFESTS` in the script.
- That list can't be complete. The owner lists anything else that deploys (a deploy workflow, a config folder) in `paths`.

**A malformed `release`** that could mean deploy-on-merge (`"on": "merge"` with a bad `paths`, say) fails `validate` and makes `merge` fail closed. Any other malformed shape is a warning and is read as not deploying on merge.

A repo link inherits `release` or sets its own.

## 6. Documents

Every document the kit asks for is markdown: designs, `architecture.md`, specs, plans, contracts, verification, retros, review records.

### A TL;DR first

A plan (`project/tickets/<id>/plan.md`) and a design (`project/designs/*.md`) open with `## TL;DR` right under the title: at most seven bullets that say the approach in plain words.

The bullets cover:

- what changes and where
- in what order
- how it is tested
- what could go wrong

Someone who reads only the TL;DR knows what will be built and can spot a wrong approach. It never depends on a diagram or a later section.

The plan and design reviewers check that the TL;DR matches the document. A TL;DR that says something the plan doesn't do is an Important finding. **So the author writes it last,** from the finished document, and reads it again against the document after every revision, review fixes included.

**Counting the bullets**

`tldrGap` in `scripts/devteam.mjs` counts every bullet (`-`, `*` or `+`) indented fewer than four spaces or tabs, up to the next `#` or `##` heading. So a nested bullet counts as one of the seven. Header fields such as `- Goal:` don't count.

| Check | A missing TL;DR, or more than seven bullets |
|---|---|
| `act --class approve-plan` | refuses the plan |
| `validate` | flags a design being planned |

**Citing tasks (plans)**

Each plan bullet ends with the task or tasks that do it (`(Task 3)`) or `(no task: <why>)`, and the reviewer checks the citations.

`act --class approve-plan` also waits for a passing `selfcheck plan` on the committed plan (`worker.md` §4). `selfcheck plan` fails:

- a top-level TL;DR bullet with no `(Task N…)` or `(no task: …)` citation, so `(T3)` fails it (top-level means at most one space before its marker; two spaces or a tab nest it)
- a citation of a task the plan doesn't have
- a task with no `Files:` or `Model:` line

In the review, citation problems are rated like this. Only the first row blocks:

| Problem | Rating |
|---|---|
| a citation naming a task that doesn't do what the bullet says, or a claimed step no task does | the §6 finding, and blocks |
| a missing citation, or one in another form (`(T3)`, several tasks, a citation on a nested bullet) | Minor |

**Plans drafted before these rules**

- **In the review,** a plan drafted before the citation rule isn't marked down for lacking citations.
- **At the approval,** a plan drafted before the self-check is reshaped until `selfcheck plan` passes, or approved with `act … --no-selfcheck "<why>"`, which the act logs and `metrics` counts.
- **After a rebase or squash,** the rewritten history can date such a plan's review after the release, so `metrics` raises `approval-unchecked` on it falsely. The supervisor sets that one aside by the ack path (`supervisor.md` step 8).

**Changes after approval**

Rulings added under the approved plan's `## Rulings` section (or a new one at its end) are no change to it. Any other edit, a ruling placed elsewhere included, reads as a change. For `approval-unchecked`, `metrics` skips a ticket whose records are in a repo this machine can't read (`link-unreachable` says why).

### Diagrams as Mermaid

Any of these documents may draw with a fenced `` ```mermaid `` block: a component boundary, a sequence across a contract, a state machine, the order tickets land in. The dashboard's side panel renders them (with a Raw toggle back to the source), and so does GitHub.

Use one where a picture is clearer than a paragraph. Keep the prose true without it, since a diagram that fails to parse shows as its source.
