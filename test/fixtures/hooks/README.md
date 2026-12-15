# hook@1 fixtures (kit-1618)

Hook definitions for `hookProblems` (devteam.mjs, the `hooks` region), as test/hooks-contract.test.mjs reads them.

- `ok/`: each file is a good hook@1 definition: `hookProblems` returns no problem.
- `bad/`: each file is a definition with exactly one thing wrong. `problems.json` maps each file's name (without `.json`) to the words of the one problem `hookProblems` names for it.

A project's hook file (milestone 2) holds the same fields as front matter, then a plain-words body: the critic's rubric or the block message.
