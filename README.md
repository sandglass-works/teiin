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
pnpm gate       # CI と同じ品質ゲートを手元で回す（任意。画面・API・道具のテストと検査）
pnpm be check   # API だけ（Gradle の check）
pnpm api:types  # API を変えたら、画面の型（OpenAPI から作る）を書き直す
pnpm e2e        # 画面を通しで確かめる（Playwright。dev サーバーが無ければ立てる）
```

並行して作業するときは、タスクごとに worktree を作る（`pnpm wt:new 12-some-task`）。
ポートと database は worktree ごとに割り当てられる（[docs/worktree.md](docs/worktree.md)）。

## 構成

- 画面: React 19・Vite・TypeScript・Tailwind CSS（`frontend/`）
- API: Java 25・Spring Boot 4・JdbcClient・Flyway（`backend/`）
- DB: PostgreSQL 19

選んだ理由は [docs/architecture.md](docs/architecture.md)。ドキュメントの一覧は [docs/README.md](docs/README.md)。
