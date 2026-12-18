/**
 * タスクごとの git worktree の作る・消す仕掛け（scripts/worktree/・scripts/dev-stop.sh・.husky/post-merge・.husky/post-rewrite）を固定する。
 *
 * **このリポジトリ自身には当てない。** 毎回、一時ディレクトリに git リポジトリと worktree を作り、cwd をそこに固定する
 * （判定を間違えたスクリプトが、テストを走らせている worktree を消すのを防ぐ）。
 * GitHub と DB には繋がない。gh と docker は偽物に差し替える。
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import {
  chmodSync,
  existsSync,
  globSync,
  mkdirSync,
  mkdtempDisposableSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, test, vi } from "vitest";
import { childEnv } from "./lib/child-env.ts";
import { REPO_ROOT } from "./lib/sources.ts";

const RUN_LIB = join(REPO_ROOT, "tests/fixtures/worktree-lib.sh");
const ENV_INIT = join(REPO_ROOT, "scripts/worktree/env-init.sh");
const REMOVE = join(REPO_ROOT, "scripts/worktree/remove.sh");
const PRUNE = join(REPO_ROOT, "scripts/worktree/prune.sh");
const DEV_STOP = join(REPO_ROOT, "scripts/dev-stop.sh");
const POST_MERGE = join(REPO_ROOT, ".husky/post-merge");
const POST_REWRITE = join(REPO_ROOT, ".husky/post-rewrite");
const NO_DB = { WT_DB_CONTAINER: "wt_fixture_container_absent" };
/** スクリプトは中で lsof（全プロセスの走査）と sleep を使うので、ほかのテストより長く待つ。 */
const SCRIPT_TIMEOUT = 20_000;
const TEST_TIMEOUT = 30_000;

/** 本体の .env に入っている想定の、出力してはいけない値（形だけ鍵に似せない）。 */
const SECRET_VALUE = "fixture-secret-must-never-be-printed";

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-C", cwd, ...args], {
    env: childEnv(),
    encoding: "utf8",
    timeout: SCRIPT_TIMEOUT,
  }).trim();
}

function lib(fn: string, ...args: string[]): string {
  return execFileSync("bash", [RUN_LIB, fn, ...args], {
    env: childEnv(),
    encoding: "utf8",
    timeout: SCRIPT_TIMEOUT,
  }).trim();
}

