# Session jobs

Contract `session-jobs@1`: which processes of a session are a job, and so may be stopped. Whose a process is, what a session may use and when it is held is `session-bounds@1`; this builds on it.

Provided by `sessionJobs` in `docs/devteam/scripts/lib/hub/memory.mjs`. Used by whatever stops a job. It is pure: every reading goes in as an argument, and it reads, writes and signals nothing. `test/session-jobs.contract.test.mjs` holds this document and the code to one another.

It lists only what is proven to be a job. All else is counted, and left alone. So where it can't tell, a runaway goes on; the few ways in which it is the other way round are all in §5.

## 1. Versioning

`v: 1`, and this document is its version 1.1: since then §4 asks a stopper for `/proc/<pid>/stat` again where it asked for the command line, and W7 says what that misses. What `list` gives is as it was, and a stopper that does as 1.0 said still does enough. A new field keeps `v`. Another meaning of one that is here, or a new way for §5, is `session-jobs@2`. It takes `from`, `led`, `run` and `own` of an entry of `session-bounds@1`, which keeps those for its own next look: who changes them there checks this too.

## 2. `list`

`list(procs, owners, { before, by })` → `{ sessions, parts }`.

- `procs`: the table that `sessionBounds.owner` was given, each process with one field more: `sid`, the kernel's session id, field 6 of `/proc/<pid>/stat`. It has nothing to do with the sessions of `session-bounds@1`. With no `sid`, a process is never found to be a job. **Read every process's `stat` first, and only then the command lines and environments:** what is in the table was then there before its parent's command line was read, so a tmux, a database or a server that has started something is known for one. **Each process id is there once, as a number.** One reading of `/proc` gives it once; two that were put together may not. With an id there twice nobody can tell which row is the live process, or the agent, so `list` throws, in whatever order the rows are, and nothing comes of that look: leave its `owners` too, read the table again, and give both functions the `before` of the last look that came to an end. **Gather the agents after that; if one that is running isn't in the table, read the table once more:** a list of agents that leaves out those the table hasn't, as `agentRecord.live` does, can't show it; what started it would else be a job (W8).
- `owners`: what `owner` returned for that table. The agents are those given to it; nothing here works out which process is one.
- `before`: the `parts` of the last look. None at the first. Hand over the whole map as it is, and keep it as long as `owner`'s: both or neither.
- `by`: `memory` (the default) or `processes`: what the jobs are sorted by.

`sessions` is `Map(id → session)`: what `sessionBounds.sessions` gives, `{ id, kind, project, name, processes, memory, agents }`, and two more:

- `unproven`, `{ processes, memory }`: all of the session that is neither an agent nor in a job;
- `jobs`, the largest first: `[{ pid, processes, memory, pids }]`. `pids` is what may be signalled, `[{ pid, start }]`, a parent always before its children. No process is in two.

What is in no session, a process known only by its folder among it, is in none of them. A session of kind `owner` or `service` has no jobs.

## 3. What is a job

An entry of `parts` is `{ pid, start, id, part, agent, apart, up }`, with `missed: true` for one that this look doesn't have; it is forgotten when two looks in a row don't, unless one below it is still there. `part` is the first of these that fits, null for what is in no session:

1. `agent`: one that was given. It is never a job, whatever it stands under.
2. `spared`: a tmux, a database or a devteam server (`apart` in `session-bounds@1`, §4), and all of the session that stands under one or was seen to, also when that has ended or runs something else by now; but not what a given agent there starts. Its parents are not spared.
3. `job`: seen, at this look or an earlier one, where nothing but a job can be. That is so when all of this is:
   - it stands straight under its session's agent (a kind whose job is `child`), or under a job (which is then one of its session), or, for a check, straight under the check's runner;
   - it was first seen there, and has its session from there (§2.2 of `session-bounds@1`), for which its command line and its parent's had to be read;
   - it has its parent's `sid`, or it leads a kernel session of its own (`sid` is its `pid`) and its parent is the agent or runs one of the programs that take no orphans over: `node`, `bash`, `sh`, `dash`.

   It stays one for as long as it lives, wherever it is moved to, unless it is one of the two above by now, or in another session.
4. `unproven`: all the rest. It is judged again at each look.

The last condition is there since a job can ask the kernel for the orphans under it, as `tini -s` does, or be process 1 of a process id namespace, as under `unshare -pf`, and gets what a tmux or a database in it leaves behind: other sessions' work. What a process starts itself has its kernel session or leads one; an orphan keeps the one it had. A tmux leads one, but for one started with `-D`, and so does each of its panes. So what shares its parent's was started in the job, and what leads its own is the parent's only if that takes no orphans over. A test runner that starts each file detached is node, so its files are jobs.

A job's `pids` are a process with part `job` whose parent isn't in a job of that session, and all under it that are. Two kinds are left out of every one, whatever their part:

- **a given agent and every process that it stands under.** While a process between them is missing, or a row names a younger process as its parent, what earlier looks had above that one stays so, but where W8 says that it doesn't, and a job there is left out, also those from before the agent was given; and when the agent itself is missing, for one look, or for as long as something under it is there, if each process between the two was in a look;
- one whose command line can't be read in this look: it may have become a tmux or a database.

