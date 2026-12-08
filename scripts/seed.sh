#!/usr/bin/env bash
#
# この作業場所の database に、サンプルの募集を入れる。`pnpm db:seed`。
#
# 入れるのは scripts/seed/sample.sql（定員ちょうど・キャンセル待ちあり・辞退で繰り上がった後の3つ）。
# 何度流しても同じ状態に戻る。表は起動前に Flyway が作るので、先に `pnpm dev` を一度立てておく。
# 一式（`docker compose --profile app up --build`）では compose の seed が同じ SQL を流すので、これは要らない。
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$PWD
# shellcheck source=worktree/lib.sh
. scripts/worktree/lib.sh

if [ ! -f .env ]; then
  if wt_is_linked "$ROOT"; then
    echo "db:seed: .env が無い。\`pnpm wt:setup\` で用意する" >&2
  else
    echo "db:seed: .env が無い。\`cp .env.example .env\` で用意する" >&2
  fi
  exit 1
fi
# shellcheck disable=SC1091
. ./.env
: "${SPRING_DATASOURCE_URL:?db:seed: .env に SPRING_DATASOURCE_URL が無い}"
db=${SPRING_DATASOURCE_URL##*/}
db=${db%%\?*}

seed_role=$(wt_db_role "$db" migrate)
seed_psql() {
  docker exec -i "$WT_DB_CONTAINER" psql -v ON_ERROR_STOP=1 -X -q -t -A -U "$seed_role" -d "$db" "$@"
}

if ! wt_db_ready || ! wt_db_exists "$db" ||
  [ "$(seed_psql -c "SELECT to_regclass('public.entry') IS NOT NULL" </dev/null)" != "t" ]; then
  echo "db:seed: database ${db} に表が無い。先に \`pnpm dev\` を一度立てる（表は API の起動時にできる）" >&2
  exit 1
fi

seed_psql --single-transaction -f - <scripts/seed/sample.sql

base="http://localhost:${WEB_PORT:-5173}/events"
cat >&2 <<EOF
db:seed: database ${db} にサンプルの募集を入れた
  定員ちょうど             ${base}/sample-full
  キャンセル待ちあり       ${base}/sample-waitlist
  辞退で繰り上がった後     ${base}/sample-promoted
EOF
