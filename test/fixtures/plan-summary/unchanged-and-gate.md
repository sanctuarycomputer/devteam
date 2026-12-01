# widget-12-export-button: plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use `- [ ]`.

## TL;DR

- Two build tasks and a measuring task: the export helper (T1), the button (T2), the size measurement (T3).
- `src/ui/ExportButton.tsx` gains the button; `src/lib/export.ts` is new.
- `src/ui/Toolbar.tsx` stays unchanged; it already renders any child it is given.
- `scripts/ci/check-bundle.sh` is the gate; it reads the bundle size and changes nothing.
- The button waits for `window.load` before it binds, so the test needs no timer.
- Rolls back by reverting the branch `ticket/widget-12-export-button`; the `lib@2` pin is untouched.

**Goal:** the toolbar exports the current view as CSV.

**Architecture:** one pure helper, one button.

**Tech stack:** TypeScript, React.

**Spec:** `project/tickets/widget-12-export-button/spec.md` (approved by spec-1).

## Task 1: the export helper

**Files:** `src/lib/export.ts`, `test/export.test.ts`

## Task 2: the button

**Files:** `src/ui/ExportButton.tsx`, `test/ExportButton.test.tsx`

## Task 3: measure

**Files:** none; run `scripts/ci/check-bundle.sh`.
