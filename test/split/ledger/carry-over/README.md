# Carry-over entries

The old dashboard pages are being rebuilt as apps. `test/apps-carry-over.test.mjs` fails a branch that
changes an old page and leaves its app behind. The pages and their apps:

| Old page, in `docs/devteam/dashboard/` | App |
|---|---|
| `index.html`, `canvas.html`, `browser.html`, `devteam-ui.js`, `devteam-ui.css` | `apps/dashboard` |
| `hub.html` | `apps/hub` |

The tree split from the kit, like the package, has none of the old pages and no `test/apps-carry-over.test.mjs` (the overlay's pages-docs area drops both); its tests are retired there. A change to `test/apps-carry-over.test.mjs` refreshes `source_sha256` in `test/split/ledger/tests/apps-carry-over.test.mjs.json` and `test/split/ledger/retired/apps-carry-over.test.mjs.json`: `test/split-pages-docs.test.mjs` P5 and P6 fail until it does.

Do one of these in the same branch:

1. **Change the app too**, in its `src/` or `public/`.
2. **Add an entry** for the open ticket that will port the change. It is a new file here, named after
   your branch (`operator/new-menu` gives `operator-new-menu.json`), and it names each page you changed:

   ```json
   { "pages": { "docs/devteam/dashboard/index.html": "abc-12-port-the-new-menu" } }
   ```

The test's message prints the file's name and content. Commit it: the test reads commits, not your
working tree.

- A change to comments or layout alone needs neither. Whitespace in a string, a regex, a CSS selector or
  between words on the page is not layout. In an app's `.tsx` file, a comment counts as a change.
- The id is the ticket's full id. The test checks its form only: this repo doesn't hold the tickets.
- An entry counts for the branch that adds it. A later change to the same page needs its own.
- Entries stay after their ticket merges, under the same name. They are the record of what was owed.

## `before.json`

The commits on main that changed an old page before this rule and have no entry in
[the page ledger](../pages/README.md). No commit can be added to it. Take one out in the branch that adds its
`test/split/ledger/pages/<commit>.json`.
