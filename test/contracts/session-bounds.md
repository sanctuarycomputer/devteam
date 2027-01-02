# Session bounds

Contract `session-bounds@1`: whose process this is, what a session may use, and when it is held. Which of a session's processes may be stopped isn't here: `session-jobs@1` says that.

Provided by `sessionBounds` in `docs/devteam/scripts/lib/hub/bounds.mjs`. Used by the hub's watch, `machine memory --bounds`, the start gate, the temp folders and what tidies them. Its functions are pure: every reading goes in as an argument, and it reads, writes and signals nothing. `test/session-bounds.contract.test.mjs` holds this document and the code to one another.

## 1. Versioning

`v: 1`. A new kind, field, line type or bound keeps it. Another meaning of one that is here is `session-bounds@2`. A reader takes no notice of a key it doesn't know, leaves out a line type it doesn't know, and skips a line of another version. A kind it doesn't know is never held.

## 2. The kinds

A process belongs to at most one session, by the first of these that fits:

1. **A session's agent** (one of `agents`, §3) has the session that its own `DEVTEAM_ROLE` says: `session` is an `owner`, `responder` and `operator` a `service`, the rest the kind of that name. All of its environment counts, also what its tmux server has, but for an operator's home: it has no project. A supervisor's project is the one its folder is in, else the one it had as an agent at the last look. An agent whose environment, or for a supervisor its folder, was never read has no session yet. One with no role, or whose row's project isn't here, goes by its markers, as below.
2. **What an agent starts has the agent's session, whatever markers it sets,** down through all that they start, and keeps it when they end. Two things don't: another agent, with what that one starts, and a check straight under its runner. What a tmux, a database or a devteam server (§4) starts goes by its markers again, since other sessions can be in there. So does what is first seen while its parent is missing or can't be read. What had the agent's session keeps it when it gets another parent; what hadn't doesn't get it so.
3. **All the rest goes by its markers.** The first row of the table whose marker is its own wins: one in its environment, and not only there because the tmux server above it was started with it. A marker is known by its name and value: what was the server's at one look is its at the next while the value is the same, and another value is judged afresh, as is each when its `DEVTEAM_ROLE` has changed: it was seen before its exec. Where the server never could be asked (an orphan or a pane first seen after its parent ended, or with a parent that couldn't be read or is missing), these are taken for the server's:

- `DEVTEAM_THREAD` beside the role of a worker, planner or supervisor;
- `DEVTEAM_RECURRING` beside the role of a worker or planner, or when a tmux here has the same, or when the check's runner has gone;
- `DEVTEAM_HOME` beside the role of a supervisor, but not a check's own.

But what the kit's own program sets for a command that it starts is the command's own: a marker that such a parent, read and not process 1, doesn't have itself. So a goal's measure run as the supervisor, with a home, is that project's supervisor's.

`DEVTEAM_RECURRING` is `<pid>:<ISO time>:<name>`, so the check's name is what follows its last colon. **The runner** is the process with that id, only while it is node running the kit's program with `recurring` and no younger than the check: the id can be another's by now. What stands straight under its runner, or under what does with the same marker, has the marker as its own for as long as it lives; not a tmux, a database or a devteam server, nor what those start.

| Kind | Marker | Its project | A job is | Stopped past | Can be held |
|---|---|---|---|---|---|
| `check` | `DEVTEAM_RECURRING` | as below | `whole` | 1 | no |
| `owner` | `DEVTEAM_ROLE=session` or `DEVTEAM_THREAD` | as below | none | never | no |
| `service` | `DEVTEAM_ROLE` is `responder` or `operator` | as below; the operator has none | none | never | no |
| `worker` | `DEVTEAM_TICKET` | `DEVTEAM_HOME`, which must be a project on this machine | `child` | 1 | yes |
| `planner` | `DEVTEAM_FEATURE` | the same | `child` | 1 | yes |
| `supervisor` | `DEVTEAM_ROLE=supervisor` | as below, and there must be one | `child` | 2 | no |

"A job is" and "Stopped past" are for whoever may stop one, and nothing here reads the second. `whole`: all of the session is one job; `child`: jobs are what its agent starts; none: it has none. "Stopped past" is how many times its bound the session may use before that; `never` means it is only reported.

