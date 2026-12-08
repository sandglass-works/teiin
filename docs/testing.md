# 何をどれで確かめるか

規約は文章ではなく「破ったら落ちる検査」で持ち、その検査を CI で回す（手元でも同じものを `pnpm gate` で回せる）。ここは層の分け方・ゲートの工程・手で流す確認の時機をまとめた1枚。

## テストの層

| 置き場                       | 回し方                                               | 中身                                                                                       |
| ---------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `backend/src/test/`          | `pnpm be test`（`pnpm be check` は整形と静的検査も） | API。JUnit と Testcontainers の PostgreSQL（`postgres:19-alpine`。compose の db と同じ版） |
| `frontend/src/**/*.test.tsx` | `pnpm --filter frontend test`                        | 画面の部品。Vitest・Testing Library・jsdom                                                 |
| `tests/**/*.test.ts`         | `pnpm test`                                          | 道具のロジックと走査テスト（ソースを読んで規約違反を落とすもの）                           |
| `tests/**/*.shell.test.ts`   | `pnpm test:shell`                                    | フック・worktree・ゲートのスクリプトをシェルごと起こすもの                                 |
| `frontend/e2e/*.spec.ts`     | `pnpm e2e`（品質ゲートの外。下の「手で流す確認」）   | 画面を通しで。Playwright で手元の dev サーバー（画面・API・db）に当てる                    |

- 全層 UTC で回す（手元の時刻帯で通ってしまう日時の不具合を拾う）。
- API のテストは手元の db コンテナを使わない。worktree を並べても互いの database に触らず、同時申込のテストを本物の DB で回せる。
- 道具のテストの層は拡張子だけで決める（`vitest.config.ts`）。層の無い拡張子を置くと `tests/test-layers.test.ts` が落ちる。
- 道具の走査テストのファイルの集め方は `tests/lib/sources.ts`、子プロセスの env と打ち切りは `tests/lib/child-env.ts` の1箇所に寄せる。
- 各走査テストには「空振りしていない」it（件数の下限と、陽性・陰性の見本）を置く。報告は `相対パス:行（理由）` の配列で、直し方は失敗の文に書く。

## 品質ゲート（`scripts/gate.sh`）

`main` 向けの PR とマージキューで、必須チェック `quality-gate` が全工程を回す。手元で同じ工程を確かめたいときは `pnpm gate` を回す（任意。push では回らない）。

| レーン | 工程（直列）                                    | 分けた理由                                                                                     |
| ------ | ----------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| A      | web:typecheck → web:lint → web:test → web:build | 画面                                                                                           |
| B      | api:check                                       | API。Gradle が整形・Error Prone と NullAway つきのコンパイル・テストを1回で回す。Docker が要る |
| C      | typecheck → lint → test → test:shell            | 道具                                                                                           |
| D      | lockfile → format:check                         | 誰とも競合しない                                                                               |

- 最初に Node のメジャー版を `.nvmrc` と比べ、違えば工程を起こす前に落ちる。
- 先に落ちた工程で打ち切らず、落ちた工程のログだけをまとめて出す。
- 手元だけ道具の lint と format:check に `--cache` を付ける。CI は全ファイルを見る。
- 道具のテストのワーカーは手元 4 本・CI は絞らない（手元では API のテストと同時に走るため）。
- commit の前（`.husky/pre-commit`）は lint-staged（prettier）だけ。Java の整形は `pnpm be spotlessApply`。

## 手で流す確認

| 確認              | 流す時機                                                                                      | 中身                                                                               |
| ----------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| E2E（`pnpm e2e`） | 画面の遷移・API の呼び方・エラーの返し方と見せ方・dev サーバーの立て方を触った回。PR を出す前 | dev サーバーが動いていればそれに、無ければ `pnpm dev` で立てて当て、終われば止める |

E2E を品質ゲートに入れない理由（実測: 3本で約 18 秒。API のビルド済み・ブラウザ導入済みの手元）:

- 時間そのものより、ゲートに無い前提が増える。手元の db コンテナと、この作業場所の .env のポートで dev サーバーを立てる（ゲートの他の工程は Testcontainers で閉じている）。CI では .env の用意・db の起動・ブラウザの取得が足される。
- API のテスト（Gradle）と同時に `bootRun` を走らせると同じビルドの出力を取り合うので、入れるなら api:check の後ろに直列で足すことになり、そのぶんゲートが延びる。
- いまの3本が見るもの（画面が開く・`/api` に届く・ProblemDetail・無いページ）は、それぞれ画面と API の単体のテストでも見ている。機能の E2E が増えて単体で見られないものを持ったら、時間を測り直して入れるか決める。

## 決めたこと

- **型検査は TypeScript 7.0。** typescript-eslint と走査テストは構文木を扱うために TypeScript 6 の JS API を使う。
- **push の前にゲートを回さない。** API のテストに Docker が要り、push のたびに全工程を待つことになる。同じ工程は PR とマージキューの `quality-gate` が必ず回すので、手元の `pnpm gate` は任意にした。commit の前の lint-staged は残す。
- **lint-staged は `--no-stash` で回す。** 既定では退避を `git stash` に積むが、stash は全 worktree で共有している。
- **テストのメソッド名は日本語。** Error Prone の UnicodeInCode はテストのコンパイルだけで外している。
