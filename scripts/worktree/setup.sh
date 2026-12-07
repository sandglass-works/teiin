#!/usr/bin/env bash
#
# worktree を**使える状態にする**。`pnpm wt:setup [<worktree のパス>]`。冪等。
#
#   1. `pnpm install --frozen-lockfile`（Node は package.json の devEngines.runtime で入る。husky が git のフックを用意する）
#   2. git のフック（commit 前の lint-staged）がこの worktree で動くことを確かめる
#   3. .env（env-init.sh。空いている画面と API のポートと、この worktree 専用の database）
#   4. database: DB コンテナが動いていれば、この worktree の database を空で作る（表は API の起動時に Flyway が作る）
#
# create.sh から呼ぶ。フックが走らなかった worktree（手で git worktree add した）でも、これを1回流せば同じ状態になる。
# **stdout には何も出さない**（WorktreeCreate フックは stdout を worktree のパスとして読む）。経過はすべて stderr へ。
#
# DB コンテナが止まっていても失敗にしない。API のテストは Testcontainers で自前の PostgreSQL を立てるので、
# dev サーバーを使わない作業（ドキュメント・テスト・画面の部品）は DB 無しで進められる。
# dev サーバーを立てるとき（scripts/dev.sh）に、コンテナと database を改めて揃える。
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=lib.sh
. "$HERE/lib.sh"

DIR="$(cd "${1:-$PWD}" && pwd -P)"
DIR="$(git -C "$DIR" rev-parse --show-toplevel)"

say() { echo "wt:setup: $*" >&2; }

if ! wt_is_linked "$DIR"; then
  say "${DIR} は本体のクローン（worktree ではない）。本体は README の手順で用意する。"
  exit 1
fi

say "pnpm install --frozen-lockfile（${DIR}）"
(cd "$DIR" && pnpm install --frozen-lockfile --prefer-offline) >&2

hooks=$(git -C "$DIR" rev-parse --path-format=absolute --git-path hooks 2>/dev/null || true)
hooks_path=$(git -C "$DIR" config --get core.hooksPath || true)
case "$hooks_path" in
  /*) hooks=$hooks_path ;;
  ?*) hooks="$DIR/$hooks_path" ;;
esac
if [ ! -x "$hooks/pre-commit" ]; then
  say "commit 前のフック（${hooks}/pre-commit）が無い。\`pnpm install\` で husky が用意するはず。用意できるまでコミットしない"
  exit 1
fi

bash "$HERE/env-init.sh" --root "$DIR" >&2

db=$(wt_db_name "$(basename "$DIR")")
if ! wt_db_ready; then
  say "DB コンテナ ${WT_DB_CONTAINER} が動いていないので、database ${db} は作らなかった（dev サーバーを立てるときに \`pnpm dev\` が作る）。"
  exit 0
fi
if wt_db_exists "$db"; then
  say "database ${db} はもうある"
else
  wt_psql "CREATE DATABASE ${db}" >&2
  say "database ${db} を作った（表は API の起動時に Flyway が作る）"
fi
say "できた: ${DIR}（dev サーバーは中で \`pnpm dev\`、止めるのは \`pnpm dev:stop\`）"
