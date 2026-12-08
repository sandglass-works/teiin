#!/usr/bin/env bash
#
# worktree の .env を用意する。**書くだけで、値を出力しない。**
#
# なぜスクリプトが要るか:
#   .env はエージェントから読めず書けないようにしてある（.claude/settings.json の deny とフック）。
#   しかし無いと事故る: 画面と API が本体と同じポートを取り合い、API が本体の database へ繋ぎに行く。
#   この1本だけを .env の通り道にする。
#
# 何を書くか:
#   本体の .env を写し（無ければ .env.example）、画面と API の待受ポート（WEB_PORT・SERVER_PORT）は空いているもの、
#   DB の接続先（SPRING_DATASOURCE_URL）はこの worktree 専用の database に差し替える。
#   **本体の接続先の行は写さない**（写すと、ブランチで足したマイグレーションが本体の database に流れる）。
#   本体の接続資格情報を除き、API と Flyway のパスワードを worktree ごとに生成する。
#
# 安全設計:
#   1. 値を出力しない。出すのはキー名・ポート番号・database 名だけ
#   2. 既存の .env を上書きしない。足りないキーを末尾に追記するだけ（読めない＝退避も差分確認もできないファイル）
#   3. ポートを他の worktree と重ねない。範囲が埋まっていたら何もせず異常終了する（既定値へ落とさない）
set -uo pipefail

ROOT=""
DRY=false
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DRY=true ;;
    --root)
      ROOT="${2:-}"
      shift
      ;;
    *)
      echo "env:init: 知らない引数 '$1'（使えるのは --dry-run / --root <dir>）" >&2
      exit 2
      ;;
  esac
  shift
done

HERE="$(cd "$(dirname "$0")" && pwd)"
[ -n "$ROOT" ] || ROOT="$PWD"
cd "$ROOT" || exit 2
# git worktree list は実パスで返すので揃える（macOS の /tmp → /private/tmp）。
ROOT=$(pwd -P)

# shellcheck source=lib.sh
. "$HERE/lib.sh"

# 写さない行（この worktree の値に差し替える）。
OWN_LINES='^[[:space:]]*(WEB_PORT|SERVER_PORT|SPRING_DATASOURCE_(URL|USERNAME|PASSWORD)|TEIIN_(APP|MIGRATE|DB)_PASSWORD|WT_(APP|MIGRATE)_PASSWORD)='
REQUIRED="WEB_PORT SERVER_PORT SPRING_DATASOURCE_URL WT_APP_PASSWORD WT_MIGRATE_PASSWORD"

wt_is_linked "$ROOT" || {
  echo "env:init: ${ROOT} は本体のクローン。本体の .env は README の手順（cp .env.example .env）で用意する。" >&2
  exit 1
}

wt_lock_resources "$ROOT" || exit 1
if [ -L .env ]; then
  echo "env:init: .env がリンクなので設定を変更できない" >&2
  exit 1
fi
# 過去の版で作った設定も、次の初期化で所有者だけが読めるようにする。
if [ -f .env ] && [ "$DRY" = false ]; then
  chmod 600 .env || exit 1
fi

# 他の worktree が .env で持っているポート（自分は除く）。
claimed_ports() {
  local path
  git -C "$ROOT" worktree list --porcelain 2>/dev/null | sed -n 's/^worktree //p' | while IFS= read -r path; do
    [ "$path" = "$ROOT" ] && continue
    [ -f "$path/.env" ] || continue
    wt_env_value "$path/.env" WEB_PORT || exit 1
    wt_env_value "$path/.env" SERVER_PORT || exit 1
  done
}

listening() {
  lsof -nP -iTCP:"$1" -sTCP:LISTEN -t >/dev/null 2>&1
}

