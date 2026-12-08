/**
 * リポジトリの道具（フック・スクリプト・走査テスト）のテスト。画面のテストは frontend/、API のテストは backend/ が持つ。
 * 層は拡張子だけで決める（置き場で迷わせない）。詳しくは docs/testing.md。
 *
 *   `*.test.ts`        … node（ロジックと走査テスト）。`pnpm test`
 *   `*.shell.test.ts`  … フック・worktree・ゲートのスクリプトをシェルごと起こすもの。`pnpm test:shell`（VITEST_SHELL=1 のときだけ組む）
 */
import { defineConfig } from "vitest/config";

const SHELL = Boolean(process.env["VITEST_SHELL"]);

/**
 * どの層からも外すもの。vitest の glob は `.` で始まるディレクトリにも入るので、
 * タスクごとの worktree（別ブランチの丸ごとの写し）を外さないと他人のテストまで走る。
 */
const EXCLUDE = [
  "**/node_modules/**",
  "frontend/**",
  "backend/**",
  ".claude/worktrees/**",
  "scratch/**",
  "personal-memos/**",
  "dist/**",
  "test-results/**",
  "playwright-report/**",
  ".idea/**",
  ".vscode/**",
];

export default defineConfig({
  test: {
    env: { TZ: "UTC" },
    // 手元は本数で絞る（ゲートの中で API のテストや画面のビルドと同時に走るため）。CI は絞らない。
    maxWorkers: process.env["CI"] ? "100%" : 4,
    projects: [
      {
        extends: true,
        test: {
          name: "node",
          include: ["**/*.test.ts"],
          exclude: [...EXCLUDE, "**/*.shell.test.ts"],
        },
      },
      ...(SHELL ? [{ extends: true, test: { name: "shell", include: ["**/*.shell.test.ts"], exclude: EXCLUDE } }] : []),
    ],
  },
});
