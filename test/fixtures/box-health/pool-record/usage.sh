#!/bin/sh
# A project's usage_command for test/box-health-pool-record.test.mjs: what it prints is picked by
# POOL_USAGE_MODE, and its records are for the folder POOL_USAGE_CWD.
case "$POOL_USAGE_MODE" in
  exit3) echo '{"at":"'"$POOL_USAGE_AT"'","cwd":"'"$POOL_USAGE_CWD"'","model":"claude-opus-4-7","input_tokens":777}'; exit 3 ;;
  notjson) echo 'usage: not available' ;;
  empty) ;;
  othercwd) echo '{"at":"'"$POOL_USAGE_AT"'","cwd":"/somewhere/else","model":"claude-opus-4-7","input_tokens":5}' ;;
  records)
    echo '{"at":"'"$POOL_USAGE_AT"'","cwd":"'"$POOL_USAGE_CWD"'","model":"claude-opus-4-7","input_tokens":1000,"output_tokens":200,"cache_read_tokens":5000,"cache_write_tokens":300,"usd":0.5}'
    echo ''
    echo 'a line that is not JSON'
    echo '{"at":"'"$POOL_USAGE_AT"'","cwd":"'"$POOL_USAGE_CWD"'","model":"claude-opus-4-7","input_tokens":2000,"output_tokens":100}'
    ;;
esac
