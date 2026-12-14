#!/usr/bin/env bash
#
# タスクの worktree を**片づける**（docs/worktree.md）。
#
#   Claude Code の WorktreeRemove フック … stdin の JSON（worktree_path）を読む。
#     ExitWorktree で消すと決めたとき・セッション終了時の片づけで走る（出力も終了コードも見られない）。
#   手で片づける・Codex … `pnpm wt:rm <パス|名前>`。
#
# 何をするか（**消すものは名前で指定する。一括削除は使わない**）:
#   1. その worktree の dev サーバー（.env の WEB_PORT・SERVER_PORT で listen していて、cwd がその worktree の中のもの）を止める
#   2. ほかにまだ中で動いているプロセス（cwd がその中）があれば、何も消さずに終わる
#   3. 変更とロックが無ければ、専用の Compose を片づけてから git worktree remove（--force なし）
#   4. worktree の登録と所有情報が一致した database を DROP DATABASE
#
# ブランチは消さない（push 済みの作業や PR の元なので）。node_modules と build はディレクトリごと消える。
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=lib.sh
. "$HERE/lib.sh"

say() { echo "wt:rm: $*" >&2; }

target=""
hook=""
if [ $# -gt 0 ]; then
  target="$1"
else
  [ -t 0 ] && {
    say "片づける worktree のパスか名前を渡す（例: pnpm wt:rm 12-some-task）"
    exit 2
  }
  hook=1
  input=$(cat)
  command -v jq >/dev/null || exit 0
  target=$(jq -r '.worktree_path // .path // empty' <<<"$input")
fi
[ -n "$target" ] || {
  say "片づける worktree のパスか名前を渡す（例: pnpm wt:rm 12-some-task）"
  exit 2
}

case "$target" in
  /* | ./* | ../*) path="$target" ;;
  *)
    if [ -d "$target" ]; then
      path="$target"
    else
      # 置き場ではなく登録から探す。探すのは呼んだ場所（$PWD）のリポジトリ。スクリプトの置き場で探すと、
      # 別のリポジトリ（テストのフィクスチャなど）から呼んだときに、このリポジトリの同名の worktree を消しに行く。
      path=$(wt_find "$target" "$PWD")
      [ -n "$path" ] || path="$(wt_home "$PWD")/$target"
    fi
    ;;
esac
[ -d "$path" ] && path="$(cd "$path" && pwd -P)"
path="${path%/}"

# 別のリポジトリの worktree を絶対パスで渡されても片づけない。
main=$(wt_main_root "$PWD") || exit 1

registered=$(git -C "$main" worktree list --porcelain | sed -n 's/^worktree //p')
printf '%s\n' "$registered" | grep -qxF "$path" || {
  say "${path} は worktree として登録されていない（\`git worktree list\` で確かめる）"
  exit 1
}
[ "$path" != "$main" ] || {
  say "${path} は本体のクローンなので片づけない"
  exit 1
}
wt_is_linked "$path" && [ "$(wt_main_root "$path")" = "$main" ] || {
  say "このリポジトリの追加の worktree と確認できないため片づけない"
  exit 1
}

# 中から流すと、呼んだシェル自身が「中で動いているプロセス」になって 2. で止まる。
# フックはどこから呼ばれても本体へ移ってから判定し、手で流したときは理由が分かるよう先に断る。
case "$(pwd -P)/" in
  "$path"/*)
    if [ -n "$hook" ]; then
      cd "$main" || exit 1
    else
      say "${path} の中からは片づけられない。本体のクローン（${main}）へ移ってから流す"
      exit 1
    fi
    ;;
esac

wt_lock_resources "$main" || exit 1
memo_reason=$(wt_check_memos "$path") || { say "$memo_reason"; exit 1; }

# 1. dev サーバー（cwd がこの worktree の中のものだけ。ポートは持ち主の証明にならない）。
bash "$HERE/../dev-stop.sh" --root "$path" >&2 || true

# 2. まだ中で動いているプロセスがあれば消さない。消すと動いている側はファイルを見失って黙って止まる。
sleep 1
busy=$(wt_busy_pids "$path" "$$") || { say "プロセスを確認できないため worktree を残した"; exit 1; }
if [ -n "$busy" ]; then
  say "${path} の中でまだプロセスが動いているので残した（PID: $(printf '%s' "$busy" | tr '\n' ' ')）。終わってからやり直す"
  exit 1
fi

# 登録は worktree と一緒に消えるので先に読む。未登録の旧 database は人の確認に委ねる。
record=$(wt_db_record "$path") || exit 1
db=""
offline=false
if [ -f "$record" ]; then
  if ! read -r db owner <"$record" || ! [[ "$db" =~ ^wt_[a-z0-9_]{1,60}$ && "$owner" =~ ^[a-f0-9]{32}$ ]]; then
    say "所有情報を読めないため worktree と database を残した"
    exit 1
  fi
  if ! remote=$(wt_db_owner "$db" 2>/dev/null); then
    if docker info >/dev/null 2>&1; then
      say "database の所有者を確認できないため worktree を残した"
      exit 1
    fi
    say "Docker の分が残った（database と専用ロールを確認できない）"
    offline=true
    db=""
  elif [ "$remote" != "teiin-worktree:$owner" ]; then
    say "所有情報が一致しない database は残す"
    db=""
  fi
elif [ -n "$(wt_configured_db "$path")" ]; then
  say "所有情報が未登録の database は残す"
fi

# 3. Git が削除を断る理由を down の前に調べる。git worktree remove 自体にも --force は付けない。
dirty=$(git -C "$path" status --porcelain --untracked-files=all --ignore-submodules=none) || exit 1
gitdir=$(git -C "$path" rev-parse --absolute-git-dir) || exit 1
if [ -n "$dirty" ] || [ -e "$gitdir/locked" ]; then
  say "${path} に未コミットの変更・追跡外のファイル・ロックのいずれかがあるので残した"
  exit 1
fi
if ! $offline; then
  if ! (cd "$path" && node "$HERE/compose.ts" remove) && docker info >/dev/null 2>&1; then
    say "Compose を片づけられなかったため worktree を残した"
    exit 1
  fi
fi
if ! git -C "$main" worktree remove "$path" >&2; then
  say "${path} に未コミットの変更か追跡外のファイルがあるので残した（database も残した）。要らないと確かめたら人が消す"
  exit 1
fi
say "${path} を消した（ブランチは残してある）"

# 4. 自分が作った database を1件だけ片づける。
if [ -n "$db" ]; then
  app_role=$(wt_db_role "$db" app) || exit 1
  migrate_role=$(wt_db_role "$db" migrate) || exit 1
  wt_psql "DROP DATABASE IF EXISTS ${db} WITH (FORCE)" >&2 || exit 1
  wt_psql "DROP ROLE IF EXISTS ${app_role}, ${migrate_role}" >&2 || exit 1
  say "database ${db} と専用ロールを消した"
fi
