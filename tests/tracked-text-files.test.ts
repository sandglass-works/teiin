import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempDisposableSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { CHILD_TIMEOUT_MS, childEnv } from "./lib/child-env.ts";
import { trackedTextFiles } from "./lib/sources.ts";

it("通常ファイルは中身、切れたリンクとリポジトリ外へのリンクは参照文字列だけを検査する", () => {
  using fixture = mkdtempDisposableSync(join(tmpdir(), "teiin-scan-"));
  const root = join(fixture.path, "repo");
  mkdirSync(root);
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: root, timeout: CHILD_TIMEOUT_MS, env: childEnv() });
  git("init", "-q");
  writeFileSync(join(root, "regular"), "通常の内容");
  writeFileSync(join(fixture.path, "outside"), "検査対象外の内容");
  mkdirSync(join(root, "old"));
  writeFileSync(join(root, "old/outside"), "旧ファイル");
  git("add", ".");
  rmSync(join(root, "old"), { recursive: true });
  symlinkSync("..", join(root, "old"));
  symlinkSync("../outside", join(root, "external"));
  symlinkSync("absent", join(root, "dangling"));
  const files = trackedTextFiles({ root });
  expect(Object.fromEntries(files.map(({ rel, text }) => [rel, text]))).toEqual({
    regular: "通常の内容",
    old: "..",
    external: "../outside",
    dangling: "absent",
  });
});
