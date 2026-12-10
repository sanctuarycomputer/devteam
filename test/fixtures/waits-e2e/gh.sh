#!/bin/sh
# The e2e test's fake forge (test/waits-e2e.test.mjs): gh pr view <n> and gh run view <id> answer
# from answers/pr-<n>.json and answers/run-<id>.json beside it, which the test writes for each pr:
# and run: cause it generates (none: gh fails, as for a PR it can't see); gh pr list answers an
# empty list; anything else fails. Every call is logged to calls.log beside it.
here=$(dirname "$0")
echo "$*" >> "$here/calls.log"
case "$1 $2" in
  "pr view") f="$here/answers/pr-$3.json" ;;
  "run view") f="$here/answers/run-$3.json" ;;
  "pr list") echo "[]"; exit 0 ;;
  *) exit 1 ;;
esac
[ -f "$f" ] || exit 1
cat "$f"
