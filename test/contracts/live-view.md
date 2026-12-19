# Live views

Contract `live-view@1`: every view a dashboard or the hub serves about a project's log says which position of the log it reflects and how old it is, so a reader can tell a live number from an old one and two panels can show they agree. Provided by `devteam.mjs` (the dashboard server's `/api/inbox`, `/api/hello`, `/api/threads`, `/api/recent`, `/api/data` and `POST /api/live-sample`; the hub server's `instances.json` and `POST /live-sample`; the cache files of §12) and the gateway (`cloud/gateway.mjs`: it proxies the dashboard's routes and serves the hub's `POST /live-sample`). Used by `index.html` (the Inbox, its flash, the frame's `hub-counts` post), `hub.html` (the tabs and their counts), the hub server, the gateway's push (it reads hello's `inbox`) and `metrics`' live section. `test/live-view-contract.test.mjs` holds this document, its fixtures (`test/fixtures/live-view/`) and its fake (`test/lib/live-view-fake.mjs`, §13) to one another.

Sizes are bytes of UTF-8; a KB is 1024 bytes. A time is ISO 8601 in UTC to the millisecond (`2026-12-17T14:32:05.120Z`). A sha is 40 lowercase hex characters.

## 1. Providers, consumers and versioning

Version 1: `v: 1` in `/api/inbox`'s answer and in every cache line (§12). Additive changes keep it: a new field in an answer, a sample or a cache line, a new fixture, a new route that carries the position. A reader ignores keys it doesn't know, and treats an answer that breaks its shape as a failed read: it keeps its last good answer, aged by that answer's own `as_of` (§9 says what the hub does instead). Anything else bumps it to `live-view@2`: a field removed or given another meaning, the position counted another way, a changed limit (the 15 s, the 90 s, the 2 KB, the 8 waits), a changed header form.

The existing fields of `/api/hello`, `/api/threads`, `/api/recent` and `/api/data` keep their shapes and meanings; this contract adds beside them, at the top level.

## 2. The position

A view's **position** is two fields:

- `pos` (a whole number, 0 or more): the byte total of the live log's top-level files, `run/log/*.jsonl` (the files the fold reads live), **the plan logs (`plan-*-YYYY-MM.jsonl`) included**, since views read them (a planner's questions), when the producer read them. Only the top level: `run/log/outside/` and any other folder under `run/log/` are excluded, and so is every file not ending `.jsonl`.
- `main` (a sha, or null when the project has no main branch): main's head as the producer read it through git.

Positions are compared for **equality only**: "is this view at the log's position now?" Two positions are never ordered, and `pos` is never subtracted from another `pos`. A log file can shrink (`appendLog` cutting a half-written last line, `fleet unpark` rebuilding `run/log` from main), so a reader that tails a file by offset reads that file **again from the start** when its size falls below the reader's offset or its inode changed; a reader seeing the total fall treats it as a new position. Which of two answers is newer is decided by `as_of` (§3), never by `pos`.

## 3. Age and staleness

