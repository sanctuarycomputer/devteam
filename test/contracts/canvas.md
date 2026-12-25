# The design canvas

Contracts `canvas-doc@1` (the document, `canvas.json`) and `canvas@1` (the `/canvas` socket and the `/api/canvas/…` routes). `test/canvas-contract.test.mjs` holds this document, its fixtures (`test/fixtures/canvas/`) and its fake server and rules as code (`test/lib/canvas-fake.mjs`, §14) to one another: the tables under the `###` headings below are read by the test and compared with the code's tables both ways, so a row missing on either side, or a class, default, code or number that differs, fails it.

Sizes are bytes of UTF-8; a KB is 1024 bytes and an MB is 1048576. Characters are code points.

## 1. Consumers and providers

Provided by `canvas.mjs` (the document's rules, the exporters, the importer) and the dashboard server's canvas sessions (the socket and the routes), later tickets of the design `a-design-canvas-designers-can-work-in.md`. Used by the editor page, the CLI's `canvas` commands (`show`, `apply`, `checkout`, `take`, `land`), the exporters (web, tokens, spec, SwiftUI) and the Figma importer. The fake (§14) and the fixtures stand in for the server in every canvas test until the real one exists, and the real server's tickets replay the same fixtures.

Version: `canvas: 1` in the document and in `welcome`; additive changes only, anything else bumps it. The reader's half of additive: a reader ignores keys and message kinds it doesn't know. The exact shapes below are what a writer sends; the fixtures and the fake hold to them exactly. Refusals added before any writer shipped stay @1: kit-312's (a dotted node key, a control character in free text) did, since nothing reads or writes a `canvas.json` yet (`canvas.mjs` and `canvas.html` shipped in v0.65.x, but nothing imports `canvas.mjs` or serves `/api/canvas/…`), so no stored document @1 accepted can break. kit-1487's exports (§11), the export route's answer (§8) and the citation are additions: nothing @1 had changes.

Consumes `presence@1` (`test/contracts/presence.md`): its §2 to §4 (the handshake and guards, frames, close codes, who you are), by reference; its `at` and `move` for cursors on a canvas (§9); `cutName` and `ID_RE` imported from its fake. Nothing in `presence@1` changes. Documents `artifact-notes@1`'s node anchor (§10) without changing that contract's code.

## 2. The document: canvas-doc@1

A folder is a canvas when it holds `canvas.json`; `artifact.json` is unchanged, and images are files under `images/`. The document is exactly `{ "canvas": 1, "rev": <integer ≥ 0>, "tokens": {…}, "pages": [ … ], "nodes": { … } }`:

- **Pages**: 1 to 100, each exactly `{ "id", "name", "children" }`, `name` of the `name` class, `children` the ordered ids of its top-level nodes. A page is not a node and `page` is not a node type.
- **Nodes** are a flat map by id. Every node has `type` and `parent` (a page id, or a `frame` or `component` id); `frame` and `component` also have `children` (ordered ids), and no other type has the key. A node holds no `id` key: its key in `nodes` is its id. The tree is exact: each node's parent exists and lists it once, each listed child exists and names that parent, every node is reached from a page.
- **Ids** are 1 to 40 of `[A-Za-z0-9_-]`, unique across pages and nodes; any id of that pattern is valid. By the design's convention, which the rules don't check, whoever makes a node (a page, the supervisor, the importer) names it `<prefix>-<counter>`, the prefix 6 random base-36 characters chosen once per page load or command run, so ids never collide across people or restarts.
- **Types**: `frame`, `text`, `rect`, `ellipse`, `vector`, `image`, `component`, `instance`. A `component` never sits inside another component, at any depth (instances of other components may). Depth counts a page's children as 1; at most 100.
- **Properties are dotted paths** (`layout.gap`, `size.w`), stored nested (`"layout": { "gap": 12 }`), so last-writer-wins applies per real property. Map entries are paths too: `props.<name>`, `variants.<name>`, `variants.<name>.<id>.<prop>`, `overrides.<id>.<prop>`, so two people overriding different nodes of one instance don't overwrite each other. The whole maps (`props`, `variants`, `overrides`) are settable too, for an importer or a `take` that replaces them. An override's properties are stored as flat dotted keys, `"overrides": { "k1-2": { "layout.gap": 4, "text": "Hi" } }`, and `overrides.k1-2.layout.gap` addresses one: an id holds no dot, so the path splits at its second dot (`variants.<name>.<id>.<prop>` at its third). A node never holds a dotted key: `"layout.gap": 12` written flat is `prop` (the `keys` rule); only an override's properties are flat.
- **Defaults**: a property not stored has its default (the Properties table). A default of absent means nothing is shown or exported for it. Setting a property whose default is absent (a map entry, `figma`) to null removes it; an override's id map (`overrides.<id>`, `variants.<name>.<id>`) left empty by that goes too, never the variant or a map above it. A required property (`path`, `src`, `component`) can't be removed, and an `add` without it is `shape`.
- **x and y** are allowed on any node and place it only under a parent whose `layout.mode` is `none`: elsewhere they are kept and take no effect, so a `move` or a mode change never cascades. The exporters list nodes placed by hand as loose by their parent's mode.

### Properties

`every` is every node type. `absent`: no default (nothing stored means nothing set); `required`: the node must hold it.

| Type | Property | Class | Default |
|---|---|---|---|
| every | `name` | `name` | `""` |
| every | `visible` | `bool` | `true` |
| every | `opacity` | `opacity` | `1` |
| every | `x` | `dim` | `0` |
| every | `y` | `dim` | `0` |
| every | `size.w` | `sizing` | `"hug"` |
| every | `size.h` | `sizing` | `"hug"` |
| every | `figma` | `figmaId` | absent |
| `frame`, `component`, `rect`, `ellipse`, `vector` | `fill` | `paint` | `null` |
| `frame`, `component`, `rect`, `ellipse`, `vector` | `stroke` | `paint` | `null` |
| `frame`, `component`, `rect`, `ellipse`, `vector` | `strokeWidth` | `len` | `0` |
| `frame`, `component`, `rect`, `image` | `radius` | `len` | `0` |
| `frame`, `component` | `clip` | `bool` | `false` |
| `frame`, `component` | `layout.mode` | `enum`: `none`, `row`, `column`, `grid` | `"none"` |
| `frame`, `component` | `layout.gap` | `len` | `0` |
| `frame`, `component` | `layout.padding` | `padding` | `[0, 0, 0, 0]` |
| `frame`, `component` | `layout.align` | `enum`: `start`, `center`, `end`, `stretch` | `"start"` |
| `frame`, `component` | `layout.justify` | `enum`: `start`, `center`, `end`, `between` | `"start"` |
| `frame`, `component` | `layout.wrap` | `bool` | `false` |
| `frame`, `component` | `layout.columns` | `tracks` | `[]` |
| `frame`, `component` | `layout.rows` | `tracks` | `[]` |
| `component` | `props` | `propDefs` | `{}` |
| `component` | `props.<name>` | `propDef` | absent |
| `component` | `variants` | `variants` | `{}` |
| `component` | `variants.<name>` | `variant` | absent |
| `component` | `variants.<name>.<id>.<prop>` | `override` | absent |
| `text` | `text` | `text` | `""` |
| `text` | `font` | `font` | `{ "family": "sans", "size": 16, "weight": 400, "lineHeight": 1.4 }` |
| `text` | `color` | `color` | `"#000000"` |
| `text` | `align` | `enum`: `left`, `center`, `right`, `justify` | `"left"` |
| `vector` | `path` | `pathData` | required |
| `image` | `src` | `imageSrc` | required |
| `image` | `fit` | `enum`: `cover`, `contain`, `fill` | `"cover"` |
| `instance` | `component` | `componentRef` | required |
| `instance` | `variant` | `variantName` | `null` |
| `instance` | `props` | `propValues` | `{}` |
| `instance` | `props.<name>` | `propValue` | absent |
| `instance` | `overrides` | `overrides` | `{}` |
| `instance` | `overrides.<id>.<prop>` | `override` | absent |

### Value classes

The allow-list: every value is checked against its class before it is applied, and anything outside is refused `value`. A `$ref` is exactly `{ "$ref": "<token path>" }`; whether it resolves, to a token of the right type and range, is the `refs` rule's (`ref`).

| Class | Rule |
|---|---|
| `color` | `#rgb`, `#rrggbb` or `#rrggbbaa`, or a `$ref` to a `color` token |
| `paint` | a `color`, or null |
| `dim` | a finite number -100000..100000, or a `$ref` to a `dimension` token in that range |
| `len` | a finite number 0..100000, or a `$ref` to a `dimension` token in that range (sizes, gap, padding, radius, stroke width: a negative token used as a len is `ref`) |
| `opacity` | a number 0..1 |
| `padding` | exactly four lens, in CSS order: top, right, bottom, left |
| `sizing` | `"hug"`, `"fill"` or a len (fixed) |
| `tracks` | an array of at most 64 tracks, each a number 0..100000, `"auto"` or `"<n>fr"` with n 1..999 |
| `font` | a `$ref` to a `typography` token, or exactly `{ "family", "size", "weight", "lineHeight" }`: family `sans`, `serif`, `mono` or a `fontFamily` ref; size 1..1000 or a `dimension` ref in that range; weight 100..900 by 100 or a `fontWeight` ref; lineHeight 0.5..10 or a `number` ref in that range |
| `pathData` | optional whitespace, then a move (`M` or `m`), then any sequence of the commands `M L H V C S Q T A Z` (either case) and numbers `[+-]?(\d+(\.\d*)?\|\.\d+)([eE][+-]?\d+)?`, separated by optional whitespace and at most one comma (none leading, none trailing, never two in a row); whitespace is space, tab, line feed, carriage return and form feed; at most 65536 bytes |
| `imageSrc` | `images/<16 hex>.<ext>`, the hex lower case and the ext `png`, `jpg`, `webp` or `gif`, naming a file in the folder's `images/`; never a URL, `data:` or SVG |
| `name` | a string of at most 200 characters, well-formed (no lone surrogate), with no control character but tab, line feed and carriage return |
| `text` | a string of at most 10000 characters, well-formed (no lone surrogate), with no control character but tab, line feed and carriage return |
| `figmaId` | 1 to 100 of `[A-Za-z0-9:;_-]` |
| `bool` | `true` or `false` |
| `enum` | one of the words the Class column lists for that property |
| `componentRef` | a node id; the `refs` rule requires a `component` |
| `variantName` | null, or a name of `[A-Za-z][A-Za-z0-9_]{0,39}`; the `refs` rule requires one of the component's variants |
| `propDefs` | an object from prop names (`[A-Za-z][A-Za-z0-9_]{0,39}`) to propDefs |
| `propDef` | exactly `{ "type", "default", "target" }`: `type` `"text"` or `"bool"`; `default` a `text` for a text prop, a bool for a bool prop; `target` exactly `{ "id", "prop" }`, `prop` `"text"` for a text prop and `"visible"` for a bool prop |
| `propValues` | an object from prop names to propValues |
| `propValue` | a `text` or a bool; the `refs` rule requires the component's prop of that name and type |
| `variants` | an object from variant names (`[A-Za-z][A-Za-z0-9_]{0,39}`) to variants |
| `variant` | an object from node ids to objects of overrides, `{ "<prop>": <override> }` |
| `overrides` | an object from node ids to objects of overrides, `{ "<prop>": <override> }` |
| `override` | a value of its target property's own class; the `keys` rule requires the property to be one of the target's type that may be overridden (else `prop`), the `refs` rule the target to be a descendant of the component (else `ref`) |

### Components and resolution order

- `props.<name>` (a name of `[A-Za-z][A-Za-z0-9_]{0,39}`, at most 32) is `{ "type": "text"|"bool", "default", "target": { "id": <a descendant>, "prop": "text"|"visible" } }`: a text prop aimed at a `text` node's `text`, a bool prop at any descendant's `visible`. `variants.<name>` (the same identifier, at most 32) maps descendant ids to `{ <prop>: <value> }`.
- An override (a variant's or an instance's) names a descendant of the component and a property of that node's type, never `name`, `figma` (names stay design-time, so no override carries a name) nor a component's or instance's own `component`, `variant`, `props`, `variants` or `overrides`. An override key not allowed there is `prop`: one of those, a structural key (`id`, `type`, `parent`, `children`), or, once its target node is known, a property that node's type doesn't have; this holds for a `set` of `overrides.<id>.<prop>` or `variants.<name>.<id>.<prop>`, for a `set` of a whole map holding one, and for a stored document (the `keys` rule). An override whose target doesn't resolve, or isn't a descendant of the component, is `ref`, so ops within one edit may still set an override before its node is added.
- An instance's `props.<name>` is a value of the component's prop type (a bool for a text prop is `ref`); `variant` names one of its variants or is null. An instance never sits inside the component it names, directly or through other instances (`cycle`).
- **Resolution order**: an instance shows its component's tree with, for each descendant property, the base value, then the default of a prop aimed at it, then the chosen variant's override, then the instance's override, then the instance's prop value aimed at it; the last that is present wins. A prop's default always applies to an instance, so an instance with no prop value shows the default, never the base. A component's own tree on the canvas shows its base values: a prop's default applies to instances only. Overrides reach only the component's own descendants (an instance inside it can be overridden as a node, by its common properties, not inside). `resolve(doc, instanceId)` in the fake computes it; `doc-every-type.json` holds a conflict on one property (`button-label`'s `text`, seen through instance `buy`) at all five levels.

### Free text

The fields hostile content may fill and every renderer and exporter must treat as text: page and node `name`, `text`, a text prop's `default`, an instance's text prop value, and a `text` override on a variant or an instance. Everything else is a checked value or an identifier. `freeTexts(doc)` lists them, each with its kind (`page-name`, `node-name`, `text`, `prop-default`, `prop-value`, `variant-text`, `override-text`). `hostile.json` fills every one with each of `HOSTILE_MARKERS`.

### Tokens

DTCG 2025.10, six types. Tokens are nested groups whose segments are 1 to 40 of `[A-Za-z0-9_-]`, at most 8 deep and 1000 tokens; an object with any key starting `$` is a token and must be exactly `{ "$type", "$value" }`; any other object is a group. A path is either a token or a group, never both. Values are a subset of 2025.10's, so the tokens export is valid 2025.10 unchanged. No aliases inside tokens: a token's value is literal, so a `$ref` resolves in one step.

### Token types

| $type | $value |
|---|---|
| `color` | `{ "colorSpace": "srgb", "components": [r, g, b], "alpha"?, "hex"? }`, each component and `alpha` 0..1, `hex` `#rrggbb` |
| `dimension` | `{ "value": -100000..100000, "unit": "px" }` |
| `fontFamily` | `"sans"`, `"serif"` or `"mono"` |
| `fontWeight` | 100..900 by 100 |
| `number` | a finite number |
| `typography` | exactly `{ "fontFamily", "fontSize", "fontWeight", "letterSpacing", "lineHeight" }`, as literals: `fontFamily` and `fontWeight` as their types, `fontSize` and `letterSpacing` dimensions, `lineHeight` a finite number |

### Document rules

Validity is whole-document. `docErrors(doc, { images, folderBytes })` lists every way a document isn't valid, as `{ rule, code, where, message }`, in the table's order (`images` the file names under `images/`, null to skip the file check; `folderBytes` every byte of the folder but `canvas.json`). An edit's end state is refused with the code of the first rule that fails.

| Rule | Code | What |
|---|---|---|
| `top` | `shape` | exactly `{ canvas: 1, rev, tokens, pages, nodes }`, `rev` an integer ≥ 0 |
| `page-shape` | `shape` | each page exactly `{ id, name, children }`, `children` an array of ids |
| `node-shape` | `shape` | each node an object with a known `type` and a `parent`; `children` an array of ids on a frame or component, absent on every other type |
| `id-form` | `value` | page and node ids 1 to 40 of `[A-Za-z0-9_-]` |
| `id-unique` | `exists` | ids unique across pages and nodes |
| `tree` | `parent` | each node's parent exists, is a page or a container, and lists it once; each listed child exists and names that parent; every node reached from a page |
| `keys` | `prop` | a node's keys are its type's properties (groups `layout` and `size` holding only theirs) and no `id` and no dotted key; an override's keys (a variant's or an instance's) are properties its target may take as overrides |
| `required` | `shape` | `path` on a vector, `src` on an image, `component` on an instance |
| `classes` | `value` | every value in its class (an override in its target property's class) |
| `tokens` | `value` | segments, groups and tokens of the six types, values literal |
| `refs` | `ref` | tokens of the right type and range, components, prop targets, prop values, override targets and properties, variant names, image files resolve |
| `components` | `parent` | a component never inside another, at any depth |
| `instance-cycle` | `cycle` | an instance never inside the component it names, directly or through other instances |
| `limits` | `limit` | at least one page; nodes, pages, tokens, token depth, depth, props, variants, override entries, `canvas.json`'s bytes and the folder's (§7) |

### Document limits

`canvas.json` at most 5 MB as written (`JSON.stringify(doc, null, 2)` plus a newline) and 20000 nodes; the folder within 25 MB, counting `canvas.json`, `images/` and the folder's other files (`index.html`, `artifact.json`): the server keeps them in the count and refuses an edit that would pass it. 100 pages, 1000 tokens 8 deep, depth 100, 1000 entries per override map, 32 props, 32 variants. Every number is in §7's table.

## 3. The socket: canvas@1

`GET /canvas?slug=<slug>` with a WebSocket upgrade on a project's dashboard server, the slug as the kit's artifact slug, `^[a-z][a-z0-9]*(-[a-z0-9]+)*$`. The handshake, guards, frame rules, close codes and person headers are presence@1 §2 to §4's, with `/canvas` as the path, and this contract's limits (§7) in place of presence@1 §7's. Refused, before any upgrade, in presence@1 §2's order, then the slug: host, relay mark, path, upgrade, origin, person headers, slug (a request breaking two guards gets the earlier one's status). After them, a slug missing, malformed, not open for editing (no `chore-canvas-<slug>` worktree), or landed (closed by `canvas land`) is 404; main is read-only and needs no socket. After the 404, a canvas whose worktree is off its own branch and that no session holds is 503 (kit-657).

**Frames.** As presence@1 §2 and §3: client frames masked, every protocol error 1002 from the header, every data message one JSON object in one text message, at most 16 frames, the size checked on each frame header before its payload is read. One exception: a server message over 256 KB is fragmented, a text frame then continuations, each of at most 256 KB (§7), since a local apply's `ops` may pass a frame; `openCanvas` (§14) joins them.

**State.** A canvas has a `rev`, kept in `canvas.json` and raised by one for every edit applied. An open session has a `session` id, 16 of `[0-9a-z]`, made each time a session opens (so after every restart). A canvas with no open session has the id its next session will use, made when the last session ended, so `GET /api/canvas/doc` always names one. A canvas is open from its first connection until its last closes. A restart reads back the last saved `rev`, so a `rev` above it can be reused for a different edit; the `session` id is what tells a page so.

**The page's State rule** (the design's): a page loads the document over HTTP, opens the socket and gets `welcome` with the `session` and current `rev`; it drops any `ops` at or below the `rev` it loaded. On any reconnect whose `session` differs from the one it loaded, or whose `rev` is below the highest it has seen, the page reloads the document over HTTP and resends every edit of its own above the last `saved`, acked or not, as the same `client` and `seq`; the new session judges them afresh. A reconnect to the same session resends only its unacked edits. Neither ever resends an edit the page saw refused (§5). A page that loaded between two sessions sees a different id at `welcome` and reloads.

**Close codes**: presence@1 §3's (1008 over a limit or for a message a page must not send, 1002 a protocol error, 1001 two unanswered pings, 1011 a handler that throws), and 1000 after `closed` (§5). The fake's `restart` closes with 1012.

## 4. Ops

### Ops

| Op | Shape | Idempotent as |
|---|---|---|
| `set` | `{ "op": "set", "id", "prop", "value" }`: `id` a node or page, `prop` a property path (§2) | the same set twice is the same |
| `add` | `{ "op": "add", "node": { "id", "type", "parent", …props }, "after": <id or null> }`: the node as stored, with no `children` key (a container starts empty); `after` null for first | an `add` of an existing id with the same type and parent is its properties as `set`s; with a different type or parent it is `exists`; an `after` that is gone places last |
| `del` | `{ "op": "del", "id" }` | removes the node and its subtree; `del` of a missing id does nothing |
| `move` | `{ "op": "move", "id", "parent", "after" }` | `move` to where it is does nothing; an `after` that is gone places last |
| `token` | `{ "op": "token", "path", "value": <token or null> }` | sets the token, making groups on the way; `token` null on a missing path does nothing; a group left empty goes |

`id`, `type`, `parent` and `children` change only by `add`, `del` and `move`: a `set` of any of them is `prop`. A `set` of a property not of the node's type is `prop`; of a missing node or page `missing`. A `set` of null removes a property whose default is absent (§2) and is a value like any other elsewhere (`fill` takes null). A `move` of a missing node is `missing`; into its own subtree `cycle`.

**Edits are judged as a whole.** An edit's ops are applied in order to a copy of the document. Each op is first checked on its own against the copy as it stands (its shape, its property against the node's type, its value against its class, the node or parent it names existing, an `add`'s id, a `move` into its own subtree); the first op that fails refuses the edit with that check's code. Only after the last op is the whole copy judged by the document rules (§2); the first failing rule in the table's order refuses the edit with that rule's code. So ops within one edit may refer forward (a prop target set before its node is added, a token retyped before its uses change), and a broken end state is charged to its rule, not to an op. A refused edit changes nothing. An edit with no ops is `shape`, and a View person's edit is `view` before anything else is judged. An applied edit raises `rev` by one, whatever it changed (a `del` of a missing id included).

**Pages as ops** (so there is no sixth op): `add` with `{ "id", "type": "page", "parent": null, "name" }` adds a page after `after` (null for first), and an `add` of an existing page sets its name; `del` of a page id removes it and its nodes (the last page is `limit`); `set` of a page's `name` (any other property of a page is `prop`); `move` of a page with parent null reorders it. A page with a non-null parent, or a node with a null one, is `parent`; a page added with a node's id, or a node with a page's, is `exists`.

## 5. Messages

### Page messages

| t | Shape |
|---|---|
| `edit` | `{ "t": "edit", "client", "seq", "ops": [ … ] }`: `client` 16 of `[0-9a-z]`, chosen once per page load and kept across reconnects; `seq` a positive safe integer, rising by one per edit |
| `select` | `{ "t": "select", "ids": [ … ] }`: at most 100 node ids |
| `pong` | `{ "t": "pong" }`, answering `ping` |

### Server messages

| t | Shape |
|---|---|
| `welcome` | `{ "t": "welcome", "canvas": 1, "session", "rev", "you": { "id", "conn" } }`, first, before any other message; `you` as presence@1 §4; while saving is paused it also carries `"paused": { "why" }` (a `paused` `why`), and a reader takes a missing key or null as not paused (kit-657) |
| `ops` | `{ "t": "ops", "rev", "by": { "id", "name", "via" }, "ack": { "client", "seq" } or null, "ops": [ … ] }` to every connection, `rev` the canvas's after this edit; `via` `page` (`by` the person from the upgrade, `ack` the edit's), or `apply` or `take` (`by.id` and `by.name` the claimed `by`, `ack` null) |
| `saved` | `{ "t": "saved", "rev" }`: everything at or below `rev` is on disk |
| `refused` | `{ "t": "refused", "client", "seq", "why" }`: that edit only, `why` a refusal code (§6) |
| `selections` | `{ "t": "selections", "people": [ { "id", "name", "ids" } ] }` |
| `paused` | `{ "t": "paused", "why" }`: saving paused |
| `resumed` | `{ "t": "resumed" }`: saving again |
| `reload` | `{ "t": "reload", "session" }`: the document was replaced whole |
| `closed` | `{ "t": "closed", "why" }`: the canvas no longer takes edits |
| `ping` | `{ "t": "ping" }` |

- **Acked means applied in memory**, not yet on disk. The server keeps the highest applied `seq` of each person and `client` for the session. An `edit` at or below it is acked again to that connection only, without being applied, unless it is a refusal the server remembers (below): `{ "t": "ops", "rev": <current>, "by": <its own by, via page>, "ack": { "client", "seq" }, "ops": [] }`, whether or not that `seq` itself was applied. A refused edit doesn't raise the client's highest `seq`. The sender's later edits are judged on their own.
- **Whose numbers.** The book of sequence numbers is kept per person (the upgrade's id) and `client`. Two people who send the same `client` have separate numbers, and neither changes how the other's edits are judged: every `ops` shows each page's `client` and `seq` to everyone, so a `client` alone names nobody. In this contract a client's numbers are one person's. An edit refused for its sender's level is answered `view` before the book is read and is not recorded, so it moves nobody's numbers. A broken `client` or `seq` closes the connection 1008 at any level. An `ack` is a page's own only when its `client` is the page's and `by.id` is the page's `you.id`.
- **A refused edit is dropped** (the design's rule): the page drops its local copy of the refused edit by reloading the document and reapplying its other unacked edits over it, says why in plain words, and never resends an edit it saw refused.
- **The server remembers what it refused**, for the `refused` a page never saw (lost in a drop): per person, client and session, it keeps the seqs it refused that are within 2000 of the client's highest seq seen (`refusedMemory`). 2000 covers a half-open link's worst case: a page sending 30 messages a second until two unanswered 20 s pings close it, about 60 s, is 1800 seqs. An `edit` whose `seq` is one it remembers refusing is answered `refused` again with the same `why`, to that connection only, and never re-acked; any other `seq` at or below the highest applied is re-acked as above. A refused `seq` more than 2000 below the highest seen is forgotten and, at or below the highest applied, re-acked. A new session (a restart, a `reload`) starts with nothing remembered. The fake keeps this book with `makeSeqBook()` (§14).
- An `edit` whose `client` or `seq` breaks its rule is a message a page must not send: the connection is closed 1008. Any other fault in an edit (`ops` not an array, empty, a malformed op) is `refused` `shape`.
- `select`: at most 100 ids of the id class; a longer list or a bad id and the whole `select` is ignored; ids that name no node are dropped, and an id listed twice counts once. `selections` lists every person with a connection on the canvas (View people included), their latest `select` from any of their connections (empty until one), in the order they first connected; it goes to every connection, at most one per 250 ms window (the first change opens it, and one message at its end carries all), like presence's `people`. A deleted node leaves every selection. A person's first connection and their last close change the list, so each opens the window too. A person whose last connection closed and who connects again is listed anew: after the people already there, with an empty selection.
- `saved`: at most 500 ms after an applied edit (the first unsaved edit opens the window), to every connection; none while saving is paused; when the pause ends, at once if anything is unsaved.
- `paused` `why` is `branch-moved`, `worktree-gone` or `index-dirty`; `closed` `why` is `landed` or `removed`. They are codes the page puts in plain words ("Saving paused: the canvas's branch changed. Your edits are kept here."). `closed` is followed by a close with code 1000; a later upgrade for that slug is 404.
- `reload` is sent when the document was replaced whole (an import that rewrote it, a supervisor's file the server took whole). A replace starts a new session on the open connections: `session` is the new id, every client's highest `seq` is forgotten, and the replaced document's `rev` is the old one plus one. The page does as §3's State rule says for a session that differs: it reloads over HTTP, then resends its own edits above the last `saved`, which the new session judges afresh (applied or refused aloud, never re-acked unseen).
- `ping` every 20 s; two unanswered close the connection 1001. A page message of a `t` it doesn't know is ignored.

## 6. Refusals

`refused.why` is one word; the page turns it into plain words ("That layer was deleted by Ana"). The same words answer the local route's 409 (§8).

### Refusals

| why | When |
|---|---|
| `shape` | an op or an edit malformed (an edit with no ops, an `add` with `children`, a missing required property), or a document's top, page or node shape |
| `prop` | a property not of the node's type, or a structural key: `id`, `type`, `parent`, `children`; a page property other than `name`; an override key not allowed there (`name`, `figma`, a structural key, a component's or instance's own wiring, a property its target's type doesn't have) |
| `value` | a value outside its class, a token path inside a token or naming a group, a token value not of its type, an id of the wrong form in a document |
| `missing` | `set` on a missing node or page, `move` of a missing node |
| `parent` | `add` or `move` under a missing parent or a node that holds no children, a page with a non-null parent, a node with a null one, a component inside a component |
| `exists` | `add` of an id with a different type or parent, of an id a page has, of a page with a node's id; an id twice in a document |
| `cycle` | `move` into its own subtree, an instance cycle |
| `ref` | a token, component, prop target, prop value, override target, variant or image that doesn't resolve or is of the wrong type or range |
| `limit` | over a limit (§7), deleting the last page |
| `view` | a View person's edit |

No `closed` code: after `closed` the socket is closed, and the local route answers 423.

## 7. Limits

### Limits

Each limit's name is its key in the fake's `LIMITS`; the Answer is what crossing it by one gives.

| Name | Number | Answer |
|---|---|---|
| `docBytes` | `5242880` (5 MB, `canvas.json` as written) | refused limit |
| `folderBytes` | `26214400` (25 MB, the whole folder) | refused limit |
| `nodes` | `20000` | refused limit |
| `pages` | `100` | refused limit |
| `tokens` | `1000` | refused limit |
| `tokenDepth` | `8` (segments in a token's path) | refused limit |
| `depth` | `100` (a page's children are depth 1) | refused limit |
| `overrideEntries` | `1000` (entries in one instance's overrides or one variant) | refused limit |
| `props` | `32` (per component) | refused limit |
| `variants` | `32` (per component) | refused limit |
| `tracks` | `64` (per track list) | refused value |
| `idChars` | `40` | refused value |
| `nameChars` | `200` | refused value |
| `textChars` | `10000` | refused value |
| `pathBytes` | `65536` | refused value |
| `figmaChars` | `100` | refused value |
| `propNameChars` | `40` (prop and variant names) | refused value |
| `tokenSegmentChars` | `40` | refused value |
| `pageMsgBytes` | `262144` (256 KB, a page message once joined) | close 1008 |
| `pageFrames` | `16` (frames in a page message) | close 1008 |
| `editOpsBytes` | `65536` (64 KB, an edit's `ops` as JSON) | refused limit |
| `serverMsgBytes` | `1048576` (1 MB, a server message) | split; one op over: 409 limit |
| `serverFrameBytes` | `262144` (256 KB, a server frame) | fragmented |
| `perSecond` | `30` (page messages a second per connection) | close 1008 |
| `perPerson` | `8` (connections per person per canvas) | close 1008 |
| `perCanvas` | `50` (connections per canvas) | close 1008 |
| `openCanvases` | `20` (open canvases per server) | close 1008 |
| `perServer` | `200` (canvas connections per server) | close 1008 |
| `selectIds` | `100` (ids in a `select`) | ignored |
| `refusedMemory` | `2000` (refused seqs remembered below a client's highest seq seen; a half-open link's 60 s at 30 a second is 1800) | re-acked |
| `pingMs` | `20000` | window: ping |
| `unansweredPings` | `2` | close 1001 |
| `savedMs` | `500` | window: saved |
| `selectionsMs` | `250` | window: selections |
| `imageBytes` | `4194304` (4 MB, an uploaded image) | 413 |
| `imageBodyBytes` | `6291456` (6 MB, the upload's body) | 413 |
| `localBodyBytes` | `5242880` (5 MB, the local route's body) | 413 |
| `importBodyBytes` | `52428800` (50 MB, the import's body) | 413 |
| `byChars` | `64` (the local route's `by`) | 400 |
| `noteAnchorChars` | `64` (a pin's node anchor) | not an anchor |

- **refused limit** and **refused value**: an edit that crosses it is refused with that code (409 with it on the local route), and a stored document that crosses it breaks the `limits` or `classes` rule (`id-form` and `tokens` for ids and token segments). A limit that is a class bound (`tracks`, `idChars`, `nameChars`, `textChars`, `pathBytes`, `figmaChars`, `propNameChars`, `tokenSegmentChars`) answers `value` where a value of its class crosses it; where the over-long string is an op's own `id`, an `add`'s `node.id` or a `token` op's `path`, the op is malformed (`shape`), and a `set` whose path names a prop or variant over 40 characters names no property (`prop`). A page can send a path only as long as fits its 64 KB edit with the op around it (`editOpsBytes` is judged first); longer ones come by the local route or import. `editOpsBytes` binds a page's edit only; a local apply is bound by its body. `folderBytes` on the image route is 413.
- **close 1008**: the page's message is checked on each frame header before its payload is read; a 17th frame or a 31st message in a second (counting each data message and each ping frame) closes the connection at once. Messages are counted as the server reads them, so the time it stood still (from 50 ms up) is added to what each connection may send, that many seconds at `perSecond`, for as long as the stall lasted and a second more, each stall on its own, and at most 60 s of a stall counted (kit-657). Connections are counted from the handshake: one over is accepted, then closed 1008 before `welcome`, so the page reads the code. A local apply is not a connection and counts toward no connection limit.
- **split; one op over: 409 limit**: a local apply whose change passes 1 MB is sent as several `ops` messages (§8); a single op whose `ops` message alone would pass 1 MB refuses the whole apply with `limit`. **fragmented**: a server message over 256 KB goes in frames of at most 256 KB (§3).
- **ignored**: a `select` of 101 ids changes nothing. **re-acked**: a refused `seq` 2001 below the client's highest seq seen is forgotten, so resent it is re-acked (when at or below the highest applied). **window**: a `ping` every 20000 ms, `saved` within 500 ms, one `selections` per 250 ms (§5). **close 1001**: two pings unanswered.
- **413**: judged from `Content-Length` before the body is read, and from what is read. **400**: a local request whose `by` is not 1 to 64 of `[A-Za-z0-9._-]`. **not an anchor**: `anchorProblem` refuses it (§10).

## 8. HTTP routes

All on the dashboard server. The GETs are guarded as the dashboard's other data GETs are (its host check and the relay mark refused, 403); the POSTs other than the local route as its owner-action POSTs are: the host check, a same-origin `Origin` (exactly `http://<Host>`; absent or another is 403), no relay mark, the person headers by presence@1 §4 (403), level `full` (View 403), `Content-Type: application/json` (415). So a View person gets the GETs only.

### Routes

| Key | Method and path | Fake |
|---|---|---|
| `doc` | `GET /api/canvas/doc` | yes |
| `image-post` | `POST /api/canvas/image` | yes |
| `image-get` | `GET /api/canvas/image/<slug>/<file>` | yes |
| `local` | `POST /api/canvas/local` | yes |
| `import` | `POST /api/canvas/import` | yes |
| `export` | `GET /api/canvas/export` | yes |
| `edit` | `POST /api/canvas/edit` | no |

### HTTP bodies

| Kind | Shape |
|---|---|
| `doc-response` | `{ "session", "rev", "doc", "repo": { "name", "public" } }`: `session` 16 of `[0-9a-z]` or null, `rev` equal to `doc.rev`, `doc` a valid document, `repo.name` `"<owner>/<repo>"` or null, `repo.public` true, false or null (null when `name` is) |
| `image-request` | `{ "name", "data" }`: `name` 1 to 200 characters of the `name` class (§2: no control character but tab, line feed and carriage return), `data` base64 of at most 4 MB of image |
| `image-response` | `{ "src" }`: `images/<16 hex>.<ext>` |
| `local-request` | `{ "by", "via", "ops" }`: `by` 1 to 64 of `[A-Za-z0-9._-]`, `via` `apply` or `take`, `ops` an array |
| `local-response` | `{ "rev", "edits", "saved" }`: `edits` the number of `ops` messages sent (at least 1), `saved` a bool |
| `export-response` | `{ "target", "rev", "tree", "files", "report" }`: `target` `web`, `tokens` or `spec`; `rev` the document's; `tree` 40 lower-case hex or null; `files` the target's files in §11's order, each `{ "name", "text" }`; `report` §11's `{ "loose", "cut", "images" }` |
| `error-response` | `{ "why" }`: a refusal code (§6), `no-session` or `closed`; on the local route's 409, also `paused` or `commit` (kit-657); on the export route, `target` (400) or `limit` (413); on the doc and export routes' 503, `held` or `kept` (kit-1848) |

- **`GET /api/canvas/doc?slug=`** → `{ "session", "rev", "doc", "repo": { "name": "<owner/repo>" or null, "public": true, false or null } }` for a canvas open for editing (`session` the open one, or the id the next will use, §3). `repo.name` is origin's `owner/repo`; `public` from `gh repo view --json visibility`, cached for the session, null when that fails or there is no GitHub remote, which the editor's bar shows as "may be public". With `&at=main`, the canvas as main has it, for any canvas on main (open for editing or not), `session` null. Guards: the host check and the relay mark (403). A slug neither open nor on main: 404. Without `at`, only a canvas open for editing is served: a slug only on main is 404 there and served with `at=main`. After the 404, a canvas whose worktree is off its own branch and that no session holds is 503 (kit-657).
  - **Never an older copy without a word** (kit-1848). Without `at`, a canvas whose newest edits this dashboard can't read is refused, never answered with its worktree's file, which may be behind them: 503 `{ "why": "held" }` while another dashboard has it open (a live process other than a canvas command holds `run/canvas/<slug>.lock`, and this dashboard has no session of it), and 503 `{ "why": "kept" }` while edits a stopped dashboard kept (`run/canvas/<slug>.held`) can't be taken, unreadable or not a valid document. Both are judged before the 404 and the bare 503 above, `held` first; a slug `land` closed is 404 all the same. Kept edits that can be read are taken, and served. A canvas nobody holds, with nothing kept, is served from its worktree's file. The editor page says which in plain words and asks again every 5 s, so it shows the canvas once its edits can be read; while it waits, no answer, and the gateway's 502 or 504 for a dashboard that is restarting, are asked again too. The viewer opens such a canvas at the editor page, never at main's copy. The fake has no other dashboard and keeps no edits, so it never answers either.
- **`POST /api/canvas/image?slug=`**: the owner-action guards (403, 415). Then a slug `land` closed 423, any other slug not open for editing 404: the 423 is judged first. The body `{ "name", "data" }` (base64): the image at most 4 MB, the body at most 6 MB (413, judged from `Content-Length` before reading and from what is read); sniffed by its first bytes as PNG, JPEG, WebP or GIF (anything else, SVG included, 415); saved as `images/<first 16 hex of SHA-256>.<ext>` → `{ "src" }`, so the same bytes twice give the same `src`; 413 when the folder would pass 25 MB; 400 for bad JSON, keys or base64, and for a `name` that is empty or not of the `name` class (§2), so a control character in it is 400. The page then adds an `image` node naming it. Statuses in order, past the guards: 413 from `Content-Length`, then 413 from what is read, 423, 404, 400, 413 for an image over 4 MB, 415 by its first bytes, 413 for the folder, then 200.
- **`GET /api/canvas/image/<slug>/<file>`**: the host check and the relay mark (403); `<slug>` by the slug rule and `<file>` exactly `[0-9a-f]{16}\.(png|jpg|webp|gif)`, else 404: nothing from the URL is joined to a path unless it matches. Served from the canvas's folder on its branch while it is open for editing, else from main's, else 404; its type from its extension (`image/png`, `image/jpeg`, `image/webp`, `image/gif`), with `X-Content-Type-Options: nosniff`.
- **`POST /api/canvas/local?slug=`**, the supervisor's route, which browsers can't reach: past the host check (403), it refuses any `Origin`, `Sec-Fetch-Site`, `x-devteam-relay`, `x-devteam-person` or `x-devteam-level` (403), and requires `x-devteam-canvas-token` equal to the token in `run/canvas-token` (mode 600, made by the dashboard at start; the fake's `token`), else 403; the body at most 5 MB (413). The body is `{ "by", "via": "apply"|"take", "ops": [ … ] }`, `by` the CLI's session name (`supervisor`, `plan-checkout`, a ticket id), shown as claimed.
  - **It goes only to an open session.** With no session open, the answer is 503 `{ "why": "no-session" }` and nothing changes; the CLI then applies the ops to the file under the lock (`run/canvas/<slug>.lock`, which an open session holds), and a 503 after it lost a race to a closing session sends it there too.
  - **One judgement, then one change.** The ops are judged as one edit (§4). Refused, nothing changes, no `ops` is sent, and the answer is 409 `{ "why": <refusal code> }`. Applied, the document changes once, and the change is sent as consecutive `ops` messages, each a run of the ops in order whose message fits 1 MB, each raising `rev` by one, all sent before any other edit is taken, with `by` `{ "id": by, "name": by, "via" }` and `ack` null. A single op whose `ops` message alone would pass 1 MB refuses the whole apply with `limit`. Each run is as long as fits: an op starts a new message only when adding it would pass 1 MB, so the ops alone fix `edits` and every `rev`.
  - **The answer waits for the disk.** The session writes at once for a local apply, and answers 200 `{ "rev", "edits": <messages sent>, "saved": true }` once the write covering `rev` is done (and `saved` is sent). While saving is paused it answers at once with `"saved": false`, and `canvas take` keeps its copy until a later `canvas show` reports a saved `rev` at or above it. A restart after a local apply answered `saved: true` keeps that apply.
  - **Statuses in order**: the guards (the host, the forbidden headers, the token: 403; the body: 413), then a slug `land` closed 423 `{ "why": "closed" }`, then any other slug not open for editing 404, then no session 503, then the body (400 for bad JSON or keys), then 409 or 200. A local apply is not a connection and counts toward no connection limit.
  - **The CLI's own body** (kit-657): `{ "by", "do" }`, `by` as above and `do` one of `show`, `save`, `land`, no other key. These bodies and their answers are described here, not as kinds of their own (§8's HTTP bodies are the apply's). The statuses are those above, but for one: while the canvas's session is open, this body passes the 423 of a canvas marked landed, so that `land`, sent after the mark, reaches it; with no session open it is 423 as any other.
    - `show` answers 200 `{ "session", "rev", "saved", "paused", "commit", "people", "doc" }`: `session` the open id, `rev` the session's, `saved` the highest rev on disk (an integer), `paused` `{ "why" }` or null, `commit` `{ "head", "rev", "pushed", "error" }` (the last commit made: `head` a commit sha or null, `rev` its rev or null, `pushed` a bool or null, `error` a line of text or null), `people` as `selections`' (§5), `doc` the session's document.
    - `save` writes and commits what the session holds, and holds its pushes for 3 minutes. `land` does the same, then sends `closed` `landed` and closes every connection 1000; on a canvas not marked landed it is 400. Each answers 200 `{ "rev", "saved": true, "head" }` (`head` the branch's commit sha after it), or 409 `{ "why": "paused" }` (saving is paused) or `{ "why": "commit" }` (the commit failed).
    - The fake doesn't serve this body: it answers 400.
  - **The proof in place of the token** (kit-658). The CLI never sends the token. Every hex here is lower case, and a header or field of other case or length is refused. First a hello: the request carries `x-devteam-canvas-hello`, 64 hex characters of its own (no token, no proof), and the dashboard answers 200 `{ "nonce", "proof" }` with no body read: `nonce` 64 hex characters of its own, kept for one request within 30 s (at most 256 kept, the oldest dropped first), and `proof` the hex HMAC-SHA256, keyed by the token's 64 hex characters, of `devteam canvas dashboard`, the CLI's hex and `nonce`, joined by line feeds. The CLI checks `proof` and, if it doesn't hold, sends that listener nothing more. Then the request carries `x-devteam-canvas-proof`: `<nonce>.<hex HMAC of devteam canvas cli, nonce, the slug, and the body's hex sha256, joined by line feeds>`, the slug being the `slug` query value as decoded (a slug of the canvas form needs no encoding, so the CLI sends it as is). The guards before it (the 503 with no canvas module, a forbidden header, and a request carrying other than exactly one of the token, a hello or a proof) answer 403 or 503 without touching the nonce. Then the nonce is used up as the proof header is read, before the body's size is judged or the body read, whether or not its HMAC holds: an unknown, used or expired one, or a header not of the form `<nonce>.<hmac>`, is 403 before the body is read. A nonce that was good (issued here, unused, under 30 s) makes the answer sealed from then on: the 413s, then a slug not of the canvas form or an HMAC that doesn't hold (403, after the body is read), then the statuses above from the 423 on, and the answer. The seal is `x-devteam-canvas-seal`, the hex HMAC of `devteam canvas answer`, the nonce, the status's decimal digits and the body's hex sha256 (an empty body's for none), joined by line feeds. The CLI takes no answer whose seal doesn't hold; since the dashboard may have acted on the request, it says it can't tell and never sends the request again. So a listener on the dashboard's recorded port that isn't the dashboard learns no token, and one that relays to the dashboard can read and drop what passes, but not change it, nor send a proof twice. The token header is still taken, for any caller that holds the token. The fake serves neither the hello nor the proof.
- **`POST /api/canvas/import?slug=`**: the owner-action guards and a 50 MB body limit (413 from `Content-Length`); the import itself (a Figma `JSON_REST_V1` body, or `{ "key" }`) is a later ticket's. The fake answers 501 within the limit.
- **`GET /api/canvas/export?slug=&target=web|tokens|spec[&at=main]`** (kit-1487 states it, kit-1496 builds it): an export (§11) of the canvas, read by View people too. The document is the one the doc route answers with: the open canvas's, or main's with `at=main`. The exporter runs in a child process with a 30 s limit, so a large canvas never blocks the dashboard, and nothing is written. 200 is an `export-response`: `tree` is the git tree id of the canvas's folder on main when the document is main's, else null. The files are text in the answer, never served as pages; the images `report.images` names come from the image route. Asks made while a child runs share it when the canvas (its slug), the document, the tree and the target are all the same. At most 4 export children run at once on a dashboard, asks that share one counted once: any more wait their turn, shared the same way, and the 30 s run from the ask, the wait in them, so one not answered by then is the 503 below. The command's form is `canvas export <slug> --web|--tokens|--spec [--out <dir>] [--at main|tree:<id>]` (kit-1496): the canvas `canvas show` finds (the open session's, its worktree's file, main's), main's with `--at main`, or the folder at a tree that is a version of it on main; the files printed, or written with `--out` into a folder absent or empty (the exporter's names alone, the report's images under `images/`); the report on stderr, after one line there naming the document used (`document: the open session's`, `document: the worktree's file, .worktrees/chore-canvas-<slug>` or `document: main's, tree <id>`); no log line. Without `--at`: refused, exit 1 with the reason on stderr and nothing printed or written, while a dashboard holds the canvas and doesn't answer, or while edits a stopped one kept (`run/canvas/<slug>.held`) are not in the worktree's file. `canvas show` and `canvas export` read the worktree's `canvas.json` as the routes do, never through a link, at the file or on the way to its folder: anything there but a plain file is refused, exit 1, with no session's document to use instead (kit-1848); the routes answer it 404.
  - **Export statuses in order**: the data GET guards (the host check, the relay mark: 403); a dashboard with no canvas module 503; a `target` missing or any other word, `swiftui` among them until it has an exporter, 400 `{ "why": "target" }`, judged before the canvas is looked for; then as the doc route: newer edits held elsewhere 503 `{ "why": "held" }` or `{ "why": "kept" }`, a slug neither open nor on main, a slug only on main asked without `at`, or an `at` other than `main` 404, a canvas whose worktree is off its own branch and that no session holds 503, a document that can't be read or isn't valid 500; an export over `EXPORT_MAX_CHARS` (§11) 413 `{ "why": "limit" }`; the child past its 30 s 503, a child that stops or answers other than an export 500; then 200. Of the refusals, only the 400, the 413 and the 503 of `held` or `kept` carry a body. Any method but GET is 404, after the owner-action guards every POST under `/api/canvas/` passes first (403, 415).
- **`POST /api/canvas/edit?slug=`** (the owner-action guards, Full only; the route form of `canvas edit`) is served as the next item says. It is not in the fake yet: the fake doesn't serve it (404).
- **`POST /api/canvas/edit?slug=`** (kit-665): the Library's Edit, the route form of `canvas edit <slug> --owner`, run as the request's person. The owner-action guards (403, 415), so Full only; any other method on the path is 404. Then, in order: the body over 1 KB 413 (from `Content-Length`, then from what is read); a body that isn't a JSON object 400 (`{}` is the body, other keys ignored); a slug missing, empty, over 64 characters or not of the slug rule 404, before anything runs; an edit of the same slug already running 409 `{ "why": "busy" }` (different slugs run side by side); then `canvas edit` (120 s). Afterwards, the canvas open for editing (its `chore-canvas-<slug>` worktree there and not marked landed), whatever `canvas edit` said (open already, a failed push after the worktree was made): 200 `{ "ok": true, "at": "chore-canvas-<slug>" }`. Else `{ "why", "words" }`, `words` plain words naming no command, branch or commit (`canvas edit`'s own words go to the dashboard's log): a canvas marked landed, its worktree still there, 409 `waiting`; no canvas on main 404 `none`, "This canvas isn't on main any more."; its branch unmerged, a PR open, or landed and waiting 409 `waiting`, "This canvas is waiting to land. It can be edited again once it is on main."; a stale main or origin unreachable 409 `remote`, "The project's remote couldn't be reached. Try again in a minute."; anything else, the 120 s included, 409 `failed`, "This canvas couldn't be opened for editing."; `busy`'s words "Someone is opening this canvas for editing. Try again in a moment."

## 9. Presence on a canvas

Consumes `presence@1`. The canvas page reports `at` as `{ "page": "canvas", "tab": "<canvas page id>", "peek": null, "art": "<slug>@canvas", "thread": … }`, so two people on the same canvas page are the same spot and other canvas pages aren't. A cursor's anchor `k` is the node id under the pointer; over empty canvas it is `@<page id>`, with `x`, `y` as fractions of the page's content bounds (the union of its top-level nodes' rectangles plus 200 px around), which the document alone fixes, so every screen agrees whatever its zoom or pan. The fixtures `presence-here.json`, `presence-move.json` and `presence-move-empty.json` are checked with presence's own `shapeErrors` plus these rules (`shapeErrors('presence-here' | 'presence-move', …)` in the fake): `page` `canvas`, `tab` a page id, `peek` null, `art` a slug and `@canvas`; `k` a node id or `@` and a page id.

## 10. Pins

A pin on a canvas is an `artifact-notes@1` note whose anchor is `{ "node": "<id>" }` instead of a CSS selector, and whose subject names the canvas's slug. The value is 1 to 64 characters of one line of plain text (well-formed, no control characters, no line or paragraph separator). It is documented here for the kit's `anchorProblem` ticket, which accepts a `node` key by this rule of its own, leaving `ANCHOR_CAPS` and its copies alone; the log schema's `subject.anchor` is already any object. A pin on a deleted node keeps its thread and shows at the page's top-left corner, marked "on a deleted layer". The fixture `note-anchor.json` is checked by the rule (`shapeErrors('note-anchor', …)`).

## 11. Exports

Every exporter is a pure function of the document (the same document gives the same bytes), and escapes every free-text field (§2) for its target:

- HTML: text escaped as text; attribute values quoted and escaped.
- CSS: class and custom-property names built from a sanitiser (`[a-z0-9-]`, a numeric suffix on collision), never from raw names; no strings from the document in CSS but checked values.
- Swift: strings written as escaped literals (`\\`, `\"`, `\n`, and `\(` written as `\\(` so nothing interpolates); identifiers from a sanitiser (letters, digits and `_`, not starting with a digit, Swift keywords suffixed, collisions numbered).
- Markdown: names and text inside code spans whose fence is longer than any run of backticks they hold, so nothing becomes a link or HTML; what a code span can't hold safely goes in a fenced block (The spec, below).

Stated here; the exporters' tickets test them with their goldens in `test/fixtures/canvas/` (§14), `hostile.json` among their inputs.

### The exporters

`exportWeb(doc)`, `exportTokens(doc)` and `exportSpec(doc, { slug, tree })` (kit-1487 states them; kit-1488 to kit-1491 build them in `canvas.mjs`). Each returns `{ ok: true, files: [{ name, text }], report }`, or `{ ok: false, errors }`: `validate`'s list for a document that isn't valid (the file check skipped, as `staticPage`), or the cap's one entry (below). Every `text` ends with exactly one line feed.

| Exporter | Files, in order |
|---|---|
| `exportWeb` | one `<page name>.html` per page, in page order, then `canvas.css` |
| `exportTokens` | `tokens.json`, then `tokens.css` |
| `exportSpec` | `spec.md` |

### Names in an export

- **The sanitiser**: the name in lower case (`toLowerCase`), every run of characters outside `[a-z0-9]` made one `-`, a `-` at either end dropped; if nothing is left, the node's type, or `page` for a page; and an `n` put before a leading digit. So `Pay now!` is `pay-now`, `2 up` is `n2-up`, and a frame named `日本` is `frame`.
- **Taken names**: a name already taken gets the first of `-2`, `-3`, … that is free. Names are claimed in document order, the only order: for each page in order, the page's own name, then its tree depth first, children in order; then the tokens, depth first in key order. Pages, nodes and tokens claim from one set, so every name is the same every run.
- **Claims of several names**: a component claims `<name>` and `<name>-at` at its place, and a typography token its five variable names (Tokens, below) at its own. One such claim takes the first number at which every one of its names is free.
- **A token's name** is its path's segments, each sanitised (an empty one is `token`; only the first gets the `n`), joined by `-`; its variable is `--<name>`.
- **A variant's name** is sanitised and numbered among its component's variants, in key order. The `--` before it is in no other class name, since the sanitiser never leaves two `-` together.

### The report

Every export carries the same report of the canvas, whichever target was asked for: `{ "loose": [{ "id", "page", "parent" }], "cut": [{ "id", "page" }], "images": ["<file>"] }`.

- `loose`: each node whose parent is a frame or component with `layout.mode` `none`, once, where the document holds it (never once per instance), in document order: `parent` that frame or component, `page` the page id it is under. A page's own children are placed by hand too, but that is where screens sit, so they are not loose.
- `cut`: each instance the web export writes as its cut box, with the page it was cut on, each (`id`, `page`) once, in document order; and each component whose `<template>` the cap left out of a page's file, by the component's id, where the template would have been.
- `images`: the files the web export refers to, as `<16 hex>.<ext>` without `images/`, each once, in the order its pages first write them, an instance's resolved `src` among them.

**The cap**: `EXPORT_MAX_CHARS` is `16000000`, counted over all of an export's files together as JavaScript's `length` counts. Once what is written so far reaches it, every later instance is its cut box: its own element, empty, with `data-cut="true"`, as `staticPage` cuts one. A component's `<template>` (The web export, below) starts only while what is written so far is under `EXPORT_MAX_CHARS`; one not written is named in the report's `cut`. A template's text, its tags included, counts as inside instances. An export whose text outside instances passes it alone is `{ ok: false, errors: [{ rule: 'limits', code: 'limit', where, message }] }`. `tokens` and `spec` have no instance to cut, so past it they are always that.

### The web export

Each page's file is `<!doctype html>`, a generated-by comment, `staticPage`'s `<meta charset="utf-8">` and viewport line, `<link rel="stylesheet" href="canvas.css">`, the page's name (its id when empty) as the title, escaped, and `<main data-page="<page id>">` holding the page's tree. There is no script and no `style` attribute.

- **Every element is known by a pair**, (`data-in`, `data-node`). Each element a node writes carries `data-node="<node id>"` and its classes; one written inside an instance's copy also carries `data-in`, the ids of the instances it is inside, outermost first, joined by `/`. An instance's own element is not inside itself. A vector's pair is on its `<svg>`; its one `<path>` carries none. No pair appears twice in a page's document (a `<template>`'s content is not in it).
- **The order of rules** in `canvas.css`: the `:root` block of the tokens (`tokens.css`, byte for byte); the reset `*{box-sizing:border-box;margin:0;padding:0}img,svg{display:block}`, so a fixed size includes border and padding; every node's base rule in document order, components' own trees among them, instances aside; every component's variant rules; every instance's rules, its own class first. Rules of equal specificity resolve by order, so base < variant < instance, §2's resolution order.
- **A node's base rule** holds the declarations `staticPage` writes for that node: `row` and `column` as flexbox with gap, padding, `align-items`, `justify-content` and `flex-wrap`; `grid` with its tracks; `none` with its children placed at their `x`, `y`; `fill`, `hug` and fixed sizes; an ellipse's `border-radius: 50%`; an image as an `<img>` of `images/<file>`. A page's own children are placed at their `x`, `y`. A vector is an inline `<svg>` with one `<path>`, its size in its own rule and the path's `fill`, `stroke` and `stroke-width` in a CSS rule of the path's, never attributes, since `var()` is not valid there.
- **A `$ref` is always `var(--<token name>)`**, never its value. A text node whose `font` is a typography token sets `font-family`, `font-size`, `font-weight`, `line-height` and `letter-spacing`, each by that token's own variable.

**Components are classes.**

- The component's root has two: `.<component>`, only its box (layout, paint, radius, clip), the reusable part; and `.<component>-at`, after it, where the definition itself sits (position, size, opacity, visibility), written on the definition's element alone. Each descendant has one class, its base values.
- A variant is a modifier: `.<component>--<variant> .<descendant>{…}`, one rule per descendant whose declarations the variant changes, from its values as the variant resolves them (no prop default: that is an instance's).
- The component's markup is written once, while the export is under the cap (The report, above), in each page's file that holds the component or an instance of it, at any depth, as `<template data-component="<component id>">` at the end of `<main>`, in document order: the part to lift, its root with `.<component>` alone.
- An instance is a copy of the markup. Its root has the instance's own class (position, size, opacity, visibility, from its own parent's layout), `.<component>`, and `.<component>--<variant>` when it has one; each descendant has its base class. Each descendant whose declarations, from its resolved values (§2, a prop's default among them), differ from what the base and variant rules give has a rule `.<instance> .<descendant>{…}`. What sits in the markup is the resolved value too: a text, an image's `src`, a vector's `d`.
- **A descendant's rule goes by its declarations**: the ones `staticPage` writes for it in that place, from its resolved values and its parent's resolved `layout.mode`, which decides `position`, `left`, `top` and what `fill` becomes. So a variant or an override that turns a frame into a column gives each of its children whose declarations change a rule too. A nested instance's are only where it sits, as in its own class: its box is its component's class, and no such rule repeats it.
- **A descendant's rule is whole, never a diff**: a variant's (`.<component>--<variant> .<descendant>`) and an instance's (`.<instance> .<descendant>`) hold every one of those declarations. A property that an earlier rule of that descendant's own sets (its base rule, a nested instance's own class, and for an instance's rule its variant's) and they don't is set back: on a nested instance to what its component's `.<component>` gives for it, where that gives one; else `display` to `block`, any other to `revert`. A vector's path rule goes the same way. So a hidden base or nested instance shown again, or a fill taken away, comes out right. Nothing else is set back, neither the reset nor `.<component>`.
- **The root**: §2 lets no variant or override name a component's root (`ref`), so an instance's root always shows the component's own box. Were that added, a variant's rule for the root is `.<component>.<component>--<variant>{…}` and an instance's `.<instance>.<component>{…}`, in their sections.

### The tokens export

`tokens.json` is the document's `tokens` as stored, `JSON.stringify(tokens, null, 2)`: valid DTCG 2025.10 (§2). `tokens.css` is one `:root` block, the variables in the order their names are claimed; with no token it is `:root{}`. A colour is `rgb(r g b / a)`, the components times 255 rounded and `a` 1 when absent; a dimension `<n>px`; a number or a fontWeight the number; a fontFamily its system stack, `sans-serif`, `serif` or `monospace`. A typography token is five variables, in this order: `--<name>-font-family`, `--<name>-font-size`, `--<name>-font-weight`, `--<name>-line-height`, `--<name>-letter-spacing`.

### The spec

`spec.md`, for a planner to read, in this order: the slug as the title; the citation line, with `tree` "Cite a node as `canvas:<slug>@tree:<tree>#<node id>`", without it "Not on main yet: cite it once it lands"; each page's tree as a nested list (a node's id, name, type, its layout, size and paint in words, its text, and an instance's component, variant, prop values and overrides); Components, each with its props (name, type, default, the layer it sets) and variants (each layer and property changed); Tokens, each path, type and value; then the report's loose and cut nodes, in words.

**Free text in the spec** (§2's free text): one line of at most 200 characters goes in a code span, its fence longer than any run of backticks in it, with a space inside each end. Any other, one holding a line feed or carriage return or longer than that, goes in a fenced block under its list item: the fence of backticks, longer than any run in the text and at least three, every line of it (a line feed, a carriage return or the pair ends one) indented to the item's content. An empty text is the word "empty", outside any span. So nothing from the document starts a line of `spec.md` outside a fenced block the exporter opened.

### Citing a node

A ticket cites a node of one version of a canvas as `canvas:<slug>@tree:<40 hex>#<node id>`, in its `links` beside registry ids: the slug by the slug rule (§3), the tree the git tree id of the canvas's folder, the node id by §2's. Exactly `^canvas:[a-z][a-z0-9]*(-[a-z0-9]+)*@tree:[0-9a-f]{40}#[A-Za-z0-9_-]{1,40}$`. A version is a tree id, so a citation never moves.

`validate` (kit-1492 builds it) checks each citation of a ticket not yet landed against home's main, in this order:

1. Main's history can't be read (no main ref, or a shallow clone): a warning that the citation is not checked, never an error.
2. `<slug>` is not a canvas on main: an error, "`canvas <slug>` is not on main any more; cite a node of a canvas that is".
3. `<tree>` is not the folder's tree at any of the commits that changed it, newest first along main's first parents, at most 500 of them: an error, "… is not a version of `<slug>` on main"; with more than 500 and no match, a warning, "too old to check".
4. That version's `canvas.json` is not a valid document, or `<node id>` is not one of its nodes (a page id is not a node): an error, "… holds no node `<id>`".

## 12. Not defended

A process that can read `run/canvas-token` edits as any session name it claims. A listener that relays the CLI's requests to the dashboard reads what passes and can drop it (kit-658: it can't change it, nor replay it). A local process opening `/canvas` on the loopback port with no person headers is the owner (presence@1 §4). The document lives in the canvas's worktree and branch, which anyone with the repo can read.

## 13. Canvas test files

The measure counts the longest unbroken run of names `canvas A<n>:` from A1 across `test/*.test.mjs`:

```sh
n=0; while grep -qE "test\('canvas A$((n+1)):" test/*.test.mjs; do n=$((n+1)); done; echo $n
```

It counts only a `test('canvas A<n>: …` call in a test file, never a name in a contract or fixture, so A1 holds every such name to these rules. A real measured call's callee is the whole identifier `test`, in code: the grep has no word boundary, so it also counts `subtest('canvas A<n>:` and `t.test('canvas A<n>:`, and those are problems too.

**Where names live** (`measureProblems(files)`): every match of the measure's pattern in any `test/*.test.mjs` is a real call: its `test` the whole identifier, in code, outside any comment, string or template (the same scanner as the skip rule's), its quote opening the call's first argument; a match inside a comment, a string or a template is a problem wherever it is, since the grep counts it; every real call is in a `test/canvas-*.test.mjs` file; no `canvas A<n>:` appears twice; and every `test/canvas-*.test.mjs`, and every file holding a match, passes the skip rule. A1 lists `test/` to find the files, so a new one is read with no change to the test.

**The skip rule** (`skipProblems(source)`), on the source with comments removed and the insides of strings, templates and regular expressions blanked (so prose in a test name never trips it):

- `skip:` appears only as `skip: canDrive ? false : '<reason>'` (a single-quoted, non-empty reason), with `canDrive` imported by that name from `./lib/chrome.mjs` in that file, or as `skip: process.platform === 'darwin' ? false : 'not macOS'`. There is no other `skip:`, so the kit's usual `const SKIP = …; { skip: SKIP }` form is refused in canvas files: write the expression inline.
- No `.skip`, `.todo`, `todo:`, `.only` or `only:`.
- No option in shorthand: a bare `skip`, `todo` or `only` between a `{` or `,` and a `,` or `}` (`{ skip }`, `{ a, only }`, `{ ...o, todo }`), which Node's runner reads as `skip: skip`.
- No quoted keys, computed keys or bracket access with those words: a string or plain template whose text is exactly `skip`, `todo` or `only` followed by `:` or `]` is refused (`{ 'skip': true }`, `{ ['only']: true }`, `test['todo'](`).

The last rule has known false positives: a string `'skip'`, `'only'` or `'todo'` right before a `:` or `]` that isn't a key, as in `case 'skip':`, `x ? 'only' : y` or `['a', 'skip']`. In a canvas test file, reword such a line (another word, or the string built another way). The scanner reads a `/` after a value as division and after an operator as a regular expression, and ends a misread string or expression at its line's end, so a misreading costs at most one line. The shorthand rule has known false positives too: the bare word as a list item or an argument (`[a, skip, b]`, `f(a, only, b)`) or destructured (`const { skip } = o`); in a canvas test file, use another name.

## 14. The fake, the exchanges and the HTTP fixtures

`test/lib/canvas-fake.mjs` holds the rules as code and a fake server (Node built-ins only; it imports `cutName`, `ID_RE`, `CONN_RE` and `shapeErrors` from `presence-fake.mjs`, and the export route loads `canvas.mjs`'s exporters). Its tables (`TYPES`, `PROPS`, `CLASSES`, `TOKEN_TYPES`, `DOC_RULES`, `OPS`, `PAGE_KINDS`, `SERVER_KINDS`, `HTTP_KINDS`, `REFUSALS`, `ROUTES`, `LIMITS`) are this contract's tables, with §11's `EXPORT_TARGETS`, `EXPORT_MAX_CHARS` and `CITE_RE`; its functions are `docErrors`, `opErrors`, `applyEdit(doc, ops, { images, folderBytes, level, maxOpsBytes })` (§4's judgement: a new document at `rev` + 1 and `why` null, or the same document and the refusal code; `maxOpsBytes` is `editOpsBytes` by default and null for a local apply, which its body bounds instead), `resolve`, `makeSeqBook()` (§5's per-session bookkeeping: `judge(person, client, seq)` → `'new'`, `'reack'` or `{ refused: why }`, and `record(person, client, seq, why or null)`), `shapeErrors(kind, msg)` (every message and body kind, plus `note-anchor`, `presence-here`, `presence-move`), `freeTexts`, `skipProblems` and `measureProblems`.

**The fake server.** `startCanvasFake(opts) → Promise<fake>`, a `node:http` server on `127.0.0.1`, port 0, serving the `/canvas` socket and `GET /api/canvas/doc`, `GET /api/canvas/export` (`canvas.mjs`'s own exporters on its document, no child and no time limit), `POST /api/canvas/image`, `GET /api/canvas/image/…`, `POST /api/canvas/local` and `POST /api/canvas/import`'s guards and limit, enforcing §3 to §8. Options:

- `canvases`: slug → document, open for editing; `main`: slug → document, as main has it; `trees`: slug → the 40-hex tree id the export route gives main's document, else the SHA-1 of its JSON text;
- `images`: slug → `{ "<16 hex>.<ext>": Buffer }`; `folderBytes`: slug → bytes of the folder's other files;
- `repo`: `{ name, public }`, default `{ name: null, public: null }`; `ownerName`: `'Owner'`; `token`: the local route's token, default random;
- `clock`: `'real'` (default) or `'manual'`, where no timer fires and time moves only by `tick(ms)`;
- `serve(req, res)` for any other plain request.

The fake: `{ url, port, token, close(), doc(slug), rev(slug), session(slug), save(slug), pause(slug, why), resume(slug), replace(slug, doc), land(slug), remove(slug), restart(slug), stats(), tick(ms) }`. `save` sends `saved` now; `pause` and `resume` send `paused` and `resumed` and hold `saved` meanwhile; `replace` sends `reload` with a new session id and forgets every client's `seq`; `land` sends `closed` `landed`, closes with 1000 and moves the slug to main (later upgrades 404, the local route 423); `remove` sends `closed` `removed`; `restart` closes every connection on that canvas with 1012, reverts it to its last saved document and makes a new session id; a `welcome` sent while a canvas is paused carries `paused`; `stats` lists open connections `{ conn, id, slug, messages }`; `tick` moves the manual clock (the `saved` and `selections` windows, pings, the per-second count).

**The client.** `openCanvas(url, { slug, headers, origin, host, keep })`: presence's `openPresence` client (`status`, `you`, `send`, `frame`, `build`, `raw`, `messages`, `sizes`, `next`, `closed`, `close`, `destroy`, with its options' meanings), over `net`, joining continuation frames into one message. `request(url, { method, headers, body, contentLength })` over `net`, so a test can declare a length it doesn't send.

**The fixtures**, every file under `test/fixtures/canvas/` of a known kind by its name (A1 fails on any other):

- `doc-*.json` and `hostile.json`: documents, valid with the folder's `images/` (`doc-every-type.json` uses every type, every property of every type, every layout mode and token type, and holds the five-level conflict; `doc-export.json`, the exporters' one-page document, uses every type, layout mode and token type, a text whose font is a typography token, a loose node, and a component with a variant and two instances, and `ref-export.html` is its reference render; `doc-minimal.json`; `hostile.json`, §2's free text);
- `refused-*.json`: `{ "doc", "errors" }`, a document and the exact list `docErrors(doc, { images, folderBytes })` gives with the folder's `images/`, never empty (`refused-dotted-key.json`, `refused-control-text.json`);
- `msg-<kind>[-…].json`: one socket message of that page or server kind, at least one per kind;
- `presence-here[-…].json`, `presence-move[-…].json`, `note-anchor[-…].json` (§9, §10);
- `images/<16 hex>.<ext>`: an image whose name is the first 16 hex of its SHA-256, its first bytes its type's;
- `ref-<doc>.html`, `static-<doc>.html` and `golden-<target>-<doc>[-<part>].<html|css|json|md>`: text, never empty and ending with a line feed, `<doc>` a document fixture's name without `doc-` and `.json` (`every-type`, `hostile`), `<target>` `web`, `tokens` or `spec`. A `ref-` is a reference render, written by hand from the document and this contract alone, in its own style, never made by `staticPage` or an exporter; it holds no script, marks every element with its pair (§11), and asks for nothing but itself and the document's images. A `static-` is `staticPage`'s page, a `golden-` one exported file (`<part>` tells an export's files apart);
- `http-<route key>-<case>.json` and `exchange-<name>.json`, below.

**An HTTP fixture** (`http-<route key>-<case>.json`): `{ "fake": { options }, "request": { "method", "path", "headers", "body"?, "contentLength"? }, "status", "requestKind", "responseKind", "response"? }`. In `fake`, documents and images are named by fixture file: `"canvases": { "<slug>": "doc-minimal.json" }`, `"main": { … }` alike, `"trees": { "<slug>": "<40 hex>" }`, `"images": { "<slug>": ["<16 hex>.png"] }`, read from the fixtures folder (`images/`). `"requestKind"` is an `HTTP_KINDS` entry the request body holds to, or null when the request has no JSON body or is deliberately broken; `"responseKind"` is the `HTTP_KINDS` entry of the response's JSON body (a refusal's `{ "why" }` is `error-response`), or null when it has none (an image, a bare 404). `response`, when given, must equal the body exactly. In `request.headers`, the value `"$origin"` stands for the fake's own origin, `http://<Host>` (its port is known only once it listens); nothing else is a placeholder there. The fake's refusals carry no body, except the local route's `{ "why" }` (409, 423, 503) and the export route's (400, 413). `playHttp(file, { fixturesDir }) → Promise<void>` starts the fake, sends the request and checks status, kinds and body. At least one per served route, the doc route's public, private and unknown repo; a fixture for an unserved route (`edit`) expects 404 with `responseKind` null.

**An exchange** (`exchange-<name>.json`): `{ "canvas": "<doc fixture>", "slug", "images"?: [names], "steps": [ … ] }`, each step one of:

- `{ "open": "<name>", "person": "<x-devteam-person value>" or null, "level": "full"|"view" or null, "status"?: <n> }`: a connection named `<name>`; a `status` other than 101 expects the upgrade refused with it;
- `{ "as": "<name>", "send": {…} }`; `{ "as": "<name>", "close": true }`;
- `{ "local": { "by", "via", "ops" }, "status": <n>, "body"?: {…} }`: a local apply, its body checked as `local-request` unless its expected `status` is a refusal (403, 413, 400) meant to exercise a broken body, its response, when given, as `local-response` (200) or `error-response`;
- `{ "do": "save"|"pause"|"resume"|"replace"|"land"|"remove"|"restart", "arg"?: … }`; `{ "tick": <ms> }`;

each optionally with `"expect": { "<name>": [ messages ] }` and `"doc"`: a document the canvas must equal after the step. `playExchange(fake, exchange, { fixturesDir })` runs it on the manual clock; after each step every open connection's new messages must equal its `expect` list exactly, in order (a connection not named must have received nothing; pings never fall due inside an exchange), and it throws an assertion naming the step and the connection. An expected list may end with `{ "$close": <code> }`: the connection must then be closed by the server with that code. In expected messages `"$session"` matches the canvas's current session id and `"$conn:<name>"` that connection's conn; nothing else is a placeholder. Every sent and expected message holds to its kind's shape (or the same step expects a `refused` `shape` for it, or the sender's `$close` 1008, or, for a `select`, which §5 ignores whole, the step expects nothing for anyone), and every `doc` is valid. The real server's tickets replay the same files.

- **The steps' details.** An `open`'s `person` and `level` are the `x-devteam-person` and `x-devteam-level` headers, null for none (both null is the owner). A `local` step posts its body with the fake's token and `Content-Type: application/json`; a step with no `body` checks the status alone, saying nothing of the answer's body. A `do`'s `arg` is the `why` for `pause` (`branch-moved` when absent) and a document fixture's name for `replace`; the other controls take none. A connection name is opened once; one refused (a `status` other than 101) receives nothing.
- **Sessions.** `playExchange` holds every `welcome` and `reload` to §3: a `welcome` on a canvas with no open connection, and every `reload`, carries an id not seen before in the exchange (so never the session it replaces), and a step's reloads all carry the same one; any other `welcome` carries the open session's. Every received message is first held to its kind's shape (`shapeErrors`), and each connection's `conn` is its own, so a malformed `you.conn` or session fails a replay. After the last step every open connection gets a round trip and a 50 ms settle, and must then have received nothing more.
- **Writing one.** The ticks of an exchange add up to less than 20000 ms, so no ping falls due and no exchange expects one; the exchanges together cover every other message kind, every op (pages included), every refusal code, every `via` and every `paused` and `closed` why. No two windows (`saved`, `selections`) end at the same instant, since their order then is the server's to choose.
- `exchangeOptions(exchange, { fixturesDir })` gives the fake's options for an exchange (its canvas under its slug, its images, the manual clock), and `exchangeProblems(exchange, { fixturesDir })` lists every way it breaks these rules; `playExchange` refuses an exchange with any.
