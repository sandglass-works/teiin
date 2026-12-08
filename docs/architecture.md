# 構成と選んだ理由

決定は `CLAUDE.md` と `.claude/rules/`。ここは何をどう組んだかと、その理由。

## 全体

```text
スマホのブラウザ ──> 画面（React・Vite） ──/api──> API（Spring Boot） ──> PostgreSQL
                     dev: Vite の dev サーバー           dev: Gradle の bootRun      dev・一式: compose の db
                     一式: nginx が配って /api を渡す    一式: コンテナ
```

画面と API は同じオリジン（`/api`）でつなぐ。CORS を開けず、Cookie やリンクの扱いを1つのオリジンで考えられる。

| 置き場                          | 中身                                                                 |
| ------------------------------- | -------------------------------------------------------------------- |
| `backend/`                      | API。Gradle のプロジェクト（`pnpm be <タスク>` で呼ぶ）              |
| `frontend/`                     | 画面。pnpm の workspace の1つ                                        |
| `compose.yaml`                  | 手元の PostgreSQL（`pnpm db:up`）と、一式を起こす `app` プロファイル |
| `scripts/`                      | dev サーバー・worktree・品質ゲート・サンプルの募集（`seed/`）        |
| `.claude/`・`.codex/`・`tests/` | エージェントの指示と歯止め、それを固定するテスト                     |

## API

| 項目             | 選んだもの                         | 理由                                                                                                                                                                                                      |
| ---------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 言語             | Java 25（LTS）                     | 長く使える最新の LTS。record・sealed・パターンマッチ・仮想スレッドが標準で使える                                                                                                                          |
| フレームワーク   | Spring Boot 4.2（Spring MVC）      | 公開時点の最新。仮想スレッドを有効にし、同期の書き方のまま待ちの多い処理をさばく。WebFlux は使わない（同時申込の正しさは DB で守るので、非同期にする利点が薄い）                                          |
| ビルド           | Gradle 9（Kotlin DSL）＋ toolchain | Java の版を `build.gradle.kts` で決め、手元に無ければ Gradle が取ってくる（マシンの Java の版で結果が変わらない）。ビルドのキャッシュと configuration cache で、worktree を並べたときの再ビルドを軽くする |
| DB アクセス      | `JdbcClient` ＋素の SQL            | 中心になる「申込順を一意に記録し、先頭 N 人を参加確定とみなす」は、ウィンドウ関数・一意索引・条件付き更新で書くのが素直。JPA は SQL を隠し、同時更新の正しさをコードから読み取りにくくする                |
| マイグレーション | Flyway                             | SQL のファイルをそのまま積む。専用ロールで API 起動前に流し、worktree ごとの database を揃える                                                                                                            |
| DB               | PostgreSQL 19                      | 一意索引・部分索引・`timestamptz`・ウィンドウ関数がそろう。テスト（Testcontainers）と手元（compose）で同じ版を使う                                                                                        |
| API の契約       | springdoc-openapi                  | コードから OpenAPI を出す（`/api/openapi.json`）。画面の型をここから作る（下の「画面と API のつなぎ方」）                                                                                                 |
| エラーの形       | ProblemDetail（RFC 9457）          | Spring MVC が標準で持つ形。`ApiExceptionHandler` が、拾われなかった例外も含めてすべてこれで返す                                                                                                           |
| null の扱い      | JSpecify ＋ NullAway               | Spring Framework 7 も同じ注釈で書かれている。null になりうる所を型で分け、コンパイルで落とす                                                                                                              |
| 静的検査         | Error Prone・`-Werror`             | よくある間違いをコンパイルの時点で止める。警告を残さない                                                                                                                                                  |
| 整形             | Spotless（palantir-java-format）   | 4 スペース・120 桁。手で揃えない                                                                                                                                                                          |
| テスト           | JUnit・Testcontainers              | テストのたびにまっさらな PostgreSQL を立てる。worktree を並べても互いの database に触らない。同時申込のテストを本物の DB で回せる                                                                         |

入れていないもの:

| 入れていないもの          | 理由                                                             | 入れる時機                                                      |
| ------------------------- | ---------------------------------------------------------------- | --------------------------------------------------------------- |
| Kotlin                    | 言語を混ぜると、どちらで書くかを毎回決めることになる             | 入れない                                                        |
| Spring Security           | ログインが無い。幹事用リンクと取り消しリンクの照合はアプリで行う | ログインを足すとき                                              |
| Spring Modulith・ArchUnit | 機能が1つのうちは境界を引く相手が無い                            | 機能が2つ以上になり、パッケージをまたぐ参照を止めたくなったとき |

## 申込順と繰り上がり

- 参加確定かキャンセル待ちかは保存しない。辞退していない申込を申込順（`entry.seq`）に並べ、先頭から定員までを参加確定とみなす。辞退は `withdrawn_at` を入れる1行の更新だけで、繰り上がりの処理は無い（読むたびに数え直すので、繰り上げ忘れや二重の繰り上げが起きない）。
- 申込順は、募集の行の `entry_count` を進めて取る。この更新が行のロックを確定まで持つので、同じ募集への申込は1つずつ通り、番号の順と確定の順がそろう。連番（sequence）だと、番号を先に取った申込が後から確定して、既に参加確定として見えていた申込を押し出すことがある。
- 二重送信は `(event_id, request_id)` の一意制約で募集ごとに1つにする（同じ表示名なら元の申込を返し、異なる表示名は 409 にする）。辞退は `withdrawn_at IS NULL` を条件にした更新で、何度送られても1回ぶん。
- 取り消しリンクの値（`entry.token`）は本人への応答にだけ載せ、参加表の並びには表示名しか出さない。

## 画面