function inDir(cwd: string, cmd: string, args: string[], extra: Record<string, string> = {}) {
  const r = spawnSync(cmd, args, { cwd, env: childEnv(extra), encoding: "utf8", timeout: SCRIPT_TIMEOUT });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

const it = test
  .extend("root", ({ onTestFinished }) => {
    const dir = mkdtempDisposableSync(join(tmpdir(), "teiin wt-"));
    onTestFinished(() => dir.remove());
    writeFileSync(join(dir.path, "docker"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
    vi.stubEnv("PATH", `${dir.path}:${process.env.PATH}`);
    onTestFinished(() => {
      vi.unstubAllEnvs();
    });
    return realpathSync(dir.path);
  })
  .extend("repo", ({ root }) => repoWithWorktree(root));

/** 本体と、追加の worktree（feat/1-trial）を1つ作る。 */
function repoWithWorktree(root: string, name = "1-trial", branch = "feat/1-trial") {
  const main = join(root, "app");
  execFileSync("git", ["init", "-q", "-b", "main", main], { env: childEnv(), timeout: SCRIPT_TIMEOUT });
  writeFileSync(join(main, "README.md"), "x\n");
  writeFileSync(join(main, "compose.yaml"), "name: teiin\nservices: {}\n");
  mkdirSync(join(main, "personal-memos"));
  writeFileSync(join(main, "personal-memos", ".gitkeep"), "");
  writeFileSync(join(main, ".gitignore"), ".env\n.claude/worktrees/\n/personal-memos/*\n!/personal-memos/.gitkeep\n");
  git(main, "add", ".");
  git(main, "-c", "user.name=t", "-c", "user.email=t@localhost", "commit", "-q", "-m", "init");
  const wt = addWorktree(main, name, branch);
  return { main, wt };
}

function addWorktree(main: string, name: string, branch: string): string {
  const wt = join(main, ".claude", "worktrees", name);
  git(main, "worktree", "add", "-q", "-b", branch, wt);
  return wt;
}

/** 本体の .env（本体の待受ポートと database を指す行・出力してはいけない値を含む）。 */
function writeMainEnv(main: string) {
  writeFileSync(
    join(main, ".env"),
    [
      "WEB_PORT=5173",
      "SERVER_PORT=8080",
      "DB_PORT=5432",
      "SPRING_DATASOURCE_URL=jdbc:postgresql://localhost:5432/teiin",
      "SPRING_DATASOURCE_USERNAME=teiin",
      "SPRING_DATASOURCE_PASSWORD=teiin",
      `SOME_API_KEY=${SECRET_VALUE}`,
      "",
    ].join("\n"),
  );
}

const envOf = (dir: string) => readFileSync(join(dir, ".env"), "utf8");
const valueOf = (env: string, key: string) => new RegExp(`^${key}=(.*)$`, "m").exec(env)?.[1];

describe("名前から決まるもの（lib.sh）", () => {
  it("名前の形からブランチの種類・番号・ディレクトリ名を決める", () => {
    expect(lib("wt_parse_name", "12-some-task")).toBe("feat|12|some-task|12-some-task");
    expect(lib("wt_parse_name", "fix-12-bug")).toBe("fix|12|bug|12-bug");
    expect(lib("wt_parse_name", "chore/3-ci")).toBe("chore|3|ci|3-ci");
    expect(lib("wt_parse_name", "docs-4-Read-Me")).toBe("docs|4|read-me|4-read-me");
    expect(lib("wt_parse_name", "12")).toBe("feat|12||12");
    expect(lib("wt_parse_name", "agent-a1b2")).toBe("wt|||agent-a1b2");
    expect(lib("wt_parse_name", "test-runner")).toBe("wt|||test-runner");
  });

  it("呼び出し側の IFS が `|` でも、種類付きの名前を分けられる（create.sh の読み方）", () => {
    const read = (name: string) => lib("read_name", name);
    expect(read("chore-6-postgres-19")).toBe("chore/6-postgres-19 6-postgres-19");
    expect(read("fix/7-wt-kind-name")).toBe("fix/7-wt-kind-name 7-wt-kind-name");
  });

  it("create.sh は名前を分けてから読む（IFS をコマンド置換に効かせない）", () => {
    const text = readFileSync(join(REPO_ROOT, "scripts/worktree/create.sh"), "utf8");
    expect(text).not.toMatch(/^[^#\n]*IFS=[^\n]*<<<\s*"\$\(/m);
  });

  it("database 名は wt_ で始まり、英小文字・数字・_ だけで63バイトに収まる", () => {
    const name = lib("wt_db_name", `12-${"A-b".repeat(40)}`);
    expect(name).toMatch(/^wt_[a-z0-9_]+$/);
    expect(name.length).toBeLessThanOrEqual(63);
  });

  it("記号・大文字・長い共通接頭辞の違いを database 名に残す", () => {
    const names = ["Dash.name", "dash_name", "dash-name", ...["a", "b"].map((end) => "long".repeat(20) + end)];
    expect(new Set(names.map((name) => lib("wt_db_name", name))).size).toBe(names.length);
  });

  it("スロットごとのポートは本体の既定（5173・8080）と重ならない", () => {
    expect(lib("wt_slot_ports", "1")).toBe("5201 8101");
    expect(lib("wt_slot_ports", "99")).toBe("5299 8199");
  });

  it(
    "置き場は worktree の中から呼んでも本体基準で、探すのは登録から",
    ({ repo: { main, wt } }) => {
      expect(lib("wt_home", wt)).toBe(join(main, ".claude", "worktrees"));
      expect(lib("wt_find", "1-trial", main)).toBe(wt);
      expect(lib("wt_find", "9-absent", main)).toBe("");
    },
    TEST_TIMEOUT,
  );

  it(
    "wt_owns は、本体から見たときだけ置き場の中を他人として除く",
    ({ repo: { main, wt } }) => {
      const owns = (root: string, cwd: string) =>
        spawnSync("bash", [RUN_LIB, "wt_owns", root, cwd], {
          env: childEnv(),
          timeout: SCRIPT_TIMEOUT,
        }).status;
      expect(owns(main, join(main, "backend"))).toBe(0);
      expect(owns(main, join(wt, "backend"))).toBe(1);
      expect(owns(wt, join(wt, "backend"))).toBe(0);
      expect(owns(wt, main)).toBe(1);
    },
    TEST_TIMEOUT,
  );
});

describe("worktree の .env（env-init.sh）", () => {
  const init = (wt: string) => inDir(wt, "bash", [ENV_INIT, "--root", wt]);

  it(
    "本体の設定から接続資格情報を除き、専用の接続先と待受ポートを用意する",
    ({ repo: { main, wt } }) => {
      writeMainEnv(main);
      const r = init(wt);
      expect(r.status).toBe(0);
      const env = envOf(wt);
      expect(valueOf(env, "SPRING_DATASOURCE_URL")).toMatch(
        /^jdbc:postgresql:\/\/localhost:5432\/wt_1_trial_[0-9a-f]{24}$/,
      );
      expect(env).not.toContain("localhost:5432/teiin");
      expect(env).not.toMatch(/^SPRING_DATASOURCE_(USERNAME|PASSWORD)=/m);
      for (const key of ["WT_APP_PASSWORD", "WT_MIGRATE_PASSWORD"]) {
        const value = valueOf(env, key) ?? "";
        expect(value).toMatch(/^[0-9a-f]{64}$/);
        expect(r.stdout + r.stderr).not.toContain(value);
      }
      expect(env).not.toMatch(/^WEB_PORT=5173$/m);
      expect(env).not.toMatch(/^SERVER_PORT=8080$/m);
      expect(valueOf(env, "SOME_API_KEY")).toBe(SECRET_VALUE);
      expect(r.stdout + r.stderr).not.toContain(SECRET_VALUE);
      expect(r.stdout + r.stderr).not.toContain("SPRING_DATASOURCE_PASSWORD");
      const settings = join(wt, ".env");
      expect(statSync(settings).mode & 0o777).toBe(0o600);
      chmodSync(settings, 0o644);
      expect(init(wt).status).toBe(0);
      expect(statSync(settings).mode & 0o777).toBe(0o600);
      expect(envOf(wt)).toBe(env);
    },
    TEST_TIMEOUT,
  );

  it(
    "2本目の worktree は、1本目とポート・接続資格情報が重ならない",
    ({ repo: { main, wt } }) => {
      writeMainEnv(main);
      const second = addWorktree(main, "2-other", "feat/2-other");
      expect(init(wt).status).toBe(0);
      expect(init(second).status).toBe(0);
      const [a, b] = [envOf(wt), envOf(second)];
      expect(
        new Set([a, b].flatMap((env) => ["WT_APP_PASSWORD", "WT_MIGRATE_PASSWORD"].map((key) => valueOf(env, key))))
          .size,
      ).toBe(4);
      expect(valueOf(a, "WEB_PORT")).not.toBe(valueOf(b, "WEB_PORT"));
      expect(valueOf(a, "SERVER_PORT")).not.toBe(valueOf(b, "SERVER_PORT"));
      expect(valueOf(b, "SPRING_DATASOURCE_URL")).toMatch(/\/wt_2_other_[0-9a-f]{24}$/);
    },
    TEST_TIMEOUT,
  );

  it(
    "同時に初期化しても別の組を確保し、再実行で割り当てを保つ",
    async ({ root, repo: { main, wt } }) => {
      writeMainEnv(main);
      const second = addWorktree(main, "2-other", "feat/2-other");
      const bin = mkdtempSync(join(root, "teiin-port-"));
      writeFileSync(join(bin, "lsof"), "#!/bin/sh\nsleep 0.2\nexit 1\n", { mode: 0o755 });
      const run = (path: string) =>
        new Promise<number | null>((resolve, reject) => {
          const child = spawn("bash", [ENV_INIT, "--root", path], {
            cwd: path,
            env: childEnv({ PATH: `${bin}:${process.env.PATH}` }),
            timeout: SCRIPT_TIMEOUT,
          });
          child.on("error", reject);
          child.on("close", resolve);
        });
      const results = await Promise.allSettled([run(wt), run(second)]);
      for (const result of results) expect(result).toEqual({ status: "fulfilled", value: 0 });
      const original = envOf(wt);
      expect(valueOf(original, "WEB_PORT")).not.toBe(valueOf(envOf(second), "WEB_PORT"));
      expect(valueOf(original, "SERVER_PORT")).not.toBe(valueOf(envOf(second), "SERVER_PORT"));
      expect(init(wt).status).toBe(0);
      expect(envOf(wt)).toBe(original);
    },
    TEST_TIMEOUT,
  );

  it(
    "いま listen されているポートは選ばない",
    async ({ repo: { main, wt } }) => {
      writeMainEnv(main);
      await using server = createServer();
      await once(server.listen(5201, "127.0.0.1"), "listening");
      expect(init(wt).status).toBe(0);
      expect(valueOf(envOf(wt), "WEB_PORT")).not.toBe("5201");
    },
    TEST_TIMEOUT,
  );

  it(
    "範囲が埋まっていたら .env を書かずに異常終了する（既定のポートへ落とさない）",
    ({ repo: { main, wt } }) => {
      writeMainEnv(main);
      const other = addWorktree(main, "2-other", "feat/2-other");
      writeFileSync(join(other, ".env"), "WEB_PORT=5201\nSERVER_PORT=8101\n");
      const r = inDir(wt, "bash", [ENV_INIT, "--root", wt], { WT_SLOT_LAST: "1" });
      expect(r.status).not.toBe(0);
      expect(existsSync(join(wt, ".env"))).toBe(false);
    },
    TEST_TIMEOUT,
  );

  it(
    "設定を確定する前に中断しても、元の設定を残して別の作業場所から割り当てを再開できる",
    ({ root, repo: { main, wt } }) => {
      writeMainEnv(main);
      const second = addWorktree(main, "2-other", "feat/2-other");
      const bin = mkdtempSync(join(root, "teiin-port-interrupt-"));
      writeFileSync(join(bin, "mv"), '#!/bin/sh\nls -ld "$1" | cut -c 1-10\nkill -TERM "$PPID"\nexit 1\n', {
        mode: 0o755,
      });
      writeFileSync(join(wt, ".env"), "WEB_PORT=5207\n");
      const interrupted = inDir(wt, "bash", [ENV_INIT, "--root", wt], { PATH: `${bin}:${process.env.PATH}` });
      expect(interrupted.status).not.toBe(0);
      expect(interrupted.stdout).toContain("-rw-------");
      expect(globSync(".env.env-init.*", { cwd: wt })).toEqual([]);
      expect(interrupted.stdout + interrupted.stderr).not.toContain(SECRET_VALUE);
      expect(envOf(wt)).toBe("WEB_PORT=5207\n");
      expect(init(second).status).toBe(0);
      expect(init(wt).status).toBe(0);
      expect(valueOf(envOf(wt), "SERVER_PORT")).not.toBe(valueOf(envOf(second), "SERVER_PORT"));
    },
    TEST_TIMEOUT,
  );

  it("片方だけ設定済みでも、別の作業場所と重なる値は確定しない", ({ repo: { main, wt } }) => {
    writeMainEnv(main);
    const second = addWorktree(main, "2-other", "feat/2-other");
    writeFileSync(join(wt, ".env"), "WEB_PORT=5207\n");
    writeFileSync(join(second, ".env"), "WEB_PORT=5207\nSERVER_PORT=8107\n");
    expect(init(wt).status).not.toBe(0);
    expect(envOf(wt)).toBe("WEB_PORT=5207\n");
  });

  it(
    "既にある .env は上書きせず、足りないキーだけを足す",
    ({ repo: { main, wt } }) => {
      writeMainEnv(main);
      writeFileSync(join(wt, ".env"), "WEB_PORT=5207\nMY_OWN=keep\n");
      expect(init(wt).status).toBe(0);
      const env = envOf(wt);
      expect(env).toMatch(/^WEB_PORT=5207$/m);
      expect(env).toMatch(/^MY_OWN=keep$/m);
      expect(valueOf(env, "SERVER_PORT")).toMatch(/^81\d\d$/);
      expect(valueOf(env, "SPRING_DATASOURCE_URL")).toMatch(/\/wt_1_trial_[0-9a-f]{24}$/);
    },
    TEST_TIMEOUT,
  );

  it(
    "本体のクローンでは何も書かない",
    ({ repo: { main } }) => {
      writeMainEnv(main);
      const before = envOf(main);
      expect(init(main).status).not.toBe(0);
      expect(envOf(main)).toBe(before);
    },
    TEST_TIMEOUT,
  );
});

/** 一覧には停止済み・別のリポジトリ・共有・場所が混在するプロジェクトも含める。変更操作だけを記録する。 */
function fakeCompose(root: string, dir: string) {
  const log = join(root, "operations");
  writeFileSync(log, "");
  const rows = (values: string[][]) => values.map((row) => JSON.stringify(row)).join("\n");
  const containers = rows([
    ["dedicated", dir, "c1"],
    ["dedicated", dir, "c2"],
    ["teiin", dir, "shared"],
    ["mixed", dir, "local"],
    ["mixed", join(root, "other"), "foreign"],
    ["elsewhere", join(root, "other", ".claude/worktrees/gone"), "other"],
    ["escaped", `${dir}/../../other`, "escape"],
    ["sibling", `${dirname(dir)}-copy/gone`, "sibling"],
    ["unknown", "", "missing"],
  ]);
  writeFileSync(
    join(root, "docker"),
    `#!/bin/sh
case "$1 $2" in
  "container ls") cat <<'ROWS'
${containers}
ROWS
    ;;
  "volume ls") cat <<'ROWS'
${rows([
  ["dedicated", "dedicated_data"],
  ["alone", "alone_data"],
  ["mixed", "mixed_data"],
  ["teiin", "teiin_data"],
])}
ROWS
    ;;
  "image ls") printf '%s\\n' img1 img2 ;;
  "image inspect") cat <<'ROWS'
${rows([
  ["dedicated", "img1"],
  ["image-only", "img2"],
])}
ROWS
    ;;
  "info ") exit 0 ;;
  "compose -p") echo "$PWD $*" >> "${log}"; exit "\${DOWN_STATUS:-0}" ;;
  *) echo "$PWD $*" >> "${log}" ;;
esac
`,
  );
  return () => readFileSync(log, "utf8");
}

describe("片づけ（remove.sh）", () => {
  const rm = (cwd: string, target: string) => inDir(cwd, "bash", [REMOVE, target], NO_DB);

  it(
    "変更があれば Compose も残し、片づけるときは専用プロジェクトだけを中で down する",
    ({ root, repo: { main, wt } }) => {
      const operations = fakeCompose(root, wt);
      writeFileSync(join(wt, "README.md"), "変更");
      expect(rm(main, wt).status).not.toBe(0);
      expect(operations()).toBe("");
      writeFileSync(join(wt, "README.md"), "x\n");
      expect(rm(main, wt).status).toBe(0);
      expect(existsSync(wt)).toBe(false);
      expect(operations()).toContain(`${wt} compose `);
      expect(operations()).toContain("-p dedicated");
      expect(operations()).toContain("down --rmi local -v --remove-orphans");
      expect(operations()).not.toMatch(/-p (teiin|mixed|elsewhere)/);
    },
    TEST_TIMEOUT,
  );

  it(
    "Docker 停止中は database の登録があっても残ったことを知らせて worktree を消す",
    ({ repo: { main, wt } }) => {
      writeFileSync(git(wt, "rev-parse", "--git-path", "teiin-database"), `wt_test ${"a".repeat(32)}\n`);
      const result = rm(main, wt);
      expect(result.status).toBe(0);
      expect(result.stderr).toContain("Docker の分が残った");
      expect(existsSync(wt)).toBe(false);
    },
    TEST_TIMEOUT,
  );

  it(
    "ロック中は down せず、Docker が動作中に down が失敗したら再試行できるように残す",
    ({ root, repo: { main, wt } }) => {
      const operations = fakeCompose(root, wt);
      git(main, "worktree", "lock", wt);
      expect(rm(main, wt).status).not.toBe(0);
      expect(operations()).toBe("");
      git(main, "worktree", "unlock", wt);
      const result = inDir(main, "bash", [REMOVE, wt], { DOWN_STATUS: "1" });
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("Docker の分が残った");
      expect(existsSync(wt)).toBe(true);
    },
    TEST_TIMEOUT,
  );

  it(
    "本体のクローンと、登録されていないパスは片づけない",
    ({ root, repo: { main } }) => {
      const operations = fakeCompose(root, main);
      expect(rm(main, main).status).not.toBe(0);
      expect(existsSync(main)).toBe(true);
      const stray = join(main, ".claude", "worktrees", "9-stray");
      mkdirSync(stray, { recursive: true });
      expect(rm(main, stray).status).not.toBe(0);
      expect(existsSync(stray)).toBe(true);
      expect(operations()).toBe("");
    },
    TEST_TIMEOUT,
  );

  it(
    "中でまだプロセスが動いていれば消さず、PID を出す",
    async ({ repo: { main, wt } }) => {
      const child = spawn("sleep", ["30"], { cwd: wt, stdio: "ignore", env: childEnv() });
      const closed = new Promise<void>((resolve) => child.once("close", () => resolve()));
      try {
        await once(child, "spawn");
        const r = rm(main, wt);
        expect(r.status).not.toBe(0);
        expect(r.stderr).toContain("プロセスが動いている");
        expect(r.stderr).toContain(String(child.pid));
        expect(existsSync(wt)).toBe(true);
      } finally {
        child.kill();
        await closed;
      }
    },
    TEST_TIMEOUT,
  );

  it(
    "worktree の中から流すと、消さずに本体へ移るよう案内する",
    ({ repo: { wt } }) => {
      const sub = join(wt, "sub");
      mkdirSync(sub);
      for (const cwd of [wt, sub]) {
        const r = rm(cwd, "1-trial");
        expect(r.status).not.toBe(0);
        expect(r.stderr).toContain("本体のクローン");
        expect(existsSync(wt)).toBe(true);
      }
    },
    TEST_TIMEOUT,
  );

  it(
    "フック（stdin の JSON）として中から呼ばれたときは、本体へ移ってから消す",
    ({ repo: { wt } }) => {
      const r = spawnSync("bash", [REMOVE], {
        cwd: wt,
        env: childEnv(NO_DB),
        encoding: "utf8",
        timeout: SCRIPT_TIMEOUT,
        input: JSON.stringify({ worktree_path: wt }),
      });
      expect(r.stderr).not.toContain("プロセスが動いている");
      expect(existsSync(wt)).toBe(false);
    },
    TEST_TIMEOUT,
  );

  it(
    "誰も使っていない worktree は消し、ブランチは残す",
    ({ repo: { main, wt } }) => {
      rm(main, wt);
      expect(existsSync(wt)).toBe(false);
      expect(git(main, "branch", "--list", "feat/1-trial")).toContain("feat/1-trial");
    },
    TEST_TIMEOUT,
  );

  it(
    "名前で渡しても、登録から探して消す",
    ({ repo: { main, wt } }) => {
      rm(main, "1-trial");
      expect(existsSync(wt)).toBe(false);
    },
    TEST_TIMEOUT,
  );

  it(
    "同じ旧名に当たる別々の DB のうち、所有情報が一致する方だけ削除する",
    ({ root }) => {
      const { main, wt } = repoWithWorktree(root, "event-A");
      writeMainEnv(main);
      const second = addWorktree(main, "event_A", "feat/2-other");
      const dir = mkdtempSync(join(root, "teiin-db-fixture-"));
      const extra = { PATH: `${dir}:${process.env.PATH}`, FIXTURE_DATABASES: dir };
      // ダミーの database と所有コメントをファイルに保存し、実際の DB を起動せずに作成・照合・削除を通す。
      writeFileSync(
        join(dir, "docker"),
        `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const sql = process.argv.at(-1);
if (sql.startsWith("DROP ROLE IF EXISTS ")) {
  fs.appendFileSync(path.join(process.env.FIXTURE_DATABASES, "removed-roles"), sql + "\\n");
  process.exit(0);
}
const name = sql.match(/wt_[a-z0-9_]+/)?.[0];
if (!name) process.exit(2);
const file = path.join(process.env.FIXTURE_DATABASES, name);
if (sql.startsWith("CREATE DATABASE")) fs.writeFileSync(file, "-", { flag: "wx" });
else if (sql.startsWith("COMMENT ON DATABASE")) fs.writeFileSync(file, sql.match(/'([^']+)'$/)[1]);
else if (sql.startsWith("SELECT")) { if (fs.existsSync(file)) console.log(fs.readFileSync(file, "utf8")); }
else if (sql.startsWith("DROP DATABASE")) fs.unlinkSync(file);
else process.exit(3);
`,
        { mode: 0o755 },
      );
      const ensure = (path: string, db: string) =>
        inDir(path, "bash", [RUN_LIB, "wt_ensure_database", path, db], extra);
      const createDb = (path: string) => {
        expect(inDir(path, "bash", [ENV_INIT, "--root", path]).status).toBe(0);
        const url = valueOf(envOf(path), "SPRING_DATASOURCE_URL") ?? "";
        const db = url.slice(url.lastIndexOf("/") + 1);
        expect(ensure(path, db).status).toBe(0);
        expect(ensure(path, db).status).toBe(0);
        return join(dir, db);
      };
      const firstDB = createDb(wt);
      const secondDB = createDb(second);
      const secondOwner = readFileSync(secondDB, "utf8");
      expect(inDir(main, "bash", [REMOVE, wt], extra).status).toBe(0);
      expect(existsSync(firstDB)).toBe(false);
      const removedRoles = join(dir, "removed-roles");
      const dbName = firstDB.slice(dir.length + 1);
      expect(readFileSync(removedRoles, "utf8").trim()).toBe(
        `DROP ROLE IF EXISTS ${lib("wt_db_role", dbName, "app")}, ${lib("wt_db_role", dbName, "migrate")}`,
      );
      expect(readFileSync(secondDB, "utf8")).toBe(secondOwner);
      writeFileSync(secondDB, "別の所有者");
      expect(inDir(main, "bash", [REMOVE, second], extra).status).toBe(0);
      expect(readFileSync(secondDB, "utf8")).toBe("別の所有者");
      expect(readFileSync(removedRoles, "utf8").trim().split("\n")).toHaveLength(1);

      const legacy = addWorktree(main, "legacy", "fix/3-legacy");
      writeFileSync(join(legacy, ".env"), "SPRING_DATASOURCE_URL=jdbc:postgresql://localhost:5432/wt_legacy\n");
      writeFileSync(join(dir, "wt_legacy"), "-");
      expect(ensure(legacy, "wt_legacy").status).toBe(0);
      const shared = addWorktree(main, "Legacy-copy", "fix/4-legacy");
      writeFileSync(join(shared, ".env"), envOf(legacy));
      expect(ensure(legacy, "wt_legacy").status).not.toBe(0);
      expect(inDir(main, "bash", [REMOVE, legacy], extra).status).toBe(0);
      expect(readFileSync(join(dir, "wt_legacy"), "utf8")).toBe("-");
    },
    TEST_TIMEOUT,
  );

  it("--force を付けず、database は名前で1つだけ消す", () => {
    const text = readFileSync(REMOVE, "utf8");
    expect(text).not.toMatch(/^[^#\n]*worktree remove[^\n]*--force/m);
    const drops = [...text.matchAll(/wt_psql "(DROP DATABASE[^"]*)"/g)].map((m) => m[1]);
    expect(drops).toEqual(["DROP DATABASE IF EXISTS ${db} WITH (FORCE)"]);
  });
});

describe("dev サーバーの停止（dev-stop.sh）", () => {
  it(
    "ポートを使っているのが別の作業場所のプロセスなら止めない",
    async ({ repo: { wt } }) => {
      await using server = createServer();
      await once(server.listen(0, "127.0.0.1"), "listening");
      const address = server.address();
      const port = typeof address === "object" && address !== null ? address.port : 0;
      writeFileSync(join(wt, ".env"), `WEB_PORT=${port}\n`);
      const r = inDir(wt, "bash", [DEV_STOP, "--root", wt]);
      expect(r.status).toBe(0);
      expect(r.stderr).toContain("止めない");
      expect(server.listening).toBe(true);
    },
    TEST_TIMEOUT,
  );
});

describe("マージ済みの片づけ（prune.sh）", () => {
  /** PR の一覧を返すだけの偽の gh。 */
  function prune(cwd: string, prs: { branch: string; oid: string }[], args: string[] = [], extra = {}) {
    using temp = mkdtempDisposableSync(join(tmpdir(), "teiin-wt-prune-gh-"));
    const dir = temp.path;
    const nodes = prs.map((p, i) => ({ number: i + 1, headRefName: p.branch, headRefOid: p.oid }));
    writeFileSync(join(dir, "prs.json"), JSON.stringify({ data: { repository: { b0: { nodes } } } }));
    writeFileSync(join(dir, "gh"), `#!/bin/sh\ncat "${dir}/prs.json"\n`, { mode: 0o755 });
    return inDir(cwd, "bash", [PRUNE, "--no-fetch", ...args], { ...NO_DB, WT_GH: join(dir, "gh"), ...extra });
  }

  it(
    "削除済みの場所だけを dry-run に出し、確かめられたプロジェクトの分だけを消す",
    ({ root, repo: { main, wt } }) => {
      const operations = fakeCompose(root, wt);
      expect(prune(main, [], ["--dry-run"]).stderr).not.toContain("消す予定: Docker");
      const missing = join(main, ".claude/worktrees/2-gone");
      fakeCompose(root, missing);
      const preview = prune(main, [], ["--dry-run"]);
      expect(preview.stderr).toContain("消す予定: Docker dedicated");
      expect(preview.stderr).toContain("2-gone");
      for (const unowned of ["alone_data", "img2", "mixed", "unknown"]) {
        expect(preview.stderr).toContain(unowned);
      }
      expect(operations()).toBe("");
      expect(prune(main, []).status).toBe(0);
      const actions = operations();
      expect(actions).toContain("container stop c1 c2");
      expect(actions).toContain("container rm -v c1 c2");
      expect(actions).toContain("image rm img1");
      expect(actions).toContain("volume rm dedicated_data");
      expect(actions).not.toMatch(/alone_data|mixed_data|teiin_data|img2|other|escape|foreign|shared|missing|sibling/);
      expect(existsSync(wt)).toBe(true);
    },
    TEST_TIMEOUT,
  );

  it(
    "ローカルに作業ブランチが無くても Docker の残りを確認する",
    ({ root }) => {
      const main = join(root, "empty");
      git(root, "init", "-q", "-b", "main", main);
      const operations = fakeCompose(root, join(main, ".claude/worktrees/2-gone"));
      expect(prune(main, [], ["--dry-run"]).stderr).toContain("消す予定: Docker dedicated");
      expect(operations()).toBe("");
    },
    TEST_TIMEOUT,
  );

  it(
    "--dry-run は何も消さない",
    ({ repo: { main, wt } }) => {
      const r = prune(main, [{ branch: "feat/1-trial", oid: git(main, "rev-parse", "feat/1-trial") }], ["--dry-run"]);
      expect(r.stderr).toContain("消す予定: worktree");
      expect(existsSync(wt)).toBe(true);
    },
    TEST_TIMEOUT,
  );

  it(
    "マージ済みで誰も使っていなければ、worktree とブランチを消して戻し方を出す",
    ({ repo: { main, wt } }) => {
      const sha = git(main, "rev-parse", "feat/1-trial");
      const r = prune(main, [{ branch: "feat/1-trial", oid: sha }]);
      expect(existsSync(wt)).toBe(false);
      expect(git(main, "branch", "--list", "feat/1-trial")).toBe("");
      expect(r.stderr).toContain(`git branch feat/1-trial ${sha}`);
    },
    TEST_TIMEOUT,
  );

  it(
    "マージ後に足したコミットがあれば残す",
    ({ repo: { main, wt } }) => {
      const merged = git(main, "rev-parse", "feat/1-trial");
      git(wt, "-c", "user.name=t", "-c", "user.email=t@localhost", "commit", "-q", "--allow-empty", "-m", "later");
      const r = prune(main, [{ branch: "feat/1-trial", oid: merged }]);
      expect(r.stderr).toContain("残す feat/1-trial: 手元にマージ済みの PR に入っていないコミットがある");
      expect(existsSync(wt)).toBe(true);
    },
    TEST_TIMEOUT,
  );

  /** 名前とメールを付けて git を流す（フィクスチャでコミットを作る）。 */
  const gitAs = (cwd: string, ...args: string[]) =>
    git(cwd, "-c", "user.name=t", "-c", "user.email=t@localhost", ...args);

  /**
   * PR 画面の「Update branch」の形を作る: main に1つ進めたうえで、手元のブランチの先頭と main のマージコミットを
   * 作業ツリーに触らずに作り、その SHA（＝マージされた PR の head）を返す。手元のブランチは動かさない。
   */
  function updateBranch(main: string, branch: string): string {
    writeFileSync(join(main, "other.md"), "x\n");
    gitAs(main, "add", "other.md");
    gitAs(main, "commit", "-q", "-m", "main が進む");
    const local = git(main, "rev-parse", branch);
    return gitAs(main, "commit-tree", "-p", local, "-p", "main", "-m", "Merge branch 'main'", "main^{tree}");
  }

  it.for([
    ["origin のブランチが PR の head を指している", true],
    ["origin のブランチがマージ後に消えている", false],
  ])(
    "「Update branch」の後で手元が PR の head より遅れていても、手元のコミットがすべて PR に入っていれば消す（%s）",
    { timeout: TEST_TIMEOUT },
    ([, originKept], { repo: { main, wt } }) => {
      const head = updateBranch(main, "feat/1-trial");
      if (originKept) git(main, "update-ref", "refs/remotes/origin/feat/1-trial", head);
      const r = prune(main, [{ branch: "feat/1-trial", oid: head }]);
      expect(r.stderr).not.toContain("残す feat/1-trial");
      expect(existsSync(wt)).toBe(false);
      expect(git(main, "branch", "--list", "feat/1-trial")).toBe("");
    },
  );

  it(
    "PR の head が手元に無ければ、origin の PR の ref から取って確かめる",
    ({ repo: { main, wt } }) => {
      const origin = join(main, "..", "origin.git");
      execFileSync("git", ["init", "-q", "--bare", origin], { env: childEnv(), timeout: SCRIPT_TIMEOUT });
      git(main, "remote", "add", "origin", origin);
      git(main, "push", "-q", "origin", "main", "feat/1-trial");
      // GitHub 側でだけ足されたマージコミット（手元のリポジトリには無い）。
      const github = join(main, "..", "github");
      execFileSync("git", ["clone", "-q", "-b", "main", origin, github], { env: childEnv(), timeout: SCRIPT_TIMEOUT });
      const head = updateBranch(github, "origin/feat/1-trial");
      git(github, "push", "-q", "origin", `${head}:refs/pull/1/head`);
      expect(() => git(main, "cat-file", "-e", `${head}^{commit}`)).toThrow();

      const r = prune(main, [{ branch: "feat/1-trial", oid: head }]);
      expect(r.stderr).not.toContain("残す feat/1-trial");
      expect(existsSync(wt)).toBe(false);
    },
    TEST_TIMEOUT,
  );

  it(
    "origin のブランチにマージ済みの PR に入っていないコミットがあれば残す",
    ({ repo: { main, wt } }) => {
      const head = updateBranch(main, "feat/1-trial");
      const local = git(main, "rev-parse", "feat/1-trial");
      const later = gitAs(main, "commit-tree", "-p", local, "-m", "マージ後に push した", `${local}^{tree}`);
      git(main, "update-ref", "refs/remotes/origin/feat/1-trial", later);
      const r = prune(main, [{ branch: "feat/1-trial", oid: head }]);
      expect(r.stderr).toContain(
        "残す feat/1-trial: origin の feat/1-trial にマージ済みの PR に入っていないコミットがある",
      );
      expect(existsSync(wt)).toBe(true);
    },
    TEST_TIMEOUT,
  );

  it(
    "PR の head を取れなければ、確かめられないと出して残す",
    ({ repo: { main, wt } }) => {
      const r = prune(main, [{ branch: "feat/1-trial", oid: "0123456789abcdef0123456789abcdef01234567" }]);
      expect(r.stderr).toContain("残す feat/1-trial: マージ済みの PR（#1）の head を origin から取れず");
      expect(existsSync(wt)).toBe(true);
    },
    TEST_TIMEOUT,
  );

  it(
    "追跡外のファイルがある worktree は、dry-run でも「消す予定」にせず残すと出す",
    ({ repo: { main, wt } }) => {
      writeFileSync(join(wt, "notes.md"), "x\n");
      const prs = [{ branch: "feat/1-trial", oid: git(main, "rev-parse", "feat/1-trial") }];
      for (const args of [["--dry-run"], []]) {
        const r = prune(main, prs, args);
        expect(r.stderr).toContain("残す feat/1-trial");
        expect(r.stderr).toContain("notes.md");
        expect(existsSync(wt)).toBe(true);
      }
    },
    TEST_TIMEOUT,
  );

  it.for(["個人メモ", "プロセスを確認できない"])(
    "%s のときは dry-run・prune・手動削除で worktree とブランチを残す",
    { timeout: TEST_TIMEOUT },
    (reason, { root, repo: { main, wt } }) => {
      const branch = "feat/1-trial";
      const prs = [{ branch, oid: git(main, "rev-parse", branch) }];
      const memo = join(wt, "personal-memos", "private-fixture.md");
      const extra: Record<string, string> = {};
      if (reason === "個人メモ") {
        writeFileSync(memo, "ダミー");
      } else {
        const bin = mkdtempSync(join(root, "teiin-lsof-"));
        writeFileSync(join(bin, "lsof"), "#!/bin/sh\nexit 2\n", { mode: 0o755 });
        extra.PATH = `${bin}:${process.env.PATH}`;
      }
      for (const args of [["--dry-run"], []]) {
        const result = prune(main, prs, args, extra);
        expect(result.stderr).toContain(reason);
        expect(result.stderr).not.toContain("消す予定");
        expect(result.stderr).not.toContain("private-fixture");
      }
      const manual = inDir(main, "bash", [REMOVE, wt], { ...NO_DB, ...extra });
      expect(manual.status).not.toBe(0);
      expect(manual.stderr).toContain(reason);
      expect(manual.stderr).not.toContain("private-fixture");
      expect(existsSync(wt)).toBe(true);
      expect(git(main, "branch", "--list", branch)).toContain(branch);
      if (reason === "個人メモ") expect(readFileSync(memo, "utf8")).toBe("ダミー");
    },
  );

  it(
    "GitHub に問い合わせられなければ何も消さない",
    ({ repo: { main, wt } }) => {
      const r = inDir(main, "bash", [PRUNE, "--no-fetch"], { ...NO_DB, WT_GH: "false" });
      expect(r.status).not.toBe(0);
      expect(existsSync(wt)).toBe(true);
    },
    TEST_TIMEOUT,
  );
});

describe("post-merge", () => {
  const hook = (cwd: string, extra: Record<string, string> = {}) =>
    inDir(cwd, "sh", ["-e", POST_MERGE], { CI: "", SKIP_WT_PRUNE: "", ...extra });
  const log = (main: string) => join(main, ".git", "wt-prune.log");

  async function waitFor(main: string, text: string): Promise<string> {
    for (let i = 0; i < 100; i++) {
      const s = existsSync(log(main)) ? readFileSync(log(main), "utf8") : "";
      if (s.includes(text)) return s;
      await new Promise((r) => setTimeout(r, 100));
    }
    return existsSync(log(main)) ? readFileSync(log(main), "utf8") : "";
  }

  it(
    "worktree の中では何もしない",
    ({ repo: { main, wt } }) => {
      expect(hook(wt).status).toBe(0);
      expect(existsSync(log(main))).toBe(false);
    },
    TEST_TIMEOUT,
  );

  it(
    "SKIP_WT_PRUNE=1 なら本体でも片づけを起動しない",
    ({ repo: { main } }) => {
      // 裏で起動してしまった場合も、ログができる前に検査を通過しないよう終了時に待つ。
      const r = inDir(main, "sh", ["-ec", 'trap wait EXIT; . "$0"', POST_MERGE], { CI: "", SKIP_WT_PRUNE: "1" });
      expect(r.status).toBe(0);
      expect(existsSync(log(main))).toBe(false);
    },
    TEST_TIMEOUT,
  );

  it(
    "片づけの終わりを待たずに抜け、結果はログに残る",
    async ({ repo: { main } }) => {
      // 遅い片づけの代わり。標準出力の付け替え忘れがあれば spawnSync がその分待つ＝エディタの pull が待つのと同じ。
      mkdirSync(join(main, "scripts", "worktree"), { recursive: true });
      writeFileSync(join(main, "scripts", "worktree", "prune.sh"), "sleep 3\necho slow-prune-done\n");
      const started = Date.now();
      const result = hook(main);
      const elapsed = Date.now() - started;
      const output = await waitFor(main, "slow-prune-done");
      expect(result.status).toBe(0);
      expect(elapsed).toBeLessThan(2000);
      expect(output).toContain("slow-prune-done");
    },
    TEST_TIMEOUT,
  );

  it(
    "片づけを利用者のシェル経由で起こす（gh のアカウントの切り替えを通す）",
    async ({ repo: { main } }) => {
      mkdirSync(join(main, "scripts", "worktree"), { recursive: true });
      writeFileSync(join(main, "scripts", "worktree", "prune.sh"), 'echo "gh=$GH_CONFIG_DIR"\n');
      // ~/.zshenv の代わり。シェルが起動時に環境を整え、渡されたコマンドを流す。
      const userShell = join(main, "user-shell");
      writeFileSync(userShell, '#!/bin/sh\nexport GH_CONFIG_DIR=from-user-shell\nexec /bin/sh "$@"\n', {
        mode: 0o755,
      });
      expect(hook(main, { SHELL: userShell }).status).toBe(0);
      expect(await waitFor(main, "gh=")).toContain("gh=from-user-shell");
    },
    TEST_TIMEOUT,
  );
});

describe("post-rewrite", () => {
  const hook = (cwd: string, arg: string) =>
    inDir(cwd, "sh", ["-ec", 'trap wait EXIT; . "$0" "$1"', POST_REWRITE, arg], { CI: "", SKIP_WT_PRUNE: "" });
  const log = (main: string) => join(main, ".git", "wt-prune.log");
  const stubPrune = (main: string) => {
    mkdirSync(join(main, "scripts", "worktree"), { recursive: true });
    writeFileSync(join(main, "scripts", "worktree", "prune.sh"), "echo prune-ran\n");
  };

  async function waitFor(main: string, text: string): Promise<string> {
    for (let i = 0; i < 100; i++) {
      const s = existsSync(log(main)) ? readFileSync(log(main), "utf8") : "";
      if (s.includes(text)) return s;
      await new Promise((r) => setTimeout(r, 100));
    }
    return existsSync(log(main)) ? readFileSync(log(main), "utf8") : "";
  }

  it(
    "amend では何もしない",
    ({ repo: { main } }) => {
      stubPrune(main);
      expect(hook(main, "amend").status).toBe(0);
      expect(existsSync(log(main))).toBe(false);
    },
    TEST_TIMEOUT,
  );

  it(
    "worktree の中の rebase では何もしない",
    ({ repo: { main, wt } }) => {
      expect(hook(wt, "rebase").status).toBe(0);
      expect(existsSync(log(main))).toBe(false);
    },
    TEST_TIMEOUT,
  );

  it(
    "本体に push していないコミットがあるまま rebase で pull しても片づけが走る（post-merge は呼ばれない）",
    async ({ root, repo: { main } }) => {
      const id = ["-c", "user.name=t", "-c", "user.email=t@localhost"];
      const origin = join(root, "origin.git");
      execFileSync("git", ["init", "-q", "--bare", "-b", "main", origin], { env: childEnv(), timeout: SCRIPT_TIMEOUT });
      git(main, "remote", "add", "origin", origin);
      git(main, "push", "-q", "origin", "main");
      // 別の人が main へ1つ入れる。
      const other = join(root, "other");
      execFileSync("git", ["clone", "-q", origin, other], { env: childEnv(), timeout: SCRIPT_TIMEOUT });
      writeFileSync(join(other, "theirs.txt"), "x\n");
      git(other, "add", ".");
      git(other, ...id, "commit", "-q", "-m", "theirs");
      git(other, "push", "-q", "origin", "main");
      // 本体には push していないコミットがある。
      writeFileSync(join(main, "mine.txt"), "x\n");
      git(main, "add", "mine.txt");
      git(main, ...id, "commit", "-q", "-m", "mine");
      stubPrune(main);
      // husky の中継の代わり（git はフックを直に起こすので、実行ビットのある入口から .husky の本体へ渡す）。
      const hooks = join(root, "hooks");
      mkdirSync(hooks);
      writeFileSync(join(hooks, "post-rewrite"), `#!/bin/sh\nexec sh -e "${POST_REWRITE}" "$@"\n`, { mode: 0o755 });
      writeFileSync(join(hooks, "post-merge"), `#!/bin/sh\necho post-merge-called >> "${root}/called"\n`, {
        mode: 0o755,
      });
      const r = inDir(
        main,
        "git",
        [...id, "-c", `core.hooksPath=${hooks}`, "-c", "pull.rebase=true", "pull", "-q", "origin", "main"],
        { CI: "", SKIP_WT_PRUNE: "" },
      );
      expect(r.status, r.stderr).toBe(0);
      expect(existsSync(join(main, "theirs.txt"))).toBe(true);
      expect(existsSync(join(root, "called"))).toBe(false);
      expect(await waitFor(main, "prune-ran")).toContain("prune-ran");
    },
    TEST_TIMEOUT,
  );
});