- `as_of` (a time): the latest moment the producer knew the view reflected the log at its position and the log was still there. It covers **log-derived fields only**: a field from elsewhere carries its own time (hello's `child_as_of`, §6). A kept answer is **re-stamped** (its `as_of` set to now, nothing else changed) when a check (a `stat` of each top-level file and a read of the main ref) finds the position unchanged **and** no time-dependent item in it has changed state. Time-dependent items (an item with a time in it: a default falling due, a detail closing) are recomputed at least once a minute, and the re-stamp happens **after** that recomputation, never before it, so a re-stamped view never shows an item whose time has passed.
- `stale` (boolean): true when the producer knows it is behind (its position is not the log's **and** `as_of` is more than 15 s old), or its last refresh failed. A view at the log's position is never stale for age alone. The `as_of` this reads is **the one the view serves**: hello's is the oldest of its counts' ages (§6), so a count that has not been re-stamped makes hello stale once it is behind; with a null `as_of`, hello is stale only when its refresh failed.
- `newest_at` (a time, or null when the view includes no line): the `at` of the newest log line the view includes. The freshness measure reads it (§11).

## 4. Headers and 304

Every answer on the five routes of §5 to §7 (`/api/inbox`, `/api/hello`, `/api/threads`, `/api/recent`, `/api/data`) carries:

- `x-devteam-pos`: `pos`, in decimal;
- `x-devteam-main`: `main`; absent when `main` is null;
- `x-devteam-as-of`: `as_of`; **absent when `as_of` is null** (a hello before its counts' sources answer, §6).

They are sent on a **304 too**, so a reader takes the re-stamped `as_of` from a 304 and does not flash a view the server just confirmed as behind. The header values equal the JSON fields of the same answer. **An error answer carries none of them**: it states no position.

`x-devteam-stale` **keeps today's meaning**: a failed or late build of `/api/data` (the Changelog's "Running late" label reads it). It is not the JSON `stale`: lateness by age is the JSON `stale` and `x-devteam-as-of`.

**ETags.** `/api/inbox`, `/api/hello` and `/api/data` gain an `etag` and answer a matching `If-None-Match` with 304, as `/api/threads` and `/api/recent` do today. On all five routes an ETag includes the position and the minute of any time-dependent item, **changes when `stale` does** (a 304 carries no `stale`, and a reader can't tell from the headers alone that the log moved on), and does **not** include `as_of` or hello's `questions_as_of`, `prompts_as_of` and `threads_as_of`: a re-stamp alone keeps the ETag, so the reader gets a 304 with the new `x-devteam-as-of`.

## 5. /api/inbox

`GET /api/inbox` on a dashboard (new). Same-origin reads only, as `/api/threads` (a `sec-fetch-site` other than `same-origin`: 403). The answer:

```
{ "v": 1, "pos", "main", "as_of", "stale", "newest_at",
  "build": { "pos", "main", "as_of" },
  "questions": [ … ], "lessons": [ … ], "count" }
```

- `build`: the position of the last full build the answer starts from, and when that build read the log.
- `questions`: the build's Inbox questions (the objects `/api/data` carries, each with its `id`) with the overlay of the lines written since applied. A question the overlay added has the fields its own line gives and **`placed: false`** until a build lists it; a question from the build has `placed: true`.
- `lessons`: the owner lessons (`ooda.knowledge` that the page's `ownerLesson` keeps, the same rule moved server-side), each with its `id`, with the overlay applied the same way.
- `count`: `questions.length + lessons.length`. Prompts are **not** in it.

## 6. /api/hello

`/api/hello` keeps **`inbox` exactly as today**: questions, lessons and prompts, because the gateway's push and older hubs read it. Beside it:

- `questions` (a whole number): questions and lessons only, from the same read as `/api/inbox`'s `count`;
- `prompts` (a whole number): sessions stopped at a prompt, from the prompt sampler (§8);
- so `inbox` is always `questions + prompts`;
- **before a count's source has answered once** (a dashboard just started: no Inbox read, no sampler pass yet), that count and its age are null, and so is `inbox` (null as today, `devteam.mjs` `hello?.inbox ?? null`); `child_as_of` is null until the first child run; `as_of` is the oldest of the counts' ages that are set, or null when none is. A hub reads a hello with a null `questions` or `prompts` as an old peer's (§9);
- `pos`, `main`, `stale`, `newest_at` (§2, §3);
- each count's own age: `questions_as_of`, `prompts_as_of`, `threads_as_of` (the thread counts), and `child_as_of` for everything from the 30 s hello child (sessions, `fleet`, `pulse`, git facts, kit state), never re-stamped;
- `as_of`: **the oldest of the three counts' ages** (`questions_as_of`, `prompts_as_of`, `threads_as_of`); `child_as_of` stands apart and never makes `as_of` older. With a null age, see the line above.

**Waiting.** `GET /api/hello?wait=<etag>` answers at once when the current ETag differs from `<etag>`; otherwise it is held until **a change of the counts** (`questions`, `inbox` or `prompts`; not every log line), answered then with the new hello, or after **25 s** with a 304. At most **8** waiting requests are held on a dashboard; **a ninth** is answered at once with status 429, `retry-after: 3` and the JSON `{ "retry": 3 }`, and its sender falls back to polling every 3 s until a later wait is held. A held request whose socket closes is dropped from the 8.

## 7. /api/threads, /api/recent and /api/data

Each answer gains `pos`, `main`, `as_of`, `stale` and `newest_at` at its top level, beside its existing fields, which keep their shapes (`/api/threads`' `supervisor`, `working`, `sessions`, `threads`, with **`supervisor.prompts` present only when a prompt is up**, as today, never an empty list; `/api/recent`'s `recent`, `events`; `/api/data`'s whole build). `/api/data` stays the slow view for what `/api/inbox` does not hold, now saying its age; `x-devteam-stale` on it keeps today's meaning (§4).

## 8. Prompts

A prompt is shown only after two looks agree; its record says so in four fields wherever it is served (`/api/threads`' `supervisor.prompts` and `supervisor.question`, `/api/hello`'s `prompt_sessions` and `supervisor_question`):

- `digest`: 1 to 64 characters of `0-9 a-f`, the prompt's digest as today (`paneAskingIn`'s, which an answer from the card must match); the two looks compare a hash of their own, which is not served;
- `first_seen`: the time of the first capture that found it;
- `shown_at`: the time of the second look that confirmed it (at least 2 s after `first_seen`);
- `cleared_at`: null while it is up; the time of the first capture without it, once gone. A cleared prompt is served at most until the next pass.

No pane text is written anywhere by this contract: the records and caches hold digests and times only.

## 9. Hub counts

**The frame's post.** A project's page in a hub frame posts to the hub `{ "devteam": "hub-counts", "inbox", "threads", "questions", "prompts", "pos", "main", "as_of", "held" }`: `inbox` and `threads` as today; `questions` and the position from the **newest answer the page has** of `/api/inbox` (not the held list's), `prompts` from its newest `/api/threads` answer (the sampler's), and `as_of` **the older of those two answers' `as_of`**, so a post never claims to be newer than either count in it; `held: true` while the Inbox redraw is held (typing, a select open), so the tab moves while the list waits. `inbox` is `questions + prompts` here too.

**Which counts a tab shows.** The hub has two answers for a project: the frame's post and hello's (through `instances.json`). It shows **whichever has the later `as_of`**; equal times take hello's. Red is `questions`, amber `prompts`.

**An old peer's fallback.** A post or a hello without these fields (a kit before this contract) is handled as today: `inbox` drawn red, no amber number, and a frame's post held 30 s from its arrival (`FRAME_HOLD_MS`) and then the list's. An answer with the fields is never mixed with one without them: a new answer beats an old peer's by having an `as_of`. A post or a hello whose fields break §9's or §6's shape (`inbox` not `questions + prompts`, a count that is no whole number, `as_of` not a time) is **taken as an old peer's**: its `as_of` is never used.

## 10. Age on screen

- **The page.** Whenever a view it draws is `stale`, the existing warning flash (`data-stale`, flash-messages) shows **"Showing data from 14:32. Catching up…"** (the view's `as_of` as the reader's local time). It goes when the views it draws are no longer stale.
- **The hub.** A tab whose counts' `as_of` is **over 15 s** old shows its age beside the counts (`"20 s"` under a minute, `"1 min"`, `"2 min"` … in whole minutes rounded down), and is **greyed past 90 s**. It is the tab's own state, not a message. A project card's fleet and pulse lines are aged by `child_as_of` the same way, as "as of 14:31".

## 11. Samples

The page and the hub post what they drew, for the measures. A **batch** is the body of one POST:

```
{ "v": 1, "samples": [ { "at", "surface", "lag_ms", "agree", "marked", "prompt" } … ] }
```

- `at`: when it was drawn. `surface`: one of `inbox-list`, `inbox-count`, `thread-card`, `hub-tab`.
- `lag_ms`: a whole number, now minus the drawn view's `newest_at` when the view's position was new; else null.
- `agree`: whether the header, the list and the hub's count came from one answer, or the updating state was shown; null where it doesn't apply.
- `marked`: for a view more than 15 s old and behind, whether it showed the flash or the tab age; else null.
- `prompt`: null, or `{ "digest", "event", "at" }` with `event` `drawn` or `gone`: when a prompt alert was drawn or taken away.
- 1 to 50 samples in a batch, and nothing but numbers, booleans, the words above and digests.

**Limits.** A sender posts **at most one batch per 30 s**, and a batch is **at most 2 KB** (2048 bytes, the body as sent). The page posts to `POST /api/live-sample` on its dashboard; the hub to `POST /live-sample` on the hub, which forwards it to the project's dashboard on loopback with no `Origin` header; the gateway serves `POST /live-sample` on the hub's host for full-level people only.

**The dashboard's route**, its guards in this order (the first that applies answers):

1. not `POST`: 405;
2. an `Origin` that is not the dashboard's own, or no `Origin` from anything but loopback: 403;
3. a `content-type` other than `application/json`: 415;
4. a body over 2048 bytes (by `content-length`, or by counting as it is read; reading stops at the 2049th byte): 413;
5. not JSON, or not a batch by §11's shape: 400;
6. more than 120 batches in a minute on that dashboard: 429. Every sender to a dashboard shares it (each page tab, and each hub page through its hub): 120 is 60 senders at one batch per 30 s, far past the tabs one owner keeps open.

An accepted batch is appended to `live-samples.jsonl` (§12) and answered 204. The route never moves `dataEpoch`, so a sample never marks `/api/data` behind.

## 12. The cache files

Five files in `run/cache`, one JSON object per line, each line at most 2 KB, each with `v: 1`. They are caches, not records: rebuilt by use, trimmed to 8 days, safe to delete; a reader skips a line it cannot read.

- **`live-prompts.jsonl`** (the sampler, kit-1548): `{ v, at, event: "shown", digest, first_seen, shown_at }`; `{ v, at, event: "cleared", digest, first_seen, shown_at, cleared_at, stayed }`, `stayed` false when it cleared within one sample (2 s) of showing; `{ v, at, event: "backoff", pass_ms, panes, every_ms }` when a pass took over 1 s or watched over 30 panes.
- **`live-samples.jsonl`** (the sample routes, kit-1552): one line per sample, `{ v, at, from, drawn_at, surface, lag_ms, agree, marked, prompt }`: `at` when the dashboard took it, `from` `page` or `hub`, `drawn_at` the sample's own `at`, the rest the sample's fields.
- **`live-refresh.jsonl`** (hello and the data builds, kit-1546, kit-1547): `{ v, what, start, end, outcome, ms }`, `what` `hello` or `data`, `outcome` `ok`, `failed` or `killed`.
- **`live-agree.jsonl`** (the per-build agreement check, kit-1549): `{ v, at, build: { pos, main }, compared, mismatch, unseen }`, `compared` the ids compared, `mismatch` and `unseen` the ids that differed (at most 50 each, then `more: true`).
- **`live-memory.jsonl`** (the memory measure, kit-1552): `{ v, at, heap, rss, overlay_bytes, sampler_bytes }` each minute, in bytes.

## 13. The fake and the fixtures

`test/lib/live-view-fake.mjs` is a dashboard that follows this contract, for tests of the page, the hub and the measures: `startLiveViewFake({ fixture })` serves `/api/inbox`, `/api/hello`, `/api/threads`, `/api/recent`, `/api/data` and `POST /api/live-sample` on an OS-chosen loopback port, from a fixture, with the position, `as_of`, the fake log's own position, `stale`, a failing route and the prompts settable (`set`). It answers `If-None-Match` and `?wait=` as §4 and §6 say, computes `stale` as §3 says, and keeps `inbox` equal to `questions + prompts`. It also exports the contract's rules as functions: `shapeErrors(kind, value)` (every shape here), `isStale`, `hubCounts` (§9), `tabAge` (§10) and `batchBytes` (§11).

The fixtures (`test/fixtures/live-view/`) are one answer, post, batch or prompt per `.json` file, its kind the start of its file's name (`hello-stale.json` is a `hello`, `hub-counts-held.json` a `hub-counts`), and one example line per event of each cache file in `<name>.jsonl`. Every fixture passes `shapeErrors`; the contract test breaks a copy of each and sees it refused.
