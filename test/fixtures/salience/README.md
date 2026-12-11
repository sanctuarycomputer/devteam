# The salience fake (observation-signal@1)

A log for the tickets that read observation-signal@1 to start from. `test/salience-contract.test.mjs` (C4) checks that the kit's `log-check` accepts it as it is, sets nothing aside as a newer kit's, and holds each line below. Every id a line names is a line here.

All on 2026-12-01 (UTC), about one signal key, `checkout-errors`, and three sensors.

`log/owner-2026-12.jsonl`, the owner:

- `t-20261201-090000000-owner`: a thread, "Checkout errors".
- `u-20261201-090000000-owner`: the owner's turn in it, an ask.
- `o-20261201-090100000-owner`: an observation the owner wrote: kind `ask`, domain `business`, clarity 1, stake 3, urgency 2.
- `t-20261201-090500000-owner`: a second thread, "Setting · Salience (salience)", about the Settings row `salience` (subject `{kind: page, view: #settings?key=salience, quote: Salience}`), the shape the dashboard's shift-click on a Settings row makes today (`tSubjectAt`, `T_SETTING_VIEW`, kit-87). The `salience` row itself is a later salience ticket's, so this thread stands in for the one its shift-click will open.
- `u-20261201-090500000-owner`: the owner's tweak, the only turn in it: lower the act bar to 0.4.

`log/supervisor-2026-12.jsonl`, the supervisor and the kit's writers:

- `o-20261201-091000000-supervisor`: a `relayed-ask` (source `owner`), domain `users`.
- `o-20261201-091500000-supervisor`: a note with source `owner-thread`, from and refs the owner's turn, domain `business`.
- `o-20261201-100000000-supervisor`: sensor `site` down, trust `production`, confirmed, fail_kind `http-5xx`, lag_ms 4.
- `o-20261201-100100000-supervisor`: sensor `staging` down, trust `unmarked`, unconfirmed, fail_kind `timeout`, lag_ms 30.
- `o-20261201-100200000-supervisor`: sensor `api` down, trust `stale`, unconfirmed, fail_kind `mismatch`, lag_ms 12.
- `o-20261201-100300000-supervisor`: a metrics note (detector `metrics`, kind `stale-worker`), domain `process`.
- `o-20261201-100400000-supervisor`: a pane note (detector `pane`, kind `resent-enter`), domain `telemetry`.
- `d-20261201-101000000-supervisor`: a `signal-judgment` on `checkout-errors`: signals one key, confidence 0.8, judgment (route `act`, s 0.71, inputs the four observations on the key).
- `a-20261201-101100000-supervisor`: an act with signals (the key and the owner's observation).
- `a-20261201-101200000-supervisor`: an act with signals (site's down key).
- `d-20261201-102000000-supervisor`: a `signal-tuning` of `production_sensors` (mark `site`), evidence site's down, no from_turn.
- `d-20261201-103000000-supervisor`: a `signal-tuning` of `salience` (act 0.45 to 0.4), from_turn and evidence the owner's tweak `u-20261201-090500000-owner`.

`log/kit-12-signals.jsonl`, an agent (a worker):

- `o-20261201-093000000-kit-12-signals`: a worker's note on the key, domain `engineering`, clarity 0.6, stake 2, urgency 1.
