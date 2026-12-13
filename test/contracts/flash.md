# flash@2: the flash bar and the toast

Contract `flash@2`. Provided by the kit's dashboard (`index.html`) and machine hub (`hub.html`) to their own code; used by every ticket that moves a message into a flash or a toast. The blocks are the definition: a page's code calls them at run time, and there is no fake.

## 1. The two blocks

| Block | Kind | Where | Rule |
|---|---|---|---|
| `devteam-flash-css` | CSS, `/* devteam-flash-css start */` … `/* devteam-flash-css end */` | each page's `<style>`, right after `devteam-layout` | one per page, byte-identical in `index.html` and `hub.html` |
| `devteam-flash-js` | JS, `/* devteam-flash-js start */` … `/* devteam-flash-js end */` | each page's main `<script>`, right after `devteam-shell-js` | one per page, byte-identical in both; runs in `node:vm` |

`test/flash-blocks.test.mjs` holds both to that. The JS block touches no DOM until `bindFlash` or `bindToasts` is called and reads no page global: a store or queue made without a clock reads `Date.now` and `setTimeout` when it is made. Its names are global in both pages, and neither page declares any of them outside the block (the test checks every top-level name the block declares). A change to a block is made in both pages in the same commit, and a change to what this file states bumps the version.

Each page binds its own mounts once, in its own code after the block: the dashboard `bindFlash(#flashes, { align: .pagebar })` and `bindToasts(#toasts)`; the hub `bindFlash(#flashes, { align: body > header })` and `bindToasts(#toasts)`. A dashboard framed in the hub shows its own flashes under its own page bar and its own toasts at the frame's bottom centre; neither page forwards a message to the other. So the hub with a frame open shows two strips (below): its own under its header, and the frame's under the frame's page bar.

## 2. Flashes

`flash({ key, tone, text, detail, more, action, clears, at })` shows a message, or updates the one showing under `key`. It returns `key`, or `null` when it showed nothing (no key, or a dismissed one).

- `key` (string, required) names the condition: `data-load`, `` `press:${errId}` ``, `` `sensor:${name}` ``. Flashing a key that is showing replaces that message in place: no second bar, the same place in the order, and its clock restarts.
- `tone` is `error`, `warning`, `info` or `success`; anything else is `info`.
- `text` is the bold lead and `detail` the rest, plain strings set as text; the bar clamps them to two lines.
- `more` is an optional longer plain text (a stack, the exact error to report). The bar then has a Details button, which opens it under the bar in monospace, scrolling past 9 lines.
- `action` is `{ label, busy, run }` (Retry, Open, Reload, Refresh, Check now): a button before ×. While what `run` returns is a pending promise, the button shows `busy` and is disabled. `busy` defaults to `label` and "…", and Retry's to "Retrying…". An action with no `label` or no `run` function is left out.
- `clears` says when the message goes by itself: `fix` when the page calls `unflash(key)` because the cause has gone; `sticky` never by itself; `auto` after 8 s, with the pointer on the bar pausing the clock (it goes on with at least 0.8 s left). The defaults by tone are error `sticky`, warning `fix`, info `sticky` and success `auto`. An error that clears itself (data loads again) is passed as `fix`. A success bar shows a 2 px timer line along its bottom.
- `at` names the surface the message is about: `page` (the default), `peek`, `threads` or `viewer` (kit-739). A message shows in the zone bound with its `at`; while no zone has that `at`, it shows in the page zone. (The peek's zone under its head and the Threads sidebar's under its head, with the rule that `threads` shows there only while the sidebar covers the page, are bound by the zones ticket, kit-738. The viewer's zone, `viewer`, is bound only in a viewer tab; on the dashboard the viewer's messages show in the page zone, above the open viewer, kit-739.)

**× and Dismiss all.** Every bar has ×, warnings included. × dismisses its key: `flash()` of a dismissed key is ignored until the page calls `unflash(key)`, which says the condition has gone. So a dismissed message stays away as long as its condition holds and comes back the next time it arises. A page that reports a new event under a key it reuses (a second refusal of the same control) calls `unflash(key)` before `flash`, so each event shows. Dismissals live in the page's memory; a reload forgets them. Dismiss all dismisses every message its zone shows.

`unflash(key)` clears one message and its dismissal; `unflash(prefix + '*')` clears every key that starts with `prefix`, and their dismissals.

