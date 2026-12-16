# Retired tests (parity-retired@1)

The parity run (`test/split/parity.mjs`) runs the kit's tests at a commit and in the tree split from it.
A test that runs at the commit and is absent, skipped or failing in the tree is a failure. Some tests
can't run on the package as it is: they compare a component with the old page, or they check the split
tool, which nobody who installs the package has. Such a test may be **retired** here, and only on the
conditions below.

A retired test is never counted as passing. The report lists every one, and with nothing else left it
reads "clean except for N retired", never "clean" or "1:1"; it counts the split tool's own apart, as
"N about the split tool, which the package doesn't have". The owner accepts the list, or not, at the
cutover.

## The conditions

- A test may be retired only if it can't run on the package as it is. Failing, or being slow to fix, is
  not enough.
- A named test that does run on the package must cover the same behaviour, and the reviewer opens it.
  With no covering test, the test is ported or a new one is written, not retired.
- A test about the split tool alone needs no covering test. Its entry shows that it checks nothing we
  ship, and names the kit CI job where it still runs. In a file that mixes the two, only the tool's own
  tests qualify.
- The reviewer wrote neither the port nor the entry.

## An entry

One file a test file, at `test/split/ledger/retired/<path under test/>.json`, so two tickets never
share one:

```json
{
  "file": "test/a.test.mjs",
  "source_sha256": "<sha256 of the test's text at the source>",
  "authors": ["<who wrote the port>", "<who wrote the entry>"],
  "reviewer": "<who reviewed it: not one of the authors>",
  "tests": [
    { "name": "suite > test", "tree": "absent", "why": "<why it can't run on the package>",
      "covered_by": { "file": "test/b.test.mjs", "name": "<the test that runs there and covers it>" } },
    { "name": "other test", "tree": "fails", "error": "<its first error line, as the report shows it>",
      "why": "…", "split_tool": { "ships_nothing": "<what shows it checks nothing we ship>", "ci_job": "<the kit CI job where it still runs>" } }
  ]
}
```

- `file`: the test file's path; the entry's own name is that path under `test/`, plus `.json`.
- `source_sha256`: the SHA-256 of the file's text at the source when the entry was reviewed.
- `authors`: who wrote the port and the entry (a ticket id or a name); `reviewer` is not among them.
- `tests`: each test the entry retires, by its full name as the report gives it (parents joined by
  ` > `). A name is listed once; that one row covers each test the file gives that name.
  - `tree`: how it ends in the tree: `"absent"`, `"skipped"`, or `"fails"`, with `error`, its first error
    line exactly as the report's failing entry shows it (cut past 200 characters with ` …[cut]`). An
    error that holds the run's own temporary path, a port or a time changes every run, so its entry
    goes stale every run: retire such a test only when its first line is the same from run to run.
  - `why`: why it can't run on the package as it is.
  - `covered_by`, the `file` and `name` of a test that runs in the tree and covers the same behaviour;
    or `split_tool`, for a test of the split tool alone: `ships_nothing` and `ci_job`. Each test has
    exactly one of the two.

An entry is stale when it is not a plain file (a link is not), is over 256 KiB, is not JSON, or is short
of a field (an empty `authors`, `reviewer`, `name` or `why` is missing); when it holds a field the
contract doesn't name, at any level; when its `file` is not its own name; when it names one test twice,
gives `error` to a test whose `tree` isn't `"fails"`, or gives a test both or neither of `covered_by` and
`split_tool`; or when its `reviewer` is one of its `authors`, the names compared trimmed and in lower case.

Entries sit in this folder itself. Anything else in the folder (a subfolder, or a file whose name doesn't
end in `.json`) but this README, as a plain file, is stale, each with its name (a link or a folder named README.md too). When this folder, or a folder above it, is
a link, not a folder, the whole list is one stale row and no entry is read through it.

## When an entry is stale

A stale entry retires none of its tests, which stay failing, and the report lists it; a stale entry
keeps the report from being clean until it is reviewed again. An entry goes stale when:

- its test file is gone at the source, or its text has changed since the review (`source_sha256`);
- one of its tests is gone at the source, doesn't run there (skipped), or passes in the tree (even one
  that fails at the source);
- one ends in the tree another way than the entry expects (another result, or another first error);
- a test it names in `covered_by` doesn't pass in the tree.

A listed test that fails at the source still fails the report: only a test that runs at the source can
be retired. In a run with a part missing, an entry whose file or covering file a side never ran is left
unjudged, and its tests stay as the comparison found them.
