# claims@1 and stack@1

The log lines that say who holds a ticket's parts while it is built, and which ticket builds on another's unmerged work (design "No ticket waits on something that isn't real", §3 and §7). The schema (`docs/devteam/schema/log.schema.json`) lands in kit-1684; the code that writes and reads them lands in kit-1686 to kit-1688 (claims) and kit-1695 to kit-1697 (stacks).

## Every line is its own record

A claim or stack line is never changed later. Each is a new record: envelope `op: "new"`, its own id (`c-<yyyymmdd>-<hhmmssmmm>-<writer>` for a claim, `b-…` for a stack), and a body field `event`, `new` or `end`, that says whether it starts or ends one (the supervisor's ruling d-20261213-192151026: the envelope's `op` stays `new` or `set`, so an older kit sets the unknown type aside instead of failing the line). Neither type has a set table: a `set` on one is refused.

## claims@1

**The claim line.** `{ type: "claim", op: "new", event: "new", ticket, parts, marker? }`

- `ticket`: the ticket that holds the parts.
- `parts`: the touches it held when it took them (a non-empty list). The claim covers the ticket's current touches whenever it is read, so a widened footprint is claimed at once.
- `marker`: the launch's start marker (`run/starting/<name>.<pid>`) when `worker <id>` takes it; absent when `phase build` takes it.

Written by the supervisor (`worker <id>`, the kit's auto-start) or the ticket's own writer (`phase build`, `phase contract`).

**The end line.** `{ type: "claim", op: "new", event: "end", ticket, of, cause }`

- `of`: the id of the claim line it ends. An end ends only the claim it names. It is absent only on the end of an implicit claim (below), which has no line to name; an end with no `of` never ends a claim that has one.
- `cause`, one of:

| cause | written by |
|---|---|
| `merged` | `merge` |
| `done-elsewhere` | `ticket done-elsewhere` |
| `superseded` | `ticket set … superseded_by`, once the superseded ticket's worker has ended or parked (at once when it never ran) |
| `parked` | `phase parked` |
| `ended` | `worker <id> --end`, the tick's tidy |
| `removed` | `worker <id> --remove` |
| `launch-failed` | a launch that took a claim and failed after it (in a `finally`), only for the claim line that launch wrote and only while no launch act names it in `refs` |
| `lost-race` | `takeClaim`, when after writing it sees an earlier overlapping claim |
| `phase-refused` | reserved: a refused `phase build` takes nothing, so nothing is ended |

Which fields go with which `event` (a new claim: `parts`, `marker`; an end: `of`, `cause`) is the writers' rule: the schema's walker can't state it.

**Taking one.** `takeClaim(id)` is the only writer of a new claim: under the lock `run/claims` (`staleMs` 120 s, `waitMs` 150 s), it reads the claim lines fresh; a ticket that already holds a live claim gets it back and nothing is written; a live claim in the same repo that overlaps refuses it (`{holder, parts}`); otherwise it writes its line, reads again, and ends its own with `lost-race` if an earlier overlapping claim (by `at`, then id) is now visible. A live implicit claim of the ticket's own is given back the same way, still with no line. `takeClaim(id, { marker, over: true })`, for `worker <id> --over-claim`, takes parts another claim holds: it is never refused for them nor ended as `lost-race`, and gives back what it went over for the launch act to record.

**Release events and backstops.** A claim ends at its end line. When there is none:

- a ticket that has landed, or is superseded with no live worker, holds nothing;
- a claim with a `marker` that no launch act names, whose marker file is gone (its pid not alive), is a launch killed mid-way and reads ended; a claim with no `marker` is never ended this way;
- a ticket reopened after an end stays ended until it claims again.

**Implicit claims.** A ticket with no claim line holds its current touches while its worker is live by phase lines, every dependency has landed, and its last phase is `contract`, `build`, `verify`, `final-review` or `merging`, or `awaiting-word`, `blocked` or `starting` reached after one of those, since the worker's last `parked` or `done` phase: a relaunch or a resume logs `starting` and gives nothing back. An end line with no `of` ends it, and any claim line at all, that end included, means the ticket has no implicit claim from then on; the backstops are the same.

**Overlap left by a broken lock.** `claimsNow()` keeps the earliest of two overlapping claims, and never drops one an act names in its `refs` (an `--over-claim` launch that went on): both then hold, and `validate` and `metrics` name the pair. A later claim no act names yet is no holder, but `takeClaim` refuses its parts to others while the process its `marker` names is alive. An implicit claim is neither dropped nor drops another: its worker is building. A widening of a ticket's touches into another live claim's parts is refused before it is written (kit-1687's widening refusal), since earliest-wins would otherwise drop the later of the two.

## stack@1 {#stack}

**The stack line.** `{ type: "stack", op: "new", event: "new", ticket, base, sha }`: `ticket` builds on `base`, its one unmerged dependency, from `base`'s head `sha` (40 hex). Written by the supervisor's `worker <id>` for a **stacked** row, before tmux; the ticket then claims all its touches, and `base`'s claim is no conflict.

**The stacked row.** `ready` gives a ticket one `stacked` row when its one unmerged dependency `base` is in the same repo, `base`'s own dependencies have landed, `base`'s worker is at `awaiting-word` or `merging` with `check-ticket` passing at its head, and every open question bound to `base` has a defined owner pick, is unanswered and was asked at that head. Auto-start never starts one.

**The gate by stack line.** `merge` and `check-pr` refuse a ticket while a stack line for it has no end and its head does not contain `base`'s merge commit, whatever `depends_on` says.

**The end line.** `{ type: "stack", op: "new", event: "end", ticket, base, cause }`, written by the supervisor's `unstack <id>`, which also drops `base` from `depends_on`. `cause` is one of:

| cause | when |
|---|---|
| `declined` | the owner's pick for `base` is no, since the stack began |
| `superseded` | `base` is superseded |
| `let-go` | `base`'s goal was let go: it will never land |
| `merged` | `base` merged (the stack needs no end for that; the line records it when written) |

**The Stack check.** A stack that ends without `base`'s merge (by `unstack`, or a hand `ticket set` that dropped `base`: an open stack whose base left `depends_on` reads as ended without merge) owes a fresh approving final review at the head carrying `- Stack check: <base>` before `merge` (quality.md, kit-1697).

## A fake for consumers

A claim taken by `worker <id>`, ended by its ticket's merge, and a stack begun and ended, as the log holds them (the kit adds `v`, `at` and `by`):

```jsonl
{"type":"claim","op":"new","id":"c-20261213-120000001-supervisor","event":"new","ticket":"web-01-dep","parts":["src/web-01-dep.js"],"marker":"run/starting/web-01-dep.123"}
{"type":"claim","op":"new","id":"c-20261213-120000002-supervisor","event":"end","ticket":"web-01-dep","of":"c-20261213-120000001-supervisor","cause":"merged"}
{"type":"stack","op":"new","id":"b-20261213-120000003-supervisor","event":"new","ticket":"web-04-ready","base":"web-01-dep","sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}
{"type":"stack","op":"new","id":"b-20261213-120000004-supervisor","event":"end","ticket":"web-04-ready","base":"web-01-dep","cause":"declined"}
```

## Older kits

A kit without these types sets each line aside as a newer kit's (log-check names it and exits 0), and its readers fall back to stored edges and `overlapsActive`. `depends_why` (ticket field, dependency id to text, 1 to 300 characters) is refused by an older kit's `ticket set`, and a line already holding it folds with the field set aside.
