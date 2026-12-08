#!/usr/bin/env bash
# worktree のテストから使う操作に限り、データは位置引数のまま渡す。
set -eu
. "$(dirname "$0")/../../scripts/worktree/lib.sh"

operation=$1
shift
case "$operation" in
  wt_parse_name|wt_db_role|wt_db_name|wt_slot_ports|wt_home|wt_find|wt_owns|wt_ensure_database)
    "$operation" "$@" ;;
  read_name)
    parsed=$(wt_parse_name "$1")
    IFS='|' read -r kind number slug dir <<<"$parsed"
    echo "$kind/$number-$slug $dir" ;;
  *) exit 2 ;;
esac