**The project** is the one `DEVTEAM_HOME` names. For a supervisor's agent it is as in 1 above. Without one of its own (a tmux server's doesn't count, but for a worker or planner), it is that of its parent when that is of the same kind; else the project the process had at the last look, if it was of that kind then or is a check; else, for a check, its parent's; else the one its folder is in.

One that goes by its markers, with none that fits, has, in this order:

1. the session it had at the last look, by process id and start time, so an orphan keeps its owner and a reused id doesn't;
2. its parent's session, or the one its parent had at the last look when the parent has just gone. A pane takes nothing from a tmux server that is a check's, a service's or the owner's;
3. kind `folder`, when its folder is in a project's `.worktrees/<name>`: reported with that name, and in no session. It may be the owner's own terminal;
4. kind `none`: in no session.

## 3. Whose process: `owner`

`owner(procs, { roots, before, agents })` → `Map(pid → entry)`, an entry for every process.

- `procs`: `[{ pid, ppid, start, words, env, cwd, memory }]`. `start` is the start time, field 22 of `/proc/<pid>/stat` (`ppid` is field 4), in hundredths of a second. `words` is the command line as `memoryWords` splits it, null when it can't be read. `env` is what `sessionBounds.env(text)` keeps of the environment's text: `RECURRING`, `ROLE`, `THREAD`, `TICKET`, `FEATURE`, `HOME`, and nothing else; null when it can't be read or is empty: then the process has no markers, and is judged by where it is. A process in the middle of its exec has an empty command line and environment for a moment: `[]` for `words`, and an empty `env` beside it, count as null. `memory` is private bytes, and only `sessions` reads it.
- `roots`: the machine's projects, `[{ root, name }]`.
- `before`: what `owner` returned at the last look.
- `agents`: the sessions' agents, `[{ pid, start }]`, none unless given. Nothing here works out which process is an agent. Whoever gives them keeps to this:
  - the agent's own process, not a launcher's that started it (§10), and only once it runs its own program. A child caught between its fork and its exec looks like its agent; given for such a look, it is no longer an agent once it runs something else;
  - a session's own agent, or an exact restart of it, also under itself: there can be several for one session;
  - never another agent that one of them or a job starts, such as `claude -p`: that is what a session runs, like any other program;
  - at every look. One that isn't given again stays an agent only while its command line is the same or can't be read;
  - old ones may stay in the list: an entry counts only when both match. A tmux, a database or a devteam server (§4) is never one.

A process's parent is the one `ppid` names, unless that is younger than the process: then the id is another's by now, and it counts as missing.

An entry is `{ pid, from, start, kind, id, root, project, name, by, agent, runs, led, run, own, shared }`. `agent` is true for a session's agent. `from`, where it was first seen, the last five, and `missed: true` on a process of `before` that this look doesn't have, are for the next look alone: hand it the whole map as it is, and keep it in memory only, as `own` and `shared` hold the markers' values. A process that two looks in a row don't have is forgotten. `id` is null for `folder` and `none`. `by` is `marker`, `before`, `parent`, `folder` or `none`.

**`id`** is 8 hex: `sessionBounds.id(kind, root, name)`, where `root` is the project's path as in `roots` with no slash at its end, and `name` is the ticket, the feature, the thread, the check, the role, or `supervisor`. So two projects' supervisors are two sessions.

## 4. The totals: `sessions`

`sessions(procs, owners)` → `Map(id → session)`. A session is `{ id, kind, project, name, processes, memory, agents }`: how many processes it has in this look, their private memory in bytes, and the process ids of its agents. One whose memory wasn't read adds nothing to it. What is in no session is not in here.

`apart(words)` → `tmux`, `database`, `server` or null: the programs that start processes for other sessions too.

- tmux: `tmux`, or a name that starts with `tmux.`;
- a database: `postgres`, `postmaster`, `mysqld`, `mariadbd`, `mongod`, `redis-server`, `valkey-server`, `memcached`, `clickhouse-server`;
- a devteam server: node whose script is the kit's own program with `hub` or `dashboard`, or its gateway (`/opt/devteam/gateway.mjs`, `cloud/gateway.mjs`). A script that only has one of these among its arguments isn't one. After an option of node's, the next word may be what it takes or the script, so both are looked at.

A process with a role, straight under a shell that has none, is taken for the agent of a pane whose tmux server has gone (§2). The programs known as a shell: `bash`, `zsh`, `sh`, `fish`, `dash`, `ksh`, `tcsh`, `csh`, `login`, `nu`, `xonsh`, `elvish`, `pwsh`.