| 項目   | 選んだもの                          | 理由                                                                                                            |
| ------ | ----------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 土台   | React 19 ＋ Vite 8（公式の雛形）    | 画面は SPA で足りる（検索エンジンに載せる必要が無い）。Next.js は API を Spring Boot が持つ構成では役割が重なる |
| 型     | TypeScript 7（`tsc -b`）            | 公式の雛形どおり。Go 実装で型検査が速い                                                                         |
| lint   | oxlint                              | 公式の雛形どおり。速く、React Hooks の規則も持つ                                                                |
| 見た目 | Tailwind CSS 4                      | クラスで書き、独自の CSS を増やさない                                                                           |
| テスト | Vitest ＋ Testing Library（jsdom）  | Vite と設定を共有できる                                                                                         |
| 遷移   | React Router（data mode）           | URL ごとに読み込み（loader）と送信（action）を持て、読み込み中・送信中・失敗の状態をルーターが持つ              |
| API    | openapi-fetch ＋ openapi-typescript | OpenAPI から作った型で、パス・引数・応答を検査する。実行時は薄い `fetch` の包みだけ                             |
| E2E    | Playwright                          | 手元の dev サーバーに当て、スマホの幅（390px）の Chromium で通す                                                |

## 画面と API のつなぎ方

### 型

```text
API のコード ──springdoc──> /api/openapi.json ──OpenApiSpecTests──> frontend/src/api/openapi.json ──openapi-typescript──> frontend/src/api/schema.d.ts
```

- API を変えたら `pnpm api:types` で、`openapi.json` と `schema.d.ts` を書き直してコミットする。契約の変更が PR の差分に載る。
- ずれは品質ゲートで落ちる: API と `openapi.json` は `OpenApiSpecTests`（api:check）、`openapi.json` と `schema.d.ts` は `tests/api-types.test.ts`（test）。
- 型生成はルートの `scripts/api-types.ts` で行う。openapi-typescript は TypeScript 6 の JS API で型の構文木を作る。
- 画面は `api.GET(...)` などを `call()` で包んで呼ぶ（`frontend/src/api/client.ts`）。失敗は `ApiError`（状態コードと ProblemDetail。届かなければ状態コード 0）で投げる。

### URL

| URL                       | ページ                         | 開く人                         |
| ------------------------- | ------------------------------ | ------------------------------ |
| `/`                       | 募集を作る                     | 幹事                           |
| `/events/:eventId`        | 参加表（募集リンク）           | 参加者（共有された相手も含む） |
| `/manage/:organizerToken` | 募集を直す・締める（幹事用）   | 幹事                           |
| `/entries/:entryToken`    | 自分の申込・取り消し（本人用） | 申し込んだ参加者               |

- 置き場は `frontend/src/paths.ts` の `PATHS`（ルートは `routes.tsx`、読み込みと送信は `events.ts`）。リンクは `generatePath(PATHS.event, { eventId })` で作る。
- 幹事用と本人用は、推測できないトークンだけで募集や申込を指す（募集の ID を並べない。トークンを知っていることが権限になる）。
- トークンを持つ URL を外へ漏らさないよう、`index.html` で Referrer-Policy を `no-referrer` にしている。

### エラーの見せ方

- API はエラーをすべて ProblemDetail（`application/problem+json`）で返す。`type`・`title`・`status` は必ず入る。
- 画面は `title`・`detail` をそのまま出さない（開発者向けの英語）。状態コードから3つに寄せ、アイコンと色と短い見出しで見せる（`frontend/src/failure.ts`）。

  | 種類        | いつ                                       | やり直し |
  | ----------- | ------------------------------------------ | -------- |
  | `not-found` | 画面のパスが無い・API が 404 か 410        | 出さない |
  | `offline`   | API に届かなかった                         | 出す     |
  | `broken`    | それ以外（API の 5xx・想定していない応答） | 出す     |

- ページの読み込み（loader）の失敗はルートの `ErrorPage` が受ける。送信（action）の失敗のうち入力や状態の食い違い（400・409 など）は、ルートの `ErrorPage` へ回さず、その場のフォームに出す（中身は ProblemDetail の `type` で分ける）。

## 手元の環境

- Node 24（`package.json` の `devEngines.runtime`。`pnpm install` が入れる）と pnpm（`packageManager`）。版はリポジトリが決める。
- Java は Gradle を起こすための 17 以上が1つあればよい。API を組む Java 25 は toolchain が取ってくる。
- Docker（compose の PostgreSQL と、API のテストの Testcontainers）。
- 手元の DB の volume は PostgreSQL のメジャー版ごとに分ける（`db-data-19`）。postgres のイメージは古い版のデータが残る volume では起動しないため。版を上げると空の DB で作り直し、古い volume（例: `teiin_db-data`）は人が `docker volume rm` で消す。
- 公開はしない。手元の Docker で一式を起こして試す（`docker compose --profile app up --build`）。
- サンプルの募集は `scripts/seed/sample.sql` の1本。開発では `pnpm db:seed` が、一式では compose の `seed` が同じ SQL を流す。Flyway のマイグレーションにも API のイメージにも入れない（募集の ID と取り消しリンクの値が固定で推測できるため、手元の DB にだけ流す）。いまの表に流せることは `SampleDataTests` が確かめる。

## 道具が2種類ある理由

リポジトリの道具と画面の型検査には TypeScript 7 の `tsc` を使う。lint は道具が ESLint、画面が oxlint。
ルートでは TypeScript 7 を `typescript7` の別名で入れ、`typescript` には互換パッケージ `@typescript/typescript6` を割り当てる。これで typescript-eslint、OpenAPI の型生成、走査テストは `typescript` から TypeScript 6 の JS API を読み込める。
