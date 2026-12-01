# widget-13-import: plan

## TL;DR

- Adds `src/lib/import.ts` and rewrites `src/lib/legacy-parse.ts` to share its reader.
- Also finishes widget-14-undo in the same pass.

**Goal:** import a CSV.

## Task 1: the importer

Files: `src/lib/import.ts`, `test/import.test.ts`