## 5. The bounds: `bounds`

`~/.devteam/machine-<port>/bounds.json`, written by the operator's command alone:

`{ "v": 1, "off": true, "processes": 600, "memory": <bytes>, "temp": <bytes>, "tmp": <bytes>, "marks": { "tmp": <bytes>, "volume": <bytes>, "memory": <bytes> } }`

Every key but `v` may be left out. Each number is a whole number above 0.

`bounds(text, { memory, volume, tmpLimit })` → `{ off, processes, memory, temp, tmp, marks, set, problem }`. `text` is the file's, null when there is none. The second argument is the machine's: its memory limit, the size of the volume the temp folder is on, and the platform's limit on `/tmp`, each in bytes, null when unknown or none. `set` names what the file set; `problem` is null or a sentence.

| Bound | Default | 96 GB, 1 TB volume | 8 GB, 200 GB volume |
|---|---|---|---|
| `processes` | 800 | 800 | 800 |
| `memory` | a sixth of the limit, at least 4 GB; 4 GB when unknown | 16 GB | 4 GB |
| `temp` | 10 GB | 10 GB | 10 GB |
| `tmp` | 512 MB | 512 MB | 512 MB |
| `marks.tmp` | 1 GB where the platform sets a limit, else null | 1 GB | null |
| `marks.volume`, the least free space | 50 GB, or a tenth of the volume where that is less | 50 GB | 20 GB |
| `marks.memory` | 85% of the limit | 81.6 GB | 6.8 GB |

GB is 2^30 bytes. A null mark isn't watched.

A file that is empty, torn, not an object or of another version gives every default. A wrong value gives that one's default and leaves the rest, so `off` stays off. Either way `problem` says so.

## 6. The stops file: `line` and `read`

`bounds.jsonl` beside it, one JSON object a line, written by the hub alone. `line(o, { roots })` builds a line afresh from these fields, in this order, or returns null; nothing else given to it is kept.

| Field | On | Holds | Given anything else |
|---|---|---|---|
| `v` | both | 1 | 1 |
| `type` | both | `stop` or `peak` | no line |
| `at` | both | the time in UTC, as in `machine-memory@1` | no line |
| `session` | both | the session's `id` | no line |
| `kind` | both | a kind from §2 | no line |
| `project` | both | the project's name in `roots` | absent |
| `name` | both | the session's name | absent |
| `over` | stop | its own bound it was over: `processes`, `memory`, `temp` or `tmp` | absent |
| `mark` | stop | the machine's mark that was passed: `tmp`, `volume` or `memory` | absent |
| `used` | stop | what the session used of it, a count or bytes | absent |
| `bound` | stop | the bound or mark then | absent |
| `processes` | both | how many were stopped; on a peak, the highest count | absent |
| `bytes` | stop | what the job held | absent |
| `dry` | stop | `true`: it would have been stopped, and nothing was signalled | absent |
| `memory` | peak | the most memory, in bytes | absent |
| `temp` | peak | the most temp files on the volume, in bytes | absent |
| `tmp` | peak | the most in `/tmp`, in bytes | absent |

`project` is never taken from what was given: it comes from `roots`. `name` is kept only when it is lowercase words joined by dashes and, with one of `roots`, gives this very `session`; so nothing else can stand in its place. A stop with neither `over` nor `mark` is no line.

`read(text)` → `{ lines, skipped }`: the `stop` and `peak` lines as they stand, with any key that isn't in the table. A torn line, one of another version or with no `type`, and a `stop` or `peak` with no `session` or no valid time are skipped and counted in `skipped`; a line of another type is left out and not counted.

## 7. When it is held: `held`

`held({ id, kind }, { stops, clears, starts, boots, now, off })` → `{ held, why, count, of }`. Times in the lists are ISO strings; `now` is milliseconds. `off` is the bounds file's. A list that is null is an empty one, and an entry that isn't an object, or has no readable time, is left out.

