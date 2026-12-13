# wait-class@1

What every wait of an open ticket is, and who clears it (design "No ticket waits on something that isn't real", §1; ticket kit-1684). `waitsOf(t, ctx)` in `docs/devteam/scripts/devteam.mjs` gives it, and `devteam.mjs waits [<id>] [--json]` prints it. Version 1.

## Which tickets

Every ticket that is active (not superseded), not landed (merged or done elsewhere), and not building. A ticket is **building** when its worker is live by its phase lines (`activeWorker`: a last phase other than `done` or `parked`) and either every dependency has landed or its phase lines since its last `starting` include `contract`, `build`, `verify`, `final-review` or `merging`. So a parked ticket is listed, and so is a plan-ahead ticket: a live worker, an unlanded dependency, never past plan.

## The record

One object per wait:

```
{ class, kind, ref, clear, since, words, inverted?, paused? }
```

| field | what |
|---|---|
| `class` | `real` or `artificial` |
| `kind` | one of the kinds below |
| `ref` | what it waits on: a ticket id, a question id, `goal:<g-id>`, `fleet`, or the ticket's own id for its own hold |
| `clear` | who clears an artificial wait: `kit` or `supervisor`; `null` on every real wait |
| `since` | an ISO time: when the wait became what it is, from structured times only; `null` when the log doesn't say |
| `words` | a plain sentence built from ids and kinds, never from a reason, a question or an act's text |
| `inverted` | on an `order-edge` only, `true` when the dependency's goal is 3 or more priority numbers worse than the ticket's |
| `paused` | on an `order-edge` only, `true` when the dependency's goal is not running |

One wait is one entry, whatever its flags.

## Kinds

| class | kind | when | ref | clear | since |
|---|---|---|---|---|---|
| real | `dependency` | an unlanded `depends_on` that is none of the artificial edges below: same feature, an edge the plan says uses the dependency's output (a contract ticket, a contract it consumes, an added part it names), an edge with no shared footprint, or one with a `depends_why` | the dependency | null | the later of the line that added the edge and the latest landing among the ticket's other dependencies |
| real | `claim` | before claims (kit-1688): every dependency has landed, and a building ticket (above) in the same repo has touches that overlap; one entry per holder | the holder | null | the latest of the holder's last `starting` line, the ticket's creation and its dependencies' landings |
| real | `owner` | an open question (not a detail) whose `ticket` or `blocks` names the ticket, or one of its real dependencies | the question | null | the question's `created_at` |
| real | `hold` | the ticket's goal is not running (parked, drained, let go), or the ticket's own hold is not a resolved-hold (below): an owner's or a planner's hold, a cause still open, a question cause, a failed cause, an `external:` or `chore:` cause, or no cause | `goal:<g-id>` (`fleet` for a ticket that follows the fleet), or the ticket's own id | null | the goal's last hold update (let go: its abandoned update; `fleet`: null), or the hold's line |
| real | `stack-base` | reserved for kit-1695 (stack@1): its one unmerged dependency waits only on the owner's check. Not written in wait-class@1's first release; a reader that meets a kind it doesn't know goes by its `class` | the base | null | |
| artificial | `order-edge` | an unlanded dependency in another feature whose touches overlap the ticket's (`edgeWhy`'s collision), that is no contract or added-part edge, and has no `depends_why` entry | the dependency | `supervisor` | as `dependency` |
| artificial | `superseded-edge` | a dependency that is superseded | the dependency | `supervisor` | the later of the edge's line and the `superseded_by` update |
| artificial | `missing-edge` | a dependency id not in the log | the id | `supervisor` | the line that added the edge |
| artificial | `footprint-guess` | before claims: every dependency has landed, and the touches overlap with a live worker that is not building (a plan-ahead worker in spec, plan, awaiting-word or blocked, never past plan), one entry per worker; a ticket can have a `claim` beside it | the worker's ticket | `kit` (gone with kit-1688) | as `claim` |
| artificial | `resolved-hold` | the ticket's hold line was written by the supervisor, names at least one cause, none of them `chore:`, and `holdEnd` reads it done: every cause resolved, none a question, none failed (an `external:` cause never resolves) | the ticket's own id | `kit` (kit-1691 releases it) | `holdEnd`'s since: when the last cause ended |

A hold's line is the last update that set `held` to text, or the ticket's new line when it was made held; a hold with neither reads `real hold`, since `null`.

## A ticket's count

A ticket **waits artificially** when it has at least one wait and every one is artificial. With any real wait it does not, but its artificial waits are still listed (and cleared by the kinds' clearers).

## What is read, and what never is

Read: `depends_on`, `depends_why`, `superseded_by`, `touches` and `feature`; landings (merge facts, done elsewhere); goal priority, mode and hold updates; `held`, `held_for`, `held_until` and the hold line's writer; `holdEnd`/`causeNow` (a `pr:` or `run:` cause from the forge cache the tick writes); the open questions' `ticket`, `blocks`, `detail` and status; phase lines.

Never read: a reason, a question's words, an act's or decision's text, a tmux pane or window. Liveness is the phase lines alone. A `chore:` cause, which `causeNow` ends by an act's text, never makes a hold resolved.

## Not in wait-class@1

The 6 h grace before an artificial wait counts (`ARTIFICIAL_GRACE_HOURS`), the `artificial-wait` and `artificial-waits` findings and `waits --artificial --count [--box]` are kit-1685's.

## A fake for consumers

```json
{ "tickets": [
  { "id": "web-11-order", "artificial": true, "waits": [
    { "class": "artificial", "kind": "order-edge", "ref": "web-10-lodep", "clear": "supervisor", "since": "2026-12-13T10:00:00.000Z", "words": "waits on web-10-lodep only to keep their files apart (src/o.js): the supervisor rules on it", "inverted": true } ] },
  { "id": "web-02-dep", "artificial": false, "waits": [
    { "class": "real", "kind": "dependency", "ref": "web-03-open", "clear": null, "since": "2026-12-13T09:00:00.000Z", "words": "waits for web-03-open to merge" } ] }
] }
```
