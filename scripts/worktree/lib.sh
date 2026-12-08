#!/usr/bin/env bash
#
# タスクごとの git worktree で、**名前から決まるもの**を1箇所で決める共通部分（docs/worktree.md）。
#
# 作る側（create.sh / setup.sh / env-init.sh）と消す側（remove.sh / prune.sh）、dev サーバーの起動と停止
# （scripts/dev.sh / dev-stop.sh）が同じ名前から同じ置き場・ブランチ・database・ポートを導けないと、
# 消し漏れ（database だけ残る）か消しすぎ（他の worktree の database や dev サーバーを落とす）になる。
#
#   wt_main_root [<作業ツリー>]   … 本体のクローン（.git を持つ方）。worktree の中からでも辿れる
#   wt_home [<作業ツリー>]        … worktree の置き場（本体の .claude/worktrees/）
#   wt_find <名前> [<作業ツリー>] … 登録済みの worktree のうち、ディレクトリ名がそれのもののパス
#   wt_is_linked <作業ツリー>     … それが（本体ではなく）追加の worktree なら 0
#   wt_parse_name <名前>          … `種類|番号|slug|ディレクトリ名`（番号の無い名前は種類 wt）
#   wt_db_name <ディレクトリ名> [<gitdir>] … 新しい worktree 専用の database 名
#   wt_slot_ports <スロット>      … そのスロットの `画面のポート API のポート`
#   wt_busy_pids <パス> [<除くPID>] … cwd がその中にあるプロセスの PID（1行1つ）
#   wt_owns <作業場所> <cwd>      … その cwd がその作業場所のものなら 0（中にある別の worktree は除く）
#
# 置き場は Claude Code の既定と同じ `<本体>/.claude/worktrees/`。.gitignore に書き、
# tsc・eslint・prettier・vitest には除外を足してある（漏れは tests/quality-gate-ignores.test.ts が落とす）。
# macOS の /bin/bash（3.2）で動くように書く（空配列の展開・連想配列を使わない）。

# DB は compose.yaml の db（コンテナ1つ）。値は手元の開発用コンテナのものだけ。本番の値をここに置かない。
WT_DB_CONTAINER="${WT_DB_CONTAINER:-teiin-db}"
WT_DB_USER="${WT_DB_USER:-teiin}"
WT_DB_HOST_PORT="${WT_DB_HOST_PORT:-5432}"

# 1つの worktree に画面と API の2つのポートを割り当てる。スロット n → 画面 5200+n・API 8100+n。
# 本体の既定（画面 5173・API 8080）とは重ならない。
WT_SLOT_FIRST="${WT_SLOT_FIRST:-1}"
WT_SLOT_LAST="${WT_SLOT_LAST:-99}"
WT_WEB_PORT_BASE="${WT_WEB_PORT_BASE:-5200}"
WT_API_PORT_BASE="${WT_API_PORT_BASE:-8100}"

# ブランチの種類（CLAUDE.md「ブランチと PR」・CI の作業ブランチ名の検査と同じ）。
WT_KINDS="feat fix chore docs refactor test"