# 画面と API のポートを1組で選ぶ（`画面 API`）。
pick_ports() {
  local slot web api
  slot=$WT_SLOT_FIRST
  while [ "$slot" -le "$WT_SLOT_LAST" ]; do
    read -r web api <<<"$(wt_slot_ports "$slot")"
    # 片方だけ指定されていてもその値を使い、相方の割り当てとの重複も調べる。
    web=${existing_web:-$web}
    api=${existing_api:-$api}
    case "$claimed" in
      *" $web "* | *" $api "*) ;;
      *)
        if [ "$web" != "$api" ] && ! listening "$web" && ! listening "$api"; then
          printf '%s %s' "$web" "$api"
          return 0
        fi
        ;;
    esac
    slot=$((slot + 1))
  done
  return 1
}

main_root=$(wt_main_root "$ROOT")
source_file="$main_root/.env"
[ -f "$source_file" ] || source_file="$ROOT/.env.example"

db_name=$(wt_configured_db "$ROOT") || exit 1
if [ -z "$db_name" ]; then
  gitdir=$(git rev-parse --path-format=absolute --git-dir) || exit 1
  db_name=$(wt_db_name "$(basename "$ROOT")" "$gitdir") || exit 1
fi
db_port=$(wt_env_value "$source_file" DB_PORT)
url=$(wt_jdbc_url "$db_name" "${db_port:-$WT_DB_HOST_PORT}")

existing_web=$(wt_env_value .env WEB_PORT)
existing_api=$(wt_env_value .env SERVER_PORT)
claimed=$(claimed_ports | tr '\n' ' ') || { echo "env:init: 使用中のポートを調べられない" >&2; exit 1; }
claimed=" $claimed "
for port in "$existing_web" "$existing_api"; do
  [ -n "$port" ] || continue
  case "$claimed" in *" $port "*) echo "env:init: 設定済みのポートが別の作業場所と重なる" >&2; exit 1 ;; esac
done
if [ -n "$existing_web" ] && [ -n "$existing_api" ]; then
  web=$existing_web
  api=$existing_api
else
  ports=$(pick_ports) || {
    first=$(wt_slot_ports "$WT_SLOT_FIRST")
    last=$(wt_slot_ports "$WT_SLOT_LAST")
    echo "env:init: 空いているポートの組が（${first}）〜（${last}）に無い。使い終わった worktree を \`pnpm wt:rm\` で片づけてほしい。" >&2
    exit 1
  }
  read -r web api <<<"$ports"
fi
where="画面 ${web}・API ${api}・database ${db_name}"

value_of() {
  case "$1" in
    WEB_PORT) printf '%s' "$web" ;;
    SERVER_PORT) printf '%s' "$api" ;;
    SPRING_DATASOURCE_URL) printf '%s' "$url" ;;
    WT_APP_PASSWORD|WT_MIGRATE_PASSWORD) node -p 'require("node:crypto").randomBytes(32).toString("hex")' ;;
  esac
}

missing="$REQUIRED"
if [ -f .env ]; then
  missing=""
  for key in $REQUIRED; do
    [ -n "$(wt_env_value .env "$key")" ] || missing="${missing}${key} "
  done
  [ -n "$missing" ] || {
    echo "env:init: .env は揃っている（${where}）。内容は変更しない。"
    exit 0
  }
elif [ ! -f "$source_file" ]; then
  echo "env:init: 写す元（本体の .env か .env.example）が無い。" >&2
  exit 1
fi

if [ "$DRY" = true ]; then
  echo "env:init: [dry-run] .env に ${missing}を用意する（${where}）。"
  exit 0
fi

# 既存設定の補完も新規作成も、1組がそろった状態で一度に公開する。
umask 077
tmp=$(mktemp .env.env-init.XXXXXX) || exit 1
trap 'rm -f "$tmp"' EXIT
if [ -f .env ]; then
  cat .env >"$tmp" || exit 1
else
  awk -v re="$OWN_LINES" '$0 ~ re { next } { print }' "$source_file" >"$tmp" || exit 1
fi
{
  echo ""
  echo "# env-init が書いた（この worktree の待受ポートと database）"
  for key in $missing; do
    value=$(value_of "$key") && [ -n "$value" ] || exit 1
    printf '%s=%s\n' "$key" "$value" || exit 1
  done
} >>"$tmp" || exit 1
mv "$tmp" .env || exit 1
echo "env:init: .env を用意した（${where}）。"
