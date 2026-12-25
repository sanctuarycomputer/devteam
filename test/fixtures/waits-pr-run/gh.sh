#!/bin/sh
# A fake forge for the PR and run causes: every call is logged to calls.log beside it; pr view and
# run view answer from answers/pr-<n>.json and answers/run-<id>.json (none: gh fails, as for a PR it
# can't see); pr list answers from answers/pr-list-<state>.json, else an empty list; anything else
# fails.
here=$(dirname "$0")
echo "$*" >> "$here/calls.log"
# a FAIL file beside it: every view fails, as gh does when it can't reach the forge
case "$1 $2" in
  "pr view"|"run view") [ -f "$here/FAIL" ] && exit 1 ;;
esac
# a FAIL_LIST file beside it: pr list fails, so the chore facts keep their last list
[ "$1 $2" = "pr list" ] && [ -f "$here/FAIL_LIST" ] && exit 1
case "$1 $2" in
  "pr view") f="$here/answers/pr-$3.json" ;;
  "run view") f="$here/answers/run-$3.json" ;;
  "pr list")
    state=$(echo "$*" | sed -n 's/.*--state \([a-z]*\).*/\1/p')
    if [ -f "$here/answers/pr-list-$state.json" ]; then cat "$here/answers/pr-list-$state.json"; else echo "[]"; fi
    exit 0 ;;
  *) exit 1 ;;
esac
[ -f "$f" ] || exit 1
cat "$f"