## 4. For whoever stops one

- Right before the first signal, read each process's `/proc/<pid>/stat` again, and hold its start time and its name against those that its command line was read under; where the kernel says that its stack, arguments and environment begin is there too, and changes with every exec. Leave out one whose start time is another. Where anything else of these is, it may be a tmux, a database or a devteam server by now: leave it out with all that is under it, until a look has read its command line. The command line itself isn't read again: that read can hang. A process that only writes over its own arguments, with no exec and no other name, isn't seen by this (W7).
- **Then, also right before the first signal, read the way up from each given agent again, parent by parent, and leave out every process that a given agent stands under.** A look can have missed that (W8).
- **What is unproven never gets a job stopped.** Take it off the session's total before holding that against a bound: it may be another session's, and stopping the job wouldn't end it.
- Give all the agents at every look, also those of other sessions.
- What a job starts after the look isn't in `pids`: look again.

## 5. How a process that is no job could be stopped

Each needs all of its conditions. None of them reaches a given agent.

Where a process is wrongly taken for a job, all that stands under it is too, by the same rules as under a job, also when the first isn't listed itself because a given agent stands under it. That can stay listed for as long as it lives, also when the first has ended or is put right. It can end sooner, and does at a look in which one of these is so:

- it is a given agent itself, or read as a tmux, a database or a server;
- a tmux, a database or a server that it stands under is read as one, with every process between the two in the table, none of them a given agent, and all of them, the two as well, in one session (`id`);
- `session-bounds@1` gives it another session than the one it was listed in: it is no longer listed in that one, and in the new one only by the same rules. That is how what an agent had started is put right once the agent is given; what was moved in the meantime, or stands under a tmux there, may keep the session it had.

| | What could be stopped | When all of this is so |
|---|---|---|
| W1 | what another session's agent, a check, a tmux started with `-D`, a database or a server left behind | a job takes orphans over; it was left to that job; no look of this hub had it before that, or two in a row have missed it since; it has the job's own kernel session |
| W2 | the same, or a tmux's pane or what that left behind | a job takes orphans over though it is called `node`, `bash`, `sh` or `dash`; it was left to that job; no look of this hub had it before that, or two in a row have missed it since; it leads its own kernel session |
| W3 | the same, or a tmux's pane or what that left behind | the session's agent itself takes orphans over; it was left to the agent; no look of this hub had it before that, or two in a row have missed it since; it leads its own kernel session, or has the agent's |
| W4 | an agent, of this session or another, and so all its work | it isn't given; a given agent, a job or a check started it, with no tmux, database or server between. Given later, it is put right itself, and what it had started only as said above |
| W5 | the session's agent | it isn't given; a launcher that started it is given in its place |
| W6 | a program that serves other sessions, and what it starts | it isn't known as a tmux, a database or a devteam server by its name; an agent, a job or a check started it |
| W7 | a tmux, a database or a server | it became one after its command line was read in this look; the stopper doesn't ask for it again (§4), or it became one only by writing over its own arguments, with no exec and no other name. It is spared at the first look that has its command line anew, which for the second a look that keeps what it read may never have |
| W8 | what a given agent stands under | it is a job itself; the agent, or a process between it and the agent, is missing from this look; no look of this hub had the whole way up, or two in a row have since missed the agent and all under it that a look could link to it, or the id of the missing one, or of one that stood between, is another process's by now |
| W9 | any process | it has the process id of a job that has ended and the same start time, to a hundredth of a second |
| W10 | what a tmux, a database or a server just started, for as long as it lives | the table breaks the order of §2: the parent's command line was read before it became one, and the child's row after; no later look has both in one session (`id`), with the parent's command line read |
| W11 | the same as in W2 | a check's runner takes orphans over; it was left to the runner; no look of this hub had it before that, or two in a row have missed it since; it leads its own kernel session, or has the runner's; it has that check's marker, as from a tmux that the check started |
| W12 | a check's shell and what it runs, as a job of the session that started the check | it was seen between its fork and its exec, when it still had its runner's command line and environment; no later look had the runner with its command line read, and the shell with its environment read; such a look puts the shell right, not what it had started |

## 6. What isn't stopped

These are counted in `unproven`, and a runaway among them goes on:

- everything of a session whose agent isn't given, and an orphan that was never seen under its agent, with all that it starts: a script put in the background by a command that ended before the next look is one;
- what a program other than an agent, `node`, `bash`, `sh` or `dash` starts in a kernel session of its own, and all under that: python's `start_new_session`, or the commands that a `claude -p` runs;
- what is first seen after its parent ended, or was left to another before it was seen, and all that it starts;
- what is under a tmux, a database or a devteam server in a job, but for what a given agent there starts;
- a process whose command line can't be read, or that has ended and isn't waited for, and what is first seen under it: until it can be, or for good when its parent has ended by then;
- what a given agent stands under, for as long as that lives.
