#!/usr/bin/env bash
#
# 手元で API（Spring Boot）と画面（Vite）を立てる。`pnpm dev`。止めるのは Ctrl-C か、別の端末から `pnpm dev:stop`。
#
# 待受ポートと DB の接続先はこの作業場所の .env（本体は .env.example を写したもの、worktree は env-init.sh が書いたもの）。
# 立てる前に、共有の DB コンテナを起こし（起きていれば何もしない）、この作業場所の database が無ければ空で作る。
# 表は API の起動時に Flyway が作る。
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$PWD
# shellcheck source=worktree/lib.sh
. scripts/worktree/lib.sh

if [ ! -f .env ]; then
  if wt_is_linked "$ROOT"; then
    echo "dev: .env が無い。\`pnpm wt:setup\` で用意する" >&2
  else
    echo "dev: .env が無い。\`cp .env.example .env\` で用意する" >&2
  fi
  exit 1
fi
set -a
# shellcheck disable=SC1091
. ./.env
set +a
: "${SPRING_DATASOURCE_URL:?dev: .env に SPRING_DATASOURCE_URL が無い}"
db=${SPRING_DATASOURCE_URL##*/}
db=${db%%\?*}

docker compose up -d --wait db >&2
if wt_is_linked "$ROOT"; then
  wt_ensure_database "$ROOT" "$db" >&2
elif ! wt_db_exists "$db"; then
  wt_psql "CREATE DATABASE ${db}"
  echo "dev: database ${db} を作った" >&2
fi

echo "dev: 画面 http://localhost:${WEB_PORT}（API ${SERVER_PORT}・database ${db}）" >&2

# どちらかが落ちたら、もう片方も止めて抜ける。
pids=""
cleanup() {
  trap - EXIT INT TERM
  for pid in $pids; do kill "$pid" 2>/dev/null || true; done
  wait 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

SERVER_ADDRESS="${SERVER_ADDRESS:-127.0.0.1}" bash scripts/gradle.sh bootRun --quiet &
api=$!
(cd frontend && exec pnpm exec vite) &
web=$!
pids="$api $web"
# macOS の /bin/bash（3.2）には `wait -n` が無いので、片方が終わるまで見張る。
while kill -0 "$api" 2>/dev/null && kill -0 "$web" 2>/dev/null; do sleep 1; done
rc=0
for pid in $pids; do
  if ! kill -0 "$pid" 2>/dev/null; then
    wait "$pid" || rc=$?
  fi
done
exit "$rc"