wt_main_root() {
  local dir="${1:-$PWD}" common
  common=$(git -C "$dir" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || return 1
  dirname "$common"
}

wt_home() {
  local main
  main=$(wt_main_root "${1:-$PWD}") || return 1
  printf '%s' "${WT_HOME:-$main/.claude/worktrees}"
}

# 置き場ではなく登録（git worktree list）から探す。置き場を変えた後も、前の置き場のものを名前で片づけられる。
wt_find() {
  local name="$1" main
  main=$(wt_main_root "${2:-$PWD}") || return 1
  git -C "$main" worktree list --porcelain | sed -n 's/^worktree //p' |
    awk -v n="/$name" -v m="$main" '$0 != m && substr($0, length($0) - length(n) + 1) == n { print; exit }'
}

wt_is_linked() {
  local dir="${1:-$PWD}" gitdir common
  gitdir=$(git -C "$dir" rev-parse --path-format=absolute --git-dir 2>/dev/null) || return 1
  common=$(git -C "$dir" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || return 1
  [ "$gitdir" != "$common" ]
}

# 名前の形（EnterWorktree の name / `pnpm wt:new` の引数）:
#   12-slug / feat-12-slug / feat/12-slug → feat/12-slug（種類を書かなければ feat）
#   fix-12-slug / chore/12-slug など      → <種類>/12-slug（種類は WT_KINDS）
#   12                                    → 既存のブランチ（<種類>/12-*）を探す（slug は空）
#   それ以外（サブエージェントの自動名など） → 種類 wt・番号なし（ブランチは wt/<名前>）
# ディレクトリ名は種類を含めない `<番号>-<slug>`（同じ issue を種類違いで2つ作らないため）。
wt_parse_name() {
  # 呼び出し側の IFS に左右されない（`IFS='|' read … <<<"$(wt_parse_name …)"` では IFS がここまで効き、
  # `$WT_KINDS` が空白で分かれなくなって、種類付きの名前がすべて wt/ に落ちた）。
  local IFS=$' \t\n' raw="$1" kind="feat" rest k number slug dir
  raw=${raw#/}
  rest=$raw
  for k in $WT_KINDS; do
    case "$raw" in "$k"/* | "$k"-*)
      kind=$k
      rest=${raw#"$k"?}
      break
      ;;
    esac
  done
  number=${rest%%-*}
  case "$number" in
    '' | *[!0-9]*)
      dir=$(printf '%s' "$raw" | tr -c 'A-Za-z0-9._-' '-')
      printf 'wt|||%s\n' "$dir"
      return 0
      ;;
  esac
  slug=""
  [ "$rest" != "$number" ] && slug=${rest#*-}
  slug=$(printf '%s' "$slug" | tr 'A-Z' 'a-z' | tr -c 'a-z0-9-' '-')
  dir="$number${slug:+-$slug}"
  printf '%s|%s|%s|%s\n' "$kind" "$number" "$slug" "$dir"
}

# postgres の識別子は63バイトまで。英小文字・数字・_ だけにする（引用符なしで書けるように）。
wt_legacy_db_name() {
  local name
  name=$(printf '%s' "$1" | tr 'A-Z' 'a-z' | tr -c 'a-z0-9' '_')
  name="wt_${name}"
  printf '%s' "${name:0:63}"
}

# 読める接頭辞を残し、置換や切り詰めの前の名前（指定時は git の登録場所も）を区別する。
wt_db_name() {
  local prefix digest
  prefix=$(wt_legacy_db_name "$1") || return 1
  digest=$(printf '%s' "${2:-$1}" | git hash-object --stdin) || return 1
  printf '%s_%s' "${prefix:0:32}" "${digest:0:24}"
}

# Git 共通ディレクトリの同じ inode をロックする。fd 9 を持つシェルの終了時に OS が解放する。
# macOS には flock コマンドが無いため Perl の flock で継承した記述子をロックする。
wt_lock_resources() {
  local common
  common=$(git -C "$1" rev-parse --path-format=absolute --git-common-dir) || return 1
  exec 9>>"$common/teiin-resources.lock" || return 1
  perl -e 'flock(STDIN, 2) or die "worktree の割り当てをロックできない: $!"' <&9
}

wt_configured_db() {
  local url db
  url=$(wt_env_value "$1/.env" SPRING_DATASOURCE_URL) || return 1
  db=${url##*/}
  printf '%s' "${db%%\?*}"
}

# 移行前から同じ DB を指していた作業場所が複数あれば、人がデータを分けるまで共有しない。
wt_check_legacy_db() {
  local dir="$1" db="$2" paths path other
  paths=$(git -C "$dir" worktree list --porcelain | sed -n 's/^worktree //p') || return 1
  while IFS= read -r path; do
    [ "$path" != "$dir" ] || continue
    other=$(wt_configured_db "$path") || return 1
    if [ "$other" = "$db" ]; then
      echo "複数の作業場所が同じ旧 database を指すため使わない" >&2
      return 1
    fi
  done <<<"$paths"
}

# ロール名はクラスタ全体で共有する。旧形式の長い database 名でも63バイトに収める。
wt_db_role() {
  local db="$1" purpose="$2" suffix="" digest
  if [ "$db" != teiin ]; then
    digest=$(printf '%s' "$db" | git hash-object --stdin) || return 1
    suffix="_${digest:0:40}"
  fi
  printf 'teiin_%s%s' "$purpose" "$suffix"
}

wt_slot_ports() {
  printf '%s %s' "$((WT_WEB_PORT_BASE + $1))" "$((WT_API_PORT_BASE + $1))"
}

wt_jdbc_url() {
  printf 'jdbc:postgresql://localhost:%s/%s' "${2:-$WT_DB_HOST_PORT}" "$1"
}

# SQL を1本流す（コンテナの中の psql。手元に psql は要らない）。
# **`-i` を付けない。** 付けると呼び出し元の標準入力を読み尽くし、`while read` の中から呼ぶとループが1周で終わる。
wt_psql() {
  docker exec "$WT_DB_CONTAINER" psql -v ON_ERROR_STOP=1 -X -q -t -A -U "$WT_DB_USER" -d postgres -c "$1"
}

wt_db_exists() {
  [ "$(wt_psql "SELECT 1 FROM pg_database WHERE datname = '$1'")" = "1" ]
}

# PostgreSQL のコメントと git の worktree 登録の両方に、同じ所有情報を記録する。
wt_db_owner() {
  wt_psql "SELECT COALESCE(shobj_description(oid, 'pg_database'), '-') FROM pg_database WHERE datname = '$1'"
}

wt_db_record() {
  git -C "$1" rev-parse --path-format=absolute --git-path teiin-database
}

wt_ensure_database() (
  local dir="$1" db="$2" name gitdir record remote owner saved
  wt_lock_resources "$dir" || return 1
  gitdir=$(git -C "$dir" rev-parse --path-format=absolute --git-dir) || return 1
  record=$(wt_db_record "$dir") || return 1
  name=$(basename "$dir")
  if ! [[ "$db" =~ ^wt_[a-z0-9_]{1,60}$ ]]; then
    echo "worktree 用の database 名を確認できない" >&2
    return 1
  fi
  if [ ! -f "$record" ] && [ "$db" != "$(wt_db_name "$name" "$gitdir")" ] && [ "$db" != "$(wt_legacy_db_name "$name")" ]; then
    echo "登録と接続先が一致しないため database を使わない" >&2
    return 1
  fi
  if [ "$db" = "$(wt_legacy_db_name "$name")" ]; then
    wt_check_legacy_db "$dir" "$db" || return 1
  fi
  remote=$(wt_db_owner "$db") || return 1
  if [ -f "$record" ]; then
    read -r saved owner <"$record" && [ "$saved" = "$db" ] && [[ "$owner" =~ ^[a-f0-9]{32}$ ]] || return 1
  elif [ "$remote" = "-" ] && [ "$db" = "$(wt_legacy_db_name "$name")" ]; then
    # 既存の旧形式は接続を維持するが、自動削除できる所有物にはしない。
    return 0
  elif [ -z "$remote" ]; then
    owner=$(node -p 'require("node:crypto").randomBytes(16).toString("hex")') || return 1
    printf '%s %s\n' "$db" "$owner" >"$record.tmp" && mv "$record.tmp" "$record" || return 1
  else
    echo "既存の database の所有者を確認できないため使わない" >&2
    return 1
  fi
  if [ -z "$remote" ]; then
    wt_psql "CREATE DATABASE ${db}" && wt_psql "COMMENT ON DATABASE ${db} IS 'teiin-worktree:${owner}'"
  elif [ "$remote" != "teiin-worktree:$owner" ]; then
    echo "database の所有情報が一致しないため使わない" >&2
    return 1
  fi
)

wt_db_ready() {
  docker exec "$WT_DB_CONTAINER" pg_isready -q -U "$WT_DB_USER" >/dev/null 2>&1
}

# cwd がその worktree の中にあるプロセス（テストの実行中・push の品質ゲート・dev サーバー・開いたままの
# セッションやターミナル）。消す側が同じ判定で「使われている」を見る。
wt_busy_pids() {
  local path="$1" me="${2:-$$}"
  local listing
  listing=$(lsof -nP -d cwd -Fpn 2>/dev/null) || return 1
  awk -v p="$path" -v me="$me" '
    /^p/ { pid = substr($0, 2) }
    /^n/ { n = substr($0, 2); if ((n == p || index(n, p "/") == 1) && pid != me) print pid }' <<<"$listing" | sort -u
}

# 保管用の .gitkeep だけを除き、メモの名前は出力しない。調べられなかったときも残す。
wt_check_memos() {
  local files
  files=$(git -C "$1" ls-files --cached --others -- personal-memos/ ':(exclude)personal-memos/.gitkeep' 2>/dev/null) || {
    echo "個人メモを確認できないため残した"
    return 1
  }
  if [ -n "$files" ]; then
    echo "個人メモがあるため残した"
    return 1
  fi
}

# cwd がその作業場所のものか（dev サーバーの停止が kill してよい相手か）。
# 置き場が作業場所の中にある＝本体から見たときだけ、その中を他人として除く。
# worktree から見ると自分自身が置き場の中にあるので、置き場の中かどうかだけで判定すると自分まで他人になる。
wt_owns() {
  local root="$1" cwd="$2" home
  case "$cwd" in "$root" | "$root"/*) ;; *) return 1 ;; esac
  home=$(wt_home "$root" 2>/dev/null) || home=""
  case "$home" in
    "$root"/*) case "$cwd" in "$home" | "$home"/*) return 1 ;; esac ;;
  esac
  return 0
}

# .env から1つのキーの値を読む（数字やホスト名など、秘密でないキーだけに使う。値を出力しない呼び出し側の責任）。
wt_env_value() {
  [ -f "$1" ] || return 0
  sed -n "s/^[[:space:]]*$2=\\(.*\\)\$/\\1/p" "$1" | tail -1
}
