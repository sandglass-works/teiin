# teiin

定員のある集まり（フットサル・ボードゲーム会など）のための、キャンセル待ち付き参加表。

幹事が「土曜 14 時・定員 8 人」の募集リンクを作ってグループに送る。9 人目からはキャンセル待ちの順番が見え、
参加者が一人辞退すると、待ちの先頭が繰り上がる。チャットの投稿順をさかのぼって数える手間を省く。

いまは土台を敷いたところで、画面と API は最初の機能から作る。

## 試す

Docker だけで、画面・API・PostgreSQL を一式起こせる。

```sh
docker compose --profile app up --build
```

http://localhost:3000 を開く。止めるのは `Ctrl-C`、片づけるのは `docker compose --profile app down`。

起こすたびに、サンプルの募集が3つ入る（最初の状態に戻る）。

| 開くページ                                      | 見えるもの                                                                        |
| ----------------------------------------------- | --------------------------------------------------------------------------------- |
| http://localhost:3000/events/sample-full        | 定員ちょうど。8/8 で、次の申込からキャンセル待ちになる                            |
| http://localhost:3000/events/sample-waitlist    | キャンセル待ちあり。8/8 と、待ちの 3 人が申込順に並ぶ                             |
| http://localhost:3000/events/sample-promoted    | 辞退で繰り上がった後。4/4 と待ち 1 人（2 番目が辞退し、待ちの先頭が繰り上がった） |
| http://localhost:3000/entries/sample-promoted-6 | 本人用のページ。待ちの 1 番目の参加者が見るもの                                   |
| http://localhost:3000/entries/sample-promoted-1 | 本人用のページ。参加確定の参加者が辞退すると、待ちの先頭が繰り上がる              |

## 開発

| 要るもの     | 版の決まり方                                                                                                               |
| ------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Node と pnpm | `package.json` の `devEngines.runtime`（Node 24）と `packageManager`。`pnpm install` が Node を入れる                      |
| Java         | Gradle を起こす Java 17 以上が1つ（例: `brew install openjdk@25`）。API を組む Java 25 は Gradle の toolchain が取ってくる |
| Docker       | 手元の PostgreSQL と、API のテスト（Testcontainers）                                                                       |

```sh
pnpm install
cp .env.example .env
pnpm dev        # PostgreSQL を起こし、画面（http://localhost:5173）と API（8080）を立てる
pnpm dev:stop   # この作業場所の dev サーバーだけを止める
pnpm db:seed    # サンプルの募集（上の表と同じ3つ）を入れ直す。`pnpm dev` を一度立てた後に。開く先は実行結果に出る
pnpm gate       # CI と同じ品質ゲートを手元で回す（任意。画面・API・道具のテストと検査）
pnpm be check   # API だけ（Gradle の check）
pnpm api:types  # API を変えたら、画面の型（OpenAPI から作る）を書き直す
pnpm e2e        # 画面を通しで確かめる（Playwright。dev サーバーが無ければ立てる）
```

開発 API は既定で `127.0.0.1` だけで待ち受ける。別のインターフェースが必要なときは `SERVER_ADDRESS` を指定して `pnpm dev` を起動する。

並行して作業するときは、タスクごとに worktree を作る（`pnpm wt:new 12-some-task`）。
ポートと database は worktree ごとに割り当てられる（[docs/worktree.md](docs/worktree.md)）。

### 既存の PostgreSQL volume を使う

開発中の API を `pnpm dev:stop` で止め、同じ作業場所で `pnpm dev` を起動する。Compose 一式は本体のクローンで `docker compose --profile app up --build` を実行する。
どちらも最初に DB ロールを用意し、既存の募集・申込・Flyway の履歴表の所有権を移す。Flyway が残りのマイグレーションを適用してから API が起動する。旧 worktree の専用パスワードも `pnpm dev` が自動で用意する。

本体の接続設定は `.env.example` にある。`TEIIN_DB_PASSWORD` は volume の初期化に使った `teiin` ロールのパスワードに合わせる。`TEIIN_MIGRATE_PASSWORD` は Flyway とサンプル投入用、`TEIIN_APP_PASSWORD` は API 用で、それぞれ別の値を使う。以前の `SPRING_DATASOURCE_USERNAME`・`SPRING_DATASOURCE_PASSWORD` は削除してよい。

## 構成

- 画面: React 19・Vite・TypeScript・Tailwind CSS（`frontend/`）
- API: Java 25・Spring Boot 4・JdbcClient・Flyway（`backend/`）
- DB: PostgreSQL 19

選んだ理由は [docs/architecture.md](docs/architecture.md)。ドキュメントの一覧は [docs/README.md](docs/README.md)。
