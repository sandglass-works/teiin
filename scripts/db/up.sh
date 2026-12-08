#!/usr/bin/env bash
# DB コンテナは共有なので、どの worktree からでも本体のポートと初期化用パスワードで起こす。
set -euo pipefail
cd "$(dirname "$0")/../.."
. scripts/worktree/lib.sh
main=$(wt_main_root)
cluster_env="$main/.env"
[ -f "$cluster_env" ] || cluster_env=.env.example
exec docker compose --env-file "$cluster_env" up -d --wait db