**One bar or the summary.** One message shows as its bar: the tone's icon, the text, Details, the action, then ×. Errors take `role="alert"`, the rest `role="status"`. Two or more fold into one summary bar in the worst tone, with that tone's icon: "**3 messages** · 2 errors, 1 warning", a chevron, then Dismiss all. Info is named as notes ("1 note", "2 notes"); success counts toward the number and is not named, so 2 errors, 1 info and 1 success read "4 messages · 2 errors, 1 note" in the error tone. Pressing the summary bar (or Enter or Space on it; it carries `aria-expanded`) opens the list under it, dropped over the page (below), each message as its own bar, errors first, then warnings, info and success, newest first within a tone. The list is at most four bars or 30vh tall, whichever is less, and scrolls past that. When one message is left, the summary turns back into it.

**The zone keeps its place.** A zone is in the page's flow under its header, and while it is live it is always one bar tall (`--flash-bar-h`), with a message or without: a bar coming or going changes no height, so nothing below it moves under the owner's pointer, and a bar never covers what it is about. Empty, it is a strip in its header's background and backdrop blur (read from the header when bound, on a resize and when the system theme changes), with a line under it. A zone that isn't live (its surface closed) holds no height. The summary's open list and a bar's Details drop down over the page under the strip, as a menu does, and a bar arriving or leaving while either is open changes what they show, never the zone's height. Its height is published as `--flash-h` on the `.shell` element (the root element where there is none), the strip included, so the surfaces placed under it (the viewer, the review pane, the nav strip at 900 px and below) sit under the strip and stay there. When the owner is in a field below the zone and its height does change (the zone turning live or dead), the change is made up with `scrollBy`, so the field keeps its place on the screen. Only the page zone publishes `--flash-h`; a zone bound with another `at` publishes `--flash-h-<at>`, so a peek's zone never moves the page or the viewer.

**Motion.** A new bar fades in over `--dur` with `--ease`; it never grows. Under reduced motion it shows at once.

## 3. Toasts

`toast(text, { mono, undo })` shows a confirmation of something the owner just did. It returns `true` when it shows or waits, `false` when it is dropped or `text` is empty.

- `mono` is a monospace tail (an id: "Copied kit-352").
- `undo` is `{ label = 'Undo', run }`: a link after a "·", underlined, in the chip's own colour. Pressing it calls `run` and the toast leaves at once.
- A toast stays 4 s. A pointer moved onto it pauses the clock for as long as it stays on it (the clock goes on with at least 0.8 s left). A toast drawn under a pointer that isn't moving is not paused: it goes after its 4 s, unless the pointer then moves on it. The same toast raised again restarts its 4 s unpaused, and again only a move on it pauses it. The same `text` and `mono` as the toast showing restarts its 4 s clock. Otherwise it waits in a queue of at most 3; a further one is dropped (the newest, so the order holds).
- A toast never carries an error and has no ×.
- The chip is 30 px tall, `padding: 0 14px`, fully round, 12.5 px text, at most `min(440px, 100%)` wide with an ellipsis, `--fg` on `--bg` (near-black with white text on the light theme, white with near-black on the dark), fixed at the window's bottom centre `calc(24px + env(safe-area-inset-bottom))` up and above the peek, the Threads sidebar and the viewer. It slides up 56 px over 320 ms and leaves down over 220 ms, taking no press while it leaves.
- A toast never sits over a thread card's controls (`.tl-card`: its buttons, links and fields). Only what shows counts: a control hidden, or scrolled out of its card's view, is cut away. Where one is under its place, it sits at the lowest place above that is 8 px clear of them all (from its own place again when none is clear above where it is), and fades in and out there, with no slide. It looks on every frame while it is up, so a card that opens or grows under it lifts it; it moves only then, and doesn't come down again. Where no place below the window's top is clear, it keeps its own.

## 4. Binders and helpers

