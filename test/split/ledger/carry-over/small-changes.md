# Sixteen small page changes, checked in the apps

Ticket `kit-1774-apps-untested-page-changes-checked` (feature package-parity, story PARITY-S1; the
package-parity design's section "The 17 changes nobody owns", less #1159, which went with presence) looked at
sixteen merged changes to the old pages that no test followed into the apps. For each, the table says
what the change did and what shows it in the app now: a check in `test/apps-small-changes.test.mjs`
(A1–A6 and A1b), an older test whose case passes on the tree side of the parity run, the reason there is nothing
to carry, or the ticket that ports it.

A commit shown here has its entry in `../pages/<sha>.json`, naming this ticket. The three that other
tickets port have their entries written by those tickets. `before.json` listed all sixteen
until kit-1786 emptied it (ruling m-20261214-161257482).

| PR | Commit | What it changed | Shown by | Verdict |
|---|---|---|---|---|
| #917 | e517d33f | A standing rule whose whole form is over 600 UTF-8 bytes is cut to a short form that names the question; a ticked rule with a note over 600 characters is refused, and nothing is sent | the cut: `dashboard.presses` "a long recommendation with the rule box: the pick recorded whole, and its rule kept"; the question cut with it: A1b; the refusal: A1 | carried |
| #941 | 71205fd6 | A draft's Inbox card that a redraw replaced is found again by its id | — | ported by `kit-1758` |
| #955 | 354dae5f | A next move flagged `waiting` is drawn calm (`next-move waiting`), never flagged, and its age says "waiting for …"; Overview's Status gets a Queue row, "<open> open, <depth> deep, <width> wide" | A2, A3, A4 | carried |
| #1027 | 99fc6dd4 | No screen read while a shell open is out | — | ported by `kit-1766` |
| #1085 | 0ff73697 | Removes dead code: `decisionUnder`, `DECIDE_SHOWN`, `NO_ACT_CLASSES` and four CSS rules nothing used | A5: no app source names the three, and no class value written there (a `class` or `className`, its expressions included, `classList` or `setAttribute`) draws those classes | nothing to carry |
| #1095 | 58549cac | A late release timer ends only its own press's hold | `browser-e2e` E21 on `apps/dashboard/src/views/data/boot.ts` | carried |
| #1100 | d1d6d0fa | The same, for the thread layer's and the feed's holds | `press-hold-timers` on the apps' files | carried |
| #1104 | ea91e364 | An ops frame is ours only when its ack's client and its person are both ours; another person's edit sent with this page's client is marked as theirs | `canvas-sync` "only an ack for its own client and its own person drops an unacked edit" and "another person's edit sent with the page's client is marked as theirs" | carried |
| #1107 | f78138d5 | The hub's thread-layer hold, as #1100 | `press-hold-timers` on `apps/hub/src/views/hub-threads/boot.ts` | carried |
| #1141 | 6da715bd | A welcome with `paused` missing or null clears the "saving paused" banner | `canvas-page-routes` C8b | carried |
| #1197 | 694ae703 | Comment markers for the split tool | — | nothing to carry: comments only |
| #1226 | 14ad2977 | A thread's ask answered on the page stops counting as open in the feed at once | A6 | carried |
| #1267 | 8b6e8dbd | The thread layer's artifact path cuts at `?` or `#`, and finds a dot segment however a URL writes it | `dashboard.threads-server` "the thread layer's rules: …" | carried |
| #1275 | 165a4438 | The review's Close is there from the start | — | ported by `kit-1759` |
| #1285 | 0c5602a6 | One comment | — | nothing to carry: a comment only |
| #1334 | d4fed973 | Overview has a Stuck work section, only when some work is stuck, and its rows wrap and say whose move it is and for how long | the section, its place, words and wrapping: A3; whose move and how long: `dashboard-overview-goals.overview` "overview: the Stuck work section, with items and without, escaped, its rows wrapped whole" | carried |

Ported elsewhere, each with its own page entry from that ticket:

- #941 (`71205fd6e80ea1ab64c22e037956a7bce2c7f465`): `kit-1758`.
- #1027 (`99fc6dd4da4b6ae5209dae6b989d1415f43cf209`): `kit-1766`.
- #1275 (`165a4438660d50a7e8bee1e2dee59782b1a578d3`): `kit-1759`.
