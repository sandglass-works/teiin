#!/usr/bin/env bash
#
# 手元で API（Spring Boot）と画面（Vite）を立てる。`pnpm dev`。止めるのは Ctrl-C か、別の端末から `pnpm dev:stop`。
#
# 待受ポートと DB の接続先はこの作業場所の .env（本体は .env.example を写したもの、worktree は env-init.sh が書いたもの）。
# 立てる前に、共有の DB コンテナを起こし（起きていれば何もしない）、この作業場所の database が無ければ空で作る。
# API と別のプロセスで Flyway を流してから、実行用ロールで API を起動する。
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
if wt_is_linked "$ROOT"; then
  # 旧 worktree では専用の資格情報だけを追記する。
  bash scripts/worktree/env-init.sh --root "$ROOT" >&2
fi
bash scripts/db/up.sh >&2
set -a
# shellcheck disable=SC1091
. ./.env
set +a
: "${SPRING_DATASOURCE_URL:?dev: .env に SPRING_DATASOURCE_URL が無い}"
db=${SPRING_DATASOURCE_URL##*/}
db=${db%%\?*}

if wt_is_linked "$ROOT"; then
  wt_ensure_database "$ROOT" "$db" >&2
  app_password=${WT_APP_PASSWORD:?}
  migrate_password=${WT_MIGRATE_PASSWORD:?}
else
  if ! [[ "$db" =~ ^[a-z][a-z0-9_]{0,62}$ ]]; then
    echo "dev: database 名を確認できない" >&2
    exit 1
  fi
  if ! wt_db_exists "$db"; then
    wt_psql "CREATE DATABASE ${db}"
  fi
  app_password=${TEIIN_APP_PASSWORD:-local-app}
  migrate_password=${TEIIN_MIGRATE_PASSWORD:-local-migrate}
fi
app_role=$(wt_db_role "$db" app)
migrate_role=$(wt_db_role "$db" migrate)
TEIIN_APP_ROLE="$app_role" TEIIN_APP_PASSWORD="$app_password" \
  TEIIN_MIGRATE_ROLE="$migrate_role" TEIIN_MIGRATE_PASSWORD="$migrate_password" \
  docker exec -i -e TEIIN_APP_ROLE -e TEIIN_APP_PASSWORD -e TEIIN_MIGRATE_ROLE -e TEIIN_MIGRATE_PASSWORD \
    "$WT_DB_CONTAINER" psql -Xq -U "$WT_DB_USER" -d "$db" -f - <scripts/db/prepare.sql
# 旧 .env にある初期化用の接続情報や、親から export された設定も子に引き継がせない。
unset PGPASSWORD POSTGRES_PASSWORD TEIIN_DB_PASSWORD TEIIN_APP_PASSWORD TEIIN_MIGRATE_PASSWORD WT_APP_PASSWORD WT_MIGRATE_PASSWORD
unset SPRING_DATASOURCE_USERNAME SPRING_DATASOURCE_PASSWORD SPRING_FLYWAY_USER SPRING_FLYWAY_PASSWORD SPRING_FLYWAY_URL
SPRING_PROFILES_ACTIVE=migrate TEIIN_APP_ROLE="$app_role" \
  SPRING_DATASOURCE_USERNAME="$migrate_role" SPRING_DATASOURCE_PASSWORD="$migrate_password" \
  bash scripts/gradle.sh bootRun --quiet
unset migrate_password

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

SPRING_FLYWAY_ENABLED=false SPRING_DATASOURCE_USERNAME="$app_role" SPRING_DATASOURCE_PASSWORD="$app_password" \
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