- `bindFlash(el, { align, at })` makes `el` a zone for messages raised with `at` (default `page`). It also takes `live` (`bindFlash(el, { align, at, live })`), a function saying whether the zone's surface is the one the owner is looking at: while it returns false the zone draws nothing and its messages show in the page zone, every zone drawing again when it changes (read on a resize and when the class of the page's root or body changes); so the dashboard binds `#peek-flashes` under the peek's head (`at: 'peek'`, live while a peek is open) and `#th-flashes` under the Threads head (`at: 'threads'`, live while Threads is open at 900 px and below) beside its page zone; in a viewer tab (`/view/…`) it binds `#av-flashes` under the page bar (`at: 'viewer'`, live there only, no `align`: it takes `--header-pad` and `--bar-h`), whose height it publishes as `--flash-h-viewer`, which the viewer's stage adds to its top (kit-739). `align` is the header element the bars line up with: the zone takes its computed side padding and its height (read when bound and on every resize). It returns `{ draw, fit }`.
- `bindToasts(el)` makes `el` the toasts' mount. It returns `{ draw }`.
- `flashOrder(list)`: the list, errors first, then warnings, info and success, newest (highest `seq`) first within a tone.
- `flashSummary(list)`: `{ tone, lead, parts, text }`, the summary bar's words in the worst tone.
- `flashStore(clock)`: the messages with no DOM (`flash`, `unflash`, `dismiss`, `dismissAll`, `run`, `hover`, `list`, `on`). `clock` is `{ now, later, cancel }`; the vm tests pass a fake one.
- `toastBottom(at, box, rects, vh, foot)`: how far up from the window's foot a toast sits, clear of `rects`, with no DOM.
- `toastQueue(clock)`: the toast queue as a plain state machine (`show`, `leave`, `undo`, `hover`, `current`, `waiting`, `on`).
- `flashHtml(list, { open, more, fresh })` and `toastHtml(toast)`: the markup a zone and the mount get. Every string in them is escaped.

A throw inside `flash`, `unflash` or `toast` is caught and logged to the console; the page goes on.

## Which goes where

A **flash** is state that lasts: something is wrong, out of date, or needs the owner, at the level of the page. A **toast** confirms something the owner just did. A failure is always a flash, never a toast. Four things are not messages and stay where they are:

1. **Field checks** (an empty note, too many bytes, "Pick a choice …", a review proposal's problems beside its disabled Answer button) stay beside their field.
2. **A record's own state line** describes the thing it sits on, as part of it: an attachment pill's refusal, a thread card's "Sending…", "This question changed after you answered it", a sensor card's last error, a setting's "saved; applies once the supervisor lands it", the hub's notification row, the operator's state line.
3. **Busy labels and two-step confirms** on a button ("Marking met…", "Confirm let go").
4. **Loading placeholders and empty states**, and drag hints while dragging. A failed load leaves its empty state ("None", or the area blank) and says what failed in a flash.

A failure inside an overlay is a flash too, in the zone of the surface it is about: a peek's under the peek's head (`at: 'peek'`), an open thread's and a Threads tab pane's under the Threads head (`at: 'threads'`), the viewer's under the page bar. The rule is one rule: a flash shows under the header of the surface the owner is looking at. Text moves as it is; where an instruction becomes a button the instruction goes ("New data. Click to refresh" becomes "New data." with Refresh).

## Lined up with the header

A bar's horizontal padding is its header's: `var(--header-pad)` on the dashboard, the header's own side padding on the hub. Its icon's left edge is the header title's left edge (on the hub, its first tab's), and the right edge of its last control (× or Dismiss all) is the right edge of the header's rightmost button (`#inbox-btn`; while Threads is open and on the hub, the header's right padding edge, where that button would be). Its buttons are the header's 28 px bordered ones, and × is the square one. On the dashboard the bar is `--bar-h` (49 px) tall; on the hub it is the header row's height. At 900 px and below the dashboard's zone takes its own grid row right under the page bar, and the nav strip sits under it, `--flash-h` down. The Library's viewer and the review pane start at the zone's bottom, under the strip. In a viewer tab (`/view/…`) its zone `#av-flashes` is a strip too, under the `--bar-h` band, and the stage starts under it (98 px). This holds at 1440×900, 720×800 and 390×844, with Threads open and closed, in both themes; `test/flash-measure.test.mjs` measures it to the pixel.

## History

- `flash@1` (kit-730): the two blocks, the mounts on both pages, and this contract.
- within `flash@1` (kit-739): `at: 'viewer'` and the viewer tab's zone `#av-flashes` (§2 `at`, §4), additive: a caller that names no `viewer` is unchanged. No bump, by ruling d-20261211-152651601: `test/flash-blocks.test.mjs` asserts the header `flash@1`.
- `flash@2` (kit-1479): a live zone is one bar, empty or not; a bar fades in; the list and Details drop down over the page; the hub with a frame open shows both strips.
- within `flash@2` (kit-1589): what a caller can now see differently (§3): a toast drawn under a resting pointer ends after its 4 s, where it used to wait for the pointer to leave; and beside a thread card a toast sits above the card's controls, not always at the window's foot. One helper added (`toastBottom`, §4); no existing call, field or binder changes, so no bump, by ruling m-20261213-011146142.