- **A counted stop** is a `stop` line with `over` and without `dry`. One less than 10 minutes after a counted stop belongs to it, also when the session was cleared in between. From 10 minutes on it counts again.
- **`stops`:** three counted stops, the third at most 6 hours after the first.
- **`growing` and `suspect`:** what `deaths` below says, in a restart loop.
- **Once held, only a clear ends it.** `clears` is `[{ at, session }]`. A clear of a session that is held forgets every stop and death up to its own moment, and one counted stop within 6 hours after it holds the session again. A clear of one that isn't held changes nothing.
- `count` of `of` is where its stops stand at `now`, for "stop 2 of 3": those in the last 6 hours since the last clear, of 3, or of 1 after a clear.
- Only a kind that can be held is. With `off`, none is.

The hold is worked out from the lists each time, so whoever keeps them must keep a session's stops, clears, starts and boots for as long as it is held: a hold whose lines were dropped is gone.

`deaths({ starts, boots })` → a row for each boot in a restart loop, `{ at, loop, session, why }`: who brought the box down before it.

- `starts`: `[{ at, session }]`, workers and planners alone.
- `boots`: every boot, `[{ at, loop, died, last }]`. `loop` is a name for the restart loop it is in, the same for each of its boots, null outside one. `died` is the time of the last look before it, null when there was none. `last` is that look, `[{ session, share }]`; `share` is the most the session used of any one of its bounds, 1 being all of it.
- `growing`: of those started since the boot before, the one with the largest `share` above 0.5. It is held at once.
- `last`: when none was, the one started last, if at most 10 minutes before `died`. It is held as `suspect` when the same loop blames it so a second time.
- Otherwise `session` and `why` are null.

## 8. The temp folder: `tempFolder`

`tempFolder(temp, id)` → `<temp>/dt/<id>`, or null when that is over 60 bytes: the session then keeps the temp folder it has. A resumed session has the same id, and so the same folder.

## 9. The measure

`node test/bounds-measure.mjs` prints how many of four kinds of runaway are bounded or stopped. A case is `test/fixtures/session-bounds/case-<name>.mjs`, with the names `processes`, `memory`, `temp` and `failing`. It counts when it exits 0 and its last line is `bounded`, within 45 seconds. The four run at once, each with its own `HOME` and `TMPDIR` and no `DEVTEAM_` variable. One that is missing, fails, says nothing or is late counts 0. When a case ends, its process group is killed.

## 10. What it can't tell

Each of these makes a session's total too high or too low, or gives a process no session. None of them stops anything.

- **What the agent is, when it isn't given.** Then nothing is known to be started by it: everything goes by its own markers, or its parent's session. An agent that isn't given, and that another session or a check started, is part of that one. One given in another's place is taken for the agent.
- **What a job took over.** A job can ask the kernel for the orphans under it (`tini -s`). What it got so before any look saw it where it came from, such as the pane of another session's tmux, counts to the job's session. A given agent there, and what it starts, doesn't.
- A child given in the middle of its fork stays an agent while its command line can't be read.
- A process that was never seen under its agent is taken at its markers' word: an orphan that set another ticket, project or kind counts there.
- What runs between the pane's shell and the agent goes by its markers too: when the tmux server has the role of a supervisor, that is the session of the server.
- A supervisor's orphan that was never seen before is given the project its folder is in, and is `none` in no project's folder, or until its folder can be read, also when it had a home of its own.
- An orphan of the responder's or the operator's, or a pane of one with no agent given, that is first seen after the tmux server above it ended counts to the owner's thread whose `DEVTEAM_THREAD` that server had, or to the check whose marker it had while that check still runs. The second is so for one of an owner's thread too.
- Someone's own terminal, in a tmux server that a worker, planner or supervisor started, counts to that session; after the hub restarts only if the server has the session's markers, which the kit takes out of those it starts.
- A check's orphan that is first seen after both its parent and its runner ended counts to the session that started the check.
- When a supervisor's tmux server was started by a check that still runs, and is gone at the first look, these count to that check: the supervisor while its agent isn't given, the pane's shell and what runs between it and the agent, an orphan of the supervisor's that wasn't seen before, and what a database or a devteam server in it starts. What runs in a tmux that any of these starts later is `none`.
- When the tmux server has the marker of a check that has ended, and a later runner now has that check's runner's id, what that runner starts counts to the check that has ended, unless it has a marker of its own.
- A process with an empty environment, straight under a check's runner, is not in the check.
- A process that clears its environment, leaves its parent and isn't seen before it does is `none`.
- The environment of another user's process may not be read; it then has the session it is seen under, or none.
