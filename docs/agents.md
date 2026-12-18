# エージェントの歯止めと Codex への渡し方

Claude Code と Codex の両方で、同じ指示・skill・歯止めが効くようにしてある。決定は `CLAUDE.md`、手順は skill、ここは仕組みと理由。

## 歯止めの一覧

取り消せない操作と、全 worktree に効く操作を、2段で止める。

1. **`.claude/settings.json` の deny / ask**: 先頭一致で止める。Codex には `.codex/rules/claude-permissions.rules` に写してある。
2. **PreToolUse のフック（`.claude/hooks/`）**: コマンドを `unbash` で構文解析し、`&&` の後ろ・`$(…)` の中・`bash -c` の本文・`sudo` などの包みの中まで見て止める。先頭一致で書けない形はここが受け持つ。

| 止めるもの                                                               | 理由                                         | 置き場                                     |
| ------------------------------------------------------------------------ | -------------------------------------------- | ------------------------------------------ |
| PR のマージ（`gh pr merge`・`gh api` のマージ系）と `main` への push     | 入れてよいかの判断はエージェントから見えない | settings の deny・`checks/merge.ts`        |
| `.env*` の読み書き（雛形の `.env.example` は通す）                       | 秘密の値をエージェントの文脈に入れない       | settings の deny・`checks/secret-files.ts` |
| `git stash`・`git config` の書き込み・本体のクローンでのブランチ切り替え | 全 worktree で共有している                   | `checks/shared-git.ts`                     |
| DB コンテナ（`teiin-db`）の停止・削除、ボリュームの削除                  | 全 worktree で共有している                   | `checks/shared-db.ts`                      |
| 名前一致の `pkill` / `killall`（自分の worktree に絞れていないもの）     | 別の worktree や人の dev サーバーまで落とす  | `checks/local-cleanup.ts`                  |
| issue・リポジトリ・リリースの削除、コメントの `--delete-last`            | 取り消せない                                 | settings の deny                           |
| `gh repo edit`                                                           | public リポジトリの設定を変える              | settings の ask                            |

フックは判定できないとき（入力が壊れている・構文が解析できない）は何もせず通す。フックの故障で日常の作業が止まる方が害が大きく、最後の砦は settings の deny にある。
網羅はしていない（変数で名前を組み立てれば通る）。塞ぐのはうっかりの操作で、意図的な回避は指示書で禁じている。

もう1つ、フックは `.claude/rules/*.md` を、その `paths:` に当たるファイルを Write や Bash で触ったときにも載せる（Claude Code は Read したときにしか載せないため）。

止めずに知らせるだけのものもある。エージェントのメモリ（`~/.claude/projects/<名前>/memory/`）へ書く直前に、置き場の確かめを載せる（`notes/memory-placement.ts`）。
「覚えておいて」と言われると、メモリ機能の組み込みの指示が skill `claude-config` より先に効き、リポジトリに書くべき決まりがメモリへ入るため。
手元のパスや公開できないことはメモリが正しい置き場なので止めない。

フックは1つの Node のプロセス（`pre-tool-use.ts`）にまとめてある。Bash を呼ぶたびに判定の数だけ Node を起こさないため。
動かす Node は `devEngines.runtime` で入る `node_modules/.bin/node`（`.claude/hooks/run.sh`）。

worktree を作る・消すのは `WorktreeCreate` / `WorktreeRemove` のフックで、`scripts/worktree/create.sh` / `remove.sh` を流す（[worktree.md](worktree.md)）。

## Codex への渡し方

| Claude Code                        | Codex                                   | 渡し方                                                        |
| ---------------------------------- | --------------------------------------- | ------------------------------------------------------------- |
| `CLAUDE.md`                        | `AGENTS.md`                             | シンボリックリンク                                            |
| `.claude/skills/`                  | `.agents/skills/`                       | シンボリックリンク                                            |
| settings の Bash の deny / ask     | `.codex/rules/claude-permissions.rules` | 手で写す（漏れはテストが落とす）                              |
| settings の hooks                  | `.codex/hooks.json`                     | `.codex/hooks/claude-hooks.sh` が毎回 settings を読んで流す   |
| 道具の名前（`EnterWorktree` など） | `pnpm wt:new` など                      | `.codex/config.toml` の `developer_instructions` で読み替える |

`.codex/hooks.json` は変えない。Codex は hook の宣言が変わるたびに、人の信頼（`/hooks`）をやり直させるため。
Codex には WorktreeCreate のフックが無いので、worktree は `pnpm wt:new` で作る（Codex アプリの worktree 機能では `.env`・ポート・database が揃わない）。

## 画面確認のブラウザ（Playwright MCP）

エージェントが画面を開いて確かめるブラウザは Playwright MCP 1つで、設定はリポジトリに置いてある。

| ファイル                           | 中身                                                                                                             |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `.claude/playwright-mcp.json`      | headless（`chromium-headless-shell`）・言語と時刻帯（`ja-JP`・`Asia/Tokyo`）                                     |
| `.mcp.json` / `.codex/config.toml` | 起動コマンド（版を固定・作業ツリーの根の設定ファイルを読む・画像を会話に入れない）。同じであることはテストが見る |
| `.claude/settings.json`            | `.mcp.json` の `playwright` の承認と、プラグイン版を切る設定（二重に立てない）                                   |

- **headless に固定する**のは、MCP の既定（headed）では窓が人の作業の前面に出るため。手元のユーザー設定に頼ると、別の PC で clone したときに既定で立つ。
- 起動の前に `$HOME` へ移るのは、リポジトリの Node の版指定を MCP の起動に効かせないため。
- 目で見たいときは、その人の手元だけに `claude mcp add -s local playwright …` で headed の登録を足す（local がリポジトリの設定に勝つ。消せば戻る）。リポジトリの設定は変えない。
- 効くのは MCP が次に立ち上がったとき（新しいセッション）から。Codex がリポジトリの設定を読むのは、人がフォルダを信頼したときだけ。
- `codex exec` の sandbox の中では Chromium が起動できず、Codex が代わりに Firefox・WebKit を試して OS のクラッシュの画面を人の前に出すことがある。sandbox の中の Codex にはブラウザと HTTP サーバーを起動させず、画面確認は呼び出し元が行う（skill `delegate` と `.codex/config.toml` の指示）。

## 出し先（Claude か Codex か）

`node scripts/delegate-target.ts` が、Codex の CLI があって使用率が 80% 未満なら `codex`、それ以外は `claude` を返す。
使用率は Codex が手元に残すセッションの記録（`~/.codex/sessions/`）の、いちばん新しい `rate_limits` から読む。

## 人がやること

- Codex で、このリポジトリの hook を信頼する（Codex の `/hooks`）。`.codex/hooks.json` を変えない限り1回でよい。
- PR のレビューと、merge queue への投入（Merge when ready）。
- DB コンテナを止める・作り直すとき。
